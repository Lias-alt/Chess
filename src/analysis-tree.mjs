import { StandardGame } from "./chess-rules.mjs";

export class AnalysisTree {
  constructor(fen) {
    const game = new StandardGame(fen);
    this.nodes = new Map([[0, { id: 0, parent: null, fen: game.fen(), children: [], comment: "", marks: "", evaluation: null, engineEvaluation: null, engineCandidates: [], engineTerminal: null }]]);
    this.cursor = 0; this.nextId = 1; this.headers = {};
  }
  get current() { return this.nodes.get(this.cursor); }
  path(id = this.cursor) {
    const path = []; let node = this.nodes.get(id);
    if (!node) throw new Error("Unbekannte Variante");
    while (node.parent !== null) { path.unshift(node); node = this.nodes.get(node.parent); }
    return path;
  }
  game(id = this.cursor) {
    const game = new StandardGame(this.nodes.get(0).fen);
    for (const node of this.path(id)) if (!game.move(node.san)) throw new Error("Ungültiger Analysezug");
    return game;
  }
  move(input) {
    const game = this.game(), move = game.move(input);
    if (!move) return false;
    const existing = this.current.children.map((id) => this.nodes.get(id)).find((n) => n.san === move.san);
    if (existing) { this.cursor = existing.id; return true; }
    const id = this.nextId++, node = { id, parent: this.cursor, san: move.san, fen: game.fen(), children: [], comment: "", marks: "", evaluation: null, engineEvaluation: null, engineCandidates: [], engineTerminal: null };
    this.current.children.push(id); this.nodes.set(id, node); this.cursor = id; return true;
  }
  go(id) { if (!this.nodes.has(id)) return false; this.cursor = id; return true; }
  promote(id) {
    const node = this.nodes.get(id); if (!node || node.parent === null) return false;
    const siblings = this.nodes.get(node.parent).children;
    siblings.splice(siblings.indexOf(id), 1); siblings.unshift(id); return true;
  }
  remove(id) {
    const node = this.nodes.get(id); if (!node || node.parent === null) return false;
    const drop = (n) => { for (const child of this.nodes.get(n).children) drop(child); this.nodes.delete(n); };
    const parent = this.nodes.get(node.parent); parent.children = parent.children.filter((n) => n !== id);
    drop(id); if (!this.nodes.has(this.cursor)) this.cursor = parent.id; return true;
  }
}

export function fenEditor(fen) {
  const [placement, turn = "w", castle = "-", ep = "-", half = "0", full = "1"] = fen.split(/\s+/);
  const squares = {};
  placement.split("/").forEach((row, i) => {
    let file = 0;
    for (const char of row) {
      if (/\d/.test(char)) file += Number(char);
      else { squares["abcdefgh"[file] + (8 - i)] = char; file++; }
    }
  });
  return { squares, turn, castle, ep, half, full };
}
export function editorFen({ squares, turn, castle, ep, half = "0", full = "1" }) {
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "", empty = 0;
    for (const file of "abcdefgh") {
      const piece = squares[file + rank];
      if (!piece) empty++;
      else { if (empty) row += empty; empty = 0; row += piece; }
    }
    if (empty) row += empty; rows.push(row);
  }
  return `${rows.join("/")} ${turn} ${castle || "-"} ${ep || "-"} ${half} ${full}`;
}
