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

function playWoodClick(ctx, out, startAt, freq = 185, peak = 0.62, dur = 0.095) {
  // Crisp filtered noise burst (wooden piece meeting board surface)
  const bufSize = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufSize; i++) {
    const t = i / bufSize;
    data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 22);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq * 4.5, startAt);
  filter.Q.setValueAtTime(1.4, startAt);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(peak * 0.85, startAt);
  nGain.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(out);
  noise.start(startAt);
  noise.stop(startAt + dur + 0.01);

  // Warm resonant wooden body thump
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq * 1.6, startAt);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.58, startAt + dur);

  const oGain = ctx.createGain();
  oGain.gain.setValueAtTime(peak, startAt);
  oGain.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
  osc.connect(oGain);
  oGain.connect(out);
  osc.start(startAt);
  osc.stop(startAt + dur + 0.015);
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

function scheduleSound(ctx, out, kind, opponentTurn) {
  const now = ctx.currentTime + 0.005;
  // Composite cues have a single envelope and are never queued as separate events.
  if (opponentTurn) playTone(ctx, out, now + 0.105, tones.opponent[0], 0.075, 0.1, "sine");
  if (kind.startsWith("checkmate-") || kind.startsWith("timeout-")) {
    const [reason, outcome] = kind.split("-");
    if (reason === "checkmate") playWoodClick(ctx, out, now, 132, 0.54, 0.13);
    else playTone(ctx, out, now, 230, 0.19, 0.14);
    kind = outcome;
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
      playWoodClick(ctx, out, now, 155, 0.78, 0.115);
      playWoodClick(ctx, out, now + 0.032, 310, 0.42, 0.08);
      break;
    case "castle":
      playWoodClick(ctx, out, now, 185, 0.62, 0.095);
      playWoodClick(ctx, out, now + 0.105, 225, 0.58, 0.095);
      break;
    case "check":
      playWoodClick(ctx, out, now, 200, 0.58, 0.09);
      playTone(ctx, out, now + 0.015, 659.25, 0.24, 0.22, "triangle");
      playTone(ctx, out, now + 0.085, 880, 0.2, 0.26, "sine");
      break;
    case "promote":
      playWoodClick(ctx, out, now, 210, 0.55, 0.09);
      playTone(ctx, out, now + 0.025, 523.25, 0.22, 0.18, "triangle");
      playTone(ctx, out, now + 0.11, 659.25, 0.22, 0.2, "triangle");
      playTone(ctx, out, now + 0.195, 783.99, 0.24, 0.28, "sine");
      break;
    case "gameStart":
      playTone(ctx, out, now, 392.0, 0.22, 0.2, "triangle");
      playTone(ctx, out, now + 0.095, 523.25, 0.24, 0.28, "sine");
      break;
    case "gameEnd":
      playWoodClick(ctx, out, now, 165, 0.6, 0.11);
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
      playWoodClick(ctx, out, now, 195, 0.64, 0.095);
      break;
  }
}

export function playChessSound(kind = "move", { enabled = true, win = globalThis, opponentTurn = false } = {}) {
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
      if (player.active === cue && ctx.state === "running") scheduleSound(ctx, gain, kind, opponentTurn);
    };
    if (ctx.state === "running") play();
    else ctx.resume().then(play).catch(() => {});
    return true;
  } catch { return false; }
}
