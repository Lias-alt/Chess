import { puzzles } from "./puzzle-content.mjs";
import { allLessons, courses } from "./learning-content.mjs";
import { utcDay, puzzleStats, readPuzzleProgress } from "./puzzle-progress.mjs";
import { readProgress, lessonStepCount } from "./learning-progress.mjs";
import { readSelectedTime, openTimeControlDialog, timeIconGlyph } from "./time-control.mjs";

export function initDashboard(doc = document, storage = window.localStorage, fetcher = fetch) {
  const root = doc.querySelector("#dashboard-data");
  if (!root) return;
  const el = (tag, text = "", cls = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const read = (key, fallback) => {
    try { return JSON.parse(storage?.getItem(key) ?? "null") ?? fallback; } catch { return fallback; }
  };

  const today = utcDay();
  const pData = readPuzzleProgress(storage);
  const pStats = puzzleStats(pData, today);
  const dailyDone = pData.attempts.some((a) => a.daily && a.day === today);

  const lData = readProgress(storage);
  const lessonsAll = allLessons();
  const lessonsDone = lessonsAll.filter((l) => lessonStepCount(l, lData) >= l.steps.length).length;
  const reviewCount = Array.isArray(lData.reviewQueue) ? lData.reviewQueue.length : 0;

  const matchesData = read("karo.local-matches.v1", { matches: [], active: null });
  const allMatches = Array.isArray(matchesData.matches) ? matchesData.matches : [];
  const runningMatches = allMatches.filter((m) => m?.game && !m.game.result).slice(-3).reverse();
  const finishedMatches = allMatches.filter((m) => m?.game?.result).slice(-6).reverse();

  // Update header streak badge & sticky split CTA pill
  const headerStreak = doc.querySelector("#home-streak-count");
  if (headerStreak) headerStreak.textContent = String(pStats.streak || 0);
  const syncHomeSplitCta = () => {
    const t = readSelectedTime(storage);
    const pill = doc.querySelector("#home-split-time");
    if (pill) {
      pill.replaceChildren();
      const ic = el("span", timeIconGlyph(t.category), "karo-split-time-ic");
      ic.setAttribute("aria-hidden", "true");
      pill.append(ic, el("span", t.label, "karo-split-time-lbl"));
    }
  };
  syncHomeSplitCta();
  const splitTimeBtn = doc.querySelector("#home-split-time");
  if (splitTimeBtn && !splitTimeBtn.dataset.bound) {
    splitTimeBtn.dataset.bound = "true";
    splitTimeBtn.addEventListener("click", () => openTimeControlDialog(doc, storage, syncHomeSplitCta));
    doc.addEventListener("karo-time-changed", syncHomeSplitCta);
  }

  root.replaceChildren();

  // 1. Horizontal Task Carousel: Taktikaufgaben + Tägliches Rätsel (video 00:05)
  const taskStrip = el("div", "", "karo-home-task-strip");
  const puzzleCard = el("article", "", "karo-home-puzzle-card");
  const pLeft = el("div", "", "karo-home-puzzle-thumb");
  pLeft.setAttribute("aria-hidden", "true");
  pLeft.textContent = "♞";
  const pMain = el("div", "", "karo-home-puzzle-body");
  pMain.append(el("h2", "Taktikaufgaben", "karo-home-puzzle-title"));
  const pProgressRow = el("div", "", "karo-home-puzzle-progress");
  const pBar = el("div", "", "karo-gold-bar");
  const pFill = el("div", "", "karo-gold-bar-fill");
  const pct = puzzles.length ? Math.round((pStats.solved / puzzles.length) * 100) : 0;
  pFill.style.width = `${Math.max(4, pct)}%`;
  pBar.append(pFill);
  const pMeta = el("span", `${pStats.solved}/${puzzles.length} · 🔥${pStats.streak}`, "karo-gold-meta");
  pProgressRow.append(pMeta, pBar);
  const pBtn = el("a", "Lösen!", "button button-primary karo-home-solve-btn");
  pBtn.href = "#puzzles";
  pMain.append(pProgressRow, pBtn);
  puzzleCard.append(pLeft, pMain);

  const dailyCard = el("article", "", "karo-home-daily-card");
  dailyCard.append(
    el("span", "☀", "karo-home-daily-icon"),
    el("h3", "Tägliches Rätsel"),
    el("p", dailyDone ? "Heute gelöst" : "Heute offen", "muted small"),
  );
  const dBtn = el("a", dailyDone ? "Ansehen" : "Starten", "button button-secondary karo-home-daily-btn");
  dBtn.href = "#puzzles";
  dailyCard.append(dBtn);
  taskStrip.append(puzzleCard, dailyCard);
  root.append(taskStrip);

  // 2. Quick Challenge / Active Match Card
  if (runningMatches.length) {
    const m = runningMatches[0];
    const card = el("section", "", "karo-home-feature-card");
    const info = el("div", "", "karo-home-feature-copy");
    info.append(
      el("span", "Laufende Partie", "karo-home-kicker"),
      el("strong", m.mode === "ai-bot" ? `Karo-Bot (${m.bot?.level ?? "900"})` : m.mode === "bot" ? "Lokaler Bot" : m.mode === "daily" ? "Daily Chess" : "Lokal zu zweit"),
      el("span", new Date(m.createdAt).toLocaleDateString("de-DE"), "muted small"),
    );
    const go = el("a", "Weiter", "button button-primary karo-home-feature-btn");
    go.href = "#play";
    card.append(info, go);
    root.append(card);
  } else {
    const card = el("section", "", "karo-home-feature-card");
    const info = el("div", "", "karo-home-feature-copy");
    info.append(
      el("span", "Direkt loslegen", "karo-home-kicker"),
      el("strong", "Karo-Coach & KI-Bots"),
      el("span", "Wähle eine Spielstärke und spiele sofort los.", "muted small"),
    );
    const go = el("a", "Spielen", "button button-primary karo-home-feature-btn");
    go.href = "#play";
    go.addEventListener("click", () => {
      doc.dispatchEvent(new CustomEvent("karo-open-play-subview", { detail: { screen: "coach" } }));
    });
    card.append(info, go);
    root.append(card);
  }

  // 3. Horizontal Stats/Mode Tiles (real Karo metrics only – zero invented ratings!)
  const statsHead = el("div", "", "karo-home-sec-head");
  statsHead.append(el("h2", "Überblick"));
  const allStatsLink = el("a", "Profil öffnen", "karo-home-sec-link");
  allStatsLink.href = "#profile";
  statsHead.append(allStatsLink);
  root.append(statsHead);

  const tiles = el("div", "", "karo-home-tiles");
  const addTile = (glyph, color, value, label, href) => {
    const a = el("a", "", "karo-home-tile");
    a.href = href;
    const ic = el("span", glyph, "karo-home-tile-icon");
    ic.style.color = color;
    ic.setAttribute("aria-hidden", "true");
    a.append(ic, el("strong", String(value), "karo-home-tile-val"), el("span", label, "karo-home-tile-lbl"));
    tiles.append(a);
  };
  addTile("◇", "#e8944f", `${pStats.solved}/${puzzles.length}`, "Rätsel", "#puzzles");
  addTile("▤", "#5a9cf0", `${lessonsDone}/${lessonsAll.length}`, "Lektionen", "#learn");
  addTile("⚡", "#f0c419", finishedMatches.length, "Partien", "#play");
  addTile("🔥", "#81b64c", pStats.streak || 0, "Tagesserie", "#puzzles");
  addTile("↻", "#d6a46b", reviewCount, "Wiederholung", "#learn");
  root.append(tiles);

  // 4. Friends Row (real server friends when signed in)
  const frHead = el("div", "", "karo-home-sec-head");
  frHead.append(el("h2", "Freunde"));
  const frAll = el("a", "Alle ansehen", "karo-home-sec-link");
  frAll.href = "#friends";
  frHead.append(frAll);
  root.append(frHead);

  const frBox = el("div", "", "karo-home-friends-row");
  const frEmpty = el("p", "Lade Freunde…", "muted small");
  frBox.append(frEmpty);
  root.append(frBox);

  // 5. Compact Spielverlauf (+ / - / = squares like video 00:50)
  const histHead = el("div", "", "karo-home-sec-head");
  histHead.append(el("h2", `Spielverlauf · ${finishedMatches.length}`));
  const histLink = el("a", "Analyse", "karo-home-sec-link");
  histLink.href = "#analysis";
  histHead.append(histLink);
  root.append(histHead);

  const histList = el("div", "", "karo-home-history");
  if (!finishedMatches.length) {
    histList.append(el("p", "Noch keine beendeten Partien auf diesem Gerät.", "muted small karo-home-empty-row"));
  } else {
    for (const m of finishedMatches) {
      const end = m.game.result;
      const myColor = m.orientation || "w";
      const outcome = !end.winner ? "draw" : end.winner === myColor ? "win" : "loss";
      const row = el("a", "", "karo-home-hist-row");
      row.href = "#play";
      const ic = el("span", m.mode === "ai-bot" ? "⚡" : m.mode === "daily" ? "☀" : "♟", "karo-home-hist-ic");
      ic.setAttribute("aria-hidden", "true");
      const name = m.mode === "ai-bot" ? `KI-Bot (${m.bot?.level ?? "900"})` : m.mode === "bot" ? "Lokaler Bot" : m.mode === "daily" ? "Daily Chess" : "Lokal zu zweit";
      const meta = el("span", "", "karo-home-hist-meta");
      meta.append(el("strong", name), el("span", new Date(m.endedAt || m.createdAt).toLocaleDateString("de-DE"), "muted small"));
      const sq = el("span", outcome === "win" ? "+" : outcome === "loss" ? "−" : "=", `karo-res-sq is-${outcome}`);
      sq.setAttribute("aria-label", outcome === "win" ? "Gewonnen" : outcome === "loss" ? "Verloren" : "Remis");
      const star = el("span", "★", "karo-hist-star");
      star.setAttribute("aria-hidden", "true");
      row.append(ic, meta, sq, star);
      histList.append(row);
    }
  }
  root.append(histList);

  // 6. Private Activity Feed (derived strictly from real local progress)
  const actHead = el("div", "", "karo-home-sec-head");
  actHead.append(el("h2", "Dein Fortschritt"));
  root.append(actHead);

  const actList = el("div", "", "karo-home-activity");
  const addAct = (icon, title, sub, href) => {
    const c = el("a", "", "karo-home-act-card");
    c.href = href;
    c.append(el("span", icon, "karo-home-act-ic"), el("div", "", "karo-home-act-copy"));
    c.lastChild.append(el("strong", title), el("span", sub, "muted small"));
    actList.append(c);
  };
  addAct("◇", `${pStats.solved} von ${puzzles.length} Rätseln gelöst`, `Tagesserie: ${pStats.streak} · ${dailyDone ? "Tagesrätsel erledigt" : "Tagesrätsel offen"}`, "#puzzles");
  addAct("▤", `${lessonsDone} von ${lessonsAll.length} Lektionen abgeschlossen`, `${courses.length} Lernwelten im Pfad verfügbar`, "#learn");
  root.append(actList);

  // Hydrate real friends + badge count
  try {
    fetcher("/api/v1/social", { credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) {
          frBox.replaceChildren(el("p", res.status === 401 ? "Melde dich im Profil an, um Freunde zu sehen." : "Freunde gerade nicht erreichbar.", "muted small"));
          return;
        }
        const data = await res.json();
        const incoming = Array.isArray(data.incoming) ? data.incoming.length : 0;
        const badgeCount = incoming + reviewCount;
        const badgeEl = doc.querySelector("#more-nav-badge");
        if (badgeEl) { badgeEl.textContent = badgeCount > 0 ? String(badgeCount) : ""; badgeEl.hidden = badgeCount <= 0; }
        const friends = Array.isArray(data.friends) ? data.friends : [];
        frBox.replaceChildren();
        if (!friends.length) {
          frBox.append(el("p", incoming ? `${incoming} offene Freundschaftsanfrage(n).` : "Noch keine Serverfreundschaften.", "muted small"));
          return;
        }
        for (const f of friends.slice(0, 6)) {
          const card = el("div", "", "karo-home-friend-card");
          const av = el("span", f.avatarKey || (f.displayName || "?").charAt(0).toUpperCase(), "karo-home-friend-av");
          card.append(av, el("strong", f.displayName, "karo-home-friend-name"));
          const ch = el("button", "Fordern", "button button-secondary karo-home-friend-btn");
          ch.type = "button";
          ch.addEventListener("click", () => {
            doc.dispatchEvent(new CustomEvent("karo-challenge-friend", { detail: { userId: f.id } }));
            doc.defaultView.location.hash = "#play";
          });
          card.append(ch);
          frBox.append(card);
        }
      })
      .catch(() => {
        frBox.replaceChildren(el("p", "Freunde gerade nicht erreichbar.", "muted small"));
      });
  } catch {
    frBox.replaceChildren(el("p", "Freunde gerade nicht erreichbar.", "muted small"));
  }
}
