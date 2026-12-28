// Local organizer workspace. Proposed pairings require explicit confirmation.
export function createTournament({ title, rounds, win, draw, bye = 1 }) {
  if (!title?.trim() || !Number.isInteger(rounds) || rounds < 1 || rounds > 9 ||
      ![win, draw].every((n) => Number.isFinite(n) && n >= 0) || draw > win || bye !== 1) throw new Error("Turnierdaten und Wertung prüfen. Freilos = 1 Punkt.");
  return { schemaVersion: 2, title: title.trim(), rounds, scoring: { win, draw, bye: 1 }, players: [], roundsPlayed: [], status: "draft" };
}
export function addPlayer(t, name) {
  name = name.trim();
  if (t.status !== "draft" || !name || t.players.length >= 16 || t.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Error("Teilnehmername ungültig oder bereits vorhanden.");
  t.nextPlayerId = Math.max(t.nextPlayerId ?? 0, ...t.players.map((p) => Number(p.id) || 0)) + 1;
  t.players.push({ id: String(t.nextPlayerId), name, withdrawn: false });
}
export function updateDraft(t, settings) {
  if (t.status !== "draft") throw new Error("Nur Entwürfe können geändert werden.");
  const next = createTournament(settings);
  Object.assign(t, { title: next.title, rounds: next.rounds, scoring: next.scoring });
}
export function removePlayer(t, id) {
  if (t.status !== "draft") throw new Error("Teilnehmer nur vor Turnierbeginn entfernen.");
  t.players = t.players.filter((p) => p.id !== id);
  // IDs remain stable even after removal.
}
export function standings(t) {
  const rows = new Map(t.players.map((p) => [p.id, { ...p, points: 0, played: 0, byes: 0, buchholz: 0, sonnebornBerger: 0 }]));
  for (const round of t.roundsPlayed) for (const pair of round.pairs) {
    if (pair.bye) { const p = rows.get(pair.white); p.points += pair.awardedPoints ?? 1; p.byes++; }
    else if (["white", "black", "draw"].includes(pair.result)) {
      const a = rows.get(pair.white), b = rows.get(pair.black); a.played++; b.played++;
      a.points += pair.result === "white" ? t.scoring.win : pair.result === "draw" ? t.scoring.draw : 0;
      b.points += pair.result === "black" ? t.scoring.win : pair.result === "draw" ? t.scoring.draw : 0;
    }
  }
  for (const round of t.roundsPlayed) for (const pair of round.pairs) {
    if (pair.bye || !["white", "black", "draw"].includes(pair.result)) continue;
    const a = rows.get(pair.white), b = rows.get(pair.black);
    a.buchholz += b.points; b.buchholz += a.points;
    a.sonnebornBerger += b.points * (pair.result === "white" ? 1 : pair.result === "draw" ? .5 : 0);
    b.sonnebornBerger += a.points * (pair.result === "black" ? 1 : pair.result === "draw" ? .5 : 0);
  }
  const compare = (a, b) => b.points - a.points || b.buchholz - a.buchholz || b.sonnebornBerger - a.sonnebornBerger;
  const sorted = [...rows.values()].sort((a, b) => compare(a, b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  let rank = 0;
  return sorted.map((p, i) => { if (!i || compare(p, sorted[i - 1])) rank = i + 1; return { ...p, rank }; });
}
export function withdrawPlayer(t, id) {
  if (!["between", "round"].includes(t.status) || !t.players.some((p) => p.id === id)) throw new Error("Rückzug derzeit nicht möglich.");
  const player = t.players.find((p) => p.id === id);
  if (player.withdrawn) throw new Error("Teilnehmer bereits zurückgezogen.");
  const pair = t.status === "round" ? t.roundsPlayed.at(-1).pairs.find((p) => p.white === id || p.black === id) : null;
  if (pair && !pair.result) {
    if (pair.state === "playing") { pair.result = pair.white === id ? "black" : "white"; pair.state = "finished"; pair.termination = "withdrawal"; }
    else if (pair.state === "pending") { pair.result = "void"; pair.state = "void"; pair.termination = "withdrawal"; }
    else throw new Error("Bitte den bisherigen Startstatus dieser Partie zuerst klären.");
  }
  player.withdrawn = true; player.withdrawnAfter = t.roundsPlayed.length;
  finishRoundIfComplete(t);
}
export function proposeRound(t, requestedBye = undefined) {
  if (!["draft", "between"].includes(t.status) || t.roundsPlayed.length >= t.rounds) throw new Error("Keine weitere Runde möglich.");
  const players = standings(t).filter((p) => !p.withdrawn);
  if (players.length < 2) throw new Error("Mindestens zwei aktive Teilnehmer erforderlich.");
  const previous = new Set(t.roundsPlayed.flatMap((r) => r.pairs.filter((p) => ["white", "black", "draw"].includes(p.result)).map((p) => [p.white, p.black].sort().join(":"))));
  function pairPlayers(players) {
  const memo = new Map();
  function solve(mask) {
    if (!mask) return { repeats: 0, distance: 0, pairs: [] };
    if (memo.has(mask)) return memo.get(mask);
    const i = players.findIndex((_, n) => mask & (1 << n)); let best = null;
    for (let j = i + 1; j < players.length; j++) if (mask & (1 << j)) {
      const a = players[i], b = players[j], rest = solve(mask & ~(1 << i) & ~(1 << j));
      const repeat = previous.has([a.id, b.id].sort().join(":"));
      const repeats = rest.repeats + Number(repeat), distance = rest.distance + Math.abs(a.points - b.points);
      if (!best || repeats < best.repeats || (repeats === best.repeats && distance < best.distance)) best = { repeats, distance, pairs: [{ white: a.id, black: b.id, bye: false, result: null, state: "pending", repeat }, ...rest.pairs] };
    }
    memo.set(mask, best); return best;
  }
  return solve((1 << players.length) - 1);
  }
  let byeId = null, pairing;
  if (players.length % 2) {
    const fewest = Math.min(...players.map((p) => p.byes));
    const candidates = players.filter((p) => p.byes === fewest).map((p) => ({ player: p, pairing: pairPlayers(players.filter((q) => q.id !== p.id)) }));
    candidates.sort((a, b) => a.pairing.repeats - b.pairing.repeats || a.player.points - b.player.points || a.pairing.distance - b.pairing.distance || a.player.id.localeCompare(b.player.id));
    byeId = candidates[0].player.id; pairing = candidates[0].pairing;
  } else pairing = pairPlayers(players);
  if (requestedBye !== undefined && requestedBye !== byeId) throw new Error("Freilos muss der automatischen Vergabe entsprechen.");
  return byeId ? [{ white: byeId, black: null, bye: true, result: "bye", state: "finished", awardedPoints: 1 }, ...pairing.pairs] : pairing.pairs;
}
export function startRound(t, byeId = undefined) {
  const pairs = proposeRound(t, byeId);
  t.roundsPlayed.push({ number: t.roundsPlayed.length + 1, pairs }); t.status = "round";
}
function finishRoundIfComplete(t) {
  if (t.status === "round" && t.roundsPlayed.at(-1).pairs.every((p) => p.result)) t.status = t.roundsPlayed.length === t.rounds ? "finished" : "between";
}
export function startPair(t, index) {
  const pair = t.status === "round" && t.roundsPlayed.at(-1).pairs[index];
  if (!pair || pair.bye || pair.result || !["pending", "unknown"].includes(pair.state)) throw new Error("Partie kann nicht gestartet werden.");
  pair.state = "playing";
}
export function markNotStarted(t, index) {
  const pair = t.status === "round" && t.roundsPlayed.at(-1).pairs[index];
  if (!pair || pair.state !== "unknown" || pair.result) throw new Error("Startstatus kann nicht geändert werden.");
  pair.state = "pending";
}
export function setResult(t, index, result) {
  if (t.status !== "round" || !["white", "black", "draw"].includes(result)) throw new Error("Ergebnis ungültig.");
  const pair = t.roundsPlayed.at(-1).pairs[index];
  if (!pair || pair.bye || pair.result) throw new Error("Paarung ist bereits abgeschlossen oder fehlt.");
  pair.result = result; pair.state = "finished";
  finishRoundIfComplete(t);
}
export function battleResult(a, b) {
  if (![a, b].every((n) => Number.isInteger(n) && n >= 0)) throw new Error("Punktzahl ungültig.");
  return a === b ? "draw" : a > b ? "first" : "second";
}

// Validate persisted relationships before using them to calculate standings.
export function validateTournament(t) {
  const invalid = () => { throw new Error("Unvollständiger oder widersprüchlicher Turnierstand."); };
  if (!t || t.schemaVersion !== 2 || !Array.isArray(t.players) || !Array.isArray(t.roundsPlayed) || !t.scoring) invalid();
  createTournament({ title: t.title, rounds: t.rounds, win: t.scoring.win, draw: t.scoring.draw, bye: t.scoring.bye });
  if (t.players.length > 16 || t.roundsPlayed.length > t.rounds) invalid();
  const ids = new Set(), names = new Set();
  for (const p of t.players) {
    if (!p || typeof p.id !== "string" || !/^[1-9]\d*$/.test(p.id) || typeof p.name !== "string" || !p.name.trim() || typeof p.withdrawn !== "boolean") invalid();
    if (ids.has(p.id) || names.has(p.name.toLowerCase())) invalid();
    if (p.withdrawnAfter !== undefined && (!p.withdrawn || !Number.isInteger(p.withdrawnAfter) || p.withdrawnAfter < 1 || p.withdrawnAfter > t.roundsPlayed.length)) invalid();
    ids.add(p.id); names.add(p.name.toLowerCase());
  }
  if (t.nextPlayerId !== undefined && (!Number.isSafeInteger(t.nextPlayerId) || t.nextPlayerId < 0)) invalid();
  let lastComplete = true;
  for (const [i, round] of t.roundsPlayed.entries()) {
    if (!lastComplete || !round || round.number !== i + 1 || !Array.isArray(round.pairs) || !round.pairs.length) invalid();
    const seen = new Set(); let byes = 0;
    for (const p of round.pairs) {
      if (!p || !ids.has(p.white) || seen.has(p.white) || typeof p.bye !== "boolean") invalid();
      seen.add(p.white);
      if (p.bye) {
        if (p.black !== null || p.result !== "bye" || ++byes > 1) invalid();
        if (p.state !== "finished" || (p.awardedPoints !== undefined && (!Number.isFinite(p.awardedPoints) || p.awardedPoints < 0))) invalid();
      } else {
        if (!ids.has(p.black) || seen.has(p.black) || ![null, "white", "black", "draw", "void"].includes(p.result)) invalid();
        if (p.result === null && !["pending", "playing", "unknown"].includes(p.state)) invalid();
        if (p.result === "void" && p.state !== "void") invalid();
        if (["white", "black", "draw"].includes(p.result) && p.state !== "finished") invalid();
        seen.add(p.black);
      }
    }
    const expected = t.players.filter((p) => !p.withdrawn || (p.withdrawnAfter !== undefined && p.withdrawnAfter >= i + 1));
    const legacyWithdrawal = t.players.some((p) => p.withdrawn && p.withdrawnAfter === undefined);
    if (!legacyWithdrawal && (seen.size !== expected.length || expected.some((p) => !seen.has(p.id)) || byes !== expected.length % 2)) invalid();
    lastComplete = round.pairs.every((p) => p.result !== null);
  }
  const count = t.roundsPlayed.length;
  const expectedStatus = !count ? "draft" : !lastComplete ? "round" : count === t.rounds ? "finished" : "between";
  if (t.status !== expectedStatus) invalid();
  return t;
}

export function upgradeTournament(input) {
  const t = structuredClone(input);
  if (t?.schemaVersion === 2) return validateTournament(t);
  if (!t || t.schemaVersion !== undefined || !t.scoring || !Array.isArray(t.roundsPlayed)) throw new Error("Unbekannte Turnierversion.");
  const oldBye = t.scoring.bye;
  if (!Number.isFinite(oldBye) || oldBye < 0) throw new Error("Ungültige frühere Freiloswertung.");
  for (const round of t.roundsPlayed) for (const pair of round.pairs) {
    pair.state = pair.result ? "finished" : "unknown";
    if (pair.bye) pair.awardedPoints = oldBye;
  }
  t.scoring.bye = 1; t.schemaVersion = 2;
  return validateTournament(t);
}

export function readTournamentStore(storage, key) {
  let raw = "";
  try {
    raw = storage.getItem(key) ?? "[]";
    let events = JSON.parse(raw);
    if (!Array.isArray(events)) throw new Error("Ungültiger Turnierspeicher.");
    events = events.map(upgradeTournament);
    return { events, error: null, raw };
  } catch (error) {
    return { events: [], error: error.message || "Turnierspeicher nicht lesbar.", raw };
  }
}
