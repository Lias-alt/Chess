import { puzzles } from "../src/puzzle-content.mjs";
import { Chess } from "chess.js";

// Enumerate every winning attack, retaining a branch only if every defence loses.
// These small, pawnless K+Q vs K positions have no draw claims within five plies.
export function forcedMates(fen, turns) {
  const chess = new Chess(fen);
  const cache = new Map();
  function solve(left) {
    const key = chess.fen() + "/" + left;
    if (cache.has(key)) return cache.get(key);
    const moves = chess.moves();
    const lines = [];
    for (const move of moves) {
      if (move.endsWith("#")) { lines.push([move]); continue; }
      if (left === 1) continue;
      chess.move(move);
      const replies = chess.moves();
      const branch = [];
      for (const reply of replies) {
        chess.move(reply);
        const wins = chess.isInsufficientMaterial() ? [] : solve(left - 1);
        chess.undo();
        if (!wins.length) { branch.length = 0; break; }
        for (const win of wins) branch.push([move, reply, ...win]);
      }
      chess.undo();
      lines.push(...branch);
    }
    cache.set(key, lines);
    return lines;
  }
  return solve(turns);
}

export function mateCatalogue() {
  const catalogue = {};
  for (const { fen, mateIn } of puzzles) {
    if (mateIn) catalogue[fen] ??= forcedMates(fen, mateIn);
  }
  return catalogue;
}
