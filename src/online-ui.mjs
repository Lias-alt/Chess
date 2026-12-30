import { bindBoardKeyboard } from "./board-keyboard.mjs";
import { Chessboard, COLOR, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js";
import { StandardGame, replayToPly } from "./chess-rules.mjs";
import { timePresets } from "./local-matches.mjs";
import { queueAnalysisPgn } from "./profile-history.mjs";
import { readSettings, writeSettings } from "./preferences.mjs";
import { AnalysisEngine } from "./analysis-engine.mjs";
import { classifyMove } from "./move-classification.mjs";
import { renderBoardBadge, createInlineMoveBadge } from "./board-overlays.mjs";
import { playChessSound, classifyMoveSound, onlineCue, bindAudioUnlock } from "./chess-audio.mjs";
import { computeSquareFx, computePremoveTargets, projectPremoves, renderBoardFxLayer, finishKaroBoard, formatClockMs } from "./chess-board-fx.mjs";

const PIECE_NAMES = { p: "Bauer", n: "Springer", b: "Läufer", r: "Turm", q: "Dame", k: "König" };
const COLOR_LABEL = (color) => color === "w" ? "Weiß" : "Schwarz";
const REASON_LABELS = {
  checkmate: "Schachmatt",
  stalemate: "Patt",
  material: "Unzureichendes Material",
  threefold: "Dreifache Stellungswiederholung",
  fivefold: "Fünffache Stellungswiederholung",
  fifty: "50-Züge-Regel",
  seventyfive: "75-Züge-Regel",
  agreement: "Remis vereinbart",
  resignation: "Aufgabe",
  timeout: "Zeitüberschreitung",
  aborted: "Vor Spielbeginn abgebrochen",
};

const formatControl = (baseMs, incrementMs) => `${Math.round(baseMs / 1000)} s + ${Math.round(incrementMs / 1000)} s`;

let activeController = null;

export function pauseOnlinePlay() {
  activeController?.pause?.();
}

export function initOnlinePlay(doc = document, fetcher = fetch) {
  const root = doc.querySelector("#online-play-module");
  if (!root) return;
  if (root.dataset.ready) {
    activeController?.resume?.();
    return;
  }
  root.dataset.ready = "true";

  const win = doc.defaultView;
  const el = (tag, text = "", cls = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const btn = (text, onClick, primary = false) => {
    const b = el("button", text, `button ${primary ? "button-primary" : "button-secondary"}`);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };

  let currentUser = null;
  let socialFriends = [];
  let challenges = { incoming: [], outgoing: [] };
  let games = [];
  let activeGameId = null;
  let snapshot = null;
  let pendingMoveSequence = null;
  let pendingMoveFen = null;
  let snapshotReceivedAt = 0;
  let connectionState = "idle"; // idle | connecting | open | reconnecting | error
  let statusNotice = "";
  let board = null;
  let boardNode = null;
  bindAudioUnlock(doc);
  let selectedSquare = null;
  const onlinePremove = [];
  let onlinePremoveSelect = null;
  let onlineViewPly = null;
  let promotionPending = null;
  let socket = null;
  let presenceSocket = null;
  let reconnectTimer = null;
  let reconnectAttempt = 0;
  let pingTimer = null;
  let clockTimer = null;
  let refreshTimer = null;
  let paused = false;
  let preselectedOpponentId = null;
  let onlineClockEls = { w: null, b: null };
  let onlinePgnOutput = null;
  let onlineEvalEngine = null;
  let onlineLiveReviews = new Map();
  let onlineEvalSeq = 0;
  let lastSoundSnapshot = null;
  let warnedGame = null;
  let knownChallenges = null;
  let onlinePrefs = (() => { try { return readSettings(win.localStorage); } catch { return readSettings(null); } })();
  const showOnlineLiveBadges = () => onlinePrefs?.liveMoveBadges === "always";

  function evaluateLatestOnlineMove() {
    if (!showOnlineLiveBadges() || !snapshot || !snapshot.moves?.length) return;
    if (!onlineEvalEngine) onlineEvalEngine = new AnalysisEngine();
    const ply = snapshot.moves.length;
    const gameId = snapshot.gameId;
    if (onlineLiveReviews.get(gameId)?.has(ply)) return;
    let rulesBefore;
    try {
      rulesBefore = new StandardGame(snapshot.initialFen);
      for (let i = 0; i < ply - 1; i++) rulesBefore.move(snapshot.moves[i]);
    } catch { return; }
    const fenBefore = rulesBefore.fen();
    const movesBefore = rulesBefore.history().map((m) => m.san);
    const played = rulesBefore.move(snapshot.moves[ply - 1]);
    if (!played) return;
    const fenAfter = rulesBefore.fen();
    const isCheckmate = rulesBefore.status().reason === "checkmate";
    const mySeq = ++onlineEvalSeq;
    (async () => {
      try {
        const beforeRes = await onlineEvalEngine.analyze(fenBefore, { depth: 2, timeMs: 360 });
        if (mySeq !== onlineEvalSeq || activeGameId !== gameId) return;
        const afterRes = isCheckmate ? { bestMove: null } : await onlineEvalEngine.analyze(fenAfter, { depth: 2, timeMs: 360 });
        if (mySeq !== onlineEvalSeq || activeGameId !== gameId) return;
        const review = classifyMove({
          fenBefore,
          move: played,
          evalBefore: beforeRes.bestMove ? { cp: beforeRes.bestMove.scoreCp, mate: beforeRes.bestMove.mate } : { cp: 0, mate: null },
          evalAfter: afterRes.bestMove ? { cp: afterRes.bestMove.scoreCp, mate: afterRes.bestMove.mate } : { cp: 0, mate: null },
          candidatesBefore: beforeRes.candidates ?? [],
          movesBefore,
          isCheckmate,
        });
        review.ply = ply;
        let map = onlineLiveReviews.get(gameId);
        if (!map) { map = new Map(); onlineLiveReviews.set(gameId, map); }
        map.set(ply, review);
        if (activeGameId === gameId) render();
      } catch { /* non-blocking */ }
    })();
  }

  const errorText = (code) => ({
    unauthorized: "Bitte melde dich im Bereich Profil an.",
    forbidden: "Du hast keinen Zugriff auf diese Online-Partie.",
    forbidden_origin: "Verbindung aus dieser Herkunft wurde abgelehnt.",
    illegal_move: "Dieser Zug ist nicht legal.",
    turn: "Du bist derzeit nicht am Zug.",
    stale: "Der Spielstand wurde aktualisiert. Bitte Zug prüfen.",
    finished: "Diese Partie ist bereits beendet.",
    rate_limited: "Zu viele Aktionen in kurzer Zeit. Bitte kurz warten.",
    challenge_pending: "Zwischen euch läuft bereits eine offene Herausforderung.",
    opponent_unavailable: "Dieser Spieler ist derzeit nicht herausforderbar.",
    rooms_unavailable: "Online-Server (Cloudflare Durable Objects / D1) ist in dieser Umgebung nicht verbunden.",
    service_unavailable: "Online-Server (Cloudflare Workers / D1) ist in dieser Umgebung nicht verbunden.",
  }[code] ?? "Aktion fehlgeschlagen. Bitte erneut versuchen.");

  async function api(path, options = {}) {
    const res = await fetcher(path, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.headers ?? {}),
        ...(options.body ? { "content-type": "application/json" } : {}),
      },
    });
    let payload = {};
    try { payload = await res.json(); } catch {}
    if (!res.ok) {
      const err = new Error(payload.error || "request_failed");
      err.status = res.status;
      err.code = payload.error || "request_failed";
      throw err;
    }
    return payload;
  }

  function wsUrl(path) {
    const proto = win.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${win.location.host}${path}`;
  }

  function destroyBoard() {
    if (board) {
      try { board.destroy(); } catch {}
      board = null;
    }
    boardNode = null;
  }

  function closeGameSocket(clearRetry = true) {
    if (clearRetry && reconnectTimer) {
      win.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      win.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (socket) {
      const old = socket;
      socket = null;
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      try { old.close(); } catch {}
    }
  }

  function connectPresence() {
    if (!currentUser || paused || presenceSocket) return;
    try {
      const ws = new win.WebSocket(wsUrl("/api/v1/presence/ws"));
      presenceSocket = ws;
      let hb = null;
      ws.onopen = () => {
        hb = win.setInterval(() => {
          if (ws.readyState === win.WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25_000);
      };
      ws.onclose = () => {
        if (hb) win.clearInterval(hb);
        if (presenceSocket === ws) presenceSocket = null;
      };
      ws.onerror = () => {
        try { ws.close(); } catch {}
      };
    } catch {
      presenceSocket = null;
    }
  }

  function closePresence() {
    if (presenceSocket) {
      const old = presenceSocket;
      presenceSocket = null;
      try { old.close(); } catch {}
    }
  }

  function currentClocks() {
    if (!snapshot) return { w: 0, b: 0 };
    const remaining = { w: snapshot.remaining?.w ?? 0, b: snapshot.remaining?.b ?? 0 };
    if (!snapshot.result) {
      const elapsed = Math.max(0, Date.now() - snapshotReceivedAt);
      remaining[snapshot.turn] = Math.max(0, remaining[snapshot.turn] - elapsed);
    }
    return remaining;
  }

  function updateClockDom() {
    if (!snapshot || !onlineClockEls.w || !onlineClockEls.b) return;
    const clocks = currentClocks();
    if (!paused && !snapshot.result && snapshot.turn === snapshot.yourColor && warnedGame !== snapshot.gameId
      && clocks[snapshot.turn] > 0 && clocks[snapshot.turn] < 10000 && connectionState === "open") {
      warnedGame = snapshot.gameId;
      playChessSound("lowTime", { win });
    }
    onlineClockEls.w.textContent = formatClockMs(clocks.w);
    onlineClockEls.b.textContent = formatClockMs(clocks.b);
  }

  function sendAction(type, extra = {}) {
    if (!socket || socket.readyState !== win.WebSocket.OPEN || !snapshot) {
      statusNotice = "Verbindung wird wiederhergestellt. Bitte kurz warten.";
      render();
      return false;
    }
    if (type === "move") {
      if (pendingMoveSequence === snapshot.sequence || snapshot.result || snapshot.turn !== snapshot.yourColor) return false;
      const preview = new StandardGame(snapshot.fen);
      if (!preview.move(extra.move)) return false;
      pendingMoveSequence = snapshot.sequence;
      pendingMoveFen = preview.fen();
      board?.setPosition(pendingMoveFen, false);
    }
    const clientMsgId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    socket.send(JSON.stringify({
      type,
      expectedSequence: snapshot.sequence,
      clientMsgId,
      ...extra,
    }));
    return true;
  }

  function statusBadgeText() {
    if (!snapshot) return "Keine Partie ausgewählt";
    if (connectionState === "reconnecting") return "Verbindung wird wiederhergestellt";
    if (connectionState === "error") return "Fehler bei der Verbindung";
    if (snapshot.result) return "Partie beendet";
    const oppColor = snapshot.yourColor === "w" ? "b" : "w";
    const oppConnected = Boolean(snapshot.connected?.[oppColor]);
    if (connectionState === "connecting") return "Verbinde mit Spielraum …";
    if (snapshot.moves.length === 0 && !oppConnected) return "Gegner wartet";
    if (!oppConnected) return "Gegner getrennt";
    return "Gegner verbunden · Partie läuft";
  }

  function scheduleReconnect() {
    if (paused || !activeGameId || !currentUser || reconnectTimer) return;
    reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
    const delayMs = Math.min(15_000, 1000 * (2 ** (reconnectAttempt - 1)));
    connectionState = "reconnecting";
    render();
    reconnectTimer = win.setTimeout(() => {
      reconnectTimer = null;
      connectGameSocket(activeGameId);
    }, delayMs);
  }

  function connectGameSocket(gameId) {
    if (!currentUser || !gameId || paused) return;
    closeGameSocket(true);
    connectionState = reconnectAttempt > 0 ? "reconnecting" : "connecting";
    render();
    let ws;
    try {
      ws = new win.WebSocket(wsUrl(`/api/v1/online/games/${encodeURIComponent(gameId)}/ws`));
    } catch {
      connectionState = "error";
      statusNotice = "WebSocket-Verbindung konnte nicht aufgebaut werden.";
      render();
      return;
    }
    socket = ws;
    ws.onopen = () => {
      if (socket !== ws) return;
      reconnectAttempt = 0;
      connectionState = "open";
      statusNotice = "";
      ws.send(JSON.stringify({ type: "sync" }));
      pingTimer = win.setInterval(() => {
        if (ws.readyState === win.WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 20_000);
      render();
    };
    ws.onmessage = (event) => {
      if (socket !== ws) return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.type === "snapshot") {
        const sameGame = snapshot?.gameId === msg.gameId;
        const prevLen = sameGame ? (snapshot?.moves?.length ?? 0) : -1;
        const cue = onlineCue(lastSoundSnapshot, msg);
        if (sameGame && msg.sequence < snapshot.sequence) return;
        if (!sameGame || msg.result) onlinePremove.length = 0;
        snapshot = msg;
        snapshotReceivedAt = Date.now();
        selectedSquare = null;
        if (cue === "board") {
          // SAN comes from the authoritative room. No second replay for audio.
          const san = msg.events?.findLast(event => event.type === "move")?.san;
          playChessSound(classifyMoveSound({ san }), { win, opponentTurn: msg.turn !== msg.yourColor });
        } else if (cue) playChessSound(cue, { win, piecePlaced: prevLen >= 0 && msg.moves.length > prevLen });
        if (lastSoundSnapshot?.gameId !== msg.gameId || msg.sequence >= lastSoundSnapshot.sequence) lastSoundSnapshot = msg;
        // Auto-execute queued online premove if it is now our turn and the move is strictly legal
        if (onlinePremove.length && !msg.result && msg.turn === msg.yourColor && onlineViewPly === null && pendingMoveSequence !== msg.sequence) {
          const queued = onlinePremove.shift();
          onlinePremoveSelect = null;
          try {
            const rr = new StandardGame(msg.initialFen);
            for (const mv of msg.moves) rr.move(mv);
            const match = rr.moves(queued.from).find((m) => m.to === queued.to);
            if (match) {
              sendAction("move", { move: match.promotion ? { from: queued.from, to: queued.to, promotion: queued.promotion || "q" } : { from: queued.from, to: queued.to } });
            } else {
              onlinePremove.length = 0;
              statusNotice = "Vorgemerkte Zugfolge abgebrochen. Der nächste Zug war nicht mehr legal.";
            }
          } catch { /* ignore */ }
        }
        render();
        if (prevLen >= 0 && msg.moves?.length > prevLen) evaluateLatestOnlineMove();
        return;
      }
      if (msg.type === "pong") {
        return;
      }
      if (msg.type === "duplicate") {
        return;
      }
      if (msg.type === "error") {
        pendingMoveSequence = null;
        onlinePremove.length = 0;
        playChessSound(msg.code === "illegal_move" ? "invalid" : "error", { win });
        statusNotice = errorText(msg.code);
        render();
      }
    };
    ws.onclose = (event) => {
      if (socket !== ws) return;
      pendingMoveSequence = null;
      closeGameSocket(false);
      if (paused || activeGameId !== gameId) return;
      if (event.code === 4001 || event.code === 4003 || event.code === 4009) {
        connectionState = "error";
        statusNotice = event.code === 4001
          ? "Sitzung abgelaufen. Bitte erneut anmelden."
          : event.code === 4009
            ? "Zu viele gleichzeitige Verbindungen zu dieser Partie."
            : "Kein Zugriff auf diesen Spielraum.";
        render();
        return;
      }
      scheduleReconnect();
    };
    ws.onerror = () => {
      if (socket !== ws) return;
      connectionState = "error";
      statusNotice = "Fehler bei der Verbindung zum Spielraum.";
      render();
    };
  }

  async function openGame(gameId) {
    closeGameSocket(true);
    onlinePremove.length = 0;
    pendingMoveSequence = null;
    activeGameId = gameId;
    reconnectAttempt = 0;
    selectedSquare = null;
    try {
      const snap = await api(`/api/v1/online/games/${encodeURIComponent(gameId)}`);
      snapshot = snap;
      snapshotReceivedAt = Date.now();
      statusNotice = "";
      render();
      connectGameSocket(gameId);
    } catch (error) {
      statusNotice = errorText(error.code);
      connectionState = "error";
      render();
    }
  }

  async function refreshLobby() {
    if (!currentUser) return;
    try {
      const [socialData, challengeData, gamesData] = await Promise.all([
        api("/api/v1/social"),
        api("/api/v1/online/challenges"),
        api("/api/v1/online/games"),
      ]);
      socialFriends = Array.isArray(socialData.friends) ? socialData.friends : [];
      challenges = {
        incoming: Array.isArray(challengeData.incoming) ? challengeData.incoming : [],
        outgoing: Array.isArray(challengeData.outgoing) ? challengeData.outgoing : [],
      };
      if (knownChallenges && onlinePrefs.notifications.game && challenges.incoming.some(c => !knownChallenges.has(c.id))) {
        playChessSound("notification", { win });
      }
      knownChallenges = new Set(challenges.incoming.map(c => c.id));
      games = Array.isArray(gamesData.games) ? gamesData.games : [];
    } catch (error) {
      if (error.status === 401) {
        currentUser = null;
        closeGameSocket(true);
        closePresence();
      } else {
        statusNotice = errorText(error.code);
      }
    }
    render();
  }

  function applyMarkers(rules, viewSnap = null) {
    if (!board || !rules) return;
    board.removeMarkers();
    const isLive = !viewSnap || viewSnap.isLive;
    const last = viewSnap ? viewSnap.lastMove : snapshot?.moves?.at(-1);
    if (last && onlinePrefs.highlightMoves) {
      board.addMarker(MARKER_TYPE.square, last.from);
      board.addMarker(MARKER_TYPE.square, last.to);
    }
    if (boardNode && snapshot) {
      const ruleStatus = rules.status();
      const statusForFx = isLive && snapshot.result
        ? { ...ruleStatus, ended: true, reason: snapshot.result.reason, winner: snapshot.result.winner }
        : ruleStatus;
      const orientation = snapshot.yourColor === "b" ? "b" : "w";
      const oppTurn = isLive && !snapshot.result && snapshot.turn !== snapshot.yourColor;
      const activeSel = !isLive ? null : (oppTurn ? onlinePremoveSelect : selectedSquare);
      const pmTargets = isLive && oppTurn && onlinePremoveSelect ? computePremoveTargets(projectPremoves(rules, onlinePremove), onlinePremoveSelect, snapshot.yourColor) : [];
      renderBoardFxLayer(boardNode, computeSquareFx(rules, statusForFx, activeSel, isLive ? onlinePremove : null, pmTargets, onlinePrefs.showLegalTargets), orientation);
      const ply = viewSnap ? viewSnap.ply : (snapshot.moves?.length ?? 0);
      const rev = showOnlineLiveBadges() ? onlineLiveReviews.get(snapshot.gameId)?.get(ply) : null;
      renderBoardBadge(boardNode, rev && last && rev.to === last.to ? rev : null, orientation);
    }
  }

  function mountOnlineBoard(container, rules, viewSnap = null) {
    destroyBoard();
    if (!snapshot || !rules) return;
    boardNode = container;
    const isLive = !viewSnap || viewSnap.isLive;
    const isMyTurn = isLive && !snapshot.result && snapshot.turn === snapshot.yourColor;
    try {
      board = new Chessboard(container, {
        position: isLive && !snapshot.result && pendingMoveSequence === snapshot.sequence
          ? pendingMoveFen : viewSnap?.fen ?? snapshot.fen,
        orientation: snapshot.yourColor === "b" ? COLOR.black : COLOR.white,
        assetsUrl: "/vendor/cm-chessboard/assets/",
        style: { cssClass: "karo", pieces: { file: "pieces/staunty.svg" }, showCoordinates: onlinePrefs.boardCoordinates, animationDuration: 0 },
        extensions: [{ class: Markers, props: { autoMarkers: null } }],
      });
      finishKaroBoard(container);
      applyMarkers(rules, viewSnap);
      board.enableMoveInput((event) => {
        if (!isLive || snapshot.result) return false;
        const isOppTurn = snapshot.turn !== snapshot.yourColor;
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) {
          if (isOppTurn) {
            if (onlinePremoveSelect && event.squareFrom && computePremoveTargets(projectPremoves(rules, onlinePremove), onlinePremoveSelect, snapshot.yourColor).includes(event.squareFrom)) {
              onlinePremove.push({ from: onlinePremoveSelect, to: event.squareFrom, promotion: "q" });
              onlinePremoveSelect = null;
              applyMarkers(rules);
              return false;
            }
            const p = projectPremoves(rules, onlinePremove).piece(event.squareFrom);
            if (!p || p.color !== snapshot.yourColor) { onlinePremoveSelect = null; applyMarkers(rules); return false; }
            onlinePremoveSelect = event.squareFrom;
            applyMarkers(rules);
            return true;
          }
          if (selectedSquare && event.squareFrom && rules.moves(selectedSquare).some((m) => m.to === event.squareFrom)) {
            const fromSq = selectedSquare;
            const cands = rules.moves(fromSq).filter((m) => m.to === event.squareFrom);
            selectedSquare = null;
            if (cands.some((m) => m.promotion)) {
              promotionPending = { from: fromSq, to: event.squareFrom };
              const dlg = doc.getElementById("online-promotion-dialog");
              if (dlg && typeof dlg.showModal === "function") { dlg.returnValue = "cancel"; dlg.showModal(); }
              else queueMicrotask(() => sendAction("move", { move: { from: fromSq, to: event.squareFrom, promotion: "q" } }));
            } else {
              queueMicrotask(() => sendAction("move", { move: { from: fromSq, to: event.squareFrom } }));
            }
            return false;
          }
          const piece = rules.piece(event.squareFrom);
          if (!piece || piece.color !== snapshot.yourColor || !rules.moves(event.squareFrom).length) {
            selectedSquare = null;
            applyMarkers(rules);
            return false;
          }
          selectedSquare = event.squareFrom;
          applyMarkers(rules);
          return true;
        }
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          if (isOppTurn) {
            if (event.squareFrom !== event.squareTo && computePremoveTargets(projectPremoves(rules, onlinePremove), event.squareFrom, snapshot.yourColor).includes(event.squareTo)) {
              onlinePremove.push({ from: event.squareFrom, to: event.squareTo, promotion: "q" });
              onlinePremoveSelect = null;
              queueMicrotask(() => applyMarkers(rules));
            }
            return false;
          }
          const candidates = rules.moves(event.squareFrom).filter((m) => m.to === event.squareTo);
          if (!candidates.length) {
            if (event.squareFrom === event.squareTo) return false;
            playChessSound("invalid", { win });
            statusNotice = "Dieser Zug ist nicht legal.";
            render();
            return false;
          }
          selectedSquare = null;
          if (candidates.some((m) => m.promotion)) {
            promotionPending = { from: event.squareFrom, to: event.squareTo };
            const dlg = doc.getElementById("online-promotion-dialog");
            if (dlg && typeof dlg.showModal === "function") {
              dlg.returnValue = "cancel";
              dlg.showModal();
            } else {
              queueMicrotask(() => sendAction("move", { move: { from: event.squareFrom, to: event.squareTo, promotion: "q" } }));
            }
          } else {
            queueMicrotask(() => sendAction("move", { move: { from: event.squareFrom, to: event.squareTo } }));
          }
          return false;
        }
        if (event.type === INPUT_EVENT_TYPE.moveInputCanceled) {
          queueMicrotask(() => applyMarkers(rules));
        } else if (event.type === INPUT_EVENT_TYPE.moveInputFinished) {
          selectedSquare = null;
          queueMicrotask(() => applyMarkers(rules));
        }
        return true;
      });
      container.addEventListener("touchmove", (ev) => { ev.preventDefault(); }, { passive: false });
      container.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        if (onlinePremove.length || onlinePremoveSelect) {
          onlinePremove.length = 0;
          onlinePremoveSelect = null;
          applyMarkers(rules);
        }
      });
      const activate = (sq, keyboard = false) => {
        if (!isLive || snapshot.result) return;
        if (keyboard && isMyTurn && rules.moves(sq).length) {
          selectedSquare = selectedSquare === sq ? null : sq;
          applyMarkers(rules);
          return;
        }
        if (!isMyTurn) {
          if (!onlinePremoveSelect) {
            const p = projectPremoves(rules, onlinePremove).piece(sq);
            if (p && p.color === snapshot.yourColor) { onlinePremoveSelect = sq; applyMarkers(rules); }

            return;
          }
          if (sq === onlinePremoveSelect) return;
          if (computePremoveTargets(projectPremoves(rules, onlinePremove), onlinePremoveSelect, snapshot.yourColor).includes(sq)) {
            onlinePremove.push({ from: onlinePremoveSelect, to: sq, promotion: "q" });
            onlinePremoveSelect = null;
            applyMarkers(rules);
          } else {
            const p = projectPremoves(rules, onlinePremove).piece(sq);
            onlinePremoveSelect = p && p.color === snapshot.yourColor ? sq : null;

            applyMarkers(rules);
          }
          return;
        }
        if (!selectedSquare || sq === selectedSquare) return;
        const candidates = rules.moves(selectedSquare).filter((m) => m.to === sq);
        if (!candidates.length) {
          const piece = rules.piece(sq);
          if (keyboard) {
            playChessSound("invalid", { win });
          } else {
            selectedSquare = piece && piece.color === snapshot.yourColor && rules.moves(sq).length ? sq : null;
          }
          applyMarkers(rules);
          return;
        }
        const fromSq = selectedSquare;
        selectedSquare = null;
        if (candidates.some((m) => m.promotion)) {
          promotionPending = { from: fromSq, to: sq };
          const dlg = doc.getElementById("online-promotion-dialog");
          if (dlg && typeof dlg.showModal === "function") { dlg.returnValue = "cancel"; dlg.showModal(); }
          else sendAction("move", { move: { from: fromSq, to: sq, promotion: "q" } });
        } else {
          sendAction("move", { move: { from: fromSq, to: sq } });
        }
      };
      container.addEventListener("click", ev => {
        const square = ev.target?.closest?.("[data-square]")?.dataset.square;
        if (square) activate(square);
      });
      bindBoardKeyboard(container, {
        label: "Online-Schachbrett",
        orientation: () => snapshot.yourColor,
        pieceAt: square => rules.piece(square),
        activate: square => activate(square, true),
        cancel: () => {
          selectedSquare = onlinePremoveSelect = null; onlinePremove.length = 0;
          applyMarkers(rules, viewSnap);
        }
      });
    } catch {
      destroyBoard();
      container.append(el("p", "Schachbrett konnte nicht geladen werden. Nutze die Zugauswahl darunter.", "muted"));
    }
  }

  function ensurePromotionDialog() {
    let dlg = doc.getElementById("online-promotion-dialog");
    if (dlg) return dlg;
    dlg = doc.createElement("dialog");
    dlg.id = "online-promotion-dialog";
    dlg.className = "panel";
    dlg.append(el("h3", "Bauernumwandlung wählen"));
    const form = doc.createElement("form");
    form.method = "dialog";
    form.className = "chess-actions";
    for (const [val, label] of [["q", "Dame"], ["r", "Turm"], ["b", "Läufer"], ["n", "Springer"]]) {
      const b = doc.createElement("button");
      b.type = "submit";
      b.value = val;
      b.textContent = label;
      b.className = "button button-secondary";
      form.append(b);
    }
    const cancel = doc.createElement("button");
    cancel.type = "submit";
    cancel.value = "cancel";
    cancel.textContent = "Abbrechen";
    cancel.className = "button button-secondary";
    form.append(cancel);
    dlg.append(form);
    dlg.addEventListener("close", () => {
      const choice = dlg.returnValue;
      if (promotionPending && ["q", "r", "b", "n"].includes(choice)) {
        sendAction("move", { move: { from: promotionPending.from, to: promotionPending.to, promotion: choice } });
      }
      promotionPending = null;
    });
    root.after(dlg);
    return dlg;
  }

  function render() {
    const keyboardSquare = doc.activeElement === boardNode ? boardNode?.dataset.keyboardSquare ?? "" : null;
    destroyBoard();
    onlineClockEls = { w: null, b: null };
    onlinePgnOutput = null;
    root.replaceChildren();

    const header = el("div", "", "panel-heading");
    const headingWrap = el("div");
    headingWrap.append(
      el("p", "ECHTES ONLINE-SCHACH", "eyebrow"),
      el("h2", "Online gegen Freunde"),
    );
    const pill = el("span", currentUser ? statusBadgeText() : "Nicht angemeldet", "status-pill");
    header.append(headingWrap, pill);
    root.append(header);

    if (statusNotice) {
      const msg = el("p", statusNotice, "status-message");
      msg.setAttribute("role", "status");
      root.append(msg);
    }

    if (!currentUser) {
      const info = el("p", "Melde dich im Bereich Profil mit deinem eingeladenen Gruppenkonto an, um echte Online-Partien über authentifizierte WebSockets zu spielen.", "muted");
      const link = el("a", "Zum Profil / Anmelden", "button button-secondary");
      link.href = "#profile";
      root.append(info, link);
      return;
    }

    ensurePromotionDialog();

    // Active live game board panel
    if (snapshot) {
      let rules = null;
      try {
        rules = new StandardGame(snapshot.initialFen);
        for (const m of snapshot.moves) rules.move(m);
      } catch {
        rules = null;
      }

      const gamePanel = el("section", "", "online-game-panel karo-online-match");
      gamePanel.setAttribute("aria-label", "Online-Partie");
      const header = el("div", "", "karo-live-header");
      const leave = btn("‹ Spielraum", () => {
        closeGameSocket(true);
        activeGameId = null;
        snapshot = null;
        connectionState = "idle";
        render();
        const lobbyTitle = root.querySelector(".panel-heading h2");
        lobbyTitle.tabIndex = -1;
        lobbyTitle.focus({ preventScroll: true });
      });
      const connection = el("span", statusNotice || statusBadgeText(), "small muted");
      connection.setAttribute("role", "status");
      header.append(leave, connection);
      gamePanel.append(header);

      function playerBar(color) {
        const player = color === "w" ? snapshot.white : snapshot.black;
        const bar = el("div", "", "karo-player-bar");
        bar.classList.toggle("is-turn", !snapshot.result && snapshot.turn === color);
        const info = el("div", "", "karo-player-info");
        info.append(el("span", player?.label ?? COLOR_LABEL(color), "karo-player-name"),
          el("span", snapshot.turn === color && !snapshot.result ? "am Zug" : COLOR_LABEL(color), "karo-player-meta"));
        onlineClockEls[color] = el("span", "", "karo-player-clock");
        onlineClockEls[color].setAttribute("aria-label", `Restzeit ${COLOR_LABEL(color)}`);
        bar.append(info, onlineClockEls[color]);
        return bar;
      }
      const topPlayer = playerBar(snapshot.yourColor === "w" ? "b" : "w");
      const bottomPlayer = playerBar(snapshot.yourColor);
      updateClockDom();
      const tools = el("details", "", "karo-match-tools");
      tools.append(el("summary", "Partieoptionen"));

      if (snapshot.result) {
        const reason = REASON_LABELS[snapshot.result.reason] ?? snapshot.result.reason;
        const winner = snapshot.result.winner ? `${COLOR_LABEL(snapshot.result.winner)} gewinnt` : "Unentschieden";
        const banner = el("p", `Partie beendet · ${reason} · ${winner}`, "status-message");
        banner.setAttribute("role", "status");
        gamePanel.append(banner);
      } else if (snapshot.drawOffer) {
        const text = snapshot.drawOffer === snapshot.yourColor
          ? "Du hast Remis angeboten."
          : "Dein Gegner bietet Remis an.";
        const offerStatus = el("p", text, "karo-draw-notice");
        offerStatus.setAttribute("role", "status");
        gamePanel.append(offerStatus);
      }

      const totalMoves = snapshot.moves?.length ?? 0;
      if (onlineViewPly !== null && onlineViewPly >= totalMoves) onlineViewPly = null;
      const viewSnap = replayToPly(snapshot.initialFen, snapshot.moves ?? [], onlineViewPly);
      const viewRules = viewSnap.rules;

      if (!viewSnap.isLive) {
        const scrub = el("div", "", "karo-scrub-banner");
        scrub.setAttribute("role", "status");
        const label = viewSnap.ply === 0 ? "Startstellung" : `Zug ${viewSnap.ply}/${viewSnap.total}`;
        scrub.append(
          el("span", `Nur Ansicht · ${label}`, "karo-scrub-text"),
          btn("Live", () => { onlineViewPly = null; render(); }, true),
        );
        scrub.lastChild.className = "karo-scrub-live-btn";
        gamePanel.append(scrub);
      }

      const boardWrap = el("div", "", "online-board-wrap");
      const container = el("div", "", "online-chessboard");
      container.setAttribute("aria-label", "Online-Schachbrett");
      boardWrap.append(container);
      gamePanel.append(topPlayer, boardWrap, bottomPlayer);
      mountOnlineBoard(container, viewRules, viewSnap);
      if (keyboardSquare !== null && container.tabIndex === 0) {
        if (keyboardSquare) container.dataset.keyboardSquare = keyboardSquare;
        container.focus({ preventScroll: true });
      }

      // Compact read-only move scrub bar for online play
      {
        const scrubBar = el("div", "", "karo-live-bar");
        const sFirst = el("button", "|<", "karo-live-bar-btn"); sFirst.type = "button"; sFirst.setAttribute("aria-label", "Startstellung (Nur Ansicht)"); sFirst.disabled = viewSnap.ply === 0;
        sFirst.onclick = () => { onlineViewPly = 0; render(); };
        const sPrev = el("button", "<", "karo-live-bar-btn"); sPrev.type = "button"; sPrev.setAttribute("aria-label", "Vorheriger Zug (Nur Ansicht)"); sPrev.disabled = viewSnap.ply === 0;
        sPrev.onclick = () => { onlineViewPly = Math.max(0, viewSnap.ply - 1); render(); };
        const sNext = el("button", ">", "karo-live-bar-btn"); sNext.type = "button"; sNext.setAttribute("aria-label", "Nächster Zug"); sNext.disabled = viewSnap.isLive;
        sNext.onclick = () => { const n = viewSnap.ply + 1; onlineViewPly = n >= totalMoves ? null : n; render(); };
        const sLive = el("button", ">|", "karo-live-bar-btn"); sLive.type = "button"; sLive.setAttribute("aria-label", "Zurück zur Live-Stellung"); sLive.disabled = viewSnap.isLive;
        sLive.onclick = () => { onlineViewPly = null; render(); };
        scrubBar.append(sFirst, sPrev, sNext, sLive);
        gamePanel.append(scrubBar);
      }

      // Accessible keyboard move controls
      if (viewSnap.isLive && rules && !snapshot.result && snapshot.turn === snapshot.yourColor) {
        const kbForm = el("form", "", "analysis-controls");
        const sources = [...new Set(rules.moves().map((m) => m.from))].sort();
        const fromSel = el("select");
        fromSel.setAttribute("aria-label", "Ausgangsfeld");
        for (const sq of sources) {
          const o = el("option", `${sq} · ${PIECE_NAMES[rules.piece(sq)?.type] ?? ""}`);
          o.value = sq;
          fromSel.append(o);
        }
        const toSel = el("select");
        toSel.setAttribute("aria-label", "Zielfeld");
        const syncTargets = () => {
          toSel.replaceChildren();
          for (const sq of [...new Set(rules.moves(fromSel.value).map((m) => m.to))].sort()) {
            const o = el("option", sq);
            o.value = sq;
            toSel.append(o);
          }
        };
        fromSel.addEventListener("change", syncTargets);
        syncTargets();
        const promoSel = el("select");
        promoSel.setAttribute("aria-label", "Umwandlung");
        for (const [v, l] of [["q", "Dame"], ["r", "Turm"], ["b", "Läufer"], ["n", "Springer"]]) {
          const o = el("option", l);
          o.value = v;
          promoSel.append(o);
        }
        const submit = el("button", "Zug senden", "button button-primary");
        submit.type = "submit";
        kbForm.append(fromSel, toSel, promoSel, submit);
        kbForm.addEventListener("submit", (e) => {
          e.preventDefault();
          const candidate = rules.moves(fromSel.value).find((m) => m.to === toSel.value);
          if (!candidate) return;
          sendAction("move", {
            move: candidate.promotion
              ? { from: fromSel.value, to: toSel.value, promotion: promoSel.value }
              : { from: fromSel.value, to: toSel.value },
          });
        });
        tools.append(kbForm);
      }

      // Action buttons
      const actions = el("div", "", "karo-match-actions");
      const moreActions = el("div", "", "chess-actions");
      const askConfirm = (title, message, confirmLabel, onConfirm) => {
        const dlg = el("dialog", "", "karo-sheet");
        const head = el("div", "", "karo-sheet-head");
        head.append(el("span", "", "karo-sheet-spacer"), el("h2", title, "karo-sheet-title"), el("span", "", "karo-sheet-spacer"));
        const body = el("div", "", "karo-sheet-body");
        body.append(el("p", message));
        const row = el("div", "", "chess-actions");
        const cancel = btn("Abbrechen", () => dlg.close());
        const ok = el("button", confirmLabel, "button button-danger");
        ok.type = "button";
        ok.onclick = () => { dlg.close(); onConfirm(); };
        row.append(cancel, ok);
        body.append(row);
        dlg.append(head, body);
        dlg.addEventListener("close", () => dlg.remove());
        doc.body.append(dlg);
        dlg.showModal();
      };
      if (!snapshot.result) {
        if (snapshot.moves.length === 0) {
          moreActions.append(btn("Partie abbrechen", () => {
            askConfirm("Partie abbrechen", "Diese Partie vor dem ersten Zug abbrechen?", "Abbrechen", () => sendAction("abort"));
          }));
        }
        if (snapshot.drawOffer === null) {
          actions.append(btn("Remis anbieten", () => sendAction("offer_draw")));
        } else if (snapshot.drawOffer !== snapshot.yourColor) {
          actions.append(btn("Remis annehmen", () => sendAction("accept_draw"), true));
          actions.append(btn("Remis ablehnen", () => sendAction("decline_draw")));
        }
        if (snapshot.turn === snapshot.yourColor && rules?.status().claimable) {
          actions.append(btn("Remis reklamieren", () => sendAction("claim_draw")));
        }
        actions.append(btn("Aufgeben", () => {
          askConfirm("Aufgeben", "Möchtest du diese Online-Partie wirklich aufgeben?", "Ja, aufgeben", () => sendAction("resign"));
        }));
      } else {
        actions.append(btn("Rematch anfragen", async () => {
          try {
            await api(`/api/v1/online/games/${encodeURIComponent(snapshot.gameId)}/rematch`, { method: "POST", body: "{}" });
            statusNotice = "Rematch-Herausforderung gesendet.";
            await refreshLobby();
          } catch (error) {
            statusNotice = errorText(error.code);
            render();
          }
        }, true));
      }

      moreActions.append(btn("PGN exportieren", () => {
        if (onlinePgnOutput) onlinePgnOutput.value = snapshot.pgn ?? "";
      }));
      moreActions.append(btn("Partie analysieren", () => {
        queueAnalysisPgn(snapshot.pgn ?? "", { autoReview: true, playerColor: snapshot.yourColor || "w", source: "online" });
        win.location.hash = "#analysis";
      }, Boolean(snapshot.result)));
      moreActions.append(btn("Neu synchronisieren", () => {
        if (socket?.readyState === win.WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "sync" }));
        } else {
          connectGameSocket(activeGameId);
        }
      }));
      const soundToggle = btn(onlinePrefs.sound ? "🔊 Ton an" : "🔇 Ton aus", () => {
        const next = { ...onlinePrefs, sound: !onlinePrefs.sound };
        onlinePrefs = next;
        try { writeSettings(win.localStorage, next); } catch { /* ignore */ }
        const EventCtor = win?.CustomEvent ?? globalThis.CustomEvent;
        if (EventCtor) doc.dispatchEvent(new EventCtor("karo-preferences-changed", { detail: next }));
        if (next.sound) playChessSound("move", { enabled: true, win });
      });
      soundToggle.setAttribute("aria-pressed", String(Boolean(onlinePrefs.sound)));
      moreActions.append(soundToggle);
      gamePanel.append(actions, tools);
      tools.append(moreActions);

      // Move history
      const moveEvents = (snapshot.events ?? []).filter((ev) => ev.type === "move");
      if (moveEvents.length) {
        const list = el("ol", "", "online-move-history");
        const revMap = showOnlineLiveBadges() ? onlineLiveReviews.get(snapshot.gameId) : null;
        for (let i = 0; i < moveEvents.length; i++) {
          const ev = moveEvents[i];
          const rev = revMap?.get(i + 1);
          const wrap = el("span", "", "karo-history-move");
          wrap.append(ev.san);
          if (rev) {
            const b = createInlineMoveBadge(doc, rev);
            if (b) wrap.append(" ", b);
          }
          if (ev.color === "w" || i === 0) {
            const li = el("li", `${Math.floor(i / 2) + 1}. ${ev.color === "b" ? "… " : ""}`);
            li.append(wrap);
            list.append(li);
          } else {
            list.lastElementChild.append("  ", wrap);
          }
        }
        tools.append(list);
      }

      onlinePgnOutput = el("textarea", "", "notation-output");
      onlinePgnOutput.readOnly = true;
      onlinePgnOutput.rows = 2;
      onlinePgnOutput.placeholder = "PGN erscheint nach Klick auf ‚PGN exportieren‘.";
      onlinePgnOutput.value = snapshot.pgn ?? "";
      onlinePgnOutput.setAttribute("aria-label", "Partienotation (PGN)");
      tools.append(onlinePgnOutput);

      root.append(gamePanel);
    }

    // Challenge form
    const setup = doc.createElement("details");
    setup.className = "local-match-setup";
    setup.open = !snapshot;
    setup.append(el("summary", "Freund herausfordern"));
    const form = el("form", "", "analysis-controls");
    const friendSel = el("select");
    friendSel.setAttribute("aria-label", "Freund auswählen");
    for (const f of socialFriends) {
      const o = el("option", `${f.displayName} (@${f.handle})`);
      o.value = f.id;
      friendSel.append(o);
    }
    if (preselectedOpponentId && socialFriends.some((f) => f.id === preselectedOpponentId)) {
      friendSel.value = preselectedOpponentId;
    }

    const catSel = el("select");
    for (const [val, label] of [["bullet", "Bullet"], ["blitz", "Blitz"], ["rapid", "Rapid"], ["classical", "Klassisch"], ["custom", "Eigene Zeitkontrolle"]]) {
      const o = el("option", label);
      o.value = val;
      catSel.append(o);
    }
    catSel.value = "blitz";

    const presetSel = el("select");
    const baseInput = el("input");
    baseInput.type = "number";
    baseInput.min = "30";
    baseInput.max = "10800";
    baseInput.value = "300";
    const incInput = el("input");
    incInput.type = "number";
    incInput.min = "0";
    incInput.max = "60";
    incInput.value = "3";
    const colorSel = el("select");
    for (const [val, label] of [["random", "Zufällig"], ["w", "Weiß"], ["b", "Schwarz"]]) {
      const o = el("option", label);
      o.value = val;
      colorSel.append(o);
    }

    const syncPresets = () => {
      const keyMap = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", classical: "Classical" };
      const list = timePresets[keyMap[catSel.value]];
      presetSel.replaceChildren();
      if (list) {
        for (const [b, i] of list) {
          const o = el("option", `${b} s + ${i} s`);
          o.value = `${b},${i}`;
          presetSel.append(o);
        }
        presetSel.hidden = false;
        baseInput.hidden = true;
        incInput.hidden = true;
      } else {
        presetSel.hidden = true;
        baseInput.hidden = false;
        incInput.hidden = false;
      }
    };
    catSel.addEventListener("change", syncPresets);
    syncPresets();

    const submitChallenge = el("button", "Herausforderung senden", "button button-primary");
    submitChallenge.type = "submit";
    submitChallenge.disabled = socialFriends.length === 0;

    const field = (label, input) => {
      const l = el("label", label);
      l.append(input);
      return l;
    };
    if (socialFriends.length) {
      form.append(
        field("Freund", friendSel),
        field("Modus", catSel),
        field("Vorgabe", presetSel),
        field("Grundzeit (s)", baseInput),
        field("Inkrement (s)", incInput),
        field("Farbe", colorSel),
        submitChallenge,
      );
    } else {
      form.append(el("p", "Füge zuerst im Bereich Freunde mindestens eine Person hinzu.", "small muted"));
    }
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!friendSel.value) return;
      const [baseSec, incSec] = catSel.value === "custom"
        ? [Number(baseInput.value), Number(incInput.value)]
        : presetSel.value.split(",").map(Number);
      try {
        await api("/api/v1/online/challenges", {
          method: "POST",
          body: JSON.stringify({
            opponentId: friendSel.value,
            category: catSel.value,
            baseMs: baseSec * 1000,
            incrementMs: incSec * 1000,
            requestedColor: colorSel.value,
          }),
        });
        statusNotice = "Herausforderung gesendet.";
        await refreshLobby();
      } catch (error) {
        statusNotice = errorText(error.code);
        render();
      }
    });
    setup.append(form);
    root.append(setup);

    // Incoming challenges
    if (challenges.incoming.length) {
      const box = el("section", "", "analysis-panel");
      box.append(el("h3", "Eingehende Herausforderungen"));
      for (const ch of challenges.incoming) {
        const row = el("div", "", "social-row");
        row.append(
          el("span", `${ch.otherName} (@${ch.otherHandle}) · ${ch.category} ${formatControl(ch.baseMs, ch.incrementMs)}${ch.rematchOfGameId ? " · Rematch" : ""}`),
          btn("Annehmen", async () => {
            try {
              const res = await api(`/api/v1/online/challenges/${encodeURIComponent(ch.id)}/respond`, {
                method: "POST",
                body: JSON.stringify({ action: "accept" }),
              });
              await refreshLobby();
              if (res.gameId) await openGame(res.gameId);
            } catch (error) {
              statusNotice = errorText(error.code);
              render();
            }
          }, true),
          btn("Ablehnen", async () => {
            try {
              await api(`/api/v1/online/challenges/${encodeURIComponent(ch.id)}/respond`, {
                method: "POST",
                body: JSON.stringify({ action: "decline" }),
              });
              await refreshLobby();
            } catch (error) {
              statusNotice = errorText(error.code);
              render();
            }
          }),
        );
        box.append(row);
      }
      root.append(box);
    }

    // Outgoing challenges
    if (challenges.outgoing.length) {
      const box = el("section", "", "analysis-panel");
      box.append(el("h3", "Offene eigene Herausforderungen"));
      for (const ch of challenges.outgoing) {
        const row = el("div", "", "social-row");
        row.append(
          el("span", `An ${ch.otherName} (@${ch.otherHandle}) · ${ch.category} ${formatControl(ch.baseMs, ch.incrementMs)}`),
          btn("Zurückziehen", async () => {
            try {
              await api(`/api/v1/online/challenges/${encodeURIComponent(ch.id)}/respond`, {
                method: "POST",
                body: JSON.stringify({ action: "cancel" }),
              });
              await refreshLobby();
            } catch (error) {
              statusNotice = errorText(error.code);
              render();
            }
          }),
        );
        box.append(row);
      }
      root.append(box);
    }

    // Games list
    const gamesBox = el("section", "", "analysis-panel");
    const gamesHeader = el("div", "", "social-row");
    gamesHeader.append(el("h3", "Deine Online-Partien"), btn("Aktualisieren", refreshLobby));
    gamesBox.append(gamesHeader);
    if (!games.length) {
      gamesBox.append(el("p", "Noch keine Online-Partien vorhanden.", "small muted"));
    } else {
      for (const g of games) {
        const row = el("div", "", "social-row");
        const opp = g.yourColor === "w" ? g.black : g.white;
        const label = g.status === "finished"
          ? `Beendet (${REASON_LABELS[g.termination] ?? g.termination ?? "Ende"})`
          : g.status === "aborted"
            ? "Abgebrochen"
            : "Läuft";
        row.append(
          el("span", `${COLOR_LABEL(g.yourColor)} gegen ${opp?.label ?? "Spieler"} · ${formatControl(g.baseMs, g.incrementMs)} · ${label}`),
          btn(g.id === activeGameId ? "Aktiv" : "Öffnen", () => openGame(g.id), g.status === "active"),
        );
        gamesBox.append(row);
      }
    }
    root.append(gamesBox);
  }

  async function applySession(user) {
    currentUser = user ?? null;
    if (!currentUser) {
      closeGameSocket(true);
      closePresence();
      activeGameId = null;
      snapshot = null;
      lastSoundSnapshot = knownChallenges = warnedGame = null;
      challenges = { incoming: [], outgoing: [] };
      games = [];
      socialFriends = [];
      statusNotice = "";
      render();
      return;
    }
    connectPresence();
    await refreshLobby();
  }

  doc.addEventListener("karo-auth-state", (event) => {
    void applySession(event.detail);
  });
  doc.addEventListener("karo-challenge-friend", (event) => {
    preselectedOpponentId = event.detail?.userId ?? null;
    render();
  });
  doc.addEventListener("karo-preferences-changed", (event) => {
    onlinePrefs = event.detail ?? onlinePrefs;
    if (snapshot) render();
  });

  activeController = {
    resume() {
      paused = false;
      if (currentUser) {
        connectPresence();
        void refreshLobby();
        if (activeGameId && !socket) connectGameSocket(activeGameId);
      }
    },
    pause() {
      paused = true;
      closeGameSocket(true);
      closePresence();
    },
  };

  clockTimer = win.setInterval(updateClockDom, 250);
  refreshTimer = win.setInterval(() => {
    if (!paused && currentUser && !snapshot) void refreshLobby();
  }, 15_000);
  win.addEventListener("beforeunload", () => {
    closeGameSocket(true);
    closePresence();
    onlineEvalEngine?.dispose();
    win.clearInterval(clockTimer);
    win.clearInterval(refreshTimer);
  });

  api("/api/v1/me")
    .then((res) => applySession(res.user))
    .catch(() => applySession(null));
  render();
}
