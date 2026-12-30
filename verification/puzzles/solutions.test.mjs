import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { puzzles, trainingPuzzles } from "../../src/puzzle-content.mjs";
import { puzzlePositionKey, queenForks } from "../../src/puzzle-motifs.mjs";
import { startPuzzle, playPuzzle, puzzleGame, solutionLine } from "../../src/puzzle-progress.mjs";
import { mateLines } from "../../src/puzzle-lines.mjs";
import { forcedMates, mateCatalogue } from "../../scripts/puzzle-mates.mjs";

const find = id => puzzles.find(p => p.id === id);
test("published lines match exhaustive mate search, including early mates", () => {
  assert.deepEqual(mateLines, mateCatalogue());
  for (const [id, first, count] of [["mate1",4,4],["mate2",6,10],["mate3",5,77]]) {
    const puzzle = find(id);
    const lines = mateLines[puzzle.fen];
    assert.equal(lines.length, count);
    assert.equal(new Set(lines.map(line => line[0])).size, first);
    for (const line of lines) {
      let run = startPuzzle(puzzle);
      for (let i = 0; i < line.length; i += 2) {
        const { correct, run: next } = playPuzzle(puzzle, run, line[i], replies => {
          const game = puzzleGame(puzzle, run);
          game.move(line[i]);
          assert.deepEqual(new Set(replies), new Set(game.moves().map(m => m.san)));
          return line[i+1];
        });
        assert.ok(correct);
        assert.equal(next.complete, i === line.length - 1);
        assert.deepEqual(solutionLine(puzzle, next).slice(0, next.ply), next.path);
        run = next;
      }
      assert.deepEqual(run.path, line);
      assert.equal(puzzleGame(puzzle, run).status().reason, "checkmate");
      assert.ok(run.ply <= 2 * puzzle.mateIn - 1);
    }
  }
});

test("transpositions and distinct replies use the actual board, not the example line", () => {
  const p = find("mate3");
  const play = (run, move, reply) => playPuzzle(p, run, move, () => reply).run;
  const a = play(play(startPuzzle(p), "Qb7", "Kh8"), "Kf6", "Kg8");
  const b = play(play(startPuzzle(p), "Kf6", "Kh8"), "Qb7", "Kg8");
  assert.equal(puzzleGame(p, a).fen(), puzzleGame(p, b).fen());
  for (const run of [a,b]) assert.ok(play(run, "Qg7#").complete);
  const c = play(startPuzzle(p), "Kf6", "Kf8");
  assert.ok(play(c, "Qa8#").complete);
  const wrong = playPuzzle(p, c, "Qb1");
  assert.equal(wrong.correct, false);
  assert.deepEqual(wrong.run.path, c.path);
  assert.equal(wrong.run.mistakes, 1);
  assert.ok(play(wrong.run, "Qa8#").complete);
});

test("legal checks, stalemate and cooperative mates are not forced solutions", () => {
  for (const [id, move] of [["mate1","Qg8+"],["mate1","Qe6"],["mate2","Kf5+"],["mate3","Kd7"]]) {
    const p = find(id);
    assert.ok(new Chess(p.fen).moves().includes(move));
    assert.equal(playPuzzle(p,startPuzzle(p),move).correct,false);
  }
  assert.throws(() => playPuzzle(find("mate3"),startPuzzle(find("mate3")),"Kf6",()=>"Ke8"));
});

test("every legal tactical move matches the specified motif and target", () => {
  for (const p of puzzles.filter(p => !p.mateIn && !p.target)) {
    const board = new Chess(p.fen);
    let count = 0;
    for (const san of board.moves()) {
      const move = board.move(san);
      const attacks = square => board.attackers(square, "w").includes(move.to);
      const check = board.isCheck();
      const valid = {
        fork: move.piece === "n" && check && attacks("g7"),
        pin: move.captured === "n" && check,
        discovered: move.piece === "b" && board.attackers("e8","w").includes("e1"),
        skewer: check && move.piece === "b" && board.isAttacked(move.to,"w"),
        double: check && attacks("h8"),
        defense: move.piece === "b" && board.isAttacked(move.to,"w")
      }[p.id];
      const result = playPuzzle(p,startPuzzle(p),san);
      assert.equal(result.correct, valid, p.id + " " + san);
      if (valid) {
        count++;
        assert.ok(result.run.complete);
        if (["fork","skewer","double"].includes(p.id)) {
          const target = p.id === "fork" ? "g7" : p.id === "skewer" ? "g4" : "h8";
          for (const reply of board.moves()) {
            board.move(reply);
            assert.ok(board.moves({ square: move.to, verbose:true }).some(m => m.to === target && m.captured), reply);
            board.undo();
          }
        }
      }
      board.undo();
    }
    assert.equal(count, p.id === "discovered" ? 9 : 1);
  }
});

test("the expanded catalogue has unique positions and rises in difficulty", () => {
  assert.ok(puzzles.length >= 130);
  assert.equal(new Set(puzzles.map(p => p.id)).size, puzzles.length);
  assert.equal(new Set(puzzles.map(p => puzzlePositionKey(p.fen))).size, puzzles.length);
  const tiers = ["Einfach", "Mittel", "Schwer"];
  const order = trainingPuzzles.map(p => tiers.indexOf(p.level));
  assert.deepEqual(order, [...order].sort());
  for (const p of puzzles.filter(p => p.id.startsWith("training-mate") && p.mateIn > 1)) {
    assert.equal(forcedMates(p.fen, p.mateIn - 1).length, 0, p.id);
  }
  for (const p of puzzles.filter(p => p.target)) {
    const lines = queenForks(p.fen, p.target);
    assert.ok(lines.length, p.id);
    assert.deepEqual(p.solutions, lines);
    for (const san of new Chess(p.fen).moves()) {
      assert.equal(playPuzzle(p, startPuzzle(p), san).correct, lines.some(line => line[0] === san));
    }
    for (const [first, reply, capture] of lines) {
      const { run } = playPuzzle(p, startPuzzle(p), first, () => reply);
      assert.equal(run.complete, false);
      assert.equal(playPuzzle(p, run, capture).run.complete, true);
    }
  }
});
