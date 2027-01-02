/**
 * Pure spread model, navigation math, and bookmark storage helpers
 * for Karo's interactive hardcover chess books (Rätselbuch & Lehrbuch).
 */

export function clampSpreadIndex(index, total) {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const n = Math.trunc(Number(index) || 0);
  if (n < 0) return 0;
  if (n >= total) return total - 1;
  return n;
}

export function formatRoman(num) {
  const map = [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let n = Math.max(1, Math.trunc(num));
  let out = "";
  for (const [val, sym] of map) {
    while (n >= val) { out += sym; n -= val; }
  }
  return out;
}

/**
 * Build deterministic spread list for Band I — Das Rätselbuch.
 * Spread 0 is the Table of Contents, followed by each stage's chapter opener
 * and one interactive puzzle spread per task.
 */
export function buildPuzzleBookSpreads(stages, stageThemeFor) {
  const spreads = [];
  const chapters = [];

  spreads.push({
    id: "toc",
    type: "toc",
    chapterIndex: -1,
    hasBoard: false,
    pageLeft: "i",
    pageRight: "ii",
    runningLeft: "Das Rätselbuch",
    runningRight: "Inhaltsverzeichnis",
  });

  let folio = 1;
  let runningOffset = 0;

  stages.forEach((group, stageIndex) => {
    const theme = stageThemeFor(stageIndex);
    const startNumber = runningOffset + 1;
    const endNumber = runningOffset + group.length;
    const openerIndex = spreads.length;

    chapters.push({
      index: stageIndex,
      id: `stage-${stageIndex + 1}`,
      title: theme.title,
      subtitle: theme.subtitle,
      level: group[0]?.level ?? "",
      image: theme.image,
      pos: theme.pos || "76% 42%",
      startNumber,
      endNumber,
      count: group.length,
      openerIndex,
      firstTaskIndex: openerIndex + 1,
      compact: Boolean(theme.compact),
      finale: Boolean(theme.finale),
    });

    spreads.push({
      id: `chapter-${stageIndex + 1}`,
      type: "chapter",
      chapterIndex: stageIndex,
      chapter: chapters[stageIndex],
      hasBoard: false,
      pageLeft: String(folio++),
      pageRight: String(folio++),
      runningLeft: `Kapitel ${stageIndex + 1}`,
      runningRight: group[0]?.level ?? "Taktik",
    });

    group.forEach((puzzle, idxInStage) => {
      const number = runningOffset + idxInStage + 1;
      spreads.push({
        id: `puzzle-${puzzle.id}`,
        type: "puzzle",
        chapterIndex: stageIndex,
        chapter: chapters[stageIndex],
        puzzle,
        number,
        stagePos: idxInStage + 1,
        stageTotal: group.length,
        hasBoard: true,
        pageLeft: String(folio++),
        pageRight: String(folio++),
        runningLeft: `Kapitel ${stageIndex + 1} · ${theme.title}`,
        runningRight: `Aufgabe ${number}`,
      });
    });

    runningOffset += group.length;
  });

  return { spreads, chapters, totalTasks: runningOffset };
}

/**
 * Build deterministic spread list for Band II — Das Lehrbuch.
 * Spread 0 is the Table of Contents, followed by each course's chapter opener
 * and one spread per lesson step (explain or interactive move).
 */
export function buildLearningBookSpreads(courses, themeForCourse) {
  const spreads = [];
  const chapters = [];

  spreads.push({
    id: "toc",
    type: "toc",
    chapterIndex: -1,
    hasBoard: false,
    pageLeft: "i",
    pageRight: "ii",
    runningLeft: "Das Lehrbuch",
    runningRight: "Inhaltsverzeichnis",
  });

  let folio = 1;
  let totalLessons = 0;
  let totalSteps = 0;

  courses.forEach((course, courseIndex) => {
    const theme = themeForCourse(course.id);
    const lessons = course.chapters.flatMap((part) => part.lessons);
    const openerIndex = spreads.length;
    const stepCount = lessons.reduce((sum, l) => sum + l.steps.length, 0);

    chapters.push({
      index: courseIndex,
      id: course.id,
      course,
      title: course.title,
      subtitle: theme.subtitle,
      description: course.description,
      goals: course.goals ?? [],
      level: course.level,
      category: course.category,
      image: theme.image,
      lessons,
      lessonCount: lessons.length,
      stepCount,
      openerIndex,
      firstTaskIndex: openerIndex + 1,
    });

    spreads.push({
      id: `chapter-${course.id}`,
      type: "chapter",
      chapterIndex: courseIndex,
      chapter: chapters[courseIndex],
      hasBoard: false,
      pageLeft: String(folio++),
      pageRight: String(folio++),
      runningLeft: `Kapitel ${courseIndex + 1}`,
      runningRight: course.level,
    });

    lessons.forEach((lesson, lessonIdx) => {
      lesson.steps.forEach((step, stepIndex) => {
        spreads.push({
          id: `step-${lesson.id}-${step.id}`,
          type: "lesson-step",
          chapterIndex: courseIndex,
          chapter: chapters[courseIndex],
          course,
          lesson,
          lessonIdx,
          step,
          stepIndex,
          hasBoard: step.type === "move",
          pageLeft: String(folio++),
          pageRight: String(folio++),
          runningLeft: `Kapitel ${courseIndex + 1} · ${course.title}`,
          runningRight: lesson.title,
        });
      });
    });

    totalLessons += lessons.length;
    totalSteps += stepCount;
  });

  return { spreads, chapters, totalLessons, totalSteps };
}

export function findPuzzleSpreadIndex(spreads, puzzleId) {
  if (!puzzleId) return -1;
  return spreads.findIndex((s) => s.type === "puzzle" && s.puzzle.id === puzzleId);
}

export function findNextOpenPuzzleSpreadIndex(spreads, solvedSet) {
  const idx = spreads.findIndex((s) => s.type === "puzzle" && !solvedSet.has(s.puzzle.id));
  return idx >= 0 ? idx : 0;
}

export function findLessonStepSpreadIndex(spreads, lessonId, stepIndex = 0) {
  if (!lessonId) return -1;
  const exact = spreads.findIndex((s) => s.type === "lesson-step" && s.lesson.id === lessonId && s.stepIndex === stepIndex);
  if (exact >= 0) return exact;
  return spreads.findIndex((s) => s.type === "lesson-step" && s.lesson.id === lessonId);
}

export function findNextOpenLearningSpreadIndex(spreads, lessonStepCountFn, progress) {
  const idx = spreads.findIndex((s) => {
    if (s.type !== "lesson-step") return false;
    const done = lessonStepCountFn(s.lesson, progress);
    return s.stepIndex >= done && done < s.lesson.steps.length;
  });
  return idx >= 0 ? idx : 0;
}

export function findChapterSpreadIndex(chapters, chapterIndex) {
  const ch = chapters[chapterIndex];
  return ch ? ch.openerIndex : 0;
}

export function readBookmark(storage, key) {
  try {
    const raw = storage?.getItem?.(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeBookmark(storage, key, value) {
  try {
    storage?.setItem?.(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
