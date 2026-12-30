import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { playChessSound } from "./chess-audio.mjs";
import { computeSquareFx, renderBoardFxLayer } from "./chess-board-fx.mjs";
import { StandardGame } from "./chess-rules.mjs";
import { courses, allLessons, allTasks } from "./learning-content.mjs";
import { readProgress, saveProgress, courseProgress, lessonStepCount, recordAnswer, queueReview, finishReviewTask } from "./learning-progress.mjs";
import { computeLearningPathWorlds } from "./path-visuals.mjs";

const taskById = new Map(allTasks().map((task) => [task.taskId, task]));
const COACH_AVATAR = "/src/assets/images/karo_coach_avatar_1798491945103.jpg";

export function initLearning(doc = document, storage = window.localStorage) {
  const sound = (kind, piecePlaced = false) => playChessSound(kind, { win: doc.defaultView, piecePlaced });
  const root = doc.querySelector("#learning-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  const progress = readProgress(storage);
  let board, course = null, lesson = null, stepIndex = 0, message = "", screen = "path";
  let stepGame = null, matchingLines = [], lineIndex = 0, hintIndex = 0, solutionShown = false, reviewMode = false, currentTaskId = null;
  let search = "", categoryFilter = "", levelFilter = "";
  let finalMate = null;

  const element = (tag, text = "", className = "") => { const node = doc.createElement(tag); node.textContent = text; if (className) node.className = className; return node; };
  const button = (text, fn, cls = "button button-secondary") => {
    const clsName = typeof cls === "boolean" ? `button ${cls ? "button-primary" : "button-secondary"}` : cls;
    const node = element("button", text, clsName); node.type = "button"; node.addEventListener("click", fn); return node;
  };
  const field = (labelText, control) => { const label = element("label", labelText); label.append(control); return label; };
  const select = (options, value) => { const node = doc.createElement("select"); for (const [optionValue, labelText] of options) { const option = element("option", labelText); option.value = optionValue; node.append(option); } node.value = value; return node; };
  const clear = () => { if (board) { board.destroy(); board = null; } root.replaceChildren(); };
  const persist = () => { if (!saveProgress(storage, progress)) message = `${message} Fortschritt konnte nicht gespeichert werden.`.trim(); };
  const lessonById = (id) => allLessons().find((item) => item.id === id);

  function renderPath() {
    screen = "path"; course = null; lesson = null; clear();
    const worlds = computeLearningPathWorlds(courses, lessonStepCount, progress);
    const flatItems = worlds.flatMap((w) => w.items);
    const nextItem = flatItems.find((i) => i.state === "next") ?? flatItems[0];

    const shell = element("div", "", "karo-learn-path-shell");

    // Top Coach Banner with crisp white speech bubble (video 00:09–00:21)
    const banner = element("div", "", "karo-learn-coach-banner");
    const img = doc.createElement("img");
    img.src = COACH_AVATAR;
    img.alt = "Karo-Coach";
    img.className = "karo-learn-coach-avatar";
    img.setAttribute("referrerpolicy", "no-referrer");
    const bubble = element("div", nextItem ? `Nächster Schritt: ${nextItem.lesson.title} – ${nextItem.lesson.description}` : "Alle Lektionen abgeschlossen! Stark gemacht.", "karo-white-bubble karo-learn-bubble");
    banner.append(img, bubble);
    shell.append(banner);

    // Scrollable Isometric Diamond Worlds
    const scroller = element("div", "", "karo-learn-scroller");
    for (const world of worlds) {
      const sec = element("section", "", "karo-learn-world");
      sec.style.setProperty("--world-bg", world.theme.bg);
      sec.style.setProperty("--world-tile", world.theme.tile);
      sec.style.setProperty("--world-tile-dark", world.theme.tileDark);

      const header = element("div", "", "karo-learn-world-head");
      header.append(
        element("span", world.theme.icon, "karo-learn-world-icon"),
        element("h3", world.course.title, "karo-learn-world-title"),
        element("span", `${world.items.filter((i) => i.state === "completed").length}/${world.items.length}`, "karo-learn-world-count"),
      );
      sec.append(header);

      const grid = element("div", "", "karo-learn-diamond-list");
      world.items.forEach((item, idx) => {
        const offsetClass = idx % 2 === 0 ? "is-left" : "is-right";
        const row = element("div", "", `karo-diamond-row ${offsetClass}`);
        const tile = element("button", "", `karo-diamond-tile is-${item.state}`);
        tile.type = "button";
        tile.setAttribute("aria-label", `${item.lesson.title} (${item.done}/${item.total} Schritte)`);
        const face = element("span", item.state === "completed" ? "✓" : world.theme.icon, "karo-diamond-face");
        tile.append(face);
        tile.addEventListener("click", () => openLesson(item.course, item.lesson, item.state === "completed"));

        if (item.state === "next") {
          tile.append(element("span", "Nächste", "karo-diamond-next-pill"));
        }

        const label = element("div", "", "karo-diamond-label");
        label.append(
          element("strong", item.lesson.title),
          element("span", `${item.done}/${item.total} Schritte`, "karo-diamond-sub"),
        );
        row.append(tile, label);
        grid.append(row);
      });
      sec.append(grid);
      scroller.append(sec);
    }
    shell.append(scroller);

    // Sticky bottom bar: List button + Nächste Lektion CTA (video 00:10)
    const dock = element("div", "", "karo-path-dock karo-learn-dock");
    const ctaRow = element("div", "", "karo-path-cta-row");
    const listBtn = button("☰", overview, "karo-path-list-btn");
    listBtn.setAttribute("aria-label", "Kursbibliothek und Filter öffnen");
    const nextBtn = button(
      nextItem ? "Nächste Lektion" : "Kursbibliothek öffnen",
      () => { if (nextItem) openLesson(nextItem.course, nextItem.lesson, nextItem.state === "completed"); else overview(); },
      "button button-cta karo-path-solve-cta",
    );
    ctaRow.append(listBtn, nextBtn);
    dock.append(ctaRow);
    shell.append(dock);
    root.append(shell);
  }

  function overview() {
    screen = "overview"; course = null; lesson = null; clear();
    root.append(button("← Zum Lernpfad", renderPath), element("h2", "Kursbibliothek"), element("p", "Interaktive Kurse mit Brettaufgaben. Dein Fortschritt bleibt lokal in diesem Browser.", "muted"));
    const toolbar = element("div", "", "learning-filters");
    const query = doc.createElement("input"); query.type = "search"; query.value = search; query.placeholder = "Kurs oder Thema suchen"; query.setAttribute("aria-label", "Kurse suchen");
    const category = select([["", "Alle Kategorien"], ...[...new Set(courses.map((item) => item.category))].map((item) => [item, item])], categoryFilter);
    const level = select([["", "Alle Stufen"], ...["Anfänger", "Fortgeschritten", "Experte"].map((item) => [item, item])], levelFilter);
    const applyFilters = () => { search = query.value.trim(); categoryFilter = category.value; levelFilter = level.value; overview(); };
    query.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); applyFilters(); } });
    category.onchange = applyFilters; level.onchange = applyFilters;
    toolbar.append(field("Suche", query), field("Kategorie", category), field("Schwierigkeit", level), button("Filter anwenden", applyFilters)); root.append(toolbar);
    const summary = element("section", "", "learning-summary");
    const totalLessons = allLessons().length, completedLessons = allLessons().filter((item) => lessonStepCount(item, progress) === item.steps.length).length;
    summary.append(element("p", `${completedLessons} von ${totalLessons} Lektionen abgeschlossen · ${progress.stats.correct} richtige und ${progress.stats.incorrect} falsche Antworten · ${progress.stats.reviewCompleted} ${progress.stats.reviewCompleted === 1 ? "Wiederholung" : "Wiederholungen"} abgeschlossen`));
    if (progress.last && lessonById(progress.last)) summary.append(button(`Fortsetzen: ${lessonById(progress.last).title}`, () => openLesson(courses.find((item) => item.chapters.some((part) => part.lessons.some((l) => l.id === progress.last))), lessonById(progress.last))));
    if (progress.reviewQueue.length) summary.append(button(`Falsche Aufgaben wiederholen (${progress.reviewQueue.length})`, reviewOverview, true));
    root.append(summary);
    const cards = element("div", "", "learning-course-grid");
    const terms = search.toLocaleLowerCase("de-DE");
    const filtered = courses.filter((item) => (!categoryFilter || item.category === categoryFilter) && (!levelFilter || item.level === levelFilter) && (!terms || `${item.title} ${item.category} ${item.description} ${item.goals.join(" ")} ${item.chapters.flatMap((part) => part.lessons.map((l) => `${l.title} ${l.topic}`)).join(" ")}`.toLocaleLowerCase("de-DE").includes(terms)));
    for (const item of filtered) {
      const count = courseProgress(item, progress), card = element("article", "", "route-card learning-card");
      const state = count.percent === 100 ? "Abgeschlossen" : count.started ? "Begonnen" : "Nicht begonnen";
      card.append(element("p", `${item.category} · ${item.level}`, "eyebrow"), element("h3", item.title), element("p", item.description), element("p", `${state} · ${count.completed}/${count.total} Lektionen · ${count.percent}%`, "muted"));
      const bar = doc.createElement("progress"); bar.max = 100; bar.value = count.percent; bar.setAttribute("aria-label", `${item.title}: ${count.percent}% abgeschlossen`); card.append(bar, button("Kurs ansehen", () => openCourse(item), true)); cards.append(card);
    }
    if (!filtered.length) cards.append(element("p", "Keine passenden Kurse gefunden.", "muted"));
    root.append(cards);
  }

  function openCourse(item) {
    screen = "course"; course = item; lesson = null; clear();
    root.append(button("← Zum Lernpfad", renderPath), button("Zur Kursbibliothek", overview), element("p", `${item.category} · ${item.level}`, "eyebrow"), element("h2", item.title), element("p", item.description));
    const goals = element("ul", "", "learning-goals"); for (const goal of item.goals) goals.append(element("li", goal)); root.append(goals);
    const count = courseProgress(item, progress), bar = doc.createElement("progress"); bar.max = 100; bar.value = count.percent; bar.setAttribute("aria-label", `${count.percent}% des Kurses abgeschlossen`); root.append(bar, element("p", `${count.completed} von ${count.total} Lektionen abgeschlossen`, "muted"));
    for (const part of item.chapters) {
      root.append(element("h3", part.title));
      const cards = element("div", "", "learning-course-grid");
      for (const itemLesson of part.lessons) {
        const done = lessonStepCount(itemLesson, progress), completed = done === itemLesson.steps.length;
        const card = element("article", "", "route-card learning-card");
        card.append(element("h4", itemLesson.title), element("p", itemLesson.description), element("p", `${itemLesson.topic} · ${itemLesson.level} · ${completed ? "Abgeschlossen" : done ? `${done}/${itemLesson.steps.length} Schritte · begonnen` : `${itemLesson.steps.length} Schritte`}`, "muted"));
        const stepBar = doc.createElement("progress"); stepBar.max = itemLesson.steps.length; stepBar.value = done; stepBar.setAttribute("aria-label", `${done} von ${itemLesson.steps.length} Schritten`); card.append(stepBar, button(completed ? "Wiederholen" : done ? "Fortsetzen" : "Lektion starten", () => openLesson(item, itemLesson, completed), true)); cards.append(card);
      }
      root.append(cards);
    }
  }

  function openLesson(item, itemLesson, repeat = false, review = false) {
    sound("taskStart");
    course = item; lesson = itemLesson; reviewMode = review; screen = review ? "review-task" : "lesson";
    stepIndex = repeat ? 0 : lessonStepCount(itemLesson, progress);
    if (stepIndex >= itemLesson.steps.length) stepIndex = 0;
    progress.last = itemLesson.id; if (!progress.started.includes(itemLesson.id)) progress.started.push(itemLesson.id); persist(); message = ""; hintIndex = 0; solutionShown = false; currentTaskId = null; prepareStep();
  }

  function prepareStep() {
    finalMate = null;
    const step = lesson.steps[stepIndex];
    stepGame = step?.type === "move" ? new StandardGame(step.fen === "start" || !step.fen ? undefined : step.fen) : null;
    matchingLines = step?.solutions ?? (step?.move ? [[step.move]] : []); lineIndex = 0; hintIndex = 0; solutionShown = false;
    currentTaskId = step?.type === "move" ? `${lesson.id}:${step.id}` : null;
    exercise();
  }

  function finishStep(piecePlaced = false) {
    const mate = piecePlaced === true && stepGame?.status().reason === "checkmate";
    stepIndex++;
    if (mate) sound("checkmate-win");
    else if (stepIndex >= lesson.steps.length || reviewMode) sound("progress", piecePlaced === true);
    else if (currentTaskId) sound("taskComplete", piecePlaced === true);
    else if (lesson.steps[stepIndex]?.type === "move") sound("taskStart");
    if (reviewMode && currentTaskId && !mate) {
      finishReviewTask(progress, currentTaskId); persist(); message = "Wiederholung richtig abgeschlossen."; reviewMode = false; reviewOverview(); return;
    }
    if (reviewMode && currentTaskId) finishReviewTask(progress, currentTaskId);
    else progress.lessons[lesson.id] = Math.max(lessonStepCount(lesson, progress), stepIndex);
    persist();
    if (mate) {
      finalMate = stepGame;
      message = stepIndex >= lesson.steps.length ? "Schachmatt. Lektion abgeschlossen." : "Schachmatt. Aufgabe gelöst.";
      exercise();
      return;
    }
    if (stepIndex >= lesson.steps.length) { message = "Lektion abgeschlossen."; exercise(); return; }
    message = "Richtig. Weiter geht’s."; prepareStep();
  }

  function submit(inputMove) {
    const step = lesson.steps[stepIndex];
    if (!step || step.type !== "move") return;
    const trial = new StandardGame(stepGame.fen()), played = trial.move(inputMove);
    const matches = played ? matchingLines.filter((line) => line[lineIndex] === played.san) : [];
    if (!matches.length) {
      sound(played ? "wrong" : "invalid");
      recordAnswer(progress, currentTaskId, false, { review: reviewMode }); persist(); message = "Noch nicht richtig. Prüfe die Stellung und versuche es erneut."; exercise(); return;
    }
    recordAnswer(progress, currentTaskId, true, { review: reviewMode });
    stepGame.move(inputMove); matchingLines = matches; lineIndex++;
    const complete = matchingLines.some((line) => line.length === lineIndex);
    if (complete) { finishStep(true); return; }
    sound("correct", true);
    message = step.reply ?? "Der Zug passt. Führe die Zugfolge weiter."; exercise();
  }

  function exercise() {
    screen = reviewMode ? "review-task" : "lesson"; clear();
    const exNav = element("div", "", "karo-ex-nav");
    exNav.append(button("← Zum Lernpfad", renderPath), button(reviewMode ? "Zur Wiederholungsliste" : "Zum Kurs", reviewMode ? reviewOverview : () => openCourse(course)));
    root.append(exNav, element("p", `${course.category} · ${course.level}`, "eyebrow"), element("h2", lesson.title));
    const step = lesson.steps[stepIndex];
    const progressLine = element("p", `Schritt ${Math.min(stepIndex + 1, lesson.steps.length)} von ${lesson.steps.length}${reviewMode ? " · Wiederholung" : ""}`, "muted"); root.append(progressLine);
    const stepProgress = doc.createElement("progress"); stepProgress.max = lesson.steps.length; stepProgress.value = stepIndex; stepProgress.setAttribute("aria-label", `Schritt ${stepIndex + 1} von ${lesson.steps.length}`); root.append(stepProgress);
    const feedback = element("p", message, "learning-feedback"); feedback.setAttribute("role", "status"); feedback.setAttribute("aria-live", "polite"); root.append(feedback);
    if (finalMate) {
      const finalBoard = element("div", "", "learning-board karo-puzzle-final karo-puzzle-mate");
      root.append(finalBoard);
      try {
        board = new Chessboard(finalBoard, { position: finalMate.fen(), assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 } });
        renderBoardFxLayer(finalBoard, computeSquareFx(finalMate, finalMate.status()), "w");
      } catch { finalBoard.remove(); }
      if (reviewMode) {
        root.append(button("Zur Wiederholungsliste", reviewOverview, true));
        return;
      }
      if (step) {
        root.append(button("Weiter", prepareStep, "button button-cta"));
        return;
      }
    }
    if (!step) {
      const doneCard = element("article", "", "route-card learning-card");
      doneCard.append(element("h3", "Lektion abgeschlossen!"), element("p", "Sehr gut – dein Fortschritt im Lernpfad wurde gespeichert."));
      doneCard.append(button("Zurück zum Lernpfad", renderPath, "button button-cta"));
      root.append(doneCard);
      return;
    }
    if (step.type === "explain") {
      const panel = element("article", "", "route-card learning-explanation"); panel.append(element("h3", step.title), element("p", step.body));
      if (step.example) panel.append(element("p", `Am Brett: ${step.example}`, "learning-example")); root.append(panel);
      root.append(button("Weiter", finishStep, "button button-cta")); return;
    }
    root.append(element("p", step.prompt, "learning-prompt"));
    const workspace = element("div", "", "learning-workspace"), boardNode = element("div", "", "learning-board"); workspace.append(boardNode); root.append(workspace);
    const form = element("form", "", "learning-move-form"), label = element("label", "Zug ausprobieren"), moveSelect = doc.createElement("select"); moveSelect.setAttribute("aria-label", "Zug auswählen");
    for (const legal of stepGame.moves()) { const option = element("option", legal.san); option.value = legal.san; moveSelect.append(option); }
    label.append(moveSelect); const send = element("button", "Zug prüfen", "button button-primary"); send.type = "submit"; form.append(label, send);
    form.addEventListener("submit", (event) => { event.preventDefault(); submit(moveSelect.value); }); workspace.append(form);
    const actions = element("div", "", "learning-task-actions");
    actions.append(button("Hinweis", () => { if (step.hints?.length) { sound("hint"); hintIndex = Math.min(hintIndex + 1, step.hints.length); message = `Hinweis ${hintIndex}/${step.hints.length}: ${step.hints[hintIndex - 1]}`; exercise(); } }),
      button("Lösung anzeigen", () => { sound("hint"); solutionShown = true; if (currentTaskId) queueReview(progress, currentTaskId); persist(); message = `Lösung: ${matchingLines[0].join(" · ")}. Sie wird nicht als richtig gewertet; du kannst sie jetzt selbst nachspielen.`; exercise(); }),
      button("Stellung zurücksetzen", () => { message = "Stellung zurückgesetzt."; prepareStep(); }));
    root.append(actions);
    if (step.explanation) root.append(element("p", `Warum: ${step.explanation}`, "learning-example"));
    if (solutionShown) root.append(element("p", `Beispiellinie: ${matchingLines[0].join(" · ")}`, "learning-solution"));
    try {
      board = new Chessboard(boardNode, { position: stepGame.fen(), assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 } });
      board.enableMoveInput((event) => {
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return stepGame.moves(event.squareFrom).length > 0;
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          const candidate = stepGame.moves(event.squareFrom).find((item) => item.to === event.squareTo && (!item.promotion || item.promotion === "q"));
          if (candidate) queueMicrotask(() => submit(candidate.san)); return false;
        }
        return true;
      });
    } catch { boardNode.replaceChildren(element("p", "Brett nicht verfügbar. Nutze die Zugauswahl.")); }
  }

  function reviewOverview() {
    screen = "review-overview"; lesson = null; clear(); root.append(element("h2", "Falsche Aufgaben wiederholen"), element("p", `${progress.reviewQueue.length} Aufgaben warten. Richtige Wiederholungen werden aus der Liste entfernt.`, "muted"), button("← Zum Lernpfad", renderPath));
    const tasks = progress.reviewQueue.map((id) => taskById.get(id)).filter(Boolean);
    if (!tasks.length) { root.append(element("p", "Keine Aufgaben zur Wiederholung.", "muted")); return; }
    for (const item of tasks) {
      const card = element("article", "", "route-card learning-card"); card.append(element("h3", item.lesson.title), element("p", item.step.prompt));
      card.append(button("Aufgabe wiederholen", () => { currentTaskId = item.taskId; course = courses.find((entry) => entry.chapters.some((part) => part.lessons.some((l) => l.id === item.lesson.id))); lesson = item.lesson; stepIndex = item.index; reviewMode = true; message = ""; prepareStep(); }, true)); root.append(card);
    }
  }
  renderPath();
}
