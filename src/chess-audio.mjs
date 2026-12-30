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
  const group = uiEvents.has(kind) ? "ui" : "game";
  const level = soundVolume(win, group);
  if (!enabled || !level || !ctx || ctx.state === "closed" || win.document?.hidden) return false;
  const prev = player.active;
  const elapsed = ctx.currentTime - (prev?.at ?? -1);
  if (prev?.kind === kind && elapsed < (kind === "notification" ? 1 : 0.12)) return false;
  if (prev?.group === "game" && group === "ui" && elapsed < 0.4) return false;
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
