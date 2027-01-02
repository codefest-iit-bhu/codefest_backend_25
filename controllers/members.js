import { Events } from "../models/events.js";
import { Members } from "../models/members.js";
import ErrorHandler from "../middlewares/error.js";
import { Team } from "../models/team.js";
import { User } from "../models/user.js";
import { caScoring, updateCAPoints } from "../utils/caScoring.js";
import {
  checkNewRegistration,
  requireOpenRegistration,
} from "../utils/eventRegistration.js";

export const joinTeam = async (req, res, next) => {
  try {
    const { teamCode } = req.body;
    await Members.db.transaction(async (session) => {
      // Join attempts must conflict with each other and with team deletion.
      const team = await Team.findOneAndUpdate(
        { teamCode },
        { $inc: { __v: 1 } },
        { session }
      );
      if (!team) throw new ErrorHandler("Team not found", 404);

      const event = await Events.findById(team.event).session(session);
      if (!event) throw new ErrorHandler("Event Not Found", 404);

      requireOpenRegistration(event);
      const count = await Members.countDocuments({ team: team._id }).session(
        session
      );
      if (count >= event.maxMembers) {
        throw new ErrorHandler("Team is Full", 400);
      }
      const user = await checkNewRegistration(req.user._id, event._id, session);
      requireOpenRegistration(event);
      await Members.create(
        [{ team: team._id, user: user._id, event: event._id }],
        { session }
      );
      await updateCAPoints(user.referredBy, caScoring.eventRegistration, {
        session,
      });
    });

    res.status(201).json({
      success: true,
      message: "Joined Team Successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getMembers = async (req, res, next) => {
  try {
    const { teamId } = req.params;

    const members = await Members.find({ team: teamId }).populate("user");
    if (members.length === 0) {
      return next(new ErrorHandler("Team Not Found", 404));
    }

    res.status(200).json({
      success: true,
      members,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteMember = async (req, res, next) => {
  try {
    const { userId, teamId } = req.body;
    await Members.db.transaction(async (session) => {
      const member = await Members.findOne({ user: userId, team: teamId })
        .session(session)
        .populate("team", "teamLeader");
      if (!member?.team) throw new ErrorHandler("Member Not Found", 404);

      const teamLeader = member.team.teamLeader.toString();
      const memberUserId = member.user.toString();
      if (memberUserId === teamLeader) {
        throw new ErrorHandler("Team Leader Cannot be Deleted", 400);
      }
      if (
        req.user._id.toString() !== teamLeader &&
        req.user._id.toString() !== memberUserId
      ) {
        throw new ErrorHandler("Unauthorized to delete the user", 401);
      }

      const user = await User.findById(member.user, "referredBy", { session });
      await member.deleteOne({ session });
      await updateCAPoints(user?.referredBy, -caScoring.eventRegistration, {
        session,
      });
    });

    res.status(200).json({
      status: "success",
      message: "Member Deleted Successfully",
    });
  } catch (error) {
    next(error);
  }
};
