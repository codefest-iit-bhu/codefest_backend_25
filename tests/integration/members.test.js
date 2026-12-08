import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { CARequest } from "../../models/ca_request.js";
import { Members } from "../../models/members.js";
import {
  bearer,
  createLoggedInUser,
  createUser,
  uniqueEmail,
} from "../helpers/auth.js";
import {
  createCaRequest,
  createEvent,
  createTeamRecord,
  daysFromNow,
} from "../helpers/fixtures.js";

async function teamWithLeader(eventId, teamName, teamCode) {
  const leader = await createLoggedInUser({ email: uniqueEmail("mleader") });
  const event = await createEvent({ eventId, maxMembers: 2 });
  const team = await createTeamRecord({
    teamName,
    teamCode,
    leaderId: leader.user._id,
    eventId: event._id,
  });
  return { leader, event, team };
}

describe("POST /api/v1/member/join", () => {
  it("adds the user to the team and awards 10 referral points", async () => {
    const ambassador = await createUser();
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "JOINREF1",
      points: 0,
    });
    const { event, team } = await teamWithLeader("join-event", "Joiners", "JOIN1");
    const member = await createLoggedInUser({ referredBy: "JOINREF1" });

    const response = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(member.token))
      .send({ teamCode: "JOIN1" });

    expect(response.status).toBe(201);
    expect(response.body.message).toBe("Joined Team Successfully");
    const membership = await Members.findOne({
      user: member.user._id,
      team: team._id,
      event: event._id,
    });
    expect(membership).toBeTruthy();
    expect((await CARequest.findById(ca._id)).points).toBe(10);
  });

  it("rejects an unknown team code and writes nothing", async () => {
    const member = await createLoggedInUser();
    const before = await Members.countDocuments();
    const response = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(member.token))
      .send({ teamCode: "ZZZZZ" });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Team not found");
    expect(await Members.countDocuments()).toBe(before);
  });

  it("rejects a join when the team is full", async () => {
    const { team } = await teamWithLeader("full-event", "Full", "FULL1");
    const filler = await createLoggedInUser();
    await Members.create({
      team: team._id,
      user: filler.user._id,
      event: team.event,
    });
    const late = await createLoggedInUser();

    const response = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(late.token))
      .send({ teamCode: "FULL1" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Team is Full");
    expect(await Members.findOne({ user: late.user._id })).toBeNull();
  });

  it("rejects a user who is already on the team", async () => {
    const { leader } = await teamWithLeader("again-event", "Again", "AGN01");
    const response = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(leader.token))
      .send({ teamCode: "AGN01" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Already Registered");
  });

  it("rejects joining a second team for the same event", async () => {
    const event = await createEvent({ eventId: "two-teams", maxMembers: 4 });
    const firstLeader = await createLoggedInUser();
    const secondLeader = await createLoggedInUser();
    await createTeamRecord({
      teamName: "One",
      teamCode: "ONE01",
      leaderId: firstLeader.user._id,
      eventId: event._id,
    });
    await createTeamRecord({
      teamName: "Two",
      teamCode: "TWO01",
      leaderId: secondLeader.user._id,
      eventId: event._id,
    });

    const response = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(firstLeader.token))
      .send({ teamCode: "TWO01" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Already Registered");
  });

  it("rejects a join after the deadline", async () => {
    const leader = await createLoggedInUser();
    const event = await createEvent({
      eventId: "late-join",
      eventDeadline: daysFromNow(-3),
    });
    await createTeamRecord({
      teamName: "Late",
      teamCode: "LATE1",
      leaderId: leader.user._id,
      eventId: event._id,
    });
    const member = await createLoggedInUser();
    const before = await Members.countDocuments({ user: member.user._id });

    const response = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(member.token))
      .send({ teamCode: "LATE1" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Event Deadline Passed");
    expect(await Members.countDocuments({ user: member.user._id })).toBe(before);
  });
});

describe("GET /api/v1/member/getMembers/:teamId", () => {
  it("returns the members of a team", async () => {
    const { leader, team } = await teamWithLeader(
      "list-event",
      "Listed",
      "LIST1"
    );
    const response = await request(app)
      .get(`/api/v1/member/getMembers/${team._id}`)
      .set(bearer(leader.token));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.members).toHaveLength(1);
    expect(response.body.members[0].user.email).toBe(leader.email);
    expect(response.body.members[0].user.password).toBeUndefined();
  });

  it("returns 404 when the team has no members", async () => {
    const account = await createLoggedInUser();
    const missing = new mongoose.Types.ObjectId();
    const response = await request(app)
      .get(`/api/v1/member/getMembers/${missing}`)
      .set(bearer(account.token));

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Team Not Found");
  });

  it("rejects a malformed team id", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/member/getMembers/not-an-id")
      .set(bearer(account.token));

    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/v1/member/", () => {
  it("lets the leader remove another member and deducts that member's referral points", async () => {
    const ambassador = await createUser();
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "MEMREF01",
      points: 10,
    });
    const { leader, team } = await teamWithLeader("remove-event", "Remove", "REMV1");
    const member = await createLoggedInUser({ referredBy: "MEMREF01" });
    await Members.create({
      team: team._id,
      user: member.user._id,
      event: team.event,
    });

    const response = await request(app)
      .delete("/api/v1/member/")
      .set(bearer(leader.token))
      .send({ userId: member.user._id.toString(), teamId: team._id.toString() });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Member Deleted Successfully");
    expect(
      await Members.findOne({ user: member.user._id, team: team._id })
    ).toBeNull();
    expect((await CARequest.findById(ca._id)).points).toBe(0);
  });

  it("lets a member leave the team", async () => {
    const { team } = await teamWithLeader("leave-event", "Leave", "LEAV1");
    const member = await createLoggedInUser();
    await Members.create({
      team: team._id,
      user: member.user._id,
      event: team.event,
    });

    const response = await request(app)
      .delete("/api/v1/member/")
      .set(bearer(member.token))
      .send({ userId: member.user._id.toString(), teamId: team._id.toString() });

    expect(response.status).toBe(200);
    expect(await Members.findOne({ user: member.user._id })).toBeNull();
  });

  it("rejects removal by a user who is neither the leader nor the member", async () => {
    const { team } = await teamWithLeader("stranger-event", "Safe", "SAFE1");
    const member = await createLoggedInUser();
    const stranger = await createLoggedInUser();
    await Members.create({
      team: team._id,
      user: member.user._id,
      event: team.event,
    });

    const response = await request(app)
      .delete("/api/v1/member/")
      .set(bearer(stranger.token))
      .send({ userId: member.user._id.toString(), teamId: team._id.toString() });

    expect(response.status).toBe(401);
    expect(await Members.findOne({ user: member.user._id })).toBeTruthy();
  });

  it("rejects removal of the team leader", async () => {
    const { leader, team } = await teamWithLeader(
      "leader-event",
      "Captain",
      "CAPT1"
    );
    const response = await request(app)
      .delete("/api/v1/member/")
      .set(bearer(leader.token))
      .send({ userId: leader.user._id.toString(), teamId: team._id.toString() });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Team Leader Cannot be Deleted");
    expect(await Members.findOne({ user: leader.user._id })).toBeTruthy();
  });

  it("returns 404 when the membership does not exist", async () => {
    const { leader, team } = await teamWithLeader(
      "missing-member",
      "Missing",
      "MISS1"
    );
    const stranger = await createLoggedInUser();
    const before = await Members.countDocuments({ team: team._id });

    const response = await request(app)
      .delete("/api/v1/member/")
      .set(bearer(leader.token))
      .send({
        userId: stranger.user._id.toString(),
        teamId: team._id.toString(),
      });

    expect(response.status).toBe(404);
    expect(await Members.countDocuments({ team: team._id })).toBe(before);
  });
});
