import ErrorHandler from "../middlewares/error.js";
import { Members } from "../models/members.js";
import { User } from "../models/user.js";

export function requireOpenRegistration(event) {
  const deadline = event.eventDeadline?.getTime();
  if (Date.now() >= deadline) {
    throw new ErrorHandler("Event Deadline Passed", 400);
  }
  if (event.registrations_open !== true || !Number.isFinite(deadline)) {
    throw new ErrorHandler("Registration Closed", 400);
  }
}

export async function checkNewRegistration(userId, eventId, session) {
  // Serialize attempts by this user, even when they target different teams.
  const user = await User.findByIdAndUpdate(
    userId,
    { $inc: { __v: 1 } },
    { session, projection: "referredBy" }
  );
  if (!user) throw new ErrorHandler("Invalid JWT Token", 401);
  if (await Members.exists({ user: userId, event: eventId }).session(session)) {
    throw new ErrorHandler("Already Registered", 400);
  }
  return user;
}
