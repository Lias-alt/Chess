import test from "node:test";
import assert from "node:assert/strict";
import { AnalysisTree, fenEditor, editorFen } from "../../src/analysis-tree.mjs";
import { importPgn, exportPgn, MAX_PGN_BYTES } from "../../src/analysis-pgn.mjs";

test("position editor round trips and validates a position", () => {
  const tree = new AnalysisTree(), fen = tree.current.fen;
  const edit = fenEditor(fen);
  assert.equal(editorFen(edit), fen);
  delete edit.squares.e2; edit.squares.e4 = "P";
  assert.equal(new AnalysisTree(editorFen(edit)).current.fen.split(" ")[0], editorFen(edit).split(" ")[0]);
  assert.throws(() => new AnalysisTree("8/8/8/8/8/8/8/8 w - - 0 1"));
});

test("branches, navigation, promotion, deletion and illegal moves", () => {
  const tree = new AnalysisTree();
  assert.equal(tree.move("e4"), true); const e4 = tree.cursor;
  assert.equal(tree.move("e5"), true); tree.go(0);
  assert.equal(tree.move("d4"), true); const d4 = tree.cursor;
  assert.equal(tree.promote(d4), true); assert.equal(tree.nodes.get(0).children[0], d4);
  tree.go(e4); assert.equal(tree.move("e4"), false);
  assert.equal(tree.remove(e4), true); assert.equal(tree.cursor, 0);
});

test("PGN variations, comments, marks and names round trip", () => {
  const tree = importPgn('[Event "Beispiel"]\n\n1. e4 {Zentrum [%csl Ge4] [%name Hauptweg]} (1. d4 d5) e5 2. Nf3 *')[0];
  assert.equal(tree.nodes.get(0).children.length, 2);
  const restored = importPgn(exportPgn(tree))[0];
  const main = restored.nodes.get(restored.nodes.get(0).children[0]);
  assert.equal(main.comment, "Zentrum"); assert.equal(main.marks, "Ge4"); assert.equal(main.name, "Hauptweg");
  assert.equal(restored.headers.Event, "Beispiel");
});

test("multiple games and invalid or oversized PGN", () => {
  assert.equal(importPgn('[Event "A"]\n1. e4 e5 1-0\n[Event "B"]\n1. d4 d5 *').length, 2);
  assert.throws(() => importPgn("1. e4 badmove *"));
  assert.throws(() => importPgn("1. e4 (1. d4 *"));
  assert.throws(() => importPgn("x".repeat(MAX_PGN_BYTES + 1)));
});
