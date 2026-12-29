import ErrorHandler from "../middlewares/error.js";
import { CARequest } from "../models/ca_request.js";
import { generateCAReferral } from "../utils/features.js";
import { caScoring, updateCAPoints } from "../utils/caScoring.js";

const applicationFields = [
  "institute",
  "userDescription",
  "branch",
  "graduation_year",
  "contact_number",
  "whatsapp_number",
];

function applicationDetails(body) {
  return Object.fromEntries(
    applicationFields
      .filter((field) => body[field] !== undefined)
      .map((field) => [field, body[field]])
  );
}

async function validateReferral(value, userId, session) {
  if (value == null || value === "") return "";
  if (typeof value !== "string") {
    throw new ErrorHandler("Invalid Campus Ambassador referral code", 400);
  }
  const referralCode = value.trim().toUpperCase();
  if (!referralCode) return "";

  const referrer = await CARequest.findOne({ referralCode }, "user", {
    session,
  });
  if (!referrer) {
    throw new ErrorHandler("Invalid Campus Ambassador referral code", 400);
  }
  if (referrer.user.equals(userId)) {
    throw new ErrorHandler(
      "You cannot use your own Campus Ambassador referral code",
      400
    );
  }
  return referralCode;
}

export const register = async (req, res, next) => {
  try {
    const request = await CARequest.findOne({ user: req.user._id });
    if (request)
      return next(new ErrorHandler("CA Request already exists", 400));
    const ca_brought_by = await validateReferral(
      req.body.ca_brought_by,
      req.user._id
    );
    const referralCode = await generateCAReferral();
    const newRequest = await CARequest.create({
      ...applicationDetails(req.body),
      user: req.user._id,
      ca_brought_by,
      referralCode,
    });
    res.status(201).json(newRequest);
  } catch (error) {
    next(error);
  }
};

export const getMyRequest = async (req, res, next) => {
  try {
    const request = await CARequest.findOne({ user: req.user._id });
    if (!request) return res.status(200).json({});
    res.status(200).json(request);
  } catch (error) {
    next(error);
  }
};

export const getAllRequests = async (req, res, next) => {
  try {
    if (req.user.role !== "admin")
      return next(
        new ErrorHandler("You are not allowed to see the CA requests", 403)
      );
    const requests = await CARequest.find().populate("user", "name");
    res.status(200).json(requests);
  } catch (error) {
    next(error);
  }
};

export const updateRequest = async (req, res, next) => {
  try {
    const { status, ca_brought_by, adminMessage } = req.body;
    const isAdmin = req.user.role === "admin";
    const updatedRequest = await CARequest.db.transaction(async (session) => {
      const request = await CARequest.findById(req.params.id)
        .select("+creditedReferralCode")
        .session(session);
      if (!request) throw new ErrorHandler("CA request not found", 404);
      if (!isAdmin && !request.user.equals(req.user._id)) {
        throw new ErrorHandler(
          "You are not allowed to edit this CA request",
          403
        );
      }
      if (!isAdmin && status !== undefined && status !== "pending") {
        throw new ErrorHandler(
          "You are not allowed to approve or reject this request",
          403
        );
      }
      if (
        status !== undefined &&
        !["pending", "approved", "rejected"].includes(status)
      ) {
        throw new ErrorHandler("Invalid CA request status", 400);
      }

      const nextStatus = status ?? request.status;
      const previousReferral = request.ca_brought_by;
      const wasApproved = request.status === "approved";
      const previouslyCredited = wasApproved
        ? request.creditedReferralCode === undefined
          ? previousReferral
          : request.creditedReferralCode
        : null;

      if (ca_brought_by !== undefined && ca_brought_by !== previousReferral) {
        const referral = await validateReferral(
          ca_brought_by,
          request.user,
          session
        );
        if (
          !isAdmin &&
          nextStatus === "approved" &&
          referral !== (previousReferral || "")
        ) {
          throw new ErrorHandler(
            "Resubmit this application as pending to change its referral",
            403
          );
        }
        request.ca_brought_by = referral;
      }

      request.set(applicationDetails(req.body));
      if (isAdmin && adminMessage !== undefined)
        request.adminMessage = adminMessage;
      request.status = nextStatus;
      const referralChanged = request.ca_brought_by !== previousReferral;
      let nextCredit = previouslyCredited;
      if (nextStatus !== "approved") {
        nextCredit = null;
      } else if (!wasApproved || referralChanged) {
        const code = request.ca_brought_by;
        const referrer =
          code && code !== request.referralCode
            ? await CARequest.exists({ referralCode: code }).session(session)
            : null;
        nextCredit = referrer ? code : null;
      }
      request.creditedReferralCode = nextCredit;
      await request.save({ session });

      if (previouslyCredited !== nextCredit) {
        await updateCAPoints(
          previouslyCredited,
          -caScoring.caApplicationApproval,
          { session }
        );
        await updateCAPoints(nextCredit, caScoring.caApplicationApproval, {
          session,
        });
      }
      await request.populate("user");
      const result = request.toObject();
      delete result.creditedReferralCode;
      return result;
    });
    res.status(200).json(updatedRequest);
  } catch (error) {
    next(error);
  }
};

export const getCALeaderboard = async (req, res, next) => {
  try {
    const ca_requests = await CARequest.find({
      $or: [
        { status: "approved" },
        { $and: [{ status: { $ne: "approved" } }, { points: { $gt: 0 } }] },
      ],
    })
      .populate("user", "name")
      .sort({ points: -1 });
    const entries = ca_requests
      .filter((request) => request.user)
      .map((request) => ({
        name: request.user.name,
        institute: request.institute,
        points: request.points,
      }));
    res
      .status(200)
      .json(
        req.query.includeScoring === "true"
          ? { entries, scoring: caScoring }
          : entries
      );
  } catch (error) {
    next(error);
  }
};
