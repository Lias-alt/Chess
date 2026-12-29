import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TIME_OPTION,
  findTimeOption,
  readSelectedTime,
  saveSelectedTime,
  timeIconGlyph,
} from "../../src/time-control.mjs";
import {
  computePuzzlePathNodes,
  computeLearningPathWorlds,
  worldThemeFor,
} from "../../src/path-visuals.mjs";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("time-control: defaults, findTimeOption, save/read custom time", () => {
  const storage = memoryStorage();
  assert.deepEqual(readSelectedTime(storage), DEFAULT_TIME_OPTION);
  assert.equal(findTimeOption("3+2").label, "3+2");
  assert.equal(findTimeOption("unknown").id, "5+0");

  saveSelectedTime(storage, findTimeOption("10+0"));
  assert.equal(readSelectedTime(storage).id, "10+0");

  saveSelectedTime(storage, { id: "custom", label: "7+3", baseSec: 420, incSec: 3, category: "Custom" });
  const custom = readSelectedTime(storage);
  assert.equal(custom.id, "custom");
  assert.equal(custom.label, "7+3");
  assert.equal(custom.baseSec, 420);
  assert.equal(timeIconGlyph("Blitz"), "⚡");
});

test("path-visuals: computePuzzlePathNodes marks solved, current, open, and cloud tiers", () => {
  const puzzles = [{ id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "p4" }];
  const { nodes, totalReal } = computePuzzlePathNodes(puzzles, new Set(["p1"]));
  assert.equal(totalReal, 4);
  assert.equal(nodes.length, 12);
  assert.equal(nodes[0].state, "solved");
  assert.equal(nodes[1].state, "current");
  assert.equal(nodes[2].state, "open");
  assert.equal(nodes[3].state, "open");
  assert.equal(nodes[4].state, "cloud");
  assert.equal(nodes[11].isCloudTier, true);
});

test("path-visuals: computeLearningPathWorlds marks completed and first unfinished as next", () => {
  const courses = [
    {
      id: "foundations",
      chapters: [
        {
          lessons: [
            { id: "l1", steps: [1, 2] },
            { id: "l2", steps: [1, 2] },
          ],
        },
      ],
    },
    {
      id: "tactics",
      chapters: [{ lessons: [{ id: "l3", steps: [1] }] }],
    },
  ];
  const progress = { l1: 2, l2: 1, l3: 0 };
  const worlds = computeLearningPathWorlds(courses, (lesson, p) => p[lesson.id] ?? 0, progress);
  assert.equal(worlds.length, 2);
  assert.equal(worlds[0].theme.tile, worldThemeFor("foundations").tile);
  assert.equal(worlds[0].items[0].state, "completed");
  assert.equal(worlds[0].items[1].state, "next");
  assert.equal(worlds[1].items[0].state, "open");
});
