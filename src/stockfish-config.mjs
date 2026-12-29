/**
 * Pure configuration and UCI protocol helpers for Karo's Stockfish 19 WASM bots.
 * Supports fine Elo tiers from beginner (400) through master (2400):
 * - Below 1320 (Stockfish's native UCI_Elo minimum): calibrated Skill Level + shallow depth/movetime
 * - 1320 and above: genuine Stockfish UCI_LimitStrength + UCI_Elo
 */

export const STOCKFISH_ELO_TIERS = Object.freeze([
  { id: "400", elo: 400, label: "Einstieg · 400", group: "Neu im Schach", name: "Lina", emoji: "♟", color: "#58a67d", greeting: "Schön, dass du spielst! Ich lasse dir viel Raum zum Ausprobieren." },
  { id: "600", elo: 600, label: "Ruhig · 600", group: "Neu im Schach", name: "Mila", rating: 600, emoji: "♟", color: "#4e9d82", greeting: "Entspannte Partie – perfekt für erste Taktiken." },
  { id: "800", elo: 800, label: "Sicher · 800", group: "Neu im Schach", name: "Finn", emoji: "♞", color: "#4e8bc9", greeting: "Achte auf deine ungedeckten Figuren!" },
  { id: "1000", elo: 1000, label: "Lernend · 1000", group: "Verein & Taktik", name: "Ben", emoji: "♞", color: "#5b7fd6", greeting: "Saubere Entwicklung und frühe Rochade bringen dich weit." },
  { id: "1200", elo: 1200, label: "Aktiv · 1200", group: "Verein & Taktik", name: "Klara", emoji: "♝", color: "#d68c45", greeting: "Ich spiele klassisch und solide – zeig mir deinen Plan!" },
  { id: "1400", elo: 1400, label: "Solide · 1400", group: "Verein & Taktik", name: "Jonas", emoji: "♝", color: "#c97449", greeting: "Ab hier rechnet Stockfish direkt auf echtem Elo-Niveau." },
  { id: "1600", elo: 1600, label: "Stark · 1600", group: "Verein & Taktik", name: "Timo", emoji: "♜", color: "#a464d6", greeting: "Offene Linien und kleine Taktiken – bleib wachsam!" },
  { id: "1800", elo: 1800, label: "Taktik · 1800", group: "Fortgeschritten", name: "Nora", emoji: "♛", color: "#ca4f4c", greeting: "Bereit für eine echte taktische Prüfung? Los geht’s!" },
  { id: "2000", elo: 2000, label: "Verein · 2000", group: "Fortgeschritten", name: "Lukas", emoji: "♛", color: "#c25f30", greeting: "Ich suche aktiv nach Gegenspiel und sauberen Endspielen." },
  { id: "2200", elo: 2200, label: "Meister · 2200", group: "Fortgeschritten", name: "Viktor", emoji: "♚", color: "#b58d26", greeting: "Präzision ist gefragt – ungenaue Züge werden bestraft." },
  { id: "2400", elo: 2400, label: "Großmeister · 2400", group: "Fortgeschritten", name: "Elena", emoji: "♚", color: "#8f6d24", greeting: "Maximale Stockfish-Herausforderung. Viel Erfolg!" },
]);

export function resolveEloNumber(level) {
  const numeric = Number(level);
  if (Number.isFinite(numeric) && numeric >= 400 && numeric <= 2800) {
    return Math.round(numeric);
  }
  const map = { easy: 600, medium: 1200, hard: 1800 };
  return map[String(level)] ?? 1200;
}

/**
 * Returns UCI options and search limits for the given Elo target.
 * Below 1320, Stockfish's UCI_Elo cannot be set directly, so we pair
 * Skill Level + depth + movetime + MultiPV candidate sampling for natural play.
 */
export function buildStockfishStrengthConfig(level) {
  const elo = resolveEloNumber(level);
  if (elo < 1320) {
    const t = Math.max(0, Math.min(1, (elo - 400) / (1320 - 400)));
    const skillLevel = Math.round(t * 6); // 0..6
    const depth = elo <= 600 ? 1 : elo <= 850 ? 2 : elo <= 1050 ? 3 : 4;
    const movetimeMs = Math.round(140 + t * 260);
    const multiPv = elo <= 600 ? 5 : elo <= 850 ? 4 : elo <= 1050 ? 3 : 2;
    const maxDropCp = elo <= 600 ? 340 : elo <= 850 ? 210 : elo <= 1050 ? 120 : 65;
    return {
      elo,
      mode: "skill",
      options: [
        "setoption name UCI_LimitStrength value false",
        `setoption name Skill Level value ${skillLevel}`,
        `setoption name MultiPV value ${multiPv}`,
      ],
      go: `go depth ${depth} movetime ${movetimeMs}`,
      multiPv,
      maxDropCp,
      timeoutMs: Math.max(3500, movetimeMs + 3000),
      fallbackDepth: Math.min(3, depth),
    };
  }

  const clampedElo = Math.max(1320, Math.min(2850, elo));
  const movetimeMs = clampedElo >= 2200 ? 1100 : clampedElo >= 1800 ? 850 : 600;
  return {
    elo: clampedElo,
    mode: "elo",
    options: [
      "setoption name MultiPV value 1",
      "setoption name Skill Level value 20",
      "setoption name UCI_LimitStrength value true",
      `setoption name UCI_Elo value ${clampedElo}`,
    ],
    go: `go movetime ${movetimeMs}`,
    multiPv: 1,
    maxDropCp: 0,
    timeoutMs: Math.max(4500, movetimeMs + 3500),
    fallbackDepth: clampedElo >= 1800 ? 4 : 3,
  };
}

/** Parse a UCI move string like "e2e4" or "e7e8q" into a chess.js move object. */
export function parseUciMove(uci) {
  if (typeof uci !== "string") return null;
  const trimmed = uci.trim().toLowerCase();
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(trimmed);
  if (!match) return null;
  return {
    from: match[1],
    to: match[2],
    ...(match[3] ? { promotion: match[3] } : {}),
  };
}

/** Parse a Stockfish `bestmove <uci> [ponder ...]` line. */
export function parseBestMoveLine(line) {
  if (typeof line !== "string") return null;
  const match = /^bestmove\s+(\S+)/.exec(line.trim());
  if (!match || match[1] === "(none)") return null;
  return parseUciMove(match[1]);
}

/** Parse a Stockfish `info ... multipv N ... score (cp|mate) X ... pv <move>` line. */
export function parseMultiPvInfoLine(line) {
  if (typeof line !== "string" || !line.startsWith("info ")) return null;
  const pvMatch = /\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
  if (!pvMatch) return null;
  const move = parseUciMove(pvMatch[1]);
  if (!move) return null;
  const mpvMatch = /\bmultipv\s+(\d+)/.exec(line);
  const cpMatch = /\bscore\s+cp\s+(-?\d+)/.exec(line);
  const mateMatch = /\bscore\s+mate\s+(-?\d+)/.exec(line);
  return {
    multipv: mpvMatch ? Number(mpvMatch[1]) : 1,
    scoreCp: cpMatch ? Number(cpMatch[1]) : mateMatch ? (Number(mateMatch[1]) > 0 ? 10000 : -10000) : 0,
    mate: mateMatch ? Number(mateMatch[1]) : null,
    move,
    uci: pvMatch[1],
  };
}

/**
 * Select a calibrated candidate move from Stockfish MultiPV results.
 * For UCI_Elo mode (1320+), strictly returns the engine's best move.
 */
export function pickStockfishCandidate(bestMove, multiPvMap, cfg, random = Math.random) {
  if (!cfg || cfg.maxDropCp <= 0 || !multiPvMap || multiPvMap.size <= 1) {
    return bestMove;
  }
  const ranked = [...multiPvMap.values()].sort((a, b) => a.multipv - b.multipv);
  if (!ranked.length) return bestMove;
  const top = ranked[0];
  if (top.mate !== null && top.mate > 0) return top.move; // Always take forced mate
  const allowed = ranked.filter((c, i) => {
    if (i === 0) return true;
    if (c.mate !== null && c.mate < 0) return false; // Never blunder into mate intentionally
    return top.scoreCp - c.scoreCp <= cfg.maxDropCp;
  });
  // Weight slightly toward stronger lines while keeping play varied and approachable
  const idx = Math.floor((random() ** 1.35) * allowed.length);
  return allowed[Math.min(idx, allowed.length - 1)]?.move ?? bestMove;
}
