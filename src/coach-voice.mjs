export const COACH_AVATAR_URL = "/src/assets/images/karo_coach_avatar_1798491945103.jpg";

export const COACH_VOICE_OPTIONS = Object.freeze([
  { id: "Charon", label: "Charon · Warm & ruhig" },
  { id: "Fenrir", label: "Fenrir · Klar & direkt" },
  { id: "Puck", label: "Puck · Lebendig & motivierend" },
  { id: "Kore", label: "Kore · Freundlich & klar" },
  { id: "Zephyr", label: "Zephyr · Sanft & gelassen" },
]);

const MAX_CACHE_ENTRIES = 30;
const SVG_NS = "http://www.w3.org/2000/svg";

function cleanSpokenText(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

function base64ToBlobUrl(base64, mimeType = "audio/wav") {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  return URL.createObjectURL(blob);
}

function pickBestGermanBrowserVoice(win) {
  const synth = win?.speechSynthesis;
  if (!synth || typeof synth.getVoices !== "function") return null;
  const voices = synth.getVoices() || [];
  if (!voices.length) return null;

  const scoreVoice = (v) => {
    const lang = String(v.lang || "").toLowerCase();
    const name = String(v.name || "").toLowerCase();
    if (!lang.startsWith("de")) return -1;
    let score = lang === "de-de" ? 40 : 25;
    if (name.includes("google") && name.includes("deutsch")) score += 60;
    else if (name.includes("google")) score += 45;
    if (name.includes("natural") || name.includes("neural") || name.includes("wavenet")) score += 35;
    if (name.includes("premium") || name.includes("enhanced") || name.includes("anna") || name.includes("katja") || name.includes("conrad") || name.includes("seraphina")) score += 20;
    if (v.localService) score += 5;
    return score;
  };

  let best = null;
  let bestScore = -1;
  for (const voice of voices) {
    const s = scoreVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  return bestScore >= 0 ? best : null;
}

function createIcon(doc, kind) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  if (kind === "stop") {
    const rect = doc.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "6");
    rect.setAttribute("y", "6");
    rect.setAttribute("width", "12");
    rect.setAttribute("height", "12");
    rect.setAttribute("rx", "2");
    rect.setAttribute("fill", "currentColor");
    svg.append(rect);
  } else {
    const poly = doc.createElementNS(SVG_NS, "polygon");
    poly.setAttribute("points", "11 5 6 9 2 9 2 15 6 15 11 19 11 5");
    poly.setAttribute("fill", "currentColor");
    const wave1 = doc.createElementNS(SVG_NS, "path");
    wave1.setAttribute("d", "M15.5 8.5a5 5 0 0 1 0 7");
    const wave2 = doc.createElementNS(SVG_NS, "path");
    wave2.setAttribute("d", "M19 5a10 10 0 0 1 0 14");
    svg.append(poly, wave1, wave2);
  }
  return svg;
}

export class CoachSpeaker {
  constructor() {
    this.audio = null;
    this.activeClipId = null;
    this.loadingClipId = null;
    this.cache = new Map();
    this.listeners = new Set();
    this.playSeq = 0;
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const state = {
      activeClipId: this.activeClipId,
      loadingClipId: this.loadingClipId,
    };
    for (const listener of this.listeners) {
      try { listener(state); } catch {}
    }
  }

  isActive(clipId) {
    return Boolean(clipId) && (this.activeClipId === clipId || this.loadingClipId === clipId);
  }

  isLoading(clipId) {
    return Boolean(clipId) && this.loadingClipId === clipId;
  }

  cacheAudioUrl(key, url) {
    if (this.cache.has(key)) return;
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      const oldestUrl = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      try { URL.revokeObjectURL(oldestUrl); } catch {}
    }
    this.cache.set(key, url);
  }

  stop(win = typeof window !== "undefined" ? window : null) {
    this.playSeq++;
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.currentTime = 0;
      } catch {}
      this.audio = null;
    }
    if (win?.speechSynthesis) {
      try { win.speechSynthesis.cancel(); } catch {}
    }
    if (this.activeClipId !== null || this.loadingClipId !== null) {
      this.activeClipId = null;
      this.loadingClipId = null;
      this.emit();
    }
  }

  async playAudioUrl(url, clipId, seq) {
    return new Promise((resolve, reject) => {
      if (seq !== this.playSeq) {
        resolve(false);
        return;
      }
      const audio = new Audio(url);
      this.audio = audio;
      this.loadingClipId = null;
      this.activeClipId = clipId;
      this.emit();

      const cleanup = () => {
        if (this.audio === audio) this.audio = null;
        if (seq === this.playSeq) {
          this.activeClipId = null;
          this.loadingClipId = null;
          this.emit();
        }
      };

      audio.addEventListener("ended", () => {
        cleanup();
        resolve(true);
      }, { once: true });

      audio.addEventListener("error", () => {
        cleanup();
        reject(new Error("Audio konnte nicht abgespielt werden."));
      }, { once: true });

      audio.play().catch((err) => {
        cleanup();
        reject(err);
      });
    });
  }

  speakWithBrowser(text, clipId, seq, win, fallbackReason = "") {
    return new Promise((resolve) => {
      if (seq !== this.playSeq) {
        resolve({ source: "cancelled", note: "" });
        return;
      }
      const synth = win?.speechSynthesis;
      if (!synth || typeof win?.SpeechSynthesisUtterance !== "function") {
        this.loadingClipId = null;
        this.activeClipId = null;
        this.emit();
        resolve({
          source: "error",
          note: fallbackReason || "Sprachausgabe wird von diesem Browser nicht unterstützt.",
        });
        return;
      }

      try { synth.cancel(); } catch {}
      const utterance = new win.SpeechSynthesisUtterance(text);
      utterance.lang = "de-DE";
      utterance.rate = 0.98;
      utterance.pitch = 1.0;
      const chosenVoice = pickBestGermanBrowserVoice(win);
      if (chosenVoice) utterance.voice = chosenVoice;

      const voiceLabel = chosenVoice?.name ? chosenVoice.name : "Deutsch";
      const note = fallbackReason
        ? `${fallbackReason} Browser-Stimme aktiv (${voiceLabel}).`
        : `Browser-Stimme (${voiceLabel}).`;

      this.loadingClipId = null;
      this.activeClipId = clipId;
      this.emit();

      const finish = () => {
        if (seq === this.playSeq) {
          this.activeClipId = null;
          this.loadingClipId = null;
          this.emit();
        }
      };

      utterance.addEventListener("end", () => {
        finish();
        resolve({ source: "browser", voice: voiceLabel, note });
      }, { once: true });

      utterance.addEventListener("error", () => {
        finish();
        resolve({ source: "error", note: "Browser-Sprachausgabe konnte nicht gestartet werden." });
      }, { once: true });

      try {
        synth.speak(utterance);
        // Immediately notify caller of fallback voice note while speaking continues
        resolve({ source: "browser", voice: voiceLabel, note, pending: true });
      } catch {
        finish();
        resolve({ source: "error", note: "Browser-Sprachausgabe konnte nicht gestartet werden." });
      }
    });
  }

  async speak(rawText, { clipId = "coach", voice = "Charon", win = typeof window !== "undefined" ? window : null, onStatus } = {}) {
    const text = cleanSpokenText(rawText);
    if (!text) return { source: "error", note: "Kein Text zum Vorlesen vorhanden." };

    this.stop(win);
    const seq = ++this.playSeq;
    const chosenVoice = COACH_VOICE_OPTIONS.some((v) => v.id === voice) ? voice : "Charon";
    const cacheKey = `${chosenVoice}::${text}`;

    this.loadingClipId = clipId;
    this.activeClipId = null;
    this.emit();

    const notify = (note) => {
      if (typeof onStatus === "function" && seq === this.playSeq) {
        try { onStatus(note); } catch {}
      }
    };

    // Reuse cached Gemini WAV audio if available
    const cachedUrl = this.cache.get(cacheKey);
    if (cachedUrl) {
      const note = `Gemini-Stimme (${chosenVoice})`;
      notify(note);
      try {
        await this.playAudioUrl(cachedUrl, clipId, seq);
        return { source: "gemini", voice: chosenVoice, note };
      } catch {
        // Fall back to browser speech if autoplay or playback fails
        return this.speakWithBrowser(text, clipId, seq, win, "Audio-Wiedergabe blockiert.");
      }
    }

    let fallbackReason = "";
    try {
      const res = await fetch("/api/ai/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, voice: chosenVoice }),
      });
      if (seq !== this.playSeq) return { source: "cancelled", note: "" };
      const payload = await res.json().catch(() => ({}));

      if (res.ok && payload?.audioBase64) {
        const url = base64ToBlobUrl(payload.audioBase64, payload.mimeType || "audio/wav");
        this.cacheAudioUrl(cacheKey, url);
        const note = `Gemini-Stimme (${payload.voice || chosenVoice})`;
        notify(note);
        try {
          await this.playAudioUrl(url, clipId, seq);
          return { source: "gemini", voice: payload.voice || chosenVoice, note };
        } catch {
          fallbackReason = "Audio-Wiedergabe blockiert.";
        }
      } else if (payload?.error === "ai_not_configured" || res.status === 503) {
        fallbackReason = "Gemini-Stimme benötigt GEMINI_API_KEY.";
      } else {
        fallbackReason = "Gemini-Stimme gerade nicht erreichbar.";
      }
    } catch {
      if (seq !== this.playSeq) return { source: "cancelled", note: "" };
      fallbackReason = "Server-Sprachausgabe nicht erreichbar.";
    }

    const result = await this.speakWithBrowser(text, clipId, seq, win, fallbackReason);
    if (result?.note) notify(result.note);
    return result;
  }
}

export const sharedCoachSpeaker = new CoachSpeaker();

export function createCoachBubble(doc, {
  clipId = "coach",
  tone = "",
  badge = null,
  headline = "",
  metaNode = null,
  callout = null,
  lines = [],
  extraNodes = [],
  voiceNote = "",
  isSpeaking = false,
  isLoading = false,
  onToggleSpeak = null,
  ariaLabel = "Coach-Kommentar vorlesen",
} = {}) {
  const wrap = doc.createElement("div");
  wrap.className = `karo-coach-bubble${tone ? ` is-${tone}` : ""}${isSpeaking ? " is-speaking" : ""}`;
  wrap.dataset.coachClip = clipId;

  const avatarWrap = doc.createElement("div");
  avatarWrap.className = "karo-coach-avatar-wrap";

  const avatarFallback = doc.createElement("span");
  avatarFallback.className = "karo-coach-avatar-fallback";
  avatarFallback.setAttribute("aria-hidden", "true");
  avatarFallback.textContent = "K";

  const img = doc.createElement("img");
  img.className = "karo-coach-avatar";
  img.src = COACH_AVATAR_URL;
  img.alt = "Karo Schachcoach";
  img.width = 52;
  img.height = 52;
  img.decoding = "async";
  img.addEventListener("error", () => {
    img.hidden = true;
    avatarFallback.hidden = false;
  });
  avatarFallback.hidden = true;
  avatarWrap.append(img, avatarFallback);

  const speech = doc.createElement("div");
  speech.className = "karo-coach-speech";

  if (badge || headline || metaNode || onToggleSpeak) {
    const head = doc.createElement("div");
    head.className = "karo-coach-speech-head";

    if (badge) head.append(badge);
    if (headline) {
      const strong = doc.createElement("strong");
      strong.className = "karo-coach-headline";
      strong.textContent = headline;
      head.append(strong);
    }
    if (metaNode) head.append(metaNode);

    if (onToggleSpeak) {
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.className = `karo-coach-speak-btn${isSpeaking ? " is-active" : ""}`;
      btn.dataset.coachSpeakBtn = clipId;
      btn.setAttribute("aria-pressed", String(isSpeaking));
      btn.setAttribute("aria-label", isSpeaking ? "Vorlesen stoppen" : ariaLabel);
      btn.append(createIcon(doc, isSpeaking ? "stop" : "play"));
      const label = doc.createElement("span");
      label.textContent = isLoading ? "Lädt …" : isSpeaking ? "Stopp" : "Vorlesen";
      btn.append(label);
      btn.addEventListener("click", onToggleSpeak);
      head.append(btn);
    }

    speech.append(head);
  }

  if (callout) speech.append(callout);

  for (const line of lines) {
    if (!line) continue;
    const p = doc.createElement("p");
    p.className = "karo-coach-text";
    if (typeof line === "string") {
      p.textContent = line;
    } else {
      p.textContent = line.text || "";
      if (line.muted) p.classList.add("muted");
      if (line.small) p.classList.add("small");
    }
    speech.append(p);
  }

  for (const node of extraNodes) {
    if (node) speech.append(node);
  }

  const noteEl = doc.createElement("p");
  noteEl.className = "karo-coach-voice-note small muted";
  noteEl.dataset.coachVoiceNote = clipId;
  noteEl.textContent = voiceNote || "";
  noteEl.hidden = !voiceNote;
  speech.append(noteEl);

  wrap.append(avatarWrap, speech);
  return wrap;
}

export function syncCoachBubbleSpeaking(root, state) {
  if (!root) return;
  const bubbles = root.querySelectorAll("[data-coach-clip]");
  for (const bubble of bubbles) {
    const id = bubble.dataset.coachClip;
    const active = Boolean(id) && (state.activeClipId === id || state.loadingClipId === id);
    const loading = Boolean(id) && state.loadingClipId === id;
    bubble.classList.toggle("is-speaking", active);
    const btn = bubble.querySelector("[data-coach-speak-btn]");
    if (btn) {
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      btn.setAttribute("aria-label", active ? "Vorlesen stoppen" : "Coach-Kommentar vorlesen");
      const label = btn.querySelector("span");
      if (label) label.textContent = loading ? "Lädt …" : active ? "Stopp" : "Vorlesen";
      const doc = btn.ownerDocument;
      const oldSvg = btn.querySelector("svg");
      if (oldSvg && doc) oldSvg.replaceWith(createIcon(doc, active ? "stop" : "play"));
    }
  }
}
