import { createAuth, createInvite, createBootstrapInvite, getCurrentAppUser, changeAccountStatus, updateOwnProfile, sha256 } from "./auth.mjs";
import { handleOnlineApi, getFriendsPresence } from "./online-api.mjs";
import { handleAiApi } from "./ai-core.mjs";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

async function bodyJson(request) {
  try {
    const length = Number(request.headers.get("content-length"));
    if (Number.isFinite(length) && length > 16_384) return null;
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > 16_384) return null;
    return JSON.parse(text);
  } catch { return null; }
}

function safeText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : null;
}

async function currentUser(request, env) {
  try { return await getCurrentAppUser(request, env); } catch { return null; }
}

async function audit(env, actorId, eventType, subjectType, subjectId, metadata = {}) {
  await env.DB.prepare(`INSERT INTO audit_events (id, actor_id, event_type, subject_type, subject_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), actorId, eventType, subjectType, subjectId, JSON.stringify(metadata), Date.now()).run();
}

function equalSecret(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string" || actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < actual.length; i++) mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return mismatch === 0;
}

function originAllowed(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  return String(env.AUTH_ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim()).includes(origin);
}

async function bootstrapStatus(env) {
  const state = await env.DB.prepare("SELECT consumed_at FROM admin_bootstrap_state WHERE singleton = 1").first();
  const expiresAt = Number(env.ADMIN_BOOTSTRAP_EXPIRES_AT);
  return Boolean(env.ADMIN_BOOTSTRAP_TOKEN && env.ADMIN_BOOTSTRAP_TOKEN.length >= 32 &&
    Number.isFinite(expiresAt) && expiresAt > Date.now() && state && state.consumed_at == null &&
    !(await env.DB.prepare("SELECT 1 AS yes FROM app_users WHERE role = 'admin' LIMIT 1").first()));
}

async function adminUser(request, env) {
  const user = await currentUser(request, env);
  return user?.role === "admin" ? user : null;
}

async function handleAppApi(request, env, url) {
  if (request.method !== "GET" && url.pathname.startsWith("/api/v1/") && !originAllowed(request, env)) {
    return json({ error: "forbidden_origin" }, 403);
  }
  const onlineResponse = await handleOnlineApi(request, env, url, currentUser);
  if (onlineResponse) return onlineResponse;
  if (url.pathname === "/api/v1/me" && request.method === "GET") {
    const user = await currentUser(request, env);
    return user ? json({ user }) : json({ error: "unauthorized" }, 401);
  }

  if (url.pathname === "/api/v1/me/profile" && request.method === "PATCH") {
    const user = await currentUser(request, env);
    if (!user) return json({ error: "unauthorized" }, 401);
    const input = await bodyJson(request);
    if (!input || typeof input !== "object") return json({ error: "invalid_request" }, 400);
    const displayName = safeText(input.displayName, 80);
    const bio = safeText(input.bio, 500);
    const visibility = input.visibility;
    const showPresence = input.showPresence;
    const avatarKey = input.avatarKey === undefined ? undefined : input.avatarKey;
    const preferredModes = input.preferredModes === undefined ? undefined : input.preferredModes;
    const allowedModes = ["bullet", "blitz", "rapid", "classical", "daily"];
    if (!displayName || displayName.length < 1 || typeof bio !== "string" ||
        !["group", "hidden"].includes(visibility) || typeof showPresence !== "boolean" ||
        (avatarKey !== undefined && !["♞", "♟", "♜", "♝", "♛", "♚"].includes(avatarKey)) ||
        (preferredModes !== undefined && (!Array.isArray(preferredModes) || preferredModes.length > allowedModes.length || new Set(preferredModes).size !== preferredModes.length || preferredModes.some(mode => !allowedModes.includes(mode))))) {
      return json({ error: "invalid_profile" }, 400);
    }
    try {
      if (!await updateOwnProfile(env, user.id, { displayName, bio, visibility, showPresence, ...(avatarKey === undefined ? {} : { avatarKey }), ...(preferredModes === undefined ? {} : { preferredModes }) })) return json({ error: "unauthorized" }, 401);
      return json({ user: await currentUser(request, env) });
    } catch { return json({ error: "profile_update_failed" }, 503); }
  }

  if (url.pathname === "/api/v1/users" && request.method === "GET") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    const query = safeText(url.searchParams.get("query"), 80);
    if (!query || query.length < 2) return json({ users: [] });
    try {
      const like = `%${query.replace(/[\\%_]/g, "\\$&").toLowerCase()}%`;
      const rows = await env.DB.prepare(`SELECT u.id, u.handle, p.display_name AS displayName, p.avatar_key AS avatarKey
        FROM app_users u JOIN profiles p ON p.user_id = u.id
        WHERE u.status = 'active' AND p.visibility = 'group' AND u.id <> ?
          AND (lower(u.id) LIKE ? ESCAPE '\\' OR lower(u.handle) LIKE ? ESCAPE '\\' OR lower(p.display_name) LIKE ? ESCAPE '\\')
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY p.display_name COLLATE NOCASE LIMIT 20`).bind(viewer.id, like, like, like, viewer.id, viewer.id).all();
      return json({ users: rows.results ?? [] });
    } catch { return json({ error: "user_search_failed" }, 503); }
  }

  const publicProfileMatch = url.pathname.match(/^\/api\/v1\/users\/([a-zA-Z0-9_-]+)$/);
  if (publicProfileMatch && request.method === "GET") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    const targetId = publicProfileMatch[1];
    try {
      const target = await env.DB.prepare(`SELECT u.id,u.handle,u.status,u.created_at AS joinedAt,p.display_name AS displayName,
        p.avatar_key AS avatarKey,p.bio,p.visibility,p.show_presence AS showPresence,p.preferred_modes_json AS preferredModesJson
        FROM app_users u JOIN profiles p ON p.user_id=u.id WHERE u.id=? AND u.status='active'
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))`)
        .bind(targetId, viewer.id, viewer.id).first();
      if (!target || (target.id !== viewer.id && target.visibility !== "group")) return json({ error: "not_found" }, 404);
      const [ratings, stats] = await Promise.all([
        env.DB.prepare("SELECT pool_key AS pool,rating,deviation,provisional,games_count AS games FROM rating_pools WHERE user_id=? ORDER BY pool_key").bind(target.id).all(),
        env.DB.prepare(`SELECT COUNT(*) AS games,
          SUM(CASE WHEN (white_user_id=? AND result='white_win') OR (black_user_id=? AND result='black_win') THEN 1 ELSE 0 END) AS wins,
          SUM(CASE WHEN result='draw' THEN 1 ELSE 0 END) AS draws,
          SUM(CASE WHEN (white_user_id=? AND result='black_win') OR (black_user_id=? AND result='white_win') THEN 1 ELSE 0 END) AS losses
          FROM games WHERE mode='human' AND status='finished' AND (white_user_id=? OR black_user_id=?)
            AND (?=? OR EXISTS(SELECT 1 FROM game_shares s WHERE s.game_id=games.id AND s.scope='invited_group' AND s.revoked_at IS NULL))`).bind(target.id,target.id,target.id,target.id,target.id,target.id,target.id,viewer.id).first(),
      ]);
      const ratingMap = Object.fromEntries((ratings.results ?? []).map(r => [r.pool, { rating:r.rating,deviation:r.deviation,provisional:Boolean(r.provisional),games:r.games }]));
      let preferredModes=[];try{preferredModes=JSON.parse(target.preferredModesJson)||[];}catch{}
      return json({ profile: { id:target.id,handle:target.handle,displayName:target.displayName,avatarKey:target.avatarKey,bio:target.bio,joinedAt:target.joinedAt,showPresence:Boolean(target.showPresence),preferredModes,ratings:Object.fromEntries(["bullet","blitz","rapid","classical"].map(k=>[k,ratingMap[k]??null])),stats:{games:stats?.games??0,wins:stats?.wins??0,losses:stats?.losses??0,draws:stats?.draws??0} } });
    } catch { return json({ error: "profile_unavailable" }, 503); }
  }

  if (url.pathname === "/api/v1/social" && request.method === "GET") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    try {
      const visible = `CASE WHEN p.visibility='group' THEN p.display_name ELSE 'Privates Profil' END`;
      const [friends, incoming, outgoing, blocked, recent] = await Promise.all([
        env.DB.prepare(`SELECT u.id,u.handle,${visible} AS displayName,CASE WHEN p.visibility='group' THEN p.avatar_key ELSE NULL END AS avatarKey
          FROM friendships f JOIN app_users u ON u.id=CASE WHEN f.user_low=? THEN f.user_high ELSE f.user_low END
          JOIN profiles p ON p.user_id=u.id WHERE (f.user_low=? OR f.user_high=?) AND u.status='active'
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
          ORDER BY p.display_name COLLATE NOCASE`).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id).all(),
        env.DB.prepare(`SELECT r.id,r.created_at AS createdAt,u.id AS userId,u.handle,${visible} AS displayName
          FROM friendship_requests r JOIN app_users u ON u.id=r.requester_id JOIN profiles p ON p.user_id=u.id
          WHERE r.addressee_id=? AND r.status='pending' AND u.status='active'
            AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?)) ORDER BY r.created_at DESC`).bind(viewer.id,viewer.id,viewer.id).all(),
        env.DB.prepare(`SELECT r.id,r.created_at AS createdAt,u.id AS userId,u.handle,${visible} AS displayName
          FROM friendship_requests r JOIN app_users u ON u.id=r.addressee_id JOIN profiles p ON p.user_id=u.id
          WHERE r.requester_id=? AND r.status='pending' AND u.status='active'
            AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?)) ORDER BY r.created_at DESC`).bind(viewer.id,viewer.id,viewer.id).all(),
        env.DB.prepare(`SELECT u.id,u.handle,CASE WHEN p.visibility='group' THEN p.display_name ELSE 'Privates Profil' END AS displayName
          FROM blocks b JOIN app_users u ON u.id=b.blocked_id JOIN profiles p ON p.user_id=u.id WHERE b.blocker_id=? AND u.status='active' ORDER BY b.created_at DESC`).bind(viewer.id).all(),
        env.DB.prepare(`SELECT DISTINCT u.id,u.handle,p.display_name AS displayName,MAX(g.ended_at) AS playedAt FROM games g
          JOIN app_users u ON u.id=CASE WHEN g.white_user_id=? THEN g.black_user_id ELSE g.white_user_id END JOIN profiles p ON p.user_id=u.id
          WHERE g.mode='human' AND g.status='finished' AND (g.white_user_id=? OR g.black_user_id=?) AND u.status='active' AND p.visibility='group'
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
          GROUP BY u.id ORDER BY playedAt DESC LIMIT 20`).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id).all(),
      ]);
      let presence = {}, activeGames = [];
      try { ({ presence, activeGames } = await getFriendsPresence(env, viewer.id)); } catch {}
      return json({ friends:friends.results??[],incoming:incoming.results??[],outgoing:outgoing.results??[],blocked:blocked.results??[],recent:recent.results??[],presence,activeGames });
    } catch { return json({ error: "social_unavailable" }, 503); }
  }

  if (url.pathname === "/api/v1/notifications" && request.method === "GET") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    try {
      const rows = await env.DB.prepare("SELECT id,type,entity_type AS entityType,entity_id AS entityId,created_at AS createdAt,read_at AS readAt FROM notifications WHERE user_id=? AND (expires_at IS NULL OR expires_at>?) ORDER BY created_at DESC LIMIT 100").bind(viewer.id, Date.now()).all();
      return json({ notifications: rows.results ?? [] });
    } catch { return json({ error: "notifications_unavailable" }, 503); }
  }
  if (url.pathname === "/api/v1/notifications/read-all" && request.method === "POST") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    try { await env.DB.prepare("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE user_id=? AND read_at IS NULL").bind(Date.now(), viewer.id).run(); return json({ ok: true }); }
    catch { return json({ error: "notifications_update_failed" }, 503); }
  }
  if (url.pathname === "/api/v1/notifications" && request.method === "DELETE") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    try { const result = await env.DB.prepare("DELETE FROM notifications WHERE user_id=?").bind(viewer.id).run(); return json({ ok: true, deleted: result.meta?.changes ?? 0 }); }
    catch { return json({ error: "notifications_delete_failed" }, 503); }
  }
  const noticeMatch = url.pathname.match(/^\/api\/v1\/notifications\/([a-f0-9-]+)$/i);
  if (noticeMatch && request.method === "PATCH") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    const input = await bodyJson(request);
    if (input?.action !== "read") return json({ error: "invalid_action" }, 400);
    try {
      const result = await env.DB.prepare("UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?").bind(Date.now(), noticeMatch[1], viewer.id).run();
      if (!(result.meta?.changes ?? 0)) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    } catch { return json({ error: "notification_update_failed" }, 503); }
  }
  if (noticeMatch && request.method === "DELETE") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    try { const result = await env.DB.prepare("DELETE FROM notifications WHERE id=? AND user_id=?").bind(noticeMatch[1], viewer.id).run(); if (!(result.meta?.changes ?? 0)) return json({ error: "not_found" }, 404); return json({ ok: true }); }
    catch { return json({ error: "notification_delete_failed" }, 503); }
  }

  if (url.pathname === "/api/v1/friend-requests" && request.method === "POST") {
    const viewer = await currentUser(request, env);
    if (!viewer) return json({ error: "unauthorized" }, 401);
    const input = await bodyJson(request), target = safeText(input?.userId, 80);
    if (!target || target === viewer.id) return json({ error: "invalid_target" }, 400);
    try {
      const other = await env.DB.prepare(`SELECT u.id FROM app_users u JOIN profiles p ON p.user_id=u.id WHERE u.id=? AND u.status='active' AND p.visibility='group'
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))`).bind(target,viewer.id,viewer.id).first();
      if (!other) return json({ error: "target_unavailable" }, 404);
      const friend = await env.DB.prepare("SELECT 1 AS yes FROM friendships WHERE user_low=min(?,?) AND user_high=max(?,?)").bind(viewer.id,target,viewer.id,target).first();
      if (friend) return json({ error: "already_friends" }, 409);
      const recentRequests=await env.DB.prepare("SELECT COUNT(*) AS count FROM friendship_requests WHERE requester_id=? AND created_at>? ").bind(viewer.id,Date.now()-60*60*1000).first();
      if((recentRequests?.count??0)>=30)return json({error:"request_limit"},429);
      const existing = await env.DB.prepare("SELECT id,requester_id,status FROM friendship_requests WHERE status='pending' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)) LIMIT 1").bind(viewer.id,target,target,viewer.id).first();
      if (existing) return existing.requester_id===viewer.id ? json({request:{id:existing.id,status:"pending"}}) : json({error:"incoming_request_pending"},409);
      const now=Date.now(),id=crypto.randomUUID();
      const result=await env.DB.prepare(`INSERT INTO friendship_requests(id,requester_id,addressee_id,status,created_at,updated_at)
        SELECT ?,?,?, 'pending',?,? WHERE EXISTS(SELECT 1 FROM app_users WHERE id=? AND status='active') AND EXISTS(SELECT 1 FROM app_users WHERE id=? AND status='active')
        AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?))
        AND NOT EXISTS(SELECT 1 FROM friendships WHERE user_low=min(?,?) AND user_high=max(?,?))`).bind(id,viewer.id,target,now,now,viewer.id,target,viewer.id,target,target,viewer.id,viewer.id,target,viewer.id,target).run();
      if ((result.meta?.changes??0)!==1) return json({error:"request_conflict"},409);
      await env.DB.prepare("INSERT INTO notifications(id,user_id,type,entity_type,entity_id,payload_json,idempotency_key,created_at) VALUES(?,?,'friend_request','friendship_request',?,'{}',?,?) ON CONFLICT(user_id,idempotency_key) DO NOTHING").bind(crypto.randomUUID(),target,id,`friend-request:${id}`,now).run();
      return json({request:{id,status:"pending"}},201);
    } catch { return json({ error: "request_failed" }, 409); }
  }

  const requestMatch=url.pathname.match(/^\/api\/v1\/friend-requests\/([a-f0-9-]+)$/i);
  if(requestMatch&&request.method==="PATCH"){
    const viewer=await currentUser(request,env);if(!viewer)return json({error:"unauthorized"},401);
    const action=(await bodyJson(request))?.action;if(!["accept","decline","cancel"].includes(action))return json({error:"invalid_action"},400);
    try{const row=await env.DB.prepare("SELECT id,requester_id,addressee_id,status FROM friendship_requests WHERE id=?").bind(requestMatch[1]).first();if(!row)return json({error:"not_found"},404);
      if((action==="accept"||action==="decline")&&row.addressee_id!==viewer.id||action==="cancel"&&row.requester_id!==viewer.id)return json({error:"forbidden"},403);
      const next=action==="accept"?"accepted":action==="decline"?"declined":"cancelled";
      if(row.status===next)return json({ok:true,status:next});if(row.status!=="pending")return json({error:"stale_request"},409);
      if(action==="accept"){
        const now=Date.now(),low=row.requester_id<row.addressee_id?row.requester_id:row.addressee_id,high=row.requester_id<row.addressee_id?row.addressee_id:row.requester_id;
        const result=await env.DB.batch([env.DB.prepare("UPDATE friendship_requests SET status='accepted',updated_at=? WHERE id=? AND addressee_id=? AND status='pending' AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)) AND EXISTS(SELECT 1 FROM app_users WHERE id=? AND status='active') AND EXISTS(SELECT 1 FROM app_users WHERE id=? AND status='active')").bind(now,row.id,viewer.id,row.requester_id,row.addressee_id,row.addressee_id,row.requester_id,row.requester_id,row.addressee_id),env.DB.prepare("INSERT INTO friendships(user_low,user_high,created_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM friendship_requests WHERE id=? AND status='accepted') ON CONFLICT(user_low,user_high) DO NOTHING").bind(low,high,now,row.id)]);
        if((result[0]?.meta?.changes??0)!==1)return json({error:"stale_request"},409);
      }else{const result=await env.DB.prepare("UPDATE friendship_requests SET status=?,updated_at=? WHERE id=? AND status='pending'").bind(next,Date.now(),row.id).run();if((result.meta?.changes??0)!==1)return json({error:"stale_request"},409);}
      return json({ok:true,status:next});
    }catch{return json({error:"request_failed"},503);}
  }

  const friendMatch=url.pathname.match(/^\/api\/v1\/friends\/([a-zA-Z0-9_-]+)$/);
  if(friendMatch&&request.method==="DELETE"){
    const viewer=await currentUser(request,env);if(!viewer)return json({error:"unauthorized"},401);const target=friendMatch[1];if(target===viewer.id)return json({error:"invalid_target"},400);
    try{await env.DB.prepare("DELETE FROM friendships WHERE user_low=min(?,?) AND user_high=max(?,?)").bind(viewer.id,target,viewer.id,target).run();return json({ok:true});}catch{return json({error:"friend_remove_failed"},503);}
  }

  const blockMatch=url.pathname.match(/^\/api\/v1\/blocks\/([a-zA-Z0-9_-]+)$/);
  if(blockMatch&&(request.method==="PUT"||request.method==="DELETE")){
    const viewer=await currentUser(request,env);if(!viewer)return json({error:"unauthorized"},401);const target=blockMatch[1];if(target===viewer.id)return json({error:"invalid_target"},400);
    try{const exists=await env.DB.prepare("SELECT id FROM app_users WHERE id=? AND status='active'").bind(target).first();if(!exists)return json({error:"target_unavailable"},404);if(request.method==="PUT"){
      const now=Date.now();await env.DB.batch([env.DB.prepare("INSERT INTO blocks(blocker_id,blocked_id,created_at) VALUES(?,?,?) ON CONFLICT(blocker_id,blocked_id) DO NOTHING").bind(viewer.id,target,now),env.DB.prepare("DELETE FROM friendships WHERE user_low=min(?,?) AND user_high=max(?,?)").bind(viewer.id,target,viewer.id,target),env.DB.prepare("UPDATE friendship_requests SET status='declined',updated_at=? WHERE status='pending' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(now,viewer.id,target,target,viewer.id)]);return json({ok:true});
    }await env.DB.prepare("DELETE FROM blocks WHERE blocker_id=? AND blocked_id=?").bind(viewer.id,target).run();return json({ok:true});}catch{return json({error:"block_update_failed"},503);}
  }

  if (url.pathname === "/api/v1/admin/first-invite-status" && request.method === "GET") {
    const expiresAt = Number(env.ADMIN_BOOTSTRAP_EXPIRES_AT);
    const state = await env.DB.prepare("SELECT consumed_at, bootstrap_invite_id FROM admin_bootstrap_state WHERE singleton = 1").first();
    const hasAdmin = await env.DB.prepare("SELECT 1 AS yes FROM app_users WHERE role = 'admin' LIMIT 1").first();
    const available = Boolean(env.ADMIN_BOOTSTRAP_TOKEN && env.ADMIN_BOOTSTRAP_TOKEN.length >= 32 && Number.isFinite(expiresAt) && expiresAt > Date.now() && state && state.consumed_at == null && !state.bootstrap_invite_id && !hasAdmin);
    return json({ available });
  }

  if (url.pathname === "/api/v1/admin/first-invite" && request.method === "POST") {
    const input = await bodyJson(request);
    const email = safeText(input?.email, 254)?.toLowerCase();
    const days = Number(input?.expiresInDays);
    if (!equalSecret(input?.bootstrapToken, env.ADMIN_BOOTSTRAP_TOKEN)) return json({ error: "bootstrap_unavailable" }, 403);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !Number.isInteger(days) || days < 1 || days > 30) return json({ error: "invalid_invite" }, 400);
    try {
      const result = await createBootstrapInvite(env, { email, expiresAt: Date.now() + days * 86_400_000 });
      return json(result, 201);
    } catch { return json({ error: "bootstrap_unavailable" }, 409); }
  }

  if (url.pathname === "/api/v1/admin/bootstrap-status" && request.method === "GET") {
    const user = await currentUser(request, env);
    if (!user) return json({ error: "unauthorized" }, 401);
    return json({ available: await bootstrapStatus(env) });
  }

  if (url.pathname === "/api/v1/admin/bootstrap" && request.method === "POST") {
    const user = await currentUser(request, env);
    if (!user) return json({ error: "unauthorized" }, 401);
    if (!await bootstrapStatus(env)) return json({ error: "bootstrap_unavailable" }, 409);
    const input = await bodyJson(request);
    if (!equalSecret(input?.token, env.ADMIN_BOOTSTRAP_TOKEN)) return json({ error: "bootstrap_unavailable" }, 403);
    const now = Date.now();
    try {
      const results = await env.DB.batch([
        env.DB.prepare(`UPDATE admin_bootstrap_state SET consumed_at = ?, consumed_by = ?
        WHERE singleton = 1 AND consumed_at IS NULL AND ? < ?
        AND NOT EXISTS (SELECT 1 FROM app_users WHERE role = 'admin')`)
          .bind(now, user.id, now, Number(env.ADMIN_BOOTSTRAP_EXPIRES_AT)),
        env.DB.prepare(`UPDATE app_users SET role = 'admin', updated_at = ? WHERE id = ? AND role = 'member' AND status = 'active'
          AND EXISTS (SELECT 1 FROM admin_bootstrap_state WHERE singleton = 1 AND consumed_by = ? AND consumed_at = ?)`)
          .bind(now, user.id, user.id, now),
        env.DB.prepare(`INSERT INTO audit_events (id, actor_id, event_type, subject_type, subject_id, metadata_json, created_at)
          SELECT ?, ?, 'admin.bootstrap.completed', 'app_user', ?, '{}', ?
          WHERE changes() = 1 AND EXISTS (SELECT 1 FROM app_users WHERE id = ? AND role = 'admin')`)
          .bind(crypto.randomUUID(), user.id, user.id, now, user.id),
      ]);
      if ((results[0]?.meta?.changes ?? 0) !== 1 || (results[1]?.meta?.changes ?? 0) !== 1) return json({ error: "bootstrap_unavailable" }, 409);
      return json({ ok: true });
    } catch { return json({ error: "bootstrap_failed" }, 503); }
  }

  if (!url.pathname.startsWith("/api/v1/admin/")) return null;
  const actor = await adminUser(request, env);
  if (!actor) {
    const user = await currentUser(request, env);
    return user ? json({ error: "forbidden" }, 403) : json({ error: "unauthorized" }, 401);
  }

  if (url.pathname === "/api/v1/admin/invites" && request.method === "GET") {
    try {
      const rows = await env.DB.prepare(`SELECT id, created_at AS createdAt, expires_at AS expiresAt, revoked_at AS revokedAt,
        uses, max_uses AS maxUses, created_by AS createdBy, CASE WHEN intended_email_hash IS NULL THEN 0 ELSE 1 END AS emailBound
        FROM invites ORDER BY created_at DESC LIMIT 100`).all();
      return json({ invites: rows.results ?? [] });
    } catch { return json({ error: "request_failed" }, 503); }
  }

  if (url.pathname === "/api/v1/admin/invites" && request.method === "POST") {
    const input = await bodyJson(request);
    const email = safeText(input?.email, 254)?.toLowerCase();
    const days = Number(input?.expiresInDays);
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !Number.isInteger(days) || days < 1 || days > 30) {
      return json({ error: "invalid_invite" }, 400);
    }
    try {
      const token = await createInvite(env, { email, createdBy: actor.id, expiresAt: Date.now() + days * 86_400_000 });
      const invite = await env.DB.prepare("SELECT id, expires_at AS expiresAt FROM invites WHERE token_hash = ?")
        .bind(await sha256(token)).first();
      await audit(env, actor.id, "invite.created", "invite", invite?.id ?? null);
      return json({ id: invite?.id ?? null, token, expiresAt: invite?.expiresAt ?? null }, 201);
    } catch { return json({ error: "invite_create_failed" }, 503); }
  }

  const revokeMatch = url.pathname.match(/^\/api\/v1\/admin\/invites\/([a-f0-9-]+)\/revoke$/i);
  if (revokeMatch && request.method === "POST") {
    try {
      const changed = await env.DB.prepare("UPDATE invites SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL AND uses = 0 RETURNING id")
        .bind(Date.now(), revokeMatch[1]).first();
      if (!changed) return json({ error: "invite_not_revocable" }, 409);
      await audit(env, actor.id, "invite.revoked", "invite", changed.id);
      return json({ ok: true });
    } catch { return json({ error: "invite_revoke_failed" }, 503); }
  }

  if (url.pathname === "/api/v1/admin/users" && request.method === "GET") {
    try {
      const rows = await env.DB.prepare(`SELECT id, handle, role, status, created_at AS createdAt FROM app_users
        WHERE status <> 'deleted' ORDER BY created_at DESC LIMIT 100`).all();
      return json({ users: rows.results ?? [] });
    } catch { return json({ error: "request_failed" }, 503); }
  }

  const statusMatch = url.pathname.match(/^\/api\/v1\/admin\/users\/([a-zA-Z0-9_-]+)\/(suspend|unsuspend)$/);
  if (statusMatch && request.method === "POST") {
    try {
      const result = await changeAccountStatus(env, actor.id, statusMatch[1], statusMatch[2] === "suspend" ? "disabled" : "active");
      return json(result);
    } catch (error) {
      return json({ error: error?.message === "Cannot disable the last active administrator" ? "last_admin" : "account_status_failed" }, 409);
    }
  }

  return json({ error: "not_found" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/v1/health" && request.method === "GET") return json({ status: "ok", environment: env.APP_ENV ?? "unknown" });
    if (url.pathname === "/api/v1/health/database" && request.method === "GET") {
      if (!env.DB) return json({ status: "unavailable", reason: "d1_binding_missing" }, 503);
      try { return (await env.DB.prepare("SELECT 1 AS ready").first())?.ready === 1 ? json({ status: "ok", database: "reachable" }) : json({ status: "unavailable" }, 503); }
      catch { return json({ status: "unavailable", reason: "database_query_failed" }, 503); }
    }
    if (url.pathname === "/api/auth" || url.pathname.startsWith("/api/auth/")) {
      if (env.APP_ENV === "production" && (!request.cf || !request.headers.get("cf-connecting-ip"))) return json({ error: "auth_unavailable" }, 503);
      try { return await createAuth(env).handler(request); } catch { return json({ error: "auth_unavailable" }, 503); }
    }
    if (url.pathname.startsWith("/api/ai/")) {
      if (request.method !== "GET" && request.headers.get("origin") && !originAllowed(request, env)) {
        return json({ error: "forbidden_origin", message: "Anfrage aus dieser Herkunft nicht erlaubt." }, 403);
      }
      const aiResponse = await handleAiApi(request, env, url);
      if (aiResponse) return aiResponse;
    }
    try {
      const handled = await handleAppApi(request, env, url);
      if (handled) return handled;
    } catch { return json({ error: "request_failed" }, 503); }
    return json({ error: "not_found" }, 404);
  },
};
export { GameRoomObject } from "./game-room-object.mjs";
export { PresenceObject } from "./presence-object.mjs";
