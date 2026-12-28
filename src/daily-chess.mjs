import { StandardGame } from "./chess-rules.mjs";

const KEY = "karo.daily-chess.v1";
const safeRead = (storage) => { try { const value = JSON.parse(storage?.getItem(KEY) ?? "null"); return Array.isArray(value) ? value : []; } catch { return []; } };
export class DailyChessStore {
  constructor(storage, { now = Date.now, id = () => crypto.randomUUID() } = {}) { this.storage = storage; this.now = now; this.id = id; this.games = safeRead(storage); }
  persist() { try { this.storage?.setItem(KEY, JSON.stringify(this.games)); return Boolean(this.storage); } catch { return false; } }
  create({ color = "w", fen } = {}) {
    if (!["w", "b"].includes(color)) throw new RangeError("Ungültige Farbe.");
    const rules = new StandardGame(fen);
    const game = { id: this.id(), createdAt: this.now(), updatedAt: this.now(), color, initialFen: rules.fen(), moves: [], status: "active", notifiedFor: null };
    this.games.unshift(game); this.persist(); return game;
  }
  open(id) { return this.games.find((game) => game.id === id) ?? null; }
  rules(id) { const game = this.open(id); if (!game) return null; const rules = new StandardGame(game.initialFen); for (const move of game.moves) if (!rules.move(move)) throw new Error("Gespeicherte Zugfolge ist beschädigt."); return rules; }
  move(id, input) { const game = this.open(id); if (!game || game.status !== "active") return false; const rules = this.rules(id), move = rules.move(input); if (!move) return false; game.moves.push({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) }); game.updatedAt = this.now(); game.notifiedFor = null; if (rules.status().ended) game.status = "finished"; this.persist(); return true; }
  resign(id) { const game = this.open(id); if (!game || game.status !== "active") return false; game.status = "resigned"; game.resignedBy = this.rules(id).turn(); game.updatedAt = this.now(); this.persist(); return true; }
  agreeDraw(id) { const game = this.open(id); if (!game || game.status !== "active") return false; game.status = "draw-agreed"; game.updatedAt = this.now(); this.persist(); return true; }
  notificationDue(id) { const game = this.open(id); if (!game || game.status !== "active") return false; const due = game.moves.length > 0 && this.rules(id).turn() === game.color; if (due && game.notifiedFor !== game.moves.length) { game.notifiedFor = game.moves.length; this.persist(); return true; } return false; }
  pgn(id) { const rules = this.rules(id), game = this.open(id); rules.game.setHeader("Event", "Lokales Daily Chess"); rules.game.setHeader("Result", game.status === "resigned" ? (game.resignedBy === "w" ? "0-1" : "1-0") : game.status === "draw-agreed" ? "1/2-1/2" : rules.status().ended ? (rules.status().reason === "checkmate" ? (rules.turn() === "w" ? "0-1" : "1-0") : "1/2-1/2") : "*"); return rules.game.pgn(); }
}
