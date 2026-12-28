import { AnalysisTree } from "./analysis-tree.mjs";
import { StandardGame } from "./chess-rules.mjs";

export const MAX_PGN_BYTES = 1_000_000;
const results = new Set(["1-0", "0-1", "1/2-1/2", "*"]);
const unescapeTag = (s) => s.replace(/\\([\\"])/g, "$1");
const escapeTag = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');

export function importPgn(text) {
  if (new TextEncoder().encode(text).length > MAX_PGN_BYTES) throw new Error("PGN überschreitet 1 MB.");
  const tokens = text.match(/\[(?:[^\]\\]|\\.)*\]|\{[^}]*\}|;[^\n]*|\(|\)|[^\s()[\]{};]+/g) ?? [];
  if (tokens.length > 20000) throw new Error("Zu viele PGN-Elemente.");
  const games = []; let tree = null, headers = {}, stack = [], hasMoves = false;
  const ensure = () => { if (!tree) { tree = new AnalysisTree(headers.FEN); tree.headers = { ...headers }; } return tree; };
  const finish = () => { if (tree && hasMoves) { games.push(tree); if (games.length > 100) throw new Error("Zu viele Partien."); } tree = null; headers = {}; stack = []; hasMoves = false; };
  for (const token of tokens) {
    if (token.startsWith("[")) {
      if (hasMoves && !stack.length) finish();
      const match = token.match(/^\[(\w+)\s+"((?:\\.|[^"])*)"\]$/);
      if (!match) throw new Error("Ungültiger PGN-Header.");
      headers[match[1]] = unescapeTag(match[2]); continue;
    }
    if (token.startsWith("{") || token.startsWith(";")) {
      const t = ensure(); const value = token.startsWith("{") ? token.slice(1, -1) : token.slice(1);
      const marks = value.match(/\[%csl\s+([^\]]+)\]/);
      if (marks) t.current.marks = marks[1];
      const name = value.match(/\[%name\s+([^\]]+)\]/);
      if (name) t.current.name = name[1];
      const evaluation = value.match(/\[%eval\s+([+#-]?\d+(?:\.\d+)?)\]/);
      if (evaluation) t.current.engineEvaluation = evaluation[1].startsWith("#") ? { mate: Number(evaluation[1].slice(1)) } : { cp: Math.round(Number(evaluation[1]) * 100), perspective: "white" };
      const note = value.replace(/\[%(?:csl|name|eval)\s+[^\]]+\]/g, "").trim();
      t.current.comment = [t.current.comment, note].filter(Boolean).join(" "); continue;
    }
    if (token === "(") {
      const t = ensure();
      if (t.current.parent === null || stack.length >= 64) throw new Error("Ungültige Variante.");
      stack.push(t.cursor); t.go(t.current.parent); continue;
    }
    if (token === ")") { if (!stack.length) throw new Error("Unerwartete Variantenklammer."); ensure().go(stack.pop()); continue; }
    if (results.has(token)) { if (!stack.length) { if (tree) tree.headers.Result = token; finish(); } continue; }
    const san = token.replace(/^\d+\.(?:\.\.)?/, "").replace(/[!?]+$/, "");
    if (!san || /^\$\d+$/.test(san) || san === "...") continue;
    if (!ensure().move(san)) throw new Error(`Ungültiger PGN-Zug: ${san.slice(0, 30)}`);
    hasMoves = true;
  }
  if (stack.length) throw new Error("Nicht geschlossene Variante.");
  finish();
  if (!games.length) throw new Error("Keine Partie mit Zügen gefunden.");
  for (const game of games) game.go(0);
  return games;
}

export function exportPgn(tree) {
  const headers = { ...tree.headers };
  const initial = tree.nodes.get(0).fen;
  if (initial !== new StandardGame().fen()) { headers.SetUp = "1"; headers.FEN = initial; }
  const result = results.has(headers.Result) ? headers.Result : "*";
  headers.Result = result;
  const evalValue = (node) => node.engineEvaluation?.mate !== undefined ? `[%eval #${node.engineEvaluation.mate}]` : Number.isFinite(node.engineEvaluation?.cp) ? `[%eval ${(node.engineEvaluation.cp / 100).toFixed(2)}]` : "";
  const comment = (node) => [node.comment, node.marks ? `[%csl ${node.marks}]` : "", node.name ? `[%name ${node.name.replace(/\]/g, "")}]` : "", evalValue(node)].filter(Boolean).join(" ").replace(/[{}]/g, " ");
  const branch = (node) => {
    const parentFen = tree.nodes.get(node.parent).fen.split(" ");
    const prefix = `${parentFen[5]}${parentFen[1] === "w" ? "." : "..."}`;
    const note = comment(node);
    return `${prefix} ${node.san}${note ? ` {${note}}` : ""}`;
  };
  const continuation = (id) => {
    const children = tree.nodes.get(id).children.map((n) => tree.nodes.get(n));
    if (!children.length) return "";
    const [main, ...others] = children;
    return [branch(main), ...others.map((n) => `(${[branch(n), continuation(n.id)].filter(Boolean).join(" ")})`), continuation(main.id)].filter(Boolean).join(" ");
  };
  const rootNote = comment(tree.nodes.get(0));
  return Object.entries(headers).map(([k, v]) => `[${k} "${escapeTag(v)}"]`).join("\n") + "\n\n" +
    [rootNote ? `{${rootNote}}` : "", continuation(0), result].filter(Boolean).join(" ");
}
