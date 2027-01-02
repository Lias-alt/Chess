import { COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { KaroBoard } from "./karo-board.mjs";
import { puzzles, themes, trainingPuzzles } from "./puzzle-content.mjs";
import { playChessSound } from "./chess-audio.mjs";
import { computeSquareFx, renderBoardFxLayer } from "./chess-board-fx.mjs";
import {
  solutionLine, puzzleExplanation, utcDay, dailyPuzzle, startPuzzle, puzzleGame, playPuzzle,
  hintPuzzle, revealPuzzle, readPuzzleProgress, savePuzzleProgress, recordAttempt, puzzleStats,
} from "./puzzle-progress.mjs";
import { PUZZLE_HERO_IMAGE, STUDIO_MEDIA, puzzleStageThemeFor } from "./path-visuals.mjs";
import {
  buildPuzzleBookSpreads, findPuzzleSpreadIndex, findNextOpenPuzzleSpreadIndex,
  readBookmark, writeBookmark,
} from "./book-model.mjs";
import { createBookController } from "./book-engine.mjs";

const BOOKMARK_KEY = "karo.puzzleBook.bookmark";

export function initPuzzles(doc, storage) {
  const root = doc.querySelector("#puzzle-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";

  const sound = (kind, piecePlaced = false) => playChessSound(kind, { win: doc.defaultView, piecePlaced });

  const stages = ["Einfach", "Mittel", "Schwer"].flatMap((level) => {
    const group = trainingPuzzles.filter((p) => p.level === level);
    return Array.from({ length: Math.ceil(group.length / 16) }, (_, index) => group.slice(index * 16, (index + 1) * 16));
  });

  const { spreads, chapters } = buildPuzzleBookSpreads(stages, puzzleStageThemeFor);

  let data = readPuzzleProgress(storage);
  let board = null;
  let bookCtrl = null;
  let view = "book"; // "book" | "list" | "daily"
  let filter = "all";
  let activePuzzleId = null;
  let run = null;
  let message = "";
  let dailyState = { puzzle: null, day: null, run: null, message: "" };

  const node = (tag, text = "", cls = "") => {
    const el = doc.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const button = (text, fn, cls = "button button-secondary") => {
    const el = node("button", text, cls);
    el.type = "button";
    el.onclick = fn;
    return el;
  };
  const destroyBoard = () => {
    if (board) { board.destroy(); board = null; }
  };
  const destroyAll = () => {
    destroyBoard();
    if (bookCtrl) { bookCtrl.destroy(); bookCtrl = null; }
    root.replaceChildren();
  };
  const solvedSet = () => new Set(data.attempts.filter((a) => a.solved).map((a) => a.id));

  function ensurePuzzleRun(p) {
    if (activePuzzleId !== p.id || !run) {
      activePuzzleId = p.id;
      run = startPuzzle(p);
      message = "";
    }
    return run;
  }

  function recordRun(targetPuzzle, targetRun, day, isDaily) {
    data = recordAttempt(data, targetRun, day, isDaily);
    if (!savePuzzleProgress(storage, data)) {
      return " Fortschritt konnte nicht gespeichert werden.";
    }
    return "";
  }

  function makeFramedPlate(src, alt, pos = "center center", cls = "") {
    const fig = node("figure", "", `karo-book-plate ${cls}`.trim());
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

  function mountBook(initialOpen = false, overrideIndex = null) {
    view = "book";
    destroyAll();
    const solved = solvedSet();
    const saved = readBookmark(storage, BOOKMARK_KEY);
    let initialIndex = 0;
    if (typeof overrideIndex === "number" && overrideIndex >= 0) {
      initialIndex = overrideIndex;
    } else if (saved?.spreadId) {
      const idx = spreads.findIndex((s) => s.id === saved.spreadId);
      if (idx >= 0) initialIndex = idx;
    }

    bookCtrl = createBookController(doc, root, {
      volumeLabel: "Band I · Taktik",
      title: "Das Rätselbuch",
      subtitle: `${chapters.length} Kapitel · ${puzzles.length} Aufgaben`,
      coverImage: STUDIO_MEDIA.puzzleBookCover,
      coverAlt: "Dunkler Ledereinband mit geprägtem Springer-Emblem",
      coverClass: "is-puzzle-book",
      coverHint: "Zum Aufklappen klicken oder nach links ziehen",
      initialIndex,
      initialOpen,
      getSpreads: () => spreads,
      getChapters: () => chapters,
      getProgressText: () => {
        const s = puzzleStats(data, utcDay());
        return `${s.solved} von ${puzzles.length} Rätseln gelöst${s.streak ? ` · ${s.streak} Tage Serie` : ""}`;
      },
      getNextSpreadIndex: () => findNextOpenPuzzleSpreadIndex(spreads, solvedSet()),
      canAdvanceSpread: (sp) => {
        if (!sp || sp.type !== "puzzle") return true;
        if (solvedSet().has(sp.puzzle.id)) return true;
        if (activePuzzleId === sp.puzzle.id && run && (run.complete || run.revealed)) return true;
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
        const today = utcDay();
        const dailyTask = dailyPuzzle(today, data.attempts);
        const dailyDone = data.attempts.some((a) => a.daily && a.day === today);
        const nextBtn = button("Buch aufklappen", openNext, "button button-cta");
        const dailyBtn = button(dailyDone ? "Tagesrätsel ✓" : "Tagesrätsel", () => openDaily(dailyTask, today), "button button-secondary");
        dailyBtn.disabled = !dailyTask;
        const libBtn = button("Bibliothek", renderList, "button button-secondary");
        return [nextBtn, dailyBtn, libBtn];
      },
      getExtraToolbarButtons: () => {
        const today = utcDay();
        const dailyTask = dailyPuzzle(today, data.attempts);
        const dailyDone = data.attempts.some((a) => a.daily && a.day === today);
        const dailyBtn = button(dailyDone ? "Tagesrätsel ✓" : "Tagesrätsel", () => openDaily(dailyTask, today), "button button-secondary karo-book-tool-btn");
        dailyBtn.disabled = !dailyTask;
        const libBtn = button("Bibliothek", renderList, "button button-secondary karo-book-tool-btn");
        return [dailyBtn, libBtn];
      },
      onRenderSpread: (ctx) => {
        const { spread, leftBody, rightBody, flipTo, refresh, spreadIndex } = ctx;
        writeBookmark(storage, BOOKMARK_KEY, { spreadId: spread.id });

        if (spread.type === "toc") {
          renderTocSpread(leftBody, rightBody, flipTo);
        } else if (spread.type === "chapter") {
          renderChapterSpread(spread, leftBody, rightBody, flipTo);
        } else if (spread.type === "puzzle") {
          renderPuzzleSpread(spread, spreadIndex, leftBody, rightBody, flipTo, refresh);
        }
      },
    });
  }

  function renderTocSpread(leftBody, rightBody, flipTo) {
    const solved = solvedSet();
    const stats = puzzleStats(data, utcDay());
    const completedChapters = chapters.filter((ch) => stages[ch.index].every((t) => solved.has(t.id))).length;

    // Left Page: Museum illustration plate & progress
    leftBody.append(makeFramedPlate(PUZZLE_HERO_IMAGE, "Schachfiguren im Studio-Licht", "58% 42%", "is-hero-plate"));
    const intro = node("div", "", "karo-book-intro");
    intro.append(
      node("p", "Taktik-Sammlung · Band I", "karo-book-kicker"),
      node("h2", "Das Rätselbuch", "karo-book-title"),
      node("p", "Elf Kapitel führen dich Schritt für Schritt von den ersten Mattbildern über Gabeln und Spieße bis zum Großmeister-Finale.", "karo-book-prose"),
    );
    const progRow = node("div", "", "karo-book-progress-block");
    progRow.append(node("span", `${stats.solved} von ${puzzles.length} Rätseln gelöst · ${completedChapters}/${chapters.length} Kapitel`, "karo-book-meta-line"));
    const bar = node("progress", "", "karo-book-progress");
    bar.max = puzzles.length;
    bar.value = stats.solved;
    bar.setAttribute("aria-label", `${stats.solved} von ${puzzles.length} Rätseln gelöst`);
    progRow.append(bar);
    intro.append(progRow);

    const nextIdx = findNextOpenPuzzleSpreadIndex(spreads, solved);
    if (nextIdx > 0) {
      intro.append(button("Zur nächsten offenen Aufgabe →", () => flipTo(nextIdx), "button button-cta karo-book-page-cta"));
    }
    leftBody.append(intro);

    // Right Page: Printed Table of Contents
    rightBody.append(node("p", "Übersicht", "karo-book-kicker"), node("h2", "Inhaltsverzeichnis", "karo-book-title is-compact"));
    const tocList = node("ol", "", "karo-book-toc");
    let lastLevel = "";
    chapters.forEach((ch) => {
      if (ch.level !== lastLevel) {
        lastLevel = ch.level;
        const groupHead = node("li", ch.level, "karo-book-toc-group");
        groupHead.setAttribute("role", "presentation");
        tocList.append(groupHead);
      }
      const chSolved = stages[ch.index].filter((t) => solved.has(t.id)).length;
      const done = chSolved === ch.count;
      const li = node("li", "", "karo-book-toc-item");
      const btn = node("button", "", `karo-book-toc-link${done ? " is-complete" : ""}`);
      btn.type = "button";
      btn.onclick = () => flipTo(ch.openerIndex);
      const label = node("span", "", "karo-book-toc-label");
      label.append(
        node("span", `${ch.index + 1}.`, "karo-book-toc-num"),
        node("span", ch.title, "karo-book-toc-name"),
      );
      const meta = node("span", done ? `✓ ${chSolved}/${ch.count}` : `${chSolved}/${ch.count}`, "karo-book-toc-count");
      btn.append(label, meta);
      li.append(btn);
      tocList.append(li);
    });
    rightBody.append(tocList);
  }

  function renderChapterSpread(spread, leftBody, rightBody, flipTo) {
    const ch = spread.chapter;
    const solved = solvedSet();
    const group = stages[ch.index];
    const chSolved = group.filter((t) => solved.has(t.id)).length;
    const done = chSolved === ch.count;
    const firstOpenOffset = group.findIndex((t) => !solved.has(t.id));
    const targetSpread = ch.firstTaskIndex + (firstOpenOffset >= 0 ? firstOpenOffset : 0);

    // Left Page: Full framed Studio photograph for this chapter
    leftBody.append(makeFramedPlate(ch.image, ch.title, ch.pos, "is-chapter-plate"));
    const caption = node("p", `Tafel ${ch.index + 1} · ${ch.title}`, "karo-book-caption");
    leftBody.append(caption);

    // Right Page: Chapter title, focus, progress & task grid preview
    const copy = node("div", "", "karo-book-chapter-opener");
    copy.append(
      node("p", `Kapitel ${ch.index + 1} · ${ch.level}`, "karo-book-kicker"),
      node("h2", ch.title, "karo-book-title"),
      node("p", ch.subtitle, "karo-book-prose"),
    );

    const progRow = node("div", "", "karo-book-progress-block");
    progRow.append(node("span", `${done ? "Kapitel abgeschlossen · " : ""}${chSolved} von ${ch.count} Aufgaben gelöst · Nr. ${ch.startNumber}–${ch.endNumber}`, "karo-book-meta-line"));
    const bar = node("progress", "", "karo-book-progress");
    bar.max = ch.count;
    bar.value = chSolved;
    progRow.append(bar);
    copy.append(progRow);

    // Compact printed index of puzzles in this chapter so user can pick any directly
    const indexGrid = node("div", "", "karo-book-num-grid");
    indexGrid.setAttribute("data-book-no-flip", "true");
    group.forEach((p, idx) => {
      const pSolved = solved.has(p.id);
      const isNext = idx === firstOpenOffset;
      const numBtn = button(pSolved ? "✓" : String(ch.startNumber + idx), () => {
        activePuzzleId = p.id;
        run = startPuzzle(p);
        message = "";
        flipTo(ch.firstTaskIndex + idx, "next");
      }, `karo-book-num-cell${pSolved ? " is-complete" : ""}${isNext ? " is-next" : ""}`);
      numBtn.setAttribute("aria-label", `Aufgabe ${ch.startNumber + idx}: ${p.theme}${pSolved ? " (gelöst)" : ""}`);
      numBtn.title = `Aufgabe ${ch.startNumber + idx} · ${p.theme}`;
      indexGrid.append(numBtn);
    });
    copy.append(indexGrid);

    const ctaRow = node("div", "", "karo-book-cta-row");
    ctaRow.append(button(
      firstOpenOffset > 0 ? `Weiter bei Aufgabe ${ch.startNumber + firstOpenOffset} →` : `Kapitel aufschlagen →`,
      () => flipTo(targetSpread, "next"),
      "button button-cta",
    ));
    copy.append(ctaRow);
    rightBody.append(copy);
  }

  function renderPuzzleSpread(spread, spreadIndex, leftBody, rightBody, flipTo, refresh) {
    const p = spread.puzzle;
    const ch = spread.chapter;
    const curRun = ensurePuzzleRun(p);
    const alreadySolved = solvedSet().has(p.id);
    const orientation = p.fen.split(" ")[1] === "b" ? COLOR.black : COLOR.white;

    const handleMove = (moveSan) => {
      if (curRun.complete || curRun.revealed) return;
      const result = playPuzzle(p, curRun, moveSan, (replies) => replies[Math.floor(Math.random() * replies.length)]);
      run = result.run;
      const mate = run.complete && puzzleGame(p, run).status().reason === "checkmate";
      sound(mate ? "checkmate-win" : run.complete ? "solved" : result.correct ? "correct" : "wrong", result.correct);
      const opponent = p.fen.split(" ")[1] === "w" ? "Schwarz" : "Weiß";
      message = result.correct
        ? (run.complete ? (mate ? "Schachmatt. Rätsel gelöst!" : "Richtig! Aufgabe gelöst.") : `Richtig! ${opponent} antwortet mit ${run.path.at(-1)}.`)
        : `${result.feedback} Versuche es erneut.`;
      if (run.complete) message += recordRun(p, run, utcDay(), false);
      refresh();
    };

    // Left Page: Compact illustration vignette, goal, hints, explanation & progress
    leftBody.append(makeFramedPlate(ch.image, ch.title, ch.pos, "is-vignette-plate"));
    leftBody.append(
      node("p", `Aufgabe ${spread.number} von ${puzzles.length} · ${ch.level}${alreadySolved && !curRun.complete ? " · Gelöst" : ""}`, "karo-book-kicker"),
      node("h2", p.theme, "karo-book-title is-compact"),
      node("p", p.goal ?? `Erzwinge Matt in höchstens ${p.mateIn} ${p.mateIn === 1 ? "Zug." : "Zügen."}`, "karo-book-prose"),
    );

    const status = node("p", message, `karo-book-feedback${curRun.complete ? " is-success" : curRun.revealed ? " is-info" : ""}`);
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    if (message) leftBody.append(status);

    if (curRun.complete || curRun.revealed) {
      const explainBox = node("div", "", "karo-book-explain-box");
      explainBox.append(
        node("p", curRun.complete ? "Lösungsweg" : "Aufgedeckte Lösung", "karo-book-kicker"),
        node("p", solutionLine(p, curRun).join("  "), "karo-book-solution-line"),
        node("p", puzzleExplanation(p, curRun), "karo-book-prose is-small"),
      );
      leftBody.append(explainBox);

      const postActs = node("div", "", "karo-book-cta-row");
      const nextIdx = spreadIndex + 1 < spreads.length ? spreadIndex + 1 : findNextOpenPuzzleSpreadIndex(spreads, solvedSet());
      if (nextIdx > 0 && nextIdx !== spreadIndex) {
        postActs.append(button("Nächste Seite →", () => flipTo(nextIdx, "next"), "button button-cta"));
      }
      postActs.append(button("Erneut versuchen", () => {
        run = startPuzzle(p);
        message = "";
        refresh();
      }, "button button-secondary karo-book-inline-btn"));
      leftBody.append(postActs);
    } else {
      const moveNumber = Math.floor(curRun.ply / 2) + 1;
      const sideLabel = orientation === COLOR.black ? "Schwarz ist am Zug" : "Weiß ist am Zug";
      leftBody.append(node("p", p.mateIn ? `${sideLabel} · Matt in höchstens ${p.mateIn - moveNumber + 1}` : sideLabel, "karo-book-turn-note"));

      if (curRun.hints > 0 && !curRun.ply) {
        const hintList = node("ul", "", "karo-book-hints");
        p.hints.slice(0, curRun.hints).forEach((h) => hintList.append(node("li", h)));
        leftBody.append(hintList);
      }

      const helpRow = node("div", "", "karo-book-help-row");
      helpRow.append(
        button("Hinweis", () => {
          sound("hint");
          run = hintPuzzle(p, curRun);
          message = run.ply
            ? `Eine Fortsetzung ist ${solutionLine(p, run)[run.ply]}.`
            : `Hinweis ${run.hints}/${p.hints.length}: ${p.hints[run.hints - 1] ?? ""}`;
          refresh();
        }, "button button-secondary karo-book-inline-btn"),
        button("Lösung anzeigen", () => {
          sound("hint");
          run = revealPuzzle(curRun);
          message = "";
          recordRun(p, run, utcDay(), false);
          refresh();
        }, "button button-secondary karo-book-inline-btn"),
      );
      leftBody.append(helpRow);
    }

    const chBarWrap = node("div", "", "karo-book-chapter-foot");
    chBarWrap.append(node("span", `Kapitel ${ch.index + 1} · Aufgabe ${spread.stagePos}/${spread.stageTotal}`, "karo-book-meta-line"));
    leftBody.append(chBarWrap);

    // Right Page: Live Interactive Chessboard mounted directly on parchment
    mountBoardPage(rightBody, p, curRun, orientation, handleMove, {
      label: `Aufgabe ${spread.number} · ${orientation === COLOR.black ? "Schwarz zieht" : "Weiß zieht"}`,
      onRetry: () => { run = startPuzzle(p); message = ""; refresh(); },
      onNext: (spreadIndex + 1 < spreads.length) ? () => flipTo(spreadIndex + 1, "next") : null,
    });
  }

  function mountBoardPage(container, p, curRun, orientation, onMove, opts = {}) {
    const pageWrap = node("div", "", "karo-book-board-page");
    pageWrap.setAttribute("data-book-no-flip", "true");
    if (opts.label) {
      pageWrap.append(node("p", opts.label, "karo-book-board-caption"));
    }

    const frame = node("div", "", "karo-book-board-frame");
    const boardNode = node("div", "", "learning-board karo-book-board");
    frame.append(boardNode);
    pageWrap.append(frame);

    const game = puzzleGame(p, curRun);
    if (curRun.complete) {
      const gameStatus = game.status();
      if (gameStatus.reason === "checkmate") frame.classList.add("is-checkmate");
      try {
        board = new KaroBoard(boardNode, { position: game.fen(), orientation, style: { animationDuration: 0 } });
        renderBoardFxLayer(boardNode, computeSquareFx(game, gameStatus), orientation);
      } catch {
        boardNode.replaceChildren(node("p", "Brett nicht verfügbar."));
      }
      const doneRow = node("div", "", "karo-book-board-actions");
      if (opts.onNext) doneRow.append(button("Nächste Seite →", opts.onNext, "button button-cta"));
      if (opts.onRetry) doneRow.append(button("Nochmal", opts.onRetry, "button button-secondary karo-book-inline-btn"));
      pageWrap.append(doneRow);
    } else if (curRun.revealed) {
      try {
        board = new KaroBoard(boardNode, { position: game.fen(), orientation, style: { animationDuration: 0 } });
      } catch {
        boardNode.replaceChildren(node("p", "Brett nicht verfügbar."));
      }
      const revRow = node("div", "", "karo-book-board-actions");
      if (opts.onNext) revRow.append(button("Nächste Seite →", opts.onNext, "button button-cta"));
      if (opts.onRetry) revRow.append(button("Selbst versuchen", opts.onRetry, "button button-secondary karo-book-inline-btn"));
      pageWrap.append(revRow);
    } else {
      const form = node("form", "", "karo-book-move-form");
      const label = node("label", "Zug");
      const select = node("select", "", "karo-book-move-select");
      select.setAttribute("aria-label", "Zug auswählen");
      for (const move of game.moves()) {
        const option = node("option", move.san);
        option.value = move.san;
        select.append(option);
      }
      label.append(select);
      const send = node("button", "Prüfen", "button button-primary karo-book-inline-btn");
      send.type = "submit";
      form.append(label, send);
      form.onsubmit = (event) => { event.preventDefault(); onMove(select.value); };
      pageWrap.append(form);

      try {
        board = new KaroBoard(boardNode, { position: game.fen(), orientation, style: { animationDuration: 0 } });
        board.enableMoveInput((event) => {
          if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return game.moves(event.squareFrom).length > 0;
          if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
            const move = game.moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
            if (event.squareFrom !== event.squareTo) queueMicrotask(() => { if (pageWrap.isConnected) onMove(move?.san ?? ""); });
            return false;
          }
          return true;
        });
      } catch {
        boardNode.replaceChildren(node("p", "Brett nicht verfügbar. Nutze die Zugauswahl."));
      }
    }

    container.append(pageWrap);
  }

  function openDaily(dailyTask, day) {
    if (!dailyTask) return;
    sound("taskStart");
    view = "daily";
    dailyState = { puzzle: dailyTask, day, run: startPuzzle(dailyTask), message: "" };
    renderDailySpread();
  }

  function renderDailySpread() {
    destroyAll();
    const { puzzle: p, day, run: dRun } = dailyState;
    if (!p) { mountBook(true, 0); return; }
    const orientation = p.fen.split(" ")[1] === "b" ? COLOR.black : COLOR.white;

    const stage = node("div", "", "karo-book-stage is-open is-puzzle-book");
    const toolbar = node("div", "", "karo-book-toolbar");
    const backBtn = button("← Zurück ins Buch", () => mountBook(true), "button button-secondary karo-book-tool-btn");
    const libBtn = button("Bibliothek", renderList, "button button-secondary karo-book-tool-btn");
    toolbar.append(node("div", "", "karo-book-toolbar-group"), node("div", "", "karo-book-toolbar-group"));
    toolbar.children[0].append(backBtn);
    toolbar.children[1].append(libBtn);
    stage.append(toolbar);

    const bookWrap = node("div", "", "karo-open-book-shell");
    const book = node("article", "", "karo-open-book is-special-spread");
    const leftPage = node("section", "", "karo-book-page karo-book-page-left");
    const rightPage = node("section", "", "karo-book-page karo-book-page-right");
    const gutter = node("div", "", "karo-book-gutter");
    gutter.setAttribute("aria-hidden", "true");
    const leftHead = node("header", "", "karo-book-running-head");
    leftHead.append(node("span", `Tagesrätsel · ${day}`));
    const rightHead = node("header", "", "karo-book-running-head is-right");
    rightHead.append(node("span", p.level));
    const leftBody = node("div", "", "karo-book-page-body");
    const rightBody = node("div", "", "karo-book-page-body");

    leftBody.append(
      makeFramedPlate(PUZZLE_HERO_IMAGE, "Tagesrätsel", "64% 42%", "is-vignette-plate"),
      node("p", `Lesezeichen · ${day}`, "karo-book-kicker"),
      node("h2", p.theme, "karo-book-title is-compact"),
      node("p", p.goal ?? `Erzwinge Matt in höchstens ${p.mateIn} ${p.mateIn === 1 ? "Zug." : "Zügen."}`, "karo-book-prose"),
    );

    if (dailyState.message) {
      const msg = node("p", dailyState.message, `karo-book-feedback${dRun.complete ? " is-success" : ""}`);
      msg.setAttribute("role", "status");
      leftBody.append(msg);
    }

    if (dRun.complete || dRun.revealed) {
      const box = node("div", "", "karo-book-explain-box");
      box.append(
        node("p", dRun.complete ? "Lösungsweg" : "Aufgedeckte Lösung", "karo-book-kicker"),
        node("p", solutionLine(p, dRun).join("  "), "karo-book-solution-line"),
        node("p", puzzleExplanation(p, dRun), "karo-book-prose is-small"),
      );
      leftBody.append(box);
    } else {
      const helpRow = node("div", "", "karo-book-help-row");
      helpRow.append(
        button("Hinweis", () => {
          sound("hint");
          dailyState.run = hintPuzzle(p, dRun);
          dailyState.message = dailyState.run.ply
            ? `Eine Fortsetzung ist ${solutionLine(p, dailyState.run)[dailyState.run.ply]}.`
            : `Hinweis: ${p.hints.slice(0, dailyState.run.hints).join(" ")}`;
          renderDailySpread();
        }, "button button-secondary karo-book-inline-btn"),
        button("Lösung anzeigen", () => {
          sound("hint");
          dailyState.run = revealPuzzle(dRun);
          dailyState.message = "";
          recordRun(p, dailyState.run, day, true);
          renderDailySpread();
        }, "button button-secondary karo-book-inline-btn"),
      );
      leftBody.append(helpRow);
    }

    const handleDailyMove = (moveSan) => {
      if (dRun.complete || dRun.revealed) return;
      const result = playPuzzle(p, dRun, moveSan, (replies) => replies[Math.floor(Math.random() * replies.length)]);
      dailyState.run = result.run;
      const mate = result.run.complete && puzzleGame(p, result.run).status().reason === "checkmate";
      sound(mate ? "checkmate-win" : result.run.complete ? "solved" : result.correct ? "correct" : "wrong", result.correct);
      const opponent = p.fen.split(" ")[1] === "w" ? "Schwarz" : "Weiß";
      dailyState.message = result.correct
        ? (result.run.complete ? (mate ? "Schachmatt. Tagesrätsel gelöst!" : "Tagesrätsel gelöst!") : `Richtig! ${opponent} antwortet mit ${result.run.path.at(-1)}.`)
        : `${result.feedback} Versuche es erneut.`;
      if (result.run.complete) dailyState.message += recordRun(p, result.run, day, true);
      renderDailySpread();
    };

    mountBoardPage(rightBody, p, dRun, orientation, handleDailyMove, {
      label: orientation === COLOR.black ? "Schwarz zieht" : "Weiß zieht",
      onRetry: () => { dailyState.run = startPuzzle(p); dailyState.message = ""; renderDailySpread(); },
      onNext: () => mountBook(true),
    });

    leftPage.append(leftHead, leftBody);
    rightPage.append(rightHead, rightBody);
    book.append(leftPage, rightPage, gutter);
    bookWrap.append(book);
    stage.append(bookWrap);
    root.append(stage);
  }

  function renderList() {
    view = "list";
    destroyAll();
    const today = utcDay();
    const stats = puzzleStats(data, today);
    const solved = solvedSet();

    const shell = node("div", "", "karo-book-library");
    shell.append(button("← Zurück ins Buch", () => mountBook(true), "button button-secondary"));
    shell.append(node("h2", "Rätselbibliothek"));

    const card = node("article", "", "route-card learning-card");
    const dailyTask = dailyPuzzle(today, data.attempts);
    const dailyButton = button("Tagesrätsel öffnen", () => openDaily(dailyTask, today), "button button-primary");
    dailyButton.disabled = !dailyTask;
    card.append(
      node("h3", "Tagesrätsel"),
      node("p", dailyTask ? `${today} · ${data.attempts.some((a) => a.daily && a.day === today) ? "Abgeschlossen" : "Offen"}` : "Alle Aufgaben sind gelöst."),
      dailyButton,
    );
    shell.append(card);

    const summary = node("article", "", "route-card learning-card");
    summary.append(
      node("h3", "Deine Statistik"),
      node("p", `${stats.solved} von ${puzzles.length} Rätseln gelöst · ${stats.attempts} beendete Versuche`),
      node("p", `Erfolgsquote ${stats.success === null ? "–" : `${stats.success}%`} · Tagesserie ${stats.streak}`),
    );
    const themesProgress = node("details");
    themesProgress.append(node("summary", "Fortschritt nach Thema"));
    for (const [theme, count] of Object.entries(stats.themes)) {
      themesProgress.append(node("p", `${theme}: ${count}/${puzzles.filter((p) => p.theme === theme).length}`));
    }
    summary.append(themesProgress);
    shell.append(summary, node("h3", "Rätsel auswählen"));

    const controls = node("div", "", "karo-library-controls");
    const label = node("label", "Filter ");
    const select = node("select", "", "puzzle-filter");
    for (const [value, title] of [
      ["all", "Alle"],
      ["open", "Offen"],
      ["solved", "Gelöst"],
      ...themes.map((t) => [`theme:${t}`, t]),
      ...["Einfach", "Mittel", "Schwer"].map((t) => [`level:${t}`, t]),
    ]) {
      const option = node("option", title);
      option.value = value;
      select.append(option);
    }
    select.value = filter;
    select.onchange = () => { filter = select.value; renderList(); };
    label.append(select);

    const unsolved = trainingPuzzles.filter((p) => !solved.has(p.id));
    const randomBtn = button("Gemischtes Rätsel", () => {
      const pick = unsolved[Math.floor(Math.random() * unsolved.length)];
      if (!pick) return;
      activePuzzleId = pick.id;
      run = startPuzzle(pick);
      message = "";
      mountBook(true, findPuzzleSpreadIndex(spreads, pick.id));
    });
    randomBtn.disabled = !unsolved.length;
    controls.append(label, randomBtn);
    shell.append(controls);

    const grid = node("div", "", "learning-course-grid");
    const list = trainingPuzzles.filter((p) => filter === "all" || (filter === "open" && !solved.has(p.id)) || (filter === "solved" && solved.has(p.id)) || filter === `theme:${p.theme}` || filter === `level:${p.level}`);
    if (!list.length) grid.append(node("p", "Für diesen Filter sind keine Rätsel vorhanden.", "muted"));
    for (const p of list) {
      const row = node("article", "", "route-card learning-card");
      row.dataset.puzzleId = p.id;
      row.append(
        node("h4", p.theme),
        node("p", `${p.level} · ${solved.has(p.id) ? "Gelöst" : "Offen"}`),
        button("Im Buch aufschlagen", () => {
          activePuzzleId = p.id;
          run = startPuzzle(p);
          message = "";
          mountBook(true, findPuzzleSpreadIndex(spreads, p.id));
        }),
      );
      grid.append(row);
    }
    shell.append(grid);
    root.append(shell);
  }

  mountBook(false);
}
