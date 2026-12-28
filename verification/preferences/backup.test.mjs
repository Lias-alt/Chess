import test from "node:test";
import assert from "node:assert/strict";
import { createBackup, parseBackup, restoreBackup, BACKUP_VERSION } from "../../src/local-backup.mjs";

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (key) => map.has(key) ? map.get(key) : null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key), map };
}

test("versioned backup exports supported local data and restores into an empty profile", () => {
  const source = memory({ "karo.local-matches.v1": JSON.stringify({ matches: [{ id: "m1", game: { fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" } }], active: "m1" }), "karo.preferences.v1": JSON.stringify({ fontScale: 125, contrast: "high" }) });
  const backup = createBackup(source, new Date("2026-01-02T03:04:05.000Z"));
  assert.equal(backup.version, BACKUP_VERSION);
  assert.equal(backup.createdAt, "2026-01-02T03:04:05.000Z");
  assert.equal("auth.session.token" in backup.data, false);
  const restored = memory();
  assert.deepEqual(restoreBackup(restored, parseBackup(JSON.stringify(backup))), { restored: ["karo.local-matches.v1", "karo.preferences.v1"], conflicts: [] });
  assert.equal(restored.getItem("karo.local-matches.v1"), source.getItem("karo.local-matches.v1"));
});

test("damaged, unknown and unsupported backup data is rejected", () => {
  assert.throws(() => parseBackup("{"));
  const backup = { format: "karo-local-backup", version: 99, createdAt: new Date().toISOString(), data: {} };
  assert.throws(() => parseBackup(JSON.stringify(backup)), /Version/);
  backup.version = 1; backup.data["karo.preferences.v1"] = { fontScale: 900 };
  assert.throws(() => parseBackup(JSON.stringify(backup)), /Einstellung/);
  backup.data = { "auth.session.token": "secret" };
  assert.throws(() => parseBackup(JSON.stringify(backup)), /Unbekannter/);
});

test("restore does not partially overwrite any existing local data", () => {
  const target = memory({ "karo.preferences.v1": JSON.stringify({ fontScale: 100 }) });
  const backup = { format: "karo-local-backup", version: 1, createdAt: new Date().toISOString(), data: { "karo.preferences.v1": { fontScale: 125 }, "karo.puzzles.v1": {} } };
  const result = restoreBackup(target, backup);
  assert.deepEqual(result.restored, []);
  assert.deepEqual(result.conflicts, ["karo.preferences.v1"]);
  assert.equal(target.getItem("karo.puzzles.v1"), null);
});
