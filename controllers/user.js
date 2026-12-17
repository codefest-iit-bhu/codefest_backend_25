import ErrorHandler from "../middlewares/error.js";
import { User } from "../models/user.js";
import mongoose from "mongoose";

export const getAllUsers = async (req, res, next) => {
  try {
    if (req.user.role !== "admin")
      return next(new ErrorHandler("You are not allowed to access users", 403));

    const users = await User.find();
    return res.status(200).json(users);
  } catch (error) {
    next(error);
  }
};

export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id))
      return next(new ErrorHandler("Invalid user ID", 400));
    if (req.user.role !== "admin" && req.user._id != id)
      return next(
        new ErrorHandler(
          "You are not allowed to change another user's details",
          403
        )
      );
    const { role, institute, phone_num } = req.body;
    if (role && role !== "user" && role !== "admin")
      return next(new ErrorHandler("Invalid role", 400));

    let user = await User.findById(id);
    if (!user) return next(new ErrorHandler("User not found", 404));
    if (role && role !== user.role) {
      if (req.user.role !== "admin")
        return next(new ErrorHandler("Only admin can change roles", 403));
      user.role = role;
    }
    if (role !== "admin") {
      if (institute) user.institute = institute;
      if (phone_num !== undefined) {
        if (typeof phone_num !== "string" || phone_num.length !== 10)
          return next(
            new ErrorHandler("Phone number must be exactly 10 characters", 400)
          );
        user.phone_num = phone_num;
      }
    }
    await user.save();
    return res.status(200).json(user);
  } catch (error) {
    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (req.user.role !== "admin" && req.user._id != id)
      return next(
        new ErrorHandler("You are not allowed to delete another user", 403)
      );
    await User.findByIdAndDelete(id);
    return res.status(200).json({ message: "User deleted successfully" });
  } catch (error) {
    next(error);
  }
};
