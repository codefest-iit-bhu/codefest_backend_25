import ErrorHandler from "../middlewares/error.js";

export function requireOpenRegistration(event) {
  const deadline = event.eventDeadline?.getTime();
  if (Date.now() >= deadline) {
    throw new ErrorHandler("Event Deadline Passed", 400);
  }
  if (event.registrations_open !== true || !Number.isFinite(deadline)) {
    throw new ErrorHandler("Registration Closed", 400);
  }
}
