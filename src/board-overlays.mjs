import { MOVE_CLASSES, evalToBarPercent, formatEval } from "./move-classification.mjs";

const FILES = "abcdefgh";

/** Returns percentage coordinates (top-left of square) for a square in cm-chessboard. */
export function squareToPercent(square, orientation = "w") {
  if (!square || square.length < 2) return null;
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const col = orientation === "b" ? 7 - file : file;
  const row = orientation === "b" ? rank : 7 - rank;
  return { left: col * 12.5, top: row * 12.5 };
}

/**
 * Renders an accessible move classification badge right on top of a board container
 * (positions relative to the actual .board SVG rect so coordinates stay aligned).
 */
export function renderBoardBadge(hostEl, badge, orientation = "w") {
  if (!hostEl) return;
  let layer = hostEl.querySelector(".karo-badge-layer");
  if (!badge || !badge.to || !MOVE_CLASSES[badge.key]) {
    if (layer) layer.replaceChildren();
    return;
  }
  const boardSvg = hostEl.querySelector("svg.cm-chessboard");
  if (!layer) {
    layer = hostEl.ownerDocument.createElement("div");
    layer.className = "karo-badge-layer";
    layer.setAttribute("aria-hidden", "true");
    hostEl.style.position = "relative";
    hostEl.append(layer);
  }
  layer.replaceChildren();

  const meta = MOVE_CLASSES[badge.key];
  const coords = squareToPercent(badge.to, orientation);
  if (!coords) return;

  // Try exact alignment with the inner board rect (respecting board coordinates border)
  let boxLeft = 0;
  let boxTop = 0;
  let boxWidth = 100;
  let boxHeight = 100;
  if (boardSvg) {
    const innerBoard = boardSvg.querySelector("g.board");
    const hostRect = hostEl.getBoundingClientRect();
    if (innerBoard && hostRect.width > 0 && hostRect.height > 0) {
      const boardRect = innerBoard.getBoundingClientRect();
      if (boardRect.width > 0 && boardRect.height > 0) {
        boxLeft = ((boardRect.left - hostRect.left) / hostRect.width) * 100;
        boxTop = ((boardRect.top - hostRect.top) / hostRect.height) * 100;
        boxWidth = (boardRect.width / hostRect.width) * 100;
        boxHeight = (boardRect.height / hostRect.height) * 100;
      }
    }
  }

  const chip = hostEl.ownerDocument.createElement("span");
  chip.className = `karo-board-badge is-${meta.tone}`;
  chip.textContent = meta.symbol;
  chip.title = `${meta.label} (${badge.playedSan || badge.to})`;
  const left = boxLeft + ((coords.left + 9.8) / 100) * boxWidth;
  const top = boxTop + ((coords.top + 0.6) / 100) * boxHeight;
  chip.style.left = `${Math.max(0, Math.min(93, left))}%`;
  chip.style.top = `${Math.max(0, Math.min(93, top))}%`;
  layer.append(chip);
}

export function createInlineMoveBadge(doc, review) {
  const meta = MOVE_CLASSES[review?.key];
  if (!meta) return null;
  const chip = doc.createElement("span");
  chip.className = `karo-move-badge is-${meta.tone}`;
  chip.textContent = `${meta.symbol}`;
  chip.title = meta.label;
  chip.setAttribute("aria-label", meta.label);
  return chip;
}

export function createEvalBar(doc) {
  const bar = doc.createElement("div");
  bar.className = "karo-eval-bar";
  bar.setAttribute("role", "meter");
  bar.setAttribute("aria-label", "Stellungsbewertung");
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");
  bar.setAttribute("aria-valuenow", "50");
  const fill = doc.createElement("div");
  fill.className = "karo-eval-bar-fill";
  const label = doc.createElement("span");
  label.className = "karo-eval-bar-label";
  label.textContent = "0,0";
  bar.append(fill, label);
  return { root: bar, fill, label };
}

export function updateEvalBar(barObj, cp = 0, mate = null, flipped = false) {
  if (!barObj) return;
  const whitePct = evalToBarPercent(cp, mate);
  const displayPct = flipped ? 100 - whitePct : whitePct;
  barObj.root.setAttribute("aria-valuenow", String(Math.round(whitePct)));
  barObj.root.setAttribute("aria-valuetext", `${formatEval(cp, mate)} für ${cp >= 0 || (mate ?? 0) > 0 ? "Weiß" : "Schwarz"}`);
  barObj.root.dataset.flipped = String(Boolean(flipped));
  barObj.fill.style.transform = `scaleY(${displayPct / 100})`;
  barObj.label.textContent = formatEval(cp, mate);
  barObj.root.dataset.advantage = whitePct >= 50 ? "w" : "b";
}

export function renderEvalGraph(doc, reviews = [], currentPly = 0, onSelectPly = () => {}) {
  const wrap = doc.createElement("div");
  wrap.className = "karo-eval-graph-wrap";
  if (!reviews.length) {
    const empty = doc.createElement("p");
    empty.className = "small muted";
    empty.textContent = "Starte die Partieanalyse, um den Bewertungsverlauf zu sehen.";
    wrap.append(empty);
    return wrap;
  }

  const width = 420;
  const height = 110;
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("class", "karo-eval-graph");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Anklickbarer Bewertungsverlauf der Partie");

  // Midline (equal position)
  const mid = doc.createElementNS(ns, "line");
  mid.setAttribute("x1", "0");
  mid.setAttribute("y1", String(height / 2));
  mid.setAttribute("x2", String(width));
  mid.setAttribute("y2", String(height / 2));
  mid.setAttribute("class", "karo-eval-midline");
  svg.append(mid);

  const pts = [{ ply: 0, pct: 50, review: null }];
  for (const r of reviews) {
    pts.push({
      ply: r.ply,
      pct: evalToBarPercent(r.evalAfterCp ?? 0, r.evalAfterMate ?? null),
      review: r,
    });
  }
  const denom = Math.max(1, pts.length - 1);
  const toX = (i) => (i / denom) * width;
  const toY = (pct) => height - (pct / 100) * height;

  const lineCoords = pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.pct).toFixed(1)}`).join(" ");
  const areaPath = `M 0,${height} L ${lineCoords} L ${width},${height} Z`;

  const area = doc.createElementNS(ns, "path");
  area.setAttribute("d", areaPath);
  area.setAttribute("class", "karo-eval-area");
  svg.append(area);

  const line = doc.createElementNS(ns, "polyline");
  line.setAttribute("points", lineCoords);
  line.setAttribute("class", "karo-eval-line");
  svg.append(line);

  // Interactive markers for key moments and current ply
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const isCurrent = p.ply === currentPly;
    const isKey = ["blunder", "miss", "mistake", "brilliant", "great"].includes(p.review?.key);
    if (!isCurrent && !isKey) continue;
    const dot = doc.createElementNS(ns, "circle");
    dot.setAttribute("cx", toX(i).toFixed(1));
    dot.setAttribute("cy", toY(p.pct).toFixed(1));
    dot.setAttribute("r", isCurrent ? "5.5" : "4");
    dot.setAttribute("class", `karo-eval-dot is-${p.review.key}${isCurrent ? " is-current" : ""}`);
    dot.setAttribute("tabindex", "0");
    dot.setAttribute("role", "button");
    dot.setAttribute("aria-label", `Zu Zug ${p.review.playedSan} (${p.review.label}) springen`);
    dot.addEventListener("click", () => onSelectPly(p.ply));
    dot.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelectPly(p.ply);
      }
    });
    svg.append(dot);
  }

  svg.addEventListener("click", (e) => {
    if (e.target.tagName.toLowerCase() === "circle") return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * denom);
    onSelectPly(pts[idx]?.ply ?? 0);
  });

  wrap.append(svg);
  return wrap;
}
