import { squareToPercent } from "./board-overlays.mjs";

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const PIECE_SYMBOLS = { q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const PIECE_ORDER = ["q", "r", "b", "n", "p"];
const FILES = "abcdefgh";
const SVG_NS = "http://www.w3.org/2000/svg";
let boardFinishId = 0;

/** Give each board its own SVG paint servers. */
export function finishKaroBoard(container) {
  const svg = container.querySelector("svg.cm-chessboard");
  if (!svg || svg.classList.contains("karo-jade-board")) return;
  const id = `karo-jade-${++boardFinishId}`;
  const create = (tag) => container.ownerDocument.createElementNS(SVG_NS, tag);
  const defs = create("defs");
  for (const [tone, top, bottom] of [
    ["light", "#e7efd9", "#c5dabe"],
    ["dark", "#5a916f", "#387159"],
  ]) {
    const gradient = create("linearGradient");
    gradient.id = `${id}-${tone}`;
    gradient.setAttribute("gradientUnits", "userSpaceOnUse");
    gradient.setAttribute("x2", "100%");
    gradient.setAttribute("y2", "100%");
    for (const [offset, color] of [["0%", top], ["100%", bottom]]) {
      const stop = create("stop");
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
      gradient.append(stop);
    }
    defs.append(gradient);
    svg.style.setProperty(`--karo-tile-${tone}`, `url(#${gradient.id})`);
  }
  svg.prepend(defs);
  svg.classList.add("karo-jade-board");
}

/** Repeated gold vine, centered leaf and corner rosettes sit outside the grid. */
export function createJadeFrame(doc) {
  const add = (parent, tag, attributes) => {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (parent) parent.append(node);
    return node;
  };
  const frame = add(null, "svg", {
    class: "karo-jade-ornaments", viewBox: "0 0 1000 1000", "aria-hidden": "true", focusable: "false",
  });
  for (const [inset, radius, width] of [[5, 23, 6], [14, 17, 1.8], [46, 7, 2.4]]) {
    add(frame, "rect", { x: inset, y: inset, width: 1000 - 2 * inset, height: 1000 - 2 * inset, rx: radius, "stroke-width": width });
  }
  for (const angle of [0, 90, 180, 270]) {
    const edge = add(frame, "g", { transform: `rotate(${angle} 500 500)` });
    const rosette = add(edge, "g", { class: "karo-frame-rosette", transform: "translate(30 30)" });
    add(rosette, "circle", { r: 17 });
    add(rosette, "path", { d: "M0-15Q3-4 14-9Q6-2 14 9Q3 4 0 15Q-3 4-14 9Q-6 2-14-9Q-3-4 0-15Z", class: "karo-frame-gilded" });
    add(rosette, "circle", { r: 3.5, class: "karo-frame-jewel" });
    for (const x of [70, 180, 290, 400, 510, 620, 730, 840]) {
      add(edge, "path", {
        transform: `translate(${x} 30)`,
        d: "M0 0C18-20 37-18 55 0S92 20 110 0M0 0C18 20 37 18 55 0S92-20 110 0M23 0Q35-14 47 0Q35 14 23 0ZM63 0Q75-14 87 0Q75 14 63 0Z",
      });
    }
    add(edge, "path", { d: "M500 18L516 30L500 42L484 30Z", class: "karo-frame-gilded" });
    add(edge, "path", { d: "M500 24L508 30L500 36L492 30Z", class: "karo-frame-jewel" });
  }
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
