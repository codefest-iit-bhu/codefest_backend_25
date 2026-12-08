import jwt from "jsonwebtoken";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { Session } from "../../models/session.js";
import { User } from "../../models/user.js";
import { createUser, uniqueEmail } from "../helpers/auth.js";
import {
  installGoogleNetworkGuard,
  mockGoogleProfile,
  mockGoogleTokenFailure,
} from "../mocks/googleOAuth.js";

installGoogleNetworkGuard();

function callbackState(frontendUrl, referralCode) {
  return JSON.stringify({ frontendUrl, referralCode });
}

describe("GET /api/v1/Oauth2/google", () => {
  it("redirects to Google and carries the referral code and frontend URL in state", async () => {
    const response = await request(app)
      .get("/api/v1/Oauth2/google")
      .query({ referralCode: "REFCODE1" })
      .set("Referer", "http://127.0.0.1:5173/")
      .redirects(0);

    expect(response.status).toBe(302);
    const location = new URL(response.headers.location);
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.pathname).toBe("/o/oauth2/v2/auth");
    const state = JSON.parse(location.searchParams.get("state"));
    expect(state.referralCode).toBe("REFCODE1");
    expect(state.frontendUrl).toBe("http://127.0.0.1:5173/");
    expect(location.searchParams.get("client_id")).toBe("test-google-client-id");
  });
});

describe("GET /api/v1/Oauth2/google/callback", () => {
  it("creates a new Google user and redirects to the password page", async () => {
    const email = uniqueEmail("newgoogle");
    mockGoogleProfile({ email, name: "New Google" });
    const state = callbackState("http://127.0.0.1:5173/", "REFCODE1");

    const response = await request(app)
      .get("/api/v1/Oauth2/google/callback")
      .query({ code: "fake-code", state })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe(
      `http://127.0.0.1:5173/setPassword?email=${email}`
    );
    const user = await User.findOne({ email }).select("+password");
    expect(user.name).toBe("New Google");
    expect(user.password).toBeNull();
    expect(user.referredBy).toBe("REFCODE1");
  });

  it("logs in an existing Google user who already has a password", async () => {
    const email = uniqueEmail("oldgoogle");
    await createUser({ name: "Existing Google", email, password: "password123" });
    mockGoogleProfile({ email, name: "Existing Google" });
    const state = callbackState("http://127.0.0.1:5173/", "");

    const response = await request(app)
      .get("/api/v1/Oauth2/google/callback")
      .query({ code: "fake-code", state })
      .redirects(0);

    expect(response.status).toBe(302);
    const location = new URL(response.headers.location);
    expect(location.origin + location.pathname).toBe(
      "http://127.0.0.1:5173/backend_redirect"
    );
    const token = location.searchParams.get("token");
    const refreshToken = location.searchParams.get("refreshToken");
    const access = jwt.verify(token, process.env.JWT_SECRET);
    const refresh = jwt.verify(refreshToken, process.env.JWT_SECRET_REFRESH);
    expect(access._id).toBe(refresh._id);
    const user = await User.findOne({ email });
    expect(access._id).toBe(user._id.toString());
    expect(await Session.findOne({ token: refreshToken })).toBeTruthy();
  });

  it("does not replace an existing password when the same Google email returns", async () => {
    const email = uniqueEmail("keeppw");
    const existing = await createUser({ email, password: "password123" });
    mockGoogleProfile({ email, name: "Same Person" });

    await request(app)
      .get("/api/v1/Oauth2/google/callback")
      .query({
        code: "fake-code",
        state: callbackState("http://127.0.0.1:5173/", "SHOULDNOT"),
      })
      .redirects(0);

    const saved = await User.findById(existing._id).select("+password");
    expect(saved.password).toBeTruthy();
    expect(saved.referredBy).toBeUndefined();
  });

  it("redirects authentication failures to the frontend error page", async () => {
    mockGoogleTokenFailure();
    const response = await request(app)
      .get("/api/v1/Oauth2/google/callback")
      .query({
        code: "bad-code",
        state: callbackState("http://127.0.0.1:5173/", ""),
      })
      .redirects(0);

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain("backend_redirect?error=unknown");
    expect(await User.countDocuments()).toBe(0);
  });

  it("rejects a malformed OAuth state", async () => {
    mockGoogleProfile({ email: uniqueEmail("badstate"), name: "Bad State" });
    const response = await request(app)
      .get("/api/v1/Oauth2/google/callback")
      .query({ code: "fake-code", state: "not-json" });

    expect(response.status).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });

  it("rejects a frontend redirect that is not the configured frontend", async () => {
    const email = uniqueEmail("evil");
    mockGoogleProfile({ email, name: "Evil Redirect" });
    const response = await request(app)
      .get("/api/v1/Oauth2/google/callback")
      .query({
        code: "fake-code",
        state: callbackState("https://evil.example/", ""),
      })
      .redirects(0);

    expect(response.status).toBe(400);
    expect(response.headers.location || "").not.toContain("evil.example");
  });
});
