import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { GameConfig, PlayerGame } from "../../models/stockGame.js";
import { bearer, createLoggedInUser } from "../helpers/auth.js";
import {
  createPlayer,
  createStartedGame,
  gamePayload,
  stockList,
} from "../helpers/fixtures.js";

async function admin() {
  return createLoggedInUser({ role: "admin", name: "Game Admin" });
}

describe("POST /api/v1/stockGame/config", () => {
  it("lets an admin create a scheduled game with 10 stocks", async () => {
    const account = await admin();
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload());

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.gameConfig.status).toBe("scheduled");
    expect(response.body.gameConfig.isActive).toBe(false);
    expect(response.body.gameConfig.stocks).toHaveLength(10);
    expect(response.body.gameConfig.initialBalance).toBe(100000);
  });

  it("rejects a normal user", async () => {
    const account = await createLoggedInUser();
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload());

    expect(response.status).toBe(403);
    expect(await GameConfig.countDocuments()).toBe(0);
  });

  it("rejects a stock list that is not exactly 10 long", async () => {
    const account = await admin();
    const stocks = stockList().slice(0, 9);
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload({ stocks }));

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Exactly 10 stocks are required");
  });

  it("rejects 10 final prices while the error text says 10 are required", async () => {
    const account = await admin();
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload({ stocks: stockList(10) }));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/exactly 10 final prices/);
  });

  it("accepts a stock that has the 10 final prices named by the error message", async () => {
    const account = await admin();
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload({ stocks: stockList(10) }));

    expect(response.status).toBe(201);
    expect(response.body.gameConfig.stocks[0].finalPrices).toHaveLength(10);
  });

  it("rejects a negative price or balance", async () => {
    const account = await admin();
    const stocks = stockList();
    stocks[0].initialPrice = -5;
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload({ stocks, initialBalance: -1 }));

    expect(response.status).toBe(400);
    expect(await GameConfig.countDocuments()).toBe(0);
  });

  it("rejects a scheduled start time that is not in the future", async () => {
    const account = await admin();
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(
        gamePayload({
          scheduledStartTime: new Date(Date.now() - 60 * 1000).toISOString(),
        })
      );

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/future/);
  });

  it("rejects a missing scheduled start time", async () => {
    const account = await admin();
    const body = gamePayload();
    delete body.scheduledStartTime;
    const response = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/Scheduled start time is required/);
  });

  it("rejects a zero round duration and a zero round count", async () => {
    const account = await admin();
    const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const duration = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(gamePayload({ roundDuration: 0, scheduledStartTime: future }));
    const rounds = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(
        gamePayload({
          totalRounds: 0,
          scheduledStartTime: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        })
      );

    expect(duration.status).toBe(400);
    expect(rounds.status).toBe(400);
  });
});

describe("stock game admin lifecycle", () => {
  it("refuses to start a game before its scheduled time", async () => {
    const account = await admin();
    const created = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(account.token))
      .send(
        gamePayload({
          scheduledStartTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        })
      );

    const response = await request(app)
      .post(`/api/v1/stockGame/start/${created.body.gameConfig._id}`)
      .set(bearer(account.token));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/Cannot start game before scheduled time/);
    const saved = await GameConfig.findById(created.body.gameConfig._id);
    expect(saved.status).toBe("scheduled");
  });

  it("starts a due game, ends the round, and opens the next round", async () => {
    const account = await admin();
    const game = await createStartedGame({ isActive: false, status: "scheduled", roundStatus: "waiting" });
    await GameConfig.findByIdAndUpdate(game._id, {
      isActive: false,
      status: "scheduled",
      roundStatus: "waiting",
      currentRound: 0,
    });

    const started = await request(app)
      .post(`/api/v1/stockGame/start/${game._id}`)
      .set(bearer(account.token));
    const again = await request(app)
      .post(`/api/v1/stockGame/start/${game._id}`)
      .set(bearer(account.token));
    const ended = await request(app)
      .post(`/api/v1/stockGame/end-round/${game._id}`)
      .set(bearer(account.token));
    const next = await request(app)
      .post(`/api/v1/stockGame/start-next-round/${game._id}`)
      .set(bearer(account.token));

    expect(started.status).toBe(200);
    expect(started.body.gameConfig.status).toBe("active");
    expect(started.body.gameConfig.roundStatus).toBe("active");
    expect(again.status).toBe(400);
    expect(again.body.error).toBe("Game is already active");
    expect(ended.status).toBe(200);
    expect(ended.body.gameConfig.roundStatus).toBe("ended");
    expect(next.status).toBe(200);
    expect(next.body.gameConfig.currentRound).toBe(1);
    expect(next.body.gameConfig.roundStatus).toBe("active");
  });

  it("rejects ending a round that is not active and starting a next round too early", async () => {
    const account = await admin();
    const game = await createStartedGame();
    const tooSoon = await request(app)
      .post(`/api/v1/stockGame/start-next-round/${game._id}`)
      .set(bearer(account.token));

    expect(tooSoon.status).toBe(400);
    expect(tooSoon.body.error).toMatch(/End the current round first/);

    await request(app)
      .post(`/api/v1/stockGame/end-round/${game._id}`)
      .set(bearer(account.token));
    const secondEnd = await request(app)
      .post(`/api/v1/stockGame/end-round/${game._id}`)
      .set(bearer(account.token));
    expect(secondEnd.status).toBe(400);
  });

  it("finishes the game when the last round is advanced", async () => {
    const account = await admin();
    const player = await createLoggedInUser();
    const game = await createStartedGame({ totalRounds: 1 });
    await createPlayer(player.user._id, game, 1000);

    await request(app)
      .post(`/api/v1/stockGame/end-round/${game._id}`)
      .set(bearer(account.token));
    const response = await request(app)
      .post(`/api/v1/stockGame/start-next-round/${game._id}`)
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Game ended successfully");
    const saved = await GameConfig.findById(game._id);
    expect(saved.status).toBe("finished");
    expect(saved.isActive).toBe(false);
    const savedPlayer = await PlayerGame.findOne({ user: player.user._id });
    expect(savedPlayer.isActive).toBe(false);
    expect(savedPlayer.finalScore).toBe(1000);
  });

  it("rejects admin actions from a normal user and a missing game", async () => {
    const account = await createLoggedInUser();
    const game = await createStartedGame();
    const start = await request(app)
      .post(`/api/v1/stockGame/start/${game._id}`)
      .set(bearer(account.token));
    const missing = await request(app)
      .post("/api/v1/stockGame/end-round/507f1f77bcf86cd799439011")
      .set(bearer((await admin()).token));

    expect(start.status).toBe(403);
    expect(missing.status).toBe(404);
  });

  it("keeps the deprecated advance route moving an active game forward", async () => {
    const account = await admin();
    const game = await createStartedGame({ totalRounds: 3 });
    const response = await request(app)
      .post(`/api/v1/stockGame/advance/${game._id}`)
      .set(bearer(account.token));

    expect(response.status).toBe(200);
    expect(response.body.gameConfig.currentRound).toBe(1);
    expect(response.body.gameConfig.roundStatus).toBe("active");
  });

  it("returns every game to an admin and hides the full list from a player", async () => {
    const account = await admin();
    await createStartedGame();
    const player = await createLoggedInUser();
    const allowed = await request(app)
      .get("/api/v1/stockGame/all")
      .set(bearer(account.token));
    const denied = await request(app)
      .get("/api/v1/stockGame/all")
      .set(bearer(player.token));

    expect(allowed.status).toBe(200);
    expect(allowed.body.games.length).toBeGreaterThanOrEqual(1);
    expect(denied.status).toBe(403);
  });
});

describe("stock game player operations", () => {
  it("joins an active game with the configured balance and an empty portfolio", async () => {
    const game = await createStartedGame({ initialBalance: 50000 });
    const player = await createLoggedInUser();
    const response = await request(app)
      .post(`/api/v1/stockGame/join/${game._id}`)
      .set(bearer(player.token));

    expect(response.status).toBe(201);
    expect(response.body.playerGame.balance).toBe(50000);
    expect(response.body.playerGame.portfolio).toEqual([]);
    const duplicate = await request(app)
      .post(`/api/v1/stockGame/join/${game._id}`)
      .set(bearer(player.token));
    expect(duplicate.status).toBe(400);
    expect(duplicate.body.error).toBe("You already joined this game");
  });

  it("rejects a join before the scheduled time, before start, and after the game finishes", async () => {
    const player = await createLoggedInUser();
    const future = await GameConfig.create({
      ...gamePayload({
        scheduledStartTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }),
      isActive: false,
      status: "scheduled",
    });
    const scheduled = await createStartedGame({
      isActive: false,
      status: "scheduled",
      roundStatus: "waiting",
    });
    const finished = await createStartedGame({
      isActive: false,
      status: "finished",
      roundStatus: "ended",
    });

    const early = await request(app)
      .post(`/api/v1/stockGame/join/${future._id}`)
      .set(bearer(player.token));
    const waiting = await request(app)
      .post(`/api/v1/stockGame/join/${scheduled._id}`)
      .set(bearer(player.token));
    const done = await request(app)
      .post(`/api/v1/stockGame/join/${finished._id}`)
      .set(bearer(player.token));
    const missing = await request(app)
      .post("/api/v1/stockGame/join/507f1f77bcf86cd799439011")
      .set(bearer(player.token));

    expect(early.status).toBe(400);
    expect(waiting.status).toBe(400);
    expect(done.status).toBe(400);
    expect(missing.status).toBe(404);
    expect(await PlayerGame.countDocuments({ user: player.user._id })).toBe(0);
  });

  it("returns the caller's state, active games, own games, and details", async () => {
    const game = await createStartedGame();
    const player = await createLoggedInUser();
    const other = await createLoggedInUser();
    await createPlayer(player.user._id, game);
    await createPlayer(other.user._id, game);

    const state = await request(app)
      .get(`/api/v1/stockGame/state/${game._id}`)
      .set(bearer(player.token));
    const active = await request(app)
      .get("/api/v1/stockGame/active")
      .set(bearer(player.token));
    const mine = await request(app)
      .get("/api/v1/stockGame/my-games")
      .set(bearer(player.token));
    const details = await request(app)
      .get(`/api/v1/stockGame/details/${game._id}`)
      .set(bearer(player.token));

    expect(state.status).toBe(200);
    expect(state.body.stocks).toHaveLength(10);
    expect(state.body.stocks[0].currentPrice).toBe(100);
    expect(state.body.playerGame.user).toBe(player.user._id.toString());
    expect(JSON.stringify(state.body)).not.toContain(other.user._id.toString());
    expect(state.body.gameConfig.finalPrices).toBeUndefined();
    expect(active.status).toBe(200);
    expect(active.body.games.some((item) => item._id === game._id.toString())).toBe(
      true
    );
    expect(mine.status).toBe(200);
    expect(mine.body.games).toHaveLength(1);
    expect(details.status).toBe(200);
    expect(details.body.playerGame.user).toBe(player.user._id.toString());
    expect(details.body.gameConfig.stocks[0].finalPrices).toBeUndefined();
  });

  it("buys and sells stock and keeps the balance, portfolio, and history consistent", async () => {
    const game = await createStartedGame();
    const player = await createLoggedInUser();
    await createPlayer(player.user._id, game, 100000);

    const bought = await request(app)
      .post(`/api/v1/stockGame/buy/${game._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 2 });
    const sold = await request(app)
      .post(`/api/v1/stockGame/sell/${game._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 1 });

    expect(bought.status).toBe(200);
    expect(sold.status).toBe(200);
    const saved = await PlayerGame.findOne({ user: player.user._id });
    expect(saved.balance).toBe(99900);
    expect(saved.portfolio).toHaveLength(1);
    expect(saved.portfolio[0].units).toBe(1);
    expect(saved.transactionHistory.map((entry) => entry.type)).toEqual([
      "buy",
      "sell",
    ]);
  });

  it("rejects insufficient funds, insufficient shares, and an unknown symbol", async () => {
    const game = await createStartedGame({ initialBalance: 50 });
    const player = await createLoggedInUser();
    await createPlayer(player.user._id, game, 50);

    const poor = await request(app)
      .post(`/api/v1/stockGame/buy/${game._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 1 });
    const missing = await request(app)
      .post(`/api/v1/stockGame/buy/${game._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "NOPE", units: 1 });
    const unsold = await request(app)
      .post(`/api/v1/stockGame/sell/${game._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 1 });

    expect(poor.status).toBe(400);
    expect(poor.body.error).toBe("Insufficient balance");
    expect(missing.status).toBe(404);
    expect(unsold.status).toBe(400);
    expect(unsold.body.error).toBe("Insufficient stock units");
    const saved = await PlayerGame.findOne({ user: player.user._id });
    expect(saved.balance).toBe(50);
    expect(saved.portfolio).toHaveLength(0);
  });

  it("rejects zero and negative units", async () => {
    const game = await createStartedGame();
    const player = await createLoggedInUser();
    await createPlayer(player.user._id, game, 100000);

    for (const units of [0, -2]) {
      const response = await request(app)
        .post(`/api/v1/stockGame/buy/${game._id}`)
        .set(bearer(player.token))
        .send({ stockSymbol: "ST0", units });
      expect(response.status).toBe(400);
    }

    const saved = await PlayerGame.findOne({ user: player.user._id });
    expect(saved.balance).toBe(100000);
  });

  it("rejects fractional and non-numeric units", async () => {
    const game = await createStartedGame();
    const player = await createLoggedInUser();
    await createPlayer(player.user._id, game, 100000);

    for (const units of [1.5, "abc"]) {
      const response = await request(app)
        .post(`/api/v1/stockGame/buy/${game._id}`)
        .set(bearer(player.token))
        .send({ stockSymbol: "ST0", units });
      expect(response.status).toBe(400);
    }

    const saved = await PlayerGame.findOne({ user: player.user._id });
    expect(saved.balance).toBe(100000);
    expect(saved.portfolio).toHaveLength(0);
  });

  it("rejects trading outside an active round, without joining, and after the game ends", async () => {
    const ended = await createStartedGame({ roundStatus: "ended" });
    const finished = await createStartedGame({
      isActive: false,
      status: "finished",
      roundStatus: "ended",
    });
    const active = await createStartedGame();
    const player = await createLoggedInUser();
    await createPlayer(player.user._id, ended);
    await createPlayer(player.user._id, finished, 1000);

    const paused = await request(app)
      .post(`/api/v1/stockGame/buy/${ended._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 1 });
    const absent = await request(app)
      .post(`/api/v1/stockGame/buy/${active._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 1 });
    const closed = await request(app)
      .post(`/api/v1/stockGame/sell/${finished._id}`)
      .set(bearer(player.token))
      .send({ stockSymbol: "ST0", units: 1 });

    expect(paused.status).toBe(400);
    expect(absent.status).toBe(400);
    expect(absent.body.error).toBe("You haven't joined this game");
    expect(closed.status).toBe(400);
  });

  it("does not let two simultaneous buys spend more than the balance", async () => {
    const stocks = stockList();
    stocks[0].initialPrice = 100;
    const game = await createStartedGame({ initialBalance: 150, stocks });
    const player = await createLoggedInUser();
    await createPlayer(player.user._id, game, 150);

    await Promise.all([
      request(app)
        .post(`/api/v1/stockGame/buy/${game._id}`)
        .set(bearer(player.token))
        .send({ stockSymbol: "ST0", units: 1 }),
      request(app)
        .post(`/api/v1/stockGame/buy/${game._id}`)
        .set(bearer(player.token))
        .send({ stockSymbol: "ST0", units: 1 }),
    ]);

    const saved = await PlayerGame.findOne({ user: player.user._id });
    expect(saved.balance).toBeGreaterThanOrEqual(0);
    expect(saved.balance).toBe(50);
    expect(saved.portfolio[0].units).toBe(1);
  });

  it("does not let two simultaneous sells drive holdings negative", async () => {
    const game = await createStartedGame();
    const player = await createLoggedInUser();
    const portfolio = await createPlayer(player.user._id, game, 0);
    portfolio.portfolio.push({ stock: "ST0", units: 1, purchasePrice: 100 });
    await portfolio.save();

    await Promise.all([
      request(app)
        .post(`/api/v1/stockGame/sell/${game._id}`)
        .set(bearer(player.token))
        .send({ stockSymbol: "ST0", units: 1 }),
      request(app)
        .post(`/api/v1/stockGame/sell/${game._id}`)
        .set(bearer(player.token))
        .send({ stockSymbol: "ST0", units: 1 }),
    ]);

    const saved = await PlayerGame.findOne({ user: player.user._id });
    const holding = saved.portfolio.find((item) => item.stock === "ST0");
    expect(holding === undefined || holding.units >= 0).toBe(true);
    expect(saved.balance).toBe(100);
  });
});

describe("GET /api/v1/stockGame/leaderboard/:gameId", () => {
  it("orders players by score and hides private trading history", async () => {
    const game = await createStartedGame();
    const low = await createLoggedInUser({ name: "Low Player" });
    const high = await createLoggedInUser({ name: "High Player" });
    await createPlayer(low.user._id, game, 100);
    const rich = await createPlayer(high.user._id, game, 500);
    rich.transactionHistory.push({
      round: 0,
      type: "buy",
      stock: "ST0",
      units: 1,
      price: 100,
    });
    await rich.save();

    const response = await request(app)
      .get(`/api/v1/stockGame/leaderboard/${game._id}`)
      .set(bearer(low.token));

    expect(response.status).toBe(200);
    expect(response.body.leaderboard[0].user.name).toBe("High Player");
    expect(response.body.leaderboard[1].user.name).toBe("Low Player");
    expect(response.body.leaderboard[0].finalScore).toBeGreaterThan(
      response.body.leaderboard[1].finalScore
    );
    expect(response.body.leaderboard[0].user.email).toBeUndefined();
    expect(response.body.leaderboard[0].transactionHistory).toBeUndefined();
  });

  it("returns an empty leaderboard and 404 for a missing game", async () => {
    const game = await createStartedGame();
    const player = await createLoggedInUser();
    const empty = await request(app)
      .get(`/api/v1/stockGame/leaderboard/${game._id}`)
      .set(bearer(player.token));
    const missing = await request(app)
      .get("/api/v1/stockGame/leaderboard/507f1f77bcf86cd799439011")
      .set(bearer(player.token));

    expect(empty.status).toBe(200);
    expect(empty.body.leaderboard).toEqual([]);
    expect(missing.status).toBe(404);
  });
});
