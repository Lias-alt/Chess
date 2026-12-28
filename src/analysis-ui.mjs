import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js";
import { Arrows, ARROW_TYPE } from "cm-chessboard/src/extensions/arrows/Arrows.js";
import { StandardGame } from "./chess-rules.mjs";
import { AnalysisTree, fenEditor, editorFen } from "./analysis-tree.mjs";
import { importPgn, exportPgn, MAX_PGN_BYTES } from "./analysis-pgn.mjs";
import { AnalysisEngine, localSearchInfo } from "./analysis-engine.mjs";
import { takeAnalysisRequest } from "./profile-history.mjs";
import {
  classifyMove,
  summarizeGameReview,
  MOVE_CLASSES,
  MOVE_CLASS_ORDER,
  formatEval,
} from "./move-classification.mjs";
import {
  renderBoardBadge,
  createInlineMoveBadge,
  createEvalBar,
  updateEvalBar,
  renderEvalGraph,
} from "./board-overlays.mjs";
import { readSettings } from "./preferences.mjs";
import { createCoachBubble, syncCoachBubbleSpeaking, sharedCoachSpeaker } from "./coach-voice.mjs";

const clients = new WeakMap();
export function stopAnalysis(doc = document) { clients.get(doc)?.(); }

function getMainlineNodes(tree) {
  const nodes = [];
  let node = tree.nodes.get(0);
  while (node && node.children.length) {
    const next = tree.nodes.get(node.children[0]);
    if (!next) break;
    nodes.push(next);
    node = next;
  }
  return nodes;
}

export function initAnalysis(doc) {
  const root = doc.querySelector("#analysis-module");
  if (!root) return;
  if (root.dataset.ready) { doc.dispatchEvent(new Event("karo-analysis-import")); return; }
  root.dataset.ready = "true";

  let tree = new AnalysisTree();
  let board = null;
  let boardHost = null;
  let evalBar = null;
  let flipped = false;
  let editor = null;
  let message = "";
  let games = [];
  let gameIndex = 0;
  let pgnDraft = "";
  let playerColor = "w";

  const engine = new AnalysisEngine();
  let engineStatus = "idle";
  let engineError = "";

  // Full Game Review state
  let reviewStatus = "idle"; // idle | running | ai | done | error | cancelled
  let reviewProgressText = "";
  let reviewError = "";
  let reviewAiNotice = "";
  let reviewByNodeId = new Map();
  let reviewOrdered = [];
  let reviewSummary = null;
  let aiSummary = null;
  let reviewRunId = 0;
  let activeAiMoveExplain = null; // { nodeId, loading, data, error }
  let preferences;
  try { preferences = readSettings(doc.defaultView.localStorage); } catch { preferences = readSettings(null); }
  const voiceNotes = new Map();
  let lastAutoSpokenSummary = "";
  let lastAutoSpokenPly = -1;
  let aiCommentsLoading = false;
  let aiCommentsProgress = "";
  const autoRequestedNodeIds = new Set();

  const cancelAll = () => {
    reviewRunId++;
    aiCommentsLoading = false;
    aiCommentsProgress = "";
    engine.stop();
    sharedCoachSpeaker.stop(doc.defaultView);
    if (engineStatus === "running") engineStatus = "cancelled";
    if (reviewStatus === "running" || reviewStatus === "ai") reviewStatus = "cancelled";
  };
  clients.set(doc, cancelAll);

  const el = (tag, text = "", cls = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const button = (text, fn, cls = "button button-secondary") => {
    const n = el("button", text, cls);
    n.type = "button";
    n.onclick = fn;
    return n;
  };
  const field = (label, input) => { const n = el("label", label); n.append(input); return n; };
  const select = (values, value) => {
    const n = el("select");
    for (const [v, title] of values) { const o = el("option", title); o.value = v; n.append(o); }
    n.value = value;
    return n;
  };
  const input = (value = "") => { const n = el("input"); n.value = value; return n; };

  const destroyBoard = () => {
    if (board) {
      try { board.destroy(); } catch {}
      board = null;
    }
    boardHost = null;
  };

  const resetReview = () => {
    reviewRunId++;
    reviewStatus = "idle";
    reviewProgressText = "";
    reviewError = "";
    reviewAiNotice = "";
    reviewByNodeId = new Map();
    reviewOrdered = [];
    reviewSummary = null;
    aiSummary = null;
    activeAiMoveExplain = null;
    voiceNotes.clear();
    lastAutoSpokenSummary = "";
    lastAutoSpokenPly = -1;
    aiCommentsLoading = false;
    aiCommentsProgress = "";
    autoRequestedNodeIds.clear();
    sharedCoachSpeaker.stop(doc.defaultView);
  };

  const clearEngineState = () => { engine.stop(); engineStatus = "idle"; engineError = ""; };
  const showError = (error) => { message = error.message || "Vorgang fehlgeschlagen."; render(); };

  const spokenTextForMove = (review) => {
    if (!review) return "";
    const meta = MOVE_CLASSES[review.key];
    return [
      `Zug ${Math.floor((review.ply - 1) / 2) + 1}${review.color === "b" ? " Schwarz" : " Weiß"}, ${review.playedSan}: ${review.headline || meta?.label || ""}.`,
      review.missedMate ? `Du hast hier Matt in ${review.missedMate} verpasst.` : "",
      review.explanation || "",
      review.tip ? `Tipp: ${review.tip}` : "",
    ].filter(Boolean).join(" ");
  };

  const maybeAutoSpeakMove = (review) => {
    if (!review || !preferences?.coachAutoSpeak || review.ply === lastAutoSpokenPly) return;
    lastAutoSpokenPly = review.ply;
    const clipId = `analysis-move-${review.nodeId}`;
    void sharedCoachSpeaker.speak(spokenTextForMove(review), {
      clipId,
      voice: preferences?.coachVoice || "Charon",
      win: doc.defaultView,
      onStatus: (note) => {
        voiceNotes.set(clipId, note);
        const noteEl = sidePanel.querySelector(`[data-coach-voice-note="${clipId}"]`);
        if (noteEl) { noteEl.textContent = note; noteEl.hidden = !note; }
      },
    });
  };

  const go = (id) => {
    const changed = tree.cursor !== id;
    if (tree.go(id)) {
      if (engineStatus === "running") clearEngineState();
      editor = null;
      message = "";
      activeAiMoveExplain = null;
      if (changed) sharedCoachSpeaker.stop(doc.defaultView);
      const rev = reviewByNodeId.get(tree.cursor);
      render();
      if (rev && changed) {
        if (!rev.aiEnhanced && !aiCommentsLoading && !reviewAiNotice && !autoRequestedNodeIds.has(rev.nodeId)) {
          autoRequestedNodeIds.add(rev.nodeId);
          void explainCurrentMoveWithAi(rev, { silent: true });
        }
        maybeAutoSpeakMove(rev);
      }
    }
  };

  const goPly = (ply) => {
    if (ply <= 0) { go(0); return; }
    const target = reviewOrdered.find((r) => r.ply === ply);
    if (target?.nodeId !== undefined) go(target.nodeId);
  };

  const move = (m) => {
    if (!tree.move(m)) message = "Dieser Zug ist nicht legal.";
    else { clearEngineState(); message = ""; activeAiMoveExplain = null; }
    render();
  };

  function startPositionAnalysis(depth = 3, timeMs = 1500) {
    if (editor || reviewStatus === "running") return;
    const fen = tree.current.fen;
    engineStatus = "running";
    const live = root.querySelector("[data-engine-progress]");
    if (live) live.textContent = "Analyse startet …";
    engine.analyze(fen, {
      depth,
      timeMs,
      onProgress: (progress) => {
        const progressNode = root.querySelector("[data-engine-progress]");
        if (progressNode) {
          progressNode.textContent = `Tiefe ${progress.completedDepth || progress.depth} · ${progress.nodes.toLocaleString("de-DE")} Knoten · ${progress.elapsedMs} ms`;
        }
      },
    }).then((result) => {
      if (tree.current.fen !== fen) return;
      engineStatus = "done";
      tree.current.engineTerminal = result.terminal ?? null;
      tree.current.engineEvaluation = result.bestMove ? { cp: result.bestMove.scoreCp, perspective: "white", mate: result.bestMove.mate } : null;
      tree.current.engineCandidates = result.candidates;
      render();
    }).catch((error) => {
      if (error.name === "AbortError") return;
      engineStatus = "error";
      engineError = error.message;
      render();
    });
  }

  async function runFullGameReview() {
    if (editor) return;
    const mainline = getMainlineNodes(tree);
    if (!mainline.length) {
      message = "Führe Züge aus oder lade eine PGN-Partie, um die Partieanalyse zu starten.";
      render();
      return;
    }
    clearEngineState();
    const runId = ++reviewRunId;
    reviewStatus = "running";
    reviewError = "";
    reviewAiNotice = "";
    reviewByNodeId = new Map();
    reviewOrdered = [];
    reviewSummary = null;
    aiSummary = null;
    reviewProgressText = `0 von ${mainline.length} Zügen werden ausgewertet …`;
    render();

    const evals = new Array(mainline.length + 1).fill(null);
    const candidatesByPly = new Array(mainline.length).fill([]);
    const startFen = tree.nodes.get(0).fen;
    const movesSan = [];

    try {
      // Evaluate start position once
      const startRes = await engine.analyze(startFen, { depth: 2, timeMs: 320 });
      if (runId !== reviewRunId) return;
      evals[0] = startRes.bestMove ? { cp: startRes.bestMove.scoreCp, mate: startRes.bestMove.mate } : { cp: 0, mate: null };
      candidatesByPly[0] = startRes.candidates ?? [];
      tree.nodes.get(0).engineEvaluation = { cp: evals[0].cp, perspective: "white", mate: evals[0].mate };
      tree.nodes.get(0).engineCandidates = startRes.candidates ?? [];

      const scratch = new StandardGame(startFen);
      for (let i = 0; i < mainline.length; i++) {
        const node = mainline[i];
        const fenBefore = scratch.fen();
        const played = scratch.move(node.san);
        if (!played) break;
        const fenAfter = scratch.fen();
        const isCheckmate = scratch.status().reason === "checkmate";

        const progressNode = root.querySelector("[data-review-progress]");
        reviewProgressText = `Zug ${i + 1} von ${mainline.length} (${played.san}) wird ausgewertet …`;
        if (progressNode) progressNode.textContent = reviewProgressText;

        let afterRes = { bestMove: null, candidates: [], terminal: isCheckmate ? "checkmate" : null };
        if (!isCheckmate) {
          afterRes = await engine.analyze(fenAfter, { depth: 2, timeMs: 300 });
          if (runId !== reviewRunId) return;
        }
        const evalAfter = afterRes.bestMove
          ? { cp: afterRes.bestMove.scoreCp, mate: afterRes.bestMove.mate }
          : { cp: isCheckmate ? (played.color === "w" ? 30000 : -30000) : 0, mate: null };
        evals[i + 1] = evalAfter;
        if (i + 1 < mainline.length) candidatesByPly[i + 1] = afterRes.candidates ?? [];

        node.engineEvaluation = { cp: evalAfter.cp, perspective: "white", mate: evalAfter.mate };
        node.engineCandidates = afterRes.candidates ?? [];
        node.engineTerminal = afterRes.terminal ?? null;

        const review = classifyMove({
          fenBefore,
          move: played,
          evalBefore: evals[i],
          evalAfter,
          candidatesBefore: candidatesByPly[i],
          movesBefore: [...movesSan],
          isCheckmate,
        });
        review.ply = i + 1;
        review.nodeId = node.id;
        review.fenBefore = fenBefore;
        reviewByNodeId.set(node.id, review);
        reviewOrdered.push(review);
        movesSan.push(played.san);
      }

      reviewSummary = summarizeGameReview(reviewOrdered);
      reviewStatus = "ai";
      aiCommentsLoading = true;
      aiCommentsProgress = `KI kommentiert Züge 1–${Math.min(8, reviewOrdered.length)} von ${reviewOrdered.length} …`;
      reviewProgressText = "KI-Coach erstellt ehrliche Kommentare zu jedem Zug …";
      // Always start walkthrough right at Zug 1 (beginning of the game)
      if (reviewOrdered.length) {
        tree.go(reviewOrdered[0].nodeId);
      }
      render();

      const summaryPromise = (async () => {
        try {
          const res = await fetch("/api/ai/review", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              result: tree.headers.Result || "Partie abgeschlossen",
              playerColor,
              summary: {
                accuracy: reviewSummary.accuracy,
                counts: reviewSummary.counts,
                totalMoves: reviewSummary.totalMoves,
              },
              keyMoments: reviewSummary.keyMoments.map((m) => ({
                ply: m.ply,
                color: m.color,
                playedSan: m.playedSan,
                label: m.label,
                symbol: m.symbol,
                bestMove: m.bestMove,
                missedMate: m.missedMate,
                evalBeforeCp: m.evalBeforeCp,
                evalAfterCp: m.evalAfterCp,
                isCheckmate: m.isCheckmate,
              })),
            }),
          });
          if (runId !== reviewRunId) return { ok: false };
          const payload = await res.json().catch(() => ({}));
          if (res.ok && payload?.summary) {
            aiSummary = payload;
            for (const exp of payload.moveExplanations ?? []) {
              const match = reviewOrdered.find((r) => r.ply === exp.ply);
              if (match && !match.aiEnhanced) {
                match.explanation = exp.explanation;
                match.headline = exp.headline;
                match.aiEnhanced = true;
              }
            }
            render();
            return { ok: true };
          }
          return { ok: false, message: payload?.message || "" };
        } catch {
          return { ok: false, message: "" };
        }
      })();

      const BATCH_SIZE = 8;
      const moveCommentsPromise = (async () => {
        let anyFailure = false;
        let lastErrorMessage = "";
        for (let start = 0; start < reviewOrdered.length; start += BATCH_SIZE) {
          if (runId !== reviewRunId) return { ok: false };
          const chunk = reviewOrdered.slice(start, start + BATCH_SIZE);
          const endNum = start + chunk.length;
          aiCommentsProgress = `KI kommentiert Züge ${start + 1}–${endNum} von ${reviewOrdered.length} …`;
          const progNode = root.querySelector("[data-review-progress]");
          if (progNode) progNode.textContent = aiCommentsProgress;
          try {
            const res = await fetch("/api/ai/review-moves", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                result: tree.headers.Result || "Partie abgeschlossen",
                playerColor,
                moves: chunk.map((m) => ({
                  ply: m.ply,
                  color: m.color,
                  playedSan: m.playedSan,
                  label: m.label,
                  symbol: m.symbol,
                  bestSan: m.bestMove?.san || "",
                  missedMate: m.missedMate,
                  evalBeforeCp: m.evalBeforeCp,
                  evalAfterCp: m.evalAfterCp,
                  isCheckmate: m.isCheckmate,
                  fenBefore: m.fenBefore,
                })),
              }),
            });
            if (runId !== reviewRunId) return { ok: false };
            const payload = await res.json().catch(() => ({}));
            if (res.ok && Array.isArray(payload?.comments)) {
              for (const c of payload.comments) {
                const match = reviewOrdered.find((r) => r.ply === c.ply);
                if (match) {
                  match.headline = c.headline || match.headline;
                  match.explanation = c.explanation || match.explanation;
                  match.tip = c.tip || match.tip || "";
                  match.aiEnhanced = true;
                }
              }
              render();
              if (start === 0) {
                const activeRev = reviewByNodeId.get(tree.cursor);
                if (activeRev?.aiEnhanced) maybeAutoSpeakMove(activeRev);
              }
            } else {
              anyFailure = true;
              lastErrorMessage = payload?.message || lastErrorMessage;
              if (res.status === 503) break;
            }
          } catch {
            anyFailure = true;
          }
        }
        return { ok: !anyFailure, message: lastErrorMessage };
      })();

      const [summaryResult, commentsResult] = await Promise.all([summaryPromise, moveCommentsPromise]);
      if (runId !== reviewRunId) return;

      aiCommentsLoading = false;
      aiCommentsProgress = "";
      reviewStatus = "done";
      reviewProgressText = "";
      if (!summaryResult.ok && !commentsResult.ok) {
        reviewAiNotice = commentsResult.message || summaryResult.message || "KI-Coach konnte nicht erreicht werden. Alle Engine-Bewertungen, Pfeile und Abzeichen stehen bereit.";
      } else if (!commentsResult.ok) {
        reviewAiNotice = commentsResult.message || "Einzelne KI-Zugkommentare konnten nicht geladen werden. Du kannst jeden Zug direkt nachladen.";
      } else {
        reviewAiNotice = "";
      }
      render();
    } catch (error) {
      if (runId !== reviewRunId || error?.name === "AbortError") return;
      aiCommentsLoading = false;
      aiCommentsProgress = "";
      reviewStatus = "error";
      reviewError = error?.message || "Partieanalyse fehlgeschlagen.";
      render();
    }
  }

  async function explainCurrentMoveWithAi(review, { silent = false } = {}) {
    if (!review) return;
    if (!silent) {
      activeAiMoveExplain = { nodeId: review.nodeId, loading: true, data: null, error: "" };
      render();
    }
    try {
      const res = await fetch("/api/ai/explain-move", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fenBefore: review.fenBefore,
          playedSan: review.playedSan,
          bestSan: review.bestMove?.san || "",
          label: review.label,
          missedMate: review.missedMate,
          evalBeforeCp: review.evalBeforeCp,
          evalAfterCp: review.evalAfterCp,
          color: review.color,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!silent) {
          activeAiMoveExplain = { nodeId: review.nodeId, loading: false, data: null, error: payload?.message || "KI-Erklärung derzeit nicht verfügbar." };
        }
      } else {
        review.explanation = payload.explanation || review.explanation;
        review.headline = payload.headline || review.headline;
        review.tip = payload.tip || review.tip || "";
        review.aiEnhanced = true;
        if (tree.cursor === review.nodeId) {
          activeAiMoveExplain = { nodeId: review.nodeId, loading: false, data: payload, error: "" };
        }
      }
    } catch {
      if (!silent) {
        activeAiMoveExplain = { nodeId: review.nodeId, loading: false, data: null, error: "KI-Dienst konnte nicht erreicht werden." };
      }
    }
    render();
  }

  function showAlternativeLine(review) {
    if (!review?.bestMove || review.nodeId === undefined) return;
    const node = tree.nodes.get(review.nodeId);
    if (!node || node.parent === null) return;
    tree.go(node.parent);
    tree.move({ from: review.bestMove.from, to: review.bestMove.to, ...(review.bestMove.promotion ? { promotion: review.bestMove.promotion } : {}) });
    message = `Alternative ${review.bestMove.san} als Nebenvariante geöffnet.`;
    render();
  }

  function syncBoardVisuals(fen) {
    if (!board || !boardHost) return;
    board.setOrientation(flipped ? "b" : "w", false);
    board.setPosition(fen, false);
    board.removeMarkers();
    if (typeof board.removeArrows === "function") board.removeArrows();

    const currentReview = !editor ? reviewByNodeId.get(tree.cursor) : null;
    if (!editor) {
      if (currentReview?.from && currentReview?.to) {
        board.addMarker(MARKER_TYPE.square, currentReview.from);
        board.addMarker(MARKER_TYPE.square, currentReview.to);
      }
      for (const mark of tree.current.marks.split(",").filter(Boolean)) {
        board.addMarker(MARKER_TYPE.square, mark.slice(1));
      }
      if (typeof board.addArrow === "function") {
        if (currentReview) {
          const isError = ["blunder", "miss", "mistake", "inaccuracy"].includes(currentReview.key);
          if (isError && currentReview.from && currentReview.to) {
            board.addArrow(currentReview.key === "inaccuracy" ? ARROW_TYPE.warning : ARROW_TYPE.danger, currentReview.from, currentReview.to);
          }
          if (currentReview.bestMove?.from && currentReview.bestMove?.to) {
            board.addArrow(ARROW_TYPE.success, currentReview.bestMove.from, currentReview.bestMove.to);
          }
        } else if (tree.current.engineCandidates?.[0]) {
          const c = tree.current.engineCandidates[0];
          if (c.from && c.to) board.addArrow(ARROW_TYPE.success, c.from, c.to);
        }
      }
    }
    renderBoardBadge(boardHost, currentReview, flipped ? "b" : "w");

    if (evalBar) {
      const ev = currentReview
        ? { cp: currentReview.evalAfterCp, mate: currentReview.evalAfterMate }
        : tree.current.engineEvaluation
          ? { cp: tree.current.engineEvaluation.cp, mate: tree.current.engineEvaluation.mate }
          : { cp: 0, mate: null };
      updateEvalBar(evalBar, ev.cp, ev.mate, flipped);
    }
  }

  function mountPersistentBoard(container, fen) {
    if (board && boardHost === container && !editor) {
      syncBoardVisuals(fen);
      return;
    }
    destroyBoard();
    boardHost = container;
    try {
      board = new Chessboard(container, {
        position: fen,
        orientation: flipped ? "b" : "w",
        assetsUrl: "/vendor/cm-chessboard/assets/",
        style: { cssClass: "karo", animationDuration: 0 },
        extensions: [
          { class: Markers, props: { autoMarkers: null } },
          { class: Arrows },
        ],
      });
      if (!editor) {
        board.enableMoveInput((event) => {
          if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return tree.game().moves(event.squareFrom).length > 0;
          if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
            const candidate = tree.game().moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
            if (candidate) queueMicrotask(() => move(candidate.san));
            return false;
          }
          return true;
        });
      }
      syncBoardVisuals(fen);
    } catch {
      destroyBoard();
      container.replaceChildren(el("p", "Brett nicht verfügbar. Verwende die Zug- oder Feldauswahl."));
    }
  }

  // Persistent DOM scaffolding so the chessboard SVG stays alive without flicker
  const statusEl = el("p", "", "learning-feedback");
  statusEl.setAttribute("role", "status");
  const workspace = el("div", "", "learning-workspace analysis-workspace");
  const boardStage = el("div", "", "karo-analysis-stage");
  evalBar = createEvalBar(doc);
  const boardNode = el("div", "", "learning-board");
  boardStage.append(evalBar.root, boardNode);
  const sidePanel = el("div", "", "analysis-controls karo-review-side");
  workspace.append(boardStage, sidePanel);

  const secondaryStack = el("div", "", "karo-analysis-secondary");
  root.replaceChildren(statusEl, workspace, secondaryStack);

  const unsubscribeSpeaker = sharedCoachSpeaker.subscribe((state) => {
    syncCoachBubbleSpeaking(sidePanel, state);
  });

  const makeSpeakToggle = (clipId, spokenText) => () => {
    if (sharedCoachSpeaker.isActive(clipId)) {
      sharedCoachSpeaker.stop(doc.defaultView);
      return;
    }
    void sharedCoachSpeaker.speak(spokenText, {
      clipId,
      voice: preferences?.coachVoice || "Charon",
      win: doc.defaultView,
      onStatus: (note) => {
        voiceNotes.set(clipId, note);
        const noteEl = sidePanel.querySelector(`[data-coach-voice-note="${clipId}"]`);
        if (noteEl) { noteEl.textContent = note; noteEl.hidden = !note; }
      },
    });
  };

  function render() {
    statusEl.textContent = message;
    const fen = editor ? editorFen(editor) : tree.current.fen;
    const currentReview = !editor ? reviewByNodeId.get(tree.cursor) : null;
    const mainline = getMainlineNodes(tree);

    // Mount or update board cleanly (editor mode needs clickable square overlay so recreate on mode toggle)
    if (editor) {
      destroyBoard();
      boardNode.replaceChildren();
      evalBar.root.hidden = true;
      mountPersistentBoard(boardNode, fen);
    } else {
      evalBar.root.hidden = false;
      if (!board) mountPersistentBoard(boardNode, fen);
      else syncBoardVisuals(fen);
    }

    sidePanel.replaceChildren();
    secondaryStack.replaceChildren();

    if (!editor) {
      // Compact navigation strip
      const navRow = el("div", "", "karo-nav-strip");
      const firstBtn = button("|<", () => go(0), "button button-secondary karo-nav-btn");
      firstBtn.setAttribute("aria-label", "Zum Anfang");
      const prevBtn = button("<", () => { if (tree.current.parent !== null) go(tree.current.parent); }, "button button-secondary karo-nav-btn");
      prevBtn.setAttribute("aria-label", "Zurück");
      const nextBtn = button(">", () => { if (tree.current.children.length) go(tree.current.children[0]); }, "button button-secondary karo-nav-btn");
      nextBtn.setAttribute("aria-label", "Vorwärts");
      const lastBtn = button(">|", () => {
        const last = mainline.at(-1);
        if (last) go(last.id);
      }, "button button-secondary karo-nav-btn");
      lastBtn.setAttribute("aria-label", "Zum Ende");
      const flipBtn = button("Brett drehen", () => { flipped = !flipped; syncBoardVisuals(fen); });
      navRow.append(firstBtn, prevBtn, nextBtn, lastBtn, flipBtn);
      sidePanel.append(navRow);

      // Primary Game Review trigger & progress
      const reviewCard = el("section", "", "karo-review-card");
      const reviewHead = el("div", "", "karo-review-head");
      reviewHead.append(el("h2", "KI-Partieanalyse"));
      const reviewBtn = button(
        reviewStatus === "running" || reviewStatus === "ai" ? "Analyse läuft …" : "Partie analysieren",
        () => { void runFullGameReview(); },
        "button button-primary",
      );
      reviewBtn.disabled = reviewStatus === "running" || reviewStatus === "ai" || !mainline.length;
      reviewHead.append(reviewBtn);
      reviewCard.append(reviewHead);

      if (reviewStatus === "running" || reviewStatus === "ai") {
        const prog = el("p", aiCommentsProgress || reviewProgressText, "small karo-review-progress");
        prog.dataset.reviewProgress = "true";
        prog.setAttribute("role", "status");
        prog.setAttribute("aria-live", "polite");
        const stopBtn = button("Abbrechen", () => { cancelAll(); render(); });
        reviewCard.append(prog, stopBtn);
      } else if (reviewStatus === "error") {
        reviewCard.append(el("p", reviewError, "small karo-review-error"));
      } else if (reviewStatus === "cancelled") {
        reviewCard.append(el("p", "Analyse abgebrochen.", "small muted"));
      }

      if (reviewAiNotice) {
        reviewCard.append(el("p", reviewAiNotice, "small karo-ai-notice"));
      }

      // Move explanation card (Coach avatar + speech bubble for every single move from Zug 1)
      if (currentReview) {
        const meta = MOVE_CLASSES[currentReview.key];
        const clipId = `analysis-move-${currentReview.nodeId}`;
        const coachCard = el("div", "", `karo-move-explain is-coach-wrap is-${meta.tone}`);
        const badge = createInlineMoveBadge(doc, currentReview);
        const evalDelta = el("span", `${formatEval(currentReview.evalBeforeCp, currentReview.evalBeforeMate)} → ${formatEval(currentReview.evalAfterCp, currentReview.evalAfterMate)}`, "karo-eval-delta");
        const callout = currentReview.missedMate
          ? el("p", `Matt in ${currentReview.missedMate} verpasst – stärker war ${currentReview.bestMove?.san ?? "eine andere Fortsetzung"}.`, "karo-mate-callout")
          : null;

        const extraNodes = [];
        const moveTip = currentReview.tip || (activeAiMoveExplain?.nodeId === currentReview.nodeId ? activeAiMoveExplain.data?.tip : "");
        if (moveTip) {
          extraNodes.push(el("p", `Tipp: ${moveTip}`, "karo-coach-tip"));
        }
        if (!currentReview.aiEnhanced && aiCommentsLoading) {
          extraNodes.push(el("p", "Ehrlicher KI-Kommentar für diesen Zug wird gerade geladen …", "small muted"));
        }

        const explainActions = el("div", "", "chess-actions");
        if (currentReview.bestMove && currentReview.bestMove.san !== currentReview.playedSan) {
          explainActions.append(button(`Alternative ansehen (${currentReview.bestMove.san})`, () => showAlternativeLine(currentReview), "button button-secondary"));
        }
        if (!currentReview.aiEnhanced && !aiCommentsLoading) {
          const isLoading = activeAiMoveExplain?.nodeId === currentReview.nodeId && activeAiMoveExplain.loading;
          const aiBtn = button(isLoading ? "Frage Coach …" : "Von KI erklären lassen", () => { void explainCurrentMoveWithAi(currentReview); });
          aiBtn.disabled = isLoading;
          explainActions.append(aiBtn);
        }
        if (explainActions.children.length) extraNodes.push(explainActions);
        if (activeAiMoveExplain?.nodeId === currentReview.nodeId && activeAiMoveExplain.error) {
          extraNodes.push(el("p", activeAiMoveExplain.error, "small karo-review-error"));
        }

        // Step-through walkthrough bar right inside the Coach speech bubble (Zug 1 .. N)
        const totalAnalyzed = reviewOrdered.length;
        if (totalAnalyzed > 0) {
          const stepRow = el("div", "", "karo-coach-step-row");
          stepRow.append(el("span", `Zug ${currentReview.ply} / ${totalAnalyzed}`, "karo-coach-step-count"));
          const stepPrev = button("< Zurück", () => {
            if (currentReview.ply <= 1) go(0);
            else goPly(currentReview.ply - 1);
          }, "button button-secondary karo-coach-step-btn");
          const stepNext = button(currentReview.ply >= totalAnalyzed ? "Ende erreicht" : "Nächster Zug >", () => {
            if (currentReview.ply < totalAnalyzed) goPly(currentReview.ply + 1);
          }, "button button-primary karo-coach-step-btn");
          stepNext.disabled = currentReview.ply >= totalAnalyzed;
          stepRow.append(stepPrev, stepNext);
          extraNodes.push(stepRow);
        }

        const spokenMove = spokenTextForMove(currentReview);

        coachCard.append(
          createCoachBubble(doc, {
            clipId,
            tone: meta.tone,
            badge,
            headline: `${currentReview.playedSan} · ${currentReview.headline || meta.label}`,
            metaNode: evalDelta,
            callout,
            lines: [currentReview.explanation],
            extraNodes,
            voiceNote: voiceNotes.get(clipId) || "",
            isSpeaking: sharedCoachSpeaker.isActive(clipId),
            isLoading: sharedCoachSpeaker.isLoading(clipId),
            onToggleSpeak: makeSpeakToggle(clipId, spokenMove),
            ariaLabel: `Erklärung zu ${currentReview.playedSan} vorlesen`,
          }),
        );
        reviewCard.append(coachCard);
      } else if (reviewOrdered.length > 0 && tree.cursor === 0) {
        const startRow = el("div", "", "karo-coach-step-row");
        startRow.append(el("span", `Start · 0 / ${reviewOrdered.length}`, "karo-coach-step-count"));
        startRow.append(button("Zug 1 ansehen >", () => goPly(1), "button button-primary karo-coach-step-btn"));
        const welcomeCard = el("div", "", "karo-move-explain is-coach-wrap");
        welcomeCard.append(
          createCoachBubble(doc, {
            clipId: "analysis-start",
            headline: "Von Anfang an durchgehen",
            lines: ["Klicke dich Zug für Zug vom ersten Zug bis zum Ende durch. Ich kommentiere jeden einzelnen Zug ehrlich, direkt und mit konkreten Verbesserungen."],
            extraNodes: [startRow],
            onToggleSpeak: makeSpeakToggle("analysis-start", "Klicke dich Zug für Zug vom ersten Zug bis zum Ende durch. Ich kommentiere jeden einzelnen Zug ehrlich, direkt und mit konkreten Verbesserungen."),
            isSpeaking: sharedCoachSpeaker.isActive("analysis-start"),
            isLoading: sharedCoachSpeaker.isLoading("analysis-start"),
            voiceNote: voiceNotes.get("analysis-start") || "",
          }),
        );
        reviewCard.append(welcomeCard);
      } else if (!reviewSummary) {
        reviewCard.append(el("p", "Lade eine Partie oder ziehe auf dem Brett und klicke auf „Partie analysieren“, um jeden Zug von Anfang an mit ehrlichen Coach-Kommentaren durchzugehen.", "small muted"));
      }

      // Game summary (Accuracy, AI overall review, category counts, key moments)
      if (reviewSummary) {
        const accRow = el("div", "", "karo-accuracy-grid");
        const whiteBox = el("div", "", "karo-accuracy-cell");
        whiteBox.append(el("span", "Weiß", "small muted"), el("strong", `${reviewSummary.accuracy.w.toFixed(1).replace(".", ",")} %`));
        const blackBox = el("div", "", "karo-accuracy-cell");
        blackBox.append(el("span", "Schwarz", "small muted"), el("strong", `${reviewSummary.accuracy.b.toFixed(1).replace(".", ",")} %`));
        accRow.append(whiteBox, blackBox);
        reviewCard.append(accRow);

        if (aiSummary?.summary) {
          const clipId = "analysis-summary";
          const summaryBox = el("div", "", "karo-ai-summary is-coach-wrap");
          const spokenSummary = [
            aiSummary.summary,
            aiSummary.whiteTip ? `Tipp für Weiß: ${aiSummary.whiteTip}` : "",
            aiSummary.blackTip ? `Tipp für Schwarz: ${aiSummary.blackTip}` : "",
          ].filter(Boolean).join(" ");
          summaryBox.append(
            createCoachBubble(doc, {
              clipId,
              headline: "Karo-Coach Fazit",
              lines: [
                aiSummary.summary,
                aiSummary.whiteTip ? { text: `Weiß: ${aiSummary.whiteTip}`, small: true, muted: true } : null,
                aiSummary.blackTip ? { text: `Schwarz: ${aiSummary.blackTip}`, small: true, muted: true } : null,
              ].filter(Boolean),
              voiceNote: voiceNotes.get(clipId) || "",
              isSpeaking: sharedCoachSpeaker.isActive(clipId),
              isLoading: sharedCoachSpeaker.isLoading(clipId),
              onToggleSpeak: makeSpeakToggle(clipId, spokenSummary),
              ariaLabel: "Karo-Coach Fazit vorlesen",
            }),
          );
          reviewCard.append(summaryBox);
        }

        const countsGrid = el("div", "", "karo-class-counts");
        for (const key of MOVE_CLASS_ORDER) {
          const wCount = reviewSummary.counts.w[key] ?? 0;
          const bCount = reviewSummary.counts.b[key] ?? 0;
          if (!wCount && !bCount) continue;
          const meta = MOVE_CLASSES[key];
          const row = el("div", "", "karo-class-row");
          const sym = el("span", meta.symbol, `karo-move-badge is-${meta.tone}`);
          row.append(sym, el("span", meta.label, "karo-class-name"), el("span", `${wCount} / ${bCount}`, "karo-class-nums"));
          countsGrid.append(row);
        }
        reviewCard.append(countsGrid);

        if (reviewSummary.keyMoments.length) {
          const kmWrap = el("div", "", "karo-key-moments");
          kmWrap.append(el("h3", "Schlüsselmomente"));
          const kmList = el("div", "", "karo-key-moments-list");
          for (const km of reviewSummary.keyMoments) {
            const meta = MOVE_CLASSES[km.key];
            const moveNo = Math.floor((km.ply - 1) / 2) + 1;
            const btn = button(
              `${moveNo}.${km.color === "b" ? "…" : ""} ${km.playedSan} · ${meta.label}${km.missedMate ? ` (M${km.missedMate})` : ""}`,
              () => go(km.nodeId),
              `karo-km-btn is-${meta.tone}${tree.cursor === km.nodeId ? " is-active" : ""}`,
            );
            kmList.append(btn);
          }
          kmWrap.append(kmList);
          reviewCard.append(kmWrap);
        }
      }

      sidePanel.append(reviewCard);

      // Move strip / classified move list
      if (mainline.length) {
        const moveListPanel = el("section", "", "karo-review-moves");
        moveListPanel.append(el("h3", "Zugliste"));
        const ol = el("ol", "", "karo-review-movelist");
        for (let i = 0; i < mainline.length; i += 2) {
          const wNode = mainline[i];
          const bNode = mainline[i + 1];
          const li = el("li", "", "karo-review-pair");
          li.append(el("span", `${Math.floor(i / 2) + 1}.`, "karo-pair-num"));
          const makeCell = (node) => {
            const rev = reviewByNodeId.get(node.id);
            const btn = el("button", "", `karo-pair-move${tree.cursor === node.id ? " is-current" : ""}`);
            btn.type = "button";
            btn.onclick = () => go(node.id);
            btn.append(el("span", node.san));
            if (rev) {
              const b = createInlineMoveBadge(doc, rev);
              if (b) btn.append(" ", b);
            }
            return btn;
          };
          li.append(makeCell(wNode));
          if (bNode) li.append(makeCell(bNode));
          ol.append(li);
        }
        moveListPanel.append(ol);
        sidePanel.append(moveListPanel);
      }

      // Utility controls preserving existing buttons
      const utilRow = el("div", "", "chess-actions");
      utilRow.append(
        button("Zurück", () => { if (tree.current.parent !== null) go(tree.current.parent); }),
        button("Vorwärts", () => { if (tree.current.children.length) go(tree.current.children[0]); }),
        button("Stellung bearbeiten", () => { editor = fenEditor(fen); render(); }),
        button("Leeres Brett", () => { editor = fenEditor("8/8/8/8/8/8/8/8 w - - 0 1"); render(); }),
      );
      sidePanel.append(utilRow);

      // Accessible keyboard move input
      const moveForm = el("form", "", "learning-move-form");
      const movesSel = select(tree.game().moves().map((m) => [m.san, m.san]), "");
      moveForm.append(field("Zug auswählen", movesSel));
      const send = el("button", "Zug ausführen", "button button-primary");
      send.type = "submit";
      moveForm.append(send);
      moveForm.onsubmit = (e) => { e.preventDefault(); move(movesSel.value); };
      sidePanel.append(moveForm);
    } else {
      // Position Editor (preserved verbatim for browser verification)
      const piece = select([["", "Entfernen"], ...[..."KQRBNPkqrbnp"].map((p) => [p, p])], "K");
      const square = select([..."abcdefgh"].flatMap((f) => [..."12345678"].map((r) => [f + r, f + r])), "e1");
      const place = (sq) => { if (piece.value) editor.squares[sq] = piece.value; else delete editor.squares[sq]; render(); };
      const source = select([["", "Kein Ausgangsfeld"], ...[..."abcdefgh"].flatMap((f) => [..."12345678"].map((r) => [f + r, f + r]))], "");
      sidePanel.append(
        button("Brett drehen", () => { flipped = !flipped; render(); }),
        field("Figur (Großbuchstaben = Weiß)", piece),
        field("Feld", square),
        button("Feld bearbeiten", () => place(square.value)),
        field("Figur von Feld verschieben", source),
        button("Von dort auf Feld verschieben", () => {
          if (source.value && editor.squares[source.value] && source.value !== square.value) {
            editor.squares[square.value] = editor.squares[source.value];
            delete editor.squares[source.value];
            render();
          }
        }),
      );
      const turn = select([["w", "Weiß"], ["b", "Schwarz"]], editor.turn);
      const castle = input(editor.castle);
      const ep = input(editor.ep);
      turn.onchange = () => { editor.turn = turn.value; };
      castle.oninput = () => { editor.castle = castle.value || "-"; };
      ep.oninput = () => { editor.ep = ep.value || "-"; };
      sidePanel.append(
        field("Seite am Zug", turn),
        field("Rochaderechte (KQkq oder -)", castle),
        field("En passant (Feld oder -)", ep),
        button("Stellung übernehmen", () => {
          try {
            tree = new AnalysisTree(editorFen(editor));
            resetReview();
            clearEngineState();
            editor = null;
            message = "Stellung übernommen.";
            render();
          } catch {
            message = "Ungültige Stellung. Prüfe Könige, Bauern und FEN-Felder.";
            render();
          }
        }),
        button("Bearbeitung abbrechen", () => { editor = null; render(); }),
      );
      boardNode.onclick = (e) => {
        const sq = e.target.closest("[data-square]")?.getAttribute("data-square");
        if (sq) place(sq);
      };
    }

    // Eval Graph section
    const graphCard = el("section", "", "route-card analysis-panel");
    graphCard.append(el("h2", "Bewertungsverlauf"));
    if (reviewOrdered.length) {
      graphCard.append(renderEvalGraph(doc, reviewOrdered, currentReview?.ply ?? 0, goPly));
    } else {
      graphCard.append(el("p", "Eigenentwicklung · Suchwerte sind Näherungen und werden mit „Partie analysieren“ über die ganze Partie berechnet.", "small muted"));
      const path = [tree.nodes.get(0), ...tree.path()];
      const values = path.filter((n) => n.engineEvaluation?.cp !== undefined || n.evaluation !== null);
      if (values.length) {
        const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 300 100");
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Bewertungen entlang der Variante");
        const line = doc.createElementNS(svg.namespaceURI, "polyline");
        line.setAttribute("points", values.map((n) => `${path.indexOf(n) * 280 / Math.max(1, path.length - 1) + 10},${50 - Math.max(-20, Math.min(20, (n.engineEvaluation?.cp ?? n.evaluation * 100) / 100)) * 2}`).join(" "));
        line.setAttribute("stroke", "currentColor");
        line.setAttribute("fill", "none");
        line.setAttribute("stroke-width", "3");
        svg.append(line);
        graphCard.append(svg);
      }
    }
    secondaryStack.append(graphCard);

    // Local position search panel
    if (!editor) {
      const enginePanel = el("section", "", "route-card analysis-engine-panel");
      enginePanel.append(el("h2", localSearchInfo.name), el("p", "Eigenentwicklung für schnelle Kandidatenzüge und Mattprüfung.", "small muted"));
      const depth = select([["1", "Tiefe 1"], ["2", "Tiefe 2"], ["3", "Tiefe 3"], ["4", "Tiefe 4"], ["5", "Tiefe 5"]], "3");
      const time = select([["300", "300 ms"], ["700", "700 ms"], ["1500", "1,5 s"], ["3000", "3 s"]], "1500");
      const progress = el("p", engineStatus === "running" ? "Analyse läuft …" : engineStatus === "error" ? `Fehler: ${engineError}` : engineStatus === "cancelled" ? "Analyse abgebrochen." : "Bereit", "small");
      progress.dataset.engineProgress = "true";
      progress.setAttribute("role", "status");
      progress.setAttribute("aria-live", "polite");
      enginePanel.append(
        field("Suchtiefe", depth),
        field("Zeitlimit", time),
        progress,
        button("Jetzt analysieren", () => startPositionAnalysis(Number(depth.value), Number(time.value))),
        button("Analyse abbrechen", () => { engine.stop(); engineStatus = "cancelled"; progress.textContent = "Analyse abgebrochen."; }),
      );
      const result = tree.current.engineEvaluation;
      if (tree.current.engineTerminal) enginePanel.append(el("p", tree.current.engineTerminal === "checkmate" ? "Schachmatt · keine Kandidatenzüge" : "Remisstellung · keine Kandidatenzüge", "engine-score"));
      if (result) {
        const mate = result.mate !== null && result.mate !== undefined && result.mate !== 0;
        enginePanel.append(el("p", mate ? `Matt in ${Math.abs(result.mate)} · ${result.mate > 0 ? "Weiß setzt matt" : "Schwarz setzt matt"}` : `Bewertung: ${formatEval(result.cp, null)} aus Sicht Weiß`, "engine-score"));
        const candidates = el("ol", "", "engine-candidates");
        for (const candidate of tree.current.engineCandidates) {
          const item = el("li");
          const score = candidate.mate !== null ? `Matt ${Math.abs(candidate.mate)}` : formatEval(candidate.scoreCp, null);
          item.append(button(`${candidate.san} · ${score}`, () => move(candidate.san)));
          candidates.append(item);
        }
        enginePanel.append(candidates);
      }
      secondaryStack.append(enginePanel);
    }

    // Position & FEN
    const position = el("section", "", "route-card analysis-panel");
    position.append(el("h2", "Stellung und FEN"));
    const fenInput = input(fen);
    position.append(
      field("FEN", fenInput),
      button("FEN laden", () => {
        try {
          tree = new AnalysisTree(fenInput.value.trim());
          resetReview();
          clearEngineState();
          editor = null;
          message = "FEN geladen.";
          render();
        } catch { showError(new Error("Ungültige FEN.")); }
      }),
      button("FEN kopierbereit anzeigen", () => { fenInput.focus(); fenInput.select(); }),
    );
    secondaryStack.append(position);

    // Variants
    const variants = el("section", "", "route-card analysis-panel");
    variants.append(el("h2", "Varianten"));
    const list = el("div", "", "analysis-tree");
    const walk = (id, depth) => {
      const n = tree.nodes.get(id);
      const row = el("div", "", "analysis-node");
      row.style.paddingInlineStart = `${Math.min(depth, 12) * 10}px`;
      const label = id === 0 ? "Ausgangsstellung" : `${n.name ? n.name + " · " : ""}${n.san}${tree.nodes.get(n.parent).children[0] === id ? " · Hauptvariante" : " · Nebenvariante"}`;
      const b = button(label, () => go(id));
      b.setAttribute("aria-current", String(tree.cursor === id));
      row.append(b);
      list.append(row);
      for (const child of n.children) walk(child, depth + 1);
    };
    walk(0, 0);
    variants.append(list);
    const comment = el("textarea"); comment.value = tree.current.comment;
    const name = input(tree.current.name ?? "");
    const marks = input(tree.current.marks);
    const evaluation = input(tree.current.evaluation ?? "");
    evaluation.type = "number"; evaluation.step = "0.1"; evaluation.min = "-20"; evaluation.max = "20";
    variants.append(
      field("Variantenname", name),
      field("Kommentar zur Stellung", comment),
      field("Markierte Felder (z. B. Ge4,Rd5)", marks),
      field("Manuelle Bewertung in Bauernwerten", evaluation),
      button("Anmerkungen speichern", () => {
        if (marks.value && !/^[GRYB][a-h][1-8](,[GRYB][a-h][1-8])*$/.test(marks.value)) return showError(new Error("Ungültige Feldmarkierung."));
        if (evaluation.value && !evaluation.checkValidity()) return showError(new Error("Bewertung muss zwischen -20 und 20 liegen."));
        Object.assign(tree.current, { name: name.value.slice(0, 100), comment: comment.value, marks: marks.value, evaluation: evaluation.value === "" ? null : Number(evaluation.value) });
        message = "Anmerkungen gespeichert.";
        render();
      }),
    );
    if (tree.cursor !== 0) {
      variants.append(
        button("Zur Hauptvariante machen", () => { tree.promote(tree.cursor); render(); }),
        button("Variante löschen", () => { tree.remove(tree.cursor); render(); }),
      );
    }
    secondaryStack.append(variants);

    // PGN Import / Export (preserves exact placeholder & button texts for tests)
    const io = el("section", "", "route-card analysis-panel");
    const text = el("textarea");
    text.placeholder = "PGN einfügen oder Export lesen";
    text.value = pgnDraft;
    text.oninput = () => { pgnDraft = text.value; };
    const file = el("input");
    file.type = "file";
    file.accept = ".pgn,text/plain";
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      if (f.size > MAX_PGN_BYTES) return showError(new Error("PGN überschreitet 1 MB."));
      try { pgnDraft = text.value = await f.text(); } catch { showError(new Error("Datei konnte nicht gelesen werden.")); }
    };
    io.append(
      el("h2", "PGN importieren und exportieren"),
      field("PGN-Datei bis 1 MB", file),
      field("PGN", text),
      button("PGN laden", () => {
        try {
          games = importPgn(text.value);
          gameIndex = 0;
          tree = games[0];
          resetReview();
          clearEngineState();
          editor = null;
          message = `${games.length} Partien geladen.`;
          render();
        } catch (e) { showError(e); }
      }),
      button("PGN exportieren", () => { pgnDraft = text.value = exportPgn(tree); text.focus(); text.select(); }),
    );
    if (games.length > 1) {
      const choice = select(games.map((g, i) => [String(i), `${i + 1}. ${g.headers.White ?? "Weiß"} – ${g.headers.Black ?? "Schwarz"}`]), String(gameIndex));
      choice.onchange = () => { gameIndex = Number(choice.value); tree = games[gameIndex]; resetReview(); clearEngineState(); editor = null; render(); };
      io.append(field("Partie auswählen", choice));
    }
    secondaryStack.append(io);
  }

  function loadPending() {
    const req = takeAnalysisRequest();
    if (!req?.pgn) return;
    try {
      games = importPgn(req.pgn);
      gameIndex = 0;
      tree = games[0];
      playerColor = req.playerColor === "b" ? "b" : "w";
      flipped = playerColor === "b";
      resetReview();
      clearEngineState();
      editor = null;
      pgnDraft = req.pgn;
      message = "Partie geladen.";
      render();
      if (req.autoReview) {
        queueMicrotask(() => { void runFullGameReview(); });
      }
    } catch (error) {
      showError(error);
    }
  }

  // Keyboard ArrowLeft / ArrowRight navigation inside analysis view
  doc.addEventListener("keydown", (event) => {
    const view = doc.querySelector("#view-analysis");
    if (!view || view.hidden || editor) return;
    const tag = event.target?.tagName?.toLowerCase();
    if (["input", "textarea", "select", "button"].includes(tag)) return;
    if (event.key === "ArrowLeft" && tree.current.parent !== null) {
      event.preventDefault();
      go(tree.current.parent);
    } else if (event.key === "ArrowRight" && tree.current.children.length) {
      event.preventDefault();
      go(tree.current.children[0]);
    }
  });

  doc.addEventListener("karo-preferences-changed", (event) => {
    preferences = event.detail;
  });
  doc.addEventListener("karo-analysis-import", loadPending);
  doc.defaultView.addEventListener("pagehide", () => { unsubscribeSpeaker(); sharedCoachSpeaker.stop(doc.defaultView); engine.dispose(); }, { once: true });
  render();
  loadPending();
}
