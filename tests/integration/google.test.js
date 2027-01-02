import passport from "passport";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { app } from "../../app.js";
import { Session } from "../../models/session.js";
import { User } from "../../models/user.js";
import { createAccount } from "../helpers/account.js";

const startUrl = "/api/v1/Oauth2/google";
const callbackUrl = `${startUrl}/callback`;
const frontendUrl = "http://127.0.0.1:5173/";
const googleProfile = {
  id: "test-google-id",
  displayName: "Google Student",
  emails: [{ value: "google-student@example.test" }],
};

function mockGoogleResponse() {
  // Keep Passport's real strategy, state handling, and verify callback.
  const strategy = passport._strategy("google");
  const exchange = vi
    .spyOn(strategy._oauth2, "getOAuthAccessToken")
    .mockImplementation((_code, _params, done) =>
      done(null, "google-test-access", "google-test-refresh", {})
    );
  vi.spyOn(strategy, "userProfile").mockImplementation((_token, done) =>
    done(null, googleProfile)
  );
  return exchange;
}

afterEach(() => vi.restoreAllMocks());

it("redirects to Google with the test client, callback, scope, and state", async () => {
  const response = await request(app)
    .get(startUrl)
    .set("Referer", frontendUrl)
    .query({ referralCode: "TESTCODE" })
    .expect(302);
  const location = new URL(response.headers.location);
  expect(location.origin + location.pathname).toBe(
    "https://accounts.google.com/o/oauth2/v2/auth"
  );
  expect(location.searchParams.get("client_id")).toBe(
    process.env.GOOGLE_CLIENT_ID
  );
  expect(location.searchParams.get("redirect_uri")).toBe(
    process.env.BACKEND_URL + callbackUrl
  );
  expect(location.searchParams.get("scope").split(" ")).toEqual([
    "profile",
    "email",
  ]);
  expect(JSON.parse(location.searchParams.get("state"))).toEqual({
    frontendUrl,
    referralCode: "TESTCODE",
  });
});

it("creates a Google account, sets its password, and signs it in on a later callback", async () => {
  const exchange = mockGoogleResponse();
  const email = googleProfile.emails[0].value;
  const state = JSON.stringify({ frontendUrl });
  const first = await request(app)
    .get(callbackUrl)
    .query({ code: "test-code", state })
    .expect(302);
  expect(exchange).toHaveBeenCalledTimes(1);
  const setup = new URL(first.headers.location);
  expect(setup.origin + setup.pathname).toBe(`${frontendUrl}setPassword`);
  expect(setup.searchParams.get("email")).toBe(email);
  const user = await User.findOne({ email }).select("+password");
  expect(user).toMatchObject({
    name: googleProfile.displayName,
    password: null,
  });

  await request(app)
    .post("/api/v1/auth/set-password")
    .send({ email, password: "test-password" })
    .expect(201);
  await request(app)
    .post("/api/v1/auth/set-password")
    .send({ email, password: "another-password" })
    .expect(400);

  const second = await request(app)
    .get(callbackUrl)
    .query({ code: "second-test-code", state })
    .expect(302);
  const redirect = new URL(second.headers.location);
  expect(redirect.origin + redirect.pathname).toBe(
    `${frontendUrl}backend_redirect`
  );
  const token = redirect.searchParams.get("token");
  const refreshToken = redirect.searchParams.get("refreshToken");
  expect(token).toBeTruthy();
  expect(refreshToken).toBeTruthy();
  expect(await User.countDocuments({ email })).toBe(1);
  expect(
    await Session.exists({ user: user.id, token: refreshToken })
  ).toBeTruthy();

  const profile = await request(app)
    .get("/api/v1/user/me")
    .auth(token, { type: "bearer" })
    .expect(200);
  expect(profile.body.email).toBe(email);
});

it("redirects a denied Google sign-in without exchanging a code or creating a user", async () => {
  const exchange = mockGoogleResponse();
  const denied = await request(app)
    .get(callbackUrl)
    .query({ error: "access_denied" })
    .expect(302);

  expect(denied.headers.location).toBe(
    `${frontendUrl}backend_redirect?error=unknown`
  );
  expect(exchange).not.toHaveBeenCalled();
  expect(await User.countDocuments()).toBe(0);
});

it("carries a CA return destination through each Google callback without signup attribution", async () => {
  mockGoogleResponse();
  const returnTo = "/ca-register?referralCode=CAINVITE";
  const start = await request(app)
    .get(startUrl)
    .query({ returnTo })
    .expect(302);
  const state = new URL(start.headers.location).searchParams.get("state");
  expect(JSON.parse(state).returnTo).toBe(returnTo);
  const first = await request(app)
    .get(callbackUrl)
    .query({ code: "test-code", state })
    .expect(302);
  const setup = new URL(first.headers.location);
  expect(setup.pathname).toBe("/setPassword");
  expect(setup.searchParams.get("returnTo")).toBe(returnTo);
  expect(
    (await User.findOne({ email: googleProfile.emails[0].value })).referredBy
  ).toBeUndefined();
  await request(app)
    .post("/api/v1/auth/set-password")
    .send({ email: googleProfile.emails[0].value, password: "test-password" })
    .expect(201);
  const second = await request(app)
    .get(callbackUrl)
    .query({ code: "second-code", state })
    .expect(302);
  const redirect = new URL(second.headers.location);
  expect(redirect.pathname).toBe("/backend_redirect");
  expect(redirect.searchParams.get("returnTo")).toBe(returnTo);
});

it("credits completed Google signups with normalized referral codes", async () => {
  mockGoogleResponse();
  const referrer = await createAccount("Google Referrer");
  const { body: ca } = await referrer
    .request("post", "/ca")
    .send({ institute: "Institute" })
    .expect(201);
  const email = googleProfile.emails[0].value;
  await request(app)
    .get(callbackUrl)
    .query({
      code: "test-code",
      state: JSON.stringify({
        referralCode: ` ${ca.referralCode.toLowerCase()} `,
      }),
    })
    .expect(302);

  expect((await referrer.request("get", "/ca/my")).body.points).toBe(0);
  const complete = () =>
    request(app)
      .post("/api/v1/auth/set-password")
      .send({ email, password: "test-password" });
  await complete().expect(201);
  await complete().expect(400);
  expect((await User.findOne({ email })).referredBy).toBe(ca.referralCode);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(20);
});
