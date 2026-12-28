import { createGameState, applyGameAction, restoreRules } from "./online-game-state.mjs";

const KEY = "game-room:v1";

// Storage adapter for a future room coordinator. It does not expose a network endpoint.
export class GameRoomStorage {
  constructor(storage) { this.storage = storage; }

  async initialize({ gameId, whiteId, blackId, baseMs, incrementMs, now, fen }) {
    if (!whiteId || !blackId || whiteId === blackId) throw new Error("Two distinct players required");
    const game = createGameState({ baseMs, incrementMs, now, fen });
    return this.storage.transaction(async (txn) => {
      const existing = await txn.get(KEY);
      if (existing) return { error: "already_initialized", room: existing };
      const room = { schemaVersion: 1, ...(gameId ? { gameId } : {}), createdAt: now, whiteId, blackId, game };
      await txn.put(KEY, room);
      return { error: null, room };
    });
  }

  async load() {
    const room = await this.storage.get(KEY);
    if (!room) return null;
    if (room.schemaVersion !== 1) throw new Error("Unsupported room schema");
    restoreRules(room.game);
    return room;
  }

  async apply(action, now) {
    return this.storage.transaction(async (txn) => {
      const room = await txn.get(KEY);
      if (!room) return { error: "not_initialized", room: null };
      if (room.schemaVersion !== 1) throw new Error("Unsupported room schema");
      const result = applyGameAction(room.game, action, now);
      if (result.error || result.state === room.game) return { error: result.error, room };
      const next = { ...room, game: result.state };
      await txn.put(KEY, next);
      return { error: null, room: next };
    });
  }
}
