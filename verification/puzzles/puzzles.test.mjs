import test from "node:test";
import assert from "node:assert/strict";
import { puzzles, themes } from "../../src/puzzle-content.mjs";
import { dailyPuzzle, startPuzzle, puzzleGame, playPuzzle, hintPuzzle, revealPuzzle, recordAttempt,
  readPuzzleProgress, savePuzzleProgress, puzzleStats } from "../../src/puzzle-progress.mjs";

test("each theme has a legal original line and each player step completes", () => {
  assert.deepEqual(new Set(puzzles.map((p) => p.theme)), new Set(themes));
  for (const puzzle of puzzles) {
    let run = startPuzzle(puzzle);
    assert.equal(playPuzzle(puzzle, run, "invalid").correct, false);
    while (!run.complete) {
      const result = playPuzzle(puzzle, run, puzzle.line[run.ply]);
      assert.equal(result.correct, true, puzzle.id); run = result.run;
    }
    const game = puzzleGame(puzzle, run);
    if (puzzle.id.startsWith("mate")) assert.equal(game.status().reason, "checkmate");
    assert.equal(playPuzzle(puzzle, run, "e4").correct, false);
  }
});

test("daily selection skips solved positions and stops when the catalogue is exhausted", () => {
  const date = "2026-01-02";
  const first = dailyPuzzle(date);
  const previous = { id: first.id, day: "2026-01-01", daily: true, solved: true };
  assert.notEqual(dailyPuzzle(date, [previous]).id, first.id);
  assert.equal(dailyPuzzle(date, [{ ...previous, day: date }]).id, first.id);
  assert.equal(dailyPuzzle(date, puzzles.map(p => ({ id: p.id, solved: true }))), null);
});

test("multi-move line advances through the scripted reply", () => {
  const puzzle = puzzles.find((p) => p.id === "mate3");
  let run = startPuzzle(puzzle);
  run = playPuzzle(puzzle, run, "Kf6").run;
  assert.equal(run.ply, 2);
  run = playPuzzle(puzzle, run, "Kg6").run;
  assert.equal(run.ply, 4);
  assert.equal(playPuzzle(puzzle, run, "Qa8#").run.complete, true);
});

test("hints are bounded and revealed solutions do not count as solved", () => {
  const puzzle = puzzles[0];
  let run = startPuzzle(puzzle);
  for (let i = 0; i < 5; i++) run = hintPuzzle(puzzle, run);
  assert.equal(run.hints, puzzle.hints.length);
  run = revealPuzzle(run);
  const data = recordAttempt({ attempts: [] }, run, "2026-01-01", true);
  assert.equal(data.attempts[0].solved, false);
  assert.equal(puzzleStats(data, "2026-01-01").streak, 0);
});

test("daily rotation, streak, statistics and storage round trip", () => {
  assert.notEqual(dailyPuzzle("2026-01-01").id, dailyPuzzle("2026-01-02").id);
  let data = { attempts: [] };
  for (const day of ["2026-01-01", "2026-01-02", "2026-01-02"]) {
    const p = dailyPuzzle(day);
    let run = startPuzzle(p);
    while (!run.complete) run = playPuzzle(p, run, p.line[run.ply]).run;
    data = recordAttempt(data, run, day, true);
  }
  const map = new Map(), storage = { getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v) };
  assert.equal(savePuzzleProgress(storage, data), true);
  const stats = puzzleStats(readPuzzleProgress(storage), "2026-01-03");
  assert.equal(stats.streak, 2); assert.equal(stats.solved, 2); assert.equal(stats.success, 100);
  assert.equal(puzzleStats(data, "2026-01-04").streak, 0);
  assert.deepEqual(readPuzzleProgress(null), { attempts: [] });
  assert.equal(puzzleStats({ attempts: [] }, "2026-01-01").success, null);
});
