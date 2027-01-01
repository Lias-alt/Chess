import { StandardGame } from "./chess-rules.mjs";
import { createGameState, applyGameAction, restoreRules, clockAt } from "./online-game-state.mjs";

export const timePresets = {
  Bullet: [[30, 0], [60, 0], [60, 1], [120, 1]],
  Blitz: [[180, 0], [180, 2], [300, 0], [300, 3]],
  Rapid: [[600, 0], [600, 5], [900, 10]],
  Classical: [[1800, 0], [1800, 30], [3600, 30]]
};
const KEY = "karo.local-matches.v1";
export function timeControl(base, increment, category = "Custom") {
  if (!Number.isInteger(base) || base < 30 || base > 10800 || !Number.isInteger(increment) || increment < 0 || increment > 60) throw new RangeError("Grundzeit 30–10800 s, Inkrement 0–60 s.");
  return { baseMs: base * 1000, incrementMs: increment * 1000, category };
}
export function readMatches(storage) {
  try { const data = JSON.parse(storage.getItem(KEY) ?? "null"); return data && Array.isArray(data.matches) ? data : { matches: [], active: null }; }
  catch { return { matches: [], active: null }; }
}
export function saveMatches(storage, data) {
  try { storage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}

export class LocalMatchGame {
  #cachedGame;
  #cachedRules;

  constructor(storage, now = Date.now, id = () => crypto.randomUUID()) {
    this.storage = storage; this.now = now; this.id = id; this.data = readMatches(storage);
    if (!this.data.matches.some((m) => m.id === this.data.active)) this.start();
    this.tick();
  }
  get match() { return this.data.matches.find((m) => m.id === this.data.active); }
  persist() { return saveMatches(this.storage, this.data); }
  start({ control = null, orientation = "w", fen, mode = "local", bot = null, dailyId = null } = {}) {
    const now = this.now(), game = createGameState({ ...(control ?? { baseMs: 30000, incrementMs: 0 }), now, fen });
    const match = { id: this.id(), createdAt: now, control, orientation, game, undo: [], mode, bot, dailyId };
    this.data.matches.push(match); this.data.active = match.id; this.persist(); return match;
  }
  open(id) { if (!this.data.matches.some((m) => m.id === id)) return false; this.data.active = id; this.tick(); this.persist(); return true; }
  action(type, color, move) {
    const m = this.match, now = m.control ? Math.max(this.now(), m.game.since) : m.game.since;
    const before = m.game;
    const result = applyGameAction(before, { type, color, move, expectedSequence: before.sequence }, now);
    if (result.state !== before) {
      if (type === "move" && !m.control && result.state.result?.reason !== "timeout") m.undo.push(before);
      m.game = result.state; if (m.game.result) m.endedAt = this.now(); this.persist();
    }
    return result.error === null && result.state !== before;
  }
  tick() {
    let changed = false;
    for (const match of this.data.matches) {
      if (!match.control || match.game.result) continue;
      const now = Math.max(this.now(), match.game.since);
      if (clockAt(match.game, now)[match.game.turn] > 0) continue;
      const result = applyGameAction(match.game, { type: "tick", expectedSequence: match.game.sequence }, now);
      match.game = result.state; match.endedAt = now; changed = true;
    }
    if (changed) this.persist();
    return changed;
  }
  clocks() { return this.match.control ? clockAt(this.match.game, Math.max(this.now(), this.match.game.since)) : null; }
  rules() { return restoreRules(this.match.game); }
  #readRules() {
    const game = this.match.game;
    if (this.#cachedGame !== game) {
      this.#cachedRules = restoreRules(game);
      this.#cachedGame = game;
    }
    return this.#cachedRules;
  }
  fen() { return this.match.game.fen; }
  turn() { return this.match.game.turn; }
  piece(sq) { return this.#readRules().piece(sq); }
  moves(sq) { return this.match.game.result ? [] : this.#readRules().moves(sq); }
  history() { return this.#readRules().history(); }
  status() {
    const game = this.match.game, status = this.#readRules().status();
    return game.result ? { ...status, ended: true, reason: game.result.reason, claimable: false, winner: game.result.winner } : status;
  }
  move(input) {
    const rules = this.rules(), move = rules.move(input);
    if (!move || !this.action("move", this.turn(), input) || this.match.game.result?.reason === "timeout") return null;
    return move;
  }
  undo() {
    const m = this.match;
    if (m.control || !m.undo.length) return false;
    m.game = m.undo.pop(); delete m.endedAt; this.persist(); return true;
  }
  newGame() {
    const m = this.match;
    return this.start({
      control: m.control,
      orientation: m.orientation,
      mode: m.mode === "daily" ? "local" : m.mode,
      bot: m.mode === "daily" ? null : (m.bot ? { ...m.bot } : null),
    });
  }
  reset() { return this.start({ control: this.match.control, orientation: this.match.orientation, fen: this.match.game.initialFen }); }
  load(fen) { new StandardGame(fen); return this.start({ control: this.match.control, orientation: this.match.orientation, fen }); }
  claimDraw(move) { return this.action("claim_draw", this.turn(), move); }
  agreeDraw() {
    if (!this.match.game.drawOffer) this.action("offer_draw", this.turn());
    return this.action("accept_draw", this.match.game.drawOffer === "w" ? "b" : "w");
  }
  pgn() {
    const rules = this.rules(), result = this.match.game.result;
    rules.game.setHeader("Result", !result || result.reason === "aborted" ? "*" : result.winner === "w" ? "1-0" : result.winner === "b" ? "0-1" : "1/2-1/2");
    return rules.game.pgn();
  }
}
