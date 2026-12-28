import test from "node:test";
import assert from "node:assert/strict";
import { LocalMatchGame, timeControl, timePresets } from "../../src/local-matches.mjs";

function fixture() {
  const map = new Map(), storage = { getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v) };
  let time = 1000, serial = 0;
  const create = () => new LocalMatchGame(storage, () => time, () => String(++serial));
  return { create, advance: (ms) => { time += ms; } };
}
test("presets and custom bounds", () => {
  for (const list of Object.values(timePresets)) for (const [base, inc] of list) assert.equal(timeControl(base, inc).baseMs, base * 1000);
  assert.throws(() => timeControl(29, 0)); assert.throws(() => timeControl(10801, 0));
  assert.throws(() => timeControl(30, 61)); assert.equal(timeControl(10800, 60).incrementMs, 60000);
});
test("clock increment and elapsed time survive restart", () => {
  const f = fixture(), game = f.create(); game.start({ control: timeControl(60, 2, "Blitz") });
  f.advance(3000); assert.ok(game.move("e4")); assert.deepEqual(game.clocks(), { w: 59000, b: 60000 });
  f.advance(10000); const restored = f.create(); assert.deepEqual(restored.clocks(), { w: 59000, b: 50000 });
  f.advance(50000); assert.equal(restored.tick(), true); assert.equal(restored.status().winner, "w");
  assert.equal(restored.move("e5"), null);
});
test("local matches, undo, draw, resign, abort and PGN", () => {
  const game = fixture().create(); const first = game.match.id;
  assert.ok(game.move("e4")); assert.ok(game.undo()); assert.ok(game.move("d4"));
  assert.ok(game.agreeDraw()); assert.equal(game.status().reason, "agreement"); assert.match(game.pgn(), /1\/2-1\/2/);
  game.newGame(); assert.ok(game.action("resign", "w")); assert.equal(game.status().winner, "b");
  game.newGame(); assert.ok(game.action("abort", "w")); assert.equal(game.status().reason, "aborted");
  assert.ok(game.open(first)); assert.match(game.pgn(), /d4/); assert.equal(game.data.matches.length, 3);
});
test("invalid moves do not change the stored position", () => {
  const game = fixture().create(), fen = game.fen();
  assert.equal(game.move("e5"), null); assert.equal(game.fen(), fen);
});
