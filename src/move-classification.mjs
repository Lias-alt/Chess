import { Chess } from "chess.js";
import { openings } from "./openings-content.mjs";

export const MOVE_CLASSES = Object.freeze({
  brilliant: {
    key: "brilliant",
    label: "Brillant",
    symbol: "!!",
    short: "Brillanter Zug",
    tone: "brilliant",
    group: "positive",
    description: "Starkes, korrektes Figurenopfer mit klar guter Stellung.",
  },
  great: {
    key: "great",
    label: "Großartig",
    symbol: "!",
    short: "Großartiger Zug",
    tone: "great",
    group: "positive",
    description: "Kritischer einziger Zug, der die Partie entscheidend wendet oder hält.",
  },
  best: {
    key: "best",
    label: "Bester",
    symbol: "★",
    short: "Bester Zug",
    tone: "best",
    group: "positive",
    description: "Top-Empfehlung der Schach-Engine.",
  },
  excellent: {
    key: "excellent",
    label: "Exzellent",
    symbol: "✓+",
    short: "Exzellenter Zug",
    tone: "excellent",
    group: "positive",
    description: "Praktisch gleichwertig zum besten Zug.",
  },
  good: {
    key: "good",
    label: "Gut",
    symbol: "✓",
    short: "Guter Zug",
    tone: "good",
    group: "positive",
    description: "Solider Zug mit minimalem Chancenverlust.",
  },
  book: {
    key: "book",
    label: "Buch",
    symbol: "B",
    short: "Buchzug",
    tone: "book",
    group: "neutral",
    description: "Bekannter Eröffnungszug aus der Theorie.",
  },
  inaccuracy: {
    key: "inaccuracy",
    label: "Ungenauigkeit",
    symbol: "?!",
    short: "Ungenauigkeit",
    tone: "inaccuracy",
    group: "error",
    description: "Kleiner Rückschritt mit spürbarem Chancenverlust.",
  },
  mistake: {
    key: "mistake",
    label: "Fehler",
    symbol: "?",
    short: "Fehler",
    tone: "mistake",
    group: "error",
    description: "Klarer Fehler, der die Stellung merklich verschlechtert.",
  },
  miss: {
    key: "miss",
    label: "Verpasst",
    symbol: "⊘",
    short: "Chance verpasst",
    tone: "miss",
    group: "error",
    description: "Eine große taktische Chance oder ein Schachmatt wurde übersehen.",
  },
  blunder: {
    key: "blunder",
    label: "Patzer",
    symbol: "??",
    short: "Patzer",
    tone: "blunder",
    group: "error",
    description: "Schwerer Fehler mit entscheidendem Material- oder Partieverlust.",
  },
});

export const MOVE_CLASS_ORDER = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const EXTRA_BOOK_LINES = [
  { name: "Offene Partie", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O"] },
  { name: "Italienische Partie", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6"] },
  { name: "Zweispringerspiel", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "Ng5", "d5"] },
  { name: "Schottische Partie", moves: ["e4", "e5", "Nf3", "Nc6", "d4", "exd4", "Nxd4"] },
  { name: "Russische Verteidigung", moves: ["e4", "e5", "Nf3", "Nf6", "Nxe5", "d6"] },
  { name: "Skandinavische Verteidigung", moves: ["e4", "d5", "exd5", "Qxd5", "Nc3"] },
  { name: "Sizilianisch, Alapin", moves: ["e4", "c5", "c3", "d5", "exd5", "Qxd5"] },
  { name: "Londoner System", moves: ["d4", "d5", "Bf4", "Nf6", "e3", "c5", "c3"] },
  { name: "Damengambit", moves: ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5"] },
  { name: "Slawische Verteidigung", moves: ["d4", "d5", "c4", "c6", "Nf3", "Nf6", "Nc3"] },
  { name: "Réti-Eröffnung", moves: ["Nf3", "d5", "c4", "d4", "e3"] },
  { name: "Königsgambit", moves: ["e4", "e5", "f4", "exf4", "Nf3"] },
  { name: "Nimzo-Indische Verteidigung", moves: ["d4", "Nf6", "c4", "e6", "Nc3", "Bb4"] },
  { name: "Grünfeld-Indische Verteidigung", moves: ["d4", "Nf6", "c4", "g6", "Nc3", "d5"] },
];

const BOOK_LINES = [
  ...openings.flatMap((o) => o.lines.map((l) => ({ name: `${o.name} (${l.name})`, moves: l.moves }))),
  ...EXTRA_BOOK_LINES,
];

const normSan = (san) => String(san ?? "").replace(/[+#?!]+$/g, "").trim();

export function openingNameForMoves(moves) {
  if (!Array.isArray(moves) || !moves.length || moves.length > 10) return null;
  const normalized = moves.map(normSan);
  for (const line of BOOK_LINES) {
    if (normalized.length <= line.moves.length && normalized.every((m, i) => normSan(line.moves[i]) === m)) {
      return line.name;
    }
  }
  return null;
}

export function isBookMove(movesBefore, san) {
  return Boolean(openingNameForMoves([...(movesBefore ?? []), san]));
}

/** Smooth winning probability [0..1] from the perspective of `perspective` ("w" | "b"). */
export function expectedPoints(cp = 0, mate = null, perspective = "w") {
  const sign = perspective === "w" ? 1 : -1;
  if (mate !== null && mate !== undefined) {
    const m = Number(mate) * sign;
    if (m > 0) return Math.min(1, 0.992 + 0.008 / Math.max(1, Math.abs(m)));
    if (m < 0) return Math.max(0, 0.008 - 0.008 / Math.max(1, Math.abs(m)));
  }
  const score = (Number.isFinite(Number(cp)) ? Number(cp) : 0) * sign;
  const clamped = Math.max(-2500, Math.min(2500, score));
  return 1 / (1 + Math.exp(-0.00368208 * clamped));
}

export function accuracyFromLoss(epLoss) {
  const clamped = Math.max(0, Math.min(1, Number(epLoss) || 0));
  const raw = 103.1668 * Math.exp(-4.05 * clamped) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

export function formatEval(cp = 0, mate = null) {
  if (mate !== null && mate !== undefined && Number(mate) !== 0) {
    const m = Number(mate);
    return `${m > 0 ? "" : "-"}M${Math.abs(m)}`;
  }
  const pawns = (Number.isFinite(Number(cp)) ? Number(cp) : 0) / 100;
  const rounded = Math.abs(pawns) < 0.05 ? 0 : pawns;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1).replace(".", ",")}`;
}

export function evalToBarPercent(cp = 0, mate = null) {
  if (mate !== null && mate !== undefined && Number(mate) !== 0) {
    return Number(mate) > 0 ? 98 : 2;
  }
  const ep = expectedPoints(cp, null, "w");
  return Math.max(4, Math.min(96, Math.round(ep * 1000) / 10));
}

function materialBalanceFor(chess, color) {
  let total = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      total += (sq.color === color ? 1 : -1) * (PIECE_VALUES[sq.type] ?? 0);
    }
  }
  return total;
}

function isSacrificeMove(fenBefore, moveObj, moverColor) {
  if (!fenBefore || !moveObj) return false;
  try {
    const before = new Chess(fenBefore);
    const matBefore = materialBalanceFor(before, moverColor);
    const after = new Chess(fenBefore);
    const played = after.move({ from: moveObj.from, to: moveObj.to, promotion: moveObj.promotion });
    if (!played || played.piece === "k") return false;
    const matAfter = materialBalanceFor(after, moverColor);
    const opponentCaptures = after
      .moves({ verbose: true })
      .filter((m) => m.captured && (m.to === played.to || PIECE_VALUES[m.captured] >= 3));
    if (!opponentCaptures.length) return false;
    const worstCaptureLoss = Math.max(
      ...opponentCaptures.map((m) => {
        const gain = (PIECE_VALUES[m.captured] ?? 0) - (m.to === played.to ? (PIECE_VALUES[played.captured] ?? 0) : 0);
        return gain;
      }),
    );
    const directDrop = matBefore - matAfter;
    const netSacrifice = directDrop + worstCaptureLoss;
    return netSacrifice >= 2 && played.piece !== "p";
  } catch {
    return false;
  }
}

export function classifyMove({
  fenBefore,
  move,
  evalBefore,
  evalAfter,
  candidatesBefore = [],
  movesBefore = [],
  isCheckmate = false,
}) {
  const color = move?.color ?? (fenBefore?.split(" ")[1] === "b" ? "b" : "w");
  const playedSan = move?.san ?? "";
  const bestCandidate = candidatesBefore[0] ?? null;
  const secondCandidate = candidatesBefore[1] ?? null;
  const bestMatches = Boolean(
    bestCandidate &&
      ((bestCandidate.from === move?.from && bestCandidate.to === move?.to && (bestCandidate.promotion ?? undefined) === (move?.promotion ?? undefined)) ||
        normSan(bestCandidate.san) === normSan(playedSan)),
  );

  const epBefore = expectedPoints(evalBefore?.cp ?? bestCandidate?.scoreCp ?? 0, evalBefore?.mate ?? bestCandidate?.mate ?? null, color);
  const epAfter = isCheckmate
    ? 1
    : expectedPoints(evalAfter?.cp ?? 0, evalAfter?.mate ?? null, color);
  const epLoss = Math.max(0, epBefore - epAfter);

  const moverMateBefore = evalBefore?.mate !== null && evalBefore?.mate !== undefined
    ? Number(evalBefore.mate) * (color === "w" ? 1 : -1)
    : bestCandidate?.mate !== null && bestCandidate?.mate !== undefined
      ? Number(bestCandidate.mate) * (color === "w" ? 1 : -1)
      : null;
  const moverMateAfter = isCheckmate
    ? 0
    : evalAfter?.mate !== null && evalAfter?.mate !== undefined
      ? Number(evalAfter.mate) * (color === "w" ? 1 : -1)
      : null;
  const missedMate =
    moverMateBefore !== null && moverMateBefore > 0 && (moverMateAfter === null || moverMateAfter <= 0 || moverMateAfter > moverMateBefore + 1)
      ? moverMateBefore
      : null;

  let key;
  const openingName = !isCheckmate ? openingNameForMoves([...(movesBefore ?? []), playedSan]) : null;

  if (isCheckmate) {
    key = "best";
  } else if (openingName && epLoss <= 0.05) {
    key = "book";
  } else if (
    (bestMatches || epLoss <= 0.025) &&
    epAfter >= 0.62 &&
    isSacrificeMove(fenBefore, move, color)
  ) {
    key = "brilliant";
  } else if (missedMate !== null) {
    key = "miss";
  } else if (
    bestMatches &&
    secondCandidate &&
    epAfter >= 0.45 &&
    epAfter - expectedPoints(secondCandidate.scoreCp, secondCandidate.mate, color) >= 0.14
  ) {
    key = "great";
  } else if (bestMatches) {
    key = "best";
  } else if (epBefore >= 0.72 && epLoss >= 0.14 && epAfter < 0.65) {
    key = "miss";
  } else if (epLoss <= 0.02) {
    key = "excellent";
  } else if (epLoss <= 0.05) {
    key = "good";
  } else if (epLoss <= 0.10) {
    key = "inaccuracy";
  } else if (epLoss <= 0.20) {
    key = "mistake";
  } else {
    key = "blunder";
  }

  const meta = MOVE_CLASSES[key];
  const fallbackHint = buildFallbackExplanation({
    key,
    playedSan,
    bestMove: bestCandidate,
    missedMate,
    openingName,
    isCheckmate,
  });

  return {
    key,
    label: meta.label,
    symbol: meta.symbol,
    tone: meta.tone,
    color,
    playedSan,
    from: move?.from ?? null,
    to: move?.to ?? null,
    promotion: move?.promotion ?? null,
    bestMove: bestCandidate
      ? {
          san: bestCandidate.san,
          from: bestCandidate.from,
          to: bestCandidate.to,
          ...(bestCandidate.promotion ? { promotion: bestCandidate.promotion } : {}),
          scoreCp: bestCandidate.scoreCp ?? 0,
          mate: bestCandidate.mate ?? null,
        }
      : null,
    epBefore: Math.round(epBefore * 1000) / 1000,
    epAfter: Math.round(epAfter * 1000) / 1000,
    epLoss: Math.round(epLoss * 1000) / 1000,
    evalBeforeCp: evalBefore?.cp ?? bestCandidate?.scoreCp ?? 0,
    evalBeforeMate: evalBefore?.mate ?? bestCandidate?.mate ?? null,
    evalAfterCp: isCheckmate ? (color === "w" ? 30000 : -30000) : (evalAfter?.cp ?? 0),
    evalAfterMate: isCheckmate ? null : (evalAfter?.mate ?? null),
    missedMate,
    openingName,
    isCheckmate,
    explanation: fallbackHint,
    aiEnhanced: false,
  };
}

function buildFallbackExplanation({ key, playedSan, bestMove, missedMate, openingName, isCheckmate }) {
  if (isCheckmate) return `${playedSan} setzt den König direkt schachmatt – stark abgeschlossen!`;
  if (key === "book") return `${playedSan} gehört zur bekannten Eröffnung „${openingName}“.`;
  if (key === "brilliant") return `${playedSan} ist ein mutiges, korrektes Opfer und bringt dich klar in Vorteil.`;
  if (key === "great") return `${playedSan} ist der einzige starke Zug in dieser kritischen Stellung.`;
  if (key === "best") return `${playedSan} ist der stärkste Zug laut Engine-Einschätzung.`;
  if (key === "excellent") return `${playedSan} ist fast genauso stark wie ${bestMove?.san ?? "die Top-Empfehlung"}.`;
  if (key === "good") return `${playedSan} ist ein solider Zug. Etwas genauer wäre ${bestMove?.san ?? "eine andere Option"}.`;
  if (key === "miss" && missedMate) {
    return `Hier war Schachmatt in ${missedMate} mit ${bestMove?.san ?? "einem anderen Zug"} möglich.`;
  }
  if (key === "miss") {
    return `Starke Chance verpasst: Mit ${bestMove?.san ?? "der besten Alternative"} hättest du den Vorteil deutlich ausgebaut.`;
  }
  if (key === "inaccuracy") {
    return `${playedSan} ist leicht ungenau. Stärker war ${bestMove?.san ?? "die Empfehlung"}.`;
  }
  if (key === "mistake") {
    return `${playedSan} verliert spürbar Vorteil. Besser wäre ${bestMove?.san ?? "die Empfehlung"} gewesen.`;
  }
  return `${playedSan} ist ein schwerer Patzer. Mit ${bestMove?.san ?? "der Empfehlung"} wäre die Stellung deutlich sicherer geblieben.`;
}

export function summarizeGameReview(moveReviews = []) {
  const emptyCounts = () => Object.fromEntries(MOVE_CLASS_ORDER.map((k) => [k, 0]));
  const counts = { w: emptyCounts(), b: emptyCounts() };
  const losses = { w: [], b: [] };

  for (const r of moveReviews) {
    const side = r.color === "b" ? "b" : "w";
    if (counts[side][r.key] !== undefined) counts[side][r.key]++;
    if (r.key !== "book") losses[side].push(r.epLoss ?? 0);
  }

  const avgAccuracy = (arr) => {
    if (!arr.length) return 100;
    const mean = arr.reduce((sum, x) => sum + accuracyFromLoss(x), 0) / arr.length;
    return Math.round(mean * 10) / 10;
  };

  const priority = { blunder: 5, miss: 5, brilliant: 4, great: 4, mistake: 3, inaccuracy: 1 };
  const keyMoments = moveReviews
    .filter((r) => priority[r.key])
    .sort((a, b) => {
      const mateBonus = (b.missedMate ? 3 : 0) - (a.missedMate ? 3 : 0);
      if (mateBonus !== 0) return mateBonus;
      const pDiff = (priority[b.key] ?? 0) - (priority[a.key] ?? 0);
      if (pDiff !== 0) return pDiff;
      return (b.epLoss ?? 0) - (a.epLoss ?? 0);
    })
    .slice(0, 10)
    .sort((a, b) => (a.ply ?? 0) - (b.ply ?? 0));

  return {
    accuracy: { w: avgAccuracy(losses.w), b: avgAccuracy(losses.b) },
    counts,
    keyMoments,
    totalMoves: moveReviews.length,
  };
}
