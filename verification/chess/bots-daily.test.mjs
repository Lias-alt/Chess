import test from "node:test";
import assert from "node:assert/strict";
import { LocalBotEngine } from "../../src/chess-bot.mjs";
import { StandardGame } from "../../src/chess-rules.mjs";
import { DailyChessStore } from "../../src/daily-chess.mjs";
import { LocalMatchGame } from "../../src/local-matches.mjs";

const memory = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };

test("each bot level returns only legal moves and deterministic random control", async () => {
  for (const level of ["easy", "medium", "hard"]) {
    const rules = new StandardGame();
    const engine = new LocalBotEngine({ random: () => .5 });
    const move = await engine.chooseMove({ fen: rules.fen(), level });
    assert.ok(rules.moves().some((legal) => legal.from === move.from && legal.to === move.to && (legal.promotion ?? undefined) === move.promotion));
    assert.deepEqual(move, await engine.chooseMove({ fen: rules.fen(), level }));
  }
});

test("bot handles checkmate and drawn positions without inventing moves", async () => {
  const bot = new LocalBotEngine({ random: () => 0 });
  assert.equal(await bot.chooseMove({ fen: "7k/6Q1/6K1/8/8/8/8/8 b - - 0 1" }), null);
  assert.equal(await bot.chooseMove({ fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1" }), null);
  await assert.rejects(() => bot.chooseMove({ fen: new StandardGame().fen(), level: "impossible" }), RangeError);
});

test("bot moves enter the saved standard history; color and clock setup persist", async () => {
  let nextId = 0;
  const storage = memory(), game = new LocalMatchGame(storage, () => 10, () => `match-${++nextId}`);
  game.start({ orientation: "b", control: { baseMs: 120000, incrementMs: 2000, category: "Blitz" }, mode: "bot", bot: { color: "w", level: "medium" } });
  assert.equal(game.match.orientation, "b");
  assert.deepEqual(game.match.control, { baseMs: 120000, incrementMs: 2000, category: "Blitz" });
  const candidate = await new LocalBotEngine({ random: () => .5 }).chooseMove({ fen: game.fen(), level: "medium" });
  assert.ok(game.move(candidate));
  const restored = new LocalMatchGame(storage, () => 10, () => "other");
  assert.equal(restored.history().length, 1);
  assert.equal(restored.match.mode, "bot");
});

test("daily games persist multiple sessions, moves, resume, FEN and PGN", () => {
  const storage = memory(), store = new DailyChessStore(storage, { now: () => 123, id: (() => { let n = 0; return () => `daily-${++n}`; })() });
  const a = store.create({ color: "w" }), b = store.create({ color: "b" });
  assert.equal(store.move(a.id, { from: "e2", to: "e4" }), true);
  assert.equal(store.move(a.id, { from: "e7", to: "e5" }), true);
  const restored = new DailyChessStore(storage);
  assert.equal(restored.games.length, 2);
  assert.equal(restored.rules(a.id).history().length, 2);
  assert.match(restored.pgn(a.id), /1\. e4 e5/);
  assert.equal(restored.rules(b.id).fen(), b.initialFen);
});

test("daily FEN import starts a valid new history", () => {
  const store = new DailyChessStore(memory());
  const game = store.create({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" });
  assert.equal(store.rules(game.id).history().length, 0);
  assert.equal(store.rules(game.id).fen(), game.initialFen);
  assert.throws(() => store.create({ fen: "bad fen" }));
});

test("daily turn notice is local and idempotent; resignation and draw end sessions", () => {
  const store = new DailyChessStore(memory(), { id: (() => { let n = 0; return () => `g${++n}`; })() });
  const game = store.create({ color: "w" });
  assert.equal(store.notificationDue(game.id), false);
  store.move(game.id, { from: "e2", to: "e4" });
  assert.equal(store.notificationDue(game.id), false);
  store.move(game.id, { from: "e7", to: "e5" });
  assert.equal(store.notificationDue(game.id), true);
  assert.equal(store.notificationDue(game.id), false);
  assert.equal(store.agreeDraw(game.id), true);
  assert.equal(store.move(game.id, { from: "g1", to: "f3" }), false);
  const other = store.create(); assert.equal(store.resign(other.id), true);
  assert.equal(store.open(other.id).status, "resigned");
  assert.match(store.pgn(other.id), /\[Result "0-1"\]/);
});
