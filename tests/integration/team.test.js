import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { CARequest } from "../../models/ca_request.js";
import { Members } from "../../models/members.js";
import { Team } from "../../models/team.js";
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

describe("POST /api/v1/team/create", () => {
  it("creates a team and registers its creator as the leader", async () => {
    const leader = await createLoggedInUser({ email: uniqueEmail("leader") });
    const event = await createEvent({ eventId: "create-event", maxMembers: 3 });

    const response = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "  Orion  ", eventId: "create-event" });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.teamCode).toMatch(/^[A-Z0-9]{5}$/);
    const team = await Team.findOne({ teamCode: response.body.teamCode });
    expect(team.teamName).toBe("Orion");
    expect(team.teamLeader.toString()).toBe(leader.user._id.toString());
    expect(team.event.toString()).toBe(event._id.toString());
    const membership = await Members.findOne({
      user: leader.user._id,
      team: team._id,
    });
    expect(membership).toBeTruthy();
  });

  it("rejects a duplicate team name in the same event and allows it in another", async () => {
    const leader = await createLoggedInUser();
    const other = await createLoggedInUser();
    await createEvent({ eventId: "same-event" });
    await createEvent({ eventId: "other-event" });
    await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "Shared", eventId: "same-event" });

    const duplicate = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(other.token))
      .send({ teamName: "Shared", eventId: "same-event" });
    const otherEvent = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(other.token))
      .send({ teamName: "Shared", eventId: "other-event" });

    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error).toBe("Teamname Already Exists");
    expect(otherEvent.status).toBe(201);
  });

  it("rejects a user already registered for the same event", async () => {
    const leader = await createLoggedInUser();
    await createEvent({ eventId: "once-event" });
    await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "First", eventId: "once-event" });

    const response = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "Second", eventId: "once-event" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Already Registered");
    expect(await Team.countDocuments({ teamName: "Second" })).toBe(0);
  });

  it("rejects creation after the registration deadline", async () => {
    const leader = await createLoggedInUser();
    await createEvent({
      eventId: "closed-event",
      eventDeadline: daysFromNow(-2),
    });
    const before = await Team.countDocuments();

    const response = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "Late", eventId: "closed-event" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Event Deadline Passed");
    expect(await Team.countDocuments()).toBe(before);
  });

  it("rejects an unknown event", async () => {
    const leader = await createLoggedInUser();
    const before = await Team.countDocuments();
    const response = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "Nowhere", eventId: "missing-event" });

    expect(response.status).toBe(400);
    expect(await Team.countDocuments()).toBe(before);
  });

  it("adds 10 referral points when the leader was referred", async () => {
    const ambassador = await createUser();
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "TEAMREF1",
      points: 5,
    });
    const leader = await createLoggedInUser({ referredBy: "TEAMREF1" });
    await createEvent({ eventId: "points-event" });

    const response = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "Points", eventId: "points-event" });

    expect(response.status).toBe(201);
    const updated = await CARequest.findById(ca._id);
    expect(updated.points).toBe(15);
  });

  it("requires authentication", async () => {
    const response = await request(app)
      .post("/api/v1/team/create")
      .send({ teamName: "Anon", eventId: "points-event" });
    expect(response.status).toBe(401);
  });
});

describe("DELETE /api/v1/team/", () => {
  it("lets the leader delete the team and its members", async () => {
    const ambassador = await createUser();
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "DELREF01",
      points: 0,
    });
    const leader = await createLoggedInUser({ referredBy: "DELREF01" });
    const event = await createEvent({ eventId: "delete-event" });
    const created = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "ToDelete", eventId: "delete-event" });

    const response = await request(app)
      .delete("/api/v1/team/")
      .set(bearer(leader.token))
      .send({ teamCode: created.body.teamCode });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Team Deleted Successfully");
    expect(await Team.findOne({ teamCode: created.body.teamCode })).toBeNull();
    expect(await Members.countDocuments({ event: event._id })).toBe(0);
    const updated = await CARequest.findById(ca._id);
    expect(updated.points).toBe(0);
  });

  it("rejects deletion by someone who is not the leader", async () => {
    const leader = await createLoggedInUser();
    const other = await createLoggedInUser();
    const event = await createEvent({ eventId: "keep-event" });
    const team = await createTeamRecord({
      teamName: "Keep",
      teamCode: "KEEP1",
      leaderId: leader.user._id,
      eventId: event._id,
    });

    const response = await request(app)
      .delete("/api/v1/team/")
      .set(bearer(other.token))
      .send({ teamCode: "KEEP1" });

    expect(response.status).toBe(403);
    expect(await Team.findById(team._id)).toBeTruthy();
    expect(await Members.countDocuments({ team: team._id })).toBe(1);
  });

  it("returns 404 for an unknown team code", async () => {
    const leader = await createLoggedInUser();
    const response = await request(app)
      .delete("/api/v1/team/")
      .set(bearer(leader.token))
      .send({ teamCode: "NOPE1" });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Team Not Found");
  });
});

describe("PATCH /api/v1/team/changeLeader", () => {
  it("transfers leadership to an existing member", async () => {
    const leader = await createLoggedInUser();
    const member = await createLoggedInUser();
    const event = await createEvent({ eventId: "lead-event", maxMembers: 4 });
    const team = await createTeamRecord({
      teamName: "Leaders",
      teamCode: "LEAD1",
      leaderId: leader.user._id,
      eventId: event._id,
    });
    await Members.create({
      team: team._id,
      user: member.user._id,
      event: event._id,
    });

    const response = await request(app)
      .patch("/api/v1/team/changeLeader")
      .set(bearer(leader.token))
      .send({ teamCode: "LEAD1", newLeader: member.user._id.toString() });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Leader Changed Successfully");
    const saved = await Team.findById(team._id);
    expect(saved.teamLeader.toString()).toBe(member.user._id.toString());
  });

  it("rejects a new leader who is not on the team", async () => {
    const leader = await createLoggedInUser();
    const outsider = await createLoggedInUser();
    const event = await createEvent({ eventId: "outsider-event" });
    await createTeamRecord({
      teamName: "Closed",
      teamCode: "CLSD1",
      leaderId: leader.user._id,
      eventId: event._id,
    });

    const response = await request(app)
      .patch("/api/v1/team/changeLeader")
      .set(bearer(leader.token))
      .send({ teamCode: "CLSD1", newLeader: outsider.user._id.toString() });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Member Not Found in the team");
    const saved = await Team.findOne({ teamCode: "CLSD1" });
    expect(saved.teamLeader.toString()).toBe(leader.user._id.toString());
  });

  it("rejects a transfer requested by a non-leader", async () => {
    const leader = await createLoggedInUser();
    const member = await createLoggedInUser();
    const event = await createEvent({ eventId: "denied-lead" });
    const team = await createTeamRecord({
      teamName: "Denied",
      teamCode: "DENY1",
      leaderId: leader.user._id,
      eventId: event._id,
    });
    await Members.create({
      team: team._id,
      user: member.user._id,
      event: event._id,
    });

    const response = await request(app)
      .patch("/api/v1/team/changeLeader")
      .set(bearer(member.token))
      .send({ teamCode: "DENY1", newLeader: member.user._id.toString() });

    expect(response.status).toBe(403);
    const saved = await Team.findById(team._id);
    expect(saved.teamLeader.toString()).toBe(leader.user._id.toString());
  });

  it("returns 404 for an unknown team", async () => {
    const leader = await createLoggedInUser();
    const response = await request(app)
      .patch("/api/v1/team/changeLeader")
      .set(bearer(leader.token))
      .send({ teamCode: "NONE1", newLeader: leader.user._id.toString() });

    expect(response.status).toBe(404);
  });
});

describe("GET /api/v1/team/myTeams", () => {
  it("returns only the teams the user belongs to", async () => {
    const account = await createLoggedInUser({ name: "Mine" });
    const other = await createLoggedInUser();
    const event = await createEvent({ eventId: "my-event" });
    await createTeamRecord({
      teamName: "Mine Team",
      teamCode: "MINE1",
      leaderId: account.user._id,
      eventId: event._id,
    });
    await createTeamRecord({
      teamName: "Other Team",
      teamCode: "OTHR1",
      leaderId: other.user._id,
      eventId: event._id,
    });

    const response = await request(app)
      .get("/api/v1/team/myTeams")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].teamName).toBe("Mine Team");
    expect(response.body[0].event.eventId).toBe("my-event");
    expect(response.body[0].members[0].user.email).toBe(account.email);
  });

  it("returns an empty list when the user has no teams", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/team/myTeams")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });
});

describe("POST /api/v1/team/name_available", () => {
  it("reports success when the name is free and failure when it is taken", async () => {
    const leader = await createLoggedInUser();
    const event = await createEvent({ eventId: "name-event" });
    await createTeamRecord({
      teamName: "Taken",
      teamCode: "TAKN1",
      leaderId: leader.user._id,
      eventId: event._id,
    });

    const taken = await request(app)
      .post("/api/v1/team/name_available")
      .send({ name: "Taken", eventId: "name-event" });
    const free = await request(app)
      .post("/api/v1/team/name_available")
      .send({ name: "Free Name", eventId: "name-event" });

    expect(taken.status).toBe(200);
    expect(taken.body).toEqual({ status: "failure" });
    expect(free.status).toBe(200);
    expect(free.body).toEqual({ status: "success" });
  });

  it("rejects an unknown event", async () => {
    const response = await request(app)
      .post("/api/v1/team/name_available")
      .send({ name: "Ghost", eventId: "missing-name-event" });

    expect(response.status).toBe(400);
  });
});
