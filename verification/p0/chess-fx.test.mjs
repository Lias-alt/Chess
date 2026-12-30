import test from "node:test";
import assert from "node:assert/strict";
import { classifyMoveSound } from "../../src/chess-audio.mjs";
import { formatClockMs, materialSummary, findKingSquare, computeSquareFx, computePremoveTargets, projectPremoves } from "../../src/chess-board-fx.mjs";
import { defaults } from "../../src/preferences.mjs";
import { StandardGame } from "../../src/chess-rules.mjs";
import { searchPosition } from "../../src/analysis-search.mjs";
import { AI_BOT_LEVELS, chooseAiBotMove } from "../../src/chess-bot.mjs";
import { Chess } from "chess.js";

test("sounds are enabled by default per user preference", () => {
  assert.equal(defaults.sound, true);
});

test("premove preview supports chained moves without changing the played position", () => {
  const game = new StandardGame();
  const queue = [{ from: "g1", to: "f3" }, { from: "f3", to: "g5" }, { from: "e2", to: "e4" }];
  const projected = projectPremoves(game, queue);
  assert.equal(projected.piece("g5").type, "n");
  assert.equal(projected.piece("f3"), null);
  assert.equal(projected.piece("e4").type, "p");
  assert.equal(game.piece("g1").type, "n");
  assert.equal(game.history().length, 0);
  assert.equal(computeSquareFx(game, game.status(), null, queue).premoveQueue.length, 3);
});

test("classifyMoveSound distinguishes move, capture, castle, promote, check, mate, timeout, and draw", () => {
  assert.equal(classifyMoveSound({ san: "e4" }, { ended: false, reason: "playing" }), "move");
  assert.equal(classifyMoveSound({ san: "exd5", captured: "p" }, { ended: false, reason: "playing" }), "capture");
  assert.equal(classifyMoveSound({ san: "O-O" }, { ended: false, reason: "playing" }), "castle");
  assert.equal(classifyMoveSound({ san: "e8=Q", promotion: "q" }, { ended: false, reason: "playing" }), "promote");
  assert.equal(classifyMoveSound({ san: "Qh5+" }, { ended: false, reason: "check" }), "check");
  assert.equal(classifyMoveSound({ san: "Qh4#" }, { ended: true, reason: "checkmate" }), "gameEnd");
  assert.equal(classifyMoveSound(null, { ended: true, reason: "timeout" }), "gameEnd");
  assert.equal(classifyMoveSound(null, { ended: true, reason: "stalemate" }), "gameDraw");
});

test("formatClockMs formats minutes, tenths below 20s, and zero", () => {
  assert.equal(formatClockMs(60000), "1:00");
  assert.equal(formatClockMs(59100), "1:00");
  assert.equal(formatClockMs(59000), "0:59");
  assert.equal(formatClockMs(19900), "0:19.9");
  assert.equal(formatClockMs(8450), "0:08.4");
  assert.equal(formatClockMs(0), "0:00");
  assert.equal(formatClockMs(-500), "0:00");
});

test("materialSummary computes captured glyphs and net advantage", () => {
  const hist = [
    { color: "w", captured: "p" },
    { color: "w", captured: "q" },
    { color: "b", captured: "n" },
  ];
  assert.deepEqual(materialSummary(hist, "w"), { glyphs: "♛♟", advantage: 7 });
  assert.deepEqual(materialSummary(hist, "b"), { glyphs: "♞", advantage: 0 });
});

test("findKingSquare and computeSquareFx compute legal dots, capture rings, check, and checkmate kings", () => {
  const g = new StandardGame();
  assert.equal(findKingSquare(g, "w"), "e1");
  assert.equal(findKingSquare(g, "b"), "e8");

  const fxStart = computeSquareFx(g, g.status(), "e2");
  const hidden = computeSquareFx(g, g.status(), "e2", null, [], false);
  assert.equal(hidden.selectedSquare, "e2");
  assert.deepEqual(hidden.legalTargets, []);
  assert.deepEqual(hidden.captureTargets, []);
  assert.equal(fxStart.selectedSquare, "e2");
  assert.deepEqual(fxStart.legalTargets.sort(), ["e3", "e4"]);
  assert.deepEqual(fxStart.captureTargets, []);
  assert.equal(fxStart.kingCheckSq, null);

  // Fool's mate: 1. f3 e5 2. g4 Qh4#
  g.move("f3");
  g.move("e5");
  g.move("g4");
  g.move("Qh4#");
  const st = g.status();
  assert.equal(st.ended, true);
  assert.equal(st.reason, "checkmate");
  const fxMate = computeSquareFx(g, st, null);
  assert.equal(fxMate.kingCheckSq, "e1");
  assert.equal(fxMate.mateLoserSq, "e1");
  assert.equal(fxMate.mateWinnerSq, "e8");
});

test("computePremoveTargets supports pawn steps/diagonals, knight jumps, king castling, and premove FX", () => {
  const g = new StandardGame();
  const pawnTargets = computePremoveTargets(g, "e2", "w");
  assert.deepEqual(pawnTargets.sort(), ["d3", "e3", "e4", "f3"]);
  assert.deepEqual(computePremoveTargets(g, "b1", "w").sort(), ["a3", "c3", "d2"]);
  const kingTargets = computePremoveTargets(g, "e1", "w");
  assert.ok(kingTargets.includes("g1") && kingTargets.includes("c1"));
  assert.deepEqual(computePremoveTargets(g, "e4", "w"), []);

  const fxPm = computeSquareFx(g, g.status(), "e2", { from: "g1", to: "f3" }, pawnTargets);
  assert.equal(fxPm.premoveFrom, "g1");
  assert.equal(fxPm.premoveTo, "f3");
  assert.deepEqual(fxPm.premoveTargets.sort(), ["d3", "e3", "e4", "f3"]);
});

test("upgraded engine with quiescence captures hanging queen and refuses defended pawn bait", async () => {
  // Queen on d5 defended by pawn on e6; knight on c3 shouldn't take poisoned d5 pawn... wait: hanging queen on d5!
  const freeQueenFen = "4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1";
  const r1 = await searchPosition(freeQueenFen, { depth: 2, timeMs: 1200 }, Chess);
  assert.equal(r1.bestMove.from, "c3");
  assert.equal(r1.bestMove.to, "d5");

  // White queen on d4, black pawn on e5 defended by pawn on d6 — queen must NOT grab poisoned e5 pawn
  const poisonedFen = "4k3/8/3p4/4p3/3Q4/8/8/4K3 w - - 0 1";
  const r2 = await searchPosition(poisonedFen, { depth: 2, timeMs: 1200 }, Chess);
  assert.notEqual(r2.bestMove.to, "e5");
});

test("AI_BOT_LEVELS covers 400–2400 and 1200+ bots keep engine best move even if AI returns a weaker move", async () => {
  assert.deepEqual(AI_BOT_LEVELS.map((l) => l.elo), [400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400]);
  const res = await chooseAiBotMove({
    fen: "4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1",
    level: "1800",
    includeCoachComment: true,
    engine: {
      analyze: async () => ({
        bestMove: { from: "c3", to: "d5", scoreCp: 900, mate: null },
        candidates: [
          { from: "c3", to: "d5", san: "Nxd5", scoreCp: 900, mate: null },
          { from: "e1", to: "d1", san: "Kd1", scoreCp: -900, mate: null },
        ],
      }),
    },
    fetcher: async () => ({
      ok: true,
      json: async () => ({ move: { from: "e1", to: "d1" }, comment: "Guter Zug!" }),
    }),
  });
  assert.deepEqual(res.move, { from: "c3", to: "d5" });
  assert.equal(res.comment, "Guter Zug!");
});
