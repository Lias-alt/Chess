import { Chessboard, COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js";
import { LocalMatchGame } from "./local-matches.mjs";
import { initLocalMatchControls } from "./local-match-ui.mjs";
import { readSettings } from "./preferences.mjs";
import { LocalBotEngine } from "./chess-bot.mjs";
import { AnalysisEngine } from "./analysis-engine.mjs";

const pieceNames = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };
const colorName = (color) => color === "w" ? "Weiß" : "Schwarz";
const allSquares = [..."abcdefgh"].flatMap((file) => [..."12345678"].map((rank) => file + rank));

export function initChessUi(doc = document) {
  const container = doc.querySelector("#local-board");
  if (!container || container.dataset.initialized) return;
  container.dataset.initialized = "true";
  let storage;
  try { storage = doc.defaultView.localStorage; } catch { storage = null; }
  const game = new LocalMatchGame(storage);
  const $ = (id) => doc.getElementById(id);
  let board = null;
  let flipped = game.match.orientation === "b";
  let matchControls;
  let preferences;
  try { preferences = readSettings(doc.defaultView.localStorage); } catch { preferences = readSettings(null); }
  let selected = null;
  const bot = new LocalBotEngine({ engine: new AnalysisEngine() });
  let botPending = false;
  let promotionMove = null;
  const feedback = (message) => { $("move-feedback").textContent = message; };

  function markers() {
    if (!board) return;
    board.removeMarkers();
    const last = game.history().at(-1);
    if (last) for (const square of [last.from, last.to]) board.addMarker(MARKER_TYPE.square, square);
    if (selected) {
      board.addMarker(MARKER_TYPE.framePrimary, selected);
      for (const square of new Set(game.moves(selected).map((move) => move.to))) board.addMarker(MARKER_TYPE.dot, square);
    }
  }

  function options(select, values, preferred, label) {
    select.replaceChildren();
    for (const value of values) {
      const option = doc.createElement("option");
      option.value = value; option.textContent = label(value); select.append(option);
    }
    if (values.includes(preferred)) select.value = preferred;
  }

  function destinations() {
    const from = $("move-from").value;
    const targets = from ? [...new Set(game.moves(from).map((move) => move.to))].sort() : [];
    options($("move-to"), targets, $("move-to").value, (square) => square);
    selected = from || null;
    markers();
  }

  function render() {
    const status = game.status();
    const messages = {
      playing: `${colorName(status.turn)} am Zug`, check: `${colorName(status.turn)} steht im Schach`,
      checkmate: `Schachmatt · ${colorName(status.turn === "w" ? "b" : "w")} gewinnt`,
      stalemate: "Remis durch Patt", material: "Remis wegen unzureichenden Materials",
      fivefold: "Remis durch fünffache Stellungswiederholung", seventyfive: "Remis nach 75 Zügen je Seite",
      threefold: "Remis durch dreifache Stellungswiederholung", fifty: "Remis nach 50 Zügen je Seite", agreement: "Remis vereinbart"
      , resignation: `${status.winner === "w" ? "Weiß" : "Schwarz"} gewinnt durch Aufgabe`, timeout: status.winner ? `${status.winner === "w" ? "Weiß" : "Schwarz"} gewinnt durch Zeitablauf` : "Remis durch Zeitablauf", aborted: "Partie abgebrochen"
    };
    const modeLabel = game.match.mode === "bot" ? `Bot · ${({ easy: "Einfach", medium: "Mittel", hard: "Anspruchsvoll" })[game.match.bot?.level] ?? "Einfach"}` : game.match.mode === "daily" ? "Daily Chess · lokal" : "Lokal zu zweit";
    $("game-status").textContent = `${modeLabel} · ${messages[status.reason]}`;
    $("game-undo").disabled = Boolean(game.match.control) || (!game.history().length && !status.ended);
    $("game-claim").disabled = status.ended;
    $("game-agree").disabled = status.ended;
    $("claim-intended").disabled = status.ended;
    const history = game.history();
    $("move-history").replaceChildren();
    for (let i = 0; i < history.length; i++) {
      const move = history[i];
      if (move.color === "w" || i === 0) {
        const row = doc.createElement("li");
        row.textContent = `${move.before.split(" ")[5]}. ${move.color === "b" ? "… " : ""}${move.san}`;
        $("move-history").append(row);
      } else $("move-history").lastElementChild.append(`  ${move.san}`);
    }
    $("history-empty").hidden = history.length > 0;
    const from = $("move-from").value;
    const sources = [...new Set(game.moves().map((move) => move.from))].sort();
    options($("move-from"), sources, from, (square) => `${square} · ${pieceNames[game.piece(square)?.type] ?? ""}`);
    destinations();
    selected = null;
    $("keyboard-move").querySelector('[type="submit"]').disabled = status.ended || !sources.length;
    if (board) { board.setPosition(game.fen(), false); markers(); }
    matchControls?.refresh();
    scheduleBot();
  }

  function scheduleBot() {
    const match = game.match;
    if (botPending || match.mode !== "bot" || !match.bot || game.status().ended || game.turn() !== match.bot.color) return;
    botPending = true;
    const expectedFen = game.fen(), expectedId = match.id;
    queueMicrotask(async () => {
      try {
        const move = await bot.chooseMove({ fen: expectedFen, level: match.bot.level });
        if (game.match.id !== expectedId || game.fen() !== expectedFen || game.status().ended || game.turn() !== match.bot.color || !move) return;
        const committed = game.move(move);
        if (committed) { feedback(`Bot: ${committed.san}`); render(); }
      } finally { botPending = false; }
    });
  }

  function commit(from, to, promotion = "q") {
    if (game.match.mode === "bot" && game.match.bot?.color === game.turn()) return false;
    const dailyId = game.match.mode === "daily" ? game.match.dailyId : null;
    const move = game.move({ from, to, promotion });
    if (!move) { feedback("Zug nicht ausgeführt. Prüfe Stellung und Uhr."); render(); return false; }
    if (dailyId && !matchControls.daily.move(dailyId, { from, to, promotion })) { feedback("Der Daily-Zug konnte nicht gespeichert werden."); }
    selected = null;
    feedback(`${colorName(move.color)}: ${move.san}`);
    if (preferences.sound) {
      try { const audio = new AudioContext(), oscillator = audio.createOscillator(), gain = audio.createGain(); oscillator.frequency.value = 560; gain.gain.value = .025; oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + .045); oscillator.onended = () => audio.close(); } catch {}
    }
    if (preferences.autoRotate) { flipped = move.color === "w"; board?.setOrientation(flipped ? COLOR.black : COLOR.white, false); }
    render();
    return true;
  }

  try {
    board = new Chessboard(container, { position: game.fen(), orientation: flipped ? COLOR.black : COLOR.white, assetsUrl: "/vendor/cm-chessboard/assets/",
      style: { cssClass: "karo", showCoordinates: preferences.boardCoordinates, animationDuration: 0 },
      extensions: [{ class: Markers, props: { autoMarkers: null } }] });
    board.enableMoveInput((event) => {
      if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
        if (!game.moves(event.squareFrom).length) return false;
        selected = event.squareFrom; markers(); return true;
      }
      if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
        const candidates = game.moves(event.squareFrom).filter((move) => move.to === event.squareTo);
        if (!candidates.length) { feedback("Dieser Zug ist nicht legal."); return false; }
        if (candidates.some((move) => move.promotion)) {
          promotionMove = { from: event.squareFrom, to: event.squareTo };
          $("promotion-dialog").returnValue = "cancel";
          $("promotion-dialog").showModal();
        } else queueMicrotask(() => commit(event.squareFrom, event.squareTo));
        // The rules adapter updates the entire position, including castling and en passant.
        return false;
      }
      if (event.type === INPUT_EVENT_TYPE.moveInputCanceled || event.type === INPUT_EVENT_TYPE.moveInputFinished) {
        selected = null; queueMicrotask(markers);
      }
      return true;
    });
  } catch {
    board = null;
    container.hidden = true;
    $("board-load-error").hidden = false;
  }

  $("promotion-dialog").addEventListener("close", () => {
    const choice = $("promotion-dialog").returnValue;
    if (promotionMove && ["q", "r", "b", "n"].includes(choice)) commit(promotionMove.from, promotionMove.to, choice);
    promotionMove = null;
  });
  $("game-new").addEventListener("click", () => { game.newGame(); feedback("Neues Spiel gestartet."); render(); });
  $("game-reset").addEventListener("click", () => { game.reset(); feedback("Ausgangsposition wiederhergestellt."); render(); });
  $("game-undo").addEventListener("click", () => { if (game.undo()) feedback("Letzten Schritt rückgängig gemacht."); render(); });
  $("game-flip").addEventListener("click", () => { flipped = !flipped; board?.setOrientation(flipped ? COLOR.black : COLOR.white, false); });
  $("game-claim").addEventListener("click", () => { feedback(game.claimDraw() ? "Remis beansprucht." : "In dieser Stellung besteht kein Remisanspruch."); render(); });
  $("game-agree").addEventListener("click", () => { if (doc.defaultView.confirm("Sind beide Spieler mit dem Remis einverstanden?")) { game.agreeDraw(); feedback("Remis vereinbart."); render(); } });
  $("move-from").addEventListener("change", destinations);
  $("keyboard-move").addEventListener("submit", (event) => { event.preventDefault(); commit($("move-from").value, $("move-to").value, $("move-promotion").value); });
  $("claim-intended").addEventListener("click", () => {
    const valid = game.claimDraw({ from: $("move-from").value, to: $("move-to").value, promotion: $("move-promotion").value });
    feedback(valid ? "Remis mit angekündigtem Zug beansprucht." : "Mit diesem Zug besteht kein Remisanspruch."); render();
  });
  $("fen-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try { game.load($("fen-input").value); feedback("FEN-Position geladen."); render(); }
    catch { feedback("Ungültige FEN-Position. Die Partie bleibt unverändert."); }
  });
  $("fen-export").addEventListener("click", () => { $("notation-output").value = game.fen(); });
  $("pgn-export").addEventListener("click", () => { $("notation-output").value = game.pgn(); });
  matchControls = initLocalMatchControls(doc, game, (orientation = false) => {
    if (orientation) { flipped = game.match.orientation === "b"; board?.setOrientation(flipped ? COLOR.black : COLOR.white, false); }
    render();
  });
  doc.addEventListener("karo-preferences-changed", (event) => {
    preferences = event.detail;
    if (board) { board.destroy(); board = null; render(); }
  });
  render();
}
