import { Chessboard, COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js";
import { LocalMatchGame } from "./local-matches.mjs";
import { initLocalMatchControls } from "./local-match-ui.mjs";
import { readSettings } from "./preferences.mjs";
import { LocalBotEngine, chooseAiBotMove, AI_BOT_LEVELS } from "./chess-bot.mjs";
import { AnalysisEngine } from "./analysis-engine.mjs";
import { classifyMove, MOVE_CLASSES } from "./move-classification.mjs";
import { renderBoardBadge, createInlineMoveBadge } from "./board-overlays.mjs";
import { queueAnalysisPgn } from "./profile-history.mjs";
import { createCoachBubble, syncCoachBubbleSpeaking, sharedCoachSpeaker } from "./coach-voice.mjs";

const pieceNames = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };
const colorName = (color) => color === "w" ? "Weiß" : "Schwarz";
const aiLevelLabel = (id) => AI_BOT_LEVELS.find((l) => l.id === String(id))?.label ?? `Stärke ${id}`;

function shouldShowLiveBadges(preferences, mode) {
  const setting = preferences?.liveMoveBadges ?? "bots";
  if (setting === "off") return false;
  if (setting === "always") return true;
  return mode === "bot" || mode === "ai-bot";
}

function capturedSummary(history, forColor) {
  const symbols = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const order = ["q", "r", "b", "n", "p"];
  const captured = history.filter((m) => m.color === forColor && m.captured).map((m) => m.captured);
  captured.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return captured.map((p) => symbols[p] ?? "").join("");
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
  let selected = null;
  const botEngine = new AnalysisEngine();
  const evalEngine = new AnalysisEngine();
  const bot = new LocalBotEngine({ engine: botEngine });
  let botPending = false;
  let promotionMove = null;
  let coachComment = "";
  let aiNotice = "";
  let coachVoiceNote = "";
  let lastAutoSpokenComment = "";
  let lastCoachSignature = "";
  let liveReviews = new Map(); // matchId -> Map(ply -> review)
  let evalSeq = 0;

  const boardWrap = container.closest(".chess-board-wrap");
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };

  // Build player bars, coach comment strip, and post-game card around the board
  const topBar = el("div", "", "karo-player-bar is-top");
  const topName = el("span", "", "karo-player-name");
  const topMeta = el("span", "", "karo-player-meta");
  const topCaptures = el("span", "", "karo-player-captures");
  topBar.append(topName, topMeta, topCaptures);

  const bottomBar = el("div", "", "karo-player-bar is-bottom");
  const bottomName = el("span", "", "karo-player-name");
  const bottomMeta = el("span", "", "karo-player-meta");
  const bottomCaptures = el("span", "", "karo-player-captures");
  bottomBar.append(bottomName, bottomMeta, bottomCaptures);

  const coachStrip = el("div", "", "karo-coach-strip");
  coachStrip.setAttribute("role", "status");
  coachStrip.setAttribute("aria-live", "polite");
  coachStrip.hidden = true;

  const postGameCard = el("section", "", "karo-post-game-card");
  postGameCard.hidden = true;
  const postGameTitle = el("h3", "");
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
    coachComment = "";
    aiNotice = "";
    coachVoiceNote = "";
    lastAutoSpokenComment = "";
    sharedCoachSpeaker.stop(doc.defaultView);
    game.start({ control: m.control, orientation: nextOrientation, mode: m.mode, bot: nextBot });
    flipped = nextOrientation === "b";
    board?.setOrientation(flipped ? COLOR.black : COLOR.white, false);
    feedback("Revanche gestartet.");
    render();
  });
  postGameActions.append(analyzeBtn, rematchBtn);
  postGameCard.append(postGameTitle, postGameCopy, postGameActions);

  if (boardWrap) {
    boardWrap.insertBefore(topBar, container);
    container.after(bottomBar, coachStrip, postGameCard);
  }

  const getMatchReviews = () => {
    let map = liveReviews.get(game.match.id);
    if (!map) { map = new Map(); liveReviews.set(game.match.id, map); }
    return map;
  };

  const feedback = (message) => { $("move-feedback").textContent = message; };

  function updatePlayerBars(history) {
    const topColor = flipped ? "w" : "b";
    const bottomColor = flipped ? "b" : "w";
    const match = game.match;
    const labelFor = (side) => {
      if (match.mode === "ai-bot" && match.bot?.color === side) return `Karo KI (${aiLevelLabel(match.bot.level)})`;
      if (match.mode === "bot" && match.bot?.color === side) {
        return `Bot (${({ easy: "Einfach", medium: "Mittel", hard: "Anspruchsvoll" })[match.bot.level] ?? "Einfach"})`;
      }
      if (match.mode === "local") return side === "w" ? "Weiß" : "Schwarz";
      return side === match.orientation ? "Du" : "Gegner";
    };
    const isTurnTop = game.turn() === topColor && !game.status().ended;
    const isTurnBottom = game.turn() === bottomColor && !game.status().ended;
    topName.textContent = labelFor(topColor);
    topMeta.textContent = `${colorName(topColor)}${isTurnTop ? " · am Zug" : ""}`;
    topCaptures.textContent = capturedSummary(history, topColor);
    topBar.classList.toggle("is-turn", isTurnTop);

    bottomName.textContent = labelFor(bottomColor);
    bottomMeta.textContent = `${colorName(bottomColor)}${isTurnBottom ? " · am Zug" : ""}`;
    bottomCaptures.textContent = capturedSummary(history, bottomColor);
    bottomBar.classList.toggle("is-turn", isTurnBottom);
  }

  const unsubscribeSpeaker = sharedCoachSpeaker.subscribe((state) => {
    syncCoachBubbleSpeaking(coachStrip, state);
  });

  function updateCoachStrip(latestReview) {
    const showBadge = Boolean(latestReview && shouldShowLiveBadges(preferences, game.match.mode) && MOVE_CLASSES[latestReview.key]);
    const meta = showBadge ? MOVE_CLASSES[latestReview.key] : null;
    const badgeText = showBadge
      ? `${meta.label}: ${latestReview.playedSan}${latestReview.missedMate ? ` (Matt in ${latestReview.missedMate} war möglich)` : ""}`
      : "";
    const lines = [];
    if (coachComment) lines.push(coachComment);
    else if (aiNotice) lines.push({ text: aiNotice, small: true, muted: true });

    if (!showBadge && !lines.length) {
      coachStrip.hidden = true;
      coachStrip.replaceChildren();
      lastCoachSignature = "";
      return;
    }

    const clipId = `play-${game.match.id}`;
    const spokenText = [
      showBadge ? `${meta.label} bei ${latestReview.playedSan}${latestReview.missedMate ? `. Matt in ${latestReview.missedMate} war möglich` : ""}.` : "",
      coachComment || "",
    ].filter(Boolean).join(" ");
    const signature = `${clipId}|${badgeText}|${coachComment}|${aiNotice}`;
    if (signature !== lastCoachSignature) {
      lastCoachSignature = signature;
      coachVoiceNote = "";
    }

    const badgeNode = showBadge ? createInlineMoveBadge(doc, latestReview) : null;
    const headline = coachComment ? "Karo-Coach" : showBadge ? badgeText : "Hinweis";
    const bodyLines = coachComment && showBadge ? [badgeText, ...lines] : lines;

    const bubble = createCoachBubble(doc, {
      clipId,
      tone: showBadge ? meta.tone : "",
      badge: badgeNode,
      headline,
      lines: bodyLines,
      voiceNote: coachVoiceNote,
      isSpeaking: sharedCoachSpeaker.isActive(clipId),
      isLoading: sharedCoachSpeaker.isLoading(clipId),
      onToggleSpeak: spokenText
        ? () => {
            if (sharedCoachSpeaker.isActive(clipId)) {
              sharedCoachSpeaker.stop(doc.defaultView);
              return;
            }
            void sharedCoachSpeaker.speak(spokenText, {
              clipId,
              voice: preferences?.coachVoice || "Charon",
              win: doc.defaultView,
              onStatus: (note) => {
                coachVoiceNote = note;
                const noteEl = coachStrip.querySelector(`[data-coach-voice-note="${clipId}"]`);
                if (noteEl) { noteEl.textContent = note; noteEl.hidden = !note; }
              },
            });
          }
        : null,
    });

    coachStrip.hidden = false;
    coachStrip.replaceChildren(bubble);
  }

  function markers() {
    if (!board) return;
    board.removeMarkers();
    const history = game.history();
    const last = history.at(-1);
    if (last) for (const square of [last.from, last.to]) board.addMarker(MARKER_TYPE.square, square);
    if (selected) {
      board.addMarker(MARKER_TYPE.framePrimary, selected);
      for (const square of new Set(game.moves(selected).map((move) => move.to))) board.addMarker(MARKER_TYPE.dot, square);
    }
    const latestReview = getMatchReviews().get(history.length);
    const showBadge = shouldShowLiveBadges(preferences, game.match.mode) && latestReview && last && latestReview.to === last.to;
    renderBoardBadge(container, showBadge ? latestReview : null, flipped ? "b" : "w");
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
          markers();
          updateCoachStrip(getMatchReviews().get(game.history().length));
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

  function render() {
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
    $("game-agree").disabled = status.ended;
    $("claim-intended").disabled = status.ended;

    const history = game.history();
    renderMoveHistory(history);
    updatePlayerBars(history);
    updateCoachStrip(getMatchReviews().get(history.length));

    postGameCard.hidden = !status.ended;
    if (status.ended) {
      postGameTitle.textContent = messages[status.reason];
      postGameCopy.textContent = `${history.length} Halbzüge gespielt. Starte die KI-Partieanalyse für Genauigkeit, Zugbewertungen, verpasste Schachmatts und Verbesserungen.`;
    }

    const from = $("move-from").value;
    const sources = [...new Set(game.moves().map((move) => move.from))].sort();
    options($("move-from"), sources, from, (square) => `${square} · ${pieceNames[game.piece(square)?.type] ?? ""}`);
    destinations();
    selected = null;
    $("keyboard-move").querySelector('[type="submit"]').disabled = status.ended || !sources.length;
    if (!board) mountBoard();
    if (board) {
      board.setPosition(game.fen(), !(preferences.reducedMotion));
      markers();
    }
    matchControls?.refresh();
    scheduleBot();
  }

  function scheduleBot() {
    const match = game.match;
    const isBotMode = match.mode === "bot" || match.mode === "ai-bot";
    if (botPending || !isBotMode || !match.bot || game.status().ended || game.turn() !== match.bot.color) return;
    botPending = true;
    const expectedFen = game.fen(), expectedId = match.id;
    const lastMove = game.history().at(-1);
    const lastReview = lastMove ? getMatchReviews().get(game.history().length) : null;
    if (match.mode === "ai-bot") {
      feedback("Karo KI denkt nach …");
    }
    queueMicrotask(async () => {
      try {
        const startedAt = Date.now();
        let chosen = null;
        if (match.mode === "ai-bot") {
          const result = await chooseAiBotMove({
            fen: expectedFen,
            level: match.bot.level || "1200",
            lastPlayerMove: lastMove?.san ?? "",
            lastPlayerClass: lastReview ? `${lastReview.label} (${lastReview.symbol})` : "",
            engine: botEngine,
          });
          chosen = result.move;
          if (game.match.id === expectedId) {
            coachComment = result.comment || "";
            aiNotice = result.aiNotice || "";
          }
        } else {
          chosen = await bot.chooseMove({ fen: expectedFen, level: match.bot.level || "easy" });
          coachComment = "";
          aiNotice = "";
        }
        const elapsed = Date.now() - startedAt;
        if (elapsed < 450) await new Promise((r) => setTimeout(r, 450 - elapsed));
        if (game.match.id !== expectedId || game.fen() !== expectedFen || game.status().ended || game.turn() !== match.bot.color || !chosen) return;
        const committed = game.move(chosen);
        if (committed) {
          feedback(`${match.mode === "ai-bot" ? "Karo KI" : "Bot"}: ${committed.san}`);
          playSound(committed.captured ? 390 : 480);
          render();
          if (match.mode === "ai-bot" && coachComment && preferences?.coachAutoSpeak && coachComment !== lastAutoSpokenComment) {
            lastAutoSpokenComment = coachComment;
            const clipId = `play-${game.match.id}`;
            void sharedCoachSpeaker.speak(coachComment, {
              clipId,
              voice: preferences?.coachVoice || "Charon",
              win: doc.defaultView,
              onStatus: (note) => {
                coachVoiceNote = note;
                const noteEl = coachStrip.querySelector(`[data-coach-voice-note="${clipId}"]`);
                if (noteEl) { noteEl.textContent = note; noteEl.hidden = !note; }
              },
            });
          }
        }
      } finally { botPending = false; }
    });
  }

  function playSound(freq = 560) {
    if (!preferences.sound) return;
    try {
      const audio = new AudioContext(), oscillator = audio.createOscillator(), gain = audio.createGain();
      oscillator.frequency.value = freq;
      gain.gain.value = 0.025;
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.045);
      oscillator.onended = () => audio.close();
    } catch {}
  }

  function commit(from, to, promotion = "q") {
    const isBotMode = game.match.mode === "bot" || game.match.mode === "ai-bot";
    if (isBotMode && game.match.bot?.color === game.turn()) return false;
    const fenBefore = game.fen();
    const movesBefore = game.history().map((m) => m.san);
    const matchId = game.match.id;
    const mode = game.match.mode;
    const dailyId = mode === "daily" ? game.match.dailyId : null;
    const move = game.move({ from, to, promotion });
    if (!move) { feedback("Zug nicht ausgeführt. Prüfe Stellung und Uhr."); render(); return false; }
    if (dailyId && !matchControls.daily.move(dailyId, { from, to, promotion })) { feedback("Der Daily-Zug konnte nicht gespeichert werden."); }
    selected = null;
    const ply = game.history().length;
    feedback(`${colorName(move.color)}: ${move.san}`);
    playSound(move.captured ? 420 : 560);
    if (preferences.autoRotate && mode === "local") {
      flipped = move.color === "w";
      board?.setOrientation(flipped ? COLOR.black : COLOR.white, false);
    }
    const isCheckmate = game.status().reason === "checkmate";
    render();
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
        style: { cssClass: "karo", showCoordinates: preferences.boardCoordinates, animationDuration: preferences.reducedMotion ? 0 : 180 },
        extensions: [{ class: Markers, props: { autoMarkers: null } }],
      });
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
  }

  $("promotion-dialog").addEventListener("close", () => {
    const choice = $("promotion-dialog").returnValue;
    if (promotionMove && ["q", "r", "b", "n"].includes(choice)) commit(promotionMove.from, promotionMove.to, choice);
    promotionMove = null;
  });
  $("game-new").addEventListener("click", () => { coachComment = ""; aiNotice = ""; coachVoiceNote = ""; lastAutoSpokenComment = ""; sharedCoachSpeaker.stop(doc.defaultView); game.newGame(); feedback("Neues Spiel gestartet."); render(); });
  $("game-reset").addEventListener("click", () => { coachComment = ""; aiNotice = ""; coachVoiceNote = ""; lastAutoSpokenComment = ""; sharedCoachSpeaker.stop(doc.defaultView); game.reset(); feedback("Ausgangsposition wiederhergestellt."); render(); });
  $("game-undo").addEventListener("click", () => { if (game.undo()) { getMatchReviews().delete(game.history().length + 1); feedback("Letzten Schritt rückgängig gemacht."); } render(); });
  $("game-flip").addEventListener("click", () => { flipped = !flipped; board?.setOrientation(flipped ? COLOR.black : COLOR.white, false); updatePlayerBars(game.history()); markers(); });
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
    try { coachComment = ""; aiNotice = ""; game.load($("fen-input").value); feedback("FEN-Position geladen."); render(); }
    catch { feedback("Ungültige FEN-Position. Die Partie bleibt unverändert."); }
  });
  $("fen-export").addEventListener("click", () => { $("notation-output").value = game.fen(); });
  $("pgn-export").addEventListener("click", () => { $("notation-output").value = game.pgn(); });
  matchControls = initLocalMatchControls(doc, game, (orientation = false) => {
    if (orientation) {
      flipped = game.match.orientation === "b";
      coachComment = "";
      aiNotice = "";
      coachVoiceNote = "";
      lastAutoSpokenComment = "";
      sharedCoachSpeaker.stop(doc.defaultView);
      board?.setOrientation(flipped ? COLOR.black : COLOR.white, false);
    }
    render();
  });
  doc.addEventListener("karo-preferences-changed", (event) => {
    const prevCoords = preferences.boardCoordinates;
    preferences = event.detail;
    if (board && prevCoords !== preferences.boardCoordinates) { board.destroy(); board = null; }
    render();
  });
  doc.defaultView.addEventListener("pagehide", () => { unsubscribeSpeaker(); sharedCoachSpeaker.stop(doc.defaultView); botEngine.dispose(); evalEngine.dispose(); }, { once: true });
  render();
}
