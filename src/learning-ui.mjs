import { INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { KaroBoard } from "./karo-board.mjs";
import { playChessSound } from "./chess-audio.mjs";
import { computeSquareFx, renderBoardFxLayer } from "./chess-board-fx.mjs";
import { StandardGame } from "./chess-rules.mjs";
import { courses, allLessons, allTasks } from "./learning-content.mjs";
import { readProgress, saveProgress, courseProgress, lessonStepCount, recordAnswer, queueReview, finishReviewTask } from "./learning-progress.mjs";
import { STUDIO_MEDIA, worldThemeFor } from "./path-visuals.mjs";
import {
  buildLearningBookSpreads, findLessonStepSpreadIndex, findNextOpenLearningSpreadIndex,
  readBookmark, writeBookmark,
} from "./book-model.mjs";
import { createBookController } from "./book-engine.mjs";

const BOOKMARK_KEY = "karo.learnBook.bookmark";
const taskById = new Map(allTasks().map((task) => [task.taskId, task]));

export function initLearning(doc = document, storage = window.localStorage) {
  const sound = (kind, piecePlaced = false) => playChessSound(kind, { win: doc.defaultView, piecePlaced });
  const root = doc.querySelector("#learning-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";

  const progress = readProgress(storage);
  const { spreads, chapters, totalLessons } = buildLearningBookSpreads(courses, worldThemeFor);

  let board = null;
  let bookCtrl = null;
  let search = "";
  let categoryFilter = "";
  let levelFilter = "";

  // Live step state for currently open move spread
  let activeTaskKey = null;
  let stepGame = null;
  let matchingLines = [];
  let lineIndex = 0;
  let hintIndex = 0;
  let solutionShown = false;
  let stepMessage = "";
  let stepCompletedNow = false;
  let finalMate = null;

  const element = (tag, text = "", className = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (text, fn, cls = "button button-secondary") => {
    const clsName = typeof cls === "boolean" ? `button ${cls ? "button-primary" : "button-secondary"}` : cls;
    const node = element("button", text, clsName);
    node.type = "button";
    node.addEventListener("click", fn);
    return node;
  };
  const field = (labelText, control) => { const label = element("label", labelText); label.append(control); return label; };
  const select = (options, value) => {
    const node = doc.createElement("select");
    for (const [optionValue, labelText] of options) {
      const option = element("option", labelText);
      option.value = optionValue;
      node.append(option);
    }
    node.value = value;
    return node;
  };
  const destroyBoard = () => { if (board) { board.destroy(); board = null; } };
  const destroyAll = () => {
    destroyBoard();
    if (bookCtrl) { bookCtrl.destroy(); bookCtrl = null; }
    root.replaceChildren();
  };
  const persist = () => {
    if (!saveProgress(storage, progress)) {
      stepMessage = `${stepMessage} Fortschritt konnte nicht gespeichert werden.`.trim();
    }
  };
  const lessonById = (id) => allLessons().find((item) => item.id === id);

  function makeFramedPlate(src, alt, pos = "center center", cls = "") {
    const fig = element("figure", "", `karo-book-plate ${cls}`.trim());
    const img = doc.createElement("img");
    img.src = src;
    img.alt = alt;
    img.className = "karo-book-plate-img";
    img.style.objectPosition = pos;
    img.loading = "eager";
    img.decoding = "async";
    img.setAttribute("referrerpolicy", "no-referrer");
    img.onerror = () => fig.classList.add("is-fallback");
    fig.append(img);
    return fig;
  }

  function resetStepState(lesson, step) {
    activeTaskKey = `${lesson.id}:${step.id}`;
    stepGame = step.type === "move" ? new StandardGame(step.fen === "start" || !step.fen ? undefined : step.fen) : null;
    matchingLines = step.solutions ?? (step.move ? [[step.move]] : []);
    lineIndex = 0;
    hintIndex = 0;
    solutionShown = false;
    stepMessage = "";
    stepCompletedNow = false;
    finalMate = null;
  }

  function ensureStepState(lesson, step) {
    const key = `${lesson.id}:${step.id}`;
    if (activeTaskKey !== key) {
      resetStepState(lesson, step);
    }
  }

  function mountBook(initialOpen = false, overrideIndex = null) {
    destroyAll();
    const saved = readBookmark(storage, BOOKMARK_KEY);
    let initialIndex = 0;
    if (typeof overrideIndex === "number" && overrideIndex >= 0) {
      initialIndex = overrideIndex;
    } else if (saved?.spreadId) {
      const idx = spreads.findIndex((s) => s.id === saved.spreadId);
      if (idx >= 0) initialIndex = idx;
    }

    const completedLessons = () => allLessons().filter((l) => lessonStepCount(l, progress) >= l.steps.length).length;

    bookCtrl = createBookController(doc, root, {
      volumeLabel: "Band II · Akademie",
      title: "Das Lehrbuch",
      subtitle: `${chapters.length} Kapitel · ${totalLessons} Lektionen`,
      coverImage: STUDIO_MEDIA.learnBookCover,
      coverAlt: "Dunkelgrüner Ledereinband mit geprägter Königskrone",
      coverClass: "is-learn-book",
      coverHint: "Zum Aufklappen klicken oder nach links ziehen",
      initialIndex,
      initialOpen,
      getSpreads: () => spreads,
      getChapters: () => chapters,
      getProgressText: () => `${completedLessons()} von ${totalLessons} Lektionen abgeschlossen`,
      getNextSpreadIndex: () => findNextOpenLearningSpreadIndex(spreads, lessonStepCount, progress),
      canAdvanceSpread: (sp) => {
        if (!sp || sp.type !== "lesson-step" || sp.step?.type !== "move") return true;
        if (lessonStepCount(sp.lesson, progress) > sp.stepIndex) return true;
        const key = `${sp.lesson.id}:${sp.step.id}`;
        if (activeTaskKey === key && (stepCompletedNow || solutionShown)) return true;
        return false;
      },
      onBeforeLeave: destroyBoard,
      onFlipSound: (kind) => {
        if (kind === "open") sound("bookOpen", false);
        else if (kind === "close") sound("bookClose", false);
        else if (kind === "flip") sound("bookFlip", false);
      },
      onBookOpen: (idx) => {
        const sp = spreads[idx];
        if (sp) writeBookmark(storage, BOOKMARK_KEY, { spreadId: sp.id });
      },
      getCoverActions: ({ openNext }) => {
        const acts = [
          button("Buch aufklappen", openNext, "button button-cta"),
          button("Kursbibliothek", renderOverview, "button button-secondary"),
        ];
        if (progress.reviewQueue.length) {
          acts.push(button(`Wiederholen (${progress.reviewQueue.length})`, renderReviewOverview, "button button-secondary"));
        }
        return acts;
      },
      getExtraToolbarButtons: () => {
        const list = [button("Kursbibliothek", renderOverview, "button button-secondary karo-book-tool-btn")];
        if (progress.reviewQueue.length) {
          list.push(button(`Wiederholen (${progress.reviewQueue.length})`, renderReviewOverview, "button button-secondary karo-book-tool-btn"));
        }
        return list;
      },
      onRenderSpread: (ctx) => {
        const { spread, spreadIndex, leftBody, rightBody, flipTo, refresh } = ctx;
        writeBookmark(storage, BOOKMARK_KEY, { spreadId: spread.id });

        if (spread.type === "toc") {
          renderTocSpread(leftBody, rightBody, flipTo);
        } else if (spread.type === "chapter") {
          renderChapterSpread(spread, leftBody, rightBody, flipTo);
        } else if (spread.type === "lesson-step") {
          renderStepSpread(spread, spreadIndex, leftBody, rightBody, flipTo, refresh);
        }
      },
    });
  }

  function renderTocSpread(leftBody, rightBody, flipTo) {
    const doneTotal = allLessons().filter((l) => lessonStepCount(l, progress) >= l.steps.length).length;

    leftBody.append(makeFramedPlate(worldThemeFor("foundations").image, "Schach-Lehrbuch", "58% 42%", "is-hero-plate"));
    const intro = element("div", "", "karo-book-intro");
    intro.append(
      element("p", "Karo-Akademie · Band II", "karo-book-kicker"),
      element("h2", "Das Lehrbuch", "karo-book-title"),
      element("p", "Fünf anschauliche Kapitel verbinden klare Erklärungen mit direkten Übungen am Brett — von den ersten Zugregeln bis zum Turmendspiel.", "karo-book-prose"),
    );
    const prog = element("div", "", "karo-book-progress-block");
    prog.append(element("span", `${doneTotal} von ${totalLessons} Lektionen abgeschlossen`, "karo-book-meta-line"));
    const bar = element("progress", "", "karo-book-progress");
    bar.max = totalLessons;
    bar.value = doneTotal;
    prog.append(bar);
    intro.append(prog);

    const nextIdx = findNextOpenLearningSpreadIndex(spreads, lessonStepCount, progress);
    if (nextIdx > 0) {
      intro.append(button("Weiterlernen →", () => flipTo(nextIdx), "button button-cta karo-book-page-cta"));
    }
    leftBody.append(intro);

    rightBody.append(element("p", "Übersicht", "karo-book-kicker"), element("h2", "Inhaltsverzeichnis", "karo-book-title is-compact"));
    const tocList = element("ol", "", "karo-book-toc");
    chapters.forEach((ch) => {
      const doneInCourse = ch.lessons.filter((l) => lessonStepCount(l, progress) >= l.steps.length).length;
      const allDone = doneInCourse === ch.lessonCount;
      const li = element("li", "", "karo-book-toc-item");
      const btn = element("button", "", `karo-book-toc-link${allDone ? " is-complete" : ""}`);
      btn.type = "button";
      btn.onclick = () => flipTo(ch.openerIndex);
      const label = element("span", "", "karo-book-toc-label");
      label.append(
        element("span", `${ch.index + 1}.`, "karo-book-toc-num"),
        element("span", ch.title, "karo-book-toc-name"),
      );
      const meta = element("span", `${allDone ? "✓ " : ""}${doneInCourse}/${ch.lessonCount}`, "karo-book-toc-count");
      btn.append(label, meta);
      li.append(btn);
      tocList.append(li);
    });
    rightBody.append(tocList);
  }

  function renderChapterSpread(spread, leftBody, rightBody, flipTo) {
    const ch = spread.chapter;
    const stats = courseProgress(ch.course, progress);

    leftBody.append(makeFramedPlate(ch.image, ch.title, "62% 40%", "is-chapter-plate"));
    leftBody.append(element("p", `Tafel ${ch.index + 1} · ${ch.category}`, "karo-book-caption"));

    const copy = element("div", "", "karo-book-chapter-opener");
    copy.append(
      element("p", `Kapitel ${ch.index + 1} · ${ch.level}`, "karo-book-kicker"),
      element("h2", ch.title, "karo-book-title"),
      element("p", ch.description, "karo-book-prose"),
    );

    if (ch.goals.length) {
      const goals = element("ul", "", "karo-book-goals");
      ch.goals.forEach((g) => goals.append(element("li", g)));
      copy.append(goals);
    }

    const prog = element("div", "", "karo-book-progress-block");
    prog.append(element("span", `${stats.completed} von ${stats.total} Lektionen abgeschlossen (${stats.percent}%)`, "karo-book-meta-line"));
    const bar = element("progress", "", "karo-book-progress");
    bar.max = 100;
    bar.value = stats.percent;
    prog.append(bar);
    copy.append(prog);

    const lessonList = element("div", "", "karo-book-lesson-list");
    lessonList.setAttribute("data-book-no-flip", "true");
    ch.lessons.forEach((l) => {
      const done = lessonStepCount(l, progress);
      const completed = done >= l.steps.length;
      const rowBtn = element("button", "", `karo-book-toc-link${completed ? " is-complete" : ""}`);
      rowBtn.type = "button";
      rowBtn.onclick = () => {
        const target = findLessonStepSpreadIndex(spreads, l.id, completed ? 0 : done);
        if (target >= 0) flipTo(target, "next");
      };
      rowBtn.append(
        element("span", l.title, "karo-book-toc-name"),
        element("span", completed ? "✓ Fertig" : `${done}/${l.steps.length}`, "karo-book-toc-count"),
      );
      lessonList.append(rowBtn);
    });
    copy.append(lessonList);

    const ctaRow = element("div", "", "karo-book-cta-row");
    ctaRow.append(button("Kapitel aufschlagen →", () => flipTo(ch.firstTaskIndex, "next"), "button button-cta"));
    copy.append(ctaRow);
    rightBody.append(copy);
  }

  function renderStepSpread(spread, spreadIndex, leftBody, rightBody, flipTo, refresh) {
    const { lesson, step, stepIndex, chapter } = spread;
    ensureStepState(lesson, step);

    progress.last = lesson.id;
    if (!progress.started.includes(lesson.id)) progress.started.push(lesson.id);
    saveProgress(storage, progress);

    const stepDone = lessonStepCount(lesson, progress) > stepIndex;

    const advanceNext = () => {
      if (spreadIndex + 1 < spreads.length) flipTo(spreadIndex + 1, "next");
      else flipTo(0, "prev");
    };

    if (step.type === "explain") {
      // Left Page: Complete editorial book explanation
      leftBody.append(
        element("p", `${lesson.title} · Schritt ${stepIndex + 1} von ${lesson.steps.length}`, "karo-book-kicker"),
        element("h2", step.title, "karo-book-title is-compact"),
        element("p", step.body, "karo-book-prose is-reading"),
      );
      if (step.example) {
        const tipBox = element("div", "", "karo-book-explain-box");
        tipBox.append(
          element("p", "Am Brett merken", "karo-book-kicker"),
          element("p", step.example, "karo-book-prose is-small"),
        );
        leftBody.append(tipBox);
      }
      const progFoot = element("div", "", "karo-book-chapter-foot");
      progFoot.append(element("span", `${chapter.category} · ${chapter.level}${stepDone ? " · Gelesen" : ""}`, "karo-book-meta-line"));
      leftBody.append(progFoot);

      // Right Page: Studio illustration plate & continue button
      rightBody.append(
        makeFramedPlate(chapter.image, step.title, "62% 40%", "is-chapter-plate"),
        element("p", `${lesson.topic} — ${lesson.description}`, "karo-book-caption"),
      );
      const nextAct = element("div", "", "karo-book-cta-row is-centered");
      nextAct.append(button(
        spreadIndex + 1 < spreads.length ? "Verstanden · Umblättern →" : "Zur Übersicht",
        () => {
          progress.lessons[lesson.id] = Math.max(lessonStepCount(lesson, progress), stepIndex + 1);
          saveProgress(storage, progress);
          sound("progress", false);
          advanceNext();
        },
        "button button-cta",
      ));
      rightBody.append(nextAct);
      return;
    }

    // Move Step Spread: Left Page = prompt, hints, explanation; Right Page = live KaroBoard
    const currentTaskId = `${lesson.id}:${step.id}`;
    const handleMove = (inputMove) => {
      if (stepCompletedNow) return;
      const trial = new StandardGame(stepGame.fen());
      const played = trial.move(inputMove);
      const matches = played ? matchingLines.filter((line) => line[lineIndex] === played.san) : [];
      if (!matches.length) {
        sound(played ? "wrong" : "invalid");
        recordAnswer(progress, currentTaskId, false);
        persist();
        stepMessage = "Noch nicht richtig. Prüfe die Stellung und versuche es erneut.";
        refresh();
        return;
      }
      recordAnswer(progress, currentTaskId, true);
      stepGame.move(inputMove);
      matchingLines = matches;
      lineIndex++;
      const complete = matchingLines.some((line) => line.length === lineIndex);
      if (complete) {
        const mate = stepGame.status().reason === "checkmate";
        stepCompletedNow = true;
        finalMate = mate ? stepGame : null;
        progress.lessons[lesson.id] = Math.max(lessonStepCount(lesson, progress), stepIndex + 1);
        persist();
        sound(mate ? "checkmate-win" : "taskComplete", true);
        stepMessage = mate ? "Schachmatt. Aufgabe gelöst!" : "Richtig! Der Zug passt.";
        refresh();
        return;
      }
      sound("correct", true);
      stepMessage = step.reply ?? "Der Zug passt. Führe die Zugfolge weiter.";
      refresh();
    };

    leftBody.append(
      makeFramedPlate(chapter.image, lesson.title, "62% 40%", "is-vignette-plate"),
      element("p", `${lesson.title} · Schritt ${stepIndex + 1} von ${lesson.steps.length}${stepDone ? " · Erledigt" : ""}`, "karo-book-kicker"),
      element("h2", step.prompt, "karo-book-title is-compact is-prompt"),
    );

    if (stepMessage) {
      const fb = element("p", stepMessage, `karo-book-feedback${stepCompletedNow ? " is-success" : ""}`);
      fb.setAttribute("role", "status");
      fb.setAttribute("aria-live", "polite");
      leftBody.append(fb);
    }

    if (stepCompletedNow || solutionShown) {
      const explainBox = element("div", "", "karo-book-explain-box");
      explainBox.append(
        element("p", stepCompletedNow ? "Warum dieser Zug?" : "Beispiellinie", "karo-book-kicker"),
      );
      if (matchingLines[0]?.length) {
        explainBox.append(element("p", matchingLines[0].join(" · "), "karo-book-solution-line"));
      }
      if (step.explanation) {
        explainBox.append(element("p", step.explanation, "karo-book-prose is-small"));
      }
      leftBody.append(explainBox);
    } else if (step.explanation) {
      leftBody.append(element("p", `Merksatz: ${step.explanation}`, "karo-book-prose is-small is-muted-ink"));
    }

    if (hintIndex > 0 && step.hints?.length) {
      const hintList = element("ul", "", "karo-book-hints");
      step.hints.slice(0, hintIndex).forEach((h) => hintList.append(element("li", h)));
      leftBody.append(hintList);
    }

    const helpRow = element("div", "", "karo-book-help-row");
    if (stepCompletedNow) {
      helpRow.append(button(spreadIndex + 1 < spreads.length ? "Nächste Seite →" : "Zur Übersicht", advanceNext, "button button-cta"));
    } else {
      if (step.hints?.length) {
        helpRow.append(button("Hinweis", () => {
          sound("hint");
          hintIndex = Math.min(hintIndex + 1, step.hints.length);
          stepMessage = `Hinweis ${hintIndex}/${step.hints.length}: ${step.hints[hintIndex - 1]}`;
          refresh();
        }, "button button-secondary karo-book-inline-btn"));
      }
      helpRow.append(button("Lösung anzeigen", () => {
        sound("hint");
        solutionShown = true;
        queueReview(progress, currentTaskId);
        persist();
        stepMessage = "Lösung angezeigt. Du kannst sie jetzt direkt nachspielen.";
        refresh();
      }, "button button-secondary karo-book-inline-btn"));
      helpRow.append(button("Zurücksetzen", () => {
        resetStepState(lesson, step);
        stepMessage = "Stellung zurückgesetzt.";
        refresh();
      }, "button button-secondary karo-book-inline-btn"));
    }
    leftBody.append(helpRow);

    // Right Page: Live Interactive Chessboard
    const pageWrap = element("div", "", "karo-book-board-page");
    pageWrap.setAttribute("data-book-no-flip", "true");
    const sideLabel = stepGame.fen().split(" ")[1] === "b" ? "Schwarz zieht" : "Weiß zieht";
    pageWrap.append(element("p", `${lesson.topic} · ${sideLabel}`, "karo-book-board-caption"));

    const frame = element("div", "", `karo-book-board-frame${finalMate ? " is-checkmate" : ""}`);
    const boardNode = element("div", "", "learning-board karo-book-board");
    frame.append(boardNode);
    pageWrap.append(frame);

    if (stepCompletedNow) {
      try {
        board = new KaroBoard(boardNode, { position: stepGame.fen(), style: { animationDuration: 0 } });
        if (finalMate) renderBoardFxLayer(boardNode, computeSquareFx(finalMate, finalMate.status()), "w");
      } catch {
        boardNode.replaceChildren(element("p", "Brett nicht verfügbar."));
      }
      const doneRow = element("div", "", "karo-book-board-actions");
      doneRow.append(button("Weiter →", advanceNext, "button button-cta"));
      doneRow.append(button("Nochmal üben", () => { resetStepState(lesson, step); refresh(); }, "button button-secondary karo-book-inline-btn"));
      pageWrap.append(doneRow);
    } else {
      const form = element("form", "", "karo-book-move-form");
      const label = element("label", "Zug");
      const moveSelect = doc.createElement("select");
      moveSelect.className = "karo-book-move-select";
      moveSelect.setAttribute("aria-label", "Zug auswählen");
      for (const legal of stepGame.moves()) {
        const option = element("option", legal.san);
        option.value = legal.san;
        moveSelect.append(option);
      }
      label.append(moveSelect);
      const send = element("button", "Prüfen", "button button-primary karo-book-inline-btn");
      send.type = "submit";
      form.append(label, send);
      form.addEventListener("submit", (event) => { event.preventDefault(); handleMove(moveSelect.value); });
      pageWrap.append(form);

      try {
        board = new KaroBoard(boardNode, { position: stepGame.fen(), style: { animationDuration: 0 } });
        board.enableMoveInput((event) => {
          if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return stepGame.moves(event.squareFrom).length > 0;
          if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
            const candidate = stepGame.moves(event.squareFrom).find((item) => item.to === event.squareTo && (!item.promotion || item.promotion === "q"));
            if (candidate) queueMicrotask(() => { if (pageWrap.isConnected) handleMove(candidate.san); });
            return false;
          }
          return true;
        });
      } catch {
        boardNode.replaceChildren(element("p", "Brett nicht verfügbar. Nutze die Zugauswahl."));
      }
    }
    rightBody.append(pageWrap);
  }

  function renderOverview() {
    destroyAll();
    const shell = element("div", "", "karo-book-library");
    shell.append(button("← Zurück ins Buch", () => mountBook(true), "button button-secondary"));
    shell.append(element("h2", "Kursbibliothek"), element("p", "Interaktive Kurse mit Brettaufgaben. Dein Fortschritt bleibt lokal in diesem Browser.", "muted"));

    const toolbar = element("div", "", "learning-filters");
    const query = doc.createElement("input");
    query.type = "search";
    query.value = search;
    query.placeholder = "Kurs oder Thema suchen";
    query.setAttribute("aria-label", "Kurse suchen");
    const category = select([["", "Alle Kategorien"], ...[...new Set(courses.map((item) => item.category))].map((item) => [item, item])], categoryFilter);
    const level = select([["", "Alle Stufen"], ...["Anfänger", "Fortgeschritten", "Experte"].map((item) => [item, item])], levelFilter);
    const applyFilters = () => { search = query.value.trim(); categoryFilter = category.value; levelFilter = level.value; renderOverview(); };
    query.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); applyFilters(); } });
    category.onchange = applyFilters;
    level.onchange = applyFilters;
    toolbar.append(field("Suche", query), field("Kategorie", category), field("Schwierigkeit", level), button("Filter anwenden", applyFilters));
    shell.append(toolbar);

    const summary = element("section", "", "learning-summary");
    const completedLessons = allLessons().filter((item) => lessonStepCount(item, progress) === item.steps.length).length;
    summary.append(element("p", `${completedLessons} von ${totalLessons} Lektionen abgeschlossen · ${progress.stats.correct} richtige und ${progress.stats.incorrect} falsche Antworten · ${progress.stats.reviewCompleted} ${progress.stats.reviewCompleted === 1 ? "Wiederholung" : "Wiederholungen"} abgeschlossen`));
    if (progress.last && lessonById(progress.last)) {
      summary.append(button(`Fortsetzen: ${lessonById(progress.last).title}`, () => {
        const idx = findLessonStepSpreadIndex(spreads, progress.last, lessonStepCount(lessonById(progress.last), progress));
        mountBook(true, idx >= 0 ? idx : 0);
      }));
    }
    if (progress.reviewQueue.length) {
      summary.append(button(`Falsche Aufgaben wiederholen (${progress.reviewQueue.length})`, renderReviewOverview, true));
    }
    shell.append(summary);

    const cards = element("div", "", "learning-course-grid");
    const terms = search.toLocaleLowerCase("de-DE");
    const filtered = courses.filter((item) => (!categoryFilter || item.category === categoryFilter) && (!levelFilter || item.level === levelFilter) && (!terms || `${item.title} ${item.category} ${item.description} ${item.goals.join(" ")} ${item.chapters.flatMap((part) => part.lessons.map((l) => `${l.title} ${l.topic}`)).join(" ")}`.toLocaleLowerCase("de-DE").includes(terms)));
    for (const item of filtered) {
      const count = courseProgress(item, progress);
      const card = element("article", "", "route-card learning-card");
      const state = count.percent === 100 ? "Abgeschlossen" : count.started ? "Begonnen" : "Nicht begonnen";
      card.append(
        element("p", `${item.category} · ${item.level}`, "eyebrow"),
        element("h3", item.title),
        element("p", item.description),
        element("p", `${state} · ${count.completed}/${count.total} Lektionen · ${count.percent}%`, "muted"),
      );
      const bar = doc.createElement("progress");
      bar.max = 100;
      bar.value = count.percent;
      bar.setAttribute("aria-label", `${item.title}: ${count.percent}% abgeschlossen`);
      const chapter = chapters.find((ch) => ch.id === item.id);
      card.append(bar, button("Im Buch aufschlagen", () => mountBook(true, chapter?.openerIndex ?? 0), true));
      cards.append(card);
    }
    if (!filtered.length) cards.append(element("p", "Keine passenden Kurse gefunden.", "muted"));
    shell.append(cards);
    root.append(shell);
  }

  function renderReviewOverview() {
    destroyAll();
    const shell = element("div", "", "karo-book-library");
    shell.append(
      button("← Zurück ins Buch", () => mountBook(true), "button button-secondary"),
      element("h2", "Falsche Aufgaben wiederholen"),
      element("p", `${progress.reviewQueue.length} Aufgaben warten. Richtige Wiederholungen werden aus der Liste entfernt.`, "muted"),
    );
    const tasks = progress.reviewQueue.map((id) => taskById.get(id)).filter(Boolean);
    if (!tasks.length) {
      shell.append(element("p", "Keine Aufgaben zur Wiederholung.", "muted"));
    } else {
      const grid = element("div", "", "learning-course-grid");
      for (const item of tasks) {
        const card = element("article", "", "route-card learning-card");
        card.append(
          element("h3", item.lesson.title),
          element("p", item.step.prompt),
          button("Aufgabe wiederholen", () => renderReviewTask(item), true),
        );
        grid.append(card);
      }
      shell.append(grid);
    }
    root.append(shell);
  }

  function renderReviewTask(item) {
    destroyAll();
    let game = new StandardGame(item.step.fen === "start" || !item.step.fen ? undefined : item.step.fen);
    let lines = item.step.solutions ?? (item.step.move ? [[item.step.move]] : []);
    let lIdx = 0;
    let feedbackMsg = "";
    let solved = false;

    const paint = () => {
      destroyBoard();
      root.replaceChildren();
      const stage = element("div", "", "karo-book-stage is-open is-learn-book");
      const toolbar = element("div", "", "karo-book-toolbar");
      const g1 = element("div", "", "karo-book-toolbar-group");
      g1.append(button("← Zur Wiederholungsliste", renderReviewOverview, "button button-secondary karo-book-tool-btn"));
      const g2 = element("div", "", "karo-book-toolbar-group");
      g2.append(button("Ins Buch", () => mountBook(true), "button button-secondary karo-book-tool-btn"));
      toolbar.append(g1, g2);
      stage.append(toolbar);

      const bookWrap = element("div", "", "karo-open-book-shell");
      const book = element("article", "", "karo-open-book is-special-spread");
      const leftPage = element("section", "", "karo-book-page karo-book-page-left");
      const rightPage = element("section", "", "karo-book-page karo-book-page-right");
      const gutter = element("div", "", "karo-book-gutter");
      gutter.setAttribute("aria-hidden", "true");
      const leftBody = element("div", "", "karo-book-page-body");
      const rightBody = element("div", "", "karo-book-page-body");

      leftBody.append(
        element("p", "Wiederholungskarte", "karo-book-kicker"),
        element("h2", item.lesson.title, "karo-book-title is-compact"),
        element("p", item.step.prompt, "karo-book-prose"),
      );
      if (feedbackMsg) leftBody.append(element("p", feedbackMsg, `karo-book-feedback${solved ? " is-success" : ""}`));
      if (solved) {
        leftBody.append(button("Zurück zur Liste", renderReviewOverview, "button button-cta"));
      }

      const submitMove = (san) => {
        if (solved) return;
        const trial = new StandardGame(game.fen());
        const played = trial.move(san);
        const matches = played ? lines.filter((l) => l[lIdx] === played.san) : [];
        if (!matches.length) {
          sound(played ? "wrong" : "invalid");
          recordAnswer(progress, item.taskId, false, { review: true });
          saveProgress(storage, progress);
          feedbackMsg = "Noch nicht richtig. Versuche es erneut.";
          paint();
          return;
        }
        recordAnswer(progress, item.taskId, true, { review: true });
        game.move(san);
        lines = matches;
        lIdx++;
        if (lines.some((l) => l.length === lIdx)) {
          finishReviewTask(progress, item.taskId);
          saveProgress(storage, progress);
          sound(game.status().reason === "checkmate" ? "checkmate-win" : "progress", true);
          solved = true;
          feedbackMsg = "Wiederholung richtig abgeschlossen!";
        } else {
          sound("correct", true);
          feedbackMsg = "Richtig. Weiter geht’s!";
        }
        paint();
      };

      const wrap = element("div", "", "karo-book-board-page");
      wrap.setAttribute("data-book-no-flip", "true");
      const frame = element("div", "", "karo-book-board-frame");
      const bNode = element("div", "", "learning-board karo-book-board");
      frame.append(bNode);
      wrap.append(frame);
      try {
        board = new KaroBoard(bNode, { position: game.fen(), style: { animationDuration: 0 } });
        if (!solved) {
          board.enableMoveInput((event) => {
            if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return game.moves(event.squareFrom).length > 0;
            if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
              const cand = game.moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
              if (cand) queueMicrotask(() => submitMove(cand.san));
              return false;
            }
            return true;
          });
        }
      } catch { bNode.replaceChildren(element("p", "Brett nicht verfügbar.")); }

      leftPage.append(leftBody);
      rightPage.append(rightBody);
      rightBody.append(wrap);
      book.append(leftPage, rightPage, gutter);
      bookWrap.append(book);
      stage.append(bookWrap);
      root.append(stage);
    };
    paint();
  }

  mountBook(false);
}
