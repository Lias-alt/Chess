import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defaults, boardThemes, pieceSets, readSettings, SETTINGS_KEY } from "../../src/preferences.mjs";
import { parseBackup, BACKUP_FORMAT, BACKUP_VERSION } from "../../src/local-backup.mjs";
import { courses } from "../../src/learning-content.mjs";
import { STUDIO_WORLD_THEMES, PUZZLE_HERO_IMAGE, computeSerpentineCoords, buildSerpentinePathD } from "../../src/path-visuals.mjs";

const memStorage = (init = {}) => {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
};

test("new luxury board themes and custom piece sets are default and selectable", () => {
  assert.equal(defaults.boardTheme, "walnut");
  assert.equal(defaults.pieceSet, "staunton-pro");
  assert.deepEqual(Object.keys(boardThemes), ["walnut", "slate", "emerald", "classic"]);
  assert.deepEqual(Object.keys(pieceSets), ["staunton-pro", "wood-sculpt", "modern-geo"]);

  for (const theme of Object.keys(boardThemes)) {
    const s = readSettings(memStorage({ [SETTINGS_KEY]: JSON.stringify({ boardTheme: theme }) }));
    assert.equal(s.boardTheme, theme);
  }
  for (const piece of Object.keys(pieceSets)) {
    const s = readSettings(memStorage({ [SETTINGS_KEY]: JSON.stringify({ pieceSet: piece }) }));
    assert.equal(s.pieceSet, piece);
  }
});

test("legacy jade/staunty/standard preferences migrate seamlessly to new defaults", () => {
  const migrated = readSettings(memStorage({ [SETTINGS_KEY]: JSON.stringify({ boardTheme: "jade", pieceSet: "staunty" }) }));
  assert.equal(migrated.boardTheme, "walnut");
  assert.equal(migrated.pieceSet, "staunton-pro");

  const migratedStandard = readSettings(memStorage({ [SETTINGS_KEY]: JSON.stringify({ boardTheme: "slate", pieceSet: "standard" }) }));
  assert.equal(migratedStandard.boardTheme, "slate");
  assert.equal(migratedStandard.pieceSet, "staunton-pro");
});

test("backup validator accepts both legacy and new board themes and piece sets", () => {
  const make = (prefs) => JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: "2027-01-01T00:00:00.000Z",
    data: { [SETTINGS_KEY]: prefs },
  });
  assert.doesNotThrow(() => parseBackup(make({ boardTheme: "jade", pieceSet: "staunty" })));
  assert.doesNotThrow(() => parseBackup(make({ boardTheme: "emerald", pieceSet: "wood-sculpt" })));
  assert.doesNotThrow(() => parseBackup(make({ boardTheme: "classic", pieceSet: "modern-geo" })));
  assert.throws(() => parseBackup(make({ boardTheme: "neon-slop" })));
  assert.throws(() => parseBackup(make({ pieceSet: "broken-set" })));
});

test("all studio chapter images and custom piece SVG sprites exist on disk", () => {
  const root = resolve(import.meta.dirname, "../..");
  for (const course of courses) {
    const theme = STUDIO_WORLD_THEMES[course.id];
    assert.ok(theme?.image, `Missing studio image for course ${course.id}`);
    assert.ok(existsSync(resolve(root, `.${theme.image}`)), `Image file missing: ${theme.image}`);
  }
  assert.ok(existsSync(resolve(root, `.${PUZZLE_HERO_IMAGE}`)), `Puzzle hero missing: ${PUZZLE_HERO_IMAGE}`);
  for (const key of Object.keys(pieceSets)) {
    const spritePath = resolve(root, `src/assets/pieces/${key}.svg`);
    assert.ok(existsSync(spritePath), `Piece sprite missing: ${spritePath}`);
  }
});

test("serpentine puzzle path reverses row direction and produces smooth SVG curve", () => {
  const layout = computeSerpentineCoords(16, 4);
  assert.equal(layout.coords.length, 16);
  // Row 0 runs left -> right
  assert.ok(layout.coords[0].x < layout.coords[1].x && layout.coords[2].x < layout.coords[3].x);
  // Row 1 runs right -> left
  assert.equal(layout.coords[4].row, 1);
  assert.ok(layout.coords[4].x > layout.coords[5].x && layout.coords[6].x > layout.coords[7].x);
  // Path starts with M and uses cubic Bezier curves
  const d = buildSerpentinePathD(layout.coords);
  assert.ok(d.startsWith("M "));
  assert.equal((d.match(/C /g) ?? []).length, 15);
});
