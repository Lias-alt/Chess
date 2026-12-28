import { StandardGame } from "./chess-rules.mjs";
import { puzzles } from "./puzzle-content.mjs";

const key = "karo.puzzles.v1";
export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);
export function dailyPuzzle(day) {
  const index = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  if (!Number.isFinite(index)) throw new Error("Invalid day");
  return puzzles[((index % puzzles.length) + puzzles.length) % puzzles.length];
}
export function startPuzzle(puzzle) {
  return { id: puzzle.id, ply: 0, mistakes: 0, hints: 0, revealed: false, complete: false };
}
export function puzzleGame(puzzle, run) {
  const game = new StandardGame(puzzle.fen);
  for (const move of puzzle.line.slice(0, run.ply)) if (!game.move(move)) throw new Error("Invalid puzzle line");
  return game;
}
export function playPuzzle(puzzle, run, input) {
  if (run.complete || run.revealed) return { run, correct: false };
  const game = puzzleGame(puzzle, run);
  const move = game.move(input);
  if (!move || move.san !== puzzle.line[run.ply]) return { run: { ...run, mistakes: run.mistakes + 1 }, correct: false };
  let ply = run.ply + 1;
  if (ply < puzzle.line.length) {
    if (!game.move(puzzle.line[ply])) throw new Error("Invalid puzzle reply");
    ply++;
  }
  return { run: { ...run, ply, complete: ply === puzzle.line.length }, correct: true };
}
export function hintPuzzle(puzzle, run) { return { ...run, hints: Math.min(run.hints + 1, puzzle.hints.length) }; }
export function revealPuzzle(run) { return { ...run, revealed: true }; }
export function readPuzzleProgress(storage) {
  try {
    const data = JSON.parse(storage.getItem(key) ?? "{}");
    return { attempts: Array.isArray(data.attempts) ? data.attempts.filter((a) => puzzles.some((p) => p.id === a.id) && typeof a.solved === "boolean" && /^\d{4}-\d{2}-\d{2}$/.test(a.day)) : [] };
  } catch { return { attempts: [] }; }
}
export function savePuzzleProgress(storage, data) {
  try { storage.setItem(key, JSON.stringify(data)); return true; } catch { return false; }
}
export function recordAttempt(data, run, day, daily = false) {
  if (!run.complete && !run.revealed) return data;
  return { attempts: [...data.attempts, { id: run.id, day, solved: run.complete && !run.revealed,
    clean: run.complete && !run.revealed && !run.mistakes && !run.hints, daily: daily && run.complete && !run.revealed }] };
}
export function puzzleStats(data, today) {
  const attempts = data.attempts;
  const solved = new Set(attempts.filter((a) => a.solved).map((a) => a.id));
  const days = new Set(attempts.filter((a) => a.daily).map((a) => a.day));
  let date = new Date(`${today}T00:00:00Z`), streak = 0;
  if (!days.has(utcDay(date))) date = new Date(+date - 86400000);
  while (days.has(utcDay(date))) { streak++; date = new Date(+date - 86400000); }
  return { solved: solved.size, attempts: attempts.length, success: attempts.length ? Math.round(100 * attempts.filter((a) => a.solved).length / attempts.length) : null, streak,
    themes: Object.fromEntries([...new Set(puzzles.map((p) => p.theme))].map((theme) => [theme, puzzles.filter((p) => p.theme === theme && solved.has(p.id)).length])) };
}
