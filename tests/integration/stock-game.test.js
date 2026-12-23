import { expect, it } from "vitest";
import { GameConfig, PlayerGame } from "../../models/stockGame.js";
import { createAccount } from "../helpers/account.js";

it("schedules a game, trades at round prices, and persists the final score", async () => {
  const admin = await createAccount("Admin", "admin");
  const player = await createAccount("Player");
  const stocks = Array.from({ length: 10 }, (_, index) => ({
    name: `Stock ${index}`,
    symbol: `ST${index}`,
    initialPrice: 10,
    finalPrices: Array(13).fill(20),
  }));
  const config = {
    stocks,
    scheduledStartTime: new Date(Date.now() + 60_000).toISOString(),
    initialBalance: 1000,
    roundDuration: 300,
    totalRounds: 2,
  };
  await player.request("post", "/stockGame/config").send(config).expect(403);
  await admin
    .request("post", "/stockGame/config")
    .send({ ...config, stocks: stocks.slice(1) })
    .expect(400);
  const created = await admin
    .request("post", "/stockGame/config")
    .send(config)
    .expect(201);
  const gameId = created.body.gameConfig._id;
  const gameRequest = (account, method, operation) =>
    account.request(method, `/stockGame/${operation}/${gameId}`);

  await player.request("get", "/stockGame/all").expect(403);
  const all = await admin.request("get", "/stockGame/all").expect(200);
  const active = await player.request("get", "/stockGame/active").expect(200);
  for (const { body } of [all, active]) {
    expect(body.games).toHaveLength(1);
    expect(body.games[0]).toMatchObject({ _id: gameId, status: "scheduled" });
  }
  await gameRequest(admin, "post", "start").expect(400);
  await gameRequest(player, "post", "join").expect(400);
  await GameConfig.findByIdAndUpdate(gameId, {
    scheduledStartTime: new Date(0),
  });
  await gameRequest(admin, "post", "start").expect(200);
  await gameRequest(player, "post", "join").expect(201);
  await gameRequest(player, "post", "join").expect(400);

  const firstRound = await gameRequest(player, "get", "state").expect(200);
  expect(firstRound.body.gameConfig).toMatchObject({
    currentRound: 0,
    roundStatus: "active",
  });
  expect(firstRound.body.stocks[0]).toMatchObject({
    symbol: "ST0",
    currentPrice: 10,
  });
  const trade = { stockSymbol: "ST0", units: 2 };
  const buy = await gameRequest(player, "post", "buy").send(trade).expect(200);
  expect(buy.body.playerGame.balance).toBe(980);
  expect(buy.body.playerGame.portfolio[0]).toMatchObject({
    stock: "ST0",
    units: 2,
  });
  await gameRequest(player, "post", "sell")
    .send({ ...trade, units: 3 })
    .expect(400);
  await gameRequest(admin, "post", "start-next-round").expect(400);
  await gameRequest(admin, "post", "end-round").expect(200);
  await gameRequest(player, "post", "buy").send(trade).expect(400);
  await gameRequest(admin, "post", "start-next-round").expect(200);

  const sell = await gameRequest(player, "post", "sell")
    .send(trade)
    .expect(200);
  expect(sell.body.playerGame.balance).toBe(1020);
  expect(sell.body.playerGame.portfolio).toEqual([]);
  const finished = await gameRequest(admin, "post", "advance").expect(200);
  expect(finished.body.gameConfig.status).toBe("finished");
  const scores = await gameRequest(player, "get", "leaderboard").expect(200);
  expect(scores.body.leaderboard[0]).toMatchObject({
    finalScore: 1020,
    isActive: false,
  });
  const details = await gameRequest(player, "get", "details").expect(200);
  expect(details.body).toMatchObject({
    gameConfig: { _id: gameId, status: "finished" },
    playerGame: { finalScore: 1020 },
  });
  const history = await player
    .request("get", "/stockGame/my-games")
    .expect(200);
  expect(history.body.games).toHaveLength(1);
  expect(history.body.games[0].gameConfig._id).toBe(gameId);
  expect(
    await PlayerGame.countDocuments({ user: player.id, gameConfig: gameId })
  ).toBe(1);
});
