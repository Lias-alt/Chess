import { bindBoardKeyboard } from "./board-keyboard.mjs";
import { Chessboard, COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js";
import { LocalMatchGame } from "./local-matches.mjs";
import { initLocalMatchControls } from "./local-match-ui.mjs";
import { readSettings, writeSettings } from "./preferences.mjs";
import { LocalBotEngine, chooseAiBotMove, AI_BOT_LEVELS } from "./chess-bot.mjs";
import { StockfishBotClient } from "./stockfish-worker-client.mjs";
import { replayToPly } from "./chess-rules.mjs";
import { AnalysisEngine } from "./analysis-engine.mjs";
import { classifyMove } from "./move-classification.mjs";
import { renderBoardBadge, createInlineMoveBadge } from "./board-overlays.mjs";
import { queueAnalysisPgn } from "./profile-history.mjs";
import { playChessSound, classifyMoveSound, resultSound, bindAudioUnlock } from "./chess-audio.mjs";
import { formatClockMs, materialSummary, computeSquareFx, computePremoveTargets, projectPremoves, renderBoardFxLayer, finishKaroBoard } from "./chess-board-fx.mjs";

const pieceNames = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };
const colorName = (color) => color === "w" ? "Weiß" : "Schwarz";
const aiLevelLabel = (id) => AI_BOT_LEVELS.find((l) => l.id === String(id))?.label ?? `Stärke ${id}`;

function shouldShowLiveBadges(preferences, mode) {
  const setting = preferences?.liveMoveBadges ?? "bots";
  if (setting === "off") return false;
  if (setting === "always") return true;
  return mode === "bot" || mode === "ai-bot";
}

function formatMaterialText(history, forColor) {
  const m = materialSummary(history, forColor);
  return m.advantage > 0 ? `${m.glyphs} +${m.advantage}`.trim() : m.glyphs;
}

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
  bindAudioUnlock(doc);
  let selected = null;
  let syncKeyboard;
  const premove = [];
  let premoveSelect = null;
  let viewPly = null; // null = live position; 0..history.length = strictly read-only inspection
  let newMoveWhileScrubbing = false;
  const isBotModeActive = () => game.match.mode === "bot" || game.match.mode === "ai-bot";
  const isBotTurnNow = () => isBotModeActive() && !game.status().ended && game.turn() === game.match.bot?.color;
  const playerColorNow = () => game.match.orientation === "b" ? "b" : "w";
  const isScrubbing = () => viewPly !== null && viewPly < game.history().length;
  const botEngine = new AnalysisEngine();
  const evalEngine = new AnalysisEngine();
  const stockfishClient = new StockfishBotClient();
  const bot = new LocalBotEngine({ engine: botEngine, stockfishClient });
  let botPending = false;
  let promotionMove = null;
  let liveReviews = new Map(); // matchId -> Map(ply -> review)
  let evalSeq = 0;

  const boardWrap = container.closest(".chess-board-wrap");
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
  const makeSvgIcon = (paths, size = 18) => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const [tag, attrs] of paths) {
      const n = doc.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.append(n);
    }
    return svg;
  };

  // Compact live app header (Back | Title | Sound | Flip)
  const liveHeader = el("div", "", "karo-live-header");
  const lhBack = el("button", "", "karo-live-icon-btn");
  lhBack.type = "button";
  lhBack.setAttribute("aria-label", "Zurück zum Spielen-Hub");
  lhBack.append(makeSvgIcon([["polyline", { points: "15 18 9 12 15 6" }]], 20));
  lhBack.addEventListener("click", () => {
    const EventCtor = doc.defaultView?.CustomEvent ?? globalThis.CustomEvent;
    if (EventCtor) doc.dispatchEvent(new EventCtor("karo-open-play-subview", { detail: { screen: "hub" } }));
  });
  const lhTitle = el("span", "Partie", "karo-live-header-title");
  const lhRight = el("div", "", "karo-live-header-actions");
  const lhSound = el("button", "", "karo-live-icon-btn");
  lhSound.type = "button";
  const lhFlip = el("button", "", "karo-live-icon-btn");
  lhFlip.type = "button";
  lhFlip.setAttribute("aria-label", "Brett drehen");
  lhFlip.append(makeSvgIcon([
    ["polyline", { points: "17 1 21 5 17 9" }],
    ["path", { d: "M3 11V9a4 4 0 0 1 4-4h14" }],
    ["polyline", { points: "7 23 3 19 7 15" }],
    ["path", { d: "M21 13v2a4 4 0 0 1-4 4H3" }],
  ], 17));
  lhFlip.addEventListener("click", () => { $("game-flip")?.click(); });
  lhRight.append(lhSound, lhFlip);
  liveHeader.append(lhBack, lhTitle, lhRight);

  // Read-only scrubbing notice banner (shown strictly when inspecting past moves)
  const scrubBanner = el("div", "", "karo-scrub-banner");
  scrubBanner.setAttribute("role", "status");
  scrubBanner.setAttribute("aria-live", "polite");
  scrubBanner.hidden = true;
  const scrubText = el("span", "", "karo-scrub-text");
  const scrubLiveBtn = el("button", "Live", "karo-scrub-live-btn");
  scrubLiveBtn.type = "button";
  scrubLiveBtn.setAttribute("aria-label", "Zurück zur Live-Stellung");
  scrubLiveBtn.addEventListener("click", () => {
    viewPly = null;
    newMoveWhileScrubbing = false;
    renderBoardOnly();
  });
  scrubBanner.append(scrubText, scrubLiveBtn);

  // Horizontal scrollable move strip (each move is a read-only jump button)
  const moveStrip = el("div", "", "karo-move-strip");
  moveStrip.setAttribute("aria-label", "Zugfolge (tippen zum Ansehen)");
  const moveStripEmpty = el("span", "Noch keine Züge", "karo-move-strip-empty");
  moveStrip.append(moveStripEmpty);

  const topBar = el("div", "", "karo-player-bar is-top");
  const topInfo = el("div", "", "karo-player-info");
  const topName = el("span", "", "karo-player-name");
  const topMeta = el("span", "", "karo-player-meta");
  const topCaptures = el("span", "", "karo-player-captures");
  topInfo.append(topName, topMeta, topCaptures);
  const topClock = el("span", "", "karo-player-clock");
  topClock.hidden = true;
  topBar.append(topInfo, topClock);

  const bottomBar = el("div", "", "karo-player-bar is-bottom");
  const bottomInfo = el("div", "", "karo-player-info");
  const bottomName = el("span", "", "karo-player-name");
  const bottomMeta = el("span", "", "karo-player-meta");
  const bottomCaptures = el("span", "", "karo-player-captures");
  bottomInfo.append(bottomName, bottomMeta, bottomCaptures);
  const bottomClock = el("span", "", "karo-player-clock");
  bottomClock.hidden = true;
  bottomBar.append(bottomInfo, bottomClock);

  const renderSoundBtn = (enabled) => {
    const paths = [
      ["polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5", fill: "currentColor" }],
      ...(enabled
        ? [["path", { d: "M15.54 8.46a5 5 0 0 1 0 7.07" }], ["path", { d: "M19.07 4.93a10 10 0 0 1 0 14.14" }]]
        : [["line", { x1: "23", y1: "9", x2: "17", y2: "15" }], ["line", { x1: "17", y1: "9", x2: "23", y2: "15" }]]),
    ];
    lhSound.replaceChildren(makeSvgIcon(paths, 17));
    lhSound.setAttribute("aria-label", enabled ? "Sound ausschalten" : "Sound einschalten");
    lhSound.setAttribute("aria-pressed", String(Boolean(enabled)));
  };
  renderSoundBtn(preferences.sound);
  lhSound.addEventListener("click", () => {
    const next = { ...preferences, sound: !preferences.sound };
    preferences = next;
    writeSettings(storage, next);
    renderSoundBtn(next.sound);
    const EventCtor = doc.defaultView?.CustomEvent ?? globalThis.CustomEvent;
    if (EventCtor) doc.dispatchEvent(new EventCtor("karo-preferences-changed", { detail: next }));
    if (next.sound) playChessSound("move", { enabled: true, win: doc.defaultView });
  });

  function resignMatch() {
    const color = game.match.mode === "local" ? game.turn() : playerColorNow();
    if (!doc.defaultView.confirm(`${colorName(color)} gibt auf. Bestätigen?`)) return;
    game.action("resign", color);
    feedback(`${colorName(color)} gibt auf.`);
    render();
  }

  const matchActions = el("div", "", "karo-match-actions");
  const liveDraw = el("button", "Remis anbieten", "button button-secondary");
  const acceptDraw = el("button", "Annehmen", "button button-primary");
  const declineDraw = el("button", "Ablehnen", "button button-secondary");
  const drawNotice = el("p", "", "karo-draw-notice");
  drawNotice.setAttribute("role", "status");
  acceptDraw.setAttribute("aria-label", "Remisangebot annehmen");
  declineDraw.setAttribute("aria-label", "Remisangebot ablehnen");
  const liveResign = el("button", "Aufgeben", "button button-secondary");
  liveDraw.type = liveResign.type = acceptDraw.type = declineDraw.type = "button";
  acceptDraw.onclick = () => answerDraw(true);
  declineDraw.onclick = () => answerDraw(false);
  liveDraw.onclick = () => $("game-agree").click();
  liveResign.onclick = resignMatch;
  matchActions.append(liveDraw, drawNotice, acceptDraw, declineDraw, liveResign);

  function answerDraw(accepted) {
    const offer = game.match.game.drawOffer;
    if (!offer || game.status().ended) return;
    const responder = offer === "w" ? "b" : "w";
    const action = accepted ? "accept_draw" : "decline_draw";
    if (!game.action(action, responder)) return;
    feedback(accepted ? "Remis angenommen." : "Remis abgelehnt.");
    render();
    if (!isBotModeActive()) {
      if (accepted) postGameTitle.focus({ preventScroll: true });
      else liveDraw.focus({ preventScroll: true });
    }
  }

  function openGameOptionsSheet() {
    let dlg = doc.getElementById("karo-game-options-sheet");
    if (dlg) dlg.remove();
    dlg = el("dialog", "", "karo-sheet");
    dlg.id = "karo-game-options-sheet";
    const head = el("div", "", "karo-sheet-head");
    const close = el("button", "×", "karo-sheet-close");
    close.type = "button";
    close.setAttribute("aria-label", "Schließen");
    close.onclick = () => dlg.close();
    head.append(close, el("h2", "Optionen", "karo-sheet-title"), el("span", "", "karo-sheet-spacer"));
    const body = el("div", "", "karo-sheet-body");

    const addOpt = (label, fn, cls = "karo-sheet-opt-btn", disabled = false) => {
      const b = el("button", label, cls);
      b.type = "button";
      b.disabled = disabled;
      b.onclick = () => { dlg.close(); fn(); };
      body.append(b);
    };

    const status = game.status();
    addOpt(preferences.sound ? "Sound ausschalten" : "Sound einschalten", () => { lhSound.click(); });
    addOpt("Brett drehen", () => { $("game-flip")?.click(); });
    if (!game.match.control) {
      addOpt("Zug zurücknehmen", () => { $("game-undo")?.click(); }, "karo-sheet-opt-btn", !game.history().length && !status.ended);
    }
    if (!status.ended) {
      addOpt("Remis anbieten", () => { $("game-agree")?.click(); }, "karo-sheet-opt-btn", Boolean(game.match.game.drawOffer));
      if (status.claimable) addOpt("Remis beanspruchen", () => { $("game-claim")?.click(); });
      addOpt("Aufgeben", resignMatch, "karo-sheet-opt-btn is-danger");
    } else {
      addOpt("Partie analysieren", () => {
        queueAnalysisPgn(game.pgn(), { autoReview: true, playerColor: game.match.orientation || "w", source: game.match.mode });
        doc.defaultView.location.hash = "#analysis";
      }, "karo-sheet-opt-btn is-primary");
    }
    addOpt("Neues Spiel", () => { $("game-new")?.click(); });
    addOpt("Zurück zum Spielen-Hub", () => {
      const EventCtor = doc.defaultView?.CustomEvent ?? globalThis.CustomEvent;
      if (EventCtor) doc.dispatchEvent(new EventCtor("karo-open-play-subview", { detail: { screen: "hub" } }));
    });
    addOpt("Notation und Tastaturzüge", () => {
      const controls = boardWrap.parentElement.querySelector(".chess-controls");
      if (!controls) return;
      const panel = el("dialog", "", "karo-sheet karo-local-tools");
      panel.setAttribute("aria-label", "Notation und Tastaturzüge");
      const closeTools = el("button", "Schließen", "button button-secondary");
      closeTools.type = "button";
      closeTools.onclick = () => panel.close();
      panel.append(closeTools, controls);
      panel.addEventListener("close", () => {
        boardWrap.after(controls);
        panel.remove();
        gbOpts.focus();
      }, { once: true });
      doc.body.append(panel);
      panel.showModal();
    });
    addOpt("Einstellungen öffnen", () => { doc.defaultView.location.hash = "#settings"; });
    dlg.append(head, body);
    dlg.addEventListener("close", () => dlg.remove());
    doc.body.append(dlg);
    dlg.showModal();
  }

  // Video-matched bottom action bar: Optionen | |< | < | > | >|
  const gameBar = el("div", "", "karo-live-bar is-five");
  const gbOpts = el("button", "", "karo-live-bar-btn");
  gbOpts.type = "button";
  gbOpts.setAttribute("aria-label", "Spieloptionen");
  gbOpts.append(makeSvgIcon([
    ["line", { x1: "4", y1: "7", x2: "20", y2: "7" }],
    ["line", { x1: "4", y1: "12", x2: "20", y2: "12" }],
    ["line", { x1: "4", y1: "17", x2: "20", y2: "17" }],
  ], 18), el("span", "Optionen"));
  gbOpts.addEventListener("click", openGameOptionsSheet);

  const gbStart = el("button", "", "karo-live-bar-btn");
  gbStart.type = "button";
  gbStart.setAttribute("aria-label", "Erster Zug (Nur Ansicht)");
  gbStart.append(makeSvgIcon([
    ["line", { x1: "6", y1: "5", x2: "6", y2: "19" }],
    ["polyline", { points: "18 6 11 12 18 18" }],
  ], 18));
  gbStart.addEventListener("click", () => {
    if (!game.history().length) return;
    viewPly = 0;
    selected = null;
    premoveSelect = null;
    renderBoardOnly();
  });

  const gbPrev = el("button", "", "karo-live-bar-btn");
  gbPrev.type = "button";
  gbPrev.setAttribute("aria-label", "Vorheriger Zug (Nur Ansicht)");
  gbPrev.append(makeSvgIcon([["polyline", { points: "15 18 9 12 15 6" }]], 20));
  gbPrev.addEventListener("click", () => {
    const total = game.history().length;
    if (!total) return;
    const cur = viewPly === null ? total : viewPly;
    viewPly = Math.max(0, cur - 1);
    selected = null;
    premoveSelect = null;
    renderBoardOnly();
  });

  const gbNext = el("button", "", "karo-live-bar-btn");
  gbNext.type = "button";
  gbNext.setAttribute("aria-label", "Nächster Zug");
  gbNext.append(makeSvgIcon([["polyline", { points: "9 18 15 12 9 6" }]], 20));
  gbNext.addEventListener("click", () => {
    const total = game.history().length;
    if (viewPly === null) return;
    const next = viewPly + 1;
    viewPly = next >= total ? null : next;
    if (viewPly === null) newMoveWhileScrubbing = false;
    renderBoardOnly();
  });

  const gbEnd = el("button", "", "karo-live-bar-btn");
  gbEnd.type = "button";
  gbEnd.setAttribute("aria-label", "Zurück zur Live-Stellung");
  gbEnd.append(makeSvgIcon([
    ["polyline", { points: "6 6 13 12 6 18" }],
    ["line", { x1: "18", y1: "5", x2: "18", y2: "19" }],
  ], 18));
  gbEnd.addEventListener("click", () => {
    viewPly = null;
    newMoveWhileScrubbing = false;
    renderBoardOnly();
  });

  gameBar.append(gbOpts, gbStart, gbPrev, gbNext, gbEnd);

  const warnedColors = new Set();
  let lastEndedMatchId = null;

  const postGameCard = el("section", "", "karo-post-game-card");
  postGameCard.hidden = true;
  const postGameTitle = el("h3", "");
  postGameTitle.tabIndex = -1;
  const postGameCopy = el("p", "", "small muted");
  const postGameActions = el("div", "", "chess-actions");
  const analyzeBtn = el("button", "Partie analysieren", "button button-primary");
  analyzeBtn.type = "button";
  analyzeBtn.addEventListener("click", () => {
    queueAnalysisPgn(game.pgn(), { autoReview: true, playerColor: game.match.orientation || "w", source: game.match.mode });
    doc.defaultView.location.hash = "#analysis";
  });
  const rematchBtn = el("button", "Revanche", "button button-secondary");
  rematchBtn.type = "button";
  rematchBtn.addEventListener("click", () => {
    const m = game.match;
    const nextOrientation = m.orientation === "w" ? "b" : "w";
    const nextBot = m.bot ? { ...m.bot, color: nextOrientation === "w" ? "b" : "w" } : null;
    viewPly = null;
    newMoveWhileScrubbing = false;
    premove.length = 0;
    premoveSelect = null;
    game.start({ control: m.control, orientation: nextOrientation, mode: m.mode, bot: nextBot });
    flipped = nextOrientation === "b";
    board?.setOrientation(flipped ? COLOR.black : COLOR.white, false);
    feedback("Revanche gestartet.");
    render();
  });
  postGameActions.append(analyzeBtn, rematchBtn);
  postGameCard.append(postGameTitle, postGameCopy, postGameActions);

  if (boardWrap) {
    boardWrap.insertBefore(liveHeader, container);
    boardWrap.insertBefore(scrubBanner, container);
    boardWrap.insertBefore(topBar, container);
    container.after(bottomBar, moveStrip, gameBar, matchActions, postGameCard);
    const notice = $("move-feedback");
    notice.classList.add("karo-board-status");
    matchActions.after(notice);
  }

  const getMatchReviews = () => {
    let map = liveReviews.get(game.match.id);
    if (!map) { map = new Map(); liveReviews.set(game.match.id, map); }
    return map;
  };

  const feedback = (message) => { $("move-feedback").textContent = message; };

  function updateClocksUi() {
    const times = game.clocks();
    const ended = game.status().ended;
    const topColor = flipped ? "w" : "b";
    const bottomColor = flipped ? "b" : "w";
    if (!times) {
      topClock.hidden = true;
      bottomClock.hidden = true;
      return;
    }
    const setClock = (node, ms, isTurn) => {
      node.hidden = false;
      node.textContent = formatClockMs(ms);
      node.classList.toggle("is-active", isTurn && !ended);
      node.classList.toggle("is-low", ms < 20000 && ms > 0);
      node.classList.toggle("is-zero", ms <= 0);
    };
    const turn = game.turn();
    setClock(topClock, times[topColor], turn === topColor);
    setClock(bottomClock, times[bottomColor], turn === bottomColor);

    if (!ended && times[turn] < 10000 && times[turn] > 0 && !isBotTurnNow()
      && !warnedColors.has(turn) && !container.closest("[hidden]")) {
      warnedColors.add(turn);
      playChessSound("lowTime", { enabled: preferences.sound, win: doc.defaultView });
    }
  }

  function getViewSnapshot() {
    const history = game.history();
    return replayToPly(game.rules().initialFen, history, viewPly);
  }

  function updateScrubUi(snap) {
    const scrubbing = !snap.isLive;
    scrubBanner.hidden = !scrubbing;
    if (scrubbing) {
      const moveLabel = snap.ply === 0 ? "Startstellung" : `Zug ${snap.ply}/${snap.total}`;
      scrubText.textContent = newMoveWhileScrubbing
        ? `Nur Ansicht · ${moveLabel} · Neuer Zug verfügbar`
        : `Nur Ansicht · ${moveLabel}`;
    }
    gbStart.disabled = snap.total === 0 || snap.ply === 0;
    gbPrev.disabled = snap.total === 0 || snap.ply === 0;
    gbNext.disabled = snap.isLive;
    gbEnd.disabled = snap.isLive;
    gbEnd.classList.toggle("is-alert", scrubbing && newMoveWhileScrubbing);
  }

  function updateMoveStrip(history, activePly) {
    moveStrip.replaceChildren();
    if (!history.length) {
      moveStrip.append(moveStripEmpty);
      return;
    }
    const reviews = getMatchReviews();
    const showBadges = shouldShowLiveBadges(preferences, game.match.mode);
    const makeMoveBtn = (mv, ply) => {
      const b = el("button", mv.san, `karo-strip-mv${ply === activePly ? " is-latest" : ""}`);
      b.type = "button";
      b.setAttribute("aria-label", `Zug ${ply} (${mv.san}) ansehen`);
      if (ply === activePly) b.setAttribute("aria-current", "step");
      const rev = showBadges ? reviews.get(ply) : null;
      if (rev) {
        const badge = createInlineMoveBadge(doc, rev);
        if (badge) b.append(" ", badge);
      }
      b.addEventListener("click", () => {
        const total = game.history().length;
        viewPly = ply >= total ? null : ply;
        if (viewPly === null) newMoveWhileScrubbing = false;
        selected = null;
        premoveSelect = null;
        renderBoardOnly();
      });
      return b;
    };
    for (let i = 0; i < history.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const w = history[i];
      const b = history[i + 1];
      const pair = el("span", "", "karo-strip-pair");
      pair.append(el("span", `${num}.`, "karo-strip-num"));
      pair.append(makeMoveBtn(w, i + 1));
      if (b) pair.append(makeMoveBtn(b, i + 2));
      moveStrip.append(pair);
    }
    const activeBtn = moveStrip.querySelector(".karo-strip-mv.is-latest");
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      activeBtn.scrollIntoView({ inline: "nearest", block: "nearest" });
    } else {
      moveStrip.scrollLeft = moveStrip.scrollWidth;
    }
  }

  function updatePlayerBars(history) {
    const topColor = flipped ? "w" : "b";
    const bottomColor = flipped ? "b" : "w";
    const match = game.match;
    const labelFor = (side) => {
      if (match.mode === "ai-bot" && match.bot?.color === side) return `Karo KI · ${aiLevelLabel(match.bot.level)}`;
      if (match.mode === "bot" && match.bot?.color === side) {
        return `Bot (${({ easy: "Einfach", medium: "Mittel", hard: "Anspruchsvoll" })[match.bot.level] ?? "Einfach"})`;
      }
      if (match.mode === "local") return side === "w" ? "Weiß" : "Schwarz";
      return side === match.orientation ? "Du" : "Gegner";
    };
    const isTurnTop = game.turn() === topColor && !game.status().ended;
    const isTurnBottom = game.turn() === bottomColor && !game.status().ended;
    const botIsTop = isBotModeActive() && match.bot?.color === topColor;
    const botIsBottom = isBotModeActive() && match.bot?.color === bottomColor;

    lhTitle.textContent = match.mode === "ai-bot"
      ? `Karo KI · ${match.bot?.level ?? "1200"}`
      : match.mode === "bot"
        ? "Lokaler Bot"
        : match.mode === "daily"
          ? "Daily Chess"
          : "Beide Seiten";

    topName.textContent = labelFor(topColor);
    topMeta.textContent = botPending && botIsTop ? "denkt …" : (match.mode === "local" ? (isTurnTop ? "am Zug" : "") : `${colorName(topColor)}${isTurnTop ? " · am Zug" : ""}`);
    topCaptures.textContent = formatMaterialText(history, topColor);
    topBar.classList.toggle("is-turn", isTurnTop);

    bottomName.textContent = labelFor(bottomColor);
    bottomMeta.textContent = botPending && botIsBottom ? "denkt …" : (match.mode === "local" ? (isTurnBottom ? "am Zug" : "") : `${colorName(bottomColor)}${isTurnBottom ? " · am Zug" : ""}`);
    bottomCaptures.textContent = formatMaterialText(history, bottomColor);
    bottomBar.classList.toggle("is-turn", isTurnBottom);
    updateClocksUi();
  }

  function markers(snap = null) {
    if (!board) return;
    const view = snap || getViewSnapshot();
    board.removeMarkers();
    const last = view.lastMove;
    if (last && preferences.highlightMoves) for (const square of [last.from, last.to]) board.addMarker(MARKER_TYPE.square, square);
    const fxStatus = view.isLive ? game.status() : view.status;
    const activeSelect = !view.isLive ? null : (isBotTurnNow() ? premoveSelect : selected);
    const pm = view.isLive ? premove : null;
    const pmTargets = view.isLive && isBotTurnNow() && premoveSelect
      ? computePremoveTargets(projectPremoves(view.rules, premove), premoveSelect, playerColorNow())
      : [];
    const fx = computeSquareFx(view.rules, fxStatus, activeSelect, pm, pmTargets, preferences.showLegalTargets);
    renderBoardFxLayer(container, fx, flipped ? "b" : "w");
    const latestReview = getMatchReviews().get(view.ply);
    const showBadge = shouldShowLiveBadges(preferences, game.match.mode) && latestReview && last && latestReview.to === last.to;
    renderBoardBadge(container, showBadge ? latestReview : null, flipped ? "b" : "w");
    if (doc.activeElement === container) syncKeyboard?.();
  }

  function renderBoardOnly() {
    const history = game.history();
    const snap = getViewSnapshot();
    updateScrubUi(snap);
    updateMoveStrip(history, snap.ply);
    updatePlayerBars(snap.history);
    if (!board) mountBoard();
    if (board) {
      const anim = board.setPosition(snap.fen, false);
      queueMicrotask(() => markers(snap));
      if (anim && typeof anim.then === "function") {
        anim.then(() => markers(snap)).catch(() => {});
      }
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

  function evaluateLastMove(fenBefore, move, ply, matchId, mode, movesBefore, isCheckmate) {
    if (!shouldShowLiveBadges(preferences, mode)) return;
    const mySeq = ++evalSeq;
    const fenAfter = game.fen();
    (async () => {
      try {
        const beforeRes = await evalEngine.analyze(fenBefore, { depth: 2, timeMs: 360 });
        if (mySeq !== evalSeq || game.match.id !== matchId) return;
        let afterRes = { bestMove: null };
        if (!isCheckmate) {
          afterRes = await evalEngine.analyze(fenAfter, { depth: 2, timeMs: 360 });
          if (mySeq !== evalSeq || game.match.id !== matchId) return;
        }
        const evalBefore = beforeRes.bestMove ? { cp: beforeRes.bestMove.scoreCp, mate: beforeRes.bestMove.mate } : { cp: 0, mate: null };
        const evalAfter = afterRes.bestMove ? { cp: afterRes.bestMove.scoreCp, mate: afterRes.bestMove.mate } : { cp: 0, mate: null };
        const review = classifyMove({
          fenBefore,
          move,
          evalBefore,
          evalAfter,
          candidatesBefore: beforeRes.candidates ?? [],
          movesBefore,
          isCheckmate,
        });
        review.ply = ply;
        getMatchReviews().set(ply, review);
        if (game.match.id === matchId) {
          renderMoveHistory(game.history());
          const snap = getViewSnapshot();
          updateMoveStrip(game.history(), snap.ply);
          markers(snap);
        }
      } catch {
        /* Evaluation is progressive and non-blocking. */
      }
    })();
  }

  function renderMoveHistory(history) {
    const reviews = getMatchReviews();
    const showBadges = shouldShowLiveBadges(preferences, game.match.mode);
    $("move-history").replaceChildren();
    for (let i = 0; i < history.length; i++) {
      const move = history[i];
      const rev = showBadges ? reviews.get(i + 1) : null;
      const moveWrap = el("span", "", "karo-history-move");
      moveWrap.append(move.san);
      if (rev) {
        const b = createInlineMoveBadge(doc, rev);
        if (b) moveWrap.append(" ", b);
      }
      if (move.color === "w" || i === 0) {
        const row = doc.createElement("li");
        row.append(`${move.before.split(" ")[5]}. ${move.color === "b" ? "… " : ""}`, moveWrap);
        $("move-history").append(row);
      } else {
        $("move-history").lastElementChild.append("  ", moveWrap);
      }
    }
    $("history-empty").hidden = history.length > 0;
  }

  function render(piecePlaced = false) {
    const status = game.status();
    const messages = {
      playing: `${colorName(status.turn)} am Zug`, check: `${colorName(status.turn)} steht im Schach`,
      checkmate: `Schachmatt · ${colorName(status.turn === "w" ? "b" : "w")} gewinnt`,
      stalemate: "Remis durch Patt", material: "Remis wegen unzureichenden Materials",
      fivefold: "Remis durch fünffache Stellungswiederholung", seventyfive: "Remis nach 75 Zügen je Seite",
      threefold: "Remis durch dreifache Stellungswiederholung", fifty: "Remis nach 50 Zügen je Seite", agreement: "Remis vereinbart",
      resignation: `${status.winner === "w" ? "Weiß" : "Schwarz"} gewinnt durch Aufgabe`, timeout: status.winner ? `${status.winner === "w" ? "Weiß" : "Schwarz"} gewinnt durch Zeitablauf` : "Remis durch Zeitablauf", aborted: "Partie abgebrochen",
    };
    const modeLabel = game.match.mode === "ai-bot"
      ? `KI-Bot · ${aiLevelLabel(game.match.bot?.level)}`
      : game.match.mode === "bot"
        ? `Bot · ${({ easy: "Einfach", medium: "Mittel", hard: "Anspruchsvoll" })[game.match.bot?.level] ?? "Einfach"}`
        : game.match.mode === "daily" ? "Daily Chess · lokal" : "Lokal zu zweit";
    $("game-status").textContent = `${modeLabel} · ${messages[status.reason]}`;
    $("game-undo").disabled = Boolean(game.match.control) || (!game.history().length && !status.ended);
    $("game-claim").disabled = status.ended;
    const offer = game.match.game.drawOffer;
    const canRespond = !status.ended && Boolean(offer) && !isBotModeActive();
    $("game-agree").disabled = status.ended || Boolean(offer);
    matchActions.hidden = status.ended;
    liveDraw.hidden = Boolean(offer);
    acceptDraw.hidden = declineDraw.hidden = !canRespond;
    drawNotice.hidden = !offer;
    drawNotice.textContent = !offer ? "" : isBotModeActive()
      ? "Auf Antwort warten …"
      : `${colorName(offer === "w" ? "b" : "w")} entscheidet über Remis.`;
    $("claim-intended").disabled = status.ended;

    const history = game.history();
    if (viewPly !== null && viewPly >= history.length) {
      viewPly = null;
      newMoveWhileScrubbing = false;
    }
    const snap = getViewSnapshot();
    renderMoveHistory(history);
    updateScrubUi(snap);
    updateMoveStrip(history, snap.ply);
    updatePlayerBars(snap.history);

    postGameCard.hidden = !status.ended;
    if (status.ended) {
      postGameTitle.textContent = messages[status.reason];
      postGameCopy.textContent = `${history.length} Halbzüge`;
      if (lastEndedMatchId !== game.match.id) {
        lastEndedMatchId = game.match.id;
        playChessSound(resultSound(status, isBotModeActive() ? playerColorNow() : null), { enabled: preferences.sound, win: doc.defaultView, piecePlaced: piecePlaced === true });
      }
    }

    const from = $("move-from").value;
    const sources = [...new Set(game.moves().map((move) => move.from))].sort();
    options($("move-from"), sources, from, (square) => `${square} · ${pieceNames[game.piece(square)?.type] ?? ""}`);
    destinations();
    $("keyboard-move").querySelector('[type="submit"]').disabled = status.ended || !sources.length;
    if (!board) mountBoard();
    if (board) {
      const anim = board.setPosition(snap.fen, false);
      queueMicrotask(() => markers(snap));
      if (anim && typeof anim.then === "function") {
        anim.then(() => markers(snap)).catch(() => {});
      }
    }
    matchControls?.refresh();
    scheduleBot();
  }

  function scheduleBot() {
    const match = game.match;
    const isBotMode = match.mode === "bot" || match.mode === "ai-bot";
    if (botPending || !isBotMode || !match.bot || game.status().ended || game.turn() !== match.bot.color) return;
    botPending = true;
    updatePlayerBars(getViewSnapshot().history);
    const expectedFen = game.fen(), expectedId = match.id;
    const lastMove = game.history().at(-1);
    const lastReview = lastMove ? getMatchReviews().get(game.history().length) : null;
    if (match.mode === "ai-bot") {
      feedback("Karo KI denkt nach …");
    }
    setTimeout(async () => {
      try {
        const startedAt = Date.now();
        let chosen = null;
        if (match.mode === "ai-bot") {
          const result = await chooseAiBotMove({
            fen: expectedFen,
            level: match.bot.level || "1200",
            lastPlayerMove: lastMove?.san ?? "",
            lastPlayerClass: lastReview ? `${lastReview.label} (${lastReview.symbol})` : "",
            stockfishClient,
            engine: botEngine,
            includeCoachComment: false,
          });
          chosen = result.move;
        } else {
          chosen = await bot.chooseMove({ fen: expectedFen, level: match.bot.level || "easy" });
        }
        const elapsed = Date.now() - startedAt;
        const delay = match.control && match.control.baseMs <= 120000 ? 1050 : 650;
        if (elapsed < delay) await new Promise(resolve => setTimeout(resolve, delay - elapsed));
        if (game.match.id !== expectedId || game.fen() !== expectedFen || game.status().ended || game.turn() !== match.bot.color || !chosen) return;
        const committed = game.move(chosen);
        if (committed) {
          feedback(`${match.mode === "ai-bot" ? "Karo KI" : "Bot"}: ${committed.san}`);
          if (isScrubbing()) newMoveWhileScrubbing = true;
          const nextStatus = game.status();
          if (!nextStatus.ended) {
            playChessSound(classifyMoveSound(committed, nextStatus), { enabled: preferences.sound, win: doc.defaultView });
          }
          if (nextStatus.ended || isScrubbing()) premove.length = 0;
          const queued = premove.shift();
          premoveSelect = null;
          botPending = false;
          render(true);
          // Execute queued premove immediately if strictly legal (even if user had glanced back, only if live)
          if (queued && !isScrubbing() && !nextStatus.ended && game.turn() === playerColorNow()) {
            const legalMatch = game.moves(queued.from).find((m) => m.to === queued.to);
            if (legalMatch) {
              queueMicrotask(() => commit(queued.from, queued.to, legalMatch.promotion ? (queued.promotion || "q") : "q"));
            } else {
              premove.length = 0;
              feedback("Vorgemerkte Zugfolge abgebrochen. Der nächste Zug war nicht mehr legal.");
              markers();
            }
          }
        }
      } finally {
        if (botPending) {
          botPending = false;
          updatePlayerBars(getViewSnapshot().history);
        }
      }
    });
  }

  function playMoveSound(move, status) {
    playChessSound(classifyMoveSound(move, status), { enabled: preferences.sound, win: doc.defaultView, opponentTurn: isBotTurnNow() });
  }

  function commit(from, to, promotion = "q") {
    if (isScrubbing()) return false;
    const isBotMode = game.match.mode === "bot" || game.match.mode === "ai-bot";
    if (isBotMode && game.match.bot?.color === game.turn()) return false;
    const fenBefore = game.fen();
    const movesBefore = game.history().map((m) => m.san);
    const matchId = game.match.id;
    const mode = game.match.mode;
    const dailyId = mode === "daily" ? game.match.dailyId : null;
    const move = game.move({ from, to, promotion });
    if (!move) { playChessSound("invalid", { win: doc.defaultView }); feedback("Zug nicht ausgeführt. Prüfe Stellung und Uhr."); render(); return false; }
    board?.setPosition(game.fen(), false);
    if (dailyId && !matchControls.daily.move(dailyId, { from, to, promotion })) { feedback("Der Daily-Zug konnte nicht gespeichert werden."); }
    selected = null;
    const ply = game.history().length;
    feedback(`${colorName(move.color)}: ${move.san}`);
    const nextStatus = game.status();
    if (!nextStatus.ended) playMoveSound(move, nextStatus);
    if (preferences.autoRotate && mode === "local") {
      flipped = move.color === "w";
      board?.setOrientation(flipped ? COLOR.black : COLOR.white, false);
    }
    const isCheckmate = nextStatus.reason === "checkmate";
    render(true);
    evaluateLastMove(fenBefore, move, ply, matchId, mode, movesBefore, isCheckmate);
    return true;
  }

  function mountBoard() {
    try {
      container.hidden = false;
      $("board-load-error").hidden = true;
      board = new Chessboard(container, {
        position: game.fen(),
        orientation: flipped ? COLOR.black : COLOR.white,
        assetsUrl: "/vendor/cm-chessboard/assets/",
        style: { cssClass: "karo", pieces: { file: "pieces/staunty.svg" }, showCoordinates: preferences.boardCoordinates, animationDuration: preferences.reducedMotion ? 0 : 180 },
        extensions: [{ class: Markers, props: { autoMarkers: null } }],
      });
      finishKaroBoard(container);
      board.enableMoveInput((event) => {
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
          if (isScrubbing()) {
            feedback("Nur Ansicht – tippe auf „Live“, um weiterzuspielen.");
            return false;
          }
          if (isBotTurnNow()) {
            const myColor = playerColorNow();
            if (premoveSelect && event.squareFrom && computePremoveTargets(projectPremoves(game.rules(), premove), premoveSelect, myColor).includes(event.squareFrom)) {
              premove.push({ from: premoveSelect, to: event.squareFrom, promotion: "q" });
              premoveSelect = null;
              feedback(`Premove vorgemerkt: ${premove.at(-1).from}→${premove.at(-1).to} · ${premove.length} vorgemerkt`);
              markers();
              return false;
            }
            const p = projectPremoves(game, premove).piece(event.squareFrom);
            if (!p || p.color !== myColor) {
              premoveSelect = null;
              markers();
              return false;
            }
            premoveSelect = event.squareFrom;
            markers();
            return true;
          }
          if (selected && event.squareFrom && game.moves(selected).some((m) => m.to === event.squareFrom)) {
            const fromSq = selected;
            const cands = game.moves(fromSq).filter((m) => m.to === event.squareFrom);
            selected = null;
            if (cands.some((m) => m.promotion)) {
              promotionMove = { from: fromSq, to: event.squareFrom };
              $("promotion-dialog").returnValue = "cancel";
              $("promotion-dialog").showModal();
            } else {
              queueMicrotask(() => commit(fromSq, event.squareFrom));
            }
            return false;
          }
          if (!game.moves(event.squareFrom).length) {
            selected = null;
            markers();
            return false;
          }
          selected = event.squareFrom;
          markers();
          return true;
        }
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          if (isScrubbing()) return false;
          if (isBotTurnNow()) {
            const myColor = playerColorNow();
            if (event.squareFrom === event.squareTo) return false;
            if (computePremoveTargets(projectPremoves(game.rules(), premove), event.squareFrom, myColor).includes(event.squareTo)) {
              premove.push({ from: event.squareFrom, to: event.squareTo, promotion: "q" });
              premoveSelect = null;
              feedback(`Premove vorgemerkt: ${premove.at(-1).from}→${premove.at(-1).to} · ${premove.length} vorgemerkt`);
              queueMicrotask(markers);
            }
            return false;
          }
          const candidates = game.moves(event.squareFrom).filter((move) => move.to === event.squareTo);
          if (!candidates.length) {
            if (event.squareFrom === event.squareTo) return false;
            playChessSound("invalid", { win: doc.defaultView });
            feedback("Dieser Zug ist nicht legal.");
            return false;
          }
          selected = null;
          if (candidates.some((move) => move.promotion)) {
            promotionMove = { from: event.squareFrom, to: event.squareTo };
            $("promotion-dialog").returnValue = "cancel";
            $("promotion-dialog").showModal();
          } else queueMicrotask(() => commit(event.squareFrom, event.squareTo));
          return false;
        }
        if (event.type === INPUT_EVENT_TYPE.moveInputCanceled) {
          queueMicrotask(markers);
        }
        return true;
      });
      // Lock page scrolling/bouncing while touching/dragging on the chessboard
      if (!container.dataset.scrollLocked) {
        container.dataset.scrollLocked = "true";
        container.addEventListener("touchmove", (ev) => { ev.preventDefault(); }, { passive: false });
        container.addEventListener("contextmenu", (ev) => {
          ev.preventDefault();
          if (premove.length || premoveSelect) {
            premove.length = 0;
            premoveSelect = null;
            feedback("Premove abgebrochen.");
            markers();
          }
        });
        const activate = (sq, keyboard = false) => {
          if (game.status().ended || isScrubbing()) return;
          if (keyboard && !isBotTurnNow()) {
            if (selected === sq) {
              selected = null;
              feedback("Auswahl aufgehoben.");
              markers();
              return;
            }
            if (game.moves(sq).length) {
              selected = sq;
              feedback(sq + " ausgewählt.");
              markers();
              return;
            }
            if (!selected) {
              feedback("Wähle eine Figur, die ziehen kann.");
              return;
            }
          }
          if (isBotTurnNow()) {
            const myColor = playerColorNow();
            if (!premoveSelect) {
              const p = projectPremoves(game, premove).piece(sq);
              if (p && p.color === myColor) { premoveSelect = sq; markers(); }

              return;
            }
            if (sq === premoveSelect) return;
            if (computePremoveTargets(projectPremoves(game.rules(), premove), premoveSelect, myColor).includes(sq)) {
              premove.push({ from: premoveSelect, to: sq, promotion: "q" });
              premoveSelect = null;
              feedback(`Premove vorgemerkt: ${premove.at(-1).from}→${premove.at(-1).to} · ${premove.length} vorgemerkt`);
              markers();
            } else {
              const p = projectPremoves(game, premove).piece(sq);
              premoveSelect = p && p.color === myColor ? sq : null;

              markers();
            }
            return;
          }
          if (!selected || sq === selected) return;
          const candidates = game.moves(selected).filter((m) => m.to === sq);
          if (!candidates.length) {
            if (game.moves(sq).length) { selected = sq; markers(); }
            else {
              if (keyboard) {
                feedback("Dieser Zug ist nicht legal.");
                playChessSound("invalid", { win: doc.defaultView });
              } else selected = null;
              markers();
            }
            return;
          }
          const fromSq = selected;
          selected = null;
          if (candidates.some((m) => m.promotion)) {
            promotionMove = { from: fromSq, to: sq };
            $("promotion-dialog").returnValue = "cancel";
            $("promotion-dialog").showModal();
          } else {
            commit(fromSq, sq);
          }
        };
        container.addEventListener("click", ev => {
          const square = ev.target?.closest?.("[data-square]")?.dataset.square;
          if (square) activate(square);
        });
        syncKeyboard = bindBoardKeyboard(container, {
          label: "Schachbrett",
          orientation: () => flipped ? "b" : "w",
          pieceAt: square => getViewSnapshot().rules.piece(square),
          activate: square => activate(square, true),
          cancel: () => {
            if (!selected && !premove.length && !premoveSelect) return;
            selected = premoveSelect = null; premove.length = 0;
            feedback("Auswahl aufgehoben.");
            markers();
          }
        });
      }
    } catch {
      board = null;
      container.hidden = true;
      $("board-load-error").hidden = false;
    }
  }

  $("promotion-dialog").addEventListener("close", () => {
    const choice = $("promotion-dialog").returnValue;
    if (promotionMove && ["q", "r", "b", "n"].includes(choice)) commit(promotionMove.from, promotionMove.to, choice);
    promotionMove = null;
  });
  $("game-new").addEventListener("click", () => { viewPly = null; newMoveWhileScrubbing = false; premove.length = 0; premoveSelect = null; selected = null; delete container.dataset.keyboardSquare; game.newGame(); feedback("Neues Spiel gestartet."); render(); });
  $("game-reset").addEventListener("click", () => { viewPly = null; newMoveWhileScrubbing = false; premove.length = 0; premoveSelect = null; selected = null; delete container.dataset.keyboardSquare; game.reset(); feedback("Ausgangsposition wiederhergestellt."); render(); });
  $("game-undo").addEventListener("click", () => { viewPly = null; newMoveWhileScrubbing = false; premove.length = 0; premoveSelect = null; if (game.undo()) { getMatchReviews().delete(game.history().length + 1); feedback("Letzten Schritt rückgängig gemacht."); } render(); });
  $("game-flip").addEventListener("click", () => { flipped = !flipped; board?.setOrientation(flipped ? COLOR.black : COLOR.white, false); const snap = getViewSnapshot(); updatePlayerBars(snap.history); markers(snap); });
  $("game-claim").addEventListener("click", () => { feedback(game.claimDraw() ? "Remis beansprucht." : "In dieser Stellung besteht kein Remisanspruch."); render(); });
  $("game-agree").addEventListener("click", () => {
    const isBot = isBotModeActive();
    const color = isBot ? playerColorNow() : game.turn();
    if (!game.action("offer_draw", color)) return;
    feedback("");
    render();
    if (!isBot) {
      acceptDraw.focus({ preventScroll: true });
      return;
    }
    const matchId = game.match.id;
    const sequence = game.match.game.sequence;
    doc.defaultView.setTimeout(() => {
      if (game.match.id !== matchId || game.match.game.sequence !== sequence || game.match.game.drawOffer !== color) return;
      answerDraw(game.status().claimable);
    }, 450);
  });
  $("move-from").addEventListener("change", destinations);
  $("keyboard-move").addEventListener("submit", (event) => { event.preventDefault(); commit($("move-from").value, $("move-to").value, $("move-promotion").value); });
  $("claim-intended").addEventListener("click", () => {
    const valid = game.claimDraw({ from: $("move-from").value, to: $("move-to").value, promotion: $("move-promotion").value });
    feedback(valid ? "Remis mit angekündigtem Zug beansprucht." : "Mit diesem Zug besteht kein Remisanspruch."); render();
  });
  $("fen-form").addEventListener("submit", (event) => {
    event.preventDefault();
    try { viewPly = null; newMoveWhileScrubbing = false; game.load($("fen-input").value); feedback("FEN-Position geladen."); render(); }
    catch { feedback("Ungültige FEN-Position. Die Partie bleibt unverändert."); }
  });
  $("fen-export").addEventListener("click", () => { $("notation-output").value = game.fen(); });
  $("pgn-export").addEventListener("click", () => { $("notation-output").value = game.pgn(); });
  matchControls = initLocalMatchControls(doc, game, (orientation = false) => {
    if (orientation) {
      flipped = game.match.orientation === "b";
      viewPly = null;
      newMoveWhileScrubbing = false;
      board?.setOrientation(flipped ? COLOR.black : COLOR.white, false);
    }
    render();
  });
  doc.addEventListener("karo-match-started", (event) => {
    viewPly = null;
    newMoveWhileScrubbing = false;
    premove.length = 0;
    premoveSelect = null;
    selected = null;
    delete container.dataset.keyboardSquare;
    warnedColors.clear();
    playChessSound("gameStart", { enabled: preferences.sound, win: doc.defaultView });
    feedback("");
    lhBack.focus({ preventScroll: true });
  });
  doc.addEventListener("karo-preferences-changed", (event) => {
    const prevCoords = preferences.boardCoordinates;
    preferences = event.detail;
    renderSoundBtn(preferences.sound);
    if (board && prevCoords !== preferences.boardCoordinates) { board.destroy(); board = null; }
    render();
  });
  const clockTimer = doc.defaultView.setInterval(() => {
    if (!game.match.control || game.status().ended) return;
    if (game.tick()) {
      render();
    } else {
      updateClocksUi();
    }
  }, 100);
  doc.defaultView.addEventListener("pagehide", () => {
    doc.defaultView.clearInterval(clockTimer);
    stockfishClient.dispose();
    botEngine.dispose();
    evalEngine.dispose();
  }, { once: true });
  render();
}
