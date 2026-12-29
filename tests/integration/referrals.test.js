import request from "supertest";
import { expect, it, vi } from "vitest";
import { app } from "../../app.js";
import { Referral } from "../../models/ca_winzo_referrals.js";
import { CARequest } from "../../models/ca_request.js";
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

async function apply(account, fields = {}) {
  return account
    .request("post", "/ca")
    .send({ institute: "Institute", ...fields });
}

it("accepts blank or normalized CA codes and rejects new unknown values", async () => {
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  await apply(referrer, { ca_brought_by: "  " }).then((response) => {
    expect(response.status).toBe(201);
    expect(response.body.ca_brought_by || "").toBe("");
  });
  const { referralCode } = (await referrer.request("get", "/ca/my")).body;
  await applicant
    .request("post", "/ca")
    .send({ institute: "Institute", ca_brought_by: "made up" })
    .expect(400);
  const response = await apply(applicant, {
    ca_brought_by: `  ${referralCode.toLowerCase()}  `,
  });
  expect(response.status).toBe(201);
  expect(response.body.ca_brought_by).toBe(referralCode);
  await applicant
    .request("patch", `/ca/${response.body._id}`)
    .send({ ca_brought_by: response.body.referralCode.toLowerCase() })
    .expect(400);
  await applicant
    .request("patch", `/ca/${response.body._id}`)
    .send({ ca_brought_by: "" })
    .expect(200);
  expect(
    (await applicant.request("get", "/ca/my")).body.ca_brought_by || ""
  ).toBe("");
});

it("protects application ownership and allows an owner to edit a legacy referral", async () => {
  const owner = await createAccount("Owner");
  const other = await createAccount("Other");
  const admin = await createAccount("Admin", "admin");
  const { _id } = (await apply(owner)).body;
  await CARequest.updateOne({ _id }, { ca_brought_by: "Legacy name" });
  const path = `/ca/${_id}`;
  await other
    .request("patch", path)
    .send({ institute: "Wrong owner", status: "pending" })
    .expect(403);
  await owner.request("patch", path).send({ status: "rejected" }).expect(403);
  const edited = await owner
    .request("patch", path)
    .send({ institute: "Updated", ca_brought_by: "Legacy name" })
    .expect(200);
  expect(edited.body).toMatchObject({
    institute: "Updated",
    ca_brought_by: "Legacy name",
  });
  await admin
    .request("patch", path)
    .send({ institute: "Admin Updated" })
    .expect(200);
  expect((await owner.request("get", "/ca/my")).body.institute).toBe(
    "Admin Updated"
  );
});

it("credits concurrent approvals once, reverses once, and exposes rates on request", async () => {
  const admin = await createAccount("Admin", "admin");
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const { referralCode } = (await apply(referrer)).body;
  const { _id } = (await apply(applicant, { ca_brought_by: referralCode }))
    .body;
  const path = `/ca/${_id}`;
  const change = (status) => admin.request("patch", path).send({ status });
  await Promise.all(
    Array.from({ length: 5 }, () => change("approved").expect(200))
  );
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(50);
  await change("invalid").expect(400);
  expect((await applicant.request("get", "/ca/my")).body.status).toBe(
    "approved"
  );
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(50);
  const base = "/api/v1/ca/leaderboard";
  const legacy = await request(app).get(base).expect(200);
  expect(legacy.body).toEqual([
    { name: "Referrer", institute: "Institute", points: 50 },
    { name: "Applicant", institute: "Institute", points: 0 },
  ]);
  const extended = await request(app)
    .get(base)
    .query({ includeScoring: "true" })
    .expect(200);
  expect(extended.body).toEqual({
    entries: legacy.body,
    scoring: {
      caApplicationApproval: 50,
      accountSignup: 20,
      eventRegistration: 10,
    },
  });
  await Promise.all([
    change("rejected").expect(200),
    change("rejected").expect(200),
  ]);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(0);
  await change("approved").expect(200);
  await applicant
    .request("patch", path)
    .send({ status: "pending" })
    .expect(200);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(0);
});

it("rolls back the application when the approval credit write fails", async () => {
  const admin = await createAccount("Admin", "admin");
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const { referralCode } = (await apply(referrer)).body;
  const { _id } = (await apply(applicant, { ca_brought_by: referralCode }))
    .body;
  const fail = vi
    .spyOn(CARequest.collection, "findOneAndUpdate")
    .mockRejectedValueOnce(new Error("Test credit write failed"));
  try {
    await admin
      .request("patch", `/ca/${_id}`)
      .send({ status: "approved" })
      .expect(500);
    expect((await applicant.request("get", "/ca/my")).body.status).toBe(
      "pending"
    );
    expect((await referrer.request("get", "/ca/my")).body.points).toBe(0);
  } finally {
    fail.mockRestore();
  }
});
