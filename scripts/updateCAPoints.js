import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import mongoose from "mongoose";
import { CARequest, caApplicationOrder } from "../models/ca_request.js";
import { Members } from "../models/members.js";
import { Team } from "../models/team.js";
import { User } from "../models/user.js";
import { caScoring, normalizeCAReferral } from "../utils/caScoring.js";

export async function reconcileCAPoints({ apply = false } = {}) {
  return CARequest.db.transaction(async (session) => {
    const applications = await CARequest.find(
      {},
      "user referralCode points status ca_brought_by +creditedReferralCode"
    )
      .sort(caApplicationOrder)
      .session(session)
      .lean();
    const totals = new Map(
      applications.map(({ referralCode }) => [referralCode, 0])
    );
    const credit = (referral, points) => {
      const code = normalizeCAReferral(referral);
      if (code && totals.has(code)) totals.set(code, totals.get(code) + points);
    };

    const signups = await User.find(
      {
        referredBy: { $type: "string" },
        password: { $type: "string", $ne: "" },
      },
      "referredBy"
    )
      .session(session)
      .lean();
    for (const user of signups) {
      credit(user.referredBy, caScoring.accountSignup);
    }

    const teams = await Team.find({}, "event").session(session).lean();
    const teamEvents = new Map(
      teams.map((team) => [team._id.toString(), team.event.toString()])
    );
    const members = await Members.find({}, "user team event")
      .session(session)
      .populate("user", "referredBy")
      .lean();
    for (const member of members) {
      if (
        member.user &&
        teamEvents.get(String(member.team)) === String(member.event)
      ) {
        credit(member.user.referredBy, caScoring.eventRegistration);
      }
    }

    const creditChanges = new Map();
    const seenApplicants = new Set();
    for (const application of applications) {
      if (!application.user) continue;
      const userId = application.user.toString();
      const isFirstApplication = !seenApplicants.has(userId);
      seenApplicants.add(userId);
      if (application.status !== "approved") continue;
      if (!isFirstApplication) {
        if (application.creditedReferralCode !== null) {
          creditChanges.set(application._id, null);
        }
        continue;
      }
      const referral = normalizeCAReferral(
        application.creditedReferralCode ?? application.ca_brought_by
      );
      if (
        !referral ||
        referral === application.referralCode ||
        !totals.has(referral)
      ) {
        continue;
      }
      credit(referral, caScoring.caApplicationApproval);
      if (application.creditedReferralCode == null) {
        creditChanges.set(application._id, referral);
      }
    }

    const changes = applications.flatMap((application) => {
      const points = totals.get(application.referralCode);
      const creditedReferralCode = creditChanges.get(application._id);
      return points === application.points && creditedReferralCode === undefined
        ? []
        : [
            {
              id: application._id,
              previousPoints: application.points ?? 0,
              points,
              ...(creditedReferralCode === undefined
                ? {}
                : { creditedReferralCode }),
            },
          ];
    });
    if (apply && changes.length > 0) {
      await CARequest.bulkWrite(
        changes.map(({ id, previousPoints, ...fields }) => ({
          updateOne: { filter: { _id: id }, update: { $set: fields } },
        })),
        { session }
      );
    }
    return changes;
  });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const args = process.argv.slice(2);
    const apply = args[0] === "--apply";
    if (args.length > (apply ? 1 : 0)) {
      throw new Error("Usage: node scripts/updateCAPoints.js [--apply]");
    }
    config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
    if (!process.env.MONGO_SCRIPT_URI) {
      throw new Error(
        "Set MONGO_SCRIPT_URI to the intended MongoDB replica set."
      );
    }
    await mongoose.connect(process.env.MONGO_SCRIPT_URI, {
      dbName: "codefest",
    });
    const changes = await reconcileCAPoints({ apply });
    console.table(
      changes.map((change) => ({ ...change, id: change.id.toString() }))
    );
    console.log(
      `${apply ? "Updated" : "Would update"} ${changes.length} CA record(s).`
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
