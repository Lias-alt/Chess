import test from "node:test";
import assert from "node:assert/strict";
import {
  WS_MAX_MESSAGE_BYTES,
  assignColors,
  buildSnapshotMessage,
  classifyTimeControl,
  formatGamePgn,
  parseClientMessage,
  validateChallengeInput,
} from "../../src/online-protocol.mjs";
import { createGameState, applyGameAction } from "../../src/online-game-state.mjs";
import { PresenceCore } from "../../src/presence-core.mjs";

test("challenge input validation enforces bounds and formats", () => {
  assert.equal(validateChallengeInput(null).error, "invalid_request");
  assert.equal(validateChallengeInput({ opponentId: "bad id!", baseMs: 60_000 }).error, "invalid_opponent");
  assert.equal(validateChallengeInput({ opponentId: "u2", baseMs: 29_999 }).error, "invalid_time_control");
  assert.equal(validateChallengeInput({ opponentId: "u2", baseMs: 60_000, incrementMs: 61_000 }).error, "invalid_time_control");
  assert.equal(validateChallengeInput({ opponentId: "u2", baseMs: 60_000, category: "hyper" }).error, "invalid_category");
  assert.equal(validateChallengeInput({ opponentId: "u2", baseMs: 60_000, requestedColor: "x" }).error, "invalid_color");

  const ok = validateChallengeInput({ opponentId: "u2", category: "blitz", baseMs: 180_000, incrementMs: 2_000, requestedColor: "random" });
  assert.equal(ok.error, null);
  assert.deepEqual(ok.value, {
    opponentId: "u2",
    category: "blitz",
    baseMs: 180_000,
    incrementMs: 2_000,
    requestedColor: "random",
    rematchOfGameId: null,
  });
});

test("time control classification and server color assignment", () => {
  assert.equal(classifyTimeControl(60_000, 0), "bullet");
  assert.equal(classifyTimeControl(180_000, 2_000), "blitz");
  assert.equal(classifyTimeControl(600_000, 0), "rapid");
  assert.equal(classifyTimeControl(1_800_000, 0), "classical");
  assert.deepEqual(assignColors("a", "b", "w"), { whiteId: "a", blackId: "b" });
  assert.deepEqual(assignColors("a", "b", "b"), { whiteId: "b", blackId: "a" });
  assert.deepEqual(assignColors("a", "b", "random", () => 0), { whiteId: "a", blackId: "b" });
  assert.deepEqual(assignColors("a", "b", "random", () => 1), { whiteId: "b", blackId: "a" });
});

test("parseClientMessage rejects oversized, malformed, and invalid messages and strips tampering fields", () => {
  assert.equal(parseClientMessage("x".repeat(WS_MAX_MESSAGE_BYTES + 1)).error, "message_too_large");
  assert.equal(parseClientMessage("{bad").error, "invalid_json");
  assert.equal(parseClientMessage(JSON.stringify({ type: "admin_win", expectedSequence: 0 })).error, "invalid_type");
  assert.equal(parseClientMessage(JSON.stringify({ type: "move", expectedSequence: -1, move: { from: "e2", to: "e4" } })).error, "invalid_sequence");
  assert.equal(parseClientMessage(JSON.stringify({ type: "move", expectedSequence: 0, move: { from: "e9", to: "e4" } })).error, "invalid_move");
  assert.equal(parseClientMessage(JSON.stringify({ type: "move", expectedSequence: 0, move: { from: "e7", to: "e8", promotion: "k" } })).error, "invalid_move");

  const parsed = parseClientMessage(JSON.stringify({
    type: "move",
    expectedSequence: 0,
    clientMsgId: "msg-1",
    move: { from: "e2", to: "e4" },
    color: "b",
    userId: "attacker",
    remaining: { w: 999999, b: 0 },
    result: { winner: "b" },
  }));
  assert.equal(parsed.error, null);
  assert.deepEqual(parsed.message, {
    type: "move",
    expectedSequence: 0,
    clientMsgId: "msg-1",
    move: { from: "e2", to: "e4" },
  });
});

test("formatGamePgn and buildSnapshotMessage produce accurate PGN and sanitized snapshot", () => {
  const start = createGameState({ baseMs: 60_000, incrementMs: 2_000, now: 1000 });
  const moved = applyGameAction(start, { type: "move", color: "w", move: "e4", expectedSequence: 0 }, 3000).state;
  const pgn = formatGamePgn(moved, { whiteLabel: "Anna", blackLabel: "Ben" });
  assert.match(pgn, /\[White "Anna"\]/);
  assert.match(pgn, /\[Black "Ben"\]/);
  assert.match(pgn, /1\. e4/);

  const snap = buildSnapshotMessage({
    room: { gameId: "g1", whiteId: "w1", blackId: "b1", createdAt: 1000, game: moved },
    viewerColor: "w",
    connected: { w: true, b: false },
    whiteLabel: "Anna",
    blackLabel: "Ben",
    now: 4000,
  });
  assert.equal(snap.sequence, 1);
  assert.deepEqual(snap.remaining, { w: 60_000, b: 59_000 });
  assert.equal(snap.yourColor, "w");
  assert.deepEqual(snap.connected, { w: true, b: false });
});

test("PresenceCore only reports live connection leases and expires stale ones", () => {
  let clock = 10_000;
  const presence = new PresenceCore({ now: () => clock });
  presence.setLease({ userId: "u1", connId: "c1", status: "online", ttlMs: 10_000 });
  presence.setLease({ userId: "u2", connId: "c2", status: "in_game", gameId: "g1", ttlMs: 10_000 });

  assert.equal(presence.queryUsers(["u1", "u2", "u3"]).statuses.u1.state, "online");
  assert.equal(presence.queryUsers(["u1", "u2", "u3"]).statuses.u2.state, "in_game");
  assert.deepEqual(presence.queryUsers(["u1", "u2", "u3"]).statuses.u2.activeGameIds, ["g1"]);
  assert.equal(presence.queryUsers(["u1", "u2", "u3"]).statuses.u3.state, "offline");

  presence.removeLease("u2", "c2");
  assert.equal(presence.queryUsers(["u2"]).statuses.u2.state, "offline");

  clock += 11_000;
  assert.equal(presence.queryUsers(["u1"]).statuses.u1.state, "offline");
});
