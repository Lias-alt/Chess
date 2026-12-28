import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { AnalysisEngine } from "../../src/analysis-engine.mjs";
import { searchPosition } from "../../src/analysis-search.mjs";
import { importPgn, exportPgn } from "../../src/analysis-pgn.mjs";
import { LocalBotEngine } from "../../src/chess-bot.mjs";
import { StandardGame } from "../../src/chess-rules.mjs";

test("search initializes on valid FEN and returns legal scored candidates", async () => {
  const game = new StandardGame(), result = await searchPosition(game.fen(), { depth: 2, timeMs: 3000 }, Chess);
  assert.equal(result.depth, 2);
  assert.ok(result.candidates.length > 1 && result.candidates.length <= 5);
  assert.ok(game.moves().some((move) => move.san === result.bestMove.san));
  assert.ok(Number.isFinite(result.bestMove.scoreCp));
});

test("search rejects invalid FEN and returns a mate score for a forced mate", async () => {
  await assert.rejects(() => searchPosition("not a fen", {}, Chess));
  const result = await searchPosition("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", { depth: 1, timeMs: 1000 }, Chess);
  assert.equal(result.bestMove.mate, 1);
  assert.match(result.bestMove.san, /#$/);
});

test("search progress advances and resource limits are bounded", async () => {
  const progress = [];
  const result = await searchPosition(new StandardGame().fen(), { depth: 2, timeMs: 1800, onProgress: (item) => progress.push(item) }, Chess);
  assert.ok(progress.length >= 1);
  assert.equal(progress.at(-1).completedDepth, result.depth);
  await assert.rejects(() => searchPosition(new StandardGame().fen(), { depth: 6 }, Chess), RangeError);
});

class FakeWorker {
  constructor() { this.terminated = false; this.messages = []; }
  postMessage(message) { this.messages.push(message); }
  terminate() { this.terminated = true; }
  result(result) { this.onmessage({ data: { type: "result", id: this.messages[0].id, result } }); }
  progress(progress) { this.onmessage({ data: { type: "progress", id: this.messages[0].id, ...progress } }); }
}

test("Worker client communicates, reports progress, restarts and cancels", async () => {
  const workers = [], engine = new AnalysisEngine({ workerFactory: () => { const worker = new FakeWorker(); workers.push(worker); return worker; } });
  const updates = [], pending = engine.analyze("fen", { onProgress: (value) => updates.push(value) });
  workers[0].progress({ depth: 1 }); workers[0].result({ bestMove: { san: "e4" } });
  assert.equal((await pending).bestMove.san, "e4"); assert.equal(updates.length, 1); assert.equal(workers[0].terminated, true);
  const cancelled = engine.analyze("fen"); engine.stop();
  await assert.rejects(cancelled, { name: "AbortError" }); assert.equal(workers[1].terminated, true);
});

test("Worker errors surface and a new position ignores a stopped worker", async () => {
  let worker; const engine = new AnalysisEngine({ workerFactory: () => (worker = new FakeWorker()) });
  const failed = engine.analyze("invalid"); worker.onerror({ message: "worker crash" });
  await assert.rejects(failed, /worker crash/); assert.equal(worker.terminated, true);
  const old = engine.analyze("first"); const staleId = worker.messages[0].id; engine.stop(); await assert.rejects(old, { name: "AbortError" });
  const current = engine.analyze("second"); worker.onmessage({ data: { type: "result", id: staleId, result: { bestMove: null } } });
  worker.result({ bestMove: { san: "d4" } }); assert.equal((await current).bestMove.san, "d4");
});

test("engine evaluations round-trip through PGN without merging human comments", () => {
  const tree = importPgn("[Event \"Test\"]\n\n1. e4 {Good move [%eval 0.34]} e5 *")[0];
  assert.equal(tree.nodes.get(1).comment, "Good move");
  assert.equal(tree.nodes.get(1).engineEvaluation.cp, 34);
  const exported = exportPgn(tree), restored = importPgn(exported)[0];
  assert.match(exported, /\[%eval 0\.34\]/); assert.equal(restored.nodes.get(1).comment, "Good move"); assert.equal(restored.nodes.get(1).engineEvaluation.cp, 34);
});

test("bot uses search when available and retains legal P9 fallback on worker error", async () => {
  const game = new StandardGame(), candidates = game.moves();
  const backed = new LocalBotEngine({ engine: { analyze: async () => ({ bestMove: { from: "e2", to: "e4" } }) } });
  assert.deepEqual(await backed.chooseMove({ fen: game.fen(), level: "hard" }), { from: "e2", to: "e4" });
  const fallback = new LocalBotEngine({ random: () => 0, engine: { analyze: async () => { throw new Error("offline"); } } });
  const move = await fallback.chooseMove({ fen: game.fen(), level: "easy" });
  assert.ok(candidates.some((candidate) => candidate.from === move.from && candidate.to === move.to));
});
