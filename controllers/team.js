import { Team } from "../models/team.js";
import { Members } from "../models/members.js";
import { Events } from "../models/events.js";
import { generateRandomCode } from "../utils/features.js";
import {
  checkNewRegistration,
  requireOpenRegistration,
} from "../utils/eventRegistration.js";
import ErrorHandler from "../middlewares/error.js";
import { caScoring, updateCAPoints } from "../utils/caScoring.js";

export const createTeam = async (req, res, next) => {
  try {
    const { eventId } = req.body;
    const teamCode = await Team.db.transaction(async (session) => {
      const event = await Events.findOne({ eventId }).session(session);
      if (!event) throw new ErrorHandler("Event Not Found", 404);
      const teamName = req.body.teamName.trim();

      if (await Team.exists({ teamName, event: event._id }).session(session)) {
        throw new ErrorHandler("Teamname Already Exists", 400);
      }

      const user = await checkNewRegistration(req.user._id, event._id, session);
      requireOpenRegistration(event);
      const code = await generateRandomCode();
      requireOpenRegistration(event);
      const [team] = await Team.create(
        [{ teamName, teamCode: code, event: event._id, teamLeader: user._id }],
        { session }
      );
      await Members.create(
        [{ team: team._id, user: user._id, event: event._id }],
        { session }
      );
      await updateCAPoints(user.referredBy, caScoring.eventRegistration, {
        session,
      });
      return code;
    });

    res.status(201).json({
      success: true,
      message: "Team Created Successfully",
      teamCode,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteTeam = async (req, res, next) => {
  try {
    const { teamCode } = req.body;
    await Team.db.transaction(async (session) => {
      const team = await Team.findOne({ teamCode }).session(session);
      if (!team) throw new ErrorHandler("Team Not Found", 404);
      if (!team.teamLeader.equals(req.user._id)) {
        throw new ErrorHandler("Access Denied", 403);
      }

      const members = await Members.find({ team: team._id })
        .session(session)
        .populate("user", "referredBy");
      await team.deleteOne({ session });
      await Members.deleteMany({ team: team._id }).session(session);
      for (const member of members) {
        await updateCAPoints(
          member.user?.referredBy,
          -caScoring.eventRegistration,
          { session }
        );
      }
    });

    res.status(200).json({
      success: true,
      message: "Team Deleted Successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const changeLeader = async (req, res, next) => {
  try {
    const { teamCode, newLeader } = req.body;
    const team = await Team.findOne({ teamCode });

    if (!team) {
      return next(new ErrorHandler("Team Not Found", 404));
    }

    if (team.teamLeader.toString() !== req.user._id.toString()) {
      return next(new ErrorHandler("Access Denied", 403));
    }

    const member = await Members.findOne({
      user: newLeader,
      team: team._id,
    });
    if (!member) {
      return next(new ErrorHandler("Member Not Found in the team", 404));
    }

    team.teamLeader = newLeader;
    await team.save();
    res.status(200).json({
      success: true,
      message: "Leader Changed Successfully",
      team,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyTeams = async (req, res, next) => {
  try {
    const teams = await Team.aggregate([
      {
        $lookup: {
          from: "members",
          localField: "_id",
          foreignField: "team",
          as: "members",
        },
      },
      {
        $match: {
          "members.user": req.user._id,
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "members.user",
          foreignField: "_id",
          as: "userDetails",
          pipeline: [
            {
              $project: {
                _id: 1,
                name: 1,
                email: 1,
              },
            },
          ],
        },
      },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          as: "eventDetails",
        },
      },
      {
        $addFields: {
          members: {
            $map: {
              input: "$members",
              as: "member",
              in: {
                $mergeObjects: [
                  "$$member",
                  {
                    user: {
                      $arrayElemAt: [
                        "$userDetails",
                        {
                          $indexOfArray: ["$userDetails._id", "$$member.user"],
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
          event: { $arrayElemAt: ["$eventDetails", 0] }, // Extract only maxMembers
        },
      },
      {
        $unset: ["userDetails", "eventDetails"], // Remove unused fields
      },
    ]);

    res.status(200).json(teams);
  } catch (error) {
    next(error);
  }
};

export const nameAvailable = async (req, res, next) => {
  try {
    const { name, eventId } = req.body;
    const event = await Events.findOne({ eventId });
    if (!event) return next(new ErrorHandler("Event Not Found", 404));
    const team = await Team.findOne({ teamName: name, event: event._id });
    if (team) return res.status(200).json({ status: "failure" });
    else return res.status(200).json({ status: "success" });
  } catch (error) {
    next(error);
  }
};
