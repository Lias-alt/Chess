import { createTournament, updateDraft, addPlayer, removePlayer, withdrawPlayer, standings, proposeRound, startRound, startPair, markNotStarted, setResult, battleResult, validateTournament, readTournamentStore } from "./local-tournaments.mjs";
import { initLocalBattle } from "./local-battle-ui.mjs";

export function initTournaments(doc, storage) {
  const view = doc.querySelector("#view-play");
  if (!view || doc.querySelector("#local-tournaments")) return;
  const root = doc.createElement("section"); root.id = "local-tournaments"; root.className = "learning-module"; view.append(root);
  const key = "karo.local-tournaments.v1";
  const saved = readTournamentStore(storage, key);
  let events = saved.events, storageIssue = saved.error, selected = -1, proposal = null, editing = false, message = "";
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; n.className = cls; return n; };
  const button = (text, fn) => { const n = el("button", text, "button button-secondary"); n.type = "button"; n.onclick = () => { try { fn(); } catch (e) { message = e.message; render(); } }; return n; };
  const input = (type = "text") => { const n = el("input"); n.type = type; return n; };
  const field = (text, n) => { const label = el("label", text); label.append(n); return label; };
  const select = (options) => { const n = el("select"); for (const [v, label] of options) { const o = el("option", label); o.value = v; n.append(o); } return n; };
  const persist = () => { try { if (storageIssue) throw new Error(storageIssue); events.forEach(validateTournament); storage.setItem(key, JSON.stringify(events)); } catch (error) { message = `Turniere nicht gespeichert: ${error.message}`; } };
  const mutate = (fn) => { fn(); proposal = null; message = ""; persist(); render(); };
  function render() {
    root.replaceChildren(el("h2", "Lokale Turniere"), el("p", "Nur auf diesem Gerät. Paarungen werden vor jeder Runde bestätigt.", "muted"));
    if (storageIssue) {
      root.append(el("p", `Gespeicherte Turniere konnten nicht geladen werden: ${storageIssue}`));
      const raw = el("textarea"); raw.value = saved.raw; raw.readOnly = true;
      root.append(field("Gespeicherte Daten zur Wiederherstellung kopieren", raw), button("Turnierspeicher zurücksetzen", () => {
        if (!doc.defaultView.confirm("Gespeicherte Turnierdaten endgültig löschen?")) return;
        try { storage.setItem(key, "[]"); storageIssue = null; events = []; message = "Turnierspeicher zurückgesetzt."; render(); }
        catch { message = "Lokaler Speicher nicht verfügbar."; root.append(el("p", message)); }
      }));
      return;
    }
    const status = el("p", message); status.setAttribute("role", "status"); root.append(status);
    const setup = el("details", "", "route-card analysis-panel"); setup.append(el("summary", "Turnier erstellen"));
    const form = el("form", "", "analysis-controls"), title = input(), rounds = input("number"), win = input("number"), draw = input("number");
    for (const n of [title, rounds, win, draw]) n.required = true;
    rounds.min = "1"; rounds.max = "9"; rounds.step = "1";
    for (const n of [win, draw]) { n.min = "0"; n.step = "0.5"; }
    const submit = el("button", "Turnier anlegen", "button button-primary"); submit.type = "submit";
    form.append(field("Titel", title), field("Feste Rundenzahl", rounds), field("Punkte für Sieg", win), field("Punkte für Remis", draw), el("p", "Freilos: 1 Punkt · Niederlage: 0 Punkte."), submit);
    form.onsubmit = (e) => { e.preventDefault(); try { mutate(() => { events.push(createTournament({ title: title.value, rounds: Number(rounds.value), win: Number(win.value), draw: Number(draw.value) })); selected = events.length - 1; proposal = null; }); } catch (error) { message = error.message; status.textContent = message; } };
    setup.append(form); root.append(setup);
    if (events.length) {
      const chooser = select(events.map((t, i) => [String(i), t.title])); chooser.value = String(selected < 0 ? 0 : selected);
      chooser.onchange = () => { selected = Number(chooser.value); proposal = null; editing = false; render(); };
      if (selected < 0) selected = 0;
      root.append(field("Turnier auswählen", chooser));
    }
    const t = events[selected];
    if (t) {
      const panel = el("section", "", "route-card analysis-panel");
      panel.append(el("h3", t.title), el("p", `${({ draft: "Entwurf", round: "Runde läuft", between: "Zwischen den Runden", finished: "Abgeschlossen" })[t.status]} · ${t.roundsPlayed.length}/${t.rounds} Runden`));
      if (t.status === "draft") {
        panel.append(button(editing ? "Bearbeitung schließen" : "Turnierdaten bearbeiten", () => { editing = !editing; render(); }));
        if (editing) {
          const edit = el("form", "", "analysis-controls"), title = input(), rounds = input("number"), win = input("number"), draw = input("number");
          title.value = t.title; rounds.value = t.rounds; win.value = t.scoring.win; draw.value = t.scoring.draw;
          for (const n of [title, rounds, win, draw]) n.required = true;
          rounds.min = "1"; rounds.max = "9"; rounds.step = "1";
          for (const n of [win, draw]) { n.min = "0"; n.step = "0.5"; }
          const save = el("button", "Änderungen speichern", "button button-primary"); save.type = "submit";
          edit.append(field("Titel", title), field("Runden", rounds), field("Sieg", win), field("Remis", draw), el("p", "Freilos: 1 Punkt"), save);
          edit.onsubmit = (e) => { e.preventDefault(); try { mutate(() => { updateDraft(t, { title: title.value, rounds: Number(rounds.value), win: Number(win.value), draw: Number(draw.value) }); editing = false; }); } catch (error) { message = error.message; render(); } };
          panel.append(edit);
        }
        const name = input(); name.placeholder = "Teilnehmername";
        panel.append(field("Teilnehmer hinzufügen", name), button("Hinzufügen", () => mutate(() => addPlayer(t, name.value))));
      }
      for (const p of t.players) {
        const row = el("div", "", "analysis-node"); row.append(el("p", p.name + (p.withdrawn ? " · Zurückgezogen" : "")));
        if (t.status === "draft") row.append(button("Entfernen", () => mutate(() => removePlayer(t, p.id))));
        if (["between", "round"].includes(t.status) && !p.withdrawn) row.append(button("Rückzug erfassen", () => {
          const pair = t.status === "round" ? t.roundsPlayed.at(-1).pairs.find((x) => x.white === p.id || x.black === p.id) : null;
          if (pair?.state === "unknown") throw new Error("Bitte zuerst den Startstatus der Partie klären.");
          const effect = pair?.state === "playing" ? "Die laufende Partie zählt als Niederlage." : pair && !pair.result ? "Die noch nicht begonnene Partie entfällt ohne Punkte." : "Abgeschlossene Ergebnisse bleiben erhalten.";
          if (doc.defaultView.confirm(`${p.name} zieht sich zurück. ${effect} Fortfahren?`)) mutate(() => withdrawPlayer(t, p.id));
        }));
        panel.append(row);
      }
      const nameOf = (id) => t.players.find((p) => p.id === id)?.name ?? "Unbekannt";
      if (["draft", "between"].includes(t.status)) {
        panel.append(button("Paarungen vorschlagen", () => { const pairs = proposeRound(t); proposal = { bye: pairs.find((p) => p.bye)?.white ?? null, pairs }; message = "Vorschlag prüfen und Runde ausdrücklich bestätigen."; render(); }));
        if (proposal) {
          panel.append(el("p", "Vorläufiger Vorschlag: zuerst Wiederholungen minimieren, dann Punktabstand. Farbverteilung ist vorläufig.", "muted"));
          const bye = standings(t).find((p) => p.id === proposal.bye);
          if (bye?.byes) panel.append(el("p", "Wiederholtes Freilos: Alle aktiven Teilnehmer hatten bereits mindestens eines.", "muted"));
          if (bye) panel.append(el("p", `Automatisches Freilos für ${bye.name} · 1 Punkt.`));
          for (const p of proposal.pairs) panel.append(el("p", p.bye ? `${nameOf(p.white)} · Freilos` : `${nameOf(p.white)} – ${nameOf(p.black)}${p.repeat ? " · Wiederholung" : ""}`));
          panel.append(button("Runde bestätigen", () => mutate(() => { startRound(t, proposal.bye); proposal = null; })));
        }
      }
      for (const round of t.roundsPlayed) {
        panel.append(el("h4", `Runde ${round.number}`));
        round.pairs.forEach((p, index) => {
          const row = el("div", "", "analysis-node"); row.append(el("p", p.bye ? `${nameOf(p.white)} · Freilos` : `${nameOf(p.white)} – ${nameOf(p.black)}`));
          if (p.result) row.append(el("p", p.result === "bye" ? `Freilos · ${p.awardedPoints ?? 1} Punkte` : p.result === "void" ? "Entfallen · keine Punkte" : `${p.result === "draw" ? "Remis" : `${nameOf(p[p.result])} gewinnt`}${p.termination === "withdrawal" ? " · Rückzug" : ""}`));
          else if (t.status === "round" && round.number === t.roundsPlayed.length) {
            row.append(el("p", p.state === "playing" ? "Läuft" : p.state === "unknown" ? "Startstatus unbekannt" : "Noch nicht begonnen"));
            if (p.state !== "playing") row.append(button("Partie gestartet", () => mutate(() => startPair(t, index))));
            if (p.state === "unknown") row.append(button("Noch nicht begonnen bestätigen", () => mutate(() => markNotStarted(t, index))));
            const result = select([["white", "Erster gewinnt"], ["draw", "Remis"], ["black", "Zweiter gewinnt"]]);
            row.append(field("Ergebnis", result), button("Ergebnis speichern", () => mutate(() => setResult(t, index, result.value))));
          }
          panel.append(row);
        });
      }
      panel.append(el("h4", "Rangliste"), el("p", "Punkte, Buchholz, Sonneborn–Berger. Bei Gleichstand geteilter Platz.", "muted"));
      for (const p of standings(t)) panel.append(el("p", `${p.rank}. ${p.name} · ${p.points} Punkte · BH ${p.buchholz} · SB ${p.sonnebornBerger}${p.withdrawn ? " · zurückgezogen" : ""}`));
      root.append(panel);
    }
    const battle = el("details", "", "route-card analysis-panel"); battle.append(el("summary", "Puzzle-Battle · lokaler Punktevergleich"));
    const a = input("number"), b = input("number"), result = el("p"); a.min = b.min = "0"; a.step = b.step = "1";
    battle.append(field("Punkte Spieler 1", a), field("Punkte Spieler 2", b), button("Vergleichen", () => {
      if (a.value === "" || b.value === "") { result.textContent = "Beide Punktzahlen eingeben."; return; }
      try { result.textContent = ({ first: "Spieler 1 gewinnt.", second: "Spieler 2 gewinnt.", draw: "Remis." })[battleResult(Number(a.value), Number(b.value))]; } catch (e) { result.textContent = e.message; }
    }), result, el("p", "Direkte Live-Herausforderungen bleiben offen.", "muted")); root.append(battle);
  }
  render(); initLocalBattle(doc, root);
}
