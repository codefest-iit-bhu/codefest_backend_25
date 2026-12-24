import bcrypt from "bcrypt";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { app } from "../../app.js";
import { User } from "../../models/user.js";
import { Verification } from "../../models/verification.js";
import { createTransport, sendMail } from "../mocks/email.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const signup = {
  name: "Test Student",
  email: "student@example.test",
  password: "integration-test-password",
};

it("signs up, verifies email, and uses the issued access token", async () => {
  await request(app).post("/api/v1/auth/signup").send(signup).expect(200);
  const verification = await Verification.findOne({ email: signup.email });
  expect(verification?.code).toMatch(/^\d{6}$/);
  expect(await bcrypt.compare(signup.password, verification.password)).toBe(
    true
  );
  expect(await User.exists({ email: signup.email })).toBeNull();
  expect(createTransport).toHaveBeenCalledExactlyOnceWith({
    host: "127.0.0.1",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: "test-smtp-username", pass: "test-smtp-password" },
  });
  expect(sendMail).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      from: { name: "Codefest Test", address: "noreply@example.test" },
      to: { address: signup.email, name: signup.name },
      html: expect.stringContaining(verification.code),
    })
  );

  const verifyUrl = "/api/v1/auth/verify_email";
  const incorrectCode = verification.code === "111111" ? "222222" : "111111";
  await request(app)
    .post(verifyUrl)
    .send({ email: signup.email, otp: incorrectCode })
    .expect(400);
  expect(await User.exists({ email: signup.email })).toBeNull();

  const verified = await request(app)
    .post(verifyUrl)
    .send({ email: signup.email, otp: verification.code })
    .expect(201);
  expect(verified.body).toMatchObject({
    success: true,
    token: expect.any(String),
    refreshToken: expect.any(String),
  });
  expect(await Verification.exists({ email: signup.email })).toBeNull();

  const profile = await request(app)
    .get("/api/v1/user/me")
    .auth(verified.body.token, { type: "bearer" })
    .expect(200);
  expect(profile.body).toMatchObject({ email: signup.email, role: "user" });
  expect(profile.body).not.toHaveProperty("password");

  await request(app).post("/api/v1/auth/signup").send(signup).expect(400);
  expect(sendMail).toHaveBeenCalledTimes(1);
});

it("does not save a pending signup if the email service fails", async () => {
  const emailError = new Error("Test mail rejection");
  const logError = vi.spyOn(console, "error").mockImplementation(() => {});
  sendMail.mockRejectedValueOnce(emailError);
  await request(app).post("/api/v1/auth/signup").send(signup).expect(500);

  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(logError).toHaveBeenCalledWith("Error sending email:", emailError);
  expect(await Verification.exists({ email: signup.email })).toBeNull();
  expect(await User.exists({ email: signup.email })).toBeNull();
});

it("fails signup before opening SMTP if SES credentials are missing", async () => {
  vi.stubEnv("SES_SMTP_PASSWORD", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  await request(app).post("/api/v1/auth/signup").send(signup).expect(500);

  expect(createTransport).not.toHaveBeenCalled();
  expect(await Verification.exists({ email: signup.email })).toBeNull();
});
