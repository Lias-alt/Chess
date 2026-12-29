// Strong PeSTO-inspired evaluation with quiescence search, MVV-LVA ordering, killers, and PV tracking.
const MG_VAL = { p: 82, n: 337, b: 365, r: 477, q: 1025, k: 0 };
const EG_VAL = { p: 94, n: 281, b: 297, r: 512, q: 936, k: 0 };
const PHASE_WEIGHT = { p: 0, n: 1, b: 1, r: 2, q: 4, k: 0 };
const CAPTURE_VAL = { p: 100, n: 320, b: 340, r: 500, q: 950, k: 20000 };
const MATE = 30000;
const TIME_LIMIT = Symbol("time-limit");
const MAX_Q_DEPTH = 3;

// Piece-square tables from White's perspective (index 0 = a8 ... index 63 = h1)
const PST_PAWN_MG = [
   0,   0,   0,   0,   0,   0,   0,   0,
  98, 134,  61,  95,  68, 126,  34, -11,
  -6,   7,  26,  31,  65,  56,  25, -20,
 -14,  13,   6,  21,  23,  12,  17, -23,
 -27,  -2,  -5,  12,  17,   6,  10, -25,
 -26,  -4,  -4, -10,   3,   3,  33, -12,
 -35,  -1, -20, -23, -15,  24,  38, -22,
   0,   0,   0,   0,   0,   0,   0,   0,
];
const PST_PAWN_EG = [
   0,   0,   0,   0,   0,   0,   0,   0,
 178, 173, 158, 134, 147, 132, 165, 187,
  94, 100,  85,  67,  56,  53,  82,  84,
  32,  24,  13,   5,  -2,   4,  17,  17,
  13,   9,  -3,  -7,  -7,  -8,   3,  -1,
   4,   7,  -6,   1,   0,  -5,  -1,  -8,
  13,   8,   8,  10,  13,   0,   2,  -7,
   0,   0,   0,   0,   0,   0,   0,   0,
];
const PST_KNIGHT_MG = [
 -167, -89, -34, -49,  61, -97, -15, -107,
  -73, -41,  72,  36,  23,  62,   7,  -17,
  -47,  60,  37,  65,  84, 129,  73,   44,
   -9,  17,  19,  53,  37,  69,  18,   22,
  -13,   4,  16,  13,  28,  19,  21,   -8,
  -23,  -9,  12,  10,  19,  17,  25,  -16,
  -29, -53, -12,  -3,  -1,  18, -14,  -19,
 -105, -21, -58, -33, -17, -28, -19,  -23,
];
const PST_KNIGHT_EG = [
 -58, -38, -13, -28, -31, -27, -63, -99,
 -25,  -8, -25,  -2,  -9, -25, -24, -52,
 -24, -20,  10,   9,  -1,  -9, -19, -41,
 -17,   3,  22,  22,  22,  11,   8, -18,
 -18,  -6,  16,  25,  16,  17,   4, -18,
 -23,  -3,  -1,  15,  10,  -3, -20, -22,
 -42, -20, -10,  -5,  -2, -20, -23, -44,
 -29, -51, -23, -15, -22, -18, -50, -64,
];
const PST_BISHOP_MG = [
 -29,   4, -82, -37, -25, -42,   7,  -8,
 -26,  16, -18, -13,  30,  59,  18, -47,
 -16,  37,  43,  40,  35,  50,  37,  -2,
  -4,   5,  19,  50,  37,  37,   7,  -2,
  -6,  13,  13,  26,  34,  12,  10,   4,
   0,  15,  15,  15,  14,  27,  18,  10,
   4,  15,  16,   0,   7,  21,  33,   1,
 -33,  -3, -14, -21, -13, -12, -39, -21,
];
const PST_BISHOP_EG = [
 -14, -21, -11,  -8, -7,  -9, -17, -24,
  -8,  -4,   7, -12, -3, -13,  -4, -14,
   2,  -8,   0,  -1, -2,   6,   0,   4,
  -3,   9,  12,   9, 14,  10,   3,   2,
  -6,   3,  13,  19,  7,  10,  -3,  -9,
 -12,  -3,   8,  10, 13,   3,  -7, -15,
 -14, -18,  -7,  -1,  4,  -9, -15, -27,
 -23,  -9, -23,  -5, -9, -16,  -5, -17,
];
const PST_ROOK_MG = [
  32,  42,  32,  51, 63,  9,  31,  43,
  27,  32,  58,  62, 80, 67,  26,  44,
  -5,  19,  26,  36, 17, 45,  61,  16,
 -24, -11,   7,  26, 24, 35,  -8, -20,
 -36, -26, -12,  -1,  9, -7,   6, -23,
 -45, -25, -16, -17,  3,  0,  -5, -33,
 -44, -16, -20,  -9, -1, 11,  -6, -71,
 -19, -13,   1,  17, 16,  7, -37, -26,
];
const PST_ROOK_EG = [
  13, 10, 18, 15, 12,  12,   8,   5,
  11, 13, 13, 11, -3,   3,   8,   3,
   7,  7,  7,  5,  4,  -3,  -5,  -3,
   4,  3, 13,  1,  2,   1,  -1,   2,
   3,  5,  8,  4, -5,  -6,  -8, -11,
  -4,  0, -5, -1, -7, -12,  -8, -16,
  -6, -6,  0,  2, -9,  -9, -11,  -3,
  -9,  2,  3, -1, -5, -13,   4, -20,
];
const PST_QUEEN_MG = [
 -28,   0,  29,  12,  59,  44,  43,  45,
 -24, -39,  -5,   1, -16,  57,  28,  54,
 -13, -17,   7,   8,  29,  56,  47,  57,
 -27, -27, -16, -16,  -1,  17,  -2,   1,
  -9, -26,  -9, -10,  -2,  -4,   3,  -3,
 -14,   2, -11,  -2,  -5,   2,  14,   5,
 -35,  -8,  11,   2,   8,  15,  -3,   1,
  -1, -18,  -9,  10, -15, -25, -31, -50,
];
const PST_QUEEN_EG = [
  -9,  22,  22,  27,  27,  19,  10,  20,
 -17,  20,  32,  41,  58,  25,  30,   0,
 -20,   6,   9,  49,  47,  35,  19,   9,
   3,  22,  24,  45,  57,  40,  57,  36,
 -18,  28,  19,  47,  31,  34,  39,  23,
 -16, -27,  15,   6,   9,  17,  10,   5,
 -22, -23, -30, -16, -16, -23, -36, -32,
 -33, -28, -22, -43,  -5, -32, -20, -41,
];
const PST_KING_MG = [
 -65,  23,  16, -15, -56, -34,   2,  13,
  29,  -1, -20,  -7,  -8,  -4, -38, -29,
  -9,  24,   2, -16, -20,   6,  22, -22,
 -17, -20, -12, -27, -30, -25, -14, -36,
 -49,  -1, -27, -39, -46, -44, -33, -51,
 -14, -14, -22, -46, -44, -30, -15, -27,
   1,   7,  -8, -64, -43, -16,   9,   8,
 -15,  36,  12, -54,   8, -28,  24,  14,
];
const PST_KING_EG = [
 -74, -35, -18, -18, -11,  15,   4, -17,
 -12,  17,  14,  17,  17,  38,  23,  11,
  10,  17,  23,  15,  20,  45,  44,  13,
  -8,  22,  24,  27,  26,  33,  26,   3,
 -18,  -4,  21,  24,  27,  23,   9, -11,
 -19,  -3,  11,  21,  23,  16,   7,  -9,
 -27, -11,   4,  13,  14,   4,  -5, -17,
 -53, -34, -21, -11, -28, -14, -24, -43,
];

const MG_PST = { p: PST_PAWN_MG, n: PST_KNIGHT_MG, b: PST_BISHOP_MG, r: PST_ROOK_MG, q: PST_QUEEN_MG, k: PST_KING_MG };
const EG_PST = { p: PST_PAWN_EG, n: PST_KNIGHT_EG, b: PST_BISHOP_EG, r: PST_ROOK_EG, q: PST_QUEEN_EG, k: PST_KING_EG };

function evaluateBoard(game) {
  let mgW = 0, mgB = 0, egW = 0, egB = 0;
  let phase = 0;
  let bishopsW = 0, bishopsB = 0;
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let f = 0; f < 8; f++) {
      const piece = row[f];
      if (!piece) continue;
      const t = piece.type;
      phase += PHASE_WEIGHT[t];
      if (piece.color === "w") {
        const idx = r * 8 + f;
        mgW += MG_VAL[t] + MG_PST[t][idx];
        egW += EG_VAL[t] + EG_PST[t][idx];
        if (t === "b") bishopsW++;
      } else {
        const idx = (7 - r) * 8 + f;
        mgB += MG_VAL[t] + MG_PST[t][idx];
        egB += EG_VAL[t] + EG_PST[t][idx];
        if (t === "b") bishopsB++;
      }
    }
  }
  if (bishopsW >= 2) { mgW += 30; egW += 50; }
  if (bishopsB >= 2) { mgB += 30; egB += 50; }

  const mgPhase = Math.min(24, phase);
  const egPhase = 24 - mgPhase;
  const mgScore = mgW - mgB;
  const egScore = egW - egB;
  const whiteScore = Math.round((mgScore * mgPhase + egScore * egPhase) / 24);
  return game.turn() === "w" ? whiteScore : -whiteScore;
}

function moveKey(m) {
  return `${m.from}${m.to}${m.promotion || ""}`;
}

function scoreMoveOrder(move, ply, killers, pvKey) {
  const mk = moveKey(move);
  if (pvKey && mk === pvKey) return 100000;
  if (move.captured) {
    return 10000 + (CAPTURE_VAL[move.captured] ?? 0) * 10 - (CAPTURE_VAL[move.piece] ?? 0);
  }
  if (move.promotion) return 9000 + (CAPTURE_VAL[move.promotion] ?? 0);
  const kPair = killers[ply];
  if (kPair) {
    if (kPair[0] === mk) return 8000;
    if (kPair[1] === mk) return 7500;
  }
  if (move.san && (move.san.includes("+") || move.san.includes("#"))) return 6000;
  if (move.san && (move.san === "O-O" || move.san === "O-O-O")) return 5000;
  return 0;
}

function quiescence(game, alpha, beta, qDepth, state) {
  state.nodes++;
  if ((state.nodes & 15) === 0 && state.now() >= state.deadline) throw TIME_LIMIT;
  if (game.isCheckmate()) return -MATE + (10 - qDepth);
  if (game.isDraw()) return 0;

  const inCheck = game.isCheck();
  let standPat = -MATE;
  if (!inCheck) {
    standPat = evaluateBoard(game);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth <= 0) return standPat;
  } else if (qDepth <= 0) {
    return evaluateBoard(game);
  }

  const all = game.moves({ verbose: true });
  const moves = inCheck
    ? all
    : all.filter((m) => m.captured || m.promotion);
  if (!moves.length) return inCheck ? -MATE : standPat;

  moves.sort((a, b) =>
    ((CAPTURE_VAL[b.captured] ?? 0) * 10 - (CAPTURE_VAL[b.piece] ?? 0) + (b.promotion ? 800 : 0)) -
    ((CAPTURE_VAL[a.captured] ?? 0) * 10 - (CAPTURE_VAL[a.piece] ?? 0) + (a.promotion ? 800 : 0))
  );

  for (const move of moves) {
    game.move(move);
    const score = -quiescence(game, -beta, -alpha, qDepth - 1, state);
    game.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(game, depth, alpha, beta, ply, state) {
  state.nodes++;
  if ((state.nodes & 15) === 0 && state.now() >= state.deadline) throw TIME_LIMIT;
  if (game.isCheckmate()) return -MATE + ply;
  if (game.isDraw()) return 0;

  const inCheck = game.isCheck();
  const effectiveDepth = inCheck && ply < 8 ? depth + 1 : depth;
  if (effectiveDepth <= 0) {
    return quiescence(game, alpha, beta, MAX_Q_DEPTH, state);
  }

  const moves = game.moves({ verbose: true });
  if (!moves.length) return inCheck ? -MATE + ply : 0;

  const pvKey = state.pvHint[ply] || null;
  moves.sort((a, b) => scoreMoveOrder(b, ply, state.killers, pvKey) - scoreMoveOrder(a, ply, state.killers, pvKey));

  let best = -MATE;
  let bestKey = null;
  for (const move of moves) {
    game.move(move);
    const score = -negamax(game, effectiveDepth - 1, -beta, -alpha, ply + 1, state);
    game.undo();
    if (score > best) {
      best = score;
      bestKey = moveKey(move);
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) {
      if (!move.captured && !move.promotion) {
        const k = state.killers[ply] || [];
        const mk = moveKey(move);
        if (k[0] !== mk) state.killers[ply] = [mk, k[0] || null];
      }
      break;
    }
  }
  if (bestKey && ply === 0) state.pvHint[0] = bestKey;
  return best;
}

export async function searchPosition(fen, { depth = 3, timeMs = 1200, onProgress = () => {}, now = () => performance.now() } = {}, ChessClass) {
  if (typeof ChessClass !== "function") throw new TypeError("Eine Schachregelklasse ist erforderlich.");
  if (!Number.isInteger(depth) || depth < 1 || depth > 5) throw new RangeError("Suchtiefe muss zwischen 1 und 5 liegen.");
  if (!Number.isFinite(timeMs) || timeMs < 50 || timeMs > 5000) throw new RangeError("Rechenzeit muss zwischen 50 und 5000 ms liegen.");
  const root = new ChessClass(fen), rootColor = root.turn();
  const legal = root.moves({ verbose: true });
  const started = now();
  let completed = [], completedDepth = 0, nodes = 0;
  let ordered = [...legal].sort((a, b) => scoreMoveOrder(b, 0, {}, null) - scoreMoveOrder(a, 0, {}, null));
  const killers = {};

  for (let currentDepth = 1; currentDepth <= depth; currentDepth++) {
    const iteration = [];
    const state = { nodes: 0, now, deadline: started + timeMs, killers, pvHint: {} };
    let timedOut = false;

    for (const move of ordered) {
      if (now() - started >= timeMs) { timedOut = true; break; }
      root.move(move);
      let score;
      try {
        score = -negamax(root, currentDepth - 1, -MATE, MATE, 1, state);
      } catch (error) {
        root.undo();
        if (error === TIME_LIMIT) { timedOut = true; break; }
        throw error;
      }
      root.undo();
      const mateForRoot = Math.abs(score) >= MATE - 100 ? Math.sign(score) * Math.max(1, MATE - Math.abs(score)) : null;
      iteration.push({
        san: move.san,
        from: move.from,
        to: move.to,
        ...(move.promotion ? { promotion: move.promotion } : {}),
        scoreCp: rootColor === "w" ? score : -score,
        mate: mateForRoot === null ? null : rootColor === "w" ? mateForRoot : -mateForRoot,
      });
    }
    nodes += state.nodes;
    if (iteration.length === ordered.length) {
      completed = iteration.sort((a, b) => rootColor === "w" ? b.scoreCp - a.scoreCp : a.scoreCp - b.scoreCp);
      completedDepth = currentDepth;
      // Reuse completed ordering for next iteration (dramatically improves alpha-beta cutoffs)
      const rankMap = new Map(completed.map((c, idx) => [moveKey(c), idx]));
      ordered = [...ordered].sort((a, b) => (rankMap.get(moveKey(a)) ?? 999) - (rankMap.get(moveKey(b)) ?? 999));
    }
    onProgress({ depth: currentDepth, completedDepth, nodes, elapsedMs: Math.round(now() - started) });
    if (timedOut || iteration.length !== ordered.length) break;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (!legal.length) {
    return { fen: root.fen(), depth: 0, nodes, elapsedMs: Math.round(now() - started), candidates: [], bestMove: null, terminal: root.isCheckmate() ? "checkmate" : "draw" };
  }
  if (!completed.length) throw new Error("Zeitlimit vor Abschluss der ersten Suchtiefe.");
  return { fen: root.fen(), depth: completedDepth, nodes, elapsedMs: Math.round(now() - started), candidates: completed.slice(0, 5), bestMove: completed[0] };
}
