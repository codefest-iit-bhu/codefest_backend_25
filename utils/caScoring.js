import { CARequest } from "../models/ca_request.js";

export const caScoring = Object.freeze({
  caApplicationApproval: 50,
  accountSignup: 20,
  eventRegistration: 10,
});

export async function updateCAPoints(
  referralCode,
  points,
  { approvedOnly = false, session } = {}
) {
  if (!referralCode) return;

  const filter = { referralCode };
  if (approvedOnly) filter.status = "approved";
  await CARequest.findOneAndUpdate(filter, { $inc: { points } }, { session });
}
