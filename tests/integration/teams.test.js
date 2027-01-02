import request from "supertest";
import { expect, it, vi } from "vitest";
import { app } from "../../app.js";
import { CARequest } from "../../models/ca_request.js";
import { User } from "../../models/user.js";
import { Events } from "../../models/events.js";
import { Members } from "../../models/members.js";
import { Team } from "../../models/team.js";
import { createAccount } from "../helpers/account.js";

it("returns 404 for an event absent from the local catalog", async () => {
  const account = await createAccount("Participant");
  const eventId = "6";
  const notFound = { success: false, error: "Event Not Found" };

  await request(app).get(`/api/v1/event/${eventId}`).expect(404, notFound);
  await account
    .request("get", `/event/is_member/${eventId}`)
    .expect(404, notFound);
  await account
    .request("post", "/team/create")
    .send({ eventId, teamName: "Test Team" })
    .expect(404, notFound);
  await request(app)
    .post("/api/v1/team/name_available")
    .send({ eventId, name: "Test Team" })
    .expect(404, notFound);
});

it("creates an event and manages registration, team membership, and leadership", async () => {
  const admin = await createAccount("Admin", "admin");
  const captain = await createAccount("Captain");
  const teammate = await createAccount("Teammate");
  const captainReferrer = await createAccount("CaptainReferrer");
  const teammateReferrer = await createAccount("TeammateReferrer");
  const captainCA = (
    await captainReferrer
      .request("post", "/ca")
      .send({ institute: "Institute" })
      .expect(201)
  ).body;
  const teammateCA = (
    await teammateReferrer
      .request("post", "/ca")
      .send({ institute: "Institute" })
      .expect(201)
  ).body;
  await User.updateOne(
    { _id: captain.id },
    { referredBy: captainCA.referralCode }
  );
  await User.updateOne(
    { _id: teammate.id },
    { referredBy: teammateCA.referralCode }
  );

  const applicant = await createAccount("Applicant");
  const eventId = "test-event";
  const eventDeadline = `31-12-${new Date().getFullYear() + 1}`;
  const event = { eventId, maxMembers: 2, eventDeadline };

  await captain.request("post", "/event").send(event).expect(403);
  const addedEvent = await admin
    .request("post", "/event")
    .send(event)
    .expect(201);
  const eventObjectId = addedEvent.body.event._id;
  await admin.request("post", "/event").send(event).expect(400);
  await Events.findByIdAndUpdate(eventObjectId, { registrations_open: true });
  const eventInfo = await request(app)
    .get(`/api/v1/event/${eventId}`)
    .expect(200);
  expect(eventInfo.body).toMatchObject({
    eventId,
    maxMembers: 2,
    registrations_open: true,
  });

  const name = "Test Team";
  const availability = () =>
    request(app).post("/api/v1/team/name_available").send({ name, eventId });
  await availability().expect(200, { status: "success" });
  const created = await captain
    .request("post", "/team/create")
    .send({ teamName: name, eventId })
    .expect(201);
  const teamCode = created.body.teamCode;
  expect(teamCode).toMatch(/^[A-Z0-9]{5}$/);
  await availability().expect(200, { status: "failure" });

  await teammate
    .request("get", `/event/is_member/${eventId}`)
    .expect(200, { isMember: false });

  await Events.findByIdAndUpdate(eventObjectId, { registrations_open: false });
  const closed = { success: false, error: "Registration Closed" };
  await captain
    .request("get", `/event/is_member/${eventId}`)
    .expect(200, { isMember: true, teamName: name });
  const closedTeams = await captain.request("get", "/team/myTeams").expect(200);
  expect(closedTeams.body).toMatchObject([{ teamCode }]);
  await teammate
    .request("post", "/member/join")
    .send({ teamCode })
    .expect(400, closed);
  await teammate
    .request("post", "/team/create")
    .send({ teamName: "Another Team", eventId })
    .expect(400, closed);

  await Events.findByIdAndUpdate(eventObjectId, { registrations_open: true });
  await teammate.request("post", "/member/join").send({ teamCode }).expect(201);
  await applicant
    .request("post", "/member/join")
    .send({ teamCode })
    .expect(400);
  await teammate
    .request("get", `/event/is_member/${eventId}`)
    .expect(200, { isMember: true, teamName: name });

  const teams = await teammate.request("get", "/team/myTeams").expect(200);
  expect(teams.body).toHaveLength(1);
  const teamId = teams.body[0]._id;
  expect(teams.body[0]).toMatchObject({ teamCode, teamLeader: captain.id });
  const roster = await captain
    .request("get", `/member/getMembers/${teamId}`)
    .expect(200);
  expect(roster.body.members.map(({ user }) => user._id).sort()).toEqual(
    [captain.id, teammate.id].sort()
  );
  await teammate.request("get", `/event/teams/${eventId}`).expect(403);
  const eventTeams = await admin
    .request("get", `/event/teams/${eventId}`)
    .expect(200);
  expect(eventTeams.body.map(({ _id }) => _id)).toEqual([teamId]);

  const changed = await captain
    .request("patch", "/team/changeLeader")
    .send({ teamCode, newLeader: teammate.id })
    .expect(200);
  expect(changed.body.team.teamLeader).toBe(teammate.id);
  await captain.request("delete", "/team").send({ teamCode }).expect(403);
  await teammate
    .request("delete", "/member")
    .send({ userId: teammate.id, teamId })
    .expect(400);
  await teammate
    .request("delete", "/member")
    .send({ userId: captain.id, teamId })
    .expect(200);
  expect((await CARequest.findById(captainCA._id)).points).toBe(0);
  expect((await CARequest.findById(teammateCA._id)).points).toBe(10);
  await teammate
    .request("delete", "/member")
    .send({ userId: captain.id, teamId })
    .expect(404);
  await teammate.request("delete", "/team").send({ teamCode }).expect(200);
  expect((await CARequest.findById(teammateCA._id)).points).toBe(0);
  expect(await Team.exists({ _id: teamId })).toBeNull();
  expect(await Members.countDocuments({ team: teamId })).toBe(0);
});

it("debits each member once when direct and whole-team removal overlap", async () => {
  const captain = await createAccount("Captain");
  const teammate = await createAccount("Teammate");
  const referrer = await createAccount("Referrer");
  const { body: ca } = await referrer
    .request("post", "/ca")
    .send({ institute: "Institute" })
    .expect(201);
  await User.updateMany(
    { _id: { $in: [captain.id, teammate.id] } },
    { referredBy: ca.referralCode }
  );
  const event = await Events.create({
    eventId: "race-event",
    eventDeadline: new Date(Date.now() + 60_000),
    maxMembers: 2,
    registrations_open: true,
  });
  const {
    body: { teamCode },
  } = await captain
    .request("post", "/team/create")
    .send({ eventId: event.eventId, teamName: "Race Team" })
    .expect(201);
  await teammate.request("post", "/member/join").send({ teamCode }).expect(201);
  const team = await Team.findOne({ teamCode });
  expect((await CARequest.findById(ca._id)).points).toBe(20);

  const [memberRemoval, teamRemoval] = await Promise.all([
    captain
      .request("delete", "/member")
      .send({ userId: teammate.id, teamId: team.id }),
    captain.request("delete", "/team").send({ teamCode }),
  ]);
  expect([200, 404]).toContain(memberRemoval.status);
  expect(teamRemoval.status).toBe(200);
  expect(await Team.exists({ _id: team.id })).toBeNull();
  expect(await Members.countDocuments({ team: team.id })).toBe(0);
  expect((await CARequest.findById(ca._id)).points).toBe(0);
});

it("rolls back team creation and joining on a failed referral credit, then credits a retry once", async () => {
  const captain = await createAccount("Captain");
  const teammate = await createAccount("Teammate");
  const referrer = await createAccount("Referrer");
  const { body: ca } = await referrer
    .request("post", "/ca")
    .send({ institute: "Institute" })
    .expect(201);
  await User.updateMany(
    { _id: { $in: [captain.id, teammate.id] } },
    { referredBy: ` ${ca.referralCode.toLowerCase()} ` }
  );
  const event = await Events.create({
    eventId: "credit-rollback",
    eventDeadline: new Date(Date.now() + 60_000),
    maxMembers: 2,
    registrations_open: true,
  });
  const create = () =>
    captain
      .request("post", "/team/create")
      .send({ eventId: event.eventId, teamName: "Retry Team" });
  const credit = vi.spyOn(CARequest.collection, "findOneAndUpdate");
  try {
    credit.mockRejectedValueOnce(new Error("Test credit write failed"));
    await create().expect(500);
    expect(await Team.countDocuments({ event: event.id })).toBe(0);
    expect(await Members.countDocuments({ event: event.id })).toBe(0);
    const {
      body: { teamCode },
    } = await create().expect(201);
    const join = () =>
      teammate.request("post", "/member/join").send({ teamCode });
    credit.mockRejectedValueOnce(new Error("Test credit write failed"));
    await join().expect(500);
    expect(await Members.countDocuments({ event: event.id })).toBe(1);
    expect((await CARequest.findById(ca._id)).points).toBe(10);

    const results = await Promise.all([join(), join()]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 400]);
    expect(await Members.countDocuments({ event: event.id })).toBe(2);
    expect((await CARequest.findById(ca._id)).points).toBe(20);
  } finally {
    credit.mockRestore();
  }
});
