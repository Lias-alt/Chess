import { Chess } from "chess.js";

const positionKey = (fen) => fen.split(" ").slice(0, 4).join(" ");
const halfmoves = (fen) => Number(fen.split(" ")[4]);

// The UI and future room coordinator share this rules boundary. No UI state is authoritative.
export class StandardGame {
  constructor(fen) { this.load(fen); }

  load(fen) {
    const next = new Chess();
    if (fen !== undefined && fen !== null) next.load(fen.trim());
    this.game = next;
    this.initialFen = next.fen();
    this.positions = [positionKey(this.initialFen)];
    this.adjudication = null;
  }

  reset() { this.load(this.initialFen); }
  newGame() { this.load(); }
  fen() { return this.game.fen(); }
  pgn() {
    const status = this.status();
    const result = status.reason === "checkmate" ? (status.turn === "w" ? "0-1" : "1-0") : status.ended ? "1/2-1/2" : "*";
    this.game.setHeader("Result", result);
    return this.game.pgn();
  }
  history() { return this.game.history({ verbose: true }); }
  turn() { return this.game.turn(); }
  piece(square) { return this.game.get(square); }
  moves(square) {
    if (this.status().ended) return [];
    return this.game.moves({ ...(square ? { square } : {}), verbose: true });
  }

  status() {
    const turn = this.game.turn();
    if (this.adjudication) return { turn, ended: true, reason: this.adjudication, claimable: false };
    if (this.game.isCheckmate()) return { turn, ended: true, reason: "checkmate", claimable: false };
    if (this.game.isStalemate()) return { turn, ended: true, reason: "stalemate", claimable: false };
    if (this.game.isInsufficientMaterial()) return { turn, ended: true, reason: "material", claimable: false };
    const key = positionKey(this.fen());
    const repetitions = this.positions.filter((position) => position === key).length;
    if (repetitions >= 5) return { turn, ended: true, reason: "fivefold", claimable: false };
    if (halfmoves(this.fen()) >= 150) return { turn, ended: true, reason: "seventyfive", claimable: false };
    const claimable = repetitions >= 3 || halfmoves(this.fen()) >= 100;
    return { turn, ended: false, reason: this.game.isCheck() ? "check" : "playing", claimable };
  }

  move(input) {
    if (this.status().ended) return null;
    try {
      const move = this.game.move(input);
      this.positions.push(positionKey(this.fen()));
      return move;
    } catch { return null; }
  }

  undo() {
    if (this.adjudication) { this.adjudication = null; return true; }
    const move = this.game.undo();
    if (!move) return false;
    this.positions.pop();
    return true;
  }

  claimDraw(intendedMove) {
    if (this.status().ended) return false;
    let fen = this.fen();
    if (intendedMove) {
      const trial = new Chess();
      try { trial.load(fen); trial.move(intendedMove); } catch { return false; }
      fen = trial.fen();
    }
    const key = positionKey(fen);
    const count = this.positions.filter((position) => position === key).length + (intendedMove ? 1 : 0);
    if (count < 3 && halfmoves(fen) < 100) return false;
    this.adjudication = count >= 3 ? "threefold" : "fifty";
    return true;
  }

  agreeDraw() {
    if (this.status().ended) return false;
    this.adjudication = "agreement";
    return true;
  }
}

/**
 * Pure read-only snapshot generator for live move scrubbing.
 * Replays moves[0..targetPly-1] on a fresh StandardGame so the active game is never mutated.
 */
export function replayToPly(initialFen, history = [], targetPly = null) {
  const total = Array.isArray(history) ? history.length : 0;
  const clamped = targetPly === null || targetPly === undefined
    ? total
    : Math.max(0, Math.min(total, Math.trunc(Number(targetPly))));
  const rules = new StandardGame(initialFen);
  let lastMove = null;
  for (let i = 0; i < clamped; i++) {
    const mv = history[i];
    if (!mv) break;
    const applied = rules.move(typeof mv === "string" ? mv : { from: mv.from, to: mv.to, ...(mv.promotion ? { promotion: mv.promotion } : {}) });
    if (!applied) break;
    lastMove = applied;
  }
  return {
    ply: clamped,
    total,
    isLive: clamped >= total,
    fen: rules.fen(),
    rules,
    history: rules.history(),
    lastMove,
    status: rules.status(),
  };
}
