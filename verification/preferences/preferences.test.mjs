import test from "node:test";
import assert from "node:assert/strict";
import { defaults, SETTINGS_KEY, NOTICE_KEY, readSettings, writeSettings, resetSetting,
  createNotice, readNotices, writeNotices, relativeTime } from "../../src/preferences.mjs";

const memory = () => { const map = new Map(); return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) }; };
test("settings persist, restore and reset without touching unrelated data", () => {
  const store = memory(); store.setItem("other.data", "keep");
  let settings = readSettings(store); settings.fontScale = 150; settings.boardCoordinates = false; settings.notifications.social = false;
  assert.equal(writeSettings(store, settings), true);
  assert.equal(readSettings(store).fontScale, 150); assert.equal(readSettings(store).notifications.social, false);
  settings = resetSetting(store, settings, "fontScale"); assert.equal(settings.fontScale, defaults.fontScale);
  assert.equal(store.getItem("other.data"), "keep"); assert.equal(store.getItem(SETTINGS_KEY) !== null, true);
});
test("corrupt settings safely return defaults and unavailable storage fails", () => {
  const store = memory(); store.setItem(SETTINGS_KEY, '{"fontScale":500,"notifications":{"game":"yes"}}');
  assert.deepEqual(readSettings(store), defaults); assert.equal(writeSettings(null, {}), false);
  assert.throws(() => resetSetting(store, {}, "other-data"));
});
test("notification categories, filtering, read and delete persistence", () => {
  const store = memory();
  const notice = createNotice(store, { category: "game", title: "Zug", body: "Weiß zog", at: 1000 });
  assert.equal(readNotices(store).length, 1); assert.equal(notice.read, false);
  assert.equal(writeNotices(store, readNotices(store).map((n) => ({ ...n, read: true }))), true);
  assert.equal(readNotices(store)[0].read, true);
  assert.equal(writeNotices(store, []), true); assert.deepEqual(readNotices(store), []);
  assert.throws(() => createNotice(store, { category: "unknown", title: "x" }));
});
test("disabled categories do not create notices and relative time is clear", () => {
  const store = memory(), settings = readSettings(store); settings.notifications.system = false; writeSettings(store, settings);
  assert.equal(createNotice(store, { category: "system", title: "Hinweis" }), null);
  assert.equal(createNotice(store, { category: "social", title: "Freund", at: 1000 }).title, "Freund");
  assert.equal(relativeTime(1000, 1000), "Gerade eben"); assert.equal(relativeTime(1000, 61_000), "Vor 1 Min.");
});
