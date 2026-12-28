import test from "node:test";
import assert from "node:assert/strict";
import { avatars, emptyProfiles, readProfiles, saveProfiles, putProfile, findPlayers, importedStats } from "../../src/local-profiles.mjs";

test("local profile and avatar persist independently of account data", () => {
  const map = new Map(), storage = { getItem: (k) => map.get(k), setItem: (k, v) => map.set(k, v) };
  let data = putProfile(emptyProfiles(), { name: "Alex", handle: "alex", bio: "Schach", avatar: avatars[0] }, true);
  data = putProfile(data, { ...data.own, avatar: avatars[2], name: "Alex A" }, true);
  assert.equal(saveProfiles(storage, data), true);
  assert.equal(readProfiles(storage).own.avatar, avatars[2]);
  assert.equal(readProfiles(storage).own.name, "Alex A");
  assert.equal(saveProfiles(null, data), false);
});

test("directory filters and identifies own profile without invented entries", () => {
  let data = putProfile(emptyProfiles(), { name: "Alex", handle: "alex", avatar: avatars[0] }, true);
  data = putProfile(data, { name: "Sam", handle: "sam", avatar: avatars[1] });
  assert.equal(findPlayers(data, "alex")[0].own, true);
  assert.equal(findPlayers(data, "sam")[0].own, false);
  assert.equal(findPlayers(data, "missing").length, 0);
  assert.throws(() => putProfile(data, { name: "Other", handle: "sam", avatar: avatars[0] }));
});

test("empty and imported statistics remain distinct from account statistics", () => {
  assert.deepEqual(importedStats([]), { total: 0, win: 0, loss: 0, draw: 0, success: null, byTime: {} });
  const stats = importedStats([{ result: "win", timeControl: "300+3" }, { result: "draw", timeControl: null }]);
  assert.equal(stats.success, 50); assert.deepEqual(stats.byTime, { "300+3": 1, Unbekannt: 1 });
  assert.deepEqual(readProfiles(null), emptyProfiles());
});
