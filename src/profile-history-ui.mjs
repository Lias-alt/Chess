import { historyFromPgn, historyStats, filterHistory, queueAnalysisPgn } from "./profile-history.mjs";
import { MAX_PGN_BYTES } from "./analysis-pgn.mjs";

export function initLocalHistory(doc) {
  const root = doc.querySelector("#local-history");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  let games = [];
  const el = (tag, text = "") => { const n = doc.createElement(tag); n.textContent = text; return n; };
  const button = (text, fn) => { const n = el("button", text); n.type = "button"; n.className = "button button-secondary"; n.onclick = fn; return n; };
  const field = (text, n) => { const label = el("label", text); label.append(n); return label; };
  const name = el("input"), pgn = el("textarea"), status = el("p"), results = el("div"), filters = el("div");
  status.setAttribute("role", "status");
  const opponent = el("input"), result = el("select"), control = el("select");
  for (const [value, title] of [["", "Alle Ergebnisse"], ["win", "Sieg"], ["loss", "Niederlage"], ["draw", "Remis"]]) {
    const option = el("option", title); option.value = value; result.append(option);
  }
  function show() {
    results.replaceChildren();
    const stats = historyStats(games);
    status.textContent = `${stats.total} importierte abgeschlossene Partien · ${stats.win} Siege · ${stats.loss} Niederlagen · ${stats.draw} Remis`;
    for (const game of filterHistory(games, { opponent: opponent.value, result: result.value, timeControl: control.value })) {
      const row = el("article"); row.className = "route-card learning-card";
      row.append(el("h3", game.opponent), el("p", `${({ win: "Sieg", loss: "Niederlage", draw: "Remis" })[game.result]} · ${game.date ?? "Datum unbekannt"} · ${game.timeControl ?? "Bedenkzeit unbekannt"}`),
        button("In Analyse öffnen", () => { queueAnalysisPgn(game.pgn); window.location.hash = "#analysis"; }),
        button("PGN anzeigen", () => { pgn.value = game.pgn; pgn.focus(); pgn.select(); }));
      results.append(row);
    }
    if (!results.childElementCount) results.append(el("p", "Keine passenden Partien vorhanden."));
  }
  filters.className = "analysis-controls"; filters.append(field("Gegner suchen", opponent), field("Ergebnis", result), field("Bedenkzeit", control));
  for (const n of [opponent, result, control]) n.addEventListener("input", show);
  root.classList.add("analysis-panel");
  root.append(el("h2", "Lokaler PGN-Verlauf"), el("p", "Importiere eigene PGN-Dateiinhalte für diese Sitzung. Die Zuordnung erfolgt über den angegebenen PGN-Namen."),
    field("Spielername in der PGN", name), field("PGN-Text", pgn), button("Verlauf importieren", () => {
      try {
        const next = historyFromPgn(pgn.value, name.value);
        games = next; control.replaceChildren();
        doc.dispatchEvent(new CustomEvent("karo-local-history", { detail: games }));
        const all = el("option", "Alle Bedenkzeiten"); all.value = ""; control.append(all);
        for (const value of new Set(games.map((g) => g.timeControl).filter(Boolean))) { const option = el("option", value); option.value = value; control.append(option); }
        show();
      } catch (error) { status.textContent = error.message; }
    }), status, filters, results);
  show();
}
