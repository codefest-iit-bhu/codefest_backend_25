import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { Session } from "../../models/session.js";
import { User } from "../../models/user.js";
import { Verification } from "../../models/verification.js";
import { CARequest } from "../../models/ca_request.js";
import {
  bearer,
  createGoogleUser,
  createLoggedInUser,
  createUser,
  expiredAccessTokenFor,
  refreshTokenFor,
  registerVerifiedUser,
  uniqueEmail,
} from "../helpers/auth.js";
import { createCaRequest } from "../helpers/fixtures.js";

describe("POST /api/v1/auth/signup", () => {
  it("stores a hashed password and a verification code without creating the user yet", async () => {
    const email = uniqueEmail("signup");
    const response = await request(app).post("/api/v1/auth/signup").send({
      name: "Ada Lovelace",
      email,
      password: "password123",
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "success",
      message: "Email sent for verification",
    });

    const verification = await Verification.findOne({ email });
    expect(verification).toBeTruthy();
    expect(verification.name).toBe("Ada Lovelace");
    expect(String(verification.code)).toMatch(/^\d{6}$/);
    expect(verification.expiry.getTime()).toBeGreaterThan(Date.now());
    expect(await bcrypt.compare("password123", verification.password)).toBe(true);
    expect(await User.findOne({ email })).toBeNull();
  });

  it("rejects a name shorter than 2 characters", async () => {
    const response = await request(app).post("/api/v1/auth/signup").send({
      name: "A",
      email: uniqueEmail("short"),
      password: "password123",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/Name must be between 2 and 50/);
  });

  it("rejects a name longer than 50 characters", async () => {
    const response = await request(app).post("/api/v1/auth/signup").send({
      name: "A".repeat(51),
      email: uniqueEmail("long"),
      password: "password123",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/Name must be between 2 and 50/);
  });

  it("rejects an invalid email", async () => {
    const response = await request(app).post("/api/v1/auth/signup").send({
      name: "Ada Lovelace",
      email: "not-an-email",
      password: "password123",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid Email");
  });

  it("rejects a password shorter than 8 characters", async () => {
    const response = await request(app).post("/api/v1/auth/signup").send({
      name: "Ada Lovelace",
      email: uniqueEmail("pw"),
      password: "short",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/Password must be minimum 8/);
  });

  it("rejects missing fields", async () => {
    const response = await request(app).post("/api/v1/auth/signup").send({});

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  it("rejects a non-string name", async () => {
    const response = await request(app).post("/api/v1/auth/signup").send({
      name: 42,
      email: uniqueEmail("type"),
      password: "password123",
    });

    expect(response.status).toBe(400);
  });

  it("rejects a second registration for an existing email", async () => {
    const email = uniqueEmail("dup");
    await registerVerifiedUser({ email, name: "First User" });

    const response = await request(app).post("/api/v1/auth/signup").send({
      name: "Second User",
      email,
      password: "password123",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("User Already Exists");
    expect(await User.countDocuments({ email })).toBe(1);
  });
});

describe("POST /api/v1/auth/verify_email", () => {
  it("creates the user, stores a session, and deletes the verification record", async () => {
    const email = uniqueEmail("verify");
    const registered = await registerVerifiedUser({
      email,
      name: "Grace Hopper",
    });

    expect(registered.verified.status).toBe(201);
    const user = await User.findOne({ email }).select("+password");
    expect(user.name).toBe("Grace Hopper");
    expect(await bcrypt.compare("password123", user.password)).toBe(true);
    const session = await Session.findOne({ user: user._id });
    expect(session.token).toBeTruthy();
    expect(await Verification.findOne({ email })).toBeNull();
  });

  it("adds 20 points to an approved campus ambassador referral", async () => {
    const ambassador = await createUser({ email: uniqueEmail("ca") });
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "CAAPPROV",
    });
    const email = uniqueEmail("referred");
    await request(app).post("/api/v1/auth/signup").send({
      name: "Referred User",
      email,
      password: "password123",
      referralCode: "CAAPPROV",
    });
    const verification = await Verification.findOne({ email });
    const response = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: String(verification.code),
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.token).toBeTruthy();
    expect(response.body.refreshToken).toBeTruthy();
    const updated = await CARequest.findById(ca._id);
    expect(updated.points).toBe(20);
    const user = await User.findOne({ email });
    expect(user.referredBy).toBe("CAAPPROV");
  });

  it("does not add points for a pending referral code", async () => {
    const ambassador = await createUser({ email: uniqueEmail("capend") });
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "pending",
      referralCode: "CAPEND01",
    });
    const registered = await registerVerifiedUser({
      email: uniqueEmail("pendref"),
      referralCode: "CAPEND01",
    });

    expect(registered.verified.status).toBe(201);
    const updated = await CARequest.findById(ca._id);
    expect(updated.points).toBe(0);
  });

  it("rejects an incorrect OTP and leaves the database unchanged", async () => {
    const email = uniqueEmail("badotp");
    await request(app).post("/api/v1/auth/signup").send({
      name: "Wrong Otp",
      email,
      password: "password123",
    });

    const response = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: "000000",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("OTP Invalid or Expired");
    expect(await User.findOne({ email })).toBeNull();
    expect(await Verification.findOne({ email })).toBeTruthy();
  });

  it("rejects an expired OTP", async () => {
    const email = uniqueEmail("expiredotp");
    await Verification.create({
      name: "Expired User",
      email,
      code: "123456",
      password: await bcrypt.hash("password123", 10),
      expiry: new Date(Date.now() - 60 * 1000),
    });

    const response = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: "123456",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("OTP Invalid or Expired");
    expect(await User.findOne({ email })).toBeNull();
  });

  it("rejects a reused OTP", async () => {
    const email = uniqueEmail("reuse");
    await request(app).post("/api/v1/auth/signup").send({
      name: "Reuse User",
      email,
      password: "password123",
    });
    const verification = await Verification.findOne({ email });
    const first = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: String(verification.code),
    });
    const second = await request(app).post("/api/v1/auth/verify_email").send({
      email,
      otp: String(verification.code),
    });

    expect(first.status).toBe(201);
    expect(second.status).toBe(400);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it("rejects a missing OTP", async () => {
    const response = await request(app)
      .post("/api/v1/auth/verify_email")
      .send({ email: uniqueEmail("missingotp") });

    expect(response.status).toBe(400);
  });
});

describe("POST /api/v1/auth/login", () => {
  it("returns an access token and a refresh token and stores the session", async () => {
    const email = uniqueEmail("login");
    await registerVerifiedUser({ email, name: "Login User" });

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toMatch(/Welcome Back, Login User/);
    const access = jwt.verify(response.body.token, process.env.JWT_SECRET);
    const refresh = jwt.verify(
      response.body.refreshToken,
      process.env.JWT_SECRET_REFRESH
    );
    expect(access._id).toBe(refresh._id);
    const session = await Session.findOne({ token: response.body.refreshToken });
    expect(session).toBeTruthy();
    expect(session.user.toString()).toBe(access._id);
  });

  it("rejects an unknown email", async () => {
    const response = await request(app).post("/api/v1/auth/login").send({
      email: uniqueEmail("missing"),
      password: "password123",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid email or password");
  });

  it("rejects a wrong password and does not create a session", async () => {
    const email = uniqueEmail("badpw");
    await registerVerifiedUser({ email });
    const before = await Session.countDocuments();

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "wrong-password" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid Password!");
    expect(await Session.countDocuments()).toBe(before);
  });

  it("rejects login for a Google account that has no password", async () => {
    const user = await createGoogleUser();
    const response = await request(app).post("/api/v1/auth/login").send({
      email: user.email,
      password: "password123",
    });

    expect(response.status).toBe(400);
    expect(await Session.countDocuments({ user: user._id })).toBe(0);
  });
});

describe("DELETE /api/v1/auth/logout", () => {
  it("requires an access token", async () => {
    const response = await request(app).delete("/api/v1/auth/logout");

    expect(response.status).toBe(401);
  });

  it("rejects an expired access token", async () => {
    const { user } = await createLoggedInUser();
    const response = await request(app)
      .delete("/api/v1/auth/logout")
      .set(bearer(expiredAccessTokenFor(user)))
      .set("x-refresh-token", "anything");

    expect(response.status).toBe(401);
  });

  it("deletes the stored session for a valid refresh token", async () => {
    const registered = await registerVerifiedUser({
      email: uniqueEmail("logout"),
    });
    const refreshToken = registered.verified.body.refreshToken;
    const sessionBefore = await Session.findOne({ token: refreshToken });
    expect(sessionBefore).toBeTruthy();

    const response = await request(app)
      .delete("/api/v1/auth/logout")
      .set(bearer(registered.verified.body.token))
      .set("x-refresh-token", refreshToken);

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Logged Out Successfully");
    expect(await Session.findOne({ token: refreshToken })).toBeNull();
  });

  it("rejects logout when the refresh token header is missing", async () => {
    const registered = await registerVerifiedUser({
      email: uniqueEmail("logoutmiss"),
    });
    const response = await request(app)
      .delete("/api/v1/auth/logout")
      .set(bearer(registered.verified.body.token));

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Please provide refresh token");
  });
});

describe("GET /api/v1/auth/refresh-token", () => {
  it("issues a new access token for the session user", async () => {
    const registered = await registerVerifiedUser({
      email: uniqueEmail("refresh"),
    });
    const refreshToken = registered.verified.body.refreshToken;

    const response = await request(app)
      .get("/api/v1/auth/refresh-token")
      .set("x-refresh-token", refreshToken);

    expect(response.status).toBe(200);
    expect(response.body.refreshToken).toBe(refreshToken);
    const access = jwt.verify(response.body.token, process.env.JWT_SECRET);
    expect(access._id).toBe(registered.user._id.toString());
  });

  it("rejects a missing refresh token", async () => {
    const response = await request(app).get("/api/v1/auth/refresh-token");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Invalid Refresh Token");
  });

  it("rejects a malformed refresh token", async () => {
    const response = await request(app)
      .get("/api/v1/auth/refresh-token")
      .set("x-refresh-token", "not-a-jwt");

    expect(response.status).toBe(401);
  });

  it("rejects a forged refresh token", async () => {
    const { user } = await createLoggedInUser();
    const forged = jwt.sign(
      { _id: user._id.toString() },
      "wrong-refresh-secret",
      { expiresIn: "30d" }
    );

    const response = await request(app)
      .get("/api/v1/auth/refresh-token")
      .set("x-refresh-token", forged);

    expect(response.status).toBe(401);
  });

  it("rejects an expired refresh token", async () => {
    const { user } = await createLoggedInUser();
    const expired = refreshTokenFor(user, { expired: true });
    await Session.create({
      user: user._id,
      token: expired,
      expiry: new Date(Date.now() - 1000),
    });

    const response = await request(app)
      .get("/api/v1/auth/refresh-token")
      .set("x-refresh-token", expired);

    expect(response.status).toBe(401);
  });

  it("rejects a refresh token whose session was revoked", async () => {
    const registered = await registerVerifiedUser({
      email: uniqueEmail("revoked"),
    });
    await Session.deleteMany({ user: registered.user._id });

    const response = await request(app)
      .get("/api/v1/auth/refresh-token")
      .set("x-refresh-token", registered.verified.body.refreshToken);

    expect(response.status).toBe(401);
  });
});

describe("POST /api/v1/auth/set-password", () => {
  it("sets the first password for a Google user and returns tokens", async () => {
    const user = await createGoogleUser({ email: uniqueEmail("setpw") });

    const response = await request(app).post("/api/v1/auth/set-password").send({
      email: user.email,
      password: "password123",
    });

    expect(response.status).toBe(201);
    expect(response.body.message).toBe("User Created Successfully");
    const saved = await User.findById(user._id).select("+password");
    expect(await bcrypt.compare("password123", saved.password)).toBe(true);
    expect(await Session.findOne({ user: user._id })).toBeTruthy();
  });

  it("awards 20 referral points when a Google user sets a password", async () => {
    const ambassador = await createUser({ email: uniqueEmail("gogca") });
    const ca = await createCaRequest({
      userId: ambassador._id,
      status: "approved",
      referralCode: "GOOGREF1",
    });
    const user = await createGoogleUser({
      email: uniqueEmail("gogref"),
      referredBy: "GOOGREF1",
    });

    const response = await request(app).post("/api/v1/auth/set-password").send({
      email: user.email,
      password: "password123",
    });

    expect(response.status).toBe(201);
    const updated = await CARequest.findById(ca._id);
    expect(updated.points).toBe(20);
  });

  it("rejects a short password and does not save it", async () => {
    const user = await createGoogleUser({ email: uniqueEmail("shortpw") });
    const response = await request(app).post("/api/v1/auth/set-password").send({
      email: user.email,
      password: "short",
    });

    expect(response.status).toBe(400);
    const saved = await User.findById(user._id).select("+password");
    expect(saved.password).toBeNull();
  });

  it("rejects a second password set", async () => {
    const user = await createGoogleUser({ email: uniqueEmail("twice") });
    await request(app).post("/api/v1/auth/set-password").send({
      email: user.email,
      password: "password123",
    });
    const response = await request(app).post("/api/v1/auth/set-password").send({
      email: user.email,
      password: "anotherpass",
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Password Already Set");
  });

  it("returns 404 when the email is unknown", async () => {
    const response = await request(app).post("/api/v1/auth/set-password").send({
      email: uniqueEmail("nobody"),
      password: "password123",
    });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("User Not Found");
  });

  it("requires proof that the caller owns the Google account", async () => {
    const user = await createGoogleUser({ email: uniqueEmail("unowned") });
    const response = await request(app).post("/api/v1/auth/set-password").send({
      email: user.email,
      password: "password123",
    });

    expect(response.status).toBe(401);
    const saved = await User.findById(user._id).select("+password");
    expect(saved.password).toBeNull();
  });
});
