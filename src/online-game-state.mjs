import { StandardGame } from "./chess-rules.mjs";

const other = (color) => color === "w" ? "b" : "w";
const terminal = (reason, winner = null) => ({ reason, winner });

// Pure game coordination. The caller supplies the authoritative timestamp.
// No transport, identity or persistence is provided by this module.
export function createGameState({ baseMs, incrementMs = 0, now, fen } = {}) {
  if (!Number.isSafeInteger(baseMs) || baseMs < 30_000 || baseMs > 10_800_000 ||
      !Number.isSafeInteger(incrementMs) || incrementMs < 0 || incrementMs > 60_000 ||
      !Number.isSafeInteger(now) || now < 0) throw new RangeError("Invalid time control or timestamp");
  const game = new StandardGame(fen);
  if (game.status().ended) throw new Error("Initial position is already finished");
  return {
    initialFen: game.fen(), fen: game.fen(), baseMs, incrementMs,
    remaining: { w: baseMs, b: baseMs }, since: now, turn: game.turn(),
    sequence: 0, moves: [], events: [], drawOffer: null, result: null
  };
}

export function restoreRules(state) {
  const game = new StandardGame(state.initialFen);
  for (const move of state.moves) {
    if (!game.move(move)) throw new Error("Invalid stored move history");
  }
  if (game.fen() !== state.fen || game.turn() !== state.turn) throw new Error("Inconsistent stored position");
  return game;
}

export function clockAt(state, now) {
  if (!Number.isSafeInteger(now) || now < state.since) throw new RangeError("Invalid timestamp");
  const remaining = { ...state.remaining };
  if (!state.result) remaining[state.turn] = Math.max(0, remaining[state.turn] - (now - state.since));
  return remaining;
}

function timeoutWinner(game, flagged) {
  const opponent = other(flagged);
  const hasPiece = game.game.board().flat().some((piece) => piece && piece.color === opponent && piece.type !== "k");
  return hasPiece ? opponent : null;
}

// Actions are serialized by the caller. A rejected action leaves the state untouched.
export function applyGameAction(state, action, now) {
  if (state.result) return { state, error: "finished" };
  const remaining = clockAt(state, now);
  const game = restoreRules(state);
  const next = structuredClone(state);
  const finish = (event, result) => {
    next.remaining = remaining;
    next.since = now;
    next.sequence++;
    next.events.push({ sequence: next.sequence, at: now, ...event });
    if (result) { next.result = result; next.drawOffer = null; }
    return { state: next, error: null };
  };
  if (remaining[state.turn] === 0) {
    return finish({ type: "timeout" }, terminal("timeout", timeoutWinner(game, state.turn)));
  }
  if (!action || action.expectedSequence !== state.sequence) return { state, error: "stale" };
  if (action.type === "tick") return { state, error: null };
  if (action.color !== "w" && action.color !== "b") return { state, error: "color" };
  if (action.type === "move") {
    if (action.color !== state.turn) return { state, error: "turn" };
    const move = game.move(action.move);
    if (!move) return { state, error: "illegal_move" };
    const stored = { from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) };
    next.moves.push(stored);
    next.fen = game.fen();
    next.turn = game.turn();
    next.drawOffer = null;
    remaining[state.turn] += state.incrementMs;
    const status = game.status();
    const result = status.ended ? terminal(status.reason, status.reason === "checkmate" ? state.turn : null) : null;
    return finish({ type: "move", color: state.turn, move: stored, san: move.san }, result);
  }
  if (action.type === "resign") return finish({ type: "resign", color: action.color }, terminal("resignation", other(action.color)));
  if (action.type === "abort" && state.moves.length === 0) return finish({ type: "abort", color: action.color }, terminal("aborted"));
  if (action.type === "offer_draw" && state.drawOffer === null) {
    next.drawOffer = action.color;
    return finish({ type: "offer_draw", color: action.color });
  }
  if ((action.type === "accept_draw" || action.type === "decline_draw") && state.drawOffer === other(action.color)) {
    next.drawOffer = null;
    return finish({ type: action.type, color: action.color }, action.type === "accept_draw" ? terminal("agreement") : null);
  }
  if (action.type === "claim_draw" && action.color === state.turn && game.claimDraw(action.move)) {
    return finish({ type: "claim_draw", color: action.color }, terminal(game.status().reason));
  }
  return { state, error: "invalid_action" };
}
