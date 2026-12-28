import { DurableObject } from "cloudflare:workers";
import { GameRoomStorage } from "./game-room-storage.mjs";
import { projectGame } from "./game-room-projection.mjs";

// Storage coordinator only. No public game route is registered by the application.
export class GameRoomObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.db = env.DB;
    this.room = new GameRoomStorage(ctx.storage);
  }

  async initialize(options) {
    if (this.db && options.gameId) await this.ctx.storage.setAlarm(Date.now() + 1000);
    const result = await this.room.initialize(options);
    if (!result.error) await this.project(result.room);
    return result;
  }
  load() { return this.room.load(); }
  async apply(action, now) {
    const room = await this.room.load();
    if (this.db && room?.gameId) await this.ctx.storage.setAlarm(Date.now() + 1000);
    const result = await this.room.apply(action, now);
    if (!result.error && result.room) await this.project(result.room);
    return result;
  }

  async project(room) {
    if (!this.db || !room?.gameId) return;
    try { await projectGame(this.db, room); }
    catch { console.warn("Game projection deferred to alarm"); }
  }

  async alarm() {
    const room = await this.room.load();
    if (this.db && room?.gameId && await projectGame(this.db, room)) {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }
}
