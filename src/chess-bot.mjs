import { Chess } from "chess.js";

const values = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const scoreMove = (move, level, random) => {
  const capture = move.captured ? values[move.captured] - values[move.piece] * .06 : 0;
  const promotion = move.promotion ? values[move.promotion] : 0;
  const center = 3.5 - Math.abs(3.5 - "abcdefgh".indexOf(move.to[0])) - Math.abs(3.5 - (Number(move.to[1]) - 1));
  const noise = level === "easy" ? random() * 180 : level === "medium" ? random() * 35 : random() * 3;
  return capture + promotion + center * (level === "easy" ? 0 : 5) + noise;
};

export class LocalBotEngine {
  constructor({ random = Math.random, engine = null } = {}) { this.random = random; this.engine = engine; }
  async chooseMove({ fen, level = "easy" }) {
    if (!["easy", "medium", "hard"].includes(level)) throw new RangeError("Unbekannte Bot-Stufe.");
    if (this.engine) {
      try {
        const result = await this.engine.analyze(fen, { depth: { easy: 1, medium: 2, hard: 3 }[level], timeMs: { easy: 180, medium: 500, hard: 1000 }[level] });
        if (result.bestMove) return { from: result.bestMove.from, to: result.bestMove.to, ...(result.bestMove.promotion ? { promotion: result.bestMove.promotion } : {}) };
      } catch { /* The local P9 heuristic remains the offline/worker-failure fallback. */ }
    }
    const game = new Chess(fen);
    const legal = game.moves({ verbose: true });
    if (!legal.length) return null;
    // All candidates come from chess.js; the final move is revalidated by the caller's rules adapter.
    legal.sort((a, b) => scoreMove(b, level, this.random) - scoreMove(a, level, this.random));
    return { from: legal[0].from, to: legal[0].to, ...(legal[0].promotion ? { promotion: legal[0].promotion } : {}) };
  }
}
