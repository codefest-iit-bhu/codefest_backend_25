import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoBinary } from "mongodb-memory-server";
import { Session } from "../models/session.js";
import { User } from "../models/user.js";

const refreshSecret = "integration-test-refresh";
const password = "integration-test-password";
let mongo;
let mongoExited;
let directory;
let server;
let baseUrl;

async function listen(listener) {
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  return listener.address().port;
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "codefest-auth-test-"));
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const uri = `mongodb://127.0.0.1:${port}/codefest_auth_test`;

  const mongoLog = join(directory, "mongod.log");
  const binary = process.env.MONGOD_BINARY || (await MongoBinary.getPath());
  mongo = spawn(
    binary,
    [
      "--bind_ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--dbpath",
      directory,
      "--logpath",
      mongoLog,
    ],
    { stdio: "ignore" }
  );
  await once(mongo, "spawn");
  mongoExited = once(mongo, "close");
  await Promise.race([
    mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 }),
    mongoExited.then(([code]) => {
      throw new Error(
        `Test MongoDB exited during startup with code ${code}. Check MONGOD_BINARY and local socket access.`
      );
    }),
  ]);

  Object.assign(process.env, {
    NODE_ENV: "development",
    PORT: "0",
    LOCAL_MONGO_URI: uri,
    LOCAL_BACKEND_URL: "http://127.0.0.1",
    LOCAL_FRONTEND_URL: "http://127.0.0.1/",
    GOOGLE_CLIENT_ID: "integration-test-id",
    GOOGLE_CLIENT_SECRET: "integration-test-secret",
    JWT_SECRET: "integration-test-access",
    JWT_SECRET_REFRESH: refreshSecret,
  });
  const { app } = await import("../app.js");
  server = createHttpServer(app);
  baseUrl = `http://127.0.0.1:${await listen(server)}/api/v1`;
});

after(async () => {
  if (server?.listening)
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  await mongoose.disconnect();
  if (mongo?.pid) {
    mongo.kill();
    await mongoExited;
  }
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function request(method, path, status, { body, token, refresh } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (refresh) headers["X-Refresh-Token"] = refresh;
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(baseUrl + path, {
    method,
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  assert.equal(
    response.status,
    status,
    `${method} ${path}: ${result.error || result.message}`
  );
  return result;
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
  const token = jwt.sign({ _id: user.id }, refreshSecret, { expiresIn: "1h" });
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
