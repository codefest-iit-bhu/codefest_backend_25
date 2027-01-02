import request from "supertest";
import { expect, it, vi } from "vitest";
import { app } from "../../app.js";
import { Referral } from "../../models/ca_winzo_referrals.js";
import { CARequest } from "../../models/ca_request.js";
import { User } from "../../models/user.js";
import { Events } from "../../models/events.js";
import { Members } from "../../models/members.js";
import { reconcileCAPoints } from "../../scripts/updateCAPoints.js";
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

function apply(account, fields = {}) {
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
    .expect(403);
  await applicant
    .request("patch", `/ca/${response.body._id}`)
    .send({ ca_brought_by: "" })
    .expect(403);
  expect(
    (await applicant.request("get", "/ca/my")).body.ca_brought_by || ""
  ).toBe(referralCode);
});

it("protects application ownership and lets an owner edit details while keeping a legacy referral", async () => {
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

it("accepts a CA invite on the first application from an existing account and locks the referral after submission", async () => {
  const first = await createAccount("First");
  const second = await createAccount("Second");
  const applicant = await createAccount("Existing Applicant");
  const admin = await createAccount("Admin", "admin");
  const { body: firstCA } = await apply(first).expect(201);
  const { body: secondCA } = await apply(second).expect(201);
  await User.findByIdAndUpdate(applicant.id, {
    referredBy: secondCA.referralCode,
  });

  const attempts = await Promise.all([
    apply(applicant, { ca_brought_by: firstCA.referralCode }),
    apply(applicant, { ca_brought_by: firstCA.referralCode }),
  ]);
  expect(attempts.map(({ status }) => status).sort()).toEqual([201, 400]);
  const { body: application } = attempts.find(({ status }) => status === 201);
  expect(await CARequest.countDocuments({ user: applicant.id })).toBe(1);
  expect(application.ca_brought_by).toBe(firstCA.referralCode);
  const path = `/ca/${application._id}`;
  await applicant
    .request("patch", path)
    .send({ ca_brought_by: secondCA.referralCode, status: "pending" })
    .expect(403);
  await applicant
    .request("patch", path)
    .send({ institute: "Updated Institute", status: "pending" })
    .expect(200);
  await admin.request("patch", path).send({ status: "approved" }).expect(200);
  expect((await first.request("get", "/ca/my")).body.points).toBe(50);
  expect((await second.request("get", "/ca/my")).body.points).toBe(0);
});

it("keeps a first application with no invite blank when the applicant follows a later invite", async () => {
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const admin = await createAccount("Admin", "admin");
  const { body: ca } = await apply(referrer).expect(201);
  const { body: application } = await apply(applicant).expect(201);
  const path = `/ca/${application._id}`;
  await apply(applicant, { ca_brought_by: ca.referralCode }).expect(400);
  await applicant
    .request("patch", path)
    .send({ ca_brought_by: ca.referralCode })
    .expect(403);
  await admin.request("patch", path).send({ status: "approved" }).expect(200);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(0);
  await admin
    .request("patch", path)
    .send({ ca_brought_by: ca.referralCode })
    .expect(200);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(50);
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

it("lists every applicant with an existing account, including zero-point and legacy rows", async () => {
  const admin = await createAccount("Admin", "admin");
  const approved = await createAccount("Approved");
  const pending = await createAccount("Pending");
  const rejected = await createAccount("Rejected");
  const orphan = await createAccount("Orphan");
  const { body: approvedCA } = await apply(approved);
  await apply(pending);
  const { body: rejectedCA } = await apply(rejected);
  const { body: orphanCA } = await apply(orphan);
  await admin
    .request("patch", `/ca/${approvedCA._id}`)
    .send({ status: "approved" })
    .expect(200);
  await admin
    .request("patch", `/ca/${rejectedCA._id}`)
    .send({ status: "rejected" })
    .expect(200);
  await CARequest.findByIdAndUpdate(rejectedCA._id, { $unset: { points: 1 } });
  await CARequest.findByIdAndUpdate(orphanCA._id, { points: 100 });
  await User.findByIdAndDelete(orphan.id);

  const { body } = await request(app).get("/api/v1/ca/leaderboard").expect(200);
  expect(body).toEqual([
    { name: "Approved", institute: "Institute", points: 0 },
    { name: "Pending", institute: "Institute", points: 0 },
    { name: "Rejected", institute: "Institute", points: 0 },
  ]);
});

it("previews and repairs existing totals from saved referrals without adding points twice", async () => {
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const incomplete = await createAccount("Incomplete");
  const admin = await createAccount("Admin", "admin");
  const { body: ca } = await apply(referrer);
  const legacyCode = ` ${ca.referralCode.toLowerCase()} `;
  const { body: application } = await apply(applicant);
  await User.findByIdAndUpdate(applicant.id, {
    password: "already-set",
    referredBy: legacyCode,
  });
  await User.findByIdAndUpdate(incomplete.id, {
    password: null,
    referredBy: legacyCode,
  });
  await CARequest.collection.updateOne(
    { _id: (await CARequest.findById(application._id))._id },
    { $set: { status: "approved", ca_brought_by: legacyCode } }
  );
  const event = await Events.create({
    eventId: "existing-event",
    eventDeadline: new Date(Date.now() + 60_000),
    maxMembers: 1,
    registrations_open: true,
  });
  const {
    body: { teamCode },
  } = await applicant
    .request("post", "/team/create")
    .send({ eventId: event.eventId, teamName: "Existing Team" })
    .expect(201);
  const member = await Members.findOne({ user: applicant.id });
  await Members.create({
    user: applicant.id,
    team: member._id,
    event: event._id,
  });
  await CARequest.findByIdAndUpdate(ca._id, { points: 5, winzo_points: 70 });

  const preview = await reconcileCAPoints();
  expect(preview).toHaveLength(2);
  expect(preview.find(({ id }) => id.toString() === ca._id)).toMatchObject({
    previousPoints: 5,
    points: 80,
  });
  expect(
    preview.find(({ id }) => id.toString() === application._id)
  ).toMatchObject({
    creditedReferralCode: ca.referralCode,
  });
  expect((await CARequest.findById(ca._id)).points).toBe(5);
  expect(await reconcileCAPoints({ apply: true })).toEqual(preview);
  expect(await reconcileCAPoints({ apply: true })).toEqual([]);
  expect(await CARequest.findById(ca._id)).toMatchObject({
    points: 80,
    winzo_points: 70,
  });
  await admin
    .request("patch", `/ca/${application._id}`)
    .send({ status: "rejected" })
    .expect(200);
  await applicant.request("delete", "/team").send({ teamCode }).expect(200);
  expect((await CARequest.findById(ca._id)).points).toBe(20);
});

it("restores approval credit once when the last release stored an uncredited legacy code", async () => {
  const admin = await createAccount("Admin", "admin");
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const { body: ca } = await apply(referrer);
  const { body: application } = await apply(applicant);
  await CARequest.findByIdAndUpdate(application._id, {
    status: "approved",
    ca_brought_by: ` ${ca.referralCode.toLowerCase()} `,
    creditedReferralCode: null,
  });
  const approve = () =>
    admin
      .request("patch", `/ca/${application._id}`)
      .send({ status: "approved" });

  await Promise.all([approve().expect(200), approve().expect(200)]);
  const { body } = await request(app).get("/api/v1/ca/leaderboard").expect(200);
  expect(body).toEqual([
    { name: "Referrer", institute: "Institute", points: 50 },
    { name: "Applicant", institute: "Institute", points: 0 },
  ]);
});

it("does not subtract unearned points from a legacy approval without a credit marker", async () => {
  const admin = await createAccount("Admin", "admin");
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const { body: ca } = await apply(referrer).expect(201);
  const { body: application } = await apply(applicant).expect(201);
  await CARequest.findByIdAndUpdate(application._id, {
    status: "approved",
    ca_brought_by: ` ${ca.referralCode.toLowerCase()} `,
  });
  const path = `/ca/${application._id}`;
  await admin.request("patch", path).send({ status: "rejected" }).expect(200);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(0);
  await admin.request("patch", path).send({ status: "approved" }).expect(200);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(50);
});

it("uses the first application for approval and repairs historical double awards without losing points earned by either code", async () => {
  const admin = await createAccount("Admin", "admin");
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const signup = await createAccount("Signup");
  const { body: ca } = await apply(referrer).expect(201);
  const { body: first } = await apply(applicant, {
    ca_brought_by: ca.referralCode,
  }).expect(201);
  const duplicate = await CARequest.create({
    user: applicant.id,
    institute: "Duplicate Institute",
    referralCode: "DUPE0001",
    ca_brought_by: ca.referralCode,
    createdAt: new Date(Date.now() + 10_000),
  });
  const approve = (id) =>
    admin.request("patch", `/ca/${id}`).send({ status: "approved" });
  await approve(duplicate.id).expect(409);
  await approve(first._id).expect(200);
  expect((await applicant.request("get", "/ca/my")).body._id).toBe(first._id);
  expect((await referrer.request("get", "/ca/my")).body.points).toBe(50);

  // Simulate credits already granted before duplicate approvals were blocked.
  await CARequest.findByIdAndUpdate(duplicate.id, {
    status: "approved",
    creditedReferralCode: ca.referralCode,
    points: 20,
  });
  await CARequest.findByIdAndUpdate(ca._id, { points: 100 });
  await User.findByIdAndUpdate(signup.id, {
    password: "already-set",
    referredBy: duplicate.referralCode,
  });
  await reconcileCAPoints({ apply: true });
  expect(await reconcileCAPoints()).toEqual([]);
  await admin
    .request("patch", `/ca/${duplicate.id}`)
    .send({ status: "rejected" })
    .expect(200);
  const { body } = await request(app).get("/api/v1/ca/leaderboard").expect(200);
  expect(body).toEqual([
    { name: "Referrer", institute: "Institute", points: 50 },
    { name: "Applicant", institute: "Institute", points: 20 },
  ]);
});

it("repairs a missed CA approval from saved application evidence and leaves signup-only attribution intact", async () => {
  const referrer = await createAccount("Referrer");
  const applicant = await createAccount("Applicant");
  const signupOnly = await createAccount("SignupOnly");
  const { body: ca } = await apply(referrer);
  const { body: application } = await apply(applicant);
  const { body: signupApplication } = await apply(signupOnly);
  await CARequest.findByIdAndUpdate(application._id, {
    status: "approved",
    ca_brought_by: ` ${ca.referralCode.toLowerCase()} `,
    creditedReferralCode: null,
  });
  await User.findByIdAndUpdate(signupOnly.id, {
    password: "already-set",
    referredBy: ca.referralCode,
  });
  await CARequest.findByIdAndUpdate(signupApplication._id, {
    status: "approved",
    creditedReferralCode: null,
  });

  const preview = await reconcileCAPoints();
  expect(preview.find(({ id }) => id.toString() === ca._id).points).toBe(70);
  expect((await CARequest.findById(ca._id)).points).toBe(0);
  await reconcileCAPoints({ apply: true });
  expect(await reconcileCAPoints({ apply: true })).toEqual([]);
  expect((await CARequest.findById(ca._id)).points).toBe(70);
  expect(
    (await CARequest.findById(application._id).select("+creditedReferralCode"))
      .creditedReferralCode
  ).toBe(ca.referralCode);
  expect(
    (
      await CARequest.findById(signupApplication._id).select(
        "+creditedReferralCode"
      )
    ).creditedReferralCode
  ).toBeNull();
});
