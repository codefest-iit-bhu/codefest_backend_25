import { CARequest } from "../models/ca_request.js";

export const caScoring = Object.freeze({
  caApplicationApproval: 50,
  accountSignup: 20,
  eventRegistration: 10,
});

export function normalizeCAReferral(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

export async function updateCAPoints(referral, points, { session } = {}) {
  const referralCode = normalizeCAReferral(referral);
  if (!referralCode) return;

  await CARequest.findOneAndUpdate(
    { referralCode },
    [{ $set: { points: { $add: [{ $ifNull: ["$points", 0] }, points] } } }],
    { session }
  );
}
