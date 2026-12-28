import test from "node:test";
import assert from "node:assert/strict";
import { courses, allLessons, allTasks } from "../../src/learning-content.mjs";
import { readProgress, saveProgress, checkStep, checkSolution, courseProgress, recordAnswer, queueReview, finishReviewTask } from "../../src/learning-progress.mjs";

const memory = () => { const data = new Map(); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };

test("course library covers the planned categories and has several useful lessons per course", () => {
  assert.deepEqual(new Set(courses.map((course) => course.category)), new Set(["Grundlagen", "Taktik", "Strategie", "Endspiele", "Eröffnungen"]));
  assert.ok(courses.every((course) => course.goals.length >= 2 && course.chapters.some((part) => part.lessons.length >= 2)));
  assert.ok(courses.some((course) => course.level === "Anfänger") && courses.some((course) => course.level === "Fortgeschritten") && courses.some((course) => course.level === "Experte"));
  assert.ok(allLessons().length >= 10);
});

test("every authored solution line is legal and each accepted alternative is recognized", () => {
  for (const { step } of allTasks()) {
    assert.ok(step.solutions.length > 0);
    for (const line of step.solutions) assert.equal(checkSolution(step, line), true, `${step.id}: ${line.join(" ")}`);
    assert.equal(checkStep(step, step.solutions[0][0]), true);
    assert.equal(checkStep(step, "not-a-move"), false);
  }
  const first = allTasks().find((task) => task.taskId === "board-and-pieces:first-center").step;
  assert.equal(checkSolution(first, ["e4"]), true);
  assert.equal(checkSolution(first, ["d4"]), true);
  assert.equal(checkSolution(first, ["a3"]), false);
});

test("progress stores course starts, answer totals and lesson completion and resumes safely", () => {
  const storage = memory(), progress = readProgress(storage);
  progress.started.push("board-and-pieces"); progress.last = "board-and-pieces"; progress.lessons["board-and-pieces"] = 3;
  recordAnswer(progress, "board-and-pieces:first-center", true);
  recordAnswer(progress, "board-and-pieces:first-center", false);
  assert.equal(saveProgress(storage, progress), true);
  const restored = readProgress(storage), course = courses.find((item) => item.id === "foundations");
  assert.equal(restored.last, "board-and-pieces");
  assert.equal(restored.stats.correct, 1); assert.equal(restored.stats.incorrect, 1);
  assert.deepEqual(courseProgress(course, restored), { completed: 1, started: 1, total: 2, percent: 50 });
});

test("wrong tasks enter review; successful retries remove them and count once", () => {
  const progress = readProgress(memory()), id = "board-and-pieces:first-center";
  recordAnswer(progress, id, false); recordAnswer(progress, id, false);
  assert.deepEqual(progress.reviewQueue, [id]);
  recordAnswer(progress, id, true, { review: true });
  assert.deepEqual(progress.reviewQueue, [id]);
  assert.equal(finishReviewTask(progress, id), true);
  assert.equal(finishReviewTask(progress, id), false);
  assert.equal(progress.stats.reviewCompleted, 1);
  assert.deepEqual(progress.reviewQueue, []);
});

test("corrupt and stale local progress is clamped to known lessons and tasks", () => {
  assert.deepEqual(readProgress(null), { lessons: {}, started: [], last: null, stats: { correct: 0, incorrect: 0, reviewCompleted: 0 }, reviewQueue: [] });
  assert.equal(saveProgress(null, {}), false);
  const stale = readProgress({ getItem: () => JSON.stringify({ lessons: { "board-and-pieces": 999, unknown: 2 }, started: ["unknown", "special-moves"], last: "unknown", stats: { correct: -5, incorrect: "100", reviewCompleted: 4 }, reviewQueue: ["unknown", "special-moves:en-passant"] }) });
  assert.deepEqual(stale.lessons, {});
  assert.deepEqual(stale.started, ["special-moves"]);
  assert.equal(stale.last, null); assert.deepEqual(stale.stats, { correct: 0, incorrect: 0, reviewCompleted: 4 });
  assert.deepEqual(stale.reviewQueue, ["special-moves:en-passant"]);
});
