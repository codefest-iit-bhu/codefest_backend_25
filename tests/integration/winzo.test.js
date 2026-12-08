import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { CARequest } from "../../models/ca_request.js";
import { Referral } from "../../models/ca_winzo_referrals.js";
import { bearer, createLoggedInUser, createUser } from "../helpers/auth.js";
import { createCaRequest, createWinzoReferral } from "../helpers/fixtures.js";

async function approvedAmbassador(referralCode, points = 0) {
  const account = await createLoggedInUser({ name: "Ambassador" });
  const ca = await createCaRequest({
    userId: account.user._id,
    status: "approved",
    referralCode,
    points,
    institute: "Ambassador College",
  });
  return { account, ca };
}

describe("POST /api/v1/winzo/referrals", () => {
  it("creates a referral with a generated username for an approved ambassador", async () => {
    const { account, ca } = await approvedAmbassador("WINZO001");
    const response = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(account.token))
      .send({ name: "Ravi" });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe("Ravi");
    expect(response.body.referredBy).toBe(ca.referralCode);
    expect(response.body.username).toMatch(/^[a-z]{3}_ravi$/);
    expect(response.body.isVerified).toBe(false);
  });

  it("rejects a name shorter than 3 characters and longer than 30", async () => {
    const { account } = await approvedAmbassador("WINZO002");
    const short = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(account.token))
      .send({ name: "Al" });
    const long = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(account.token))
      .send({ name: "A".repeat(31) });

    expect(short.status).toBe(400);
    expect(long.status).toBe(400);
    expect(await Referral.countDocuments()).toBe(0);
  });

  it("rejects a user who is not a campus ambassador", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(account.token))
      .send({ name: "Ravi" });

    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/Non CAs/);
  });

  it("rejects a pending ambassador and a rejected ambassador", async () => {
    const pending = await createLoggedInUser();
    await createCaRequest({
      userId: pending.user._id,
      status: "pending",
      referralCode: "PEND0001",
    });
    const rejected = await createLoggedInUser();
    await createCaRequest({
      userId: rejected.user._id,
      status: "rejected",
      referralCode: "REJ00001",
    });

    const pendingResponse = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(pending.token))
      .send({ name: "Ravi" });
    const rejectedResponse = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(rejected.token))
      .send({ name: "Ravi" });

    expect(pendingResponse.status).toBe(403);
    expect(rejectedResponse.status).toBe(403);
    expect(await Referral.countDocuments()).toBe(0);
  });
});

describe("GET /api/v1/winzo/referrals", () => {
  it("returns only the caller's referrals", async () => {
    const { account, ca } = await approvedAmbassador("MINE0001");
    const otherUser = await createUser();
    await createCaRequest({
      userId: otherUser._id,
      status: "approved",
      referralCode: "OTHR0001",
    });
    await createWinzoReferral({
      referredBy: ca.referralCode,
      username: "abc_mine",
      name: "Mine",
    });
    await createWinzoReferral({
      referredBy: "OTHR0001",
      username: "xyz_other",
      name: "Other",
    });

    const response = await request(app)
      .get("/api/v1/winzo/referrals")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].name).toBe("Mine");
  });

  it("rejects a user who has no campus ambassador request", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/winzo/referrals")
      .set(bearer(account.token));

    expect(response.status).toBe(403);
  });
});

describe("PATCH /api/v1/winzo/referral/:id", () => {
  it("updates the named referral and leaves the ambassador's other referrals unchanged", async () => {
    const { account, ca } = await approvedAmbassador("EDIT0001");
    const first = await createWinzoReferral({
      referredBy: ca.referralCode,
      username: "aaa_first",
      name: "First",
    });
    const second = await createWinzoReferral({
      referredBy: ca.referralCode,
      username: "bbb_second",
      name: "Second",
    });

    const response = await request(app)
      .patch(`/api/v1/winzo/referral/${second._id}`)
      .set(bearer(account.token))
      .send({ name: "Second Updated" });

    expect(response.status).toBe(200);
    expect(response.body._id).toBe(second._id.toString());
    expect((await Referral.findById(second._id)).name).toBe("Second Updated");
    expect((await Referral.findById(first._id)).name).toBe("First");
  });

  it("rejects an update to another ambassador's referral", async () => {
    const owner = await approvedAmbassador("OWNR0001");
    const attacker = await approvedAmbassador("ATKR0001");
    const referral = await createWinzoReferral({
      referredBy: owner.ca.referralCode,
      username: "ccc_owned",
      name: "Owned",
    });

    const response = await request(app)
      .patch(`/api/v1/winzo/referral/${referral._id}`)
      .set(bearer(attacker.account.token))
      .send({ name: "Stolen" });

    expect(response.status).toBe(403);
    expect((await Referral.findById(referral._id)).name).toBe("Owned");
  });

  it("returns an error for a missing referral and does not change other documents", async () => {
    const { account } = await approvedAmbassador("MISS0001");
    await createWinzoReferral({
      referredBy: "MISS0001",
      username: "ddd_keep",
      name: "Keep",
    });
    const response = await request(app)
      .patch(`/api/v1/winzo/referral/${new mongoose.Types.ObjectId()}`)
      .set(bearer(account.token))
      .send({ name: "Nobody" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Referral Not found");
    expect((await Referral.findOne({ username: "ddd_keep" })).name).toBe("Keep");
  });
});

describe("PATCH /api/v1/winzo/points", () => {
  it("verifies listed usernames and sets winzo points to 10 per verified referral", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const { ca } = await approvedAmbassador("PTS00001");
    await createWinzoReferral({
      referredBy: ca.referralCode,
      username: "abc_ravi",
      name: "Ravi",
    });
    await createWinzoReferral({
      referredBy: ca.referralCode,
      username: "def_meera",
      name: "Meera",
    });

    const response = await request(app)
      .patch("/api/v1/winzo/points")
      .set(bearer(admin.token))
      .send({ text: "ABC_Ravi\nabc_ravi\nunknown_user\n" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: true });
    const updated = await CARequest.findById(ca._id);
    expect(updated.winzo_points).toBe(10);
    expect((await Referral.findOne({ username: "abc_ravi" })).isVerified).toBe(
      true
    );
    expect((await Referral.findOne({ username: "def_meera" })).isVerified).toBe(
      false
    );
  });

  it("replaces points on a repeated update instead of adding them again", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const { ca } = await approvedAmbassador("PTS00002");
    await createWinzoReferral({
      referredBy: ca.referralCode,
      username: "aaa_one",
      name: "One",
      isVerified: true,
    });
    await CARequest.findByIdAndUpdate(ca._id, { winzo_points: 50 });

    const response = await request(app)
      .patch("/api/v1/winzo/points")
      .set(bearer(admin.token))
      .send({ text: "" });

    expect(response.status).toBe(200);
    expect((await CARequest.findById(ca._id)).winzo_points).toBe(0);
    expect((await Referral.findOne({ username: "aaa_one" })).isVerified).toBe(
      false
    );
  });

  it("rejects a normal user", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .patch("/api/v1/winzo/points")
      .set(bearer(account.token))
      .send({ text: "abc_ravi" });

    expect(response.status).toBe(403);
  });

  it("rejects an empty body", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const response = await request(app)
      .patch("/api/v1/winzo/points")
      .set(bearer(admin.token))
      .send({});

    expect(response.status).toBe(400);
  });
});

describe("GET /api/v1/winzo/leaderboard", () => {
  it("orders ambassadors by winzo points for an approved ambassador", async () => {
    const viewer = await approvedAmbassador("VIEW0001");
    const highUser = await createUser({ name: "Winzo High" });
    const lowUser = await createUser({ name: "Winzo Low" });
    await createCaRequest({
      userId: highUser._id,
      status: "approved",
      referralCode: "HIGHW001",
      winzo_points: 30,
      institute: "High",
    });
    await createCaRequest({
      userId: lowUser._id,
      status: "pending",
      referralCode: "LOWW0001",
      winzo_points: 10,
      institute: "Low",
    });

    const response = await request(app)
      .get("/api/v1/winzo/leaderboard")
      .set(bearer(viewer.account.token));

    expect(response.status).toBe(200);
    const names = response.body.map((row) => row.name);
    expect(names.indexOf("Winzo High")).toBeLessThan(names.indexOf("Winzo Low"));
    expect(response.body.find((row) => row.name === "Winzo High").points).toBe(30);
  });

  it("lets an admin read the leaderboard and rejects a normal user", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const user = await createLoggedInUser();
    const allowed = await request(app)
      .get("/api/v1/winzo/leaderboard")
      .set(bearer(admin.token));
    const denied = await request(app)
      .get("/api/v1/winzo/leaderboard")
      .set(bearer(user.token));

    expect(allowed.status).toBe(200);
    expect(Array.isArray(allowed.body)).toBe(true);
    expect(denied.status).toBe(403);
  });
});
