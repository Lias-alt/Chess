import { CHALLENGE_TTL_MS, assignColors, classifyTimeControl, validateChallengeInput } from "./online-protocol.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

function isOriginAllowed(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  return String(env.AUTH_ALLOWED_ORIGINS ?? "").split(",").map((v) => v.trim()).includes(origin);
}

async function readJsonBody(request) {
  try {
    const length = Number(request.headers.get("content-length"));
    if (Number.isFinite(length) && length > 16_384) return null;
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > 16_384) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function queryPresenceMap(env, userIds) {
  if (!env.PRESENCE || !Array.isArray(userIds) || userIds.length === 0) return {};
  try {
    const stub = env.PRESENCE.get(env.PRESENCE.idFromName("global"));
    const res = await stub.fetch(new Request("http://internal/internal/query", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userIds }),
    }));
    if (!res.ok) return {};
    const data = await res.json();
    return data?.statuses && typeof data.statuses === "object" ? data.statuses : {};
  } catch {
    return {};
  }
}

export async function getFriendsPresence(env, viewerId) {
  const friends = await env.DB.prepare(`SELECT u.id, p.show_presence AS showPresence, p.visibility
    FROM friendships f
    JOIN app_users u ON u.id = CASE WHEN f.user_low = ? THEN f.user_high ELSE f.user_low END
    JOIN profiles p ON p.user_id = u.id
    WHERE (f.user_low = ? OR f.user_high = ?) AND u.status = 'active'
      AND p.visibility = 'group' AND p.show_presence = 1
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))`)
    .bind(viewerId, viewerId, viewerId, viewerId, viewerId).all();
  const allowedIds = (friends.results ?? []).map((row) => row.id);
  const statuses = await queryPresenceMap(env, allowedIds);
  const presence = {};
  for (const id of allowedIds) {
    presence[id] = statuses[id] ?? { state: "offline", activeGameIds: [] };
  }
  const activeGames = await env.DB.prepare(`SELECT g.id, g.white_user_id AS whiteId, g.black_user_id AS blackId,
    g.base_ms AS baseMs, g.increment_ms AS incrementMs, g.status, g.created_at AS createdAt
    FROM games g
    WHERE g.mode = 'human' AND g.status IN ('created', 'active')
      AND (g.white_user_id = ? OR g.black_user_id = ?)
    ORDER BY g.created_at DESC LIMIT 20`).bind(viewerId, viewerId).all();
  return { presence, activeGames: activeGames.results ?? [] };
}

async function isBlocked(env, a, b) {
  const row = await env.DB.prepare("SELECT 1 AS yes FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1")
    .bind(a, b, b, a).first();
  return Boolean(row);
}

async function userLabel(env, userId) {
  const row = await env.DB.prepare(`SELECT u.handle, p.display_name AS displayName, p.visibility
    FROM app_users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?`).bind(userId).first();
  if (!row) return "Spieler";
  return row.displayName || row.handle || "Spieler";
}

async function createChallengeInternal(env, viewer, input, now = Date.now()) {
  const validated = validateChallengeInput(input);
  if (validated.error) return json({ error: validated.error }, 400);
  const { opponentId, category, baseMs, incrementMs, requestedColor, rematchOfGameId } = validated.value;
  if (opponentId === viewer.id) return json({ error: "invalid_opponent" }, 400);

  const opponent = await env.DB.prepare(`SELECT u.id, p.visibility, p.display_name AS displayName, u.handle
    FROM app_users u JOIN profiles p ON p.user_id = u.id
    WHERE u.id = ? AND u.status = 'active'`).bind(opponentId).first();
  if (!opponent) return json({ error: "opponent_unavailable" }, 404);
  if (await isBlocked(env, viewer.id, opponentId)) return json({ error: "opponent_unavailable" }, 404);

  if (rematchOfGameId) {
    const prev = await env.DB.prepare("SELECT id, white_user_id, black_user_id, status FROM games WHERE id = ? AND mode = 'human'")
      .bind(rematchOfGameId).first();
    if (!prev || (prev.white_user_id !== viewer.id && prev.black_user_id !== viewer.id)) {
      return json({ error: "forbidden" }, 403);
    }
    const expectedOpp = prev.white_user_id === viewer.id ? prev.black_user_id : prev.white_user_id;
    if (expectedOpp !== opponentId) return json({ error: "invalid_opponent" }, 400);
    if (!["finished", "aborted"].includes(prev.status)) return json({ error: "game_not_finished" }, 409);
  } else if (opponent.visibility !== "group") {
    const friends = await env.DB.prepare("SELECT 1 AS yes FROM friendships WHERE user_low = min(?, ?) AND user_high = max(?, ?)")
      .bind(viewer.id, opponentId, viewer.id, opponentId).first();
    if (!friends) return json({ error: "opponent_unavailable" }, 404);
  }

  const recentCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM online_challenges WHERE challenger_id = ? AND created_at > ?")
    .bind(viewer.id, now - 60 * 60 * 1000).first();
  if ((recentCount?.count ?? 0) >= 30) return json({ error: "rate_limited" }, 429);

  await env.DB.prepare("UPDATE online_challenges SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?")
    .bind(now).run();

  const existing = await env.DB.prepare(`SELECT id FROM online_challenges
    WHERE status = 'pending' AND expires_at > ?
      AND ((challenger_id = ? AND opponent_id = ?) OR (challenger_id = ? AND opponent_id = ?)) LIMIT 1`)
    .bind(now, viewer.id, opponentId, opponentId, viewer.id).first();
  if (existing) return json({ error: "challenge_pending", existingId: existing.id }, 409);

  const id = crypto.randomUUID();
  const expiresAt = now + CHALLENGE_TTL_MS;
  await env.DB.prepare(`INSERT INTO online_challenges
    (id, challenger_id, opponent_id, category, base_ms, increment_ms, requested_color, status, rematch_of_game_id, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`)
    .bind(id, viewer.id, opponentId, category, baseMs, incrementMs, requestedColor, rematchOfGameId, now, expiresAt).run();

  await env.DB.prepare(`INSERT INTO notifications
    (id, user_id, type, entity_type, entity_id, payload_json, idempotency_key, created_at)
    VALUES (?, ?, 'game_challenge', 'online_challenge', ?, ?, ?, ?)
    ON CONFLICT(user_id, idempotency_key) DO NOTHING`)
    .bind(crypto.randomUUID(), opponentId, id, JSON.stringify({ category, baseMs, incrementMs, rematch: Boolean(rematchOfGameId) }), `game-challenge:${id}`, now).run();

  return json({
    challenge: {
      id,
      challengerId: viewer.id,
      opponentId,
      category,
      baseMs,
      incrementMs,
      requestedColor,
      rematchOfGameId,
      status: "pending",
      createdAt: now,
      expiresAt,
    },
  }, 201);
}

export async function handleOnlineApi(request, env, url, currentUserFn) {
  const path = url.pathname;
  const isOnline = path.startsWith("/api/v1/online/") || path === "/api/v1/presence" || path === "/api/v1/presence/ws";
  if (!isOnline) return null;
  if (request.method !== "GET" && !isOriginAllowed(request, env)) {
    return json({ error: "forbidden_origin" }, 403);
  }

  // WebSocket endpoints perform Upgrade + Origin + Better-Auth checks before calling DO.
  const wsGameMatch = path.match(/^\/api\/v1\/online\/games\/([a-zA-Z0-9_-]+)\/ws$/);
  if (wsGameMatch && request.method === "GET") {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "upgrade_required" }, 426);
    }
    if (!isOriginAllowed(request, env)) {
      return json({ error: "forbidden_origin" }, 403);
    }
    const viewer = await currentUserFn(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    if (!env.GAME_ROOMS) return json({ error: "rooms_unavailable" }, 503);

    const gameId = wsGameMatch[1];
    const game = await env.DB.prepare("SELECT id, white_user_id, black_user_id, mode, status FROM games WHERE id = ?")
      .bind(gameId).first();
    if (!game || game.mode !== "human") return json({ error: "not_found" }, 404);
    const color = game.white_user_id === viewer.id ? "w" : game.black_user_id === viewer.id ? "b" : null;
    if (!color) return json({ error: "forbidden" }, 403);

    const [whiteLabel, blackLabel] = await Promise.all([
      game.white_user_id ? userLabel(env, game.white_user_id) : "Weiß",
      game.black_user_id ? userLabel(env, game.black_user_id) : "Schwarz",
    ]);

    const roomStub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(game.id));
    const headers = new Headers();
    headers.set("upgrade", "websocket");
    headers.set("x-karo-user-id", viewer.id);
    headers.set("x-karo-color", color);
    headers.set("x-karo-white-label", encodeURIComponent(whiteLabel));
    headers.set("x-karo-black-label", encodeURIComponent(blackLabel));
    return roomStub.fetch(new Request("http://internal/internal/ws", { method: "GET", headers }));
  }

  if (path === "/api/v1/presence/ws" && request.method === "GET") {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "upgrade_required" }, 426);
    }
    if (!isOriginAllowed(request, env)) {
      return json({ error: "forbidden_origin" }, 403);
    }
    const viewer = await currentUserFn(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    if (!env.PRESENCE) return json({ error: "presence_unavailable" }, 503);
    const stub = env.PRESENCE.get(env.PRESENCE.idFromName("global"));
    const headers = new Headers();
    headers.set("upgrade", "websocket");
    headers.set("x-karo-user-id", viewer.id);
    return stub.fetch(new Request("http://internal/internal/ws", { method: "GET", headers }));
  }

  const viewer = await currentUserFn(request, env);
  if (!viewer) return json({ error: "unauthorized" }, 401);

  if (path === "/api/v1/presence" && request.method === "GET") {
    return json(await getFriendsPresence(env, viewer.id));
  }

  if (path === "/api/v1/online/challenges" && request.method === "GET") {
    const now = Date.now();
    await env.DB.prepare("UPDATE online_challenges SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?")
      .bind(now).run();
    const visibleName = (alias) => `CASE WHEN ${alias}.visibility = 'group' THEN ${alias}.display_name ELSE 'Privates Profil' END`;
    const [incoming, outgoing] = await Promise.all([
      env.DB.prepare(`SELECT c.id, c.challenger_id AS challengerId, c.opponent_id AS opponentId, c.category,
        c.base_ms AS baseMs, c.increment_ms AS incrementMs, c.requested_color AS requestedColor,
        c.status, c.game_id AS gameId, c.rematch_of_game_id AS rematchOfGameId, c.created_at AS createdAt, c.expires_at AS expiresAt,
        u.handle AS otherHandle, ${visibleName("p")} AS otherName
        FROM online_challenges c
        JOIN app_users u ON u.id = c.challenger_id
        JOIN profiles p ON p.user_id = u.id
        WHERE c.opponent_id = ? AND c.status = 'pending' AND c.expires_at > ? AND u.status = 'active'
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY c.created_at DESC LIMIT 50`).bind(viewer.id, now, viewer.id, viewer.id).all(),
      env.DB.prepare(`SELECT c.id, c.challenger_id AS challengerId, c.opponent_id AS opponentId, c.category,
        c.base_ms AS baseMs, c.increment_ms AS incrementMs, c.requested_color AS requestedColor,
        c.status, c.game_id AS gameId, c.rematch_of_game_id AS rematchOfGameId, c.created_at AS createdAt, c.expires_at AS expiresAt,
        u.handle AS otherHandle, ${visibleName("p")} AS otherName
        FROM online_challenges c
        JOIN app_users u ON u.id = c.opponent_id
        JOIN profiles p ON p.user_id = u.id
        WHERE c.challenger_id = ? AND c.status = 'pending' AND c.expires_at > ? AND u.status = 'active'
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY c.created_at DESC LIMIT 50`).bind(viewer.id, now, viewer.id, viewer.id).all(),
    ]);
    return json({ incoming: incoming.results ?? [], outgoing: outgoing.results ?? [] });
  }

  if (path === "/api/v1/online/challenges" && request.method === "POST") {
    const input = await readJsonBody(request);
    if (!input) return json({ error: "invalid_request" }, 400);
    return createChallengeInternal(env, viewer, input, Date.now());
  }

  const respondMatch = path.match(/^\/api\/v1\/online\/challenges\/([a-zA-Z0-9_-]+)\/respond$/);
  if (respondMatch && request.method === "POST") {
    const input = await readJsonBody(request);
    const action = input?.action;
    if (!["accept", "decline", "cancel"].includes(action)) return json({ error: "invalid_action" }, 400);

    const now = Date.now();
    const challenge = await env.DB.prepare("SELECT * FROM online_challenges WHERE id = ?").bind(respondMatch[1]).first();
    if (!challenge) return json({ error: "not_found" }, 404);
    if ((action === "accept" || action === "decline") && challenge.opponent_id !== viewer.id) {
      return json({ error: "forbidden" }, 403);
    }
    if (action === "cancel" && challenge.challenger_id !== viewer.id) {
      return json({ error: "forbidden" }, 403);
    }
    if (challenge.status !== "pending" || challenge.expires_at <= now) {
      if (challenge.status === "pending" && challenge.expires_at <= now) {
        await env.DB.prepare("UPDATE online_challenges SET status = 'expired' WHERE id = ? AND status = 'pending'").bind(challenge.id).run();
      }
      return json({ error: "stale_challenge" }, 409);
    }

    if (action === "decline" || action === "cancel") {
      const nextStatus = action === "decline" ? "declined" : "cancelled";
      const updated = await env.DB.prepare("UPDATE online_challenges SET status = ?, responded_at = ? WHERE id = ? AND status = 'pending'")
        .bind(nextStatus, now, challenge.id).run();
      if ((updated.meta?.changes ?? 0) !== 1) return json({ error: "stale_challenge" }, 409);
      return json({ ok: true, status: nextStatus });
    }

    // action === "accept"
    if (await isBlocked(env, challenge.challenger_id, challenge.opponent_id)) {
      return json({ error: "opponent_unavailable" }, 409);
    }
    const challengerActive = await env.DB.prepare("SELECT id FROM app_users WHERE id = ? AND status = 'active'")
      .bind(challenge.challenger_id).first();
    if (!challengerActive) return json({ error: "opponent_unavailable" }, 409);
    if (!env.GAME_ROOMS) return json({ error: "rooms_unavailable" }, 503);

    const gameId = crypto.randomUUID();
    const { whiteId, blackId } = assignColors(challenge.challenger_id, challenge.opponent_id, challenge.requested_color);
    const pool = classifyTimeControl(challenge.base_ms, challenge.increment_ms);

    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO games
        (id, white_user_id, black_user_id, mode, base_ms, increment_ms, initial_fen, final_fen, room_id, status, rating_pool, started_at, created_at, room_sequence)
        SELECT ?, ?, ?, 'human', ?, ?, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
               'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ?, 'active', ?, ?, ?, -1
        WHERE EXISTS (SELECT 1 FROM online_challenges WHERE id = ? AND opponent_id = ? AND status = 'pending' AND expires_at > ?)`)
        .bind(gameId, whiteId, blackId, challenge.base_ms, challenge.increment_ms, gameId, pool, now, now, challenge.id, viewer.id, now),
      env.DB.prepare(`UPDATE online_challenges SET status = 'accepted', game_id = ?, responded_at = ?
        WHERE id = ? AND opponent_id = ? AND status = 'pending' AND expires_at > ?
          AND EXISTS (SELECT 1 FROM games WHERE id = ?)`)
        .bind(gameId, now, challenge.id, viewer.id, now, gameId),
    ]);
    if ((results[0]?.meta?.changes ?? 0) !== 1 || (results[1]?.meta?.changes ?? 0) !== 1) {
      return json({ error: "stale_challenge" }, 409);
    }

    const [whiteLabel, blackLabel] = await Promise.all([
      userLabel(env, whiteId),
      userLabel(env, blackId),
    ]);
    const roomStub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(gameId));
    let initRes;
    try {
      initRes = await roomStub.fetch(new Request("http://internal/internal/initialize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          gameId,
          whiteId,
          blackId,
          baseMs: challenge.base_ms,
          incrementMs: challenge.increment_ms,
          now,
          whiteLabel,
          blackLabel,
        }),
      }));
    } catch {
      await env.DB.prepare("UPDATE games SET status = 'invalid' WHERE id = ?").bind(gameId).run();
      return json({ error: "room_init_failed" }, 503);
    }
    if (!initRes.ok) {
      await env.DB.prepare("UPDATE games SET status = 'invalid' WHERE id = ?").bind(gameId).run();
      return json({ error: "room_init_failed" }, 503);
    }

    await env.DB.prepare(`INSERT INTO notifications
      (id, user_id, type, entity_type, entity_id, payload_json, idempotency_key, created_at)
      VALUES (?, ?, 'game_started', 'game', ?, ?, ?, ?)
      ON CONFLICT(user_id, idempotency_key) DO NOTHING`)
      .bind(crypto.randomUUID(), challenge.challenger_id, gameId, JSON.stringify({ gameId }), `game-started:${gameId}`, now).run();

    return json({
      ok: true,
      status: "accepted",
      gameId,
      yourColor: whiteId === viewer.id ? "w" : "b",
    });
  }

  if (path === "/api/v1/online/games" && request.method === "GET") {
    const rows = await env.DB.prepare(`SELECT g.id, g.white_user_id AS whiteId, g.black_user_id AS blackId,
      g.base_ms AS baseMs, g.increment_ms AS incrementMs, g.initial_fen AS initialFen, g.final_fen AS finalFen,
      g.status, g.result, g.termination, g.started_at AS startedAt, g.ended_at AS endedAt, g.created_at AS createdAt,
      g.room_sequence AS sequence, g.pgn_text AS pgn,
      wp.display_name AS whiteName, wu.handle AS whiteHandle,
      bp.display_name AS blackName, bu.handle AS blackHandle
      FROM games g
      LEFT JOIN app_users wu ON wu.id = g.white_user_id
      LEFT JOIN profiles wp ON wp.user_id = g.white_user_id
      LEFT JOIN app_users bu ON bu.id = g.black_user_id
      LEFT JOIN profiles bp ON bp.user_id = g.black_user_id
      WHERE g.mode = 'human' AND (g.white_user_id = ? OR g.black_user_id = ?)
      ORDER BY CASE WHEN g.status IN ('created', 'active') THEN 0 ELSE 1 END, g.created_at DESC
      LIMIT 30`).bind(viewer.id, viewer.id).all();
    const games = (rows.results ?? []).map((g) => ({
      id: g.id,
      yourColor: g.whiteId === viewer.id ? "w" : "b",
      white: { id: g.whiteId, label: g.whiteName || g.whiteHandle || "Weiß" },
      black: { id: g.blackId, label: g.blackName || g.blackHandle || "Schwarz" },
      baseMs: g.baseMs,
      incrementMs: g.incrementMs,
      fen: g.finalFen || g.initialFen,
      status: g.status,
      result: g.result,
      termination: g.termination,
      sequence: g.sequence,
      createdAt: g.createdAt,
      endedAt: g.endedAt,
      pgn: g.pgn ?? "",
    }));
    return json({ games });
  }

  const gameRematchMatch = path.match(/^\/api\/v1\/online\/games\/([a-zA-Z0-9_-]+)\/rematch$/);
  if (gameRematchMatch && request.method === "POST") {
    const prev = await env.DB.prepare("SELECT * FROM games WHERE id = ? AND mode = 'human'").bind(gameRematchMatch[1]).first();
    if (!prev) return json({ error: "not_found" }, 404);
    if (prev.white_user_id !== viewer.id && prev.black_user_id !== viewer.id) return json({ error: "forbidden" }, 403);
    if (!["finished", "aborted"].includes(prev.status)) return json({ error: "game_not_finished" }, 409);
    const opponentId = prev.white_user_id === viewer.id ? prev.black_user_id : prev.white_user_id;
    if (!opponentId) return json({ error: "opponent_unavailable" }, 404);
    // Swap colors on rematch.
    const requestedColor = prev.white_user_id === viewer.id ? "b" : "w";
    const category = classifyTimeControl(prev.base_ms, prev.increment_ms);
    return createChallengeInternal(env, viewer, {
      opponentId,
      category,
      baseMs: prev.base_ms,
      incrementMs: prev.increment_ms,
      requestedColor,
      rematchOfGameId: prev.id,
    }, Date.now());
  }

  const gamePgnMatch = path.match(/^\/api\/v1\/online\/games\/([a-zA-Z0-9_-]+)\/pgn$/);
  if (gamePgnMatch && request.method === "GET") {
    const game = await env.DB.prepare("SELECT id, white_user_id, black_user_id, mode, pgn_text FROM games WHERE id = ?")
      .bind(gamePgnMatch[1]).first();
    if (!game || game.mode !== "human") return json({ error: "not_found" }, 404);
    if (game.white_user_id !== viewer.id && game.black_user_id !== viewer.id) return json({ error: "forbidden" }, 403);

    let pgn = game.pgn_text || "";
    if (env.GAME_ROOMS) {
      try {
        const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(game.id));
        const res = await stub.fetch(new Request("http://internal/internal/state", {
          headers: { "x-karo-user-id": viewer.id },
        }));
        if (res.ok) {
          const snap = await res.json();
          if (snap?.pgn) pgn = snap.pgn;
        }
      } catch {}
    }
    return new Response(pgn, {
      status: 200,
      headers: {
        "content-type": "application/x-chess-pgn; charset=utf-8",
        "content-disposition": `attachment; filename="karo-game-${game.id}.pgn"`,
        "cache-control": "no-store",
      },
    });
  }

  const gameStateMatch = path.match(/^\/api\/v1\/online\/games\/([a-zA-Z0-9_-]+)$/);
  if (gameStateMatch && request.method === "GET") {
    const game = await env.DB.prepare("SELECT * FROM games WHERE id = ? AND mode = 'human'")
      .bind(gameStateMatch[1]).first();
    if (!game) return json({ error: "not_found" }, 404);
    const viewerColor = game.white_user_id === viewer.id ? "w" : game.black_user_id === viewer.id ? "b" : null;
    if (!viewerColor) return json({ error: "forbidden" }, 403);

    if (env.GAME_ROOMS) {
      try {
        const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(game.id));
        const res = await stub.fetch(new Request("http://internal/internal/state", {
          headers: { "x-karo-user-id": viewer.id },
        }));
        if (res.ok) return json(await res.json());
      } catch {}
    }

    const [whiteLabel, blackLabel] = await Promise.all([
      game.white_user_id ? userLabel(env, game.white_user_id) : "Weiß",
      game.black_user_id ? userLabel(env, game.black_user_id) : "Schwarz",
    ]);
    return json({
      type: "snapshot",
      gameId: game.id,
      sequence: game.room_sequence ?? 0,
      initialFen: game.initial_fen,
      fen: game.final_fen || game.initial_fen,
      turn: (game.final_fen || game.initial_fen).split(" ")[1] || "w",
      baseMs: game.base_ms,
      incrementMs: game.increment_ms,
      remaining: { w: game.base_ms, b: game.base_ms },
      since: game.ended_at ?? game.started_at ?? game.created_at,
      serverNow: Date.now(),
      moves: [],
      events: [],
      drawOffer: null,
      result: game.status === "finished"
        ? { reason: game.termination ?? "finished", winner: game.result === "white_win" ? "w" : game.result === "black_win" ? "b" : null }
        : game.status === "aborted"
          ? { reason: "aborted", winner: null }
          : null,
      yourColor: viewerColor,
      white: { id: game.white_user_id, label: whiteLabel },
      black: { id: game.black_user_id, label: blackLabel },
      connected: { w: false, b: false },
      pgn: game.pgn_text ?? "",
      createdAt: game.created_at,
    });
  }

  return json({ error: "not_found" }, 404);
}
