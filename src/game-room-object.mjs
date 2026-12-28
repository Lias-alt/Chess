import { DurableObject } from "cloudflare:workers";
import { GameRoomCore } from "./game-room-core.mjs";

// Durable Object wrapper delegating authoritative game coordination and WebSockets to GameRoomCore.
export class GameRoomObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.db = env.DB;
    const storage = {
      get: (key) => ctx.storage.get(key),
      put: (key, value) => ctx.storage.put(key, value),
      delete: (key) => ctx.storage.delete(key),
      transaction: (fn) => ctx.storage.transaction(fn),
      setAlarm: (ts) => ctx.storage.setAlarm(ts),
      deleteAlarm: () => ctx.storage.deleteAlarm(),
      acceptWebSocket: (ws, tags) => ctx.acceptWebSocket(ws, tags),
      getWebSockets: () => ctx.getWebSockets(),
    };
    const presence = env.PRESENCE
      ? async (payload) => {
          const stub = env.PRESENCE.get(env.PRESENCE.idFromName("global"));
          await stub.fetch(new Request("http://internal/internal/update", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          }));
        }
      : null;
    this.core = new GameRoomCore(storage, {
      db: env.DB,
      now: Date.now,
      webSocketPair: () => new WebSocketPair(),
      presence,
    });
  }

  initialize(options) { return this.core.initialize(options); }
  load() { return this.core.load(); }
  apply(action, now) { return this.core.apply(action, now); }
  project(room) { return this.core.project(room); }
  alarm() { return this.core.alarm(); }
  fetch(request) { return this.core.fetch(request); }
  webSocketMessage(ws, message) { return this.core.webSocketMessage(ws, message); }
  webSocketClose(ws) { return this.core.webSocketClose(ws); }
  webSocketError(ws) { return this.core.webSocketError(ws); }
}
