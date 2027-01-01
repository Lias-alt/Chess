/**
 * Shared post-game result screen & in-app confirmation modal for local, bot, and online Karo games.
 * Uses native <dialog> (zero window.alert / window.confirm).
 */

const COLOR_LABEL = (color) => (color === "w" ? "Weiß" : "Schwarz");

export const DRAW_REASONS = new Set([
  "stalemate",
  "material",
  "threefold",
  "fivefold",
  "fifty",
  "seventyfive",
  "agreement",
]);

export function isDrawReason(reason, winner = null) {
  if (winner) return false;
  if (reason === "aborted") return false;
  return DRAW_REASONS.has(reason) || reason === "timeout";
}

/** Pure outcome descriptor for unit testing and consistent UI across all game modes. */
export function describeGameOutcome({ reason, winner = null, playerColor = "w", mode = "ai-bot" } = {}) {
  if (reason === "aborted") {
    return {
      outcome: "aborted",
      badge: "—",
      badgeClass: "is-aborted",
      title: "Partie abgebrochen",
      subtitle: "Vor dem ersten Zug beendet.",
    };
  }

  if (!winner || isDrawReason(reason, winner)) {
    const drawCopy = {
      stalemate: { title: "Remis durch Patt!", subtitle: "Kein legaler Zug mehr möglich – unentschieden." },
      material: { title: "Remis · Zu wenig Material", subtitle: "Matt ist mit diesen Figuren nicht mehr möglich." },
      threefold: { title: "Remis · Stellungswiederholung", subtitle: "Dieselbe Stellung trat dreimal auf." },
      fivefold: { title: "Remis · 5× Wiederholung", subtitle: "Automatisch durch fünffache Wiederholung beendet." },
      fifty: { title: "Remis · 50-Züge-Regel", subtitle: "50 Züge je Seite ohne Schlag oder Bauernzug." },
      seventyfive: { title: "Remis · 75-Züge-Regel", subtitle: "Automatisch nach 75 Zügen je Seite beendet." },
      agreement: { title: "Remis vereinbart", subtitle: "Beide Seiten haben sich auf Unentschieden geeinigt." },
      timeout: { title: "Remis · Zeit abgelaufen", subtitle: "Der Gegner hat nicht genug Material zum Matt." },
    };
    const copy = drawCopy[reason] ?? { title: "Unentschieden", subtitle: "Die Partie endete remis." };
    return {
      outcome: "draw",
      badge: "½",
      badgeClass: "is-draw",
      ...copy,
    };
  }

  const reasonMap = {
    checkmate: "Durch Schachmatt",
    resignation: "Durch Aufgabe",
    timeout: "Durch Zeitablauf",
  };
  const subtitle = reasonMap[reason] ?? "Partie beendet";

  if (mode === "local" || mode === "daily") {
    return {
      outcome: "win",
      badge: "🏆",
      badgeClass: "is-win",
      title: `${COLOR_LABEL(winner)} gewinnt!`,
      subtitle,
    };
  }

  const didWin = winner === playerColor;
  return {
    outcome: didWin ? "win" : "loss",
    badge: didWin ? "🏆" : "🏳",
    badgeClass: didWin ? "is-win" : "is-loss",
    title: didWin ? "Du hast gewonnen!" : "Du hast verloren",
    subtitle: `${subtitle} · ${COLOR_LABEL(winner)} siegt`,
  };
}

export function closePostGameModal(doc = globalThis.document) {
  const existing = doc?.getElementById?.("karo-post-game-modal");
  if (existing) {
    try { existing.close(); } catch { /* ignore */ }
    existing.remove();
  }
}

export function showPostGameModal(doc, {
  info,
  opponentLabel = "",
  moveCount = 0,
  rematchLabel = "Rematch",
  onRematch,
  onAnalyze,
  onHome,
  onInspect,
} = {}) {
  if (!doc || !info) return null;
  closePostGameModal(doc);

  const el = (tag, text = "", cls = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  const dlg = el("dialog", "", `karo-sheet karo-result-modal ${info.badgeClass || ""}`);
  dlg.id = "karo-post-game-modal";
  dlg.setAttribute("aria-labelledby", "karo-result-title");

  const closeBtn = el("button", "×", "karo-result-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Ergebnis schließen und Brett ansehen");
  closeBtn.onclick = () => {
    dlg.close();
    onInspect?.();
  };

  const emblem = el("div", info.badge, `karo-result-emblem ${info.badgeClass || ""}`);
  emblem.setAttribute("aria-hidden", "true");

  const title = el("h2", info.title, "karo-result-title");
  title.id = "karo-result-title";

  const subParts = [info.subtitle];
  if (opponentLabel) subParts.push(opponentLabel);
  if (Number.isFinite(moveCount) && moveCount > 0) {
    subParts.push(`${moveCount} ${moveCount === 1 ? "Halbzug" : "Halbzüge"}`);
  }
  const subtitle = el("p", subParts.filter(Boolean).join(" · "), "karo-result-sub");

  const primaryRow = el("div", "", "karo-result-actions");
  if (typeof onRematch === "function") {
    const rematchBtn = el("button", rematchLabel, "button button-cta karo-result-btn-main");
    rematchBtn.type = "button";
    rematchBtn.onclick = () => {
      closePostGameModal(doc);
      onRematch();
    };
    primaryRow.append(rematchBtn);
  }
  if (typeof onAnalyze === "function") {
    const analyzeBtn = el("button", "Partieanalyse", "button button-secondary karo-result-btn-analyze");
    analyzeBtn.type = "button";
    analyzeBtn.onclick = () => {
      closePostGameModal(doc);
      onAnalyze();
    };
    primaryRow.append(analyzeBtn);
  }

  const secondaryRow = el("div", "", "karo-result-secondary");
  const inspectBtn = el("button", "Brett ansehen", "button button-secondary");
  inspectBtn.type = "button";
  inspectBtn.onclick = () => {
    dlg.close();
    onInspect?.();
  };
  const homeBtn = el("button", "Hauptmenü", "button button-secondary");
  homeBtn.type = "button";
  homeBtn.onclick = () => {
    closePostGameModal(doc);
    onHome?.();
  };
  secondaryRow.append(inspectBtn, homeBtn);

  const card = el("div", "", "karo-result-body");
  card.append(closeBtn, emblem, title, subtitle, primaryRow, secondaryRow);
  dlg.append(card);

  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("cancel", (ev) => {
    ev.preventDefault();
    dlg.close();
    onInspect?.();
  });
  dlg.addEventListener("click", (ev) => {
    if (ev.target === dlg) {
      dlg.close();
      onInspect?.();
    }
  });

  doc.body.append(dlg);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "true");
  return dlg;
}

export function showConfirmModal(doc, {
  id = "karo-confirm-modal",
  title,
  message,
  confirmLabel = "Bestätigen",
  cancelLabel = "Abbrechen",
  danger = false,
  onConfirm,
} = {}) {
  if (!doc) return null;
  const old = doc.getElementById(id);
  if (old) old.remove();

  const el = (tag, text = "", cls = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  const dlg = el("dialog", "", "karo-sheet");
  dlg.id = id;
  const head = el("div", "", "karo-sheet-head");
  const close = el("button", "×", "karo-sheet-close");
  close.type = "button";
  close.setAttribute("aria-label", "Schließen");
  close.onclick = () => dlg.close();
  head.append(close, el("h2", title, "karo-sheet-title"), el("span", "", "karo-sheet-spacer"));

  const body = el("div", "", "karo-sheet-body");
  body.append(el("p", message, "muted"));

  const row = el("div", "", "chess-actions");
  const cancel = el("button", cancelLabel, "button button-secondary");
  cancel.type = "button";
  cancel.onclick = () => dlg.close();
  const ok = el("button", confirmLabel, danger ? "button button-danger" : "button button-primary");
  ok.type = "button";
  ok.onclick = () => {
    dlg.close();
    onConfirm?.();
  };
  row.append(ok, cancel);
  body.append(row);
  dlg.append(head, body);
  dlg.addEventListener("close", () => dlg.remove());
  doc.body.append(dlg);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "true");
  return dlg;
}
