import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { CARequest } from "../../models/ca_request.js";
import { bearer, createLoggedInUser, createUser } from "../helpers/auth.js";
import { createCaRequest } from "../helpers/fixtures.js";

const profile = {
  institute: "IIT BHU",
  userDescription: "I know many students",
  branch: "CSE",
  graduation_year: "2026",
  contact_number: "9876543210",
  whatsapp_number: "9876543210",
};

describe("POST /api/v1/ca/", () => {
  it("registers a campus ambassador request with a unique referral code", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .post("/api/v1/ca/")
      .set(bearer(account.token))
      .send(profile);

    expect(response.status).toBe(201);
    expect(response.body.user).toBe(account.user._id.toString());
    expect(response.body.status).toBe("pending");
    expect(response.body.referralCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(response.body.points).toBe(0);
    const saved = await CARequest.findById(response.body._id);
    expect(saved.institute).toBe("IIT BHU");
  });

  it("rejects a second request from the same user", async () => {
    const account = await createLoggedInUser();
    await request(app).post("/api/v1/ca/").set(bearer(account.token)).send(profile);
    const response = await request(app)
      .post("/api/v1/ca/")
      .set(bearer(account.token))
      .send(profile);

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("CA Request already exists");
    expect(await CARequest.countDocuments({ user: account.user._id })).toBe(1);
  });

  it("rejects a request without the required institute", async () => {
    const account = await createLoggedInUser();
    const before = await CARequest.countDocuments();
    const response = await request(app)
      .post("/api/v1/ca/")
      .set(bearer(account.token))
      .send({ userDescription: "No institute" });

    expect(response.status).toBe(400);
    expect(await CARequest.countDocuments()).toBe(before);
  });

  it("requires authentication", async () => {
    const response = await request(app).post("/api/v1/ca/").send(profile);
    expect(response.status).toBe(401);
  });
});

describe("GET /api/v1/ca/my", () => {
  it("returns the caller's request", async () => {
    const account = await createLoggedInUser();
    const created = await createCaRequest({
      userId: account.user._id,
      referralCode: "MYCODE01",
    });
    const response = await request(app)
      .get("/api/v1/ca/my")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body._id).toBe(created._id.toString());
    expect(response.body.referralCode).toBe("MYCODE01");
  });

  it("returns an empty object when the user has no request", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/ca/my")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({});
  });
});

describe("PATCH /api/v1/ca/:id", () => {
  it("lets an admin approve a request once and award 50 sponsor points", async () => {
    const sponsorUser = await createUser();
    const sponsor = await createCaRequest({
      userId: sponsorUser._id,
      status: "approved",
      referralCode: "SPONSOR1",
      points: 0,
    });
    const applicant = await createLoggedInUser();
    const requestDoc = await createCaRequest({
      userId: applicant.user._id,
      referralCode: "APPLY001",
      ca_brought_by: "SPONSOR1",
    });
    const admin = await createLoggedInUser({ role: "admin" });

    const first = await request(app)
      .patch(`/api/v1/ca/${requestDoc._id}`)
      .set(bearer(admin.token))
      .send({ status: "approved", adminMessage: "Welcome" });
    const second = await request(app)
      .patch(`/api/v1/ca/${requestDoc._id}`)
      .set(bearer(admin.token))
      .send({ status: "approved" });

    expect(first.status).toBe(200);
    expect(first.body.status).toBe("approved");
    expect(first.body.adminMessage).toBe("Welcome");
    expect(second.status).toBe(200);
    expect((await CARequest.findById(sponsor._id)).points).toBe(50);
  });

  it("deducts 50 sponsor points when approval is reversed", async () => {
    const sponsorUser = await createUser();
    const sponsor = await createCaRequest({
      userId: sponsorUser._id,
      status: "approved",
      referralCode: "SPONSOR2",
      points: 50,
    });
    const applicant = await createLoggedInUser();
    const requestDoc = await createCaRequest({
      userId: applicant.user._id,
      status: "approved",
      referralCode: "APPLY002",
      ca_brought_by: "SPONSOR2",
    });
    const admin = await createLoggedInUser({ role: "admin" });

    const response = await request(app)
      .patch(`/api/v1/ca/${requestDoc._id}`)
      .set(bearer(admin.token))
      .send({ status: "rejected", adminMessage: "No" });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("rejected");
    expect((await CARequest.findById(sponsor._id)).points).toBe(0);
  });

  it("rejects a normal user who tries to approve a request", async () => {
    const account = await createLoggedInUser();
    const requestDoc = await createCaRequest({ userId: account.user._id });
    const response = await request(app)
      .patch(`/api/v1/ca/${requestDoc._id}`)
      .set(bearer(account.token))
      .send({ status: "approved" });

    expect(response.status).toBe(403);
    expect((await CARequest.findById(requestDoc._id)).status).toBe("pending");
  });

  it("lets a user update their own pending request details", async () => {
    const account = await createLoggedInUser();
    const requestDoc = await createCaRequest({
      userId: account.user._id,
      institute: "Old Institute",
    });
    const response = await request(app)
      .patch(`/api/v1/ca/${requestDoc._id}`)
      .set(bearer(account.token))
      .send({ institute: "New Institute", status: "pending" });

    expect(response.status).toBe(200);
    expect(response.body.institute).toBe("New Institute");
    expect(response.body.status).toBe("pending");
  });

  it("rejects a user who updates another user's request", async () => {
    const owner = await createLoggedInUser();
    const other = await createLoggedInUser();
    const requestDoc = await createCaRequest({
      userId: owner.user._id,
      institute: "Owner Institute",
    });

    const response = await request(app)
      .patch(`/api/v1/ca/${requestDoc._id}`)
      .set(bearer(other.token))
      .send({ institute: "Hijacked", status: "pending" });

    expect(response.status).toBe(403);
    expect((await CARequest.findById(requestDoc._id)).institute).toBe(
      "Owner Institute"
    );
  });

  it("returns 404 for a missing request", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const response = await request(app)
      .patch(`/api/v1/ca/${new mongoose.Types.ObjectId()}`)
      .set(bearer(admin.token))
      .send({ status: "rejected" });

    expect(response.status).toBe(404);
  });
});

describe("GET /api/v1/ca/all", () => {
  it("returns every request to an admin", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const account = await createLoggedInUser({ name: "Applicant" });
    await createCaRequest({ userId: account.user._id, referralCode: "ALL00001" });

    const response = await request(app)
      .get("/api/v1/ca/all")
      .set(bearer(admin.token));

    expect(response.status).toBe(200);
    expect(response.body.some((item) => item.referralCode === "ALL00001")).toBe(
      true
    );
    expect(response.body[0].user.name).toBeTruthy();
  });

  it("rejects a normal user", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/ca/all")
      .set(bearer(account.token));

    expect(response.status).toBe(403);
  });
});

describe("GET /api/v1/ca/leaderboard", () => {
  it("lists approved ambassadors and unapproved ambassadors with points, highest first", async () => {
    const lowUser = await createUser({ name: "Low Score" });
    const highUser = await createUser({ name: "High Score" });
    const pendingUser = await createUser({ name: "Pending Zero" });
    await createCaRequest({
      userId: lowUser._id,
      status: "approved",
      referralCode: "LOW00001",
      points: 10,
      institute: "Low College",
    });
    await createCaRequest({
      userId: highUser._id,
      status: "rejected",
      referralCode: "HIGH0001",
      points: 40,
      institute: "High College",
    });
    await createCaRequest({
      userId: pendingUser._id,
      status: "pending",
      referralCode: "ZERO0001",
      points: 0,
    });

    const response = await request(app).get("/api/v1/ca/leaderboard");

    expect(response.status).toBe(200);
    expect(response.body.map((row) => row.name)).toEqual([
      "High Score",
      "Low Score",
    ]);
    expect(response.body[0]).toEqual({
      name: "High Score",
      institute: "High College",
      points: 40,
    });
  });
});
