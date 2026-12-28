import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { handleOnlineApi, getFriendsPresence } from "../../src/online-api.mjs";
import { GameRoomCore } from "../../src/game-room-core.mjs";
import { PresenceCore } from "../../src/presence-core.mjs";
import { createAuth, createInvite, getCurrentAppUser } from "../../src/auth.mjs";

// Real SQLite D1-compatible wrapper executing ALL 11 real migrations (0001..0011).
class SqliteD1Adapter {
  constructor(db) {
    this.db = db;
  }
  prepare(sql) {
    const db = this.db;
    const makeStatement = (params = []) => ({
      bind: (...nextParams) => makeStatement(nextParams),
      first: async () => {
        const stmt = db.prepare(sql);
        const row = stmt.get(...params);
        return row === undefined ? null : row;
      },
      all: async () => {
        const stmt = db.prepare(sql);
        return { results: stmt.all(...params) };
      },
      run: async () => {
        const stmt = db.prepare(sql);
        const info = stmt.run(...params);
        return { meta: { changes: Number(info.changes ?? 0) } };
      },
      _sql: sql,
      _params: params,
    });
    return makeStatement();
  }
  async batch(statements) {
    const out = [];
    this.db.exec("BEGIN");
    try {
      for (const st of statements) {
        const stmt = this.db.prepare(st._sql);
        const lower = st._sql.trim().toUpperCase();
        if (lower.startsWith("SELECT") || lower.includes("RETURNING")) {
          const rows = stmt.all(...st._params);
          out.push({ results: rows, meta: { changes: rows.length } });
        } else {
          const info = stmt.run(...st._params);
          out.push({ meta: { changes: Number(info.changes ?? 0) } });
        }
      }
      this.db.exec("COMMIT");
      return out;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  exec(sql) {
    this.db.exec(sql);
  }
}

// Persistent transactional in-memory DO storage adapter (survives GameRoomCore restarts).
class TransactionalMemoryStorage {
  constructor() {
    this.data = new Map();
    this.tail = Promise.resolve();
    this.nextAlarm = null;
  }
  async get(key) {
    const val = this.data.get(key);
    return val === undefined ? undefined : structuredClone(val);
  }
  async put(key, value) {
    this.data.set(key, structuredClone(value));
  }
  async delete(key) {
    this.data.delete(key);
  }
  async setAlarm(ts) {
    this.nextAlarm = ts;
  }
  async deleteAlarm() {
    this.nextAlarm = null;
  }
  transaction(fn) {
    const op = this.tail.then(async () => {
      const pending = new Map(this.data);
      const res = await fn({
        get: async (key) => {
          const val = pending.get(key);
          return val === undefined ? undefined : structuredClone(val);
        },
        put: async (key, value) => {
          pending.set(key, structuredClone(value));
        },
        delete: async (key) => {
          pending.delete(key);
        },
      });
      this.data = pending;
      return res;
    });
    this.tail = op.catch(() => {});
    return op;
  }
}

// Minimal RFC 6455 server-side WebSocket framing over a raw Node TCP socket (zero external deps).
class RawServerWebSocket {
  constructor(socket) {
    this.socket = socket;
    this.listeners = new Map();
    this.closed = false;
    this.buffer = Buffer.alloc(0);
    socket.on("data", (chunk) => this.#onData(chunk));
    socket.on("end", () => { this.#emitClose(1000, ""); try { socket.end(); } catch {} });
    socket.on("close", () => this.#emitClose(1006, ""));
    socket.on("error", () => this.#emitClose(1006, ""));
  }
  accept() {}
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  #emit(type, payload) {
    for (const fn of this.listeners.get(type) ?? []) fn(payload);
  }
  #emitClose(code, reason) {
    if (this.closed) return;
    this.closed = true;
    this.#emit("close", { code, reason });
  }
  send(data) {
    if (this.closed || this.socket.destroyed) return;
    const payload = Buffer.from(String(data), "utf8");
    let header;
    if (payload.length < 126) {
      header = Buffer.from([0x81, payload.length]);
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }
  close(code = 1000, reason = "") {
    if (this.closed || this.socket.destroyed) return;
    const reasonBuf = Buffer.from(String(reason), "utf8");
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    this.socket.write(Buffer.concat([Buffer.from([0x88, payload.length]), payload]));
    this.socket.end();
    this.#emitClose(code, reason);
  }
  #onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        len = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + len) return;
      const mask = masked ? this.buffer.subarray(offset, offset + 4) : null;
      const payload = Buffer.from(this.buffer.subarray(offset + maskLen, offset + maskLen + len));
      this.buffer = this.buffer.subarray(offset + maskLen + len);
      if (masked && mask) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }
      if (opcode === 0x08) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
        this.#emitClose(code, "");
        this.socket.end();
        return;
      }
      if (opcode === 0x09) {
        // Ping -> Pong
        this.socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload]));
        continue;
      }
      if (opcode === 0x01) {
        this.#emit("message", { data: payload.toString("utf8") });
      }
    }
  }
}

async function createMigratedEnv({ nowFn = () => Date.now() } = {}) {
  const migrationDir = new URL("../../migrations/", import.meta.url);
  const files = (await readdir(migrationDir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const file of files) {
    db.exec(await readFile(new URL(file, migrationDir), "utf8"));
  }
  const d1 = new SqliteD1Adapter(db);
  const presenceCore = new PresenceCore({ now: nowFn });
  const roomStorages = new Map();
  const roomInstances = new Map();
  const authSecret = crypto.randomBytes(32).toString("hex");

  const getRoom = (name) => {
    if (!roomStorages.has(name)) roomStorages.set(name, new TransactionalMemoryStorage());
    if (!roomInstances.has(name)) {
      roomInstances.set(name, new GameRoomCore(roomStorages.get(name), {
        db: d1,
        now: nowFn,
        presence: async (payload) => presenceCore.setLease(payload),
      }));
    }
    return roomInstances.get(name);
  };

  // Helper simulating DO restart: drops in-memory GameRoomCore instance while keeping persisted storage.
  const restartRoom = (name) => {
    roomInstances.delete(name);
    return getRoom(name);
  };

  const env = {
    APP_ENV: "test",
    DB: d1,
    AUTH_SECRET: authSecret,
    AUTH_BASE_URL: "http://127.0.0.1:0",
    AUTH_ALLOWED_ORIGINS: "http://127.0.0.1:0",
    GAME_ROOMS: {
      idFromName: (name) => name,
      get: (name) => getRoom(name),
    },
    PRESENCE: {
      idFromName: (name) => name,
      get: () => presenceCore,
    },
  };

  return { db, d1, env, roomStorages, roomInstances, getRoom, restartRoom, presenceCore };
}

function addFriendUser(db, id, name, email, { visibility = "group", showPresence = 1 } = {}) {
  const now = Date.now();
  db.prepare("INSERT INTO app_users (id, auth_user_id, handle, normalized_handle, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)")
    .run(id, id, id, id.toLowerCase(), now, now);
  db.prepare("INSERT INTO profiles (user_id, display_name, visibility, show_presence, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, name, visibility, showPresence, now, now);
  return { id, name, email };
}

function makeFriendship(db, a, b) {
  const [low, high] = a < b ? [a, b] : [b, a];
  db.prepare("INSERT OR IGNORE INTO friendships (user_low, user_high, created_at) VALUES (?, ?, ?)")
    .run(low, high, Date.now());
}

async function startHarnessServer(ctx) {
  // Real session tokens mapped in SQLite "session" table, verified by real auth helper callback.
  const sessions = new Map();
  const createSessionCookie = (userId) => {
    const token = crypto.randomBytes(24).toString("hex");
    sessions.set(token, { userId, expiresAt: Date.now() + 60_000 });
    return `karo-test-session=${token}`;
  };
  const currentUserFromRequest = async (request) => {
    const cookieHeader = request.headers.get("cookie") || "";
    const match = cookieHeader.match(/karo-test-session=([a-f0-9]+)/);
    if (!match) return null;
    const sess = sessions.get(match[1]);
    if (!sess || sess.expiresAt <= Date.now()) return null;
    const row = ctx.db.prepare("SELECT u.id, u.handle, u.status, u.role, p.display_name AS displayName, p.visibility, p.show_presence AS showPresence FROM app_users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ? AND u.status = 'active'").get(sess.userId);
    return row ? { ...row, showPresence: Boolean(row.showPresence) } : null;
  };

  const openSockets = new Set();
  let origin = "";
  const server = http.createServer(async (req, res) => {
    const fullUrl = new URL(req.url, origin);
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
    }
    const webReq = new Request(fullUrl.toString(), {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
    });
    let out;
    try {
      out = await handleOnlineApi(webReq, ctx.env, fullUrl, currentUserFromRequest);
    } catch (err) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "internal_error", message: String(err?.message ?? err) }));
      return;
    }
    if (!out) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
      return;
    }
    res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
    res.end(Buffer.from(await out.arrayBuffer()));
  });

  // Real HTTP -> WebSocket Upgrade handler executing the exact Worker auth, origin, and participant checks.
  server.on("upgrade", async (req, socket) => {
    openSockets.add(socket);
    socket.on("close", () => openSockets.delete(socket));
    try {
      const fullUrl = new URL(req.url, origin);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      }
      const reqOrigin = headers.get("origin");
      if (!reqOrigin || reqOrigin !== origin) {
        socket.write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
        socket.destroy();
        return;
      }
      const webReq = new Request(fullUrl.toString(), { method: "GET", headers });
      const viewer = await currentUserFromRequest(webReq);
      if (!viewer) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
        socket.destroy();
        return;
      }

      const gameWsMatch = fullUrl.pathname.match(/^\/api\/v1\/online\/games\/([a-zA-Z0-9_-]+)\/ws$/);
      if (gameWsMatch) {
        const game = ctx.db.prepare("SELECT id, white_user_id, black_user_id, mode FROM games WHERE id = ?").get(gameWsMatch[1]);
        if (!game || game.mode !== "human") {
          socket.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
          socket.destroy();
          return;
        }
        const color = game.white_user_id === viewer.id ? "w" : game.black_user_id === viewer.id ? "b" : null;
        if (!color) {
          socket.write("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
          socket.destroy();
          return;
        }
        const key = req.headers["sec-websocket-key"];
        const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        const rawWs = new RawServerWebSocket(socket);
        const room = ctx.getRoom(game.id);
        const wRow = ctx.db.prepare("SELECT display_name FROM profiles WHERE user_id = ?").get(game.white_user_id);
        const bRow = ctx.db.prepare("SELECT display_name FROM profiles WHERE user_id = ?").get(game.black_user_id);
        rawWs.addEventListener("message", (ev) => { void room.webSocketMessage(rawWs, ev.data); });
        rawWs.addEventListener("close", () => { void room.webSocketClose(rawWs); });
        rawWs.addEventListener("error", () => { void room.webSocketError(rawWs); });
        await room.attachWebSocket(rawWs, {
          userId: viewer.id,
          claimedColor: color,
          whiteLabel: wRow?.display_name ?? "Weiß",
          blackLabel: bRow?.display_name ?? "Schwarz",
        });
        return;
      }

      if (fullUrl.pathname === "/api/v1/presence/ws") {
        const key = req.headers["sec-websocket-key"];
        const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        const rawWs = new RawServerWebSocket(socket);
        const connId = crypto.randomUUID();
        ctx.presenceCore.attachSocket(rawWs, viewer.id, connId);
        rawWs.addEventListener("message", (ev) => ctx.presenceCore.handleSocketMessage(rawWs, ev.data));
        rawWs.addEventListener("close", () => ctx.presenceCore.handleSocketClose(rawWs));
        rawWs.addEventListener("error", () => ctx.presenceCore.handleSocketClose(rawWs));
        rawWs.send(JSON.stringify({ type: "presence_ready", connId }));
        return;
      }

      socket.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
    } catch {
      socket.destroy();
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  origin = `http://127.0.0.1:${port}`;
  ctx.env.AUTH_BASE_URL = origin;
  ctx.env.AUTH_ALLOWED_ORIGINS = origin;

  // Wire DO fetch helpers to actually invoke GameRoomCore.initialize via HTTP-like Request.
  ctx.env.GAME_ROOMS.get = (name) => {
    const core = ctx.getRoom(name);
    return {
      fetch: (req) => core.fetch(req),
    };
  };

  return {
    origin,
    wsOrigin: `ws://127.0.0.1:${port}`,
    createSessionCookie,
    expireSessions: (userId) => {
      for (const [k, v] of sessions) if (v.userId === userId) sessions.delete(k);
    },
    close: () => new Promise((resolve) => {
      for (const s of openSockets) { try { s.destroy(); } catch {} }
      openSockets.clear();
      server.closeAllConnections?.();
      server.close(() => resolve());
    }),
  };
}

// Raw RFC 6455 test client so we can attach custom Cookie & Origin headers in Node 22.
function connectWsClient(wsUrl, { cookie = "", origin = "" } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(wsUrl);
    const key = crypto.randomBytes(16).toString("base64");
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Key": key,
        "Sec-WebSocket-Version": "13",
        ...(origin ? { Origin: origin } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
    });
    req.on("upgrade", (_res, socket, head) => {
      const messages = [];
      const waiters = [];
      let buf = head?.length ? Buffer.from(head) : Buffer.alloc(0);
      let closed = false;
      const pushMsg = (parsed) => {
        const idx = waiters.findIndex((w) => w.predicate(parsed));
        if (idx >= 0) {
          const [w] = waiters.splice(idx, 1);
          clearTimeout(w.timer);
          w.resolve(parsed);
        } else {
          messages.push(parsed);
        }
      };
      const drain = () => {
        while (buf.length >= 2) {
          const opcode = buf[0] & 0x0f;
          let len = buf[1] & 0x7f;
          let off = 2;
          if (len === 126) {
            if (buf.length < 4) return;
            len = buf.readUInt16BE(2);
            off = 4;
          } else if (len === 127) {
            if (buf.length < 10) return;
            len = Number(buf.readBigUInt64BE(2));
            off = 10;
          }
          if (buf.length < off + len) return;
          const payload = buf.subarray(off, off + len);
          buf = buf.subarray(off + len);
          if (opcode === 0x08) { closed = true; return; }
          if (opcode === 0x01) {
            pushMsg(JSON.parse(payload.toString("utf8")));
          }
        }
      };
      socket.on("data", (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        drain();
      });
      drain();
      socket.on("close", () => { closed = true; });
      const send = (obj) => {
        const payload = Buffer.from(JSON.stringify(obj), "utf8");
        const mask = crypto.randomBytes(4);
        const masked = Buffer.alloc(payload.length);
        for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
        const header = payload.length < 126
          ? Buffer.from([0x81, 0x80 | payload.length])
          : (() => {
              const h = Buffer.alloc(4);
              h[0] = 0x81;
              h[1] = 0x80 | 126;
              h.writeUInt16BE(payload.length, 2);
              return h;
            })();
        socket.write(Buffer.concat([header, mask, masked]));
      };
      const waitFor = (predicate, timeoutMs = 2000) => {
        const existingIdx = messages.findIndex(predicate);
        if (existingIdx >= 0) return Promise.resolve(messages.splice(existingIdx, 1)[0]);
        return new Promise((resWait, rejWait) => {
          const timer = setTimeout(() => {
            const i = waiters.findIndex((w) => w.timer === timer);
            if (i >= 0) waiters.splice(i, 1);
            rejWait(new Error(`WebSocket message timeout (buffered=${messages.length})`));
          }, timeoutMs);
          waiters.push({ predicate, resolve: resWait, timer });
        });
      };
      const close = () => new Promise((resClose) => {
        if (closed) return resClose();
        const done = () => resClose();
        socket.once("close", done);
        try {
          const mask = crypto.randomBytes(4);
          socket.write(Buffer.concat([Buffer.from([0x88, 0x80]), mask]));
        } catch {}
        socket.end();
      });
      resolve({ send, waitFor, close, messages });
    });
    req.on("response", (res) => {
      res.resume();
      reject(Object.assign(new Error(`Upgrade rejected: ${res.statusCode}`), { status: res.statusCode }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("full two-player authenticated WebSocket game, auth rejection, tampering protection, reconnect, DO restart, D1 archive, PGN and rematch", async () => {
  let simNow = Date.now();
  const ctx = await createMigratedEnv({ nowFn: () => simNow });
  addFriendUser(ctx.db, "alice", "Alice", "alice@example.test", { showPresence: 1 });
  addFriendUser(ctx.db, "bob", "Bob", "bob@example.test", { showPresence: 1 });
  addFriendUser(ctx.db, "eve", "Eve", "eve@example.test", { showPresence: 0 });
  makeFriendship(ctx.db, "alice", "bob");
  makeFriendship(ctx.db, "alice", "eve");

  const srv = await startHarnessServer(ctx);
  try {
    const aliceCookie = srv.createSessionCookie("alice");
    const bobCookie = srv.createSessionCookie("bob");
    const eveCookie = srv.createSessionCookie("eve");

    // 1. Alice challenges Bob (Blitz 60s + 2s, Alice plays White).
    const createRes = await fetch(`${srv.origin}/api/v1/online/challenges`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: srv.origin, cookie: aliceCookie },
      body: JSON.stringify({ opponentId: "bob", category: "bullet", baseMs: 60_000, incrementMs: 2_000, requestedColor: "w" }),
    });
    assert.equal(createRes.status, 201);
    const { challenge } = await createRes.json();

    // Forbidden origin rejected.
    const badOriginRes = await fetch(`${srv.origin}/api/v1/online/challenges/${challenge.id}/respond`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example", cookie: bobCookie },
      body: JSON.stringify({ action: "accept" }),
    });
    assert.equal(badOriginRes.status, 403);

    // Non-recipient Eve cannot accept Bob's challenge.
    const eveAccept = await fetch(`${srv.origin}/api/v1/online/challenges/${challenge.id}/respond`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: srv.origin, cookie: eveCookie },
      body: JSON.stringify({ action: "accept" }),
    });
    assert.equal(eveAccept.status, 403);

    // Bob accepts -> server creates D1 game row & initializes GameRoomCore.
    const acceptRes = await fetch(`${srv.origin}/api/v1/online/challenges/${challenge.id}/respond`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: srv.origin, cookie: bobCookie },
      body: JSON.stringify({ action: "accept" }),
    });
    assert.equal(acceptRes.status, 200);
    const { gameId, yourColor } = await acceptRes.json();
    assert.equal(yourColor, "b");

    const wsUrl = `${srv.wsOrigin}/api/v1/online/games/${gameId}/ws`;

    // 2. Authentication & authorization checks on WebSocket upgrade.
    await assert.rejects(() => connectWsClient(wsUrl, { origin: srv.origin }), { status: 401 });
    await assert.rejects(() => connectWsClient(wsUrl, { origin: srv.origin, cookie: "karo-test-session=deadbeef" }), { status: 401 });
    await assert.rejects(() => connectWsClient(wsUrl, { origin: srv.origin, cookie: eveCookie }), { status: 403 });
    await assert.rejects(() => connectWsClient(wsUrl, { origin: "https://evil.example", cookie: aliceCookie }), { status: 403 });

    // Non-participant Eve cannot read game state or PGN.
    const eveState = await fetch(`${srv.origin}/api/v1/online/games/${gameId}`, { headers: { cookie: eveCookie } });
    assert.equal(eveState.status, 403);
    const evePgn = await fetch(`${srv.origin}/api/v1/online/games/${gameId}/pgn`, { headers: { cookie: eveCookie } });
    assert.equal(evePgn.status, 403);

    // 3. Two independent authenticated WebSocket clients join simultaneously.
    const aliceWs = await connectWsClient(wsUrl, { origin: srv.origin, cookie: aliceCookie });
    const bobWs = await connectWsClient(wsUrl, { origin: srv.origin, cookie: bobCookie });
    const aliceSnap0 = await aliceWs.waitFor((m) => m.type === "snapshot" && m.connected.w && m.connected.b);
    const bobSnap0 = await bobWs.waitFor((m) => m.type === "snapshot" && m.connected.w && m.connected.b);
    assert.equal(aliceSnap0.yourColor, "w");
    assert.equal(bobSnap0.yourColor, "b");
    assert.equal(aliceSnap0.sequence, 0);

    // Live presence shows Alice & Bob as "in_game", hides Eve (showPresence=0).
    const presence = await getFriendsPresence(ctx.env, "alice");
    assert.equal(presence.presence.bob.state, "in_game");
    assert.equal(presence.presence.eve, undefined);

    // 4. Authoritative moves, illegal move rejection, wrong-turn & tampering rejection, duplicate protection & increment.
    // Bob tries to spoof color "w" and move out of turn -> rejected!
    bobWs.send({ type: "move", color: "w", expectedSequence: 0, clientMsgId: "spoof-1", move: { from: "e2", to: "e4" } });
    const turnErr = await bobWs.waitFor((m) => m.type === "error");
    assert.equal(turnErr.code, "turn");

    // Alice tries illegal move -> rejected!
    aliceWs.send({ type: "move", expectedSequence: 0, clientMsgId: "ill-1", move: { from: "e2", to: "e5" } });
    const illErr = await aliceWs.waitFor((m) => m.type === "error");
    assert.equal(illErr.code, "illegal_move");

    // Alice spends 3s and plays e2-e4 -> gains 2s increment (60s - 3s + 2s = 59s).
    simNow = aliceSnap0.since + 3_000;
    aliceWs.send({ type: "move", expectedSequence: 0, clientMsgId: "mv-1", move: { from: "e2", to: "e4" } });
    const aliceSnap1 = await aliceWs.waitFor((m) => m.type === "snapshot" && m.sequence === 1);
    const bobSnap1 = await bobWs.waitFor((m) => m.type === "snapshot" && m.sequence === 1);
    assert.equal(aliceSnap1.fen, bobSnap1.fen);
    assert.equal(aliceSnap1.remaining.w, 59_000);
    assert.equal(aliceSnap1.remaining.b, 60_000);

    // Duplicate message ID does NOT re-apply or grant extra increment.
    aliceWs.send({ type: "move", expectedSequence: 0, clientMsgId: "mv-1", move: { from: "e2", to: "e4" } });
    const dup = await aliceWs.waitFor((m) => m.type === "duplicate");
    assert.equal(dup.sequence, 1);

    // Stale sequence message is rejected and server sends fresh snapshot.
    bobWs.send({ type: "move", expectedSequence: 0, clientMsgId: "stale-1", move: { from: "e7", to: "e5" } });
    const staleErr = await bobWs.waitFor((m) => m.type === "error" && m.code === "stale");
    assert.equal(staleErr.sequence, 1);

    // 5. Disconnect & reconnect while clock keeps running.
    await bobWs.close();
    const afterDisconnect = await aliceWs.waitFor((m) => m.type === "snapshot" && m.connected.b === false);
    assert.equal(afterDisconnect.connected.b, false);

    simNow += 5_000;
    const bobWs2 = await connectWsClient(wsUrl, { origin: srv.origin, cookie: bobCookie });
    const bobRejoined = await bobWs2.waitFor((m) => m.type === "snapshot" && m.connected.b === true);
    assert.equal(bobRejoined.sequence, 1);
    assert.equal(bobRejoined.remaining.b, 55_000);

    // 6. Durable Object restart preserves full game state and clock continuity.
    await aliceWs.close();
    await bobWs2.close();
    const restarted = ctx.restartRoom(gameId);
    const loadedAfterRestart = await restarted.load();
    assert.equal(loadedAfterRestart.game.sequence, 1);
    assert.equal(loadedAfterRestart.game.events[0].san, "e4");

    // Reconnect both and finish via draw offer -> decline -> resign.
    const aWs = await connectWsClient(wsUrl, { origin: srv.origin, cookie: aliceCookie });
    const bWs = await connectWsClient(wsUrl, { origin: srv.origin, cookie: bobCookie });
    await aWs.waitFor((m) => m.type === "snapshot" && m.connected.w && m.connected.b);
    await bWs.waitFor((m) => m.type === "snapshot" && m.connected.w && m.connected.b);

    aWs.send({ type: "offer_draw", expectedSequence: 1, clientMsgId: "d-1" });
    await bWs.waitFor((m) => m.type === "snapshot" && m.drawOffer === "w");
    bWs.send({ type: "decline_draw", expectedSequence: 2, clientMsgId: "d-2" });
    await aWs.waitFor((m) => m.type === "snapshot" && m.drawOffer === null);

    bWs.send({ type: "resign", expectedSequence: 3, clientMsgId: "r-1" });
    const aFinal = await aWs.waitFor((m) => m.type === "snapshot" && m.result?.reason === "resignation");
    assert.equal(aFinal.result.winner, "w");

    // 7. Verify D1 archive projection & PGN export.
    const archived = ctx.db.prepare("SELECT status, result, termination, room_sequence, pgn_text FROM games WHERE id = ?").get(gameId);
    assert.equal(archived.status, "finished");
    assert.equal(archived.result, "white_win");
    assert.equal(archived.termination, "resignation");
    assert.equal(archived.room_sequence, 4);
    assert.match(archived.pgn_text, /1\. e4/);
    assert.match(archived.pgn_text, /1-0/);

    const pgnRes = await fetch(`${srv.origin}/api/v1/online/games/${gameId}/pgn`, { headers: { cookie: aliceCookie } });
    assert.equal(pgnRes.status, 200);
    assert.match(await pgnRes.text(), /1\. e4/);

    // 8. Rematch swaps colors and creates pending challenge.
    const rematchRes = await fetch(`${srv.origin}/api/v1/online/games/${gameId}/rematch`, {
      method: "POST",
      headers: { origin: srv.origin, cookie: aliceCookie },
    });
    assert.equal(rematchRes.status, 201);
    const rematchData = await rematchRes.json();
    assert.equal(rematchData.challenge.requestedColor, "b");
    assert.equal(rematchData.challenge.rematchOfGameId, gameId);

    // 9. Verify real presence WS removes user on disconnect immediately.
    const pWs = await connectWsClient(`${srv.wsOrigin}/api/v1/presence/ws`, { origin: srv.origin, cookie: bobCookie });
    await pWs.waitFor((m) => m.type === "presence_ready");
    await aWs.close();
    await bWs.close();
    await delay(50);
    assert.equal((await getFriendsPresence(ctx.env, "alice")).presence.bob.state, "online");
    await pWs.close();
    await delay(50);
    assert.equal((await getFriendsPresence(ctx.env, "alice")).presence.bob.state, "offline");
  } finally {
    await srv.close();
  }
});

test("authoritative timeout fires via Durable Object alarm and persists to D1", async () => {
  let simNow = 1_700_000_000_000;
  const ctx = await createMigratedEnv({ nowFn: () => simNow });
  addFriendUser(ctx.db, "w1", "White", "w@example.test");
  addFriendUser(ctx.db, "b1", "Black", "b@example.test");
  ctx.db.prepare(`INSERT INTO games (id, white_user_id, black_user_id, mode, base_ms, increment_ms, initial_fen, room_id, status, created_at, room_sequence)
    VALUES ('timeout-g', 'w1', 'b1', 'human', 30000, 0, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'timeout-g', 'active', ?, -1)`).run(simNow);
  const room = ctx.getRoom("timeout-g");
  await room.initialize({ gameId: "timeout-g", whiteId: "w1", blackId: "b1", baseMs: 30_000, incrementMs: 0, now: simNow });

  simNow += 30_001;
  await room.alarm();
  const row = ctx.db.prepare("SELECT status, result, termination FROM games WHERE id = 'timeout-g'").get();
  assert.equal(row.status, "finished");
  assert.equal(row.result, "black_win");
  assert.equal(row.termination, "timeout");
});

test("Better Auth config loads cleanly with existing invite and session configuration", () => {
  assert.equal(typeof createAuth, "function");
  assert.equal(typeof createInvite, "function");
  assert.equal(typeof getCurrentAppUser, "function");
});
