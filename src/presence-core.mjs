import { PRESENCE_TTL_MS, WS_MAX_MESSAGE_BYTES } from "./online-protocol.mjs";

const HEARTBEAT_TTL = PRESENCE_TTL_MS;

/**
 * Tracks ONLY live, active connection leases (never derived from stale auth sessions).
 * Shared by the Cloudflare PresenceObject Durable Object and local Node.js integration tests.
 */
export class PresenceCore {
  constructor({ now = Date.now, webSocketPair = null } = {}) {
    this.now = now;
    this.webSocketPair = webSocketPair;
    /** @type {Map<string, Map<string, { expiresAt: number, status: "online" | "in_game", gameId: string | null }>>} */
    this.leases = new Map();
    /** @type {Set<any>} */
    this.sockets = new Set();
  }

  prune(now = this.now()) {
    for (const [userId, conns] of this.leases) {
      for (const [connId, entry] of conns) {
        if (entry.expiresAt <= now) conns.delete(connId);
      }
      if (conns.size === 0) this.leases.delete(userId);
    }
  }

  setLease({ userId, connId, status = "online", gameId = null, ttlMs = HEARTBEAT_TTL }) {
    if (!userId || !connId) return;
    const now = this.now();
    this.prune(now);
    if (status === "offline") {
      this.removeLease(userId, connId);
      return;
    }
    const safeStatus = status === "in_game" ? "in_game" : "online";
    let conns = this.leases.get(userId);
    if (!conns) {
      conns = new Map();
      this.leases.set(userId, conns);
    }
    conns.set(connId, {
      expiresAt: now + Math.max(5_000, Math.min(ttlMs, 120_000)),
      status: safeStatus,
      gameId: typeof gameId === "string" ? gameId : null,
    });
  }

  removeLease(userId, connId) {
    const conns = this.leases.get(userId);
    if (!conns) return;
    conns.delete(connId);
    if (conns.size === 0) this.leases.delete(userId);
  }

  queryUsers(userIds = []) {
    const now = this.now();
    this.prune(now);
    const statuses = {};
    for (const userId of userIds) {
      if (typeof userId !== "string" || !userId) continue;
      const conns = this.leases.get(userId);
      if (!conns || conns.size === 0) {
        statuses[userId] = { state: "offline", activeGameIds: [] };
        continue;
      }
      let inGame = false;
      const activeGames = new Set();
      for (const entry of conns.values()) {
        if (entry.status === "in_game") {
          inGame = true;
          if (entry.gameId) activeGames.add(entry.gameId);
        }
      }
      statuses[userId] = {
        state: inGame ? "in_game" : "online",
        activeGameIds: [...activeGames],
      };
    }
    return { statuses, serverNow: now };
  }

  attachSocket(ws, userId, connId) {
    ws.__karoPresence = { userId, connId };
    this.sockets.add(ws);
    this.setLease({ userId, connId, status: "online" });
  }

  handleSocketMessage(ws, raw) {
    const meta = ws.__karoPresence;
    if (!meta) return;
    if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > WS_MAX_MESSAGE_BYTES) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg?.type === "ping") {
      this.setLease({ userId: meta.userId, connId: meta.connId, status: "online" });
      try { ws.send(JSON.stringify({ type: "pong", serverNow: this.now() })); } catch {}
    }
  }

  handleSocketClose(ws) {
    const meta = ws.__karoPresence;
    this.sockets.delete(ws);
    if (meta) this.removeLease(meta.userId, meta.connId);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/internal/update" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
      this.setLease({
        userId: String(body?.userId ?? ""),
        connId: String(body?.connId ?? ""),
        status: body?.status,
        gameId: body?.gameId ?? null,
      });
      return Response.json({ ok: true });
    }
    if (url.pathname === "/internal/query" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
      const userIds = Array.isArray(body?.userIds) ? body.userIds.slice(0, 200) : [];
      return Response.json(this.queryUsers(userIds));
    }
    if (url.pathname === "/internal/ws" && request.method === "GET") {
      const userId = request.headers.get("x-karo-user-id");
      if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
      if (!this.webSocketPair) return Response.json({ error: "ws_unavailable" }, { status: 501 });
      const [client, server] = Object.values(this.webSocketPair());
      server.accept();
      const connId = crypto.randomUUID();
      this.attachSocket(server, userId, connId);
      server.addEventListener("message", (event) => this.handleSocketMessage(server, event.data));
      server.addEventListener("close", () => this.handleSocketClose(server));
      server.addEventListener("error", () => this.handleSocketClose(server));
      try { server.send(JSON.stringify({ type: "presence_ready", connId, serverNow: this.now() })); } catch {}
      return new Response(null, { status: 101, webSocket: client });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  }
}
