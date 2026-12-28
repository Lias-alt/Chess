import { clockAt, restoreRules } from "./online-game-state.mjs";

export const WS_MAX_MESSAGE_BYTES = 4096;
export const WS_RATE_LIMIT_MAX = 20;
export const WS_RATE_LIMIT_WINDOW_MS = 5000;
export const MAX_CONNECTIONS_PER_USER_PER_ROOM = 4;
export const CHALLENGE_TTL_MS = 10 * 60 * 1000;
export const PRESENCE_TTL_MS = 45_000;
export const MAX_DEDUP_IDS = 64;

export const ONLINE_CATEGORIES = new Set(["bullet", "blitz", "rapid", "classical", "custom"]);
export const REQUESTED_COLORS = new Set(["w", "b", "random"]);
const CLIENT_ACTION_TYPES = new Set([
  "move",
  "resign",
  "abort",
  "offer_draw",
  "accept_draw",
  "decline_draw",
  "claim_draw",
]);
const SQUARE_RE = /^[a-h][1-8]$/;
const PROMO_RE = /^[qrbn]$/;
const SAN_RE = /^[PNBRQK]?[a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQ])?[+#]?$|^O-O(?:-O)?[+#]?$/;
const CLIENT_MSG_ID_RE = /^[a-zA-Z0-9._:-]{1,64}$/;

export function classifyTimeControl(baseMs, incrementMs) {
  const totalSeconds = baseMs / 1000 + (incrementMs / 1000) * 40;
  if (totalSeconds < 180) return "bullet";
  if (totalSeconds < 600) return "blitz";
  if (totalSeconds < 1800) return "rapid";
  return "classical";
}

export function validateChallengeInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "invalid_request" };
  }
  const opponentId = typeof input.opponentId === "string" ? input.opponentId.trim() : "";
  if (!opponentId || opponentId.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(opponentId)) {
    return { error: "invalid_opponent" };
  }
  const baseMs = Number(input.baseMs);
  const incrementMs = input.incrementMs === undefined ? 0 : Number(input.incrementMs);
  if (!Number.isSafeInteger(baseMs) || baseMs < 30_000 || baseMs > 10_800_000 ||
      !Number.isSafeInteger(incrementMs) || incrementMs < 0 || incrementMs > 60_000) {
    return { error: "invalid_time_control" };
  }
  const rawCategory = typeof input.category === "string" ? input.category.trim().toLowerCase() : "custom";
  if (!ONLINE_CATEGORIES.has(rawCategory)) return { error: "invalid_category" };
  const requestedColor = input.requestedColor === undefined ? "random" : String(input.requestedColor).trim();
  if (!REQUESTED_COLORS.has(requestedColor)) return { error: "invalid_color" };
  const rematchOfGameId = input.rematchOfGameId == null
    ? null
    : (typeof input.rematchOfGameId === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(input.rematchOfGameId)
      ? input.rematchOfGameId
      : "__invalid__");
  if (rematchOfGameId === "__invalid__") return { error: "invalid_rematch_game" };
  return {
    error: null,
    value: {
      opponentId,
      category: rawCategory,
      baseMs,
      incrementMs,
      requestedColor,
      rematchOfGameId,
    },
  };
}

export function assignColors(challengerId, opponentId, requestedColor, randomFn = secureRandomBit) {
  if (requestedColor === "w") return { whiteId: challengerId, blackId: opponentId };
  if (requestedColor === "b") return { whiteId: opponentId, blackId: challengerId };
  return randomFn() === 0
    ? { whiteId: challengerId, blackId: opponentId }
    : { whiteId: opponentId, blackId: challengerId };
}

function secureRandomBit() {
  const bytes = new Uint8Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] & 1;
}

function validateMovePayload(move) {
  if (typeof move === "string") {
    const trimmed = move.trim();
    if (!trimmed || trimmed.length > 12 || !SAN_RE.test(trimmed)) return null;
    return trimmed;
  }
  if (!move || typeof move !== "object" || Array.isArray(move)) return null;
  if (typeof move.from !== "string" || typeof move.to !== "string") return null;
  if (!SQUARE_RE.test(move.from) || !SQUARE_RE.test(move.to)) return null;
  if (move.promotion !== undefined && move.promotion !== null && move.promotion !== "") {
    if (typeof move.promotion !== "string" || !PROMO_RE.test(move.promotion)) return null;
    return { from: move.from, to: move.to, promotion: move.promotion };
  }
  return { from: move.from, to: move.to };
}

export function parseClientMessage(raw) {
  if (typeof raw !== "string") return { error: "invalid_message" };
  const byteLength = new TextEncoder().encode(raw).byteLength;
  if (byteLength > WS_MAX_MESSAGE_BYTES) return { error: "message_too_large" };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "invalid_json" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "invalid_message" };
  }
  const type = parsed.type;
  if (typeof type !== "string") return { error: "invalid_type" };

  let clientMsgId = null;
  if (parsed.clientMsgId !== undefined && parsed.clientMsgId !== null) {
    if (typeof parsed.clientMsgId !== "string" || !CLIENT_MSG_ID_RE.test(parsed.clientMsgId)) {
      return { error: "invalid_message_id" };
    }
    clientMsgId = parsed.clientMsgId;
  }

  if (type === "ping") return { error: null, message: { type: "ping", clientMsgId } };
  if (type === "sync") return { error: null, message: { type: "sync", clientMsgId } };

  if (!CLIENT_ACTION_TYPES.has(type)) return { error: "invalid_type" };
  if (!Number.isSafeInteger(parsed.expectedSequence) || parsed.expectedSequence < 0) {
    return { error: "invalid_sequence" };
  }

  const message = {
    type,
    expectedSequence: parsed.expectedSequence,
    clientMsgId,
  };

  if (type === "move") {
    const move = validateMovePayload(parsed.move);
    if (!move) return { error: "invalid_move" };
    message.move = move;
  } else if (type === "claim_draw" && parsed.move !== undefined && parsed.move !== null) {
    const move = validateMovePayload(parsed.move);
    if (!move) return { error: "invalid_move" };
    message.move = move;
  }

  // Never trust client-supplied identity, color, remaining time, timestamp or result fields.
  return { error: null, message };
}

export function formatGamePgn(game, { whiteLabel = "Weiß", blackLabel = "Schwarz" } = {}) {
  const rules = restoreRules(game);
  const resultTag = !game.result || game.result.reason === "aborted"
    ? "*"
    : game.result.winner === "w"
      ? "1-0"
      : game.result.winner === "b"
        ? "0-1"
        : "1/2-1/2";
  rules.game.setHeader("White", String(whiteLabel).replace(/[\r\n"]/g, "").slice(0, 80) || "Weiß");
  rules.game.setHeader("Black", String(blackLabel).replace(/[\r\n"]/g, "").slice(0, 80) || "Schwarz");
  rules.game.setHeader("Result", resultTag);
  return rules.game.pgn();
}

export function buildSnapshotMessage({
  room,
  viewerColor,
  connected = { w: false, b: false },
  whiteLabel = "Weiß",
  blackLabel = "Schwarz",
  now = Date.now(),
  type = "snapshot",
}) {
  const safeNow = Math.max(now, room.game.since);
  const remaining = clockAt(room.game, safeNow);
  const pgn = formatGamePgn(room.game, { whiteLabel, blackLabel });
  return {
    type,
    gameId: room.gameId ?? null,
    sequence: room.game.sequence,
    initialFen: room.game.initialFen,
    fen: room.game.fen,
    turn: room.game.turn,
    baseMs: room.game.baseMs,
    incrementMs: room.game.incrementMs,
    remaining,
    since: room.game.since,
    serverNow: safeNow,
    moves: room.game.moves,
    events: room.game.events,
    drawOffer: room.game.drawOffer,
    result: room.game.result,
    yourColor: viewerColor,
    white: { id: room.whiteId, label: whiteLabel },
    black: { id: room.blackId, label: blackLabel },
    connected: { w: Boolean(connected.w), b: Boolean(connected.b) },
    pgn,
    createdAt: room.createdAt,
  };
}
