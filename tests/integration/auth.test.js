import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import supertest from "supertest";
import { test } from "vitest";
import { app } from "../../app.js";
import { Session } from "../../models/session.js";
import { User } from "../../models/user.js";

const password = "integration-test-password";

async function request(method, path, status, { body, token, refresh } = {}) {
  const pending = supertest(app)[method.toLowerCase()](`/api/v1${path}`);
  if (token) pending.set("Authorization", `Bearer ${token}`);
  if (refresh) pending.set("X-Refresh-Token", refresh);
  if (body) pending.send(body);
  const response = await pending.expect(status);
  return response.body;
}

async function createUser(name, role = "user") {
  return User.create({
    name,
    role,
    email: `${name}@example.invalid`,
    password: await bcrypt.hash(password, 4),
  });
}

function login(user) {
  return request("POST", "/auth/login", 200, {
    body: { email: user.email, password },
  });
}

test("concurrent logins issue distinct sessions and logout revokes only its own session", async () => {
  const user = await createUser("Concurrent");
  const [first, second] = await Promise.all([login(user), login(user)]);
  assert.notEqual(first.refreshToken, second.refreshToken);
  const firstSessionId = jwt.decode(first.refreshToken).jti;
  const secondSessionId = jwt.decode(second.refreshToken).jti;
  assert.ok(firstSessionId);
  assert.ok(secondSessionId);
  assert.notEqual(firstSessionId, secondSessionId);
  assert.equal(await Session.countDocuments({ user: user.id }), 2);

  await request("DELETE", "/auth/logout", 200, { refresh: first.refreshToken });
  assert.equal(await Session.countDocuments({ user: user.id }), 1);
  await request("GET", "/auth/refresh-token", 401, {
    refresh: first.refreshToken,
  });
  const refreshed = await request("GET", "/auth/refresh-token", 200, {
    refresh: second.refreshToken,
  });
  const profile = await request("GET", "/user/me", 200, {
    token: refreshed.token,
  });
  assert.equal(profile._id, user.id);
});

test("logout removes all copies of a legacy refresh token", async () => {
  const user = await createUser("Legacy");
  const token = jwt.sign({ _id: user.id }, process.env.JWT_SECRET_REFRESH, {
    expiresIn: "1h",
  });
  const row = { user: user.id, token, expiry: new Date(Date.now() + 60_000) };
  await Session.create([row, { ...row }]);

  await request("GET", "/auth/refresh-token", 200, { refresh: token });
  await request("DELETE", "/auth/logout", 200, { refresh: token });
  assert.equal(await Session.countDocuments({ user: user.id, token }), 0);
  await request("GET", "/auth/refresh-token", 401, { refresh: token });
});

test("refresh rejects expired sessions, invalid credentials, and deleted accounts", async () => {
  const user = await createUser("Expired");
  const { token, refreshToken } = await login(user);
  await request("GET", "/auth/refresh-token", 401, { refresh: token });
  await Session.updateOne({ token: refreshToken }, { expiry: new Date(0) });
  await request("GET", "/auth/refresh-token", 401, { refresh: refreshToken });

  const active = await login(user);
  await request("DELETE", `/user/${user.id}`, 200, { token: active.token });
  await request("GET", "/auth/refresh-token", 401, {
    refresh: active.refreshToken,
  });
  await request("GET", "/user/me", 401, { token: active.token });
});

test("profile updates accept an unchanged role and reject unauthorized role changes", async () => {
  const user = await createUser("Profile");
  const admin = await createUser("Administrator", "admin");
  const { token } = await login(user);
  const adminLogin = await login(admin);
  const path = `/user/${user.id}`;
  const profile = await request("PATCH", path, 200, {
    token,
    body: { role: "user", institute: "QA Institute", phone_num: "1234567890" },
  });
  assert.equal(profile.role, "user");
  assert.equal(profile.password, undefined);
  await request("PATCH", path, 403, { token, body: { role: "admin" } });
  await request("PATCH", path, 400, { token, body: { phone_num: "123" } });
  await request("PATCH", path, 400, { token, body: { phone_num: 1234567890 } });
  await request("PATCH", "/user/invalid", 400, {
    token: adminLogin.token,
    body: {},
  });
  await request("PATCH", `/user/${new mongoose.Types.ObjectId()}`, 404, {
    token: adminLogin.token,
    body: { institute: "QA Institute" },
  });
  const stored = await User.findById(user.id);
  assert.equal(stored.role, "user");
  assert.equal(stored.institute, "QA Institute");
  assert.equal(stored.phone_num, "1234567890");
  await request("PATCH", path, 200, {
    token: adminLogin.token,
    body: { role: "admin" },
  });
  await request("GET", "/user/all", 200, { token });
});

test("rejects a wrong password without creating a session", async () => {
  const user = await createUser("BadLogin");
  await request("POST", "/auth/login", 400, {
    body: { email: user.email, password: "incorrect-password" },
  });
  assert.equal(await Session.countDocuments({ user: user.id }), 0);
});

test("requires sign-in for the user profile and admin privileges for the user list", async () => {
  await request("GET", "/user/me", 401);
  const user = await createUser("RegularUser");
  const { token } = await login(user);
  await request("GET", "/user/all", 403, { token });
});
