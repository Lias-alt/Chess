import { StandardGame } from "./chess-rules.mjs";
import { mateLines } from "./puzzle-lines.mjs";
import { puzzles } from "./puzzle-content.mjs";

const key = "karo.puzzles.v1";
export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10);
export function dailyPuzzle(day, attempts = []) {
  const index = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  if (!Number.isFinite(index)) throw new Error("Invalid day");
  const completed = attempts.find(attempt => attempt.day === day && attempt.daily && attempt.solved);
  if (completed) return puzzles.find(p => p.id === completed.id) ?? null;
  const solved = new Set(attempts.filter(attempt => attempt.solved).map(attempt => attempt.id));
  const start = ((index % puzzles.length) + puzzles.length) % puzzles.length;
  return [...puzzles.slice(start), ...puzzles.slice(0, start)].find(p => !solved.has(p.id)) ?? null;
}
export function startPuzzle(puzzle) {
  return { id: puzzle.id, ply: 0, path: [], mistakes: 0, hints: 0, revealed: false, complete: false };
}

function continuations(puzzle, path) {
  const lines = puzzle.mateIn ? mateLines[puzzle.fen] ?? []
    : puzzle.solutions ?? [puzzle.line, ...(puzzle.alternatives ?? []).map(move => [move])];
  return lines.filter(line => path.every((move, i) => line[i] === move));
}

export function solutionLine(puzzle, run) {
  const lines = continuations(puzzle, run.path);
  return lines.find(line => line.join(" ") === puzzle.line.join(" ")) ?? lines[0];
}

export function puzzleGame(puzzle, run) {
  const game = new StandardGame(puzzle.fen);
  for (const move of run.path) if (!game.move(move)) throw new Error("Invalid puzzle line");
  return game;
}

// Only choose from replies for the actual played prefix. Tests can select a specific defence.
export function playPuzzle(puzzle, run, input, chooseReply = replies => replies[0]) {
  if (run.complete || run.revealed) return { run, correct: false };
  const game = puzzleGame(puzzle, run);
  const move = game.move(input);
  const path = [...run.path, move?.san];
  const lines = move ? continuations(puzzle, path) : [];
  if (!lines.length) {
    const feedback = !move ? "Dieser Zug ist nicht legal."
      : puzzle.mateIn ? game.status().reason === "stalemate" ? "Patt! Schwarz hat keinen Zug, steht aber nicht im Schach."
        : "Dieser Zug erzwingt kein Matt in der verbleibenden Zugzahl."
      : "Das Ziel fehlt noch. " + puzzle.goal;
    return { run: { ...run, mistakes: run.mistakes + 1 }, correct: false, feedback };
  }
  const complete = lines.some(line => line.length === path.length);
  if (complete && puzzle.mateIn && game.status().reason !== "checkmate") throw new Error("Invalid mate line");
  if (!complete) {
    const replies = [...new Set(lines.map(line => line[path.length]))];
    const preferred = solutionLine(puzzle, { path })[path.length];
    const reply = chooseReply([preferred, ...replies.filter(m => m !== preferred)]);
    if (!replies.includes(reply) || !game.move(reply)) throw new Error("Invalid puzzle reply");
    path.push(reply);
  }
  return { run: { ...run, path, ply: path.length, complete }, correct: true };
}

export function puzzleExplanation(puzzle, run) {
  if (run.path.every((move, i) => puzzle.line[i] === move)) return puzzle.explanation;
  if (puzzle.mateIn === 1) return "Der letzte Zug gibt Schach und dem König bleibt keine legale Verteidigung.";
  if (puzzle.mateIn) return "Mit dieser Zugfolge erzwingst du Matt. Auch gegen jede andere Verteidigung ist Matt innerhalb der Zuggrenze möglich.";
  if (puzzle.id !== "discovered") return puzzle.explanation;
  return "Der Läufer räumt die e-Linie. Der Turm auf e1 gibt dem König auf e8 Schach." +
    (run.path[0] === "Bh5+" ? " Der Läufer gibt ebenfalls Schach." : "");
}
export function hintPuzzle(puzzle, run) { return { ...run, hints: Math.min(run.hints + 1, puzzle.hints.length) }; }
export function revealPuzzle(run) { return { ...run, revealed: true }; }
export function readPuzzleProgress(storage) {
  try {
    const data = JSON.parse(storage.getItem(key) ?? "{}");
    const ids = new Set(puzzles.map(p => p.id));
    const attempts = Array.isArray(data.attempts) ? data.attempts.filter(a => a && typeof a.solved === "boolean" && /^\d{4}-\d{2}-\d{2}$/.test(a.day)) : [];
    return { attempts: attempts.map(a => a.id === "combo" ? { ...a, id: "mate2" } : a).filter(a => ids.has(a.id)) };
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
