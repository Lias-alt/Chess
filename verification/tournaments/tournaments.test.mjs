import test from "node:test";
import assert from "node:assert/strict";
import { createTournament, addPlayer, removePlayer, withdrawPlayer, standings, proposeRound, startRound, startPair, markNotStarted, setResult, battleResult, validateTournament, readTournamentStore } from "../../src/local-tournaments.mjs";
import { createLocalBattle, startBattleTurn, tickBattle, playBattleMove } from "../../src/local-battle.mjs";

const tournament = (names = ["A", "B", "C", "D"]) => {
  const t = createTournament({ title: "Test", rounds: 2, win: 1, draw: .5, bye: 1 });
  for (const name of names) addPlayer(t, name); return t;
};
test("draft management and stable participant ids", () => {
  const t = tournament(); removePlayer(t, "2"); addPlayer(t, "E");
  assert.equal(new Set(t.players.map((p) => p.id)).size, 4);
  assert.throws(() => addPlayer(t, "a"));
  assert.throws(() => createTournament({ title: "", rounds: 0 }));
});
test("Swiss proposals use score groups and avoid repeats when possible", () => {
  const t = tournament(); startRound(t);
  for (let i = 0; i < 2; i++) setResult(t, i, "white");
  assert.equal(t.status, "between");
  const pairs = proposeRound(t);
  assert.ok(pairs.every((p) => !p.repeat));
  const rows = new Map(standings(t).map((p) => [p.id, p.points]));
  assert.ok(pairs.every((p) => rows.get(p.white) === rows.get(p.black)));
  startRound(t); setResult(t, 0, "draw"); setResult(t, 1, "black");
  assert.equal(t.status, "finished"); assert.throws(() => startRound(t));
});
test("automatic bye, results counted once, withdrawals affect future rounds", () => {
  const t = tournament(["A", "B", "C"]);
  startRound(t); const bye = t.roundsPlayed[0].pairs[0].white;
  setResult(t, 1, "draw"); assert.throws(() => setResult(t, 1, "white"));
  assert.equal(standings(t).find((p) => p.id === bye).points, 1);
  withdrawPlayer(t, bye); assert.ok(proposeRound(t).every((p) => p.white !== bye && p.black !== bye));
  assert.equal(standings(t).filter((p) => p.rank === 2).length, 2);
});
test("battle score comparison respects equal scores", () => {
  assert.equal(battleResult(7, 7), "draw"); assert.equal(battleResult(8, 7), "first");
  assert.throws(() => battleResult(-1, 0));
});

test("repeat opponents are marked when unavoidable and completed results remain intact", () => {
  const t = tournament(["A", "B"]); startRound(t); setResult(t, 0, "white");
  const before = structuredClone(t.roundsPlayed[0]);
  assert.equal(proposeRound(t)[0].repeat, true); startRound(t); setResult(t, 0, "draw");
  assert.deepEqual(t.roundsPlayed[0], before); assert.equal(validateTournament(t), t);
});

test("bye rotates before repeats and repeats only when unavoidable", () => {
  const t = tournament(["A", "B", "C"]); t.rounds = 4;
  const byes = [];
  for (let i = 0; i < 4; i++) { startRound(t); byes.push(t.roundsPlayed.at(-1).pairs[0].white); setResult(t, 1, "draw"); }
  assert.equal(new Set(byes.slice(0, 3)).size, 3);
  assert.ok(byes.slice(0, 3).includes(byes[3]));
  assert.equal(validateTournament(t), t);
});

test("withdrawals preserve earlier rounds and validate after reload", () => {
  const t = tournament(); startRound(t); setResult(t, 0, "draw"); setResult(t, 1, "black");
  withdrawPlayer(t, "4"); assert.throws(() => withdrawPlayer(t, "4"));
  startRound(t); assert.equal(validateTournament(t), t);
  assert.equal(t.roundsPlayed[0].pairs.some((p) => p.white === "4" || p.black === "4"), true);
});

test("corrupt storage is preserved and inconsistent rounds are rejected", () => {
  const t = tournament(); startRound(t);
  const good = JSON.stringify([t]);
  const storage = { getItem: () => good };
  assert.equal(readTournamentStore(storage, "key").error, null);
  const broken = structuredClone(t); broken.roundsPlayed[0].pairs[1].white = broken.roundsPlayed[0].pairs[0].white;
  assert.throws(() => validateTournament(broken));
  const raw = JSON.stringify([broken]);
  const restored = readTournamentStore({ getItem: () => raw }, "key");
  assert.ok(restored.error); assert.equal(restored.raw, raw);
  assert.ok(readTournamentStore({ getItem: () => "{" }, "key").error);
  const badStatus = structuredClone(t); badStatus.status = "finished"; assert.throws(() => validateTournament(badStatus));
});

test("local battle turns, deadline, errors and tied results", () => {
  let b = createLocalBattle({ names: ["A", "B"], durationMs: 10000, mistakeLimit: 1 });
  b = startBattleTurn(b, 1000);
  b = playBattleMove(b, "Qf8#", 2000).battle; assert.deepEqual(b.scores, [1, 0]);
  b = tickBattle(b, 11000); assert.equal(b.phase, "between");
  b = startBattleTurn(b, 12000); b = playBattleMove(b, "Qf8#", 13000).battle;
  b = playBattleMove(b, "invalid", 14000).battle;
  assert.equal(b.phase, "finished"); assert.equal(b.result, "draw"); assert.deepEqual(b.errors, [0, 1]);
  assert.throws(() => createLocalBattle({ names: ["A", "B"], durationMs: 10000 }));
});

test("Buchholz and Sonneborn–Berger use final opponent scores and shared ranks", () => {
  const t = tournament(); startRound(t); setResult(t, 0, "white"); setResult(t, 1, "white");
  startRound(t); setResult(t, 0, "draw"); setResult(t, 1, "black");
  const rows = new Map(standings(t).map((p) => [p.name, p]));
  assert.equal(rows.get("A").points, 1.5); assert.equal(rows.get("A").buchholz, 1.5);
  assert.equal(rows.get("A").sonnebornBerger, .75);
  assert.equal(rows.get("C").buchholz, 2.5); assert.equal(rows.get("C").sonnebornBerger, 1.75);
  assert.equal(rows.get("C").rank, 1); assert.equal(rows.get("A").rank, 2);
  const tied = tournament(["A", "B"]); startRound(tied); setResult(tied, 0, "draw");
  startRound(tied); setResult(tied, 0, "draw"); assert.deepEqual(standings(tied).map((p) => p.rank), [1, 1]);
});

test("withdrawal distinguishes playing, pending and completed games", () => {
  const playing = tournament(); startRound(playing); startPair(playing, 0);
  const pair = playing.roundsPlayed[0].pairs[0]; withdrawPlayer(playing, pair.white);
  assert.equal(pair.result, "black"); assert.equal(pair.termination, "withdrawal");
  assert.throws(() => setResult(playing, 0, "white"));
  const pending = playing.roundsPlayed[0].pairs[1]; withdrawPlayer(playing, pending.white);
  assert.equal(pending.result, "void"); assert.equal(playing.status, "between");
  assert.equal(standings(playing).find((p) => p.id === pending.black).points, 0);
  assert.equal(validateTournament(playing), playing);
  const completed = tournament(); startRound(completed); setResult(completed, 0, "white");
  const before = structuredClone(completed.roundsPlayed[0].pairs[0]);
  withdrawPlayer(completed, before.white); assert.deepEqual(completed.roundsPlayed[0].pairs[0], before);
});

test("legacy data preserves historical bye points and requires unknown start status clarification", () => {
  const old = tournament(["A", "B", "C"]); startRound(old);
  delete old.schemaVersion; old.scoring.bye = 2;
  for (const p of old.roundsPlayed[0].pairs) { delete p.state; delete p.awardedPoints; }
  const restored = readTournamentStore({ getItem: () => JSON.stringify([old]) }, "key");
  assert.equal(restored.error, null); const t = restored.events[0];
  assert.equal(t.scoring.bye, 1); assert.equal(standings(t).find((p) => p.byes).points, 2);
  const pair = t.roundsPlayed[0].pairs[1]; assert.throws(() => withdrawPlayer(t, pair.white));
  markNotStarted(t, 1); withdrawPlayer(t, pair.white); assert.equal(pair.result, "void");
  assert.equal(validateTournament(t), t);
});
