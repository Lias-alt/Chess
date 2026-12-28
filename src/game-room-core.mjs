import { GameRoomStorage } from "./game-room-storage.mjs";
import { projectGame } from "./game-room-projection.mjs";
import { clockAt } from "./online-game-state.mjs";
import {
  MAX_CONNECTIONS_PER_USER_PER_ROOM,
  MAX_DEDUP_IDS,
  WS_RATE_LIMIT_MAX,
  WS_RATE_LIMIT_WINDOW_MS,
  buildSnapshotMessage,
  parseClientMessage,
} from "./online-protocol.mjs";

const META_KEY = "game-room-meta:v1";

/**
 * Authoritative real-time chess room coordinator.
 * Zero Cloudflare-specific imports so it runs identically inside GameRoomObject (Durable Object)
 * and in local Node.js two-player WebSocket integration tests.
 */
export class GameRoomCore {
  constructor(storage, { db = null, now = Date.now, webSocketPair = null, presence = null } = {}) {
    this.storage = storage;
    this.db = db;
    this.now = now;
    this.webSocketPair = webSocketPair;
    this.presence = presence;
    this.room = new GameRoomStorage(storage);
    /** @type {Map<string, number[]>} */
    this.rateWindows = new Map();
    /** @type {Map<string, string[]>} */
    this.recentMsgIds = new Map();
    /** @type {Set<any>} Fallback socket list when runtime lacks ctx.getWebSockets() */
    this.localSockets = new Set();
  }

  getActiveSockets() {
    if (typeof this.storage.getWebSockets === "function") {
      return this.storage.getWebSockets();
    }
    return [...this.localSockets];
  }

  readAttachment(ws) {
    if (typeof ws.deserializeAttachment === "function") {
      return ws.deserializeAttachment();
    }
    return ws.__karoMeta ?? null;
  }

  writeAttachment(ws, data) {
    if (typeof ws.serializeAttachment === "function") {
      ws.serializeAttachment(data);
    } else {
      ws.__karoMeta = data;
    }
  }

  async loadMeta() {
    const meta = await this.storage.get(META_KEY);
    return meta && typeof meta === "object"
      ? meta
      : { whiteLabel: "Weiß", blackLabel: "Schwarz" };
  }

  async saveMeta(meta) {
    if (!meta || typeof meta !== "object") return;
    const whiteLabel = typeof meta.whiteLabel === "string" && meta.whiteLabel.trim()
      ? meta.whiteLabel.trim().slice(0, 80)
      : "Weiß";
    const blackLabel = typeof meta.blackLabel === "string" && meta.blackLabel.trim()
      ? meta.blackLabel.trim().slice(0, 80)
      : "Schwarz";
    await this.storage.put(META_KEY, { whiteLabel, blackLabel });
  }

  connectedFlags(excludeSocket = null) {
    let w = false;
    let b = false;
    for (const ws of this.getActiveSockets()) {
      if (ws === excludeSocket) continue;
      const att = this.readAttachment(ws);
      if (att?.color === "w") w = true;
      if (att?.color === "b") b = true;
    }
    return { w, b };
  }

  async updateAlarm(room, needsMoreProjection = false) {
    if (typeof this.storage.setAlarm !== "function") return;
    const now = this.now();
    if (needsMoreProjection && this.db && room?.gameId) {
      await this.storage.setAlarm(now + 1000);
      return;
    }
    if (room && !room.game.result) {
      const remaining = clockAt(room.game, Math.max(now, room.game.since));
      const msLeft = remaining[room.game.turn];
      await this.storage.setAlarm(now + Math.max(50, msLeft + 25));
    } else if (typeof this.storage.deleteAlarm === "function") {
      try { await this.storage.deleteAlarm(); } catch {}
    }
  }

  async reportPresence(userId, connId, status, gameId) {
    if (!this.presence || !userId || !connId) return;
    try {
      await this.presence({ userId, connId, status, gameId });
    } catch {
      // Presence failure must never interrupt gameplay.
    }
  }

  async initialize(options) {
    const now = Number.isSafeInteger(options?.now) ? options.now : this.now();
    if (this.db && options?.gameId && typeof this.storage.setAlarm === "function") {
      await this.storage.setAlarm(now + 1000);
    }
    const result = await this.room.initialize({ ...options, now });
    if (!result.error && (options?.whiteLabel || options?.blackLabel)) {
      await this.saveMeta({ whiteLabel: options.whiteLabel, blackLabel: options.blackLabel });
    }
    if (!result.error && result.room) {
      const more = await this.project(result.room);
      await this.updateAlarm(result.room, more);
    }
    return result;
  }

  load() {
    return this.room.load();
  }

  async apply(action, now = this.now()) {
    const roomBefore = await this.room.load();
    const safeNow = roomBefore ? Math.max(now, roomBefore.game.since) : now;
    if (this.db && roomBefore?.gameId && typeof this.storage.setAlarm === "function") {
      await this.storage.setAlarm(safeNow + 1000);
    }
    const result = await this.room.apply(action, safeNow);
    if (!result.error && result.room && result.room !== roomBefore) {
      const more = await this.project(result.room);
      await this.updateAlarm(result.room, more);
    } else if (result.room) {
      await this.updateAlarm(result.room, false);
    }
    return result;
  }

  async project(room) {
    if (!this.db || !room?.gameId) return false;
    try {
      return await projectGame(this.db, room);
    } catch {
      console.warn("Game projection deferred to alarm");
      return true;
    }
  }

  async alarm() {
    let room = await this.room.load();
    if (!room) return;
    const now = this.now();
    let timedOut = false;
    if (!room.game.result) {
      const safeNow = Math.max(now, room.game.since);
      const remaining = clockAt(room.game, safeNow);
      if (remaining[room.game.turn] === 0) {
        const ticked = await this.room.apply({ type: "tick", expectedSequence: room.game.sequence }, safeNow);
        if (!ticked.error && ticked.room) {
          room = ticked.room;
          timedOut = Boolean(room.game.result);
        }
      }
    }
    let more = false;
    if (this.db && room.gameId) {
      more = await this.project(room);
    }
    if (timedOut) {
      await this.broadcast(room, now);
    }
    await this.updateAlarm(room, more);
  }

  sendJson(ws, payload) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Closed socket will be pruned on close/error event.
    }
  }

  async broadcast(room, now = this.now(), excludeSocket = null) {
    const meta = await this.loadMeta();
    const connected = this.connectedFlags(excludeSocket);
    for (const ws of this.getActiveSockets()) {
      if (ws === excludeSocket) continue;
      const att = this.readAttachment(ws);
      if (att?.color !== "w" && att?.color !== "b") continue;
      const snapshot = buildSnapshotMessage({
        room,
        viewerColor: att.color,
        connected,
        whiteLabel: meta.whiteLabel,
        blackLabel: meta.blackLabel,
        now,
      });
      this.sendJson(ws, snapshot);
    }
  }

  allowRate(connId, now = this.now()) {
    const cutoff = now - WS_RATE_LIMIT_WINDOW_MS;
    const list = (this.rateWindows.get(connId) ?? []).filter((ts) => ts > cutoff);
    if (list.length >= WS_RATE_LIMIT_MAX) {
      this.rateWindows.set(connId, list);
      return false;
    }
    list.push(now);
    this.rateWindows.set(connId, list);
    return true;
  }

  recordClientMsgId(connId, clientMsgId) {
    if (!clientMsgId) return false;
    const list = this.recentMsgIds.get(connId) ?? [];
    if (list.includes(clientMsgId)) return true;
    list.push(clientMsgId);
    if (list.length > MAX_DEDUP_IDS) list.shift();
    this.recentMsgIds.set(connId, list);
    return false;
  }

  authorizeColor(room, userId, claimedColor = null) {
    if (!room || !userId) return null;
    const actualColor = room.whiteId === userId ? "w" : room.blackId === userId ? "b" : null;
    if (!actualColor) return null;
    if (claimedColor && claimedColor !== actualColor) return null;
    return actualColor;
  }

  async attachWebSocket(ws, { userId, claimedColor = null, whiteLabel, blackLabel }) {
    const room = await this.room.load();
    if (!room) return { error: "not_found", status: 404 };
    const color = this.authorizeColor(room, userId, claimedColor);
    if (!color) return { error: "forbidden", status: 403 };

    if (whiteLabel || blackLabel) {
      const currentMeta = await this.loadMeta();
      await this.saveMeta({
        whiteLabel: whiteLabel || currentMeta.whiteLabel,
        blackLabel: blackLabel || currentMeta.blackLabel,
      });
    }

    // Enforce max concurrent sockets per user per room (close oldest excess).
    const sameUser = this.getActiveSockets()
      .filter((sock) => this.readAttachment(sock)?.userId === userId)
      .sort((a, b) => (this.readAttachment(a)?.connectedAt ?? 0) - (this.readAttachment(b)?.connectedAt ?? 0));
    while (sameUser.length >= MAX_CONNECTIONS_PER_USER_PER_ROOM) {
      const oldest = sameUser.shift();
      try { oldest.close(4009, "Too many connections"); } catch {}
      this.cleanupSocket(oldest);
    }

    const connId = crypto.randomUUID();
    const connectedAt = this.now();
    this.writeAttachment(ws, { userId, color, connId, connectedAt });
    if (typeof this.storage.acceptWebSocket !== "function") {
      this.localSockets.add(ws);
    }

    const fresh = await this.syncTimeout(room, connectedAt);
    await this.reportPresence(userId, connId, fresh.game.result ? "online" : "in_game", fresh.gameId);
    await this.broadcast(fresh, connectedAt);
    return { error: null, color, connId, room: fresh };
  }

  async syncTimeout(room, now = this.now()) {
    if (!room || room.game.result) return room;
    const safeNow = Math.max(now, room.game.since);
    const remaining = clockAt(room.game, safeNow);
    if (remaining[room.game.turn] === 0) {
      const ticked = await this.apply({ type: "tick", expectedSequence: room.game.sequence }, safeNow);
      if (!ticked.error && ticked.room) return ticked.room;
    }
    return room;
  }

  cleanupSocket(ws) {
    const att = this.readAttachment(ws);
    this.localSockets.delete(ws);
    if (att?.connId) {
      this.rateWindows.delete(att.connId);
      this.recentMsgIds.delete(att.connId);
    }
    return att;
  }

  async webSocketMessage(ws, raw) {
    const att = this.readAttachment(ws);
    if (!att || (att.color !== "w" && att.color !== "b")) {
      try { ws.close(4001, "Unauthorized"); } catch {}
      return;
    }
    const now = this.now();
    if (!this.allowRate(att.connId, now)) {
      this.sendJson(ws, { type: "error", code: "rate_limited" });
      return;
    }
    const parsed = parseClientMessage(raw);
    if (parsed.error) {
      this.sendJson(ws, { type: "error", code: parsed.error });
      return;
    }
    const { message } = parsed;
    if (message.type === "ping") {
      const room = await this.room.load();
      await this.reportPresence(att.userId, att.connId, room && !room.game.result ? "in_game" : "online", room?.gameId ?? null);
      this.sendJson(ws, { type: "pong", clientMsgId: message.clientMsgId, serverNow: now });
      return;
    }
    if (message.type === "sync") {
      let room = await this.room.load();
      if (!room) {
        this.sendJson(ws, { type: "error", code: "not_found", clientMsgId: message.clientMsgId });
        return;
      }
      room = await this.syncTimeout(room, now);
      const meta = await this.loadMeta();
      this.sendJson(ws, buildSnapshotMessage({
        room,
        viewerColor: att.color,
        connected: this.connectedFlags(),
        whiteLabel: meta.whiteLabel,
        blackLabel: meta.blackLabel,
        now,
      }));
      return;
    }

    if (this.recordClientMsgId(att.connId, message.clientMsgId)) {
      const current = await this.room.load();
      this.sendJson(ws, {
        type: "duplicate",
        clientMsgId: message.clientMsgId,
        sequence: current?.game.sequence ?? 0,
      });
      return;
    }

    // Double-check participant binding against persisted room state before mutating.
    const currentRoom = await this.room.load();
    if (!currentRoom) {
      this.sendJson(ws, { type: "error", code: "not_found", clientMsgId: message.clientMsgId });
      return;
    }
    const authorizedColor = this.authorizeColor(currentRoom, att.userId, att.color);
    if (!authorizedColor) {
      this.sendJson(ws, { type: "error", code: "forbidden", clientMsgId: message.clientMsgId });
      try { ws.close(4003, "Forbidden"); } catch {}
      return;
    }

    const action = {
      type: message.type,
      color: authorizedColor,
      expectedSequence: message.expectedSequence,
      ...(message.move !== undefined ? { move: message.move } : {}),
    };
    const result = await this.apply(action, now);
    if (result.error) {
      this.sendJson(ws, {
        type: "error",
        code: result.error,
        clientMsgId: message.clientMsgId,
        sequence: result.room?.game.sequence ?? 0,
      });
      if (result.room && (result.error === "stale" || result.error === "finished")) {
        const meta = await this.loadMeta();
        this.sendJson(ws, buildSnapshotMessage({
          room: result.room,
          viewerColor: authorizedColor,
          connected: this.connectedFlags(),
          whiteLabel: meta.whiteLabel,
          blackLabel: meta.blackLabel,
          now,
        }));
      }
      return;
    }

    if (result.room.game.result) {
      for (const sock of this.getActiveSockets()) {
        const sAtt = this.readAttachment(sock);
        if (sAtt?.userId && sAtt?.connId) {
          await this.reportPresence(sAtt.userId, sAtt.connId, "online", result.room.gameId);
        }
      }
    }
    await this.broadcast(result.room, now);
  }

  async webSocketClose(ws) {
    const att = this.cleanupSocket(ws);
    if (att?.userId && att?.connId) {
      const room = await this.room.load();
      await this.reportPresence(att.userId, att.connId, "offline", room?.gameId ?? null);
      if (room) await this.broadcast(room, this.now(), ws);
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/internal/initialize" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
      const result = await this.initialize(body);
      return Response.json(result, { status: result.error ? 409 : 201 });
    }
    if (url.pathname === "/internal/state" && request.method === "GET") {
      const userId = request.headers.get("x-karo-user-id");
      const now = this.now();
      let room = await this.room.load();
      if (!room) return Response.json({ error: "not_found" }, { status: 404 });
      const viewerColor = this.authorizeColor(room, userId);
      if (!viewerColor) return Response.json({ error: "forbidden" }, { status: 403 });
      room = await this.syncTimeout(room, now);
      const meta = await this.loadMeta();
      return Response.json(buildSnapshotMessage({
        room,
        viewerColor,
        connected: this.connectedFlags(),
        whiteLabel: meta.whiteLabel,
        blackLabel: meta.blackLabel,
        now,
      }));
    }
    if (url.pathname === "/internal/ws" && request.method === "GET") {
      const userId = request.headers.get("x-karo-user-id");
      const claimedColor = request.headers.get("x-karo-color");
      const safeDecode = (val) => {
        if (!val) return undefined;
        try { return decodeURIComponent(val).slice(0, 80); } catch { return val.slice(0, 80); }
      };
      const whiteLabel = safeDecode(request.headers.get("x-karo-white-label"));
      const blackLabel = safeDecode(request.headers.get("x-karo-black-label"));
      if (!userId || (claimedColor !== "w" && claimedColor !== "b")) {
        return Response.json({ error: "unauthorized" }, { status: 401 });
      }
      const room = await this.room.load();
      if (!room) return Response.json({ error: "not_found" }, { status: 404 });
      if (!this.authorizeColor(room, userId, claimedColor)) {
        return Response.json({ error: "forbidden" }, { status: 403 });
      }
      if (!this.webSocketPair) {
        return Response.json({ error: "ws_unavailable" }, { status: 501 });
      }
      const [client, server] = Object.values(this.webSocketPair());
      if (typeof this.storage.acceptWebSocket === "function") {
        this.storage.acceptWebSocket(server, [userId, claimedColor]);
      } else {
        server.accept();
        server.addEventListener("message", (event) => { void this.webSocketMessage(server, event.data); });
        server.addEventListener("close", () => { void this.webSocketClose(server); });
        server.addEventListener("error", () => { void this.webSocketError(server); });
      }
      const attached = await this.attachWebSocket(server, { userId, claimedColor, whiteLabel, blackLabel });
      if (attached.error) {
        try { server.close(4003, attached.error); } catch {}
        return Response.json({ error: attached.error }, { status: attached.status });
      }
      return new Response(null, { status: 101, webSocket: client });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  }
}
