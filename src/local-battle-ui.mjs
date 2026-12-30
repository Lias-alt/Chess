import { playChessSound } from "./chess-audio.mjs";
import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { puzzles } from "./puzzle-content.mjs";
import { puzzleGame } from "./puzzle-progress.mjs";
import { createLocalBattle, startBattleTurn, tickBattle, playBattleMove } from "./local-battle.mjs";

export function initLocalBattle(doc, anchor) {
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; n.className = cls; return n; };
  const field = (text, n) => { const label = el("label", text); label.append(n); return label; };
  const button = (text, fn) => { const b = el("button", text, "button button-secondary"); b.type = "button"; b.onclick = fn; return b; };
  const root = el("details", "", "route-card analysis-panel"); anchor.after(root);
  let battle = null, board = null, clock, message = "";
  function render() {
    if (board) { board.destroy(); board = null; }
    root.replaceChildren(el("summary", "Lokale Puzzle-Battle-Übung"), el("p", "Zwei Durchgänge am selben Gerät, gleiche Rätselreihenfolge. Dauer und Fehlerlimit werden lokal gewählt.", "muted"));
    if (!battle) {
      const form = el("form", "", "analysis-controls"), a = el("input"), b = el("input"), duration = el("input"), limit = el("input"), unlimited = el("input");
      a.required = b.required = duration.required = true; duration.type = limit.type = "number"; duration.min = "1"; duration.max = "3600"; duration.step = "1";
      limit.min = "1"; limit.step = "1"; unlimited.type = "checkbox"; unlimited.onchange = () => { limit.disabled = unlimited.checked; limit.required = !unlimited.checked; }; limit.required = true;
      const submit = el("button", "Übung einrichten", "button button-primary"); submit.type = "submit";
      const status = el("p", message); status.setAttribute("role", "status");
      form.append(field("Spieler 1", a), field("Spieler 2", b), field("Dauer je Spieler in Sekunden", duration), field("Maximale Fehler", limit), field("Kein Fehlerlimit", unlimited), submit, status);
      form.onsubmit = (e) => { e.preventDefault(); try { battle = createLocalBattle({ names: [a.value, b.value], durationMs: Number(duration.value) * 1000, mistakeLimit: unlimited.checked ? null : Number(limit.value) }); message = ""; render(); } catch (error) { status.textContent = error.message; } };
      root.append(form); return;
    }
    root.append(el("p", battle.names.map((n, i) => `${n}: ${battle.scores[i]} Punkte · ${battle.errors[i]} Fehler`).join(" | ")));
    if (battle.phase === "finished") {
      root.append(el("h3", battle.result === "draw" ? "Remis" : `${battle.names[battle.result === "first" ? 0 : 1]} gewinnt`), button("Neue Übung", () => { battle = null; render(); })); return;
    }
    root.append(el("h3", `Durchgang: ${battle.names[battle.player]}`));
    if (battle.phase !== "running") { root.append(button("Durchgang starten", () => { battle = startBattleTurn(battle, Date.now()); render(); })); return; }
    clock = el("p"); clock.setAttribute("role", "timer"); root.append(clock, el("p", message));
    const puzzle = puzzles[battle.scores[battle.player]], game = puzzleGame(puzzle, battle.run);
    root.append(el("h3", puzzle.theme));
    const boardNode = el("div", "", "learning-board"); root.append(boardNode);
    const submitMove = (move) => {
      const result = playBattleMove(battle, move, Date.now());
      battle = result.battle;
      if (result.correct) playChessSound("move", { win: doc.defaultView });
      message = result.correct ? "Richtig." : "Zug nicht richtig.";
      render();
    };
    const form = el("form", "", "learning-move-form"), select = el("select");
    for (const move of game.moves()) { const option = el("option", move.san); option.value = move.san; select.append(option); }
    const send = el("button", "Zug prüfen", "button button-primary"); send.type = "submit";
    form.append(field("Zug auswählen", select), send); form.onsubmit = (e) => { e.preventDefault(); submitMove(select.value); }; root.append(form);
    try {
      board = new Chessboard(boardNode, { position: game.fen(), assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 } });
      board.enableMoveInput((event) => {
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return game.moves(event.squareFrom).length > 0;
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          const move = game.moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
          if (move) queueMicrotask(() => submitMove(move.san)); return false;
        }
        return true;
      });
    } catch { boardNode.replaceChildren(el("p", "Nutze die Zugauswahl.")); }
    updateClock();
  }
  function updateClock() {
    if (!battle || battle.phase !== "running") return;
    const next = tickBattle(battle, Date.now());
    if (next !== battle) { battle = next; render(); return; }
    clock.textContent = `Restzeit: ${Math.ceil((battle.deadline - Date.now()) / 1000)} s`;
  }
  doc.defaultView.setInterval(updateClock, 250); render();
}
