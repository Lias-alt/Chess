import test from "node:test";
import assert from "node:assert/strict";
import {
  STOCKFISH_ELO_TIERS,
  buildStockfishStrengthConfig,
  parseUciMove,
  parseBestMoveLine,
  parseMultiPvInfoLine,
  pickStockfishCandidate,
} from "../../src/stockfish-config.mjs";
import { StandardGame, replayToPly } from "../../src/chess-rules.mjs";
import { AI_BOT_LEVELS, chooseAiBotMove } from "../../src/chess-bot.mjs";

test("STOCKFISH_ELO_TIERS provides fine ascending ladder from 400 to 2400", () => {
  assert.ok(STOCKFISH_ELO_TIERS.length >= 10);
  assert.equal(STOCKFISH_ELO_TIERS[0].elo, 400);
  assert.equal(STOCKFISH_ELO_TIERS.at(-1).elo, 2400);
  for (let i = 1; i < STOCKFISH_ELO_TIERS.length; i++) {
    assert.ok(STOCKFISH_ELO_TIERS[i].elo > STOCKFISH_ELO_TIERS[i - 1].elo);
  }
  assert.equal(AI_BOT_LEVELS.length, STOCKFISH_ELO_TIERS.length);
});

test("buildStockfishStrengthConfig uses Skill Level below 1320 and UCI_Elo at 1320+", () => {
  const low = buildStockfishStrengthConfig("600");
  assert.equal(low.mode, "skill");
  assert.ok(low.options.some((o) => o.includes("UCI_LimitStrength value false")));
  assert.ok(low.options.some((o) => o.includes("Skill Level value")));
  assert.ok(low.multiPv >= 3);

  const high = buildStockfishStrengthConfig("2000");
  assert.equal(high.mode, "elo");
  assert.equal(high.maxDropCp, 0);
  assert.ok(high.options.some((o) => o === "setoption name UCI_LimitStrength value true"));
  assert.ok(high.options.some((o) => o === "setoption name UCI_Elo value 2000"));
});

test("UCI parsers handle normal moves, promotions, (none), and MultiPV lines", () => {
  assert.deepEqual(parseUciMove("e2e4"), { from: "e2", to: "e4" });
  assert.deepEqual(parseUciMove("a7a8q"), { from: "a7", to: "a8", promotion: "q" });
  assert.equal(parseUciMove("invalid"), null);

  assert.deepEqual(parseBestMoveLine("bestmove g1f3 ponder e7e5"), { from: "g1", to: "f3" });
  assert.equal(parseBestMoveLine("bestmove (none)"), null);

  const info = parseMultiPvInfoLine("info depth 4 seldepth 6 multipv 2 score cp -45 nodes 1200 pv c7c5 e2e4");
  assert.equal(info.multipv, 2);
  assert.equal(info.scoreCp, -45);
  assert.equal(info.mate, null);
  assert.deepEqual(info.move, { from: "c7", to: "c5" });
});

test("pickStockfishCandidate strictly locks best move at high Elo and picks forced mate", () => {
  const highCfg = buildStockfishStrengthConfig("1800");
  const best = { from: "e2", to: "e4" };
  const map = new Map([
    [1, { multipv: 1, scoreCp: 80, mate: null, move: best }],
    [2, { multipv: 2, scoreCp: 75, mate: null, move: { from: "d2", to: "d4" } }],
  ]);
  assert.deepEqual(pickStockfishCandidate(best, map, highCfg, () => 0.99), best);

  const lowCfg = buildStockfishStrengthConfig("600");
  const mateMap = new Map([
    [1, { multipv: 1, scoreCp: 10000, mate: 2, move: { from: "h5", to: "f7" } }],
    [2, { multipv: 2, scoreCp: 20, mate: null, move: { from: "a2", to: "a3" } }],
  ]);
  assert.deepEqual(pickStockfishCandidate({ from: "h5", to: "f7" }, mateMap, lowCfg, () => 0.99), { from: "h5", to: "f7" });
});

test("chooseAiBotMove prefers stockfishClient and suppresses remote coach calls by default", async () => {
  let calledFetch = false;
  const mockSf = {
    async chooseMove() { return { from: "g1", to: "f3" }; },
  };
  const res = await chooseAiBotMove({
    fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 2 3",
    level: "2000",
    stockfishClient: mockSf,
    fetcher: async () => { calledFetch = true; throw new Error("should not call"); },
  });
  assert.equal(res.source, "stockfish");
  assert.deepEqual(res.move, { from: "g1", to: "f3" });
  assert.equal(res.comment, "");
  assert.equal(calledFetch, false);
});

test("replayToPly scrubs strictly read-only without mutating the active game", () => {
  const g = new StandardGame();
  g.move("e4");
  g.move("e5");
  g.move("Nf3");
  g.move("Nc6");
  const liveFen = g.fen();
  const hist = g.history();

  const startSnap = replayToPly(g.initialFen, hist, 0);
  assert.equal(startSnap.ply, 0);
  assert.equal(startSnap.total, 4);
  assert.equal(startSnap.isLive, false);
  assert.equal(startSnap.fen, g.initialFen);

  const midSnap = replayToPly(g.initialFen, hist, 2);
  assert.equal(midSnap.ply, 2);
  assert.equal(midSnap.isLive, false);
  assert.equal(midSnap.lastMove.san, "e5");

  const liveSnap = replayToPly(g.initialFen, hist, 99);
  assert.equal(liveSnap.ply, 4);
  assert.equal(liveSnap.isLive, true);
  assert.equal(liveSnap.fen, liveFen);

  // Live game untouched
  assert.equal(g.fen(), liveFen);
  assert.equal(g.history().length, 4);
});
