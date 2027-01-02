import ErrorHandler from "../middlewares/error.js";
import { CARequest, caApplicationOrder } from "../models/ca_request.js";
import { User } from "../models/user.js";
import { generateCAReferral } from "../utils/features.js";
import {
  caScoring,
  normalizeCAReferral,
  updateCAPoints,
} from "../utils/caScoring.js";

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
  const referralCode = normalizeCAReferral(value);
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
    const user = req.user._id;
    const newRequest = await CARequest.db.transaction(async (session) => {
      // Serialize first applications for the same account.
      const { matchedCount } = await User.updateOne(
        { _id: user },
        { $inc: { __v: 1 } },
        { session }
      );
      if (!matchedCount) throw new ErrorHandler("Invalid JWT Token", 401);
      if (await CARequest.exists({ user }).session(session)) {
        throw new ErrorHandler("CA Request already exists", 400);
      }
      const ca_brought_by = await validateReferral(
        req.body.ca_brought_by,
        user,
        session
      );
      const referralCode = await generateCAReferral();
      const [application] = await CARequest.create(
        [
          {
            ...applicationDetails(req.body),
            user,
            ca_brought_by,
            referralCode,
          },
        ],
        { session }
      );
      return application;
    });
    res.status(201).json(newRequest);
  } catch (error) {
    next(error);
  }
};

export const getMyRequest = async (req, res, next) => {
  try {
    const request = await CARequest.findOne({ user: req.user._id }).sort(
      caApplicationOrder
    );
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
      if (nextStatus === "approved") {
        const first = await CARequest.findOne({ user: request.user }, "_id", {
          session,
        }).sort(caApplicationOrder);
        if (!first._id.equals(request._id)) {
          throw new ErrorHandler(
            "Only the first CA application can be approved",
            409
          );
        }
      }
      const previousReferral = request.ca_brought_by;
      const legacyReferral = normalizeCAReferral(previousReferral);
      // Approvals made before credit was tracked looked up the raw code.
      const legacyCredit =
        legacyReferral &&
        legacyReferral === previousReferral &&
        legacyReferral !== request.referralCode
          ? legacyReferral
          : null;
      const wasApproved = request.status === "approved";
      const previouslyCredited = wasApproved
        ? request.creditedReferralCode === undefined
          ? legacyCredit
          : request.creditedReferralCode
        : null;

      if (ca_brought_by !== undefined && ca_brought_by !== previousReferral) {
        if (isAdmin) {
          request.ca_brought_by = await validateReferral(
            ca_brought_by,
            request.user,
            session
          );
        } else if (normalizeCAReferral(ca_brought_by) !== legacyReferral) {
          throw new ErrorHandler(
            "Your CA referral is locked after submission",
            403
          );
        }
      }

      request.set(applicationDetails(req.body));
      if (isAdmin && adminMessage !== undefined)
        request.adminMessage = adminMessage;
      request.status = nextStatus;
      const referralChanged = request.ca_brought_by !== previousReferral;
      let nextCredit = previouslyCredited;
      if (nextStatus !== "approved") {
        nextCredit = null;
      } else if (
        !wasApproved ||
        referralChanged ||
        previouslyCredited === null
      ) {
        const code = normalizeCAReferral(request.ca_brought_by);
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
    const applications = await CARequest.find({}, "user institute points")
      .populate("user", "name")
      .sort(caApplicationOrder);
    const scores = new Map();
    for (const application of applications) {
      if (!application.user) continue;
      const userId = application.user.id;
      if (!scores.has(userId)) {
        scores.set(userId, {
          name: application.user.name,
          institute: application.institute,
          points: 0,
        });
      }
      scores.get(userId).points += application.points ?? 0;
    }
    const entries = [...scores.values()].sort(
      (first, second) => second.points - first.points
    );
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
