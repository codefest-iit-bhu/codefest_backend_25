import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { CARequest } from "../../models/ca_request.js";
import { Referral } from "../../models/ca_winzo_referrals.js";
import { Verification } from "../../models/verification.js";
import { bearer, createLoggedInUser, uniqueEmail } from "../helpers/auth.js";

describe("campus ambassador and Winzo workflow", () => {
  it("approves an ambassador, awards referral points, verifies a Winzo username, and updates the leaderboard", async () => {
    const admin = await createLoggedInUser({ role: "admin", name: "CA Admin" });
    const ambassador = await createLoggedInUser({ name: "Campus Lead" });

    const registered = await request(app)
      .post("/api/v1/ca/")
      .set(bearer(ambassador.token))
      .send({
        institute: "IIT BHU",
        userDescription: "Campus lead",
        branch: "CSE",
        graduation_year: "2026",
        contact_number: "9876543210",
        whatsapp_number: "9876543210",
      });
    expect(registered.status).toBe(201);
    const referralCode = registered.body.referralCode;

    const approved = await request(app)
      .patch(`/api/v1/ca/${registered.body._id}`)
      .set(bearer(admin.token))
      .send({ status: "approved" });
    expect(approved.status).toBe(200);

    const email = uniqueEmail("caref");
    await request(app).post("/api/v1/auth/signup").send({
      name: "Referred Student",
      email,
      password: "password123",
      referralCode,
    });
    const verification = await Verification.findOne({ email });
    const verified = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: String(verification.code),
    });
    expect(verified.status).toBe(201);
    expect((await CARequest.findById(registered.body._id)).points).toBe(20);

    const winzo = await request(app)
      .post("/api/v1/winzo/referrals")
      .set(bearer(ambassador.token))
      .send({ name: "Kabir" });
    expect(winzo.status).toBe(201);

    const points = await request(app)
      .patch("/api/v1/winzo/points")
      .set(bearer(admin.token))
      .send({ text: winzo.body.username.toUpperCase() });
    expect(points.status).toBe(200);
    const savedReferral = await Referral.findById(winzo.body._id);
    expect(savedReferral.isVerified).toBe(true);
    expect((await CARequest.findById(registered.body._id)).winzo_points).toBe(10);

    const leaderboard = await request(app)
      .get("/api/v1/winzo/leaderboard")
      .set(bearer(ambassador.token));
    expect(leaderboard.status).toBe(200);
    const row = leaderboard.body.find((item) => item.name === "Campus Lead");
    expect(row.points).toBe(10);
    expect(row.institute).toBe("IIT BHU");
  });
});
