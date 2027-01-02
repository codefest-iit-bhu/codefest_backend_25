import { User } from "../models/user.js";
import bcrypt from "bcrypt";
import { generateRefreshToken, sendJwt } from "../utils/features.js";
import ErrorHandler from "../middlewares/error.js";
import { Session } from "../models/session.js";
import jwt from "jsonwebtoken";
import { generateOTP, sendVerification } from "../utils/sendVerification.js";
import { Verification } from "../models/verification.js";
import validator from "validator";
import {
  caScoring,
  normalizeCAReferral,
  updateCAPoints,
} from "../utils/caScoring.js";
import { googleRedirect } from "../utils/googleRedirect.js";

export const signup = async (req, res, next) => {
  try {
    const { name, email, password, referralCode } = req.body;

    if (!validator.isLength(name, { min: 2, max: 50 })) {
      return next(
        new ErrorHandler("Name must be between 2 and 50 characters", 400)
      );
    }

    if (!validator.isEmail(email)) {
      return next(new ErrorHandler("Invalid Email", 400));
    }

    if (!validator.isLength(password, { min: 8 })) {
      return next(
        new ErrorHandler("Password must be minimum 8 characters", 400)
      );
    }

    let user = await User.findOne({ email });
    if (user) {
      return next(new ErrorHandler("User Already Exists", 400));
    }

    const hashedpswd = await bcrypt.hash(password, 10);

    await sendVerification(
      email,
      generateOTP(),
      name,
      hashedpswd,
      normalizeCAReferral(referralCode),
      res
    );
  } catch (error) {
    next(error);
  }
};

export const createGoogleUser = async (
  accessToken,
  refreshToken,
  profile,
  cb
) => {
  let user = await User.findOne({ email: profile.emails[0].value });

  if (!user) {
    user = await User.create({
      name: profile.displayName,
      email: profile.emails[0].value,
      password: null,
    });
  }
  return cb(null, profile);
};

export const googleCallback = async (user, req, res, next) => {
  try {
    const { returnTo } = req;
    const referralCode = normalizeCAReferral(req.referralCode);
    const email = user.emails[0].value;
    let googleUser = await User.findOne({ email }).select("+password");

    if (!googleUser.password) {
      if (referralCode) {
        googleUser.referredBy = referralCode;
        await googleUser.save();
      }
      res.redirect(googleRedirect("/setPassword", { email }, returnTo));
    } else {
      const refreshToken = await generateRefreshToken(googleUser);
      const token = jwt.sign({ _id: googleUser._id }, process.env.JWT_SECRET, {
        expiresIn: "30m",
      });
      res.redirect(
        googleRedirect("/backend_redirect", { token, refreshToken }, returnTo)
      );
    }
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");

    if (!user) {
      return next(new ErrorHandler("Invalid email or password", 400));
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return next(new ErrorHandler("Invalid Password!", 400));
    }

    const refreshToken = await generateRefreshToken(user);
    sendJwt(user, res, next, 200, `Welcome Back, ${user.name}`, refreshToken);
  } catch (error) {
    next(error);
  }
};

export const profile = (req, res) => {
  res.status(200).json(req.user);
};

export const passwordSetter = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!validator.isLength(password, { min: 8 })) {
      return next(
        new ErrorHandler("Password must be minimum 8 characters", 400)
      );
    }

    const user = await User.db.transaction(async (session) => {
      const account = await User.findOne({ email })
        .select("+password")
        .session(session);
      if (!account) throw new ErrorHandler("User Not Found", 404);
      if (account.password) throw new ErrorHandler("Password Already Set", 400);

      account.password = await bcrypt.hash(password, 10);
      account.referredBy = normalizeCAReferral(account.referredBy) || undefined;
      await account.save({ session });
      await updateCAPoints(account.referredBy, caScoring.accountSignup, {
        session,
      });
      return account;
    });

    const refreshToken = await generateRefreshToken(user);
    sendJwt(user, res, next, 201, "User Created Successfully", refreshToken);
  } catch (error) {
    next(error);
  }
};

export const logout = async (req, res, next) => {
  try {
    const refreshToken = req.headers["x-refresh-token"];
    if (!refreshToken)
      return next(new ErrorHandler("Please provide refresh token", 400));

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_SECRET_REFRESH);
    } catch {
      return next(new ErrorHandler("Invalid Refresh Token", 401));
    }

    await Session.deleteMany({ user: decoded._id, token: refreshToken });

    res
      .status(200)
      .cookie("token", "", {
        expires: new Date(Date.now()),
        sameSite: process.env.NODE_ENV === "development" ? "lax" : "none",
        secure: process.env.NODE_ENV === "development" ? false : true,
      })
      .json({
        success: true,
        message: "Logged Out Successfully",
      });
  } catch (error) {
    next(error);
  }
};

export const refreshJwt = async (req, res, next) => {
  try {
    const refreshToken = req.headers["x-refresh-token"];
    if (!refreshToken)
      return next(new ErrorHandler("Invalid Refresh Token", 401));

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_SECRET_REFRESH);
    } catch {
      return next(new ErrorHandler("Invalid Refresh Token", 401));
    }

    const session = await Session.findOne({
      user: decoded._id,
      token: refreshToken,
      expiry: { $gt: new Date() },
    });
    if (!session) return next(new ErrorHandler("Invalid Refresh Token", 401));

    const user = await User.findById(session.user);
    if (!user) return next(new ErrorHandler("Invalid JWT Token", 401));

    sendJwt(user, res, next, 200, "Token refreshed successfully", refreshToken);
  } catch (error) {
    next(error);
  }
};

export const verifyEmail = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    const user = await User.db.transaction(async (session) => {
      const verification = await Verification.findOne({ email }).session(
        session
      );
      if (!verification || verification.code != otp) {
        throw new ErrorHandler("OTP Invalid or Expired", 400);
      }

      await verification.deleteOne({ session });
      const referredBy =
        normalizeCAReferral(verification.referralCode) || undefined;
      const [account] = await User.create(
        [
          {
            name: verification.name,
            email: verification.email,
            password: verification.password,
            referredBy,
          },
        ],
        { session }
      );
      await updateCAPoints(referredBy, caScoring.accountSignup, {
        session,
      });
      return account;
    });

    const refreshToken = await generateRefreshToken(user);
    sendJwt(user, res, next, 201, "User Created Successfully", refreshToken);
  } catch (error) {
    next(error);
  }
};
