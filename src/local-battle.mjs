import { puzzles } from "./puzzle-content.mjs";
import { startPuzzle, playPuzzle } from "./puzzle-progress.mjs";
import { battleResult } from "./local-tournaments.mjs";

// Same-device, sequential practice. Settings are chosen for each local session.
export function createLocalBattle({ names, durationMs, mistakeLimit }) {
  if (!Array.isArray(names) || names.length !== 2 || names.some((n) => typeof n !== "string" || !n.trim()) ||
      !Number.isSafeInteger(durationMs) || durationMs < 1000 || durationMs > 3600000 ||
      !(mistakeLimit === null || (Number.isSafeInteger(mistakeLimit) && mistakeLimit > 0))) throw new Error("Namen, Dauer und Fehlerregel prüfen.");
  return { names: names.map((n) => n.trim()), durationMs, mistakeLimit, scores: [0, 0], errors: [0, 0],
    player: 0, phase: "ready", deadline: null, run: startPuzzle(puzzles[0]), result: null };
}
export function startBattleTurn(battle, now) {
  if (!["ready", "between"].includes(battle.phase) || !Number.isSafeInteger(now)) throw new Error("Durchgang kann nicht starten.");
  return { ...battle, phase: "running", deadline: now + battle.durationMs };
}
function finishTurn(battle) {
  if (battle.player === 0) return { ...battle, player: 1, phase: "between", deadline: null, run: startPuzzle(puzzles[0]) };
  return { ...battle, phase: "finished", deadline: null, result: battleResult(...battle.scores) };
}
export function tickBattle(battle, now) {
  return battle.phase === "running" && now >= battle.deadline ? finishTurn(battle) : battle;
}
export function playBattleMove(battle, move, now) {
  const current = tickBattle(battle, now);
  if (current !== battle || battle.phase !== "running") return { battle: current, correct: false };
  const puzzle = puzzles[battle.scores[battle.player]], result = playPuzzle(puzzle, battle.run, move);
  const next = { ...battle, run: result.run, scores: [...battle.scores], errors: [...battle.errors] };
  if (!result.correct) next.errors[next.player]++;
  if (result.run.complete) {
    next.scores[next.player]++;
    if (next.scores[next.player] === puzzles.length) return { battle: finishTurn(next), correct: true };
    next.run = startPuzzle(puzzles[next.scores[next.player]]);
  }
  if (next.mistakeLimit !== null && next.errors[next.player] >= next.mistakeLimit) return { battle: finishTurn(next), correct: result.correct };
  return { battle: next, correct: result.correct };
}
