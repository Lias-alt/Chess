import { Chess } from "chess.js";
import { STOCKFISH_ELO_TIERS, buildStockfishStrengthConfig } from "./stockfish-config.mjs";

const values = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20000 };

// Compact opening book for crisp, varied openings in stronger bot tiers
const OPENING_BOOK = {
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -": ["e2e4", "d2d4", "c2c4", "g1f3"],
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": ["c7c5", "e7e5", "e7e6", "c7c6"],
  "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -": ["d7d5", "g8f6", "e7e6"],
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": ["g1f3", "b1c3", "f1c4"],
  "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": ["g1f3", "b1c3"],
  "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -": ["b8c6", "g8f6"],
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq -": ["f1b5", "f1c4", "d2d4"],
  "rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq -": ["c2c4", "g1f3"],
  "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3": ["d7d5", "g8f6"],
  "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3": ["c7c5", "e7e5", "c7c6", "e7e6"],
  "rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": ["d2d4"],
  "rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": ["d2d4"],
};

function bookMoveFor(fen, levelId, random = Math.random) {
  if (Number(levelId) < 1200) return null;
  const key = fen.split(" ").slice(0, 4).join(" ");
  const keyShort = fen.split(" ").slice(0, 3).join(" ") + " -";
  const choices = OPENING_BOOK[key] || OPENING_BOOK[keyShort];
  if (!choices?.length) return null;
  const game = new Chess(fen);
  const uci = choices[Math.floor(random() * choices.length)];
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const mv = game.moves({ verbose: true }).find((m) => m.from === from && m.to === to);
  return mv ? { from: mv.from, to: mv.to, san: mv.san } : null;
}

const scoreMove = (move, level, random) => {
  const capture = move.captured ? values[move.captured] * 1.15 - values[move.piece] * 0.12 : 0;
  const promotion = move.promotion ? values[move.promotion] : 0;
  const check = move.san && move.san.includes("#") ? 25000 : (move.san && move.san.includes("+") ? 45 : 0);
  const castle = move.san === "O-O" || move.san === "O-O-O" ? 55 : 0;
  const center = 3.5 - Math.abs(3.5 - "abcdefgh".indexOf(move.to[0])) - Math.abs(3.5 - (Number(move.to[1]) - 1));
  const noise = level === "easy" ? random() * 140 : level === "medium" ? random() * 18 : random() * 2;
  return capture + promotion + check + castle + center * (level === "easy" ? 2 : 12) + noise;
};

export const AI_BOT_LEVELS = Object.freeze(
  STOCKFISH_ELO_TIERS.map(({ id, elo, label }) => ({ id, elo, label })),
);

function beginnerMove(fen, chance, random) {
  if (random() >= chance) return null;
  const legal = new Chess(fen).moves({ verbose: true });
  const move = legal[Math.floor(random() * legal.length)];
  if (!move) return null;
  return { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) };
}

const aiLevelToSearch = (id) => {
  const cfg = buildStockfishStrengthConfig(id);
  if (cfg.elo <= 600) return { depth: 1, timeMs: 280, fallback: "easy", pool: 4, softenCp: 240 };
  if (cfg.elo <= 900) return { depth: 2, timeMs: 480, fallback: "easy", pool: 3, softenCp: 110 };
  if (cfg.elo <= 1200) return { depth: 3, timeMs: 800, fallback: "medium", pool: 1, softenCp: 0 };
  if (cfg.elo <= 1600) return { depth: 4, timeMs: 1200, fallback: "medium", pool: 1, softenCp: 0 };
  if (cfg.elo <= 2000) return { depth: 4, timeMs: 2200, fallback: "hard", pool: 1, softenCp: 0 };
  return { depth: 5, timeMs: 3600, fallback: "hard", pool: 1, softenCp: 0 };
};

function pickCandidateByStrength(candidates, cfg, random = Math.random) {
  if (!candidates.length) return null;
  if (cfg.pool <= 1 || candidates.length === 1) return candidates[0];
  const topScore = candidates[0].scoreCp ?? 0;
  const allowed = candidates.slice(0, cfg.pool).filter((c, i) => {
    if (i === 0) return true;
    const diff = Math.abs((c.scoreCp ?? topScore) - topScore);
    return diff <= cfg.softenCp && c.mate === null;
  });
  return allowed[Math.floor(random() * allowed.length)] ?? candidates[0];
}

export async function chooseAiBotMove({
  fen,
  level = "1200",
  lastPlayerMove = "",
  lastPlayerClass = "",
  stockfishClient = null,
  engine = null,
  fetcher = fetch,
  random = Math.random,
  includeCoachComment = false,
}) {
  const levelStr = String(level);
  const cfg = aiLevelToSearch(levelStr);
  const book = bookMoveFor(fen, levelStr, random);
  let strongMove = null;
  let candidates = [];
  let source = "local";
  const beginnerChance = ({ 400: 0.92, 600: 0.70, 800: 0.42, 1000: 0.18 })[levelStr];
  if (beginnerChance) strongMove = beginnerMove(fen, beginnerChance, random);

  if (!strongMove && book) {
    strongMove = { from: book.from, to: book.to };
    candidates = [{ ...book, scoreCp: 20, mate: null }];
    source = "book";
  } else if (!strongMove && stockfishClient) {
    try {
      const sfMove = await stockfishClient.chooseMove(fen, levelStr, random);
      if (sfMove) {
        // Double-check legality defensively with chess.js
        const check = new Chess(fen);
        const legal = check.moves({ verbose: true }).find((m) => m.from === sfMove.from && m.to === sfMove.to);
        if (legal) {
          strongMove = {
            from: legal.from,
            to: legal.to,
            ...(legal.promotion ? { promotion: sfMove.promotion || "q" } : {}),
          };
          candidates = [{ ...strongMove, san: legal.san, scoreCp: 0, mate: null }];
          source = "stockfish";
        }
      }
    } catch {
      /* Fallback to local PeSTO engine below */
    }
  }

  if (!strongMove && engine) {
    try {
      const result = await engine.analyze(fen, { depth: cfg.depth, timeMs: cfg.timeMs });
      candidates = Array.isArray(result.candidates) ? result.candidates : [];
    } catch {
      candidates = [];
    }
  }

  if (!strongMove) {
    if (!candidates.length) {
      const game = new Chess(fen);
      const legal = game.moves({ verbose: true });
      if (!legal.length) return { move: null, comment: "", source: "local" };
      legal.sort((a, b) => scoreMove(b, cfg.fallback, random) - scoreMove(a, cfg.fallback, random));
      candidates = legal.slice(0, 6).map((m) => ({
        san: m.san, from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}), scoreCp: 0, mate: null,
      }));
    }
    const engineChoice = pickCandidateByStrength(candidates, cfg, random);
    strongMove = {
      from: engineChoice.from,
      to: engineChoice.to,
      ...(engineChoice.promotion ? { promotion: engineChoice.promotion } : {}),
    };
  }

  if (!includeCoachComment) {
    return { move: strongMove, comment: "", source, aiNotice: "" };
  }

  try {
    const response = await fetcher("/api/ai/bot-move", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fen,
        level: levelStr,
        lastPlayerMove,
        lastPlayerClass,
        candidates: Number(levelStr) >= 1200 ? candidates.slice(0, 1) : candidates,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (response.ok) {
      return {
        move: Number(levelStr) >= 1200 ? strongMove : (payload?.move || strongMove),
        comment: payload?.comment || "",
        source: payload?.comment ? "ai" : source,
      };
    }
    return { move: strongMove, comment: "", source, aiNotice: payload?.message || "" };
  } catch {
    return { move: strongMove, comment: "", source, aiNotice: "" };
  }
}

export class LocalBotEngine {
  constructor({ random = Math.random, engine = null, stockfishClient = null } = {}) {
    this.random = random;
    this.engine = engine;
    this.stockfishClient = stockfishClient;
  }
  async chooseMove({ fen, level = "easy" }) {
    if (!["easy", "medium", "hard"].includes(level)) throw new RangeError("Unbekannte Bot-Stufe.");
    if (level === "easy") {
      const move = beginnerMove(fen, 0.85, this.random);
      if (move) return move;
    }
    if (this.stockfishClient) {
      try {
        const elo = { easy: "600", medium: "1200", hard: "1950" }[level];
        const sfMove = await this.stockfishClient.chooseMove(fen, elo, this.random);
        if (sfMove) return sfMove;
      } catch { /* fallback below */ }
    }
    if (this.engine) {
      try {
        const result = await this.engine.analyze(fen, {
          depth: { easy: 1, medium: 3, hard: 4 }[level],
          timeMs: { easy: 300, medium: 1000, hard: 2400 }[level],
        });
        if (result.bestMove) return { from: result.bestMove.from, to: result.bestMove.to, ...(result.bestMove.promotion ? { promotion: result.bestMove.promotion } : {}) };
      } catch { /* Offline fallback below */ }
    }
    const game = new Chess(fen);
    const legal = game.moves({ verbose: true });
    if (!legal.length) return null;
    legal.sort((a, b) => scoreMove(b, level, this.random) - scoreMove(a, level, this.random));
    return { from: legal[0].from, to: legal[0].to, ...(legal[0].promotion ? { promotion: legal[0].promotion } : {}) };
  }
}
