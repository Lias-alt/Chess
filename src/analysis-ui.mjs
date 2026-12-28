import { Chessboard, INPUT_EVENT_TYPE } from "cm-chessboard/src/Chessboard.js";
import { Markers, MARKER_TYPE } from "cm-chessboard/src/extensions/markers/Markers.js";
import { StandardGame } from "./chess-rules.mjs";
import { AnalysisTree, fenEditor, editorFen } from "./analysis-tree.mjs";
import { importPgn, exportPgn, MAX_PGN_BYTES } from "./analysis-pgn.mjs";
import { AnalysisEngine, localSearchInfo } from "./analysis-engine.mjs";
import { takeAnalysisPgn } from "./profile-history.mjs";

const clients = new WeakMap();
export function stopAnalysis(doc = document) { clients.get(doc)?.(); }

export function initAnalysis(doc) {
  const root = doc.querySelector("#analysis-module");
  if (!root) return;
  if (root.dataset.ready) { doc.dispatchEvent(new Event("karo-analysis-import")); return; }
  root.dataset.ready = "true";
  let tree = new AnalysisTree(), board, flipped = false, editor = null, selected = null, message = "", games = [], gameIndex = 0, pgnDraft = "";
  const engine = new AnalysisEngine();
  let engineStatus = "idle", engineError = "";
  clients.set(doc, () => { engine.stop(); if (engineStatus === "running") engineStatus = "cancelled"; });
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; n.className = cls; return n; };
  const button = (text, fn) => { const n = el("button", text, "button button-secondary"); n.type = "button"; n.onclick = fn; return n; };
  const field = (label, input) => { const n = el("label", label); n.append(input); return n; };
  const select = (values, value) => { const n = el("select"); for (const [v, title] of values) { const o = el("option", title); o.value = v; n.append(o); } n.value = value; return n; };
  const input = (value = "") => { const n = el("input"); n.value = value; return n; };
  const showError = (error) => { message = error.message || "Vorgang fehlgeschlagen."; render(); };
  const clearEngineState = () => { engine.stop(); engineStatus = "idle"; engineError = ""; };
  const go = (id) => { if (tree.go(id)) clearEngineState(); editor = null; message = ""; render(); };
  const move = (m) => { if (!tree.move(m)) message = "Dieser Zug ist nicht legal."; else { clearEngineState(); message = ""; } render(); };
  function startAnalysis(depth = 3, timeMs = 1500) {
    if (editor) return;
    const fen = tree.current.fen; engineStatus = "running";
    const live = root.querySelector("[data-engine-progress]"); if (live) live.textContent = "Analyse startet …";
    engine.analyze(fen, { depth, timeMs, onProgress: (progress) => {
      const progressNode = root.querySelector("[data-engine-progress]");
      if (progressNode) progressNode.textContent = `Tiefe ${progress.completedDepth || progress.depth} · ${progress.nodes.toLocaleString("de-DE")} Knoten · ${progress.elapsedMs} ms`;
    } }).then((result) => {
      if (tree.current.fen !== fen) return;
      engineStatus = "done";
      tree.current.engineTerminal = result.terminal ?? null;
      tree.current.engineEvaluation = result.bestMove ? { cp: result.bestMove.scoreCp, perspective: "white", mate: result.bestMove.mate } : null;
      tree.current.engineCandidates = result.candidates; render();
    }).catch((error) => { if (error.name === "AbortError") return; engineStatus = "error"; engineError = error.message; render(); });
  }
  function render() {
    if (board) { board.destroy(); board = null; }
    root.replaceChildren();
    const status = el("p", message, "learning-feedback"); status.setAttribute("role", "status"); root.append(status);
    const workspace = el("div", "", "learning-workspace analysis-workspace"), boardNode = el("div", "", "learning-board");
    workspace.append(boardNode); root.append(workspace);
    const controls = el("div", "", "analysis-controls"); workspace.append(controls);
    const fen = editor ? editorFen(editor) : tree.current.fen;
    controls.append(button("Brett drehen", () => { flipped = !flipped; render(); }));
    if (!editor) {
      controls.append(button("Zurück", () => { if (tree.current.parent !== null) go(tree.current.parent); }),
        button("Vorwärts", () => { if (tree.current.children.length) go(tree.current.children[0]); }),
        button("Stellung bearbeiten", () => { editor = fenEditor(fen); selected = null; render(); }),
        button("Leeres Brett", () => { editor = fenEditor("8/8/8/8/8/8/8/8 w - - 0 1"); selected = null; render(); }));
      const form = el("form", "", "learning-move-form"), moves = select(tree.game().moves().map((m) => [m.san, m.san]), "");
      form.append(field("Zug auswählen", moves)); const send = el("button", "Zug ausführen", "button button-primary"); send.type = "submit"; form.append(send);
      form.onsubmit = (e) => { e.preventDefault(); move(moves.value); }; controls.append(form);
      const enginePanel = el("section", "", "analysis-engine-panel");
      enginePanel.append(el("h2", localSearchInfo.name), el("p", "Eigenentwicklung als Zwischenlösung · Bewertungen sind nicht kalibriert", "small muted"));
      const depth = select([["1", "Tiefe 1"], ["2", "Tiefe 2"], ["3", "Tiefe 3"], ["4", "Tiefe 4"], ["5", "Tiefe 5"]], "3");
      const time = select([["300", "300 ms"], ["700", "700 ms"], ["1500", "1,5 s"], ["3000", "3 s"]], "1500");
      const progress = el("p", engineStatus === "running" ? "Analyse läuft …" : engineStatus === "error" ? `Fehler: ${engineError}` : engineStatus === "cancelled" ? "Analyse abgebrochen." : "Bereit", "small"); progress.dataset.engineProgress = "true"; progress.setAttribute("role", "status"); progress.setAttribute("aria-live", "polite");
      enginePanel.append(field("Suchtiefe", depth), field("Zeitlimit", time), progress,
        button("Jetzt analysieren", () => startAnalysis(Number(depth.value), Number(time.value))),
        button("Analyse abbrechen", () => { engine.stop(); engineStatus = "cancelled"; progress.textContent = "Analyse abgebrochen."; }));
      const result = tree.current.engineEvaluation;
      if (tree.current.engineTerminal) enginePanel.append(el("p", tree.current.engineTerminal === "checkmate" ? "Schachmatt · keine Kandidatenzüge" : "Remisstellung · keine Kandidatenzüge", "engine-score"));
      if (result) {
        const mate = result.mate !== null && result.mate !== undefined;
        enginePanel.append(el("p", mate ? `Matt in ${Math.abs(result.mate)} · ${result.mate > 0 ? "Weiß setzt matt" : "Schwarz setzt matt"}` : `Bewertung: ${result.cp >= 0 ? "+" : ""}${(result.cp / 100).toFixed(2)} aus Sicht Weiß · ${-result.cp >= 0 ? "+" : ""}${(-result.cp / 100).toFixed(2)} aus Sicht Schwarz`, "engine-score"));
        const candidates = el("ol", "", "engine-candidates");
        for (const candidate of tree.current.engineCandidates) { const item = el("li"), score = candidate.mate !== null ? `Matt ${Math.abs(candidate.mate)}` : `${candidate.scoreCp >= 0 ? "+" : ""}${(candidate.scoreCp / 100).toFixed(2)}`; item.append(button(`${candidate.san} · ${score}`, () => move(candidate.san))); candidates.append(item); }
        enginePanel.append(candidates);
      }
      controls.append(enginePanel);
      if (engineStatus === "idle" && !tree.current.engineEvaluation) queueMicrotask(() => { if (!editor && tree.current.fen === fen && engineStatus === "idle") startAnalysis(2, 700); });
    } else {
      const piece = select([["", "Entfernen"], ...[..."KQRBNPkqrbnp"].map((p) => [p, p])], "K");
      const square = select([..."abcdefgh"].flatMap((f) => [..."12345678"].map((r) => [f+r, f+r])), "e1");
      const place = (sq) => { if (piece.value) editor.squares[sq] = piece.value; else delete editor.squares[sq]; render(); };
      const source = select([["", "Kein Ausgangsfeld"], ...["abcdefgh"].flatMap((files) => [...files].flatMap((f) => [..."12345678"].map((r) => [f+r, f+r])))], "");
      controls.append(field("Figur (Großbuchstaben = Weiß)", piece), field("Feld", square), button("Feld bearbeiten", () => place(square.value)), field("Figur von Feld verschieben", source),
        button("Von dort auf Feld verschieben", () => { if (source.value && editor.squares[source.value] && source.value !== square.value) { editor.squares[square.value] = editor.squares[source.value]; delete editor.squares[source.value]; render(); } }));
      const turn = select([["w", "Weiß"], ["b", "Schwarz"]], editor.turn), castle = input(editor.castle), ep = input(editor.ep);
      turn.onchange = () => { editor.turn = turn.value; }; castle.oninput = () => { editor.castle = castle.value || "-"; }; ep.oninput = () => { editor.ep = ep.value || "-"; };
      controls.append(field("Seite am Zug", turn), field("Rochaderechte (KQkq oder -)", castle), field("En passant (Feld oder -)", ep),
        button("Stellung übernehmen", () => { try { tree = new AnalysisTree(editorFen(editor)); clearEngineState(); editor = null; message = "Stellung übernommen."; render(); } catch { message = "Ungültige Stellung. Prüfe Könige, Bauern und FEN-Felder."; render(); } }),
        button("Bearbeitung abbrechen", () => { editor = null; render(); }));
      boardNode.onclick = (e) => { const sq = e.target.closest("[data-square]")?.getAttribute("data-square"); if (sq) place(sq); };
    }
    try {
      board = new Chessboard(boardNode, { position: fen, orientation: flipped ? "b" : "w", assetsUrl: "/vendor/cm-chessboard/assets/", style: { cssClass: "karo", animationDuration: 0 }, extensions: [{ class: Markers, props: { autoMarkers: null } }] });
      if (!editor) for (const mark of tree.current.marks.split(",").filter(Boolean)) board.addMarker(MARKER_TYPE.square, mark.slice(1));
      if (!editor) board.enableMoveInput((event) => {
        if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return tree.game().moves(event.squareFrom).length > 0;
        if (event.type === INPUT_EVENT_TYPE.validateMoveInput) {
          const candidate = tree.game().moves(event.squareFrom).find((m) => m.to === event.squareTo && (!m.promotion || m.promotion === "q"));
          if (candidate) queueMicrotask(() => move(candidate.san)); return false;
        }
        return true;
      });
    } catch { boardNode.replaceChildren(el("p", "Brett nicht verfügbar. Verwende die Zug- oder Feldauswahl.")); }
    const position = el("section", "", "route-card analysis-panel"); position.append(el("h2", "Stellung und FEN"));
    const fenInput = input(fen); position.append(field("FEN", fenInput), button("FEN laden", () => { try { tree = new AnalysisTree(fenInput.value.trim()); clearEngineState(); editor = null; message = "FEN geladen."; render(); } catch { showError(new Error("Ungültige FEN.")); } }),
      button("FEN kopierbereit anzeigen", () => { fenInput.focus(); fenInput.select(); })); root.append(position);
    const variants = el("section", "", "route-card analysis-panel"); variants.append(el("h2", "Varianten"));
    const list = el("div", "", "analysis-tree");
    const walk = (id, depth) => {
      const n = tree.nodes.get(id), row = el("div", "", "analysis-node"); row.style.paddingInlineStart = `${Math.min(depth, 12) * 10}px`;
      const label = id === 0 ? "Ausgangsstellung" : `${n.name ? n.name + " · " : ""}${n.san}${tree.nodes.get(n.parent).children[0] === id ? " · Hauptvariante" : " · Nebenvariante"}`;
      const b = button(label, () => go(id)); b.setAttribute("aria-current", String(tree.cursor === id)); row.append(b); list.append(row);
      for (const child of n.children) walk(child, depth + 1);
    };
    walk(0, 0); variants.append(list);
    const comment = el("textarea"); comment.value = tree.current.comment;
    const name = input(tree.current.name ?? ""), marks = input(tree.current.marks), evaluation = input(tree.current.evaluation ?? ""); evaluation.type = "number"; evaluation.step = "0.1"; evaluation.min = "-20"; evaluation.max = "20";
    variants.append(field("Variantenname", name));
    variants.append(field("Kommentar zur Stellung", comment), field("Markierte Felder (z. B. Ge4,Rd5)", marks), field("Manuelle Bewertung in Bauernwerten", evaluation),
      button("Anmerkungen speichern", () => {
        if (marks.value && !/^[GRYB][a-h][1-8](,[GRYB][a-h][1-8])*$/.test(marks.value)) return showError(new Error("Ungültige Feldmarkierung."));
        if (evaluation.value && !evaluation.checkValidity()) return showError(new Error("Bewertung muss zwischen -20 und 20 liegen."));
        Object.assign(tree.current, { name: name.value.slice(0, 100), comment: comment.value, marks: marks.value, evaluation: evaluation.value === "" ? null : Number(evaluation.value) }); message = "Anmerkungen gespeichert."; render();
      }));
    if (tree.cursor !== 0) variants.append(button("Zur Hauptvariante machen", () => { tree.promote(tree.cursor); render(); }), button("Variante löschen", () => { tree.remove(tree.cursor); render(); }));
    root.append(variants);
    const graph = el("section", "", "route-card analysis-panel"); graph.append(el("h2", "Bewertungsverlauf"), el("p", "Eigenentwicklung · Suchwerte sind Näherungen, keine kalibrierte Engine-Bewertung.", "muted"));
    const path = [tree.nodes.get(0), ...tree.path()], values = path.filter((n) => n.engineEvaluation?.cp !== undefined || n.evaluation !== null);
    if (!values.length) graph.append(el("p", "Noch keine Bewertungen eingetragen."));
    else {
      const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 300 100"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Manuelle Bewertungen entlang der Variante");
      const line = doc.createElementNS(svg.namespaceURI, "polyline"); line.setAttribute("points", values.map((n) => `${path.indexOf(n) * 280 / Math.max(1, path.length - 1) + 10},${50 - Math.max(-20, Math.min(20, (n.engineEvaluation?.cp ?? n.evaluation * 100) / 100)) * 2}`).join(" ")); line.setAttribute("stroke", "currentColor"); line.setAttribute("fill", "none"); line.setAttribute("stroke-width", "3"); svg.append(line); graph.append(svg);
      for (const n of values) graph.append(el("p", `${n.san ?? "Start"}: ${n.engineEvaluation ? `${(n.engineEvaluation.cp / 100).toFixed(2)} · Engine-Näherung` : `${n.evaluation} · manuell`}`));
    }
    root.append(graph);
    const io = el("section", "", "route-card analysis-panel"), text = el("textarea"); text.placeholder = "PGN einfügen oder Export lesen"; text.value = pgnDraft; text.oninput = () => { pgnDraft = text.value; };
    const file = el("input"); file.type = "file"; file.accept = ".pgn,text/plain";
    file.onchange = async () => { const f = file.files[0]; if (!f) return; if (f.size > MAX_PGN_BYTES) return showError(new Error("PGN überschreitet 1 MB.")); try { pgnDraft = text.value = await f.text(); } catch { showError(new Error("Datei konnte nicht gelesen werden.")); } };
    io.append(el("h2", "PGN importieren und exportieren"), field("PGN-Datei bis 1 MB", file), field("PGN", text),
      button("PGN laden", () => { try { games = importPgn(text.value); gameIndex = 0; tree = games[0]; clearEngineState(); editor = null; message = `${games.length} Partien geladen.`; render(); } catch (e) { showError(e); } }),
      button("PGN exportieren", () => { pgnDraft = text.value = exportPgn(tree); text.focus(); text.select(); }));
    if (games.length > 1) { const choice = select(games.map((g, i) => [String(i), `${i + 1}. ${g.headers.White ?? "Weiß"} – ${g.headers.Black ?? "Schwarz"}`]), String(gameIndex)); choice.onchange = () => { gameIndex = Number(choice.value); tree = games[gameIndex]; clearEngineState(); editor = null; render(); }; io.append(field("Partie auswählen", choice)); }
    root.append(io);
  }
  function loadPending() {
    const pgn = takeAnalysisPgn();
    if (!pgn) return;
    try { games = importPgn(pgn); gameIndex = 0; tree = games[0]; clearEngineState(); editor = null; pgnDraft = pgn; message = "Partie aus dem lokalen Verlauf geladen."; render(); }
    catch (error) { showError(error); }
  }
  doc.addEventListener("karo-analysis-import", loadPending);
  doc.defaultView.addEventListener("pagehide", () => engine.dispose(), { once: true });
  render(); loadPending();
}
