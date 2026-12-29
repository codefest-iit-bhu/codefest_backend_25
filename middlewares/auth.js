import jwt from "jsonwebtoken";
import { User } from "../models/user.js";
import ErrorHandler from "./error.js";
import passport from "passport";
import { googleRedirect } from "../utils/googleRedirect.js";

export const isAuthenticated = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        error: "Invalid JWT Token",
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findOne({ _id: decoded._id });
    if (!req.user) return next(new ErrorHandler("Invalid JWT Token", 401));
    next();
  } catch (error) {
    return next(new ErrorHandler("Invalid JWT Token", 401));
  }
};

export const cbMiddleware = (req, res, next) => {
  let state;
  try {
    state = JSON.parse(req.query.state || "{}");
  } catch {
    return next(new ErrorHandler("Invalid Google callback state", 400));
  }
  const { referralCode, returnTo } = state ?? {};
  req.referralCode =
    typeof referralCode === "string" ? referralCode : undefined;
  req.returnTo = typeof returnTo === "string" ? returnTo : undefined;

  const callBack = passport.authenticate("google", {
    failureRedirect: googleRedirect(
      "/backend_redirect",
      { error: "unknown" },
      req.returnTo
    ),
    session: false,
  });
  callBack(req, res, next);
};
