import { avatars, readProfiles, saveProfiles, putProfile, findPlayers, importedStats } from "./local-profiles.mjs";

export function initLocalProfiles(doc, storage) {
  const root = doc.querySelector("#local-profiles");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  let data = readProfiles(storage), games = [], message = "", adding = false, query = "";
  const el = (tag, text = "", cls = "") => { const n = doc.createElement(tag); n.textContent = text; n.className = cls; return n; };
  const button = (text, fn) => { const n = el("button", text, "button button-secondary"); n.type = "button"; n.onclick = fn; return n; };
  const field = (text, input) => { const n = el("label", text); n.append(input); return n; };
  const input = (value = "") => { const n = el("input"); n.value = value; return n; };
  function form(profile, own) {
    const form = el("form", "", "analysis-controls"), name = input(profile?.name), handle = input(profile?.handle), bio = el("textarea");
    bio.value = profile?.bio ?? ""; name.required = handle.required = true; name.maxLength = 60; handle.maxLength = 24; bio.maxLength = 280;
    handle.readOnly = Boolean(own && profile);
    const choices = el("fieldset"), legend = el("legend", "Avatar"); choices.append(legend);
    for (const avatar of avatars) {
      const radio = input(avatar); radio.type = "radio"; radio.name = "local-avatar"; radio.checked = avatar === (profile?.avatar ?? avatars[0]);
      choices.append(field(avatar, radio));
    }
    const save = el("button", "Lokal speichern", "button button-primary"); save.type = "submit";
    form.append(field("Profilname", name), field("Lokale Kennung (a–z, 0–9, _)", handle), field("Beschreibung", bio), choices, save);
    form.onsubmit = (event) => {
      event.preventDefault();
      try {
        const avatar = form.querySelector('input[type="radio"]:checked').value;
        const next = putProfile(data, { name: name.value, handle: handle.value, bio: bio.value, avatar, ...(profile?.createdAt ? { createdAt: profile.createdAt } : { createdAt: new Date().toISOString() }) }, own);
        if (!saveProfiles(storage, next)) throw new Error("Lokaler Speicher ist nicht verfügbar.");
        data = next; adding = false; message = "Lokales Profil gespeichert."; render();
      } catch (error) { message = error.message; status.textContent = message; }
    };
    return form;
  }
  const status = el("p"); status.setAttribute("role", "status");
  function render() {
    root.replaceChildren(el("h2", "Lokale Spielerprofile"), el("p", "Diese Profile gelten nur in diesem Browser und ändern keine Kontodaten.", "muted"));
    const own = el("section", "", "route-card analysis-panel"); own.append(el("h3", "Eigenes lokales Profil"));
    if (data.own) own.append(el("p", `${data.own.avatar} ${data.own.name} · @${data.own.handle}`), el("p", data.own.bio), el("p", `Lokal erstellt: ${new Date(data.own.createdAt).toLocaleDateString()}`));
    own.append(form(data.own, true)); root.append(own, status); status.textContent = message;
    const stats = importedStats(games), summary = el("section", "", "route-card analysis-panel");
    summary.append(el("h3", "Statistik aus lokalem PGN-Import"));
    if (!stats.total) summary.append(el("p", "Keine importierten Partien in dieser Sitzung."));
    else {
      summary.append(el("p", `${stats.total} Partien · ${stats.win} Siege · ${stats.loss} Niederlagen · ${stats.draw} Remis · ${stats.success}% Siege`));
      for (const [time, count] of Object.entries(stats.byTime)) summary.append(el("p", `${time}: ${count}`));
    }
    summary.append(el("p", "Kontostatistiken und Ratings sind hier nicht verfügbar.", "muted")); root.append(summary);
    const directory = el("section", "", "route-card analysis-panel"), search = input(query), list = el("div", "", "analysis-controls");
    directory.append(el("h3", "Lokale Spielerübersicht"), field("Name oder Kennung suchen", search), list);
    const listPlayers = () => {
      list.replaceChildren(); const players = findPlayers(data, query);
      for (const p of players) list.append(el("p", `${p.avatar} ${p.name} · @${p.handle}${p.own ? " · Eigenes Profil" : ""}`));
      if (!players.length) list.append(el("p", "Keine passenden lokalen Profile."));
    };
    search.oninput = () => { query = search.value; listPlayers(); }; listPlayers();
    directory.append(button("Lokales Spielerprofil hinzufügen", () => { adding = !adding; render(); }));
    if (adding) directory.append(form(null, false)); root.append(directory);
    const friends = el("section", "", "route-card analysis-panel");
    friends.append(el("h3", "Freundesbereich"), el("p", "Freundschaften und Anfragen sind noch nicht mit Konten verbunden."));
    for (const [title, entries] of [["Freundesliste", data.friendships], ["Eingehende Anfragen", data.incoming], ["Ausgehende Anfragen", data.outgoing]]) {
      friends.append(el("h4", title), el("p", entries.length ? entries.map((e) => e.handle).join(", ") : "Keine Einträge."));
    }
    root.append(friends);
  }
  doc.addEventListener("karo-local-history", (event) => { games = event.detail; render(); });
  render();
}
