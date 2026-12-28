import test from "node:test";
import assert from "node:assert/strict";
import { GameRoomStorage } from "../../src/game-room-storage.mjs";

// Transactional in-memory stand-in. This is not a Cloudflare runtime test.
class MemoryStorage {
  data = new Map();
  tail = Promise.resolve();
  async get(key) { return structuredClone(this.data.get(key)); }
  transaction(fn) {
    const operation = this.tail.then(async () => {
      const pending = new Map(this.data);
      const result = await fn({
        get: async (key) => structuredClone(pending.get(key)),
        put: async (key, value) => { pending.set(key, structuredClone(value)); }
      });
      this.data = pending;
      return result;
    });
    this.tail = operation.catch(() => {});
    return operation;
  }
}

const options = { whiteId: "white", blackId: "black", baseMs: 60_000, incrementMs: 1000, now: 1000 };

test("initialization is single-use and state survives adapter recreation", async () => {
  const storage = new MemoryStorage();
  const first = new GameRoomStorage(storage);
  const results = await Promise.all([first.initialize(options), first.initialize(options)]);
  assert.deepEqual(results.map((result) => result.error), [null, "already_initialized"]);
  const restored = await new GameRoomStorage(storage).load();
  assert.equal(restored.whiteId, "white");
  assert.equal(restored.game.since, 1000);
});

test("concurrent game actions serialize and the winning position persists", async () => {
  const storage = new MemoryStorage();
  const room = new GameRoomStorage(storage);
  await room.initialize(options);
  const actions = ["e4", "d4"].map((move) => ({ type: "move", color: "w", move, expectedSequence: 0 }));
  const results = await Promise.all(actions.map((action) => room.apply(action, 2000)));
  assert.deepEqual(results.map((result) => result.error), [null, "stale"]);
  const restored = await new GameRoomStorage(storage).load();
  assert.equal(restored.game.sequence, 1);
  assert.equal(restored.game.moves.length, 1);
  assert.equal(restored.game.events[0].san, "e4");
});

test("rejected moves do not write a changed position", async () => {
  const storage = new MemoryStorage();
  const room = new GameRoomStorage(storage);
  await room.initialize(options);
  const before = await room.load();
  const result = await room.apply({ type: "move", color: "w", move: "e5", expectedSequence: 0 }, 2000);
  assert.equal(result.error, "illegal_move");
  assert.deepEqual(await room.load(), before);
});

test("timeout persists across adapter recreation", async () => {
  const storage = new MemoryStorage();
  const room = new GameRoomStorage(storage);
  await room.initialize(options);
  const result = await room.apply({ type: "tick", expectedSequence: 0 }, 61_000);
  assert.deepEqual(result.room.game.result, { reason: "timeout", winner: "b" });
  assert.deepEqual((await new GameRoomStorage(storage).load()).game.result, result.room.game.result);
});
