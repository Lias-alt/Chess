import { squareToPercent } from "./board-overlays.mjs";

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const PIECE_SYMBOLS = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const PIECE_ORDER = ["q", "r", "b", "n", "p"];
const FILES = "abcdefgh";
const SVG_NS = "http://www.w3.org/2000/svg";
let boardFinishId = 0;

/** Inject crisp procedural SVG surface patterns for all 4 Karo board themes. */
export function finishKaroBoard(container) {
  const svg = container.querySelector("svg.cm-chessboard");
  if (!svg || svg.classList.contains("karo-jade-board")) return;
  const id = `karo-tex-${++boardFinishId}`;
  const doc = container.ownerDocument;
  const add = (parent, tag, attrs = {}) => {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (parent) parent.append(node);
    return node;
  };
  const defs = add(null, "defs");

  const addWoodPattern = (name, c1, c2, grainDark, grainLight) => {
    const pat = add(defs, "pattern", {
      id: `${id}-${name}`, width: 120, height: 120, patternUnits: "userSpaceOnUse",
    });
    const grad = add(defs, "linearGradient", { id: `${id}-${name}-g`, x1: "0%", y1: "0%", x2: "100%", y2: "100%" });
    add(grad, "stop", { offset: "0%", "stop-color": c1 });
    add(grad, "stop", { offset: "100%", "stop-color": c2 });
    add(pat, "rect", { width: 120, height: 120, fill: `url(#${id}-${name}-g)` });
    // Subtle organic wood fibers running horizontally
    const strokes = [
      "M0 8 C34 4 68 12 120 7",
      "M0 19 C28 24 72 14 120 20",
      "M0 31 C40 27 84 36 120 30",
      "M0 44 C26 49 78 39 120 45",
      "M0 57 C42 52 80 61 120 56",
      "M0 70 C30 75 76 64 120 71",
      "M0 83 C44 79 86 88 120 82",
      "M0 97 C32 102 72 91 120 98",
      "M0 111 C38 107 82 115 120 110",
    ];
    strokes.forEach((d, i) => {
      add(pat, "path", {
        d, fill: "none",
        stroke: i % 2 === 0 ? grainDark : grainLight,
        "stroke-width": i % 3 === 0 ? "1.6" : "0.95",
        "stroke-opacity": i % 2 === 0 ? "0.26" : "0.18",
      });
    });
    // Soft broad plank tone bands
    add(pat, "rect", { x: 0, y: 12, width: 120, height: 18, fill: grainDark, opacity: "0.06" });
    add(pat, "rect", { x: 0, y: 60, width: 120, height: 22, fill: grainDark, opacity: "0.05" });
    add(pat, "rect", { x: 0, y: 92, width: 120, height: 14, fill: grainLight, opacity: "0.07" });
  };

  const addSlatePattern = (name, c1, c2, speckA, speckB) => {
    const pat = add(defs, "pattern", {
      id: `${id}-${name}`, width: 96, height: 96, patternUnits: "userSpaceOnUse",
    });
    const grad = add(defs, "linearGradient", { id: `${id}-${name}-g`, x1: "0%", y1: "0%", x2: "100%", y2: "100%" });
    add(grad, "stop", { offset: "0%", "stop-color": c1 });
    add(grad, "stop", { offset: "100%", "stop-color": c2 });
    add(pat, "rect", { width: 96, height: 96, fill: `url(#${id}-${name}-g)` });
    // Honed mineral cleavage lines
    add(pat, "path", { d: "M-8 28 L54 8 L104 22", fill: "none", stroke: speckA, "stroke-width": "1.1", "stroke-opacity": "0.14" });
    add(pat, "path", { d: "M-6 66 L42 54 L106 72", fill: "none", stroke: speckB, "stroke-width": "0.9", "stroke-opacity": "0.16" });
    add(pat, "path", { d: "M10 92 L62 78 L98 86", fill: "none", stroke: speckA, "stroke-width": "0.8", "stroke-opacity": "0.12" });
    // Fine micro-mineral flecks
    const pts = [[14, 18, 1.2], [38, 12, 0.8], [72, 26, 1.3], [24, 44, 0.9], [60, 40, 1.1], [86, 52, 0.8], [18, 76, 1.2], [50, 82, 0.9], [78, 70, 1.0]];
    for (const [cx, cy, r] of pts) {
      add(pat, "circle", { cx, cy, r, fill: speckA, opacity: "0.09" });
      add(pat, "circle", { cx: cx + 7, cy: (cy + 11) % 96, r: r * 0.8, fill: speckB, opacity: "0.08" });
    }
  };

  const addMarblePattern = (name, c1, c2, veinMain, veinAccent) => {
    const pat = add(defs, "pattern", {
      id: `${id}-${name}`, width: 140, height: 140, patternUnits: "userSpaceOnUse",
    });
    const grad = add(defs, "linearGradient", { id: `${id}-${name}-g`, x1: "0%", y1: "0%", x2: "100%", y2: "100%" });
    add(grad, "stop", { offset: "0%", "stop-color": c1 });
    add(grad, "stop", { offset: "100%", "stop-color": c2 });
    add(pat, "rect", { width: 140, height: 140, fill: `url(#${id}-${name}-g)` });
    // Flowing diagonal marble veins
    add(pat, "path", { d: "M-8 124 C28 96 58 102 88 64 C108 38 126 24 148 8", fill: "none", stroke: veinMain, "stroke-width": "2.4", "stroke-opacity": "0.14" });
    add(pat, "path", { d: "M-6 128 C28 98 60 106 90 66 C112 38 128 28 148 12", fill: "none", stroke: veinAccent, "stroke-width": "0.9", "stroke-opacity": "0.24" });
    add(pat, "path", { d: "M-12 52 C20 36 46 44 74 14 C88 2 98 -4 114 -8", fill: "none", stroke: veinMain, "stroke-width": "1.6", "stroke-opacity": "0.12" });
    add(pat, "path", { d: "M34 148 C56 124 88 126 116 96 C128 84 136 74 148 64", fill: "none", stroke: veinAccent, "stroke-width": "0.85", "stroke-opacity": "0.2" });
    // Soft cloudy mineral depth
    add(pat, "ellipse", { cx: 36, cy: 48, rx: 32, ry: 18, fill: veinMain, opacity: "0.05", transform: "rotate(-22 36 48)" });
    add(pat, "ellipse", { cx: 102, cy: 96, rx: 34, ry: 20, fill: veinMain, opacity: "0.045", transform: "rotate(-18 102 96)" });
  };

  addWoodPattern("walnut-light", "#e6d2b0", "#d4b789", "#9d794c", "#fff5e2");
  addWoodPattern("walnut-dark", "#8d613c", "#6c4627", "#3d2310", "#ba8d61");

  addSlatePattern("slate-light", "#cfd6db", "#b8c2ca", "#7b8a97", "#f4f7f9");
  addSlatePattern("slate-dark", "#526270", "#3d4a56", "#232c34", "#98a8b7");

  addMarblePattern("emerald-light", "#eae6da", "#d4cfc0", "#959d93", "#c8b382");
  addMarblePattern("emerald-dark", "#316755", "#1e473a", "#dce9e2", "#d8be82");

  svg.prepend(defs);
  for (const [theme, lFill, dFill] of [
    ["walnut", `url(#${id}-walnut-light)`, `url(#${id}-walnut-dark)`],
    ["slate", `url(#${id}-slate-light)`, `url(#${id}-slate-dark)`],
    ["emerald", `url(#${id}-emerald-light)`, `url(#${id}-emerald-dark)`],
    ["classic", "#eeeed2", "#769656"],
  ]) {
    svg.style.setProperty(`--karo-${theme}-light`, lFill);
    svg.style.setProperty(`--karo-${theme}-dark`, dFill);
  }
  svg.classList.add("karo-jade-board", "karo-styled-board");
}

/** Legacy export kept for backwards compatibility; boards now use clean refined frames per theme. */
export function createJadeFrame(doc) {
  const frame = doc.createElementNS(SVG_NS, "svg");
  frame.setAttribute("class", "karo-jade-ornaments");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("hidden", "");
  return frame;
}

/** Format chess clock ms cleanly (e.g. "4:59", or "0:08.4" when under 20 seconds). */
export function formatClockMs(ms) {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  if (safe === 0) return "0:00";
  if (safe < 20000) {
    const secs = Math.floor(safe / 1000);
    const tenths = Math.floor((safe % 1000) / 100);
    return `0:${String(secs).padStart(2, "0")}.${tenths}`;
  }
  const totalSec = Math.ceil(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** Compute captured glyphs + net material advantage for one side. */
export function materialSummary(history = [], forColor = "w") {
  const myCaps = [];
  let myScore = 0;
  let oppScore = 0;
  for (const m of history) {
    if (!m.captured) continue;
    const val = PIECE_VALUES[m.captured] ?? 0;
    if (m.color === forColor) {
      myCaps.push(m.captured);
      myScore += val;
    } else {
      oppScore += val;
    }
  }
  myCaps.sort((a, b) => PIECE_ORDER.indexOf(a) - PIECE_ORDER.indexOf(b));
  return {
    glyphs: myCaps.map((p) => PIECE_SYMBOLS[p] ?? "").join(""),
    advantage: myScore > oppScore ? myScore - oppScore : 0,
  };
}

/** Find the square of the king for the specified color ("w" | "b"). */
export function findKingSquare(rules, color) {
  if (!rules || typeof rules.piece !== "function") return null;
  for (let r = 1; r <= 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${r}`;
      const p = rules.piece(sq);
      if (p && p.type === "k" && p.color === color) return sq;
    }
  }
  return null;
}

/**
 * Compute pseudo-legal premove destination squares for a player's piece during the opponent's turn.
 * Matches Chess.com premove rules: allows recaptures on occupied squares and king castling destinations.
 */
export function computePremoveTargets(rules, fromSq, color) {
  if (!rules || !fromSq || !color) return [];
  const piece = rules.piece(fromSq);
  if (!piece || piece.color !== color) return [];
  const f0 = FILES.indexOf(fromSq[0]);
  const r0 = Number(fromSq[1]) - 1;
  if (f0 < 0 || r0 < 0 || r0 > 7) return [];
  const out = [];
  const push = (f, r) => {
    if (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const sq = `${FILES[f]}${r + 1}`;
      if (sq !== fromSq) out.push(sq);
    }
  };
  switch (piece.type) {
    case "p": {
      const dir = color === "w" ? 1 : -1;
      const startRank = color === "w" ? 1 : 6;
      push(f0, r0 + dir);
      if (r0 === startRank) push(f0, r0 + dir * 2);
      push(f0 - 1, r0 + dir);
      push(f0 + 1, r0 + dir);
      break;
    }
    case "n": {
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) {
        push(f0 + df, r0 + dr);
      }
      break;
    }
    case "b":
    case "r":
    case "q": {
      const dirs = [];
      if (piece.type === "b" || piece.type === "q") dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
      if (piece.type === "r" || piece.type === "q") dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
      for (const [df, dr] of dirs) {
        for (let step = 1; step < 8; step++) {
          const nf = f0 + df * step;
          const nr = r0 + dr * step;
          if (nf < 0 || nf > 7 || nr < 0 || nr > 7) break;
          push(nf, nr);
        }
      }
      break;
    }
    case "k": {
      for (const df of [-1, 0, 1]) {
        for (const dr of [-1, 0, 1]) {
          if (df || dr) push(f0 + df, r0 + dr);
        }
      }
      const homeRank = color === "w" ? 0 : 7;
      if (f0 === 4 && r0 === homeRank) {
        push(6, homeRank); // kingside castling
        push(2, homeRank); // queenside castling
      }
      break;
    }
    default:
      break;
  }
  return out;
}

/** Pure helper computing all visual FX markers for the current board position. */
export function projectPremoves(rules, queue) {
  const squares = new Map();
  const piece = square => squares.has(square) ? squares.get(square) : rules.piece(square);
  for (const { from, to, promotion } of queue) {
    const moving = piece(from);
    if (!moving) continue;
    squares.set(from, null);
    squares.set(to, moving.type === "p" && /^[a-h][18]$/.test(to)
      ? { ...moving, type: promotion || "q" } : moving);
    if (moving.type === "k" && from[0] === "e" && ["c", "g"].includes(to[0])) {
      const rookFrom = (to[0] === "g" ? "h" : "a") + from[1];
      const rookTo = (to[0] === "g" ? "f" : "d") + from[1];
      squares.set(rookTo, piece(rookFrom));
      squares.set(rookFrom, null);
    }
  }
  return { piece };
}

export function computeSquareFx(rules, status, selectedSquare = null, premove = null, premoveTargets = [], showLegalTargets = true) {
  const queue = Array.isArray(premove) ? premove : premove ? [premove] : [];
  const fx = {
    selectedSquare: selectedSquare || null,
    legalTargets: [],
    captureTargets: [],
    premoveFrom: queue[0]?.from || null,
    premoveTo: queue[0]?.to || null,
    premoveQueue: queue,
    premoveTargets: Array.isArray(premoveTargets) ? premoveTargets : [],
    kingCheckSq: null,
    mateLoserSq: null,
    mateWinnerSq: null,
    drawKingSqs: [],
  };
  if (!rules) return fx;

  if (showLegalTargets && selectedSquare && !status?.ended && !fx.premoveTargets.length) {
    const moves = rules.moves(selectedSquare) ?? [];
    const seen = new Set();
    for (const m of moves) {
      if (seen.has(m.to)) continue;
      seen.add(m.to);
      if (m.captured || (rules.piece(m.to) && rules.piece(m.to).color !== rules.piece(selectedSquare)?.color)) {
        fx.captureTargets.push(m.to);
      } else {
        fx.legalTargets.push(m.to);
      }
    }
  }

  if (status?.reason === "check" && status.turn) {
    fx.kingCheckSq = findKingSquare(rules, status.turn);
  } else if (status?.ended && status.reason !== "aborted") {
    const winner = status.winner || (status.reason === "checkmate" ? (status.turn === "w" ? "b" : "w") : null);
    if (winner) {
      const loser = winner === "w" ? "b" : "w";
      fx.mateWinnerSq = findKingSquare(rules, winner);
      fx.mateLoserSq = findKingSquare(rules, loser);
      if (status.reason === "checkmate") fx.kingCheckSq = fx.mateLoserSq;
    } else {
      const wk = findKingSquare(rules, "w");
      const bk = findKingSquare(rules, "b");
      if (wk) fx.drawKingSqs.push(wk);
      if (bk) fx.drawKingSqs.push(bk);
    }
  }
  return fx;
}

function getBoardBox(hostEl) {
  const boardSvg = hostEl.querySelector("svg.cm-chessboard");
  if (!boardSvg) return { left: 0, top: 0, width: 100, height: 100 };
  const innerBoard = boardSvg.querySelector("g.board");
  const hostRect = hostEl.getBoundingClientRect();
  if (!innerBoard || hostRect.width <= 0 || hostRect.height <= 0) {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
  const boardRect = innerBoard.getBoundingClientRect();
  if (boardRect.width <= 0 || boardRect.height <= 0) {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
  return {
    left: ((boardRect.left - hostRect.left) / hostRect.width) * 100,
    top: ((boardRect.top - hostRect.top) / hostRect.height) * 100,
    width: (boardRect.width / hostRect.width) * 100,
    height: (boardRect.height / hostRect.height) * 100,
  };
}

function sqStyle(el, coords, box) {
  el.style.left = `${box.left + (coords.left / 100) * box.width}%`;
  el.style.top = `${box.top + (coords.top / 100) * box.height}%`;
  el.style.width = `${box.width / 8}%`;
  el.style.height = `${box.height / 8}%`;
}

/**
 * Renders board FX overlays aligned directly to the inner cm-chessboard grid:
 * - Premove red/coral highlights, yellow selected square & glowing red check/mate square UNDER pieces
 * - Dark dots on empty legal squares, hollow rings on capture targets, subtle red dots for premove targets
 * - Checkmate tilted losing king (exact center rotation) + defeat emoji badge, winner king gold crown badge
 */
export function renderBoardFxLayer(hostEl, fx, orientation = "w") {
  if (!hostEl) return;
  const doc = hostEl.ownerDocument;
  const svgNs = "http://www.w3.org/2000/svg";
  let layer = hostEl.querySelector(".karo-fx-layer");
  if (!layer) {
    layer = doc.createElement("div");
    layer.className = "karo-fx-layer";
    layer.setAttribute("aria-hidden", "true");
    hostEl.style.position = "relative";
    hostEl.append(layer);
  }
  layer.replaceChildren();

  const boardSvg = hostEl.querySelector("svg.cm-chessboard");
  if (boardSvg) {
    boardSvg.querySelector(".karo-svg-fx-under")?.remove();
    boardSvg.querySelectorAll(".karo-king-tilted").forEach((node) => {
      node.classList.remove("karo-king-tilted");
      if (node.dataset.karoBaseTransform !== undefined) {
        if (node.dataset.karoBaseTransform) node.setAttribute("transform", node.dataset.karoBaseTransform);
        else node.removeAttribute("transform");
        delete node.dataset.karoBaseTransform;
      }
    });
  }

  if (!fx) return;
  const box = getBoardBox(hostEl);

  // Under-piece SVG highlights (premove coral squares, yellow selected square, red check/mate glow, draw gold tint)
  if (boardSvg && (fx.kingCheckSq || fx.selectedSquare || fx.premoveFrom || fx.premoveTo || fx.drawKingSqs?.length)) {
    const piecesGroup = boardSvg.querySelector("g.pieces");
    const boardGroup = boardSvg.querySelector("g.board");
    if (piecesGroup && boardGroup) {
      const under = doc.createElementNS(svgNs, "g");
      under.setAttribute("class", "karo-svg-fx-under");
      under.setAttribute("pointer-events", "none");

      const addSqFill = (sq, fill, opacity, cls) => {
        if (!sq) return;
        const sqRect = boardGroup.querySelector(`rect[data-square="${sq}"]`);
        if (!sqRect) return;
        const rect = doc.createElementNS(svgNs, "rect");
        rect.setAttribute("x", sqRect.getAttribute("x"));
        rect.setAttribute("y", sqRect.getAttribute("y"));
        rect.setAttribute("width", sqRect.getAttribute("width"));
        rect.setAttribute("height", sqRect.getAttribute("height"));
        rect.setAttribute("fill", fill);
        rect.setAttribute("fill-opacity", String(opacity));
        rect.setAttribute("class", cls);
        under.append(rect);
      };

      const origins = new Set(fx.premoveQueue.map(move => move.from));
      const destinations = new Set(fx.premoveQueue.map(move => move.to));
      for (const square of origins) {
        if (!destinations.has(square)) addSqFill(square, "#eb6150", 0.48, "karo-svg-premove");
      }
      for (const square of destinations) addSqFill(square, "#eb6150", 0.60, "karo-svg-premove");

      if (fx.kingCheckSq) {
        const sqRect = boardGroup.querySelector(`rect[data-square="${fx.kingCheckSq}"]`);
        if (sqRect) {
          let defs = boardSvg.querySelector("defs");
          if (!defs) {
            defs = doc.createElementNS(svgNs, "defs");
            boardSvg.prepend(defs);
          }
          const gradId = fx.mateLoserSq ? "karo-mate-glow" : "karo-check-glow";
          if (!defs.querySelector(`#${gradId}`)) {
            const grad = doc.createElementNS(svgNs, "radialGradient");
            grad.setAttribute("id", gradId);
            grad.setAttribute("cx", "50%");
            grad.setAttribute("cy", "50%");
            grad.setAttribute("r", "54%");
            const stops = fx.mateLoserSq
              ? [["0%", "#ff3b30", "1"], ["62%", "#d62828", "0.9"], ["100%", "#9e1b18", "0.18"]]
              : [["0%", "#ff453a", "0.96"], ["60%", "#d62828", "0.78"], ["100%", "#9e1b18", "0"]];
            for (const [offset, color, op] of stops) {
              const s = doc.createElementNS(svgNs, "stop");
              s.setAttribute("offset", offset);
              s.setAttribute("stop-color", color);
              s.setAttribute("stop-opacity", op);
              grad.append(s);
            }
            defs.append(grad);
          }
          const rect = doc.createElementNS(svgNs, "rect");
          rect.setAttribute("x", sqRect.getAttribute("x"));
          rect.setAttribute("y", sqRect.getAttribute("y"));
          rect.setAttribute("width", sqRect.getAttribute("width"));
          rect.setAttribute("height", sqRect.getAttribute("height"));
          rect.setAttribute("fill", `url(#${gradId})`);
          rect.setAttribute("class", fx.mateLoserSq ? "karo-svg-check is-mate" : "karo-svg-check");
          under.append(rect);
        }
      }

      if (fx.selectedSquare) {
        addSqFill(
          fx.selectedSquare,
          fx.premoveTargets?.length ? "#eb6150" : "#f7ec74",
          fx.premoveTargets?.length ? 0.56 : 0.52,
          fx.premoveTargets?.length ? "karo-svg-premove-sel" : "karo-svg-selected",
        );
      }

      if (fx.drawKingSqs?.length) {
        for (const sq of fx.drawKingSqs) {
          addSqFill(sq, "#e6a64c", 0.34, "karo-svg-draw");
        }
      }

      piecesGroup.before(under);
    }
  }

  const addBox = (sq, cls, content = "") => {
    const coords = squareToPercent(sq, orientation);
    if (!coords) return null;
    const node = doc.createElement("div");
    node.className = cls;
    if (content) node.textContent = content;
    sqStyle(node, coords, box);
    layer.append(node);
    return node;
  };

  for (const sq of fx.legalTargets || []) {
    addBox(sq, "karo-fx-dot");
  }
  for (const sq of fx.captureTargets || []) {
    addBox(sq, "karo-fx-capture-ring");
  }
  for (const sq of fx.premoveTargets || []) {
    addBox(sq, "karo-fx-premove-dot");
  }

  if (fx.mateWinnerSq) {
    const winNode = addBox(fx.mateWinnerSq, "karo-fx-king-badge is-winner");
    if (winNode) {
      const chip = doc.createElement("span");
      chip.className = "karo-king-chip is-winner";
      chip.textContent = "👑";
      winNode.append(chip);
    }
  }
  if (fx.mateLoserSq) {
    const loseNode = addBox(fx.mateLoserSq, "karo-fx-king-badge is-loser");
    if (loseNode) {
      const chip = doc.createElement("span");
      chip.className = "karo-king-chip is-loser";
      chip.textContent = "😵";
      loseNode.append(chip);
    }
    if (boardSvg) {
      const kingEl = boardSvg.querySelector(`g.pieces [data-square="${fx.mateLoserSq}"]`);
      const sqRect = boardSvg.querySelector(`g.board rect[data-square="${fx.mateLoserSq}"]`);
      if (kingEl) {
        const base = kingEl.getAttribute("transform") || "";
        kingEl.dataset.karoBaseTransform = base;
        const halfW = sqRect ? Number(sqRect.getAttribute("width")) / 2 : 22.25;
        const halfH = sqRect ? Number(sqRect.getAttribute("height")) / 2 : 22.25;
        const rot = `rotate(-90 ${halfW} ${halfH})`;
        kingEl.setAttribute("transform", base ? `${base} ${rot}` : rot);
        kingEl.classList.add("karo-king-tilted");
      }
    }
  }
  if (fx.drawKingSqs?.length) {
    for (const sq of fx.drawKingSqs) {
      const drawNode = addBox(sq, "karo-fx-king-badge is-draw");
      if (drawNode) {
        const chip = doc.createElement("span");
        chip.className = "karo-king-chip is-draw";
        chip.textContent = "½";
        drawNode.append(chip);
      }
    }
  }
}
