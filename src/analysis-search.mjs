const values = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 0 };
const MATE = 30000;
const TIME_LIMIT = Symbol("time-limit");
const center = (square) => { const file = "abcdefgh".indexOf(square[0]), rank = Number(square[1]) - 1; return 7 - Math.abs(3.5 - file) - Math.abs(3.5 - rank); };

function staticScore(game) {
  if (game.isCheckmate()) return -MATE;
  if (game.isDraw()) return 0;
  let score = 0;
  for (const row of game.board()) for (const piece of row) if (piece) {
    const sign = piece.color === "w" ? 1 : -1;
    score += sign * (values[piece.type] + (piece.type === "k" ? 0 : center(piece.square) * (piece.type === "p" ? 5 : 2)));
  }
  return game.turn() === "w" ? score : -score;
}

function negamax(game, depth, alpha, beta, ply, state) {
  state.nodes++;
  if (state.now() >= state.deadline) throw TIME_LIMIT;
  if (game.isCheckmate()) return -MATE + ply;
  if (game.isDraw()) return 0;
  if (depth <= 0) return staticScore(game);
  const moves = game.moves({ verbose: true }).sort((a, b) => Number(Boolean(b.captured)) - Number(Boolean(a.captured)) || (values[b.promotion ?? b.piece] ?? 0) - (values[a.promotion ?? a.piece] ?? 0));
  let best = -MATE;
  for (const move of moves) {
    game.move(move);
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, state);
    game.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

export async function searchPosition(fen, { depth = 3, timeMs = 1200, onProgress = () => {}, now = () => performance.now() } = {}, ChessClass) {
  if (typeof ChessClass !== "function") throw new TypeError("Eine Schachregelklasse ist erforderlich.");
  if (!Number.isInteger(depth) || depth < 1 || depth > 5) throw new RangeError("Suchtiefe muss zwischen 1 und 5 liegen.");
  if (!Number.isFinite(timeMs) || timeMs < 50 || timeMs > 5000) throw new RangeError("Rechenzeit muss zwischen 50 und 5000 ms liegen.");
  const root = new ChessClass(fen), rootColor = root.turn(), legal = root.moves({ verbose: true });
  const started = now();
  let completed = [], completedDepth = 0, nodes = 0;
  for (let currentDepth = 1; currentDepth <= depth; currentDepth++) {
    const iteration = [], state = { nodes: 0, now, deadline: started + timeMs };
    let timedOut = false;
    for (const move of legal) {
      if (now() - started >= timeMs) { timedOut = true; break; }
      root.move(move);
      let score;
      try { score = -negamax(root, currentDepth - 1, -MATE, MATE, 1, state); }
      catch (error) { root.undo(); if (error === TIME_LIMIT) { timedOut = true; break; } throw error; }
      root.undo();
      const mateForRoot = Math.abs(score) >= MATE - 100 ? Math.sign(score) * Math.max(1, MATE - Math.abs(score)) : null;
      iteration.push({ san: move.san, from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}), scoreCp: rootColor === "w" ? score : -score, mate: mateForRoot === null ? null : rootColor === "w" ? mateForRoot : -mateForRoot });
    }
    nodes += state.nodes;
    if (iteration.length === legal.length) { completed = iteration.sort((a, b) => rootColor === "w" ? b.scoreCp - a.scoreCp : a.scoreCp - b.scoreCp); completedDepth = currentDepth; }
    onProgress({ depth: currentDepth, completedDepth, nodes, elapsedMs: Math.round(now() - started) });
    if (timedOut || iteration.length !== legal.length) break;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (!legal.length) return { fen: root.fen(), depth: 0, nodes, elapsedMs: Math.round(now() - started), candidates: [], bestMove: null, terminal: root.isCheckmate() ? "checkmate" : "draw" };
  if (!completed.length) throw new Error("Zeitlimit vor Abschluss der ersten Suchtiefe.");
  return { fen: root.fen(), depth: completedDepth, nodes, elapsedMs: Math.round(now() - started), candidates: completed.slice(0, 5), bestMove: completed[0] };
}
