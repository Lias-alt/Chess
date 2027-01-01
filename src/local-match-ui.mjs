import { timeControl, timePresets } from "./local-matches.mjs";
import { queueAnalysisPgn } from "./profile-history.mjs";
import { DailyChessStore } from "./daily-chess.mjs";
import { AI_BOT_LEVELS } from "./chess-bot.mjs";

export function initLocalMatchControls(doc, game, refreshBoard) {
  const root = doc.querySelector("#local-match-controls");
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; n.className = cls; return n; };
  const button = (text, fn, primary = false) => { const n = el("button", text, `button ${primary ? "button-primary" : "button-secondary"}`); n.type = "button"; n.onclick = fn; return n; };
  const field = (text, input) => { const n = el("label", text); n.append(input); return n; };
  const select = (options) => { const n = el("select"); for (const [value, text] of options) { const o = el("option", text); o.value = value; n.append(o); } return n; };
  const status = el("p"); status.setAttribute("role", "status");
  const daily = new DailyChessStore(doc.defaultView.localStorage);
  const dailyPanel = el("section", "", "panel daily-panel");
  const dailyHeading = el("h2", "Daily Chess · lokal");
  const dailyNote = el("p", "Eine lokale Partie pro Zugphase. Kein Online-Gegner und keine Synchronisierung.", "small muted");
  const dailyList = el("div", "", "analysis-panel");
  const newDaily = button("Neue Daily-Partie", () => { const item = daily.create({ color: color.value === "random" ? (Math.random() < .5 ? "w" : "b") : color.value }); game.start({ control: null, orientation: item.color, mode: "daily", dailyId: item.id }); status.textContent = "Lokale Daily-Partie gestartet."; refreshBoard(true); refresh(); });
  dailyPanel.append(dailyHeading, dailyNote, newDaily, dailyList);
  const form = el("form", "", "analysis-controls"), mode = select([["free", "Ohne Uhr"], ...Object.keys(timePresets).map((k) => [k, k]), ["custom", "Eigene Zeitkontrolle"]]);
  const opponent = select([["ai-bot", "Gegen KI-Bot (Stockfish)"], ["bot", "Gegen Bot · lokal"], ["local", "Zwei Personen · lokal"]]);
  const aiLevel = select(AI_BOT_LEVELS.map((l) => [l.id, l.label]));
  aiLevel.value = "1200";
  const level = select([["easy", "Einfach"], ["medium", "Mittel"], ["hard", "Anspruchsvoll"]]);
  const preset = select([]), base = el("input"), increment = el("input");
  for (const [n, value, min, max] of [[base, "300", "30", "10800"], [increment, "0", "0", "60"]]) { n.type = "number"; n.value = value; n.min = min; n.max = max; n.step = "1"; }
  const color = select([["w", "Weiß unten"], ["b", "Schwarz unten"], ["random", "Zufällig"]]);
  const presetField = field("Vorgabe", preset), baseField = field("Grundzeit in Sekunden", base), incrementField = field("Inkrement in Sekunden", increment);
  function updateOptions() {
    preset.replaceChildren();
    for (const [b, i] of timePresets[mode.value] ?? []) { const o = el("option", `${b} s + ${i} s`); o.value = `${b},${i}`; preset.append(o); }
    presetField.hidden = !timePresets[mode.value]; baseField.hidden = incrementField.hidden = mode.value !== "custom";
    base.disabled = increment.disabled = mode.value !== "custom";
  }
  mode.onchange = updateOptions; updateOptions();
  const start = el("button", "Partie starten", "button button-primary"); start.type = "submit";
  const aiLevelField = field("KI-Spielstärke", aiLevel);
  const levelField = field("Bot-Stufe", level);
  const syncOpponent = () => {
    aiLevelField.hidden = opponent.value !== "ai-bot";
    levelField.hidden = opponent.value !== "bot";
  };
  opponent.onchange = syncOpponent;
  syncOpponent();
  form.append(field("Gegner", opponent), aiLevelField, levelField, field("Spielmodus", mode), presetField, baseField, incrementField, field("Farbe", color), start);
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      const [b, i] = mode.value === "custom" ? [Number(base.value), Number(increment.value)] : preset.value.split(",").map(Number);
      const control = mode.value === "free" ? null : timeControl(b, i, mode.value);
      const orientation = color.value === "random" ? (Math.random() < .5 ? "w" : "b") : color.value;
      const isAi = opponent.value === "ai-bot";
      const isBot = opponent.value === "bot" || isAi;
      game.start({
        control,
        orientation,
        mode: opponent.value,
        bot: isBot ? { color: orientation === "w" ? "b" : "w", level: isAi ? aiLevel.value : level.value, kind: isAi ? "ai" : "local" } : null,
      });
      status.textContent = isAi ? `KI-Partie (${aiLevel.options[aiLevel.selectedIndex]?.textContent}) gestartet.` : "Neue lokale Partie gestartet.";
      refreshBoard(true);
      refresh();
    } catch (error) { status.textContent = error.message; }
  };
  const clocks = el("div", "", "local-clocks"), white = el("strong"), black = el("strong"); clocks.append(white, black);
  const actions = el("div", "", "chess-actions"), history = el("details", "", "analysis-panel");
  const act = (type, color) => {
    status.textContent = game.action(type, color) ? "Aktion ausgeführt." : "Diese Aktion ist in der aktuellen Partie nicht möglich.";
    refreshBoard(); refresh();
  };
  const resignWhiteBtn = button("Weiß gibt auf", () => act("resign", "w"));
  const resignBlackBtn = button("Schwarz gibt auf", () => act("resign", "b"));
  const offerDrawBtn = button("Remis anbieten", () => act("offer_draw", game.turn()));
  const acceptDrawBtn = button("Remis annehmen", () => act("accept_draw", game.match.game.drawOffer === "w" ? "b" : "w"));
  const declineDrawBtn = button("Remis ablehnen", () => act("decline_draw", game.match.game.drawOffer === "w" ? "b" : "w"));
  const abortBtn = button("Partie abbrechen", () => act("abort", game.turn()));
  actions.append(resignWhiteBtn, resignBlackBtn, offerDrawBtn, acceptDrawBtn, declineDrawBtn, abortBtn);
  const setup = el("details", "", "local-match-setup");
  setup.append(el("summary", "Neue Partie einrichten (KI-Bot, Bot oder lokal)"), form);
  root.append(setup, status, clocks);
  root.append(dailyPanel);
  const workspace = doc.querySelector("#view-play .chess-workspace");
  workspace.after(actions, history);
  function clockText(ms) { const seconds = Math.ceil(ms / 1000); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`; }
  function showClocks() {
    const time = game.clocks(); clocks.hidden = !time;
    if (time) { white.textContent = `Weiß ${clockText(time.w)}`; black.textContent = `Schwarz ${clockText(time.b)}`; }
  }
  function labelMatchMode(match) {
    if (match.mode === "ai-bot") return `KI-Bot · ${match.bot?.level ?? "1200"}`;
    if (match.mode === "bot") return `Bot · ${match.bot?.level ?? "Einfach"}`;
    if (match.mode === "daily") return "Daily Chess";
    return "Lokal zu zweit";
  }
  function refresh() {
    const expanded = history.open;
    const ended = Boolean(game.match.game.result);
    const hasOffer = Boolean(game.match.game.drawOffer);
    const hasMoves = game.match.game.moves.length > 0;
    resignWhiteBtn.disabled = ended;
    resignBlackBtn.disabled = ended;
    offerDrawBtn.disabled = ended || hasOffer;
    acceptDrawBtn.disabled = ended || !hasOffer;
    declineDrawBtn.disabled = ended || !hasOffer;
    acceptDrawBtn.hidden = !hasOffer;
    declineDrawBtn.hidden = !hasOffer;
    abortBtn.disabled = ended || hasMoves;
    abortBtn.hidden = hasMoves && !ended;
    showClocks(); history.replaceChildren(el("summary", "Gespeicherte Partien")); history.open = expanded;
    for (const match of [...game.data.matches].reverse()) {
      const row = el("div", "", "analysis-node");
      const result = match.game.result ? `${match.game.result.reason}${match.game.result.winner ? ` · ${match.game.result.winner === "w" ? "Weiß" : "Schwarz"} gewinnt` : ""}` : "Läuft";
      row.append(el("p", `${labelMatchMode(match)} · ${new Date(match.createdAt).toLocaleString()} · ${match.control ? match.control.category : "Ohne Uhr"} · ${result}${match.id === game.data.active ? " · Aktiv" : ""}`),
        button("Fortsetzen / öffnen", () => { game.open(match.id); refreshBoard(true); refresh(); }));
      if (match.id === game.data.active) {
        row.append(button("Partie analysieren", () => {
          queueAnalysisPgn(game.pgn(), { autoReview: true, playerColor: match.orientation || "w", source: match.mode });
          doc.defaultView.location.hash = "#analysis";
        }, true));
      }
      history.append(row);
    }
    dailyList.replaceChildren();
    for (const item of daily.games) {
      const rules = daily.rules(item.id), due = daily.notificationDue(item.id);
      const row = el("div", "", "analysis-node");
      const next = item.status !== "active" ? "Beendet" : rules.turn() === item.color ? "Dein Zug steht an" : "Warte auf den nächsten Zug";
      row.append(el("p", `${item.status === "active" ? "Lokal · aktiv" : item.status === "resigned" ? "Aufgegeben" : item.status === "draw-agreed" ? "Remis vereinbart" : "Beendet"} · ${next} · ${rules.history().length} Halbzüge`));
      if (due) { const notice = el("p", "Du bist in einer gespeicherten Daily-Partie am Zug.", "small"); notice.setAttribute("role", "status"); row.append(notice); }
      row.append(button("Fortsetzen", () => { game.start({ orientation: item.color, mode: "daily", dailyId: item.id, fen: item.initialFen }); for (const move of item.moves) game.move(move); status.textContent = "Lokale Daily-Partie fortgesetzt."; refreshBoard(true); refresh(); }));
      row.append(button("PGN anzeigen", () => { doc.querySelector("#notation-output").value = daily.pgn(item.id); status.textContent = "Daily-PGN steht im Notationsfeld."; }));
      row.append(button("FEN anzeigen", () => { doc.querySelector("#notation-output").value = rules.fen(); status.textContent = "Daily-FEN steht im Notationsfeld."; }));
      if (item.status === "active") row.append(button("Aufgeben", () => { daily.resign(item.id); refresh(); }), button("Remis vereinbaren", () => { daily.agreeDraw(item.id); refresh(); }));
      dailyList.append(row);
    }
    if (!daily.games.length) dailyList.append(el("p", "Noch keine Daily-Partien.", "small muted"));
  }
  doc.addEventListener("karo-resume-local-match", event => {
    if (!game.open(event.detail?.id)) return;
    doc.dispatchEvent(new doc.defaultView.CustomEvent("karo-open-play-subview", { detail: { screen: "play-local" } }));
    refreshBoard(true);
    refresh();
  });
  const timer = doc.defaultView.setInterval(() => { if (game.tick()) { refreshBoard(); refresh(); } else showClocks(); }, 250);
  refresh(); return { refresh, daily, stop: () => doc.defaultView.clearInterval(timer) };
}
