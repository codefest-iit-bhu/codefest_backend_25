import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { Session } from "../../models/session.js";
import { User } from "../../models/user.js";
import {
  bearer,
  createLoggedInUser,
  expiredAccessTokenFor,
  uniqueEmail,
} from "../helpers/auth.js";

describe("GET /api/v1/user/all", () => {
  it("returns every user to an admin and hides passwords", async () => {
    const admin = await createLoggedInUser({
      role: "admin",
      email: uniqueEmail("admin"),
    });
    await createLoggedInUser({ email: uniqueEmail("plain") });

    const response = await request(app)
      .get("/api/v1/user/all")
      .set(bearer(admin.token));

    expect(response.status).toBe(200);
    expect(response.body.length).toBeGreaterThanOrEqual(2);
    for (const user of response.body) {
      expect(user.password).toBeUndefined();
      expect(user.email).toBeTruthy();
    }
  });

  it("rejects a normal user", async () => {
    const user = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/user/all")
      .set(bearer(user.token));

    expect(response.status).toBe(403);
    expect(response.body.error).toMatch(/not allowed to access users/);
  });

  it("rejects a missing token", async () => {
    const response = await request(app).get("/api/v1/user/all");
    expect(response.status).toBe(401);
  });
});

describe("GET /api/v1/user/me", () => {
  it("returns the signed-in profile without a password", async () => {
    const account = await createLoggedInUser({
      name: "Profile User",
      email: uniqueEmail("me"),
    });

    const response = await request(app)
      .get("/api/v1/user/me")
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body.email).toBe(account.email);
    expect(response.body.name).toBe("Profile User");
    expect(response.body.password).toBeUndefined();
  });

  it("rejects an expired token", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .get("/api/v1/user/me")
      .set(bearer(expiredAccessTokenFor(account.user)));

    expect(response.status).toBe(401);
  });

  it("rejects a token whose user has been deleted", async () => {
    const account = await createLoggedInUser();
    await User.findByIdAndDelete(account.user._id);

    const response = await request(app)
      .get("/api/v1/user/me")
      .set(bearer(account.token));

    expect(response.status).toBe(401);
  });
});

describe("PATCH /api/v1/user/:id", () => {
  it("lets a user update their own institute and phone number", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .patch(`/api/v1/user/${account.user._id}`)
      .set(bearer(account.token))
      .send({ role: "user", institute: "IIT BHU", phone_num: "9876543210" });

    expect(response.status).toBe(200);
    expect(response.body.institute).toBe("IIT BHU");
    expect(response.body.phone_num).toBe("9876543210");
    expect(response.body.password).toBeUndefined();
    const saved = await User.findById(account.user._id);
    expect(saved.institute).toBe("IIT BHU");
    expect(saved.role).toBe("user");
  });

  it("lets an admin update another user", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const member = await createLoggedInUser();

    const response = await request(app)
      .patch(`/api/v1/user/${member.user._id}`)
      .set(bearer(admin.token))
      .send({ role: "user", institute: "Admin Set" });

    expect(response.status).toBe(200);
    const saved = await User.findById(member.user._id);
    expect(saved.institute).toBe("Admin Set");
  });

  it("rejects a user who edits someone else", async () => {
    const actor = await createLoggedInUser();
    const other = await createLoggedInUser();
    const response = await request(app)
      .patch(`/api/v1/user/${other.user._id}`)
      .set(bearer(actor.token))
      .send({ role: "user", institute: "Nope" });

    expect(response.status).toBe(403);
    const saved = await User.findById(other.user._id);
    expect(saved.institute).toBeUndefined();
  });

  it("rejects a normal user who tries to become an admin", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .patch(`/api/v1/user/${account.user._id}`)
      .set(bearer(account.token))
      .send({ role: "admin" });

    expect(response.status).toBe(403);
    const saved = await User.findById(account.user._id);
    expect(saved.role).toBe("user");
  });

  it("rejects an unknown role", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .patch(`/api/v1/user/${account.user._id}`)
      .set(bearer(account.token))
      .send({ role: "owner" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid role");
  });

  it("rejects a phone number that is not 10 characters", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .patch(`/api/v1/user/${account.user._id}`)
      .set(bearer(account.token))
      .send({ role: "user", phone_num: "123" });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/10 characters/);
    const saved = await User.findById(account.user._id);
    expect(saved.phone_num).toBeUndefined();
  });

  it("rejects a missing user", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const missing = new mongoose.Types.ObjectId();
    const response = await request(app)
      .patch(`/api/v1/user/${missing}`)
      .set(bearer(admin.token))
      .send({ role: "user", institute: "Ghost" });

    expect(response.status).toBe(404);
  });

  it("rejects a malformed user id", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const response = await request(app)
      .patch("/api/v1/user/not-an-id")
      .set(bearer(admin.token))
      .send({ role: "user" });

    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/v1/user/:id", () => {
  it("lets a user delete their own account", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .delete(`/api/v1/user/${account.user._id}`)
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("User deleted successfully");
    expect(await User.findById(account.user._id)).toBeNull();
  });

  it("lets an admin delete another user", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const member = await createLoggedInUser();
    const response = await request(app)
      .delete(`/api/v1/user/${member.user._id}`)
      .set(bearer(admin.token));

    expect(response.status).toBe(200);
    expect(await User.findById(member.user._id)).toBeNull();
    expect(await User.findById(admin.user._id)).toBeTruthy();
  });

  it("rejects deletion of another user by a normal user", async () => {
    const actor = await createLoggedInUser();
    const other = await createLoggedInUser();
    const response = await request(app)
      .delete(`/api/v1/user/${other.user._id}`)
      .set(bearer(actor.token));

    expect(response.status).toBe(403);
    expect(await User.findById(other.user._id)).toBeTruthy();
  });

  it("rejects a malformed user id that does not belong to the caller", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .delete("/api/v1/user/not-an-id")
      .set(bearer(account.token));

    expect(response.status).toBe(403);
    expect(await User.findById(account.user._id)).toBeTruthy();
  });

  it("rejects a token after the user is deleted", async () => {
    const account = await createLoggedInUser();
    await request(app)
      .delete(`/api/v1/user/${account.user._id}`)
      .set(bearer(account.token));

    const response = await request(app)
      .get("/api/v1/user/me")
      .set(bearer(account.token));

    expect(response.status).toBe(401);
    expect(
      jwt.decode(account.token)._id
    ).toBe(account.user._id.toString());
    expect(await Session.findOne({ user: account.user._id })).toBeTruthy();
  });
});
