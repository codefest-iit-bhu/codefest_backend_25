import request from "supertest";
import { expect, it } from "vitest";
import { app } from "../../app.js";
import { Referral } from "../../models/ca_winzo_referrals.js";
import { createAccount } from "../helpers/account.js";

it("approves a campus ambassador and records verified Winzo referrals", async () => {
  const student = await createAccount("Student");
  const admin = await createAccount("Admin", "admin");
  const application = { institute: "Test Institute" };

  await student.request("get", "/ca/my").expect(200, {});
  const registered = await student
    .request("post", "/ca")
    .send(application)
    .expect(201);
  const { _id: applicationId, referralCode } = registered.body;
  expect(registered.body.status).toBe("pending");
  expect(referralCode).toMatch(/^[A-Z0-9]{8}$/);
  await student.request("post", "/ca").send(application).expect(400);
  await student.request("get", "/ca/all").expect(403);
  await student
    .request("patch", `/ca/${applicationId}`)
    .send({ status: "approved" })
    .expect(403);
  await student
    .request("post", "/winzo/referrals")
    .send({ name: "Friend" })
    .expect(403);

  const applications = await admin.request("get", "/ca/all").expect(200);
  expect(applications.body.map(({ _id }) => _id)).toEqual([applicationId]);
  await admin
    .request("patch", `/ca/${applicationId}`)
    .send({ status: "approved" })
    .expect(200);
  const approved = await student.request("get", "/ca/my").expect(200);
  expect(approved.body).toMatchObject({
    _id: applicationId,
    status: "approved",
  });
  const leaderboard = await request(app)
    .get("/api/v1/ca/leaderboard")
    .expect(200);
  expect(leaderboard.body).toEqual([
    { name: "Student", ...application, points: 0 },
  ]);

  const created = await student
    .request("post", "/winzo/referrals")
    .send({ name: "Friend" })
    .expect(201);
  const { _id: referralId, username } = created.body;
  expect(created.body).toMatchObject({
    referredBy: referralCode,
    isVerified: false,
  });
  const renamed = await student
    .request("patch", `/winzo/referral/${referralId}`)
    .send({ name: "Friend Updated" })
    .expect(200);
  expect(renamed.body).toMatchObject({
    _id: referralId,
    name: "Friend Updated",
  });

  await student
    .request("patch", "/winzo/points")
    .send({ text: username })
    .expect(403);
  await admin
    .request("patch", "/winzo/points")
    .send({ text: username.toUpperCase() })
    .expect(200);
  const referrals = await student
    .request("get", "/winzo/referrals")
    .expect(200);
  expect(referrals.body).toHaveLength(1);
  expect(referrals.body[0]).toMatchObject({
    _id: referralId,
    isVerified: true,
  });
  const points = await student.request("get", "/winzo/leaderboard").expect(200);
  expect(points.body).toEqual([
    { name: "Student", ...application, points: 10 },
  ]);
  expect((await Referral.findById(referralId)).isVerified).toBe(true);
});
