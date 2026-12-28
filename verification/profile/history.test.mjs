import test from "node:test";
import assert from "node:assert/strict";
import { historyFromPgn, historyStats, filterHistory, queueAnalysisPgn, takeAnalysisPgn } from "../../src/profile-history.mjs";

const pgn = `[White "Alex"]\n[Black "Sam"]\n[Date "2026.01.01"]\n[TimeControl "300+3"]\n[Result "1-0"]\n\n1. e4 e5 1-0
\n[White "Lee"]\n[Black "Alex"]\n[Result "1/2-1/2"]\n\n1. d4 d5 1/2-1/2
\n[White "Sam"]\n[Black "Alex"]\n[Result "1-0"]\n\n1. c4 1-0`;

test("import computes only completed games matching the supplied name", () => {
  const games = historyFromPgn(pgn, "Alex");
  assert.deepEqual(historyStats(games), { total: 3, win: 1, loss: 1, draw: 1 });
  assert.equal(filterHistory(games, { opponent: "sam", result: "win", timeControl: "300+3" }).length, 1);
  assert.equal(historyFromPgn(pgn, "Nobody").length, 0);
  assert.throws(() => historyFromPgn(pgn, ""));
});

test("exported game can be handed to analysis once", () => {
  const game = historyFromPgn(pgn, "Alex")[0];
  queueAnalysisPgn(game.pgn);
  assert.match(takeAnalysisPgn(), /e4/);
  assert.equal(takeAnalysisPgn(), null);
});
