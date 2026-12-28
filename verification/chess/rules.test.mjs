import test from "node:test";
import assert from "node:assert/strict";
import { StandardGame } from "../../src/chess-rules.mjs";

const play = (game, ...moves) => { for (const move of moves) assert.ok(game.move(move), `legal move ${move}`); };

test("legal and illegal moves preserve state, undo and reset", () => {
  const game = new StandardGame();
  const start = game.fen();
  assert.equal(game.move({ from: "e2", to: "e5" }), null);
  assert.equal(game.fen(), start);
  assert.ok(game.move({ from: "e2", to: "e4" }));
  assert.equal(game.turn(), "b");
  assert.equal(game.moves("e7").length, 2);
  assert.ok(game.undo());
  assert.equal(game.fen(), start);
  game.reset(); assert.equal(game.fen(), start);
});

test("castling and en passant update all affected squares", () => {
  const castle = new StandardGame("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  play(castle, "O-O");
  assert.equal(castle.piece("g1").type, "k");
  assert.equal(castle.piece("f1").type, "r");
  assert.equal(castle.piece("h1"), undefined);
  const ep = new StandardGame("7k/8/8/3pP3/8/8/8/7K w - d6 0 2");
  play(ep, "exd6");
  assert.equal(ep.piece("d6").type, "p");
  assert.equal(ep.piece("d5"), undefined);
});

test("castling through check and exposing the king are illegal", () => {
  const castle = new StandardGame("r3k2r/8/8/8/2b5/8/8/R3K2R w KQkq - 0 1");
  const before = castle.fen();
  assert.equal(castle.move("O-O"), null);
  assert.equal(castle.fen(), before);
  const pin = new StandardGame("4r2k/8/8/8/8/8/4R3/4K3 w - - 0 1");
  assert.equal(pin.move({ from: "e2", to: "d2" }), null);
});

test("promotion supports underpromotion", () => {
  const game = new StandardGame("7k/P7/8/8/8/8/8/7K w - - 0 1");
  assert.equal(game.move({ from: "a7", to: "a8" }), null);
  assert.ok(game.move({ from: "a7", to: "a8", promotion: "n" }));
  assert.equal(game.piece("a8").type, "n");
});

test("check, checkmate and stalemate", () => {
  const game = new StandardGame();
  play(game, "f3", "e5", "g4", "Qh4+");
  assert.equal(game.status().reason, "checkmate");
  const check = new StandardGame("7k/8/8/8/8/8/7R/K7 b - - 0 1");
  assert.equal(check.status().reason, "check");
  const stale = new StandardGame("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.equal(stale.status().reason, "stalemate");
  assert.equal(stale.move("Kh7"), null);
});

test("draw claims, automatic repetition, material and move counters", () => {
  const game = new StandardGame();
  const cycle = ["Nf3", "Nf6", "Ng1", "Ng8"];
  play(game, ...cycle, ...cycle.slice(0, 3));
  assert.ok(game.claimDraw("Ng8"));
  assert.equal(game.status().reason, "threefold");
  game.undo(); play(game, "Ng8");
  assert.ok(game.claimDraw()); game.undo();
  play(game, ...cycle, ...cycle);
  assert.equal(game.status().reason, "fivefold");
  assert.equal(new StandardGame("7k/8/8/8/8/8/8/K7 w - - 0 1").status().reason, "material");
  const fifty = new StandardGame("7k/8/8/8/8/8/R7/K7 w - - 100 60");
  assert.ok(fifty.status().claimable); assert.ok(fifty.claimDraw());
  assert.equal(fifty.status().reason, "fifty");
  assert.equal(new StandardGame("7k/8/8/8/8/8/R7/K7 w - - 150 80").status().reason, "seventyfive");
});

test("FEN load is atomic, reset preserves start, PGN contains moves and result", () => {
  const fen = "7k/8/8/8/8/8/R7/K7 w - - 0 1";
  const game = new StandardGame(fen);
  assert.equal(game.fen(), fen);
  assert.throws(() => game.load("not a fen"));
  assert.equal(game.fen(), fen);
  play(game, "Ra3");
  assert.match(game.pgn(), /Ra3/);
  game.reset(); assert.equal(game.fen(), fen);
  game.newGame(); play(game, "f3", "e5", "g4", "Qh4+");
  assert.match(game.pgn(), /0-1/);
});
