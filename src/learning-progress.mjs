import { StandardGame } from "./chess-rules.mjs";
import { allLessons, allTasks } from "./learning-content.mjs";

export const progressKey = "karo.learning.v1";
const lessons = allLessons();
const taskIds = new Set(allTasks().map((task) => task.taskId));
const emptyProgress = () => ({ lessons: {}, started: [], last: null, stats: { correct: 0, incorrect: 0, reviewCompleted: 0 }, reviewQueue: [] });
const boundedCount = (value) => Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 1_000_000) : 0;

export function readProgress(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(progressKey) ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyProgress();
    const progress = emptyProgress();
    for (const lesson of lessons) {
      const step = raw.lessons?.[lesson.id];
      if (Number.isInteger(step) && step >= 0 && step <= lesson.steps.length) progress.lessons[lesson.id] = step;
    }
    if (Array.isArray(raw.started)) progress.started = [...new Set(raw.started.filter((id) => lessons.some((item) => item.id === id)))];
    for (const [id, count] of Object.entries(progress.lessons)) if (count > 0 && !progress.started.includes(id)) progress.started.push(id);
    progress.last = lessons.some((item) => item.id === raw.last) ? raw.last : null;
    progress.stats = {
      correct: boundedCount(raw.stats?.correct),
      incorrect: boundedCount(raw.stats?.incorrect),
      reviewCompleted: boundedCount(raw.stats?.reviewCompleted)
    };
    if (Array.isArray(raw.reviewQueue)) progress.reviewQueue = [...new Set(raw.reviewQueue.filter((id) => typeof id === "string" && taskIds.has(id)))].slice(0, 500);
    return progress;
  } catch { return emptyProgress(); }
}

export function saveProgress(storage, progress) {
  try { storage?.setItem(progressKey, JSON.stringify(progress)); return Boolean(storage); } catch { return false; }
}

export function checkStep(step, move) {
  const game = new StandardGame(step.fen === "start" || !step.fen ? undefined : step.fen);
  const played = game.move(move);
  return Boolean(played && (step.solutions ?? [[step.move]]).some((line) => line[0] === played.san));
}
export function checkSolution(step, moves) {
  return (step.solutions ?? [[step.move]]).some((line) => {
    if (line.length !== moves.length) return false;
    const game = new StandardGame(step.fen === "start" || !step.fen ? undefined : step.fen);
    return line.every((expected, index) => { const played = game.move(moves[index]); return Boolean(played && played.san === expected); });
  });
}

export function lessonStepCount(lesson, progress) { return progress.lessons[lesson.id] ?? 0; }
export function courseProgress(course, progress) {
  const items = course.chapters.flatMap((item) => item.lessons);
  const completed = items.filter((item) => lessonStepCount(item, progress) === item.steps.length).length;
  const started = items.filter((item) => lessonStepCount(item, progress) > 0 || progress.started?.includes(item.id)).length;
  return { completed, started, total: items.length, percent: items.length ? Math.round(completed / items.length * 100) : 0 };
}

export function recordAnswer(progress, taskId, correct, { review = false } = {}) {
  if (!taskIds.has(taskId)) return false;
  if (correct) {
    progress.stats.correct++;
    if (!review) progress.reviewQueue = progress.reviewQueue.filter((id) => id !== taskId);
  } else {
    progress.stats.incorrect++;
    if (!progress.reviewQueue.includes(taskId)) progress.reviewQueue.push(taskId);
  }
  return true;
}

export function queueReview(progress, taskId) {
  if (!taskIds.has(taskId)) return false;
  if (!progress.reviewQueue.includes(taskId)) progress.reviewQueue.push(taskId);
  return true;
}

export function finishReviewTask(progress, taskId) {
  if (!progress.reviewQueue.includes(taskId)) return false;
  progress.reviewQueue = progress.reviewQueue.filter((id) => id !== taskId);
  progress.stats.reviewCompleted++;
  return true;
}
