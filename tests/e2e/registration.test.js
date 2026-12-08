import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { Session } from "../../models/session.js";
import { User } from "../../models/user.js";
import { Verification } from "../../models/verification.js";
import { bearer, uniqueEmail } from "../helpers/auth.js";

describe("registration workflow", () => {
  it("signs up, verifies the OTP, logs in, reads the profile, refreshes, and logs out", async () => {
    const email = uniqueEmail("e2e");
    const password = "password123";

    const signup = await request(app).post("/api/v1/auth/signup").send({
      name: "Workflow User",
      email,
      password,
    });
    expect(signup.status).toBe(200);
    const verification = await Verification.findOne({ email });
    expect(await bcrypt.compare(password, verification.password)).toBe(true);

    const verified = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: String(verification.code),
    });
    expect(verified.status).toBe(201);
    expect(await Verification.findOne({ email })).toBeNull();
    const created = await User.findOne({ email }).select("+password");
    expect(await bcrypt.compare(password, created.password)).toBe(true);

    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password });
    expect(login.status).toBe(200);
    const profile = await request(app)
      .get("/api/v1/user/me")
      .set(bearer(login.body.token));
    expect(profile.status).toBe(200);
    expect(profile.body.email).toBe(email);
    expect(profile.body.password).toBeUndefined();

    const refreshed = await request(app)
      .get("/api/v1/auth/refresh-token")
      .set("x-refresh-token", login.body.refreshToken);
    expect(refreshed.status).toBe(200);
    const access = jwt.verify(refreshed.body.token, process.env.JWT_SECRET);
    expect(access._id).toBe(created._id.toString());

    const logout = await request(app)
      .delete("/api/v1/auth/logout")
      .set(bearer(login.body.token))
      .set("x-refresh-token", login.body.refreshToken);
    expect(logout.status).toBe(200);
    expect(await Session.findOne({ token: login.body.refreshToken })).toBeNull();
  });
});
