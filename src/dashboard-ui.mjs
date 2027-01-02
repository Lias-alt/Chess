import { puzzles } from "./puzzle-content.mjs";
import { allLessons } from "./learning-content.mjs";
import { utcDay, puzzleStats, readPuzzleProgress } from "./puzzle-progress.mjs";
import { readProgress, lessonStepCount } from "./learning-progress.mjs";
import { readMatches } from "./local-matches.mjs";
import { STUDIO_MEDIA } from "./path-visuals.mjs";

export function initDashboard(doc = document, storage = window.localStorage, fetcher = fetch) {
  const root = doc.querySelector("#dashboard-data");
  if (!root) return;

  const el = (tag, text = "", className = "") => {
    const node = doc.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const link = (label, href, className = "") => {
    const node = el("a", label, className);
    node.href = href;
    return node;
  };

  const today = utcDay();
  const puzzleData = readPuzzleProgress(storage);
  const stats = puzzleStats(puzzleData, today);
  const progress = readProgress(storage);
  const lessons = allLessons();
  const lessonsDone = lessons.filter(lesson => lessonStepCount(lesson, progress) === lesson.steps.length).length;
  const streak = doc.querySelector("#home-streak-count");
  if (streak) {
    streak.textContent = String(stats.streak);
    streak.parentElement.hidden = !stats.streak;
  }

  const training = el("section", "", "karo-dashboard-training");
  training.append(el("h2", "Trainieren"));
  const grid = el("div", "", "karo-dashboard-grid karo-studio-card-grid");
  function addTraining(title, description, href, meta, imageUrl, imgPos = "72% 50%") {
    const card = link("", href, "karo-dashboard-card karo-studio-photo-card");
    const img = doc.createElement("img");
    img.src = imageUrl;
    img.alt = "";
    img.loading = "eager";
    img.decoding = "async";
    img.className = "karo-photo-card-img";
    img.style.objectPosition = imgPos;
    img.setAttribute("referrerpolicy", "no-referrer");
    img.onerror = () => img.remove();
    const scrim = el("span", "", "karo-photo-card-scrim");
    scrim.setAttribute("aria-hidden", "true");
    const copy = el("div", "", "karo-dashboard-copy karo-photo-card-copy");
    copy.append(el("h3", title), el("p", description));
    if (meta) copy.append(el("small", meta));
    const arrow = el("span", "›", "karo-dashboard-arrow karo-photo-card-arrow");
    arrow.setAttribute("aria-hidden", "true");
    card.append(img, scrim, copy, arrow);
    grid.append(card);
  }
  addTraining("Rätsel", "Taktik auf leuchtender Route", "#puzzles", `${stats.solved} von ${puzzles.length} gelöst`, STUDIO_MEDIA.puzzleHero, "76% 42%");
  addTraining("Lernen", "Schachideen in fünf Kapiteln", "#learn", `${lessonsDone} von ${lessons.length} Lektionen`, STUDIO_MEDIA.foundationsCard, "76% 40%");
  addTraining("Analyse", "Partien Zug für Zug verstehen", "#analysis", "Mit Stockfish-Bewertung", STUDIO_MEDIA.analysisHero, "76% 52%");
  addTraining("Eröffnungen", "Varianten und eigenes Repertoire", "#openings", "Bibliothek & Training", STUDIO_MEDIA.openingsHero, "74% 62%");
  training.append(grid);

  const activity = el("section", "", "karo-dashboard-activity");
  activity.append(el("h2", "Dein Spiel"));
  const matches = readMatches(storage);
  const active = matches.matches.find(match => match?.id === matches.active && !match.game?.result && match.game?.moves?.length)
    ?? matches.matches.findLast(match => match?.game && !match.game.result && match.game.moves?.length)
    ?? matches.matches.find(match => match?.id === matches.active && match.game && !match.game.result && match.mode !== "local");
  if (active) {
    const resume = link("", "#play", "karo-dashboard-side-link");
    const mode = { local: "Lokal zu zweit", bot: "Lokaler Bot", "ai-bot": "KI-Bot", daily: "Daily Chess" };
    resume.append(el("strong", "Laufende Partie"), el("span", `${mode[active.mode] ?? "Schach"} · Fortsetzen`));
    resume.addEventListener("click", () => doc.dispatchEvent(new doc.defaultView.CustomEvent("karo-resume-local-match", { detail: { id: active.id } })));
    activity.append(resume);
  }
  const shortcuts = [
    ["Spielverlauf", "Gespeicherte Partien ansehen", "#profile"],
    ["Freunde", "Kontakte und Einladungen", "#friends"]
  ];
  for (const [label, description, href] of shortcuts) {
    const shortcut = link("", href, "karo-dashboard-side-link");
    shortcut.append(el("strong", label), el("span", description));
    activity.append(shortcut);
  }
  root.replaceChildren(training, activity);

  const badge = doc.querySelector("#more-nav-badge");
  const reviews = progress.reviewQueue.length;
  const updateBadge = count => {
    if (!badge) return;
    badge.textContent = String(count);
    badge.hidden = count === 0;
  };
  updateBadge(reviews);
  Promise.resolve().then(() => fetcher("/api/v1/social", { credentials: "same-origin" }))
    .then(res => res.ok ? res.json() : null)
    .then(data => {
      if (activity.isConnected && Array.isArray(data?.incoming)) updateBadge(reviews + data.incoming.length);
    })
    .catch(() => {});
}
