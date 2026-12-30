import { Chessboard } from "cm-chessboard/src/Chessboard.js";
import { AI_BOT_LEVELS } from "./chess-bot.mjs";
import { STOCKFISH_ELO_TIERS } from "./stockfish-config.mjs";
import { readSelectedTime, openTimeControlDialog, timeIconGlyph } from "./time-control.mjs";
import { readSettings } from "./preferences.mjs";

const COACH_AVATAR = "/src/assets/images/karo_coach_avatar_1798491945103.jpg";
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const PLAY_MODE_KEY = "karo.play-mode.v1";
const BOT_LEVEL_KEY = "karo.bot-level.v1";

export const KARO_BOTS = Object.freeze(
  STOCKFISH_ELO_TIERS.map((tier) => ({
    ...tier,
    rating: tier.elo,
  })),
);

function readBotLevel(storage) {
  try {
    const v = storage?.getItem(BOT_LEVEL_KEY);
    if (AI_BOT_LEVELS.some((l) => l.id === v)) return v;
  } catch { /* ignore */ }
  return "1200";
}

function saveBotLevel(storage, level) {
  try { storage?.setItem(BOT_LEVEL_KEY, String(level)); } catch { /* ignore */ }
}

function readPlayMode(storage) {
  try {
    const v = storage?.getItem(PLAY_MODE_KEY);
    if (["ai-bot", "local", "friend"].includes(v)) return v;
  } catch { /* ignore */ }
  return "ai-bot";
}

function savePlayMode(storage, mode) {
  try { storage?.setItem(PLAY_MODE_KEY, mode); } catch { /* ignore */ }
}

function makeInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const bytes = new Uint8Array(6);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  for (let i = 0; i < 6; i++) code += alphabet[bytes[i] % alphabet.length];
  return `KR-${code}`;
}

export function initPlayHub(doc = document, storage = window.localStorage) {
  const root = doc.querySelector("#play-hub-root");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "true";
  const view = doc.querySelector("#view-play");
  const onlineSection = doc.querySelector("#online-play-module");
  const localControls = doc.querySelector("#local-match-controls");
  const chessWorkspace = view?.querySelector(".chess-workspace");
  const tournamentsSection = () => doc.querySelector("#local-tournaments");

  let screen = "hub"; // hub | bots | coach | friends | tournaments | play-local | play-online
  let playMode = readPlayMode(storage); // ai-bot | local | friend
  let selectedBotId = readBotLevel(storage);
  let selectedColor = "w"; // w | random | b
  let coachLevel = readBotLevel(storage);
  let moreExpanded = false;
  let coachBoard = null;
  let friendsList = [];
  let friendsNotice = "";
  let friendQuery = "";
  let inviteCode = makeInviteCode();
  let inviteStatus = "";

  const el = (tag, text = "", cls = "") => {
    const n = doc.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const btn = (text, fn, cls = "button button-secondary") => {
    const b = el("button", text, cls);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  };

  function destroyCoachBoard() {
    if (coachBoard) {
      try { coachBoard.destroy(); } catch { /* ignore */ }
      coachBoard = null;
    }
  }

  function syncLegacyVisibility() {
    if (!view) return;
    const isHubSub = ["hub", "bots", "coach", "friends"].includes(screen);
    root.hidden = !isHubSub;
    view.dataset.playScreen = screen;
    doc.documentElement.dataset.liveGame = String(screen === "play-local");
    if (onlineSection) onlineSection.hidden = screen !== "play-online";
    if (localControls) localControls.hidden = screen !== "play-local";
    if (chessWorkspace) chessWorkspace.hidden = screen !== "play-local";
    const tour = tournamentsSection();
    if (tour) tour.hidden = screen !== "tournaments";

    let backBar = view.querySelector("#play-active-backbar");
    if (!isHubSub && !backBar) {
      backBar = el("div", "", "karo-sub-backbar");
      backBar.id = "play-active-backbar";
      const back = btn("← Spielen-Hub", () => {
        screen = "hub";
        render();
      }, "karo-back-pill");
      backBar.append(back);
      root.after(backBar);
    }
    if (backBar) backBar.hidden = isHubSub;
  }

  function launchLocalGame({ opponent, level, orientation, timeOpt }) {
    destroyCoachBoard();
    const chosenOrientation = orientation === "random" ? (Math.random() < 0.5 ? "w" : "b") : orientation;
    const form = localControls?.querySelector("form.analysis-controls");
    screen = "play-local";
    syncLegacyVisibility();
    if (form) {
      const oppSelect = form.querySelectorAll("select")[0];
      const aiSelect = form.querySelectorAll("select")[1];
      const modeSelect = form.querySelectorAll("select")[3];
      const colorSelect = form.querySelectorAll("select")[5];
      if (oppSelect) {
        oppSelect.value = opponent;
        oppSelect.dispatchEvent(new Event("change"));
      }
      if (aiSelect && level) aiSelect.value = String(level);
      if (modeSelect && timeOpt) {
        if (timeOpt.category === "Daily") {
          modeSelect.value = "free";
        } else if (["Bullet", "Blitz", "Rapid", "Classical"].includes(timeOpt.category)) {
          modeSelect.value = timeOpt.category;
        } else {
          modeSelect.value = "custom";
        }
        modeSelect.dispatchEvent(new Event("change"));
        const presetSelect = form.querySelectorAll("select")[4];
        if (presetSelect && timeOpt.baseSec) {
          const targetVal = `${timeOpt.baseSec},${timeOpt.incSec || 0}`;
          if ([...presetSelect.options].some((o) => o.value === targetVal)) {
            presetSelect.value = targetVal;
          } else if (modeSelect.value !== "free") {
            modeSelect.value = "custom";
            modeSelect.dispatchEvent(new Event("change"));
          }
        }
        if (modeSelect.value === "custom") {
          const numInputs = form.querySelectorAll("input[type='number']");
          if (numInputs[0]) numInputs[0].value = String(timeOpt.baseSec || 300);
          if (numInputs[1]) numInputs[1].value = String(timeOpt.incSec || 0);
        }
      }
      if (colorSelect) colorSelect.value = chosenOrientation;
      form.dispatchEvent(new Event("submit", { cancelable: true }));
    }
    const EventCtor = doc.defaultView?.CustomEvent ?? globalThis.CustomEvent;
    if (EventCtor) {
      doc.dispatchEvent(new EventCtor("karo-match-started", {
        detail: { opponent, level, timeLabel: timeOpt?.label ?? "Ohne Uhr", orientation: chosenOrientation },
      }));
    }
    doc.defaultView?.scrollTo?.(0, 0);
  }

  function colorSegment() {
    const seg = el("div", "", "karo-color-segment");
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "Farbe wählen");
    for (const [val, glyph, label] of [["w", "♔", "Weiß"], ["random", "?", "Zufällig"], ["b", "♚", "Schwarz"]]) {
      const b = btn(glyph, () => {
        selectedColor = val;
        seg.querySelectorAll("button").forEach((x) => {
          const active = x.dataset.color === val;
          x.classList.toggle("is-active", active);
          x.setAttribute("aria-pressed", String(active));
        });
        if (coachBoard && val !== "random") {
          try { coachBoard.setOrientation(val, false); } catch { /* ignore */ }
        }
      }, `karo-color-opt${selectedColor === val ? " is-active" : ""}`);
      b.dataset.color = val;
      b.setAttribute("aria-label", label);
      b.setAttribute("aria-pressed", String(selectedColor === val));
      seg.append(b);
    }
    return seg;
  }

  function buildHubHeader(titleText, onBack = null, rightAction = null) {
    const head = el("div", "", "karo-hub-header");
    if (onBack) {
      const back = btn("←", onBack, "karo-hub-icon-btn");
      back.setAttribute("aria-label", "Zurück");
      head.append(back);
    } else {
      head.append(el("span", "", "karo-hub-spacer"));
    }
    head.append(el("h2", titleText, "karo-hub-title"));
    if (rightAction) head.append(rightAction);
    else head.append(el("span", "", "karo-hub-spacer"));
    return head;
  }

  function pawnHandSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 120 96");
    svg.setAttribute("class", "karo-hub-emblem");
    svg.setAttribute("aria-hidden", "true");
    const add = (tag, attrs) => {
      const n = doc.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.append(n);
    };
    // Pedestal ring (subtle chessboard accent)
    add("ellipse", { cx: 60, cy: 78, rx: 38, ry: 11, fill: "#1a1916" });
    add("ellipse", { cx: 60, cy: 75, rx: 32, ry: 8.5, fill: "#4f7827" });
    add("ellipse", { cx: 60, cy: 73, rx: 28, ry: 6.5, fill: "#81b64c" });
    // Classic ivory chess pawn
    add("path", { d: "M41 72 C42 63 49 58 51 48 L69 48 C71 58 78 63 79 72 Z", fill: "#eeeed2", stroke: "#262421", "stroke-width": 2, "stroke-linejoin": "round" });
    add("ellipse", { cx: 60, cy: 48, rx: 14, ry: 4.5, fill: "#d9d8ba", stroke: "#262421", "stroke-width": 2 });
    add("circle", { cx: 60, cy: 31, r: 13.5, fill: "#f6f6e8", stroke: "#262421", "stroke-width": 2 });
    // Subtle specular highlight
    add("circle", { cx: 55.5, cy: 26.5, r: 3.5, fill: "#ffffff", opacity: "0.75" });
    add("path", { d: "M48 68 C50 61 53 56 54 52", fill: "none", stroke: "#ffffff", "stroke-width": 2.5, "stroke-linecap": "round", opacity: "0.55" });
    return svg;
  }

  async function loadFriends() {
    try {
      const res = await fetch("/api/v1/social", { credentials: "same-origin" });
      if (!res.ok) {
        friendsList = [];
        friendsNotice = res.status === 401 ? "Melde dich im Profil an, um echte Online-Freunde direkt herauszufordern." : "Freundesliste gerade nicht erreichbar.";
        return;
      }
      const data = await res.json();
      friendsList = Array.isArray(data.friends) ? data.friends : [];
      friendsNotice = friendsList.length ? "" : "Noch keine Online-Freunde verbunden.";
    } catch {
      friendsList = [];
      friendsNotice = "Freundesliste gerade nicht erreichbar.";
    }
  }

  function renderHub() {
    const timeOpt = readSelectedTime(storage);
    const wrap = el("div", "", "karo-hub");
    wrap.append(buildHubHeader("Spielen"));
    wrap.append(pawnHandSvg());

    const timeBtn = btn("", () => {
      openTimeControlDialog(doc, storage, () => {
        render();
        root.querySelector(".karo-time-trigger")?.focus({ preventScroll: true });
      });
    }, "karo-time-trigger");
    const tIcon = el("span", timeIconGlyph(timeOpt.category), "karo-time-trigger-icon");
    tIcon.setAttribute("aria-hidden", "true");
    const tLabel = el("span", timeOpt.label, "karo-time-trigger-label");
    const tChev = el("span", "▾", "karo-time-trigger-chev");
    tChev.setAttribute("aria-hidden", "true");
    timeBtn.append(tIcon, tLabel, tChev);

    const modeSwitch = el("div", "", "karo-mode-switch");
    modeSwitch.setAttribute("role", "group");
    modeSwitch.setAttribute("aria-label", "Gegnermodus wählen");
    for (const [val, label] of [["ai-bot", "KI-Bot"], ["local", "Beide Seiten"], ["friend", "Freund"]]) {
      const mb = btn(label, () => {
        playMode = val;
        savePlayMode(storage, val);
        render();
        root.querySelector('.karo-mode-opt[data-mode="' + val + '"]')?.focus({ preventScroll: true });
      }, `karo-mode-opt${playMode === val ? " is-active" : ""}`);
      mb.dataset.mode = val;
      mb.setAttribute("aria-pressed", String(playMode === val));
      modeSwitch.append(mb);
    }

    let strengthRow = null;
    if (playMode === "ai-bot") {
      const currentTier = KARO_BOTS.find((b) => b.id === String(coachLevel)) ?? KARO_BOTS[4];
      strengthRow = el("div", "", "karo-strength-card");
      const sHead = el("div", "", "karo-strength-head");
      sHead.append(
        el("span", "Stockfish · Stärke", "karo-strength-label"),
        el("strong", `${currentTier.name} · ${currentTier.elo}`, "karo-strength-value"),
      );
      const rail = el("div", "", "karo-bot-strength-rail");
      rail.setAttribute("role", "group");
      rail.setAttribute("aria-label", "Bot-Stärke wählen");
      for (const lvl of AI_BOT_LEVELS) {
        const chip = btn(String(lvl.elo), () => {
          coachLevel = lvl.id;
          selectedBotId = lvl.id;
          saveBotLevel(storage, lvl.id);
          render();
          root.querySelector('.karo-strength-chip[data-level="' + lvl.id + '"]')?.focus({ preventScroll: true });
        }, `karo-strength-chip${String(coachLevel) === lvl.id ? " is-active" : ""}`);
        chip.dataset.level = lvl.id;
        chip.setAttribute("aria-label", lvl.label);
        chip.setAttribute("aria-pressed", String(String(coachLevel) === lvl.id));
        rail.append(chip);
      }
      strengthRow.append(sHead, rail);
    }

    const startLabel = playMode === "friend" ? "Freund wählen / einladen" : "Partie starten";
    const startBtn = btn(startLabel, () => {
      if (playMode === "friend") {
        screen = "friends";
        render();
        loadFriends().then(() => { if (screen === "friends") render(); });
        return;
      }
      launchLocalGame({
        opponent: playMode === "local" ? "local" : "ai-bot",
        level: playMode === "ai-bot" ? coachLevel : null,
        orientation: selectedColor,
        timeOpt,
      });
    }, "button button-cta karo-hub-start");

    const makeIconSvg = (paths) => {
      const ns = "http://www.w3.org/2000/svg";
      const svg = doc.createElementNS(ns, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "20");
      svg.setAttribute("height", "20");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2.1");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      for (const [tag, attrs] of paths) {
        const n = doc.createElementNS(ns, tag);
        for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
        svg.append(n);
      }
      return svg;
    };

    const modes = el("div", "", "karo-hub-modes");
    const modeRow = (iconPaths, iconBg, iconColor, title, fn, sub = "") => {
      const r = btn("", fn, "karo-hub-mode-row");
      const ic = el("span", "", "karo-hub-mode-icon");
      ic.style.background = iconBg;
      ic.style.color = iconColor;
      ic.setAttribute("aria-hidden", "true");
      ic.append(makeIconSvg(iconPaths));
      const copy = el("span", "", "karo-hub-mode-copy");
      copy.append(el("span", title, "karo-hub-mode-title"));
      if (sub) copy.append(el("span", sub, "karo-hub-mode-sub"));
      const chev = el("span", "›", "karo-hub-mode-chev");
      chev.setAttribute("aria-hidden", "true");
      r.append(ic, copy, chev);
      return r;
    };

    modes.append(
      modeRow(
        [["path", { d: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6" }], ["path", { d: "M18 9h1.5a2.5 2.5 0 0 0 0-5H18" }], ["path", { d: "M4 22h16" }], ["path", { d: "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" }], ["path", { d: "M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" }], ["path", { d: "M18 2H6v7a6 6 0 0 0 12 0V2Z" }]],
        "rgb(240 196 25 / 16%)", "#f5cb38", "Turniere", () => {
          screen = "tournaments";
          syncLegacyVisibility();
        }, "Lokale K.-o.- und Runden-Turniere",
      ),
      modeRow(
        [["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" }], ["circle", { cx: 9, cy: 7, r: 4 }], ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" }], ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75" }]],
        "rgb(90 156 240 / 16%)", "#7eb6ff", "Gegen einen Freund spielen", () => {
          screen = "friends";
          render();
          loadFriends().then(() => { if (screen === "friends") render(); });
        }, "Einladungslink erstellen oder fordern",
      ),
      modeRow(
        [["rect", { x: 3, y: 11, width: 18, height: 10, rx: 2 }], ["circle", { cx: 12, cy: 5, r: 2 }], ["path", { d: "M12 7v4" }], ["line", { x1: 8, y1: 16, x2: 8, y2: 16.01 }], ["line", { x1: 16, y1: 16, x2: 16, y2: 16.01 }]],
        "rgb(129 182 76 / 18%)", "#9fd368", "Spiel gegen Stockfish-Bots", () => {
          screen = "bots";
          render();
        }, "11 Stufen von 400 bis 2400 Elo",
      ),
      modeRow(
        [["path", { d: "M22 10v6M2 10l10-5 10 5-10 5z" }], ["path", { d: "M6 12v5c3 3 9 3 12 0v-5" }]],
        "rgb(230 166 76 / 16%)", "#f0b965", "Mit Karo-Coach spielen", () => {
          screen = "coach";
          render();
        }, "Ruhig spielen, später analysieren",
      ),
    );

    const moreToggle = btn(moreExpanded ? "Weniger ▴" : "Mehr ▾", () => {
      moreExpanded = !moreExpanded;
      render();
    }, "karo-hub-more-btn");
    modes.append(moreToggle);

    if (moreExpanded) {
      const extra = el("div", "", "karo-hub-extra");
      extra.append(
        modeRow([["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 8v8M8 12h8" }]], "rgb(129 182 76 / 14%)", "#9fd368", "Persönlich spielen (beide Seiten)", () => {
          launchLocalGame({ opponent: "local", level: null, orientation: "w", timeOpt });
        }),
        modeRow([["circle", { cx: 12, cy: 12, r: 10 }], ["line", { x1: 2, y1: 12, x2: 22, y2: 12 }], ["path", { d: "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" }]], "rgb(38 184 168 / 16%)", "#4cd4c5", "Online-Spielraum & Einladungen", () => {
          screen = "play-online";
          syncLegacyVisibility();
        }),
        modeRow([["circle", { cx: 12, cy: 12, r: 4 }], ["path", { d: "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" }]], "rgb(240 196 25 / 16%)", "#f5cb38", "Daily Chess (lokal)", () => {
          launchLocalGame({ opponent: "local", level: null, orientation: "w", timeOpt: { category: "Daily" } });
        }),
      );
      modes.append(extra);
    }

    if (strengthRow) wrap.append(timeBtn, modeSwitch, strengthRow, startBtn, modes);
    else wrap.append(timeBtn, modeSwitch, startBtn, modes);
    root.replaceChildren(wrap);
  }

  function renderBots() {
    const selected = KARO_BOTS.find((b) => b.id === selectedBotId) ?? KARO_BOTS[1];
    const wrap = el("div", "", "karo-bots-view");
    wrap.append(buildHubHeader("Spiel gegen Bots", () => { screen = "hub"; render(); }));

    const hero = el("div", "", "karo-bot-hero");
    const av = el("div", selected.emoji, "karo-bot-hero-avatar");
    av.style.background = selected.color;
    av.setAttribute("aria-hidden", "true");
    const meta = el("div", "", "karo-bot-hero-meta");
    meta.append(el("strong", `${selected.name} · ${selected.rating}`, "karo-bot-hero-name"));
    const bubble = el("div", selected.greeting, "karo-white-bubble");
    meta.append(bubble);
    hero.append(av, meta);
    wrap.append(hero);

    const groups = new Map();
    for (const bot of KARO_BOTS) {
      if (!groups.has(bot.group)) groups.set(bot.group, []);
      groups.get(bot.group).push(bot);
    }
    const gridWrap = el("div", "", "karo-bot-groups");
    for (const [groupName, items] of groups) {
      gridWrap.append(el("h3", groupName, "karo-bot-group-title"));
      const grid = el("div", "", "karo-bot-grid");
      for (const bot of items) {
        const card = btn("", () => {
          selectedBotId = bot.id;
          render();
        }, `karo-bot-card${selectedBotId === bot.id ? " is-active" : ""}`);
        card.setAttribute("aria-label", `${bot.name} (${bot.rating})`);
        card.setAttribute("aria-pressed", String(selectedBotId === bot.id));
        const face = el("span", bot.emoji, "karo-bot-card-face");
        face.style.background = bot.color;
        face.setAttribute("aria-hidden", "true");
        const bar = el("span", "", "karo-bot-meter");
        bar.setAttribute("aria-hidden", "true");
        const fill = el("span", "", "karo-bot-meter-fill");
        fill.style.width = `${Math.max(12, Math.round(((bot.rating - 300) / 2100) * 100))}%`;
        bar.append(fill);
        card.append(face, el("span", bot.name, "karo-bot-card-name"), el("span", String(bot.rating), "karo-bot-card-rating"), bar);
        grid.append(card);
      }
      gridWrap.append(grid);
    }
    wrap.append(gridWrap);

    const bar = el("div", "", "karo-setup-bottom-bar");
    const row1 = el("div", "", "karo-setup-row1");
    const timeOpt = readSelectedTime(storage);
    const optBtn = btn(`Optionen · ${timeOpt.label} ▾`, () => openTimeControlDialog(doc, storage, () => render()), "karo-setup-opt-btn");
    row1.append(optBtn, colorSegment());
    const playBtn = btn("Spielen", () => {
      launchLocalGame({ opponent: "ai-bot", level: selected.id, orientation: selectedColor, timeOpt: readSelectedTime(storage) });
    }, "button button-cta karo-setup-play");
    bar.append(row1, playBtn);
    wrap.append(bar);

    root.replaceChildren(wrap);
  }

  function renderCoach() {
    const wrap = el("div", "", "karo-coach-setup-view");
    const gear = btn("⚙", () => { doc.defaultView.location.hash = "#settings"; }, "karo-hub-icon-btn");
    gear.setAttribute("aria-label", "Einstellungen öffnen");
    wrap.append(buildHubHeader("Mit Karo-Coach", () => { screen = "hub"; render(); }, gear));

    const hero = el("div", "", "karo-bot-hero");
    const img = doc.createElement("img");
    img.src = COACH_AVATAR;
    img.alt = "Karo-Coach";
    img.className = "karo-coach-setup-avatar";
    img.setAttribute("referrerpolicy", "no-referrer");
    const bubble = el("div", "Bist du bereit, etwas Strategie zu lernen? Wähle eine Farbe und los geht’s.", "karo-white-bubble");
    hero.append(img, bubble);
    wrap.append(hero);

    const boardHost = el("div", "", "karo-coach-preview-board");
    boardHost.setAttribute("aria-hidden", "true");
    wrap.append(boardHost);

    const bar = el("div", "", "karo-setup-bottom-bar");
    const row1 = el("div", "", "karo-setup-row1");
    const levelSel = doc.createElement("select");
    levelSel.className = "karo-setup-select";
    levelSel.setAttribute("aria-label", "Spielstärke wählen");
    for (const lvl of AI_BOT_LEVELS) {
      const o = el("option", lvl.label);
      o.value = lvl.id;
      levelSel.append(o);
    }
    levelSel.value = coachLevel;
    levelSel.onchange = () => { coachLevel = levelSel.value; selectedBotId = levelSel.value; saveBotLevel(storage, levelSel.value); };
    row1.append(levelSel, colorSegment());

    const playBtn = btn("Spielen", () => {
      launchLocalGame({ opponent: "ai-bot", level: coachLevel, orientation: selectedColor, timeOpt: readSelectedTime(storage) });
    }, "button button-cta karo-setup-play");
    bar.append(row1, playBtn);
    wrap.append(bar);

    root.replaceChildren(wrap);
    try {
      const settings = readSettings(storage);
      coachBoard = new Chessboard(boardHost, {
        position: START_FEN,
        orientation: selectedColor === "b" ? "b" : "w",
        assetsUrl: "/vendor/cm-chessboard/assets/",
        assetsCache: true,
        style: { cssClass: "karo", animationDuration: 0, showCoordinates: Boolean(settings.boardCoordinates) },
      });
    } catch { /* fallback empty preview */ }
  }

  function renderFriends() {
    const timeOpt = readSelectedTime(storage);
    const wrap = el("div", "", "karo-friends-play-view");
    wrap.append(buildHubHeader("Gegen einen Freund spielen", () => { screen = "hub"; render(); }));

    // Freund einladen panel (copyable link + share button + time control)
    const inviteCard = el("section", "", "karo-invite-card");
    inviteCard.setAttribute("aria-labelledby", "karo-invite-heading");
    const invHead = el("div", "", "karo-invite-head");
    const invTitle = el("h3", "Freund einladen");
    invTitle.id = "karo-invite-heading";
    invHead.append(invTitle, el("span", `${timeIconGlyph(timeOpt.category)} ${timeOpt.label}`, "karo-invite-tc"));
    const invDesc = el("p", "Teile diesen Einladungslink oder Code mit deinem Freund. Echte Live-Partien über zwei Geräte laufen über den angemeldeten Online-Spielraum.", "small muted");

    const origin = doc.defaultView?.location?.origin || "";
    const inviteUrl = `${origin}/#play?invite=${encodeURIComponent(inviteCode)}&tc=${encodeURIComponent(timeOpt.id)}`;
    const linkBox = el("div", "", "karo-invite-link-row");
    const linkIn = doc.createElement("input");
    linkIn.type = "text";
    linkIn.readOnly = true;
    linkIn.value = inviteUrl;
    linkIn.className = "karo-invite-input";
    linkIn.setAttribute("aria-label", "Einladungslink");
    linkIn.onclick = () => linkIn.select();

    const copyBtn = btn("Link kopieren", async () => {
      try {
        await doc.defaultView?.navigator?.clipboard?.writeText(inviteUrl);
        inviteStatus = `Einladung ${inviteCode} kopiert!`;
      } catch {
        linkIn.select();
        inviteStatus = `Code: ${inviteCode} – bitte manuell kopieren.`;
      }
      render();
    }, "button button-primary karo-invite-copy");

    const invActions = el("div", "", "karo-invite-actions");
    invActions.append(copyBtn);
    if (typeof doc.defaultView?.navigator?.share === "function") {
      invActions.append(btn("Teilen", async () => {
        try {
          await doc.defaultView.navigator.share({
            title: "Karo Schach-Einladung",
            text: `Spiel mit mir eine Runde Karo (${timeOpt.label})! Code: ${inviteCode}`,
            url: inviteUrl,
          });
        } catch { /* cancelled */ }
      }, "button button-secondary"));
    }
    invActions.append(btn("Neuer Code", () => {
      inviteCode = makeInviteCode();
      inviteStatus = "Neuer Einladungscode erstellt.";
      render();
    }, "button button-secondary"));

    linkBox.append(linkIn);
    inviteCard.append(invHead, invDesc, linkBox, invActions);
    if (inviteStatus) {
      const note = el("p", inviteStatus, "small karo-invite-status");
      note.setAttribute("role", "status");
      inviteCard.append(note);
    }
    wrap.append(inviteCard);

    const quick = el("div", "", "karo-friend-quick");
    quick.append(
      btn("Online-Spielraum öffnen", () => { screen = "play-online"; syncLegacyVisibility(); }, "karo-friend-action-row"),
      btn("Freunde & Anfragen verwalten", () => { doc.defaultView.location.hash = "#friends"; }, "karo-friend-action-row"),
      btn("Am selben Gerät spielen (beide Seiten)", () => { launchLocalGame({ opponent: "local", level: null, orientation: "w", timeOpt }); }, "karo-friend-action-row"),
    );
    wrap.append(quick);

    const search = doc.createElement("input");
    search.type = "search";
    search.className = "karo-friend-search";
    search.placeholder = "Nach Namen oder Benutzernamen suchen…";
    search.setAttribute("aria-label", "Freunde durchsuchen");
    search.value = friendQuery;
    search.oninput = () => {
      friendQuery = search.value;
      renderFriendsList(listBox);
    };
    wrap.append(search);

    const listBox = el("div", "", "karo-friend-list");
    renderFriendsList(listBox);
    wrap.append(listBox);
    root.replaceChildren(wrap);
  }

  function renderFriendsList(container) {
    container.replaceChildren();
    const q = friendQuery.trim().toLowerCase();
    const filtered = friendsList.filter((u) => !q || `${u.displayName} ${u.handle}`.toLowerCase().includes(q));
    if (!filtered.length) {
      container.append(el("p", friendsNotice || "Keine passenden Freunde gefunden.", "muted small"));
      return;
    }
    for (const u of filtered) {
      const row = el("div", "", "karo-friend-row");
      const av = el("span", u.avatarKey || (u.displayName || "?").charAt(0).toUpperCase(), "karo-friend-av");
      const info = el("div", "", "karo-friend-info");
      info.append(el("strong", u.displayName), el("span", `@${u.handle}`, "muted small"));
      const challengeBtn = btn("♟", () => {
        doc.dispatchEvent(new CustomEvent("karo-challenge-friend", { detail: { userId: u.id } }));
        screen = "play-online";
        syncLegacyVisibility();
      }, "karo-challenge-sq-btn");
      challengeBtn.setAttribute("aria-label", `${u.displayName} herausfordern`);
      row.append(av, info, challengeBtn);
      container.append(row);
    }
  }

  function render() {
    destroyCoachBoard();
    syncLegacyVisibility();
    if (screen === "hub") renderHub();
    else if (screen === "bots") renderBots();
    else if (screen === "coach") renderCoach();
    else if (screen === "friends") renderFriends();
  }

  doc.addEventListener("karo-time-changed", () => { if (screen === "hub" || screen === "bots") render(); });
  doc.addEventListener("karo-challenge-friend", () => { screen = "play-online"; syncLegacyVisibility(); });
  doc.addEventListener("karo-open-play-subview", (event) => {
    const next = event?.detail?.screen;
    if (["hub", "bots", "coach", "friends", "tournaments", "play-local", "play-online"].includes(next)) {
      screen = next;
      render();
      if (next === "friends") loadFriends().then(() => { if (screen === "friends") render(); });
    }
  });

  const hash = doc.defaultView?.location?.hash || "";
  if (hash.startsWith("#play?invite=")) {
    const q = new URLSearchParams(hash.slice(hash.indexOf("?") + 1));
    const code = q.get("invite");
    if (code) inviteCode = code.slice(0, 16);
    screen = "friends";
    inviteStatus = `Einladungscode ${inviteCode} geöffnet – starte im Online-Spielraum oder am selben Gerät.`;
    loadFriends().then(() => { if (screen === "friends") render(); });
  }

  render();
}
