import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { Events } from "../../models/events.js";
import { bearer, createLoggedInUser, uniqueEmail } from "../helpers/auth.js";
import {
  createEvent,
  createTeamRecord,
  daysFromNow,
  formatDeadline,
} from "../helpers/fixtures.js";

describe("POST /api/v1/event/", () => {
  it("lets an admin create an event", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const eventId = `hack-${Date.now()}`;
    const response = await request(app)
      .post("/api/v1/event/")
      .set(bearer(admin.token))
      .send({
        eventId,
        maxMembers: 4,
        eventDeadline: formatDeadline(daysFromNow(10)),
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.event.eventId).toBe(eventId);
    expect(response.body.event.maxMembers).toBe(4);
    expect(await Events.findOne({ eventId })).toBeTruthy();
  });

  it("rejects a normal user and does not create the event", async () => {
    const user = await createLoggedInUser();
    const eventId = `denied-${Date.now()}`;
    const response = await request(app)
      .post("/api/v1/event/")
      .set(bearer(user.token))
      .send({
        eventId,
        maxMembers: 4,
        eventDeadline: formatDeadline(daysFromNow(10)),
      });

    expect(response.status).toBe(403);
    expect(await Events.findOne({ eventId })).toBeNull();
  });

  it("rejects a missing token", async () => {
    const response = await request(app).post("/api/v1/event/").send({
      eventId: "open",
      maxMembers: 2,
      eventDeadline: formatDeadline(daysFromNow(3)),
    });

    expect(response.status).toBe(401);
  });

  it("rejects a duplicate event id", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const eventId = `dup-${Date.now()}`;
    const body = {
      eventId,
      maxMembers: 3,
      eventDeadline: formatDeadline(daysFromNow(5)),
    };
    await request(app).post("/api/v1/event/").set(bearer(admin.token)).send(body);
    const response = await request(app)
      .post("/api/v1/event/")
      .set(bearer(admin.token))
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Event already exists");
    expect(await Events.countDocuments({ eventId })).toBe(1);
  });

  it("rejects a deadline that is not DD-MM-YYYY", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const before = await Events.countDocuments();
    const response = await request(app)
      .post("/api/v1/event/")
      .set(bearer(admin.token))
      .send({
        eventId: `bad-date-${Date.now()}`,
        maxMembers: 2,
        eventDeadline: "2099/12/31",
      });

    expect(response.status).toBe(400);
    expect(await Events.countDocuments()).toBe(before);
  });

  it("stores a maximum member count of zero because the model has no minimum", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const eventId = `zero-${Date.now()}`;
    const response = await request(app)
      .post("/api/v1/event/")
      .set(bearer(admin.token))
      .send({
        eventId,
        maxMembers: 0,
        eventDeadline: formatDeadline(daysFromNow(4)),
      });

    expect(response.status).toBe(201);
    expect((await Events.findOne({ eventId })).maxMembers).toBe(0);
  });
});

describe("GET /api/v1/event/:eventId", () => {
  it("returns an existing event without authentication", async () => {
    const event = await createEvent({ eventId: "public-event", maxMembers: 5 });
    const response = await request(app).get("/api/v1/event/public-event");

    expect(response.status).toBe(200);
    expect(response.body.eventId).toBe("public-event");
    expect(response.body.maxMembers).toBe(5);
    expect(response.body._id).toBe(event._id.toString());
  });

  it("returns 200 and null when the event does not exist", async () => {
    const response = await request(app).get("/api/v1/event/missing-event");

    expect(response.status).toBe(200);
    expect(response.body).toBeNull();
  });
});

describe("GET /api/v1/event/is_member/:eventId", () => {
  it("reports membership and the team name for a registered user", async () => {
    const account = await createLoggedInUser({ email: uniqueEmail("member") });
    const event = await createEvent({ eventId: "member-event" });
    await createTeamRecord({
      teamName: "Alpha",
      teamCode: "ALP01",
      leaderId: account.user._id,
      eventId: event._id,
    });

    const response = await request(app)
      .get("/api/v1/event/is_member/member-event")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ isMember: true, teamName: "Alpha" });
  });

  it("reports that an unregistered user is not a member", async () => {
    const account = await createLoggedInUser();
    await createEvent({ eventId: "empty-event" });

    const response = await request(app)
      .get("/api/v1/event/is_member/empty-event")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ isMember: false });
  });

  it("rejects a missing token", async () => {
    const response = await request(app).get("/api/v1/event/is_member/empty-event");
    expect(response.status).toBe(401);
  });

  it("returns 404 for an unknown event", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/event/is_member/no-such-event")
      .set(bearer(account.token));

    expect(response.status).toBe(404);
  });
});

describe("GET /api/v1/event/teams/:eventId", () => {
  it("returns teams and member names to an admin", async () => {
    const admin = await createLoggedInUser({
      role: "admin",
      name: "Event Admin",
    });
    const event = await createEvent({ eventId: "teams-event" });
    await createTeamRecord({
      teamName: "Beta",
      teamCode: "BETA1",
      leaderId: admin.user._id,
      eventId: event._id,
    });

    const response = await request(app)
      .get("/api/v1/event/teams/teams-event")
      .set(bearer(admin.token));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].teamName).toBe("Beta");
    expect(response.body[0].members[0].user.email).toBe(admin.email);
    expect(response.body[0].members[0].user.password).toBeUndefined();
  });

  it("rejects a normal user", async () => {
    const user = await createLoggedInUser();
    await createEvent({ eventId: "secret-teams" });
    const response = await request(app)
      .get("/api/v1/event/teams/secret-teams")
      .set(bearer(user.token));

    expect(response.status).toBe(403);
  });

  it("returns 404 when the event does not exist", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const response = await request(app)
      .get("/api/v1/event/teams/missing-teams")
      .set(bearer(admin.token));

    expect(response.status).toBe(404);
  });
});
