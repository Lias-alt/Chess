import test from "node:test";
import assert from "node:assert/strict";
import { createGameState, applyGameAction, clockAt, restoreRules } from "../../src/online-game-state.mjs";

const initial = (extra = {}) => createGameState({ baseMs: 60_000, incrementMs: 2_000, now: 1000, ...extra });
const act = (state, type, color, now, move) => applyGameAction(state, { type, color, move, expectedSequence: state.sequence }, now);
const move = (state, color, san, now) => act(state, "move", color, now, san);

test("time control bounds and clock progression", () => {
  assert.throws(() => initial({ baseMs: 29_999 }));
  assert.throws(() => initial({ incrementMs: 60_001 }));
  assert.deepEqual(clockAt(initial(), 4000), { w: 57_000, b: 60_000 });
});

test("legal moves charge elapsed time and add increment", () => {
  const first = move(initial(), "w", "e4", 4000);
  assert.equal(first.error, null);
  assert.deepEqual(first.state.remaining, { w: 59_000, b: 60_000 });
  assert.equal(first.state.turn, "b");
  assert.deepEqual(clockAt(first.state, 5000), { w: 59_000, b: 59_000 });
  assert.equal(restoreRules(first.state).fen(), first.state.fen);
});

test("illegal, wrong-turn and repeated actions leave position unchanged", () => {
  const start = initial();
  assert.equal(move(start, "w", "e5", 2000).error, "illegal_move");
  assert.equal(move(start, "b", "e5", 2000).error, "turn");
  const command = { type: "move", color: "w", move: "e4", expectedSequence: 0 };
  const next = applyGameAction(start, command, 2000).state;
  const duplicate = applyGameAction(next, command, 2000);
  assert.equal(duplicate.error, "stale");
  assert.equal(duplicate.state, next);
  assert.equal(start.moves.length, 0);
});

test("deadline takes precedence over a move at the exact boundary", () => {
  const result = move(initial(), "w", "e4", 61_000).state;
  assert.deepEqual(result.result, { reason: "timeout", winner: "b" });
  assert.equal(result.moves.length, 0);
  assert.equal(applyGameAction(result, { type: "tick", expectedSequence: 1 }, 62_000).error, "finished");
});

test("draw offers, rejection, agreement and resignation", () => {
  let state = act(initial(), "offer_draw", "w", 2000).state;
  assert.equal(act(state, "accept_draw", "w", 2100).error, "invalid_action");
  state = act(state, "decline_draw", "b", 3000).state;
  state = act(state, "offer_draw", "b", 4000).state;
  state = act(state, "accept_draw", "w", 5000).state;
  assert.deepEqual(state.result, { reason: "agreement", winner: null });
  assert.deepEqual(act(initial(), "resign", "b", 2000).state.result, { reason: "resignation", winner: "w" });
});

test("abort is limited to before the first move", () => {
  assert.equal(act(initial(), "abort", "w", 2000).state.result.reason, "aborted");
  const state = move(initial(), "w", "e4", 2000).state;
  assert.equal(act(state, "abort", "b", 3000).error, "invalid_action");
});

test("checkmate and replay retain the result", () => {
  let state = initial();
  for (const [color, san] of [["w", "f3"], ["b", "e5"], ["w", "g4"], ["b", "Qh4#"]]) {
    state = move(state, color, san, state.since + 100).state;
  }
  assert.deepEqual(state.result, { reason: "checkmate", winner: "b" });
  assert.equal(restoreRules(JSON.parse(JSON.stringify(state))).status().reason, "checkmate");
});

test("replay preserves repetition history", () => {
  let state = initial();
  for (const [color, san] of [["w", "Nf3"], ["b", "Nf6"], ["w", "Ng1"], ["b", "Ng8"],
    ["w", "Nf3"], ["b", "Nf6"], ["w", "Ng1"], ["b", "Ng8"]]) {
    state = move(state, color, san, state.since + 100).state;
  }
  state = act(state, "claim_draw", "w", state.since + 100).state;
  assert.equal(state.result.reason, "threefold");
});

test("a serialized state resumes its clock without pausing", () => {
  const state = move(initial(), "w", "e4", 2000).state;
  const restored = JSON.parse(JSON.stringify(state));
  assert.deepEqual(clockAt(restored, 12_000), { w: 61_000, b: 50_000 });
  assert.equal(restoreRules(restored).fen(), state.fen);
});

test("two actions based on the same position cannot both advance it", () => {
  const start = initial();
  const first = { type: "move", color: "w", move: "e4", expectedSequence: 0 };
  const second = { type: "move", color: "w", move: "d4", expectedSequence: 0 };
  const accepted = applyGameAction(start, first, 2000).state;
  const rejected = applyGameAction(accepted, second, 2000);
  assert.equal(rejected.error, "stale");
  assert.equal(rejected.state.moves.length, 1);
});

test("timeout against a lone king is a draw", () => {
  const state = initial({ fen: "7k/8/8/8/8/8/4Q3/4K3 w - - 0 1" });
  assert.deepEqual(act(state, "tick", null, 61_000).state.result, { reason: "timeout", winner: null });
});
