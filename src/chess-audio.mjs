import { readSettings } from "./preferences.mjs";

// A single output per window. No context or queued sound before a gesture.
const players = new WeakMap();
const uiEvents = new Set(["button", "menuOpen", "menuClose", "notification", "confirm", "error"]);
const tones = {
  invalid: [240, 175], opponent: [346], connected: [395, 593],
  win: [392, 494, 587], loss: [392, 330, 247], timeout: [330, 220],
  correct: [525, 660], wrong: [294, 233], hint: [740, 659],
  solved: [440, 554, 660], taskComplete: [490, 735], taskStart: [440],
  progress: [349, 440, 523, 698], button: [355], menuOpen: [370, 466],
  menuClose: [466, 370], notification: [622, 830], confirm: [494, 622], error: [277, 208]
};

export function soundVolume(win, group = "game") {
  const player = players.get(win);
  const prefs = player?.prefs;
  if (!player?.activated || !prefs?.sound) return 0;
  return (group === "ui" ? prefs.uiVolume : prefs.gameVolume) / 100;
}

function silence(player) {
  player.active?.gain.disconnect();
  player.active = null;
}

export function bindAudioUnlock(doc = globalThis.document) {
  const win = doc?.defaultView;
  if (!win || players.has(win)) return;
  let storage;
  try { storage = win.localStorage; } catch { /* use defaults */ }
  const player = { prefs: readSettings(storage), ctx: null, active: null };
  players.set(win, player);
  const gesture = event => {
    if (!event.isTrusted || event.repeat) return;
    player.activated = true;
    if (!player.prefs.sound) return;
    try {
      if (!player.ctx || player.ctx.state === "closed") {
        const Audio = win.AudioContext ?? win.webkitAudioContext;
        if (!Audio) return;
        player.ctx = new Audio();
      }
      if (player.ctx.state !== "running") player.ctx.resume().catch(() => {});
    } catch { /* Sound is optional. */ }
  };
  for (const type of ["pointerdown", "touchend", "keydown", "click"]) {
    doc.addEventListener(type, gesture, { capture: true, passive: true });
  }
  doc.addEventListener("karo-preferences-changed", event => {
    player.prefs = event.detail;
    if (player.active) {
      const level = soundVolume(win, player.active.group);
      if (!level) silence(player);
      else player.active.gain.gain.value = level;
    }
  });
  const cue = kind => playChessSound(kind, { win });
  doc.addEventListener("click", event => {
    if (!event.isTrusted) return;
    if (event.target.closest?.(".mobile-nav a, .sidebar .nav-item, #play-hub-root button[aria-pressed]")) cue("button");
  });
  doc.addEventListener("toggle", event => {
    if (event.target.matches?.("dialog,details")) cue(event.target.open ? "menuOpen" : "menuClose");
  }, true);
  doc.addEventListener("visibilitychange", () => { if (doc.hidden) silence(player); });
  win.addEventListener("pagehide", () => silence(player));
}

export function resultSound(result, color) {
  if (result.reason === "aborted") return "gameEnd";
  if (!result.winner && result.reason !== "timeout") return "gameDraw";
  const outcome = !result.winner ? "gameDraw" : !color ? "gameEnd" : result.winner === color ? "win" : "loss";
  if (result.reason === "checkmate" || result.reason === "timeout") return result.reason + "-" + outcome;
  return outcome;
}

export function onlineCue(previous, next) {
  if (!previous || previous.gameId !== next.gameId) {
    return !next.result && !next.moves.length ? "gameStart" : null;
  }
  if (next.sequence < previous.sequence || previous.result) return null;
  if (next.sequence > previous.sequence) {
    if (next.result) return resultSound(next.result, next.yourColor);
    if (next.moves.length > previous.moves.length) return "board";
  }
  const opponent = next.yourColor === "w" ? "b" : "w";
  return next.connected?.[opponent] && !previous.connected?.[opponent] ? "connected" : null;
}

/** Pure helper determining which sound cue belongs to a move/status transition. */
export function classifyMoveSound(move, status = null) {
  if (status?.ended) {
    if (status.reason === "checkmate" || status.reason === "timeout" || status.reason === "resignation") {
      return "gameEnd";
    }
    return "gameDraw";
  }
  if (move?.san?.endsWith("#")) return "checkmate-gameEnd";
  if (status?.reason === "check" || move?.san?.endsWith("+")) return "check";
  if (!move) return "move";
  if (move.promotion || move.san?.includes("=")) return "promote";
  if (move.san && (move.san.includes("O-O") || move.san.includes("0-0"))) return "castle";
  if (move.captured || move.san?.includes("x")) return "capture";
  return "move";
}

function playWoodClick(ctx, out, startAt, freq = 172, peak = 0.60, dur = 0.105) {
  // A brief brush of felt across the board leads into the piece settling.
  const slideDuration = 0.027;
  const impactAt = startAt + slideDuration;
  const tuning = freq * (0.983 + Math.random() * 0.034);
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * (slideDuration + 0.048)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / ctx.sampleRate - slideDuration;
    const noise = Math.random() * 2 - 1;
    if (t < 0) {
      const progress = 1 + t / slideDuration;
      data[i] = 0.24 * Math.sin(Math.PI * progress) * noise * (0.8 + 0.2 * Math.sin(2 * Math.PI * 95 * t));
      continue;
    }
    const attack = Math.min(1, t / 0.0015);
    const contact = noise * Math.exp(-t / 0.007);
    const grain = 0.24 * Math.sin(2 * Math.PI * tuning * 5.3 * t) * Math.exp(-t / 0.010);
    data[i] = attack * (contact + grain) * (1 - i / data.length);
  }
  const contact = ctx.createBufferSource();
  contact.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(tuning * 5.2, startAt);
  filter.Q.setValueAtTime(0.77, startAt);
  const contactGain = ctx.createGain();
  contactGain.gain.value = peak * 0.45;
  contact.connect(filter);
  filter.connect(contactGain);
  contactGain.connect(out);
  contact.start(startAt);

  const body = ctx.createOscillator();
  body.type = "sine";
  body.frequency.setValueAtTime(tuning, impactAt);
  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(0.0001, impactAt);
  bodyGain.gain.linearRampToValueAtTime(peak * 0.34, impactAt + 0.005);
  bodyGain.gain.exponentialRampToValueAtTime(peak * 0.06, impactAt + 0.025);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, impactAt + dur);
  body.connect(bodyGain);
  bodyGain.connect(out);
  body.start(impactAt);
  body.stop(impactAt + dur);
}

function makeDryBurst(ctx, out, startAt, { dur = 0.04, freq = 2600, q = 2.4, gain = 0.14, hpFreq = 900, pitchEnd = null } = {}) {
  const sr = ctx.sampleRate;
  const len = Math.max(8, Math.ceil(sr * dur));
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  // Sparse micro-crinkle texture (dry paper fiber impulses rather than hiss)
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = Math.pow(Math.sin(Math.PI * u), 0.7) * Math.exp(-u * 2.1);
    const r = Math.random() * 2 - 1;
    const crinkle = Math.random() < 0.18 ? r * 1.6 : r * 0.42;
    const diff = crinkle - prev * 0.52;
    prev = crinkle;
    d[i] = diff * env;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;

  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(hpFreq, startAt);

  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(freq, startAt);
  if (pitchEnd !== null) bp.frequency.exponentialRampToValueAtTime(Math.max(180, pitchEnd), startAt + dur);
  bp.Q.setValueAtTime(q, startAt);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, startAt);
  g.gain.linearRampToValueAtTime(gain, startAt + Math.min(0.006, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

  src.connect(hp);
  hp.connect(bp);
  bp.connect(g);
  g.connect(out);
  src.start(startAt);
  src.stop(startAt + dur + 0.01);
}

function playPaperRustle(ctx, out, startAt, { mode = "flip", peak = 0.40 } = {}) {
  const jitter = 0.90 + Math.random() * 0.20;
  const t = startAt;

  if (mode === "close") {
    // 1. Gathering pages
    makeDryBurst(ctx, out, t, { dur: 0.055, freq: 1450 * jitter, q: 1.6, gain: peak * 0.34, hpFreq: 480, pitchEnd: 780 * jitter });
    makeDryBurst(ctx, out, t + 0.028, { dur: 0.075, freq: 760 * jitter, q: 1.1, gain: peak * 0.26, hpFreq: 260, pitchEnd: 380 * jitter });
    // 2. Soft muffled leather cover settle
    const thudAt = t + 0.068;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(98 * jitter, thudAt);
    osc.frequency.exponentialRampToValueAtTime(46, thudAt + 0.075);
    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(220, thudAt);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, thudAt);
    tg.gain.linearRampToValueAtTime(peak * 0.46, thudAt + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0001, thudAt + 0.095);
    osc.connect(lpf);
    lpf.connect(tg);
    tg.connect(out);
    osc.start(thudAt);
    osc.stop(thudAt + 0.11);
    return;
  }

  if (mode === "open") {
    // Soft leather lift creak + thick parchment sheet settling flat
    makeDryBurst(ctx, out, t, { dur: 0.05, freq: 920 * jitter, q: 1.8, gain: peak * 0.28, hpFreq: 320, pitchEnd: 620 * jitter });
    makeDryBurst(ctx, out, t + 0.042, { dur: 0.11, freq: 2150 * jitter, q: 1.9, gain: peak * 0.30, hpFreq: 950, pitchEnd: 1380 * jitter });
    makeDryBurst(ctx, out, t + 0.125, { dur: 0.10, freq: 1650 * jitter, q: 1.3, gain: peak * 0.22, hpFreq: 680, pitchEnd: 880 * jitter });
    // Muted flat settle against table
    const settleAt = t + 0.19;
    makeDryBurst(ctx, out, settleAt, { dur: 0.068, freq: 520 * jitter, q: 0.9, gain: peak * 0.34, hpFreq: 180, pitchEnd: 290 * jitter });
    makeDryBurst(ctx, out, settleAt + 0.012, { dur: 0.042, freq: 2900 * jitter, q: 2.2, gain: peak * 0.16, hpFreq: 1400 });
    return;
  }

  // Natural dry book page flip (3 intimate physical phases — zero windy hiss):
  // Phase 1: Crisp finger-edge lift (2 tiny dry parchment crinkles)
  makeDryBurst(ctx, out, t, { dur: 0.022, freq: 3400 * jitter, q: 2.8, gain: peak * 0.28, hpFreq: 1650 });
  makeDryBurst(ctx, out, t + 0.018, { dur: 0.038, freq: 2450 * jitter, q: 2.1, gain: peak * 0.24, hpFreq: 1180, pitchEnd: 1750 * jitter });

  // Phase 2: Short dry fiber rustle as page arcs smoothly past the spine
  const rubCount = 3;
  for (let i = 0; i < rubCount; i++) {
    const rt = t + 0.044 + i * (0.044 + Math.random() * 0.012);
    const rf = (1580 + i * 260) * jitter;
    makeDryBurst(ctx, out, rt, {
      dur: 0.056,
      freq: rf,
      q: 1.65,
      gain: peak * (0.20 - i * 0.02),
      hpFreq: 860,
      pitchEnd: (rf * 0.72),
    });
  }

  // Phase 3: Hollow soft parchment touch-down slap + tiny corner brush
  const landAt = t + 0.185 + Math.random() * 0.02;
  makeDryBurst(ctx, out, landAt, { dur: 0.055, freq: 560 * jitter, q: 0.95, gain: peak * 0.34, hpFreq: 200, pitchEnd: 310 * jitter });
  makeDryBurst(ctx, out, landAt + 0.014, { dur: 0.032, freq: 2250 * jitter, q: 2.4, gain: peak * 0.16, hpFreq: 1100, pitchEnd: 1350 * jitter });
}

function playTone(ctx, out, startAt, freq, peak = 0.24, dur = 0.22, type = "triangle") {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peak, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
  osc.connect(gain);
  gain.connect(out);
  osc.start(startAt);
  osc.stop(startAt + dur + 0.02);
}

function scheduleSound(ctx, out, kind, opponentTurn, piecePlaced) {
  let now = ctx.currentTime + 0.005;
  // Composite cues have a single envelope and are never queued as separate events.
  if (opponentTurn) playTone(ctx, out, now + 0.105, tones.opponent[0], 0.035, 0.085, "sine");
  const isCheckmate = kind.startsWith("checkmate-");
  if (isCheckmate || kind.startsWith("timeout-")) {
    const [reason, outcome] = kind.split("-");
    if (reason === "checkmate") {
      playWoodClick(ctx, out, now, 163, 0.65);
      piecePlaced = false;
    }
    else playTone(ctx, out, now, 230, 0.19, 0.14);
    kind = outcome;
  }
  if (piecePlaced && (Object.hasOwn(tones, kind) || kind === "gameDraw")) {
    playWoodClick(ctx, out, now);
    now += 0.08;
  }
  if (Object.hasOwn(tones, kind)) {
    const ui = uiEvents.has(kind);
    tones[kind].forEach((freq, i) => playTone(ctx, out, now + (ui ? 0.055 : 0.085) * i +
      (["win", "loss"].includes(kind) ? 0.1 : 0), freq, ui ? 0.14 : 0.19,
      kind === "button" ? 0.055 : ui ? 0.11 : 0.18, "sine"));
    return;
  }
  switch (kind) {
    case "bookFlip":
      playPaperRustle(ctx, out, now, { mode: "flip", peak: 0.44 });
      break;
    case "bookOpen":
      playPaperRustle(ctx, out, now, { mode: "open", peak: 0.48 });
      break;
    case "bookClose":
      playPaperRustle(ctx, out, now, { mode: "close", peak: 0.40 });
      break;
    case "capture":
      playWoodClick(ctx, out, now, 165, 0.68);
      playWoodClick(ctx, out, now + 0.019, 192, 0.22);
      break;
    case "castle":
      playWoodClick(ctx, out, now, 185, 0.62, 0.095);
      playWoodClick(ctx, out, now + 0.105, 225, 0.58, 0.095);
      break;
    case "check":
      playWoodClick(ctx, out, now, 200, 0.58, 0.09);
      playTone(ctx, out, now + 0.040, 659.25, 0.24, 0.22, "triangle");
      playTone(ctx, out, now + 0.085, 880, 0.2, 0.26, "sine");
      break;
    case "promote":
      playWoodClick(ctx, out, now, 210, 0.55, 0.09);
      playTone(ctx, out, now + 0.045, 523.25, 0.22, 0.18, "triangle");
      playTone(ctx, out, now + 0.11, 659.25, 0.22, 0.2, "triangle");
      playTone(ctx, out, now + 0.195, 783.99, 0.24, 0.28, "sine");
      break;
    case "gameStart":
      playTone(ctx, out, now, 392.0, 0.22, 0.2, "triangle");
      playTone(ctx, out, now + 0.095, 523.25, 0.24, 0.28, "sine");
      break;
    case "gameEnd":
      if (!isCheckmate) playWoodClick(ctx, out, now, 165, 0.6, 0.11);
      playTone(ctx, out, now + 0.045, 523.25, 0.22, 0.3, "triangle");
      playTone(ctx, out, now + 0.17, 392.0, 0.2, 0.36, "triangle");
      playTone(ctx, out, now + 0.295, 329.63, 0.22, 0.46, "sine");
      break;
    case "gameDraw":
      playTone(ctx, out, now, 440, 0.2, 0.24, "triangle");
      playTone(ctx, out, now + 0.13, 440, 0.18, 0.3, "sine");
      break;
    case "lowTime":
      playTone(ctx, out, now, 920, 0.16, 0.065, "sine");
      break;
    default:
      playWoodClick(ctx, out, now);
      break;
  }
}

export function playChessSound(kind = "move", { enabled = true, win = globalThis, opponentTurn = false, piecePlaced = false } = {}) {
  const player = players.get(win);
  const ctx = player?.ctx;
  const isBook = kind === "bookFlip" || kind === "bookOpen" || kind === "bookClose";
  const group = uiEvents.has(kind) ? "ui" : "game";
  const level = soundVolume(win, group);
  if (!enabled || !level || !ctx || ctx.state === "closed" || win.document?.hidden) return false;
  const prev = player.active;
  const elapsed = ctx.currentTime - (prev?.at ?? -1);
  if (!isBook && prev?.kind === kind && elapsed < (kind === "notification" ? 1 : 0.12)) return false;
  if (!isBook && prev?.group === "game" && group === "ui" && elapsed < 0.4) return false;
  if (isBook && prev?.kind === kind && elapsed < 0.11) return false;
  if (kind === "taskStart" && elapsed < 0.35) return false;
  try {
    silence(player);
    const gain = ctx.createGain();
    gain.gain.value = level;
    gain.connect(ctx.destination);
    const cue = { kind, at: ctx.currentTime, gain, group };
    player.active = cue;
    const play = () => {
      if (player.active === cue && ctx.state === "running") scheduleSound(ctx, gain, kind, opponentTurn, piecePlaced);
    };
    if (ctx.state === "running") play();
    else ctx.resume().then(play).catch(() => {});
    return true;
  } catch { return false; }
}
