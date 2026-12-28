import { importPgn, exportPgn } from "./analysis-pgn.mjs";

// Calculations over explicitly supplied games. No account data is fetched here.
export function historyFromPgn(text, playerName) {
  const name = playerName.trim();
  if (!name) throw new Error("Bitte den Spielernamen aus der PGN angeben.");
  return importPgn(text).flatMap((tree) => {
    const h = tree.headers;
    if (h.White !== name && h.Black !== name) return [];
    const result = h.Result === "1/2-1/2" ? "draw" : h.Result === "1-0" ? (h.White === name ? "win" : "loss") : h.Result === "0-1" ? (h.Black === name ? "win" : "loss") : null;
    if (!result) return [];
    return [{ opponent: h.White === name ? h.Black ?? "Unbekannt" : h.White ?? "Unbekannt", result,
      date: h.Date ?? null, timeControl: h.TimeControl ?? null, pgn: exportPgn(tree) }];
  });
}
export function historyStats(games) {
  const counts = { total: games.length, win: 0, loss: 0, draw: 0 };
  for (const game of games) if (Object.hasOwn(counts, game.result) && game.result !== "total") counts[game.result]++;
  return counts;
}
export function filterHistory(games, { opponent = "", result = "", timeControl = "" } = {}) {
  return games.filter((g) => g.opponent.toLowerCase().includes(opponent.toLowerCase()) && (!result || g.result === result) && (!timeControl || g.timeControl === timeControl));
}

let pendingPgn = null;
let pendingMeta = null;
export function queueAnalysisPgn(pgn, meta = null) { pendingPgn = pgn; pendingMeta = meta; }
export function takeAnalysisPgn() { const pgn = pendingPgn; pendingPgn = null; pendingMeta = null; return pgn; }
export function takeAnalysisRequest() {
  if (!pendingPgn) return null;
  const req = { pgn: pendingPgn, ...(pendingMeta ?? {}) };
  pendingPgn = null;
  pendingMeta = null;
  return req;
}
