import { CARequest } from "../../models/ca_request.js";
import { Referral } from "../../models/ca_winzo_referrals.js";
import { Events } from "../../models/events.js";
import { Members } from "../../models/members.js";
import { Team } from "../../models/team.js";
import { GameConfig, PlayerGame } from "../../models/stockGame.js";

export function daysFromNow(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(12, 0, 0, 0);
  return date;
}

export function formatDeadline(date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}-${month}-${date.getFullYear()}`;
}

export async function createEvent({
  eventId = `event-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  maxMembers = 4,
  eventDeadline = daysFromNow(7),
} = {}) {
  return Events.create({ eventId, maxMembers, eventDeadline });
}

export async function createTeamRecord({
  teamName,
  teamCode,
  leaderId,
  eventId,
}) {
  const team = await Team.create({
    teamName,
    teamCode,
    teamLeader: leaderId,
    event: eventId,
  });
  await Members.create({
    team: team._id,
    user: leaderId,
    event: eventId,
  });
  return team;
}

export async function createCaRequest({
  userId,
  status = "pending",
  referralCode,
  points = 0,
  winzo_points = 0,
  institute = "IIT BHU",
  ca_brought_by,
}) {
  return CARequest.create({
    user: userId,
    institute,
    userDescription: "I can help",
    status,
    referralCode:
      referralCode || `CA${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    points,
    winzo_points,
    ca_brought_by,
    branch: "CSE",
    graduation_year: "2026",
    contact_number: "9999999999",
    whatsapp_number: "9999999999",
  });
}

export async function createWinzoReferral({
  referredBy,
  username,
  name = "Player One",
  isVerified = false,
}) {
  return Referral.create({
    referredBy,
    username: username || `abc_${name.toLowerCase().replace(/\s+/g, "")}`,
    name,
    isVerified,
  });
}

export function stockList(priceCount = 13) {
  return Array.from({ length: 10 }, (_, index) => ({
    name: `Company ${index}`,
    symbol: `ST${index}`,
    initialPrice: 100,
    finalPrices: Array.from(
      { length: priceCount },
      (_, round) => 110 + round + index
    ),
  }));
}

export function gamePayload(overrides = {}) {
  return {
    stocks: stockList(),
    initialBalance: 100000,
    roundDuration: 3600,
    totalRounds: 2,
    scheduledStartTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

export async function createStartedGame(overrides = {}) {
  const payload = gamePayload(overrides);
  return GameConfig.create({
    ...payload,
    isActive: overrides.isActive === undefined ? true : overrides.isActive,
    status: overrides.status || "active",
    currentRound: overrides.currentRound || 0,
    roundStatus: overrides.roundStatus || "active",
    roundStartTime: new Date(),
    scheduledStartTime: new Date(Date.now() - 60 * 1000),
    initialBalance: overrides.initialBalance ?? payload.initialBalance,
    totalRounds: overrides.totalRounds ?? payload.totalRounds,
    roundDuration: overrides.roundDuration ?? payload.roundDuration,
    stocks: overrides.stocks || payload.stocks,
  });
}

export async function createPlayer(userId, game, balance) {
  return PlayerGame.create({
    user: userId,
    gameConfig: game._id,
    balance: balance ?? game.initialBalance,
    portfolio: [],
    currentRound: game.currentRound,
    isActive: true,
  });
}
