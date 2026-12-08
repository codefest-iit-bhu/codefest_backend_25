import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import request from "supertest";
import { app } from "../../app.js";
import { User } from "../../models/user.js";
import { Verification } from "../../models/verification.js";
import { Session } from "../../models/session.js";

let sequence = 0;

export function uniqueEmail(prefix = "user") {
  sequence += 1;
  return `${prefix}.${sequence}@example.test`;
}

export function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}

export async function createUser({
  name = "Test User",
  email = uniqueEmail(),
  password = "password123",
  role = "user",
  referredBy,
  institute,
  phone_num,
} = {}) {
  return User.create({
    name,
    email,
    password: await bcrypt.hash(password, 10),
    role,
    referredBy,
    institute,
    phone_num,
  });
}

export async function createGoogleUser({
  name = "Google User",
  email = uniqueEmail("google"),
  referredBy,
} = {}) {
  return User.create({
    name,
    email,
    password: null,
    referredBy,
  });
}

export function accessTokenFor(user, { expiresIn = "30m" } = {}) {
  return jwt.sign({ _id: user._id.toString() }, process.env.JWT_SECRET, {
    expiresIn,
  });
}

export function expiredAccessTokenFor(user) {
  return jwt.sign(
    {
      _id: user._id.toString(),
      exp: Math.floor(Date.now() / 1000) - 60,
    },
    process.env.JWT_SECRET
  );
}

export function refreshTokenFor(user, { expired = false } = {}) {
  const payload = { _id: user._id.toString() };
  if (expired) {
    payload.exp = Math.floor(Date.now() / 1000) - 60;
    return jwt.sign(payload, process.env.JWT_SECRET_REFRESH);
  }
  return jwt.sign(payload, process.env.JWT_SECRET_REFRESH, { expiresIn: "30d" });
}

export async function registerVerifiedUser({
  name = "Verified User",
  email = uniqueEmail("verified"),
  password = "password123",
  referralCode,
} = {}) {
  const signup = await request(app).post("/api/v1/auth/signup").send({
    name,
    email,
    password,
    referralCode,
  });
  const verification = await Verification.findOne({ email });
  const verified = verification
    ? await request(app)
        .post("/api/v1/auth/verify_email")
        .send({ email, otp: String(verification.code) })
    : null;
  const user = await User.findOne({ email });
  return { name, email, password, signup, verification, verified, user };
}

export async function loginUser(email, password) {
  const response = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password });
  return response;
}

export async function createLoggedInUser(overrides = {}) {
  const password = overrides.password || "password123";
  const email = overrides.email || uniqueEmail(overrides.role || "user");
  const user = await createUser({ ...overrides, email, password });
  const response = await loginUser(email, password);
  return {
    user,
    email,
    password,
    response,
    token: response.body.token,
    refreshToken: response.body.refreshToken,
  };
}

export async function sessionFor(userId) {
  return Session.findOne({ user: userId });
}
