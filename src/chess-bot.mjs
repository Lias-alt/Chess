import { Chess } from "chess.js";

const values = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const scoreMove = (move, level, random) => {
  const capture = move.captured ? values[move.captured] - values[move.piece] * .06 : 0;
  const promotion = move.promotion ? values[move.promotion] : 0;
  const center = 3.5 - Math.abs(3.5 - "abcdefgh".indexOf(move.to[0])) - Math.abs(3.5 - (Number(move.to[1]) - 1));
  const noise = level === "easy" ? random() * 180 : level === "medium" ? random() * 35 : random() * 3;
  return capture + promotion + center * (level === "easy" ? 0 : 5) + noise;
};

export const AI_BOT_LEVELS = Object.freeze([
  { id: "600", elo: 600, label: "Ruhig · 600" },
  { id: "900", elo: 900, label: "Lernend · 900" },
  { id: "1200", elo: 1200, label: "Sicher · 1200" },
  { id: "1500", elo: 1500, label: "Stark · 1500" },
  { id: "1800", elo: 1800, label: "Taktik · 1800" },
]);

const aiLevelToSearch = (id) => {
  const map = {
    "600": { depth: 1, timeMs: 220, fallback: "easy" },
    "900": { depth: 1, timeMs: 320, fallback: "easy" },
    "1200": { depth: 2, timeMs: 500, fallback: "medium" },
    "1500": { depth: 2, timeMs: 750, fallback: "medium" },
    "1800": { depth: 3, timeMs: 1100, fallback: "hard" },
  };
  return map[String(id)] ?? map["1200"];
};

export async function chooseAiBotMove({ fen, level = "1200", lastPlayerMove = "", lastPlayerClass = "", engine = null, fetcher = fetch }) {
  const cfg = aiLevelToSearch(level);
  let candidates = [];
  if (engine) {
    try {
      const result = await engine.analyze(fen, { depth: cfg.depth, timeMs: cfg.timeMs });
      candidates = Array.isArray(result.candidates) ? result.candidates : [];
    } catch {
      candidates = [];
    }
  }
  if (!candidates.length) {
    const game = new Chess(fen);
    const legal = game.moves({ verbose: true });
    if (!legal.length) return { move: null, comment: "", source: "local" };
    legal.sort((a, b) => scoreMove(b, cfg.fallback, Math.random) - scoreMove(a, cfg.fallback, Math.random));
    candidates = legal.slice(0, 6).map((m) => ({
      san: m.san, from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}), scoreCp: 0, mate: null,
    }));
  }

  try {
    const response = await fetcher("/api/ai/bot-move", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fen, level: String(level), lastPlayerMove, lastPlayerClass, candidates }),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.ok && payload?.move) {
      return { move: payload.move, comment: payload.comment || "", source: "ai" };
    }
    // Honest fallback to engine-selected legal move when GEMINI_API_KEY is missing or upstream fails
    const idx = cfg.fallback === "easy" ? Math.min(candidates.length - 1, Math.floor(Math.random() * 2)) : 0;
    const chosen = candidates[idx];
    return {
      move: { from: chosen.from, to: chosen.to, ...(chosen.promotion ? { promotion: chosen.promotion } : {}) },
      comment: "",
      source: "local",
      aiNotice: payload?.message || "KI-Kommentar derzeit nicht verfügbar – Zug kommt von der lokalen Engine.",
    };
  } catch {
    const chosen = candidates[0];
    return {
      move: { from: chosen.from, to: chosen.to, ...(chosen.promotion ? { promotion: chosen.promotion } : {}) },
      comment: "",
      source: "local",
      aiNotice: "KI-Dienst nicht erreichbar – Zug kommt von der lokalen Engine.",
    };
  }
}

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
