import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { Members } from "../../models/members.js";
import { Team } from "../../models/team.js";
import { CARequest } from "../../models/ca_request.js";
import { bearer, createLoggedInUser, createUser } from "../helpers/auth.js";
import { createCaRequest, formatDeadline, daysFromNow } from "../helpers/fixtures.js";

describe("team lifecycle", () => {
  it("creates an event, builds a team, joins, lists members, changes leader, removes a member, and deletes the team", async () => {
    const ambassador = await createUser();
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "E2ETEAM1",
      points: 0,
    });
    const admin = await createLoggedInUser({ role: "admin" });
    const leader = await createLoggedInUser({ referredBy: "E2ETEAM1" });
    const member = await createLoggedInUser({ referredBy: "E2ETEAM1" });

    const event = await request(app)
      .post("/api/v1/event/")
      .set(bearer(admin.token))
      .send({
        eventId: "e2e-event",
        maxMembers: 3,
        eventDeadline: formatDeadline(daysFromNow(14)),
      });
    expect(event.status).toBe(201);

    const created = await request(app)
      .post("/api/v1/team/create")
      .set(bearer(leader.token))
      .send({ teamName: "Lifecycle", eventId: "e2e-event" });
    expect(created.status).toBe(201);
    expect((await CARequest.findById(ca._id)).points).toBe(10);

    const joined = await request(app)
      .post("/api/v1/member/join")
      .set(bearer(member.token))
      .send({ teamCode: created.body.teamCode });
    expect(joined.status).toBe(201);
    expect((await CARequest.findById(ca._id)).points).toBe(20);

    const team = await Team.findOne({ teamCode: created.body.teamCode });
    const members = await request(app)
      .get(`/api/v1/member/getMembers/${team._id}`)
      .set(bearer(leader.token));
    expect(members.status).toBe(200);
    expect(members.body.members).toHaveLength(2);

    const transfer = await request(app)
      .patch("/api/v1/team/changeLeader")
      .set(bearer(leader.token))
      .send({ teamCode: created.body.teamCode, newLeader: member.user._id.toString() });
    expect(transfer.status).toBe(200);

    const removed = await request(app)
      .delete("/api/v1/member/")
      .set(bearer(member.token))
      .send({ userId: leader.user._id.toString(), teamId: team._id.toString() });
    expect(removed.status).toBe(200);
    expect(await Members.findOne({ user: leader.user._id })).toBeNull();
    expect((await CARequest.findById(ca._id)).points).toBe(10);

    const deleted = await request(app)
      .delete("/api/v1/team/")
      .set(bearer(member.token))
      .send({ teamCode: created.body.teamCode });
    expect(deleted.status).toBe(200);
    expect(await Team.findById(team._id)).toBeNull();
    expect(await Members.countDocuments({ team: team._id })).toBe(0);
    expect((await CARequest.findById(ca._id)).points).toBe(0);
  });
});
