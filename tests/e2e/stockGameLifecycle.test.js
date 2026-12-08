import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app.js";
import { GameConfig, PlayerGame } from "../../models/stockGame.js";
import { bearer, createLoggedInUser } from "../helpers/auth.js";
import { gamePayload } from "../helpers/fixtures.js";

describe("stock game lifecycle", () => {
  it("runs a two-player game from configuration through the final leaderboard", async () => {
    const admin = await createLoggedInUser({ role: "admin" });
    const first = await createLoggedInUser({ name: "First Trader" });
    const second = await createLoggedInUser({ name: "Second Trader" });

    const created = await request(app)
      .post("/api/v1/stockGame/config")
      .set(bearer(admin.token))
      .send(
        gamePayload({
          initialBalance: 1000,
          totalRounds: 2,
          roundDuration: 3600,
          scheduledStartTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        })
      );
    expect(created.status).toBe(201);
    const gameId = created.body.gameConfig._id;

    const tooEarly = await request(app)
      .post(`/api/v1/stockGame/start/${gameId}`)
      .set(bearer(admin.token));
    expect(tooEarly.status).toBe(400);

    await GameConfig.findByIdAndUpdate(gameId, {
      scheduledStartTime: new Date(Date.now() - 1000),
    });

    const started = await request(app)
      .post(`/api/v1/stockGame/start/${gameId}`)
      .set(bearer(admin.token));
    expect(started.status).toBe(200);

    const joinFirst = await request(app)
      .post(`/api/v1/stockGame/join/${gameId}`)
      .set(bearer(first.token));
    const joinSecond = await request(app)
      .post(`/api/v1/stockGame/join/${gameId}`)
      .set(bearer(second.token));
    expect(joinFirst.status).toBe(201);
    expect(joinSecond.status).toBe(201);

    const buy = await request(app)
      .post(`/api/v1/stockGame/buy/${gameId}`)
      .set(bearer(first.token))
      .send({ stockSymbol: "ST0", units: 2 });
    expect(buy.status).toBe(200);
    const sell = await request(app)
      .post(`/api/v1/stockGame/sell/${gameId}`)
      .set(bearer(first.token))
      .send({ stockSymbol: "ST0", units: 1 });
    expect(sell.status).toBe(200);

    let player = await PlayerGame.findOne({ user: first.user._id });
    expect(player.balance).toBe(900);
    expect(player.portfolio[0].units).toBe(1);
    expect(player.transactionHistory).toHaveLength(2);

    const ended = await request(app)
      .post(`/api/v1/stockGame/end-round/${gameId}`)
      .set(bearer(admin.token));
    expect(ended.status).toBe(200);
    const next = await request(app)
      .post(`/api/v1/stockGame/start-next-round/${gameId}`)
      .set(bearer(admin.token));
    expect(next.status).toBe(200);
    expect(next.body.gameConfig.currentRound).toBe(1);

    const blocked = await request(app)
      .post(`/api/v1/stockGame/buy/${gameId}`)
      .set(bearer(second.token))
      .send({ stockSymbol: "ST1", units: 1 });
    expect(blocked.status).toBe(200);

    await request(app)
      .post(`/api/v1/stockGame/end-round/${gameId}`)
      .set(bearer(admin.token));
    const finished = await request(app)
      .post(`/api/v1/stockGame/start-next-round/${gameId}`)
      .set(bearer(admin.token));
    expect(finished.status).toBe(200);
    expect(finished.body.message).toBe("Game ended successfully");

    const afterClose = await request(app)
      .post(`/api/v1/stockGame/buy/${gameId}`)
      .set(bearer(first.token))
      .send({ stockSymbol: "ST0", units: 1 });
    expect(afterClose.status).toBe(400);

    const board = await request(app)
      .get(`/api/v1/stockGame/leaderboard/${gameId}`)
      .set(bearer(first.token));
    expect(board.status).toBe(200);
    expect(board.body.gameStatus).toBe("finished");
    expect(board.body.leaderboard).toHaveLength(2);
    expect(board.body.leaderboard[0].finalScore).toBeGreaterThanOrEqual(
      board.body.leaderboard[1].finalScore
    );

    player = await PlayerGame.findOne({ user: first.user._id });
    expect(player.isActive).toBe(false);
    expect(player.finalScore).toBeGreaterThan(0);
  });
});
