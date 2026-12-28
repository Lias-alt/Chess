import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { puzzles, themes } from "./puzzle-content.mjs";
import { utcDay, dailyPuzzle, startPuzzle, puzzleGame, playPuzzle, hintPuzzle, revealPuzzle,
  readPuzzleProgress, savePuzzleProgress, recordAttempt, puzzleStats } from "./puzzle-progress.mjs";

export function initPuzzles(doc, storage) {
  const root = doc.querySelector("#puzzle-module");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  let data = readPuzzleProgress(storage), board, puzzle, run, daily, day, filter = "all", message = "";
  const node = (tag, text = "", cls = "") => {
    const el = doc.createElement(tag); el.textContent = text; el.className = cls; return el;
  };
  const button = (text, fn) => {
    const el = node("button", text, "button button-secondary"); el.type = "button"; el.onclick = fn; return el;
  };
  const clear = () => { if (board) { board.destroy(); board = null; } root.replaceChildren(); };
  function record() {
    data = recordAttempt(data, run, day, daily);
    if (!savePuzzleProgress(storage, data)) message += " Fortschritt konnte nicht gespeichert werden.";
  }
  function overview() {
    clear(); puzzle = null;
    const today = utcDay(), stats = puzzleStats(data, today), solved = new Set(data.attempts.filter((a) => a.solved).map((a) => a.id));
    root.append(node("h2", "Taktiktraining"), node("p", "Fortschritt bleibt in diesem Browser. Das Tagesrätsel wechselt um 00:00 UTC.", "muted"));
    const card = node("article", "", "route-card learning-card");
    card.append(node("h3", "Tagesrätsel"), node("p", `${today} · ${data.attempts.some((a) => a.daily && a.day === today) ? "Abgeschlossen" : "Offen"}`), button("Tagesrätsel öffnen", () => open(dailyPuzzle(today), true, today)));
    root.append(card);
    const summary = node("article", "", "route-card learning-card");
    summary.append(node("h3", "Deine Statistik"), node("p", `${stats.solved} von ${puzzles.length} Rätseln gelöst · ${stats.attempts} beendete Versuche`),
      node("p", `Erfolgsquote ${stats.success === null ? "–" : stats.success + "%"} · Tageserie ${stats.streak}`));
    const themesProgress = node("details");
    themesProgress.append(node("summary", "Fortschritt nach Thema"));
    for (const [theme, count] of Object.entries(stats.themes)) themesProgress.append(node("p", `${theme}: ${count}/${puzzles.filter((p) => p.theme === theme).length}`));
    summary.append(themesProgress);
    root.append(summary, node("h3", "Rätsel auswählen"));
    const label = node("label", "Filter "), select = node("select", "", "puzzle-filter");
    for (const [value, title] of [["all", "Alle"], ["open", "Offen"], ["solved", "Gelöst"], ...themes.map((t) => [`theme:${t}`, t]), ...["Einfach", "Mittel", "Schwer"].map((t) => [`level:${t}`, t])]) {
      const option = node("option", title); option.value = value; select.append(option);
    }
    select.value = filter; select.onchange = () => { filter = select.value; overview(); }; label.append(select); root.append(label);
    const shuffled = [...puzzles];
    root.append(button("Gemischtes Rätsel", () => open(shuffled[Math.floor(Math.random() * shuffled.length)], false, utcDay())));
    const list = puzzles.filter((p) => filter === "all" || (filter === "open" && !solved.has(p.id)) || (filter === "solved" && solved.has(p.id)) || filter === `theme:${p.theme}` || filter === `level:${p.level}`);
    if (!list.length) root.append(node("p", "Für diesen Filter sind keine Rätsel vorhanden.", "muted"));
    for (const p of list) {
      const row = node("article", "", "route-card learning-card");
      row.append(node("h4", p.theme), node("p", `${p.level} · ${solved.has(p.id) ? "Gelöst" : "Offen"}`), button("Rätsel öffnen", () => open(p, false, utcDay()))); root.append(row);
    }
  }
  function open(p, isDaily, date) { puzzle = p; daily = isDaily; day = date; run = startPuzzle(p); message = ""; exercise(); }
  function submit(move) {
    const result = playPuzzle(puzzle, run, move); run = result.run;
    message = result.correct ? "Richtig!" : "Dieser Zug löst die Aufgabe noch nicht. Versuche es erneut.";
    if (run.complete) record();
    exercise();
  }
  function exercise() {
    clear(); root.append(button("Zur Rätselübersicht", overview), node("h2", puzzle.theme));
    const status = node("p", message, "learning-feedback"); status.setAttribute("role", "status"); root.append(status);
    if (run.complete || run.revealed) {
      root.append(node("p", run.complete ? "Rätsel gelöst." : "Lösung aufgedeckt."), node("p", puzzle.line.join("  ")), node("p", puzzle.explanation), button("Erneut versuchen", () => open(puzzle, daily, day)));
      return;
    }
    root.append(node("p", `Zug ${Math.floor(run.ply / 2) + 1} von ${Math.ceil(puzzle.line.length / 2)}`, "muted"));
    const game = puzzleGame(puzzle, run), workspace = node("div", "", "learning-workspace"), boardNode = node("div", "", "learning-board");
    workspace.append(boardNode); root.append(workspace);
    const form = node("form", "", "learning-move-form"), label = node("label", "Zug auswählen"), select = node("select");
    for (const move of game.moves()) { const option = node("option", move.san); option.value = move.san; select.append(option); }
    label.append(select); const send = node("button", "Zug prüfen", "button button-primary"); send.type = "submit";
    form.append(label, send); form.onsubmit = (event) => { event.preventDefault(); submit(select.value); }; workspace.append(form);
    workspace.append(button("Hinweis aufdecken", () => { run = hintPuzzle(puzzle, run); message = puzzle.hints.slice(0, run.hints).join(" "); exercise(); }),
      button("Lösung anzeigen", () => { run = revealPuzzle(run); message = ""; record(); exercise(); }));
    try {
      board = new Chessboard(boardNode, { position: game.fen(), assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 } });
      board.enableMoveInput((event) => {
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return game.moves(event.squareFrom).length > 0;
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          const move = game.moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
          if (move) queueMicrotask(() => submit(move.san));
          return false;
        }
        return true;
      });
    } catch { boardNode.replaceChildren(node("p", "Brett nicht verfügbar. Nutze die Zugauswahl.")); }
  }
  overview();
}
