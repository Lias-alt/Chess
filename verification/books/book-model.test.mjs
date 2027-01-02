import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { trainingPuzzles } from "../../src/puzzle-content.mjs";
import { courses, allLessons } from "../../src/learning-content.mjs";
import { STUDIO_MEDIA, puzzleStageThemeFor, worldThemeFor } from "../../src/path-visuals.mjs";
import {
  clampSpreadIndex,
  buildPuzzleBookSpreads,
  buildLearningBookSpreads,
  findPuzzleSpreadIndex,
  findNextOpenPuzzleSpreadIndex,
  findLessonStepSpreadIndex,
  findNextOpenLearningSpreadIndex,
  readBookmark,
  writeBookmark,
} from "../../src/book-model.mjs";

const root = resolve(import.meta.dirname, "../..");

test("both bespoke leather book cover images exist on disk", () => {
  for (const url of [STUDIO_MEDIA.puzzleBookCover, STUDIO_MEDIA.learnBookCover]) {
    assert.ok(url.startsWith("/src/assets/images/book_cover_"));
    assert.ok(existsSync(resolve(root, `.${url}`)), `Missing cover image: ${url}`);
  }
});

test("buildPuzzleBookSpreads indexes TOC + 11 chapters + all 133 puzzles", () => {
  const stages = ["Einfach", "Mittel", "Schwer"].flatMap((level) => {
    const group = trainingPuzzles.filter((p) => p.level === level);
    return Array.from({ length: Math.ceil(group.length / 16) }, (_, i) => group.slice(i * 16, (i + 1) * 16));
  });
  const { spreads, chapters, totalTasks } = buildPuzzleBookSpreads(stages, puzzleStageThemeFor);
  assert.equal(chapters.length, 11);
  assert.equal(totalTasks, trainingPuzzles.length);
  assert.equal(spreads.length, 1 + 11 + trainingPuzzles.length);
  assert.equal(spreads[0].type, "toc");
  const ids = new Set(spreads.map((s) => s.id));
  assert.equal(ids.size, spreads.length);
  const firstPuzzle = trainingPuzzles[0];
  assert.equal(findPuzzleSpreadIndex(spreads, firstPuzzle.id), 2);
  assert.equal(findNextOpenPuzzleSpreadIndex(spreads, new Set()), 2);
  assert.equal(findNextOpenPuzzleSpreadIndex(spreads, new Set([firstPuzzle.id])), 3);
  assert.equal(clampSpreadIndex(-5, spreads.length), 0);
  assert.equal(clampSpreadIndex(9999, spreads.length), spreads.length - 1);
});

test("buildLearningBookSpreads indexes TOC + 5 courses + every lesson step", () => {
  const { spreads, chapters, totalLessons, totalSteps } = buildLearningBookSpreads(courses, worldThemeFor);
  assert.equal(chapters.length, 5);
  assert.equal(totalLessons, allLessons().length);
  const expectedSteps = allLessons().reduce((sum, l) => sum + l.steps.length, 0);
  assert.equal(totalSteps, expectedSteps);
  assert.equal(spreads.length, 1 + 5 + expectedSteps);
  assert.equal(spreads[0].type, "toc");
  const moveSpreads = spreads.filter((s) => s.type === "lesson-step" && s.step.type === "move");
  const explainSpreads = spreads.filter((s) => s.type === "lesson-step" && s.step.type === "explain");
  assert.ok(moveSpreads.every((s) => s.hasBoard === true));
  assert.ok(explainSpreads.every((s) => s.hasBoard === false));
  const firstLesson = allLessons()[0];
  assert.equal(findLessonStepSpreadIndex(spreads, firstLesson.id, 0), 2);
  const stepCountFn = (lesson, prog) => prog.lessons[lesson.id] ?? 0;
  assert.equal(findNextOpenLearningSpreadIndex(spreads, stepCountFn, { lessons: {} }), 2);
  assert.equal(findNextOpenLearningSpreadIndex(spreads, stepCountFn, { lessons: { [firstLesson.id]: 1 } }), 3);
});

test("bookmark storage round trips cleanly and handles invalid data", () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  assert.equal(readBookmark(storage, "k"), null);
  assert.equal(writeBookmark(storage, "k", { spreadId: "puzzle-abc" }), true);
  assert.deepEqual(readBookmark(storage, "k"), { spreadId: "puzzle-abc" });
  map.set("k", "{broken");
  assert.equal(readBookmark(storage, "k"), null);
});
