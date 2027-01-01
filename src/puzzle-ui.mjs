import { COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { KaroBoard } from "./karo-board.mjs";
import { puzzles, themes, trainingPuzzles } from "./puzzle-content.mjs";
import { playChessSound } from "./chess-audio.mjs";
import { computeSquareFx, renderBoardFxLayer } from "./chess-board-fx.mjs";
import { solutionLine, puzzleExplanation, utcDay, dailyPuzzle, startPuzzle, puzzleGame, playPuzzle, hintPuzzle, revealPuzzle,
  readPuzzleProgress, savePuzzleProgress, recordAttempt, puzzleStats } from "./puzzle-progress.mjs";
import { PUZZLE_HERO_IMAGE, computeSerpentineCoords, buildGlowingPathSvg } from "./path-visuals.mjs";

export function initPuzzles(doc, storage) {
  const root = doc.querySelector("#puzzle-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  const sound = (kind, piecePlaced = false) => playChessSound(kind, { win: doc.defaultView, piecePlaced });
  const stages = ["Einfach", "Mittel", "Schwer"].flatMap(level => {
    const group = trainingPuzzles.filter(p => p.level === level);
    return Array.from({ length: Math.ceil(group.length / 16) }, (_, index) => group.slice(index * 16, (index + 1) * 16));
  });
  let stage = null;
  let data = readPuzzleProgress(storage), board, puzzle, run, daily, day, filter = "all", message = "";
  let mode = "path"; // path | list | exercise
  const compactMedia = doc.defaultView?.matchMedia?.("(max-width: 760px)");
  compactMedia?.addEventListener?.("change", () => { if (mode === "path") renderPath(); });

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
  const clear = () => {
    if (board) { board.destroy(); board = null; }
    root.replaceChildren();
  };
  function record() {
    data = recordAttempt(data, run, day, daily);
    if (!savePuzzleProgress(storage, data)) message += " Fortschritt konnte nicht gespeichert werden.";
  }

  function renderPath() {
    mode = "path";
    clear();
    puzzle = null;
    const today = utcDay();
    const stats = puzzleStats(data, today);
    const solved = new Set(data.attempts.filter((a) => a.solved).map((a) => a.id));
    const nextPuzzle = trainingPuzzles.find(p => !solved.has(p.id));
    const stageIndex = stage ?? Math.max(0, stages.findIndex(group => group.includes(nextPuzzle)));
    const group = stages[stageIndex];
    const offset = trainingPuzzles.indexOf(group[0]);
    const dailyTask = dailyPuzzle(today, data.attempts);
    const dailyDone = data.attempts.some((a) => a.daily && a.day === today);
    const groupThemes = [...new Set(group.map(task => task.theme))];
    const stageSolved = group.filter(task => solved.has(task.id)).length;

    const shell = node("div", "", "karo-puzzle-path-shell karo-studio-puzzle");

    // Cinematic Dark Studio Hero Banner
    const topBar = node("header", "", "karo-studio-hero karo-puzzle-hero");
    const heroImg = doc.createElement("img");
    heroImg.src = PUZZLE_HERO_IMAGE;
    heroImg.alt = "";
    heroImg.className = "karo-studio-hero-img";
    heroImg.decoding = "async";
    heroImg.onerror = () => heroImg.remove();
    topBar.append(heroImg, node("div", "", "karo-studio-hero-scrim"));

    const heroBody = node("div", "", "karo-studio-hero-body");
    const titleWrap = node("div", "", "karo-studio-hero-copy");
    titleWrap.append(
      node("p", `Etappe ${stageIndex + 1}/${stages.length} · ${group[0].level} · ${stageSolved}/${group.length} gelöst`, "karo-studio-eyebrow"),
      node("h2", "Trainingspfad", "karo-studio-hero-title"),
      node("p", `${stats.solved} von ${puzzles.length} Rätseln gelöst${stats.streak ? ` · ${stats.streak} Tage Serie` : ""}`, "karo-studio-hero-lead"),
    );
    const progress = node("progress", "", "karo-studio-progress karo-training-progress");
    progress.max = puzzles.length;
    progress.value = stats.solved;
    progress.setAttribute("aria-label", `${stats.solved} von ${puzzles.length} Rätseln gelöst`);
    titleWrap.append(progress);

    const dock = node("div", "", "karo-path-dock karo-puzzle-dock");
    const actions = node("div", "", "karo-path-cta-row");
    const solveBtn = button(nextPuzzle ? "Rätsel lösen" : "Alle Rätsel gelöst", () => open(nextPuzzle, false, today), "button button-cta");
    solveBtn.disabled = !nextPuzzle;
    const dailyChip = button(dailyDone ? "Tagesrätsel ✓" : "Tagesrätsel", () => open(dailyTask, true, today), "button button-secondary karo-path-daily-btn");
    dailyChip.disabled = !dailyTask;
    const libBtn = button("Bibliothek", renderList, "button button-secondary");
    actions.append(solveBtn, dailyChip, libBtn);
    dock.append(actions);
    heroBody.append(titleWrap, dock);
    topBar.append(heroBody);
    shell.append(topBar);

    // Stage Navigation Bar
    const stagesNav = node("div", "", "karo-path-stage-nav karo-studio-stage-nav");
    function selectStage(index) {
      stage = index;
      renderPath();
      root.querySelector(".karo-path-stage-label")?.focus();
    }
    const prev = button("←", () => selectStage(stageIndex - 1), "button button-secondary karo-stage-arrow");
    const next = button("→", () => selectStage(stageIndex + 1), "button button-secondary karo-stage-arrow");
    prev.setAttribute("aria-label", "Vorherige Etappe");
    next.setAttribute("aria-label", "Nächste Etappe");
    prev.disabled = stageIndex === 0;
    next.disabled = stageIndex === stages.length - 1;
    const stageCenter = node("div", "", "karo-stage-center");
    const stageLabel = node("span", groupThemes.length === 1 ? groupThemes[0] : "Taktikmix", "karo-path-stage-label");
    stageLabel.tabIndex = -1;
    stageCenter.append(
      stageLabel,
      node("span", `${group[0].level} · Nr. ${offset + 1}–${offset + group.length}`, "karo-stage-meta"),
    );
    const stageDots = node("div", "", "karo-stage-dots");
    stageDots.setAttribute("aria-hidden", "true");
    stages.forEach((grp, idx) => {
      const dot = node("span", "", "karo-stage-dot");
      if (idx === stageIndex) dot.classList.add("is-current");
      else if (grp.every(t => solved.has(t.id))) dot.classList.add("is-complete");
      stageDots.append(dot);
    });
    stageCenter.append(stageDots);
    stagesNav.append(prev, stageCenter, next);
    shell.append(stagesNav);

    // Glowing Serpentine Path Canvas
    const routeCard = node("section", "", "karo-studio-route-card");
    routeCard.setAttribute("aria-label", `Rätselroute Etappe ${stageIndex + 1}`);
    const compact = Boolean(doc.defaultView?.matchMedia?.("(max-width: 760px)")?.matches);
    const cols = compact ? 2 : 4;
    const layout = computeSerpentineCoords(
      group.length,
      cols,
      compact
        ? { width: 520, padX: 122, topY: 74, rowGap: 156 }
        : { width: 1000, padX: 132, topY: 80, rowGap: 136 },
    );

    // Determine how far the glowing amber-gold line reaches
    let litCount = 0;
    const nextInStage = group.indexOf(nextPuzzle);
    if (nextInStage >= 0) {
      litCount = nextInStage + 1;
    } else if (stageSolved === group.length) {
      litCount = group.length;
    } else {
      for (let i = 0; i < group.length; i++) {
        if (solved.has(group[i].id)) litCount = i + 1;
      }
    }

    const stageWrap = node("div", "", "karo-serpentine-stage");
    stageWrap.style.aspectRatio = `${layout.width} / ${layout.height}`;
    stageWrap.append(buildGlowingPathSvg(doc, layout, litCount));

    const list = node("ol", "", "karo-training-list karo-puzzle-steps karo-serpentine-nodes");
    list.setAttribute("role", "list");
    group.forEach((task, index) => {
      const pt = layout.coords[index];
      const row = node("li", "", "karo-serpentine-item");
      row.style.left = `${(pt.x / layout.width) * 100}%`;
      row.style.top = `${(pt.y / layout.height) * 100}%`;
      const complete = solved.has(task.id);
      const isCurrent = task === nextPuzzle;
      const state = complete ? "Gelöst" : isCurrent ? "Als Nächstes" : "";
      const taskButton = button("", () => open(task, false, today, true), "karo-training-row karo-route-node");
      if (complete) taskButton.classList.add("is-complete");
      if (isCurrent) {
        taskButton.classList.add("is-next");
        taskButton.setAttribute("aria-current", "step");
      }
      const number = offset + index + 1;
      taskButton.setAttribute("aria-label", [`Aufgabe ${number}`, task.theme, state].filter(Boolean).join(" · "));
      taskButton.append(node("span", complete ? "✓" : String(number), "karo-training-index karo-route-medallion"));
      taskButton.append(node("span", task.theme, "karo-step-theme karo-route-label"));
      row.append(taskButton);
      list.append(row);
    });
    stageWrap.append(list);
    routeCard.append(stageWrap);
    shell.append(routeCard);
    root.append(shell);
  }

  function renderList() {
    mode = "list";
    clear();
    puzzle = null;
    const today = utcDay(), stats = puzzleStats(data, today), solved = new Set(data.attempts.filter((a) => a.solved).map((a) => a.id));
    root.append(button("← Zur Trainingsübersicht", renderPath, "button button-secondary"));
    root.append(node("h2", "Rätselbibliothek"));
    const card = node("article", "", "route-card learning-card");
    const dailyTask = dailyPuzzle(today, data.attempts);
    const dailyButton = button("Tagesrätsel öffnen", () => open(dailyTask, true, today), "button button-primary");
    dailyButton.disabled = !dailyTask;
    card.append(node("h3", "Tagesrätsel"), node("p", dailyTask ? `${today} · ${data.attempts.some(a => a.daily && a.day === today) ? "Abgeschlossen" : "Offen"}` : "Alle Aufgaben sind gelöst."), dailyButton);
    root.append(card);
    const summary = node("article", "", "route-card learning-card");
    summary.append(node("h3", "Deine Statistik"), node("p", `${stats.solved} von ${puzzles.length} Rätseln gelöst · ${stats.attempts} beendete Versuche`),
      node("p", `Erfolgsquote ${stats.success === null ? "–" : stats.success + "%"} · Tagesserie ${stats.streak}`));
    const themesProgress = node("details");
    themesProgress.append(node("summary", "Fortschritt nach Thema"));
    for (const [theme, count] of Object.entries(stats.themes)) themesProgress.append(node("p", `${theme}: ${count}/${puzzles.filter((p) => p.theme === theme).length}`));
    summary.append(themesProgress);
    root.append(summary, node("h3", "Rätsel auswählen"));
    const label = node("label", "Filter "), select = node("select", "", "puzzle-filter");
    for (const [value, title] of [["all", "Alle"], ["open", "Offen"], ["solved", "Gelöst"], ...themes.map((t) => [`theme:${t}`, t]), ...["Einfach", "Mittel", "Schwer"].map((t) => [`level:${t}`, t])]) {
      const option = node("option", title); option.value = value; select.append(option);
    }
    select.value = filter; select.onchange = () => { filter = select.value; renderList(); }; label.append(select); root.append(label);
    const unsolved = trainingPuzzles.filter(p => !solved.has(p.id));
    const randomPuzzle = button("Gemischtes Rätsel", () => open(unsolved[Math.floor(Math.random() * unsolved.length)], false, utcDay()));
    randomPuzzle.disabled = !unsolved.length;
    root.append(randomPuzzle);
    const list = trainingPuzzles.filter((p) => filter === "all" || (filter === "open" && !solved.has(p.id)) || (filter === "solved" && solved.has(p.id)) || filter === `theme:${p.theme}` || filter === `level:${p.level}`);
    if (!list.length) root.append(node("p", "Für diesen Filter sind keine Rätsel vorhanden.", "muted"));
    for (const p of list) {
      const row = node("article", "", "route-card learning-card");
      row.dataset.puzzleId = p.id;
      row.append(node("h4", p.theme), node("p", `${p.level} · ${solved.has(p.id) ? "Gelöst" : "Offen"}`), button("Rätsel öffnen", () => open(p, false, utcDay())));
      root.append(row);
    }
  }

  function open(p, isDaily, date, transition = false) {
    if (!p) return;
    sound("taskStart");
    puzzle = p; daily = isDaily; day = date; run = startPuzzle(p); message = ""; exercise();
    if (transition) {
      const heading = root.querySelector("h2");
      heading.tabIndex = -1;
      heading.focus();
      root.querySelector(".learning-workspace")?.classList.add("karo-puzzle-arrive");
    }
  }
  function submit(move) {
    if (run.complete || run.revealed) return;
    const result = playPuzzle(puzzle, run, move, replies => replies[Math.floor(Math.random() * replies.length)]);
    run = result.run;
    const mate = run.complete && puzzleGame(puzzle, run).status().reason === "checkmate";
    sound(mate ? "checkmate-win" : run.complete ? "solved" : result.correct ? "correct" : "wrong", result.correct);
    const opponent = puzzle.fen.split(" ")[1] === "w" ? "Schwarz" : "Weiß";
    message = result.correct ? run.complete ? "Richtig!" : "Richtig! " + opponent + " antwortet mit " + run.path.at(-1) + "." : result.feedback + " Versuche es erneut.";
    if (run.complete) record();
    exercise();
  }
  function exercise() {
    mode = "exercise";
    clear();
    const orientation = puzzle.fen.split(" ")[1] === "b" ? COLOR.black : COLOR.white;
    const topNav = node("div", "", "karo-ex-nav");
    topNav.append(
      button("← Zur Übersicht", renderPath),
      button("Alle Rätsel", renderList),
    );
    root.append(topNav, node("h2", puzzle.theme), node("p", puzzle.goal ?? "Erzwinge Matt in höchstens " + puzzle.mateIn + (puzzle.mateIn === 1 ? " Zug." : " Zügen.")));
    const status = node("p", message, "learning-feedback");
    status.setAttribute("role", "status");
    root.append(status);
    if (run.complete || run.revealed) {
      const solvedSet = new Set(data.attempts.filter((a) => a.solved).map((a) => a.id));
      const index = trainingPuzzles.indexOf(puzzle);
      const ordered = [...trainingPuzzles.slice(index + 1), ...trainingPuzzles.slice(0, index)];
      const nextOpen = ordered.find(p => !solvedSet.has(p.id));
      const card = node("article", "", "route-card learning-card");
      if (run.complete) {
        const game = puzzleGame(puzzle, run);
        const gameStatus = game.status();
        const finalBoard = node("div", "", "learning-board karo-puzzle-final");
        root.append(finalBoard);
        try {
          board = new KaroBoard(finalBoard, { position: game.fen(), orientation, style: { animationDuration: 0 } });
          renderBoardFxLayer(finalBoard, computeSquareFx(game, gameStatus), orientation);
          if (gameStatus.reason === "checkmate") {
            finalBoard.classList.add("karo-puzzle-mate");
            status.textContent = "Schachmatt. Rätsel gelöst!";
          }
        } catch { finalBoard.remove(); }
      }
      card.append(
        node("h3", run.complete ? "Rätsel gelöst!" : "Lösung aufgedeckt"),
        node("p", solutionLine(puzzle, run).join("  ")),
        node("p", puzzleExplanation(puzzle, run)),
      );
      const acts = node("div", "", "chess-actions");
      if (nextOpen) acts.append(button("Nächstes Rätsel →", () => open(nextOpen, false, utcDay(), true), "button button-cta"));
      acts.append(button("Erneut versuchen", () => open(puzzle, daily, day)));
      acts.append(button("Zur Trainingsübersicht", renderPath));
      card.append(acts);
      root.append(card);
      return;
    }
    const moveNumber = Math.floor(run.ply / 2) + 1;
    const side = orientation === COLOR.black ? "Schwarz zieht" : "Weiß zieht";
    root.append(node("p", puzzle.mateIn ? `${side} · Matt in höchstens ${puzzle.mateIn - moveNumber + 1}` : side, "muted"));
    const game = puzzleGame(puzzle, run), workspace = node("div", "", "learning-workspace"), boardNode = node("div", "", "learning-board");
    workspace.append(boardNode); root.append(workspace);
    const form = node("form", "", "learning-move-form"), label = node("label", "Zug auswählen"), select = node("select");
    for (const move of game.moves()) { const option = node("option", move.san); option.value = move.san; select.append(option); }
    label.append(select);
    const send = node("button", "Zug prüfen", "button button-primary"); send.type = "submit";
    form.append(label, send);
    form.onsubmit = (event) => { event.preventDefault(); submit(select.value); };
    workspace.append(form);
    workspace.append(
      button("Hinweis aufdecken", () => { sound("hint");
        run = hintPuzzle(puzzle, run);
        message = run.ply ? "Eine Fortsetzung ist " + solutionLine(puzzle, run)[run.ply] + "."
          : puzzle.hints.slice(0, run.hints).join(" ");
        exercise(); }),
      button("Lösung anzeigen", () => { sound("hint"); run = revealPuzzle(run); message = ""; record(); exercise(); }),
    );
    try {
      board = new KaroBoard(boardNode, { position: game.fen(), orientation, style: { animationDuration: 0 } });
      board.enableMoveInput((event) => {
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return game.moves(event.squareFrom).length > 0;
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          const move = game.moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
          if (event.squareFrom !== event.squareTo) queueMicrotask(() => { if (workspace.isConnected) submit(move?.san ?? ""); });
          return false;
        }
        return true;
      });
    } catch { boardNode.replaceChildren(node("p", "Brett nicht verfügbar. Nutze die Zugauswahl.")); }
  }

  renderPath();
}
