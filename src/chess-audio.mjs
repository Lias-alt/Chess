/**
 * Synthesized Web Audio API wooden chess sound engine (offline, zero external assets).
 * Includes explicit user-gesture unlock and master gain + soft compressor for crisp, audible playback.
 */

let sharedCtx = null;
let masterGain = null;
let unlockBound = false;

function ensureAudioNodes(win = globalThis) {
  const Ctor = win?.AudioContext ?? win?.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new Ctor();
    masterGain = sharedCtx.createGain();
    masterGain.gain.value = 0.92;
    if (typeof sharedCtx.createDynamicsCompressor === "function") {
      const comp = sharedCtx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;
      masterGain.connect(comp);
      comp.connect(sharedCtx.destination);
    } else {
      masterGain.connect(sharedCtx.destination);
    }
  }
  return { ctx: sharedCtx, out: masterGain || sharedCtx.destination };
}

/** Call inside user gestures (or bind once automatically) so Chrome/Safari/iOS unlock Web Audio immediately. */
export function unlockChessAudio(win = globalThis) {
  try {
    const nodes = ensureAudioNodes(win);
    if (!nodes) return;
    const { ctx } = nodes;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    // Silent 1-sample buffer unlocks iOS Safari audio output reliably
    const buf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* ignore */ }
}

/** Automatically bind one-time audio unlock listeners to the document. */
export function bindAudioUnlock(doc = globalThis.document) {
  if (!doc || unlockBound) return;
  unlockBound = true;
  const win = doc.defaultView || globalThis;
  const onGesture = () => unlockChessAudio(win);
  doc.addEventListener("pointerdown", onGesture, { passive: true, capture: true });
  doc.addEventListener("touchstart", onGesture, { passive: true, capture: true });
  doc.addEventListener("keydown", onGesture, { passive: true, capture: true });
}

/** Pure helper determining which sound cue belongs to a move/status transition. */
export function classifyMoveSound(move, status = null) {
  if (status?.ended) {
    if (status.reason === "checkmate" || status.reason === "timeout" || status.reason === "resignation") {
      return "gameEnd";
    }
    return "gameDraw";
  }
  if (status?.reason === "check") return "check";
  if (!move) return "move";
  if (move.promotion) return "promote";
  if (move.san && (move.san.includes("O-O") || move.san.includes("0-0"))) return "castle";
  if (move.captured) return "capture";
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

function scheduleSound(ctx, out, kind) {
  const now = ctx.currentTime + 0.005;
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

export function playChessSound(kind = "move", { enabled = true, win = globalThis } = {}) {
  if (!enabled) return;
  try {
    const nodes = ensureAudioNodes(win);
    if (!nodes) return;
    const { ctx, out } = nodes;
    if (ctx.state === "suspended") {
      ctx.resume().then(() => scheduleSound(ctx, out, kind)).catch(() => {});
    } else {
      scheduleSound(ctx, out, kind);
    }
  } catch { /* ignore blocked audio contexts */ }
}
