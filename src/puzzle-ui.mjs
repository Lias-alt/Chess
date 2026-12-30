import { Chessboard, COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { puzzles, themes, trainingPuzzles } from "./puzzle-content.mjs";
import { playChessSound } from "./chess-audio.mjs";
import { computeSquareFx, renderBoardFxLayer } from "./chess-board-fx.mjs";
import { solutionLine, puzzleExplanation, utcDay, dailyPuzzle, startPuzzle, puzzleGame, playPuzzle, hintPuzzle, revealPuzzle,
  readPuzzleProgress, savePuzzleProgress, recordAttempt, puzzleStats } from "./puzzle-progress.mjs";
import { computePuzzlePathNodes, buildMeadowScenerySvg } from "./path-visuals.mjs";

const COACH_AVATAR = "/src/assets/images/karo_coach_avatar_1798491945103.jpg";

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
    const { nodes } = computePuzzlePathNodes(group, solved);
    const offset = trainingPuzzles.indexOf(group[0]);
    const dailyTask = dailyPuzzle(today, data.attempts);
    const dailyDone = data.attempts.some((a) => a.daily && a.day === today);

    const shell = node("div", "", "karo-puzzle-path-shell");

    // Top HUD Header inside path (video 00:07)
    const topBar = node("div", "", "karo-path-topbar");
    const coachBadge = node("div", "", "karo-path-coach-mini");
    const img = doc.createElement("img");
    img.src = COACH_AVATAR;
    img.alt = "Karo-Coach";
    img.className = "karo-path-coach-img";
    img.setAttribute("referrerpolicy", "no-referrer");
    coachBadge.append(img);
    const titleWrap = node("div", "", "karo-path-title-wrap");
    titleWrap.append(
      node("strong", "Taktikaufgaben", "karo-path-title"),
      node("span", `Etappe ${stageIndex + 1}/${stages.length} · ${group[0].level}`, "karo-path-sub"),
    );
    const dailyChip = button(dailyDone ? "Tagesrätsel ✓" : "Tagesrätsel", () => open(dailyTask, true, today), "karo-path-daily-btn");
    dailyChip.disabled = !dailyTask;
    topBar.append(coachBadge, titleWrap, dailyChip);
    shell.append(topBar);
    const stagesNav = node("div", "", "chess-actions karo-path-stage-nav");
    function selectStage(index) {
      stage = index;
      renderPath();
      root.querySelector(".karo-path-stage-label")?.focus();
    }
    const prev = button("← Etappe", () => selectStage(stageIndex - 1));
    const next = button("Etappe →", () => selectStage(stageIndex + 1));
    prev.disabled = stageIndex === 0;
    next.disabled = stageIndex === stages.length - 1;
    const stageLabel = node("span", `Aufgaben ${offset + 1}–${offset + group.length}`, "karo-path-stage-label");
    stageLabel.tabIndex = -1;
    stagesNav.append(prev, stageLabel, next);
    shell.append(stagesNav);

    // Scrollable isometric meadow -> wooden logs -> sky & clouds viewport
    const scroller = node("div", "", "karo-path-scroller");
    const canvasHeight = Math.max(1140, nodes.length * 76 + 180);
    const world = node("div", "", "karo-path-world");
    world.style.height = `${canvasHeight}px`;

    world.append(buildMeadowScenerySvg(doc, canvasHeight));

    // Place numbered wooden/stone stepping-stone nodes from BOTTOM -> UP
    const nodesLayer = node("div", "", "karo-path-nodes");
    let currentEl = null;
    for (let i = 0; i < nodes.length; i++) {
      const item = nodes[i];
      if (!item.puzzle) continue;
      const number = offset + item.index;
      const yBottom = 88 + i * 68;
      const btn = node("button", "", `karo-path-node is-${item.state}${item.isCloudTier ? " is-cloud-tier" : ""}`);
      btn.type = "button";
      btn.style.left = `${item.xPct}%`;
      btn.style.bottom = `${yBottom}px`;

      if (item.state === "solved") {
        btn.append(node("span", "✓", "karo-path-node-glyph"));
        btn.setAttribute("aria-label", `Rätsel ${number}: ${item.puzzle.theme} (gelöst)`);
      } else {
        btn.append(node("span", String(number), "karo-path-node-num"));
        btn.setAttribute("aria-label", `Rätsel ${number}: ${item.puzzle.theme} (${item.puzzle.level})`);
        if (item.state === "current") {
          const marker = node("span", "Nächste", "karo-path-next-tag");
          btn.append(marker);
          currentEl = btn;
        }
      }

      if (item.puzzle) {
        const cap = node("span", item.puzzle.theme, "karo-path-node-cap");
        btn.append(cap);
        btn.addEventListener("click", () => open(item.puzzle, false, today));
      }
      nodesLayer.append(btn);
    }
    world.append(nodesLayer);
    scroller.append(world);

    // Floating jump-to-current arrow button (video 00:22)
    const jumpBtn = button("↓", () => {
      if (currentEl) currentEl.scrollIntoView({ behavior: "smooth", block: "center" });
      else scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
    }, "karo-path-jump-btn");
    jumpBtn.setAttribute("aria-label", "Zur aktuellen Station springen");
    shell.append(scroller, jumpBtn);

    // Sticky bottom progress bar + List button + Solve CTA (video 00:07)
    const dock = node("div", "", "karo-path-dock");
    const progRow = node("div", "", "karo-path-prog-row");
    progRow.append(node("span", `${stats.solved}/${puzzles.length}  🔥 ${stats.streak}`, "karo-path-prog-text"));
    const bar = node("div", "", "karo-gold-bar karo-path-gold-bar");
    const fill = node("div", "", "karo-gold-bar-fill");
    fill.style.width = `${Math.max(4, puzzles.length ? Math.round((stats.solved / puzzles.length) * 100) : 0)}%`;
    bar.append(fill);
    progRow.append(bar);

    const ctaRow = node("div", "", "karo-path-cta-row");
    const listBtn = button("☰", () => renderList(), "karo-path-list-btn");
    listBtn.setAttribute("aria-label", "Listen- und Filteransicht öffnen");
    const solveBtn = button(nextPuzzle ? "Rätsel lösen" : "Alle Rätsel gelöst", () => open(nextPuzzle, false, today), "button button-cta karo-path-solve-cta");
    solveBtn.disabled = !nextPuzzle;
    ctaRow.append(listBtn, solveBtn);

    dock.append(progRow, ctaRow);
    shell.append(dock);
    root.append(shell);

    // Scroll initially to the bottom meadow where the journey starts (or current node)
    const scrollStart = () => {
      if (currentEl) currentEl.scrollIntoView({ behavior: "auto", block: "center" });
      else scroller.scrollTop = scroller.scrollHeight;
    };
    if (typeof doc.defaultView?.requestAnimationFrame === "function") {
      doc.defaultView.requestAnimationFrame(scrollStart);
    }
  }

  function renderList() {
    mode = "list";
    clear();
    puzzle = null;
    const today = utcDay(), stats = puzzleStats(data, today), solved = new Set(data.attempts.filter((a) => a.solved).map((a) => a.id));
    root.append(button("← Zum Rätsel-Pfad", renderPath, "button button-secondary"));
    root.append(node("h2", "Taktiktraining"), node("p", "Fortschritt bleibt in diesem Browser. Das Tagesrätsel wechselt um 00:00 UTC.", "muted"));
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
      button("← Zum Pfad", renderPath),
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
          board = new Chessboard(finalBoard, { position: game.fen(), orientation, assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 } });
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
      acts.append(button("Zurück zum Pfad", renderPath));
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
      board = new Chessboard(boardNode, { position: game.fen(), orientation, assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 } });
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
