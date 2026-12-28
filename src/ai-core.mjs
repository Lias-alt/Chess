import { GoogleGenAI } from "@google/genai";
import { Chess } from "chess.js";

export const AI_MODEL = "gemini-3.5-flash-lite";
export const TTS_MODEL = "gemini-3.8-flash-lite-tts";

export const COACH_VOICES = Object.freeze({
  Charon: { id: "Charon", name: "Charon", description: "Warm & ruhig (Standard)" },
  Fenrir: { id: "Fenrir", name: "Fenrir", description: "Klar & direkt" },
  Puck: { id: "Puck", name: "Puck", description: "Lebendig & motivierend" },
  Kore: { id: "Kore", name: "Kore", description: "Freundlich & klar" },
  Zephyr: { id: "Zephyr", name: "Zephyr", description: "Sanft & gelassen" },
});

export const BOT_LEVELS = Object.freeze({
  "600": { id: "600", elo: 600, name: "Ruhig", description: "Einsteigerfreundlich, spielt einfache Pläne und gelegentliche Fehler." },
  "900": { id: "900", elo: 900, name: "Lernend", description: "Solidere Entwicklung, übersieht manchmal tiefere Taktiken." },
  "1200": { id: "1200", elo: 1200, name: "Sicher", description: "Achtet auf Material und Zentrum, guter Trainingspartner." },
  "1500": { id: "1500", elo: 1500, name: "Stark", description: "Aktiv, taktisch aufmerksam und konsequent." },
  "1800": { id: "1800", elo: 1800, name: "Taktik", description: "Sehr präzise und anspruchsvoll bis ins Endspiel." },
});

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 35;
const rateBuckets = new Map();

function checkRateLimit(clientKey) {
  const now = Date.now();
  const key = String(clientKey || "global").slice(0, 120);
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start > RATE_WINDOW_MS) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(key, bucket);
  }
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (now - v.start > RATE_WINDOW_MS) rateBuckets.delete(k);
    }
  }
  bucket.count++;
  return bucket.count <= RATE_MAX_REQUESTS;
}

function getApiKey(env) {
  const key = env?.GEMINI_API_KEY ?? (typeof process !== "undefined" ? process.env?.GEMINI_API_KEY : "");
  return typeof key === "string" && key.trim().length > 0 ? key.trim() : "";
}

export function aiConfigStatus(env) {
  return {
    configured: Boolean(getApiKey(env)),
    model: AI_MODEL,
    ttsModel: TTS_MODEL,
    voices: Object.values(COACH_VOICES),
    levels: Object.values(BOT_LEVELS),
  };
}

let cachedAudioKey = "";
let cachedAudioClient = null;

function createClient(env) {
  const apiKey = getApiKey(env);
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY ist auf dem Server noch nicht eingerichtet.");
    err.status = 503;
    err.code = "ai_not_configured";
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function getAudioClient(env) {
  const apiKey = getApiKey(env);
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY ist auf dem Server noch nicht eingerichtet.");
    err.status = 503;
    err.code = "ai_not_configured";
    throw err;
  }
  if (!cachedAudioClient || cachedAudioKey !== apiKey) {
    cachedAudioKey = apiKey;
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return cachedAudioClient;
}

function safeStr(val, max = 300) {
  return typeof val === "string" ? val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max) : "";
}

function extractJsonText(interaction) {
  const raw = interaction?.output_text;
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error("Die KI hat keine auswertbare Antwort geliefert.");
  }
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("Die KI-Antwort hatte kein gültiges JSON-Format.");
  }
}

export async function createBotMove(input, env) {
  const fen = safeStr(input?.fen, 140);
  const levelId = safeStr(String(input?.level ?? "1200"), 10);
  const level = BOT_LEVELS[levelId] ?? BOT_LEVELS["1200"];
  const lastPlayerMove = safeStr(input?.lastPlayerMove, 24);
  const playerClass = safeStr(input?.lastPlayerClass, 32);

  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    const err = new Error("Ungültige Schachstellung (FEN).");
    err.status = 400;
    err.code = "invalid_fen";
    throw err;
  }
  const legal = chess.moves({ verbose: true });
  if (!legal.length) {
    return { move: null, comment: "Die Partie ist beendet.", level: level.id, model: AI_MODEL };
  }

  const legalByKey = new Map(legal.map((m) => [m.san, m]));
  const rawCandidates = Array.isArray(input?.candidates) ? input.candidates.slice(0, 8) : [];
  const verifiedCandidates = rawCandidates
    .map((c) => {
      const san = safeStr(c?.san, 20);
      const match = legalByKey.get(san) || legal.find((m) => m.from === c?.from && m.to === c?.to && (!c?.promotion || m.promotion === c.promotion));
      if (!match) return null;
      return {
        san: match.san,
        from: match.from,
        to: match.to,
        ...(match.promotion ? { promotion: match.promotion } : {}),
        scoreCp: Number.isFinite(Number(c?.scoreCp)) ? Math.round(Number(c.scoreCp)) : 0,
        mate: c?.mate !== null && c?.mate !== undefined && Number.isFinite(Number(c.mate)) ? Number(c.mate) : null,
      };
    })
    .filter(Boolean);

  const pool = verifiedCandidates.length
    ? verifiedCandidates
    : legal.slice(0, 8).map((m) => ({
        san: m.san,
        from: m.from,
        to: m.to,
        ...(m.promotion ? { promotion: m.promotion } : {}),
        scoreCp: 0,
        mate: null,
      }));

  const ai = createClient(env);
  const candidateLines = pool
    .map((c) => `${c.san} (Bewertung: ${c.mate !== null ? `Matt ${c.mate}` : `${(c.scoreCp / 100).toFixed(2)}`})`)
    .join(", ");

  const prompt = [
    `Du bist ein freundlicher deutscher Schachbot namens Karo (${level.name}, Zielstärke ca. ${level.elo} Elo).`,
    `Stil: ${level.description}`,
    `Aktuelle Stellung (FEN): ${chess.fen()}`,
    lastPlayerMove ? `Letzter Zug des Gegners: ${lastPlayerMove}${playerClass ? ` (Bewertung: ${playerClass})` : ""}` : "Erster Zug der Partie.",
    `Geprüfte legale Kandidatenzüge: ${candidateLines}`,
    `Wähle genau EINEN Zug aus den Kandidatenzügen passend zur Spielstärke ${level.elo} Elo.`,
    `Bei 600–900 darfst du gelegentlich den 2.–4. besten Zug spielen; bei 1500–1800 spielst du fast immer den stärksten Zug.`,
    `Schreibe dazu einen kurzen, natürlichen deutschen Coach-Kommentar (max. 1–2 knappe Sätze, ohne HTML). Lobe starke Züge oder weise kurz und respektvoll auf Ideen/Gefahren hin.`,
  ].join("\n");

  const interaction = await ai.interactions.create({
    model: AI_MODEL,
    store: false,
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          san: { type: "string" },
          comment: { type: "string" },
        },
        required: ["san", "comment"],
      },
    },
  });

  const parsed = extractJsonText(interaction);
  const chosenSan = safeStr(parsed?.san, 24);
  const chosen = pool.find((c) => c.san === chosenSan) || legalByKey.get(chosenSan) || pool[0];
  const comment = safeStr(parsed?.comment, 260) || `Ich spiele ${chosen.san}.`;

  return {
    move: {
      san: chosen.san,
      from: chosen.from,
      to: chosen.to,
      ...(chosen.promotion ? { promotion: chosen.promotion } : {}),
    },
    comment,
    level: level.id,
    model: AI_MODEL,
  };
}

export async function createGameReview(input, env) {
  const rawMoves = Array.isArray(input?.keyMoments) ? input.keyMoments.slice(0, 12) : [];
  if (!rawMoves.length && (!input?.summary || typeof input.summary !== "object")) {
    const err = new Error("Keine Analysedaten übergeben.");
    err.status = 400;
    err.code = "invalid_review_input";
    throw err;
  }

  const accuracyW = Number.isFinite(Number(input?.summary?.accuracy?.w)) ? Number(input.summary.accuracy.w) : null;
  const accuracyB = Number.isFinite(Number(input?.summary?.accuracy?.b)) ? Number(input.summary.accuracy.b) : null;
  const resultText = safeStr(input?.result, 100) || "Partie abgeschlossen";
  const playerColor = input?.playerColor === "b" ? "Schwarz" : input?.playerColor === "w" ? "Weiß" : "beide Seiten";
  const totalMoves = Math.min(400, Math.max(0, Number(input?.summary?.totalMoves) || rawMoves.length));

  const moments = rawMoves.map((m) => ({
    ply: Number(m.ply) || 0,
    moveNumber: Math.floor(((Number(m.ply) || 1) - 1) / 2) + 1,
    color: m.color === "b" ? "Schwarz" : "Weiß",
    playedSan: safeStr(m.playedSan, 20),
    label: safeStr(m.label, 30),
    symbol: safeStr(m.symbol, 6),
    bestSan: safeStr(m.bestMove?.san, 20),
    missedMate: m.missedMate ? Number(m.missedMate) : null,
    evalBefore: Number.isFinite(Number(m.evalBeforeCp)) ? (Number(m.evalBeforeCp) / 100).toFixed(1) : "0.0",
    evalAfter: Number.isFinite(Number(m.evalAfterCp)) ? (Number(m.evalAfterCp) / 100).toFixed(1) : "0.0",
    isCheckmate: Boolean(m.isCheckmate),
  }));

  const ai = createClient(env);
  const prompt = [
    "Du bist ein absolut ehrlicher, direkter und zugleich hilfreicher deutscher Schachtrainer für die App Karo.",
    "Analysiere die folgenden engine-geprüften Partiedaten ohne Schönfärberei: Nenne Fehler und verpasste Chancen offen und konkret, lobe wirklich starke Züge (kein HTML, kein Markdown).",
    `Ergebnis: ${resultText} · Gesamtzahl Halbzüge: ${totalMoves} · Fokus-Perspektive: ${playerColor}`,
    accuracyW !== null && accuracyB !== null ? `Genauigkeit: Weiß ${accuracyW}%, Schwarz ${accuracyB}%` : "",
    "Schlüsselmomente (nutze exakt diese ply-Nummern, Züge und Matt-Angaben — erfinde keine neuen Züge!):",
    ...moments.map(
      (m) =>
        `- ply=${m.ply} (Zug ${m.moveNumber} ${m.color}): ${m.playedSan} [${m.label} ${m.symbol}] · Bewertung ${m.evalBefore} → ${m.evalAfter}${m.bestSan ? ` · Bester Zug: ${m.bestSan}` : ""}${m.missedMate ? ` · VERPASSTES MATT IN ${m.missedMate}!` : ""}${m.isCheckmate ? " · SCHACHMATT!" : ""}`,
    ),
    "Erstelle:",
    "1. summary: Ein kurzes, motivierendes Gesamtfazit (2–4 Sätze).",
    "2. whiteTip: Ein konkreter Verbesserungstipp für Weiß (1 Satz).",
    "3. blackTip: Ein konkreter Verbesserungstipp für Schwarz (1 Satz).",
    "4. moveExplanations: Für JEDEN angegebenen Schlüsselmoment ein Objekt mit ply, headline (kurz, max. 6 Wörter) und explanation (1–2 klare Sätze, bei verpasstem Matt unbedingt explizit sagen, wie Matt in X mit welchem Zug möglich war; brillante/großartige Züge loben!).",
  ]
    .filter(Boolean)
    .join("\n");

  const interaction = await ai.interactions.create({
    model: AI_MODEL,
    store: false,
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          summary: { type: "string" },
          whiteTip: { type: "string" },
          blackTip: { type: "string" },
          moveExplanations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                ply: { type: "integer" },
                headline: { type: "string" },
                explanation: { type: "string" },
              },
              required: ["ply", "headline", "explanation"],
            },
          },
        },
        required: ["summary", "whiteTip", "blackTip", "moveExplanations"],
      },
    },
  });

  const parsed = extractJsonText(interaction);
  const explanations = Array.isArray(parsed?.moveExplanations)
    ? parsed.moveExplanations
        .map((item) => ({
          ply: Number(item?.ply),
          headline: safeStr(item?.headline, 80),
          explanation: safeStr(item?.explanation, 380),
        }))
        .filter((item) => Number.isInteger(item.ply) && item.explanation)
    : [];

  return {
    summary: safeStr(parsed?.summary, 600),
    whiteTip: safeStr(parsed?.whiteTip, 260),
    blackTip: safeStr(parsed?.blackTip, 260),
    moveExplanations: explanations,
    model: AI_MODEL,
  };
}

export async function createMoveExplanation(input, env) {
  const fenBefore = safeStr(input?.fenBefore, 140);
  const playedSan = safeStr(input?.playedSan, 20);
  const bestSan = safeStr(input?.bestSan, 20);
  const label = safeStr(input?.label, 30);
  const missedMate = input?.missedMate ? Number(input.missedMate) : null;
  const evalBefore = Number.isFinite(Number(input?.evalBeforeCp)) ? (Number(input.evalBeforeCp) / 100).toFixed(1) : "0.0";
  const evalAfter = Number.isFinite(Number(input?.evalAfterCp)) ? (Number(input.evalAfterCp) / 100).toFixed(1) : "0.0";
  const color = input?.color === "b" ? "Schwarz" : "Weiß";

  if (!playedSan) {
    const err = new Error("Kein Zug angegeben.");
    err.status = 400;
    err.code = "invalid_move";
    throw err;
  }

  const ai = createClient(env);
  const prompt = [
    "Du bist ein absolut ehrlicher, direkter und hilfreicher deutscher Schachcoach in Karo.",
    "Keine Schönfärberei: Wenn der Zug schwach oder ein Patzer war, sag offen warum und was konkret besser gewesen wäre. Wenn er stark war, erkläre klar seinen Vorteil.",
    `Stellung vor dem Zug (FEN): ${fenBefore}`,
    `Seite: ${color} · Gespielter Zug: ${playedSan} · Bewertung: ${label}`,
    `Stellungswert vorher: ${evalBefore} → nachher: ${evalAfter}`,
    bestSan ? `Bester Engine-Zug: ${bestSan}` : "",
    missedMate ? `Wichtig: Hier wurde ein Matt in ${missedMate} verpasst!` : "",
    "Erkläre diesen einzelnen Zug verständlich auf Deutsch (kein HTML, kein Markdown). Beziehe dich nur auf die gegebenen Fakten.",
  ]
    .filter(Boolean)
    .join("\n");

  const interaction = await ai.interactions.create({
    model: AI_MODEL,
    store: false,
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          headline: { type: "string" },
          explanation: { type: "string" },
          tip: { type: "string" },
        },
        required: ["headline", "explanation", "tip"],
      },
    },
  });

  const parsed = extractJsonText(interaction);
  return {
    headline: safeStr(parsed?.headline, 80),
    explanation: safeStr(parsed?.explanation, 420),
    tip: safeStr(parsed?.tip, 220),
    model: AI_MODEL,
  };
}

export async function createMoveBatchComments(input, env) {
  const rawMoves = Array.isArray(input?.moves) ? input.moves.slice(0, 16) : [];
  if (!rawMoves.length) {
    const err = new Error("Keine Züge zum Kommentieren übergeben.");
    err.status = 400;
    err.code = "invalid_moves";
    throw err;
  }

  const playerColor = input?.playerColor === "b" ? "Schwarz" : input?.playerColor === "w" ? "Weiß" : "beide Seiten";
  const resultText = safeStr(input?.result, 100) || "Partie abgeschlossen";

  const moves = rawMoves
    .map((m) => ({
      ply: Number(m?.ply),
      moveNumber: Math.floor(((Number(m?.ply) || 1) - 1) / 2) + 1,
      color: m?.color === "b" ? "Schwarz" : "Weiß",
      playedSan: safeStr(m?.playedSan, 20),
      label: safeStr(m?.label, 30),
      symbol: safeStr(m?.symbol, 6),
      bestSan: safeStr(m?.bestSan, 20),
      missedMate: m?.missedMate ? Number(m.missedMate) : null,
      evalBefore: Number.isFinite(Number(m?.evalBeforeCp)) ? (Number(m.evalBeforeCp) / 100).toFixed(1) : "0.0",
      evalAfter: Number.isFinite(Number(m?.evalAfterCp)) ? (Number(m.evalAfterCp) / 100).toFixed(1) : "0.0",
      isCheckmate: Boolean(m?.isCheckmate),
      fenBefore: safeStr(m?.fenBefore, 120),
    }))
    .filter((m) => Number.isInteger(m.ply) && m.ply > 0 && m.playedSan);

  if (!moves.length) {
    const err = new Error("Keine gültigen Züge zum Kommentieren übergeben.");
    err.status = 400;
    err.code = "invalid_moves";
    throw err;
  }

  const ai = createClient(env);
  const prompt = [
    "Du bist ein absolut ehrlicher, direkter und zugleich hilfreicher deutscher Schachcoach in Karo.",
    "Der Spieler klickt Zug für Zug vom ersten Zug bis zum Ende durch die Partie. Gib zu JEDEM einzelnen Zug unten einen direkten, ehrlichen und hilfreichen Kommentar auf Deutsch (kein HTML, kein Markdown).",
    "Wichtige Regeln:",
    "- Keine Schönfärberei: Wenn ein Zug ungenau, schwach, ein Fehler oder ein Patzer war, sag das klar und ehrlich, erkläre kurz den Nachteil und nenne konkret den besseren Zug.",
    "- Bei einem verpassten Matt sag explizit, dass ein Matt in X verpasst wurde und mit welchem Zug es möglich gewesen wäre.",
    "- Bei starken, großartigen oder brillanten Zügen sag klar, warum der Zug stark war.",
    "- Bei ruhigen Eröffnungs- oder Normalzügen erkläre kurz und ehrlich die Idee oder ob es ein solider Aufbauzug ist.",
    "- Beziehe dich AUSSCHLIESSLICH auf die angegebenen Engine-Daten. Erfinde NIEMALS eigene Zugnamen (wie Qh5 o. ä.) — nenne eine Alternative nur dann beim Namen, wenn sie exakt bei 'Besser: ...' angegeben ist.",
    `Kontext: ${resultText} · Fokus-Seite: ${playerColor}`,
    "Züge:",
    ...moves.map(
      (m) =>
        `- ply=${m.ply} (Zug ${m.moveNumber} ${m.color}): ${m.playedSan} [${m.label} ${m.symbol}] · Eval ${m.evalBefore} -> ${m.evalAfter}${m.bestSan && m.bestSan !== m.playedSan ? ` · Besser: ${m.bestSan}` : ""}${m.missedMate ? ` · VERPASSTES MATT IN ${m.missedMate}!` : ""}${m.isCheckmate ? " · SCHACHMATT!" : ""}${m.fenBefore ? ` · FEN vor Zug: ${m.fenBefore}` : ""}`,
    ),
    "Liefere für JEDEN oben genannten ply genau ein Objekt mit ply, headline (max. 5 Wörter), explanation (1–2 knappe, ehrliche Sätze) und tip (kurzer praktischer Rat oder leerer String).",
  ].join("\n");

  const interaction = await ai.interactions.create({
    model: AI_MODEL,
    store: false,
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          comments: {
            type: "array",
            items: {
              type: "object",
              properties: {
                ply: { type: "integer" },
                headline: { type: "string" },
                explanation: { type: "string" },
                tip: { type: "string" },
              },
              required: ["ply", "headline", "explanation", "tip"],
            },
          },
        },
        required: ["comments"],
      },
    },
  });

  const parsed = extractJsonText(interaction);
  const comments = Array.isArray(parsed?.comments)
    ? parsed.comments
        .map((item) => ({
          ply: Number(item?.ply),
          headline: safeStr(item?.headline, 80),
          explanation: safeStr(item?.explanation, 380),
          tip: safeStr(item?.tip, 200),
        }))
        .filter((item) => Number.isInteger(item.ply) && item.explanation)
    : [];

  return {
    comments,
    model: AI_MODEL,
  };
}

export async function createCoachSpeech(input, env) {
  const rawText = safeStr(input?.text, 600);
  if (!rawText) {
    const err = new Error("Kein Text zum Vorlesen übergeben.");
    err.status = 400;
    err.code = "invalid_text";
    throw err;
  }

  const requestedVoice = input?.voice === undefined || input?.voice === null || input?.voice === ""
    ? "Charon"
    : safeStr(String(input.voice), 32);
  if (!Object.hasOwn(COACH_VOICES, requestedVoice)) {
    const err = new Error("Unbekannte Coach-Stimme.");
    err.status = 400;
    err.code = "invalid_voice";
    throw err;
  }

  const audioAi = getAudioClient(env);
  const interaction = await audioAi.interactions.create({
    model: TTS_MODEL,
    input: [
      {
        type: "text",
        text: rawText,
        annotations: [
          {
            type: "speech_metadata",
            style: "Freundlicher, ruhiger deutscher Schachtrainer, klar und motivierend",
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ language: "de-DE", voice: requestedVoice }],
    },
    store: false,
  });

  const audio = interaction?.output_audio;
  if (!audio?.data || typeof audio.data !== "string") {
    const err = new Error("Die Sprachausgabe hat keine Audiodaten geliefert.");
    err.status = 502;
    err.code = "tts_empty_audio";
    throw err;
  }

  return {
    audioBase64: audio.data,
    mimeType: audio.mime_type || "audio/wav",
    voice: requestedVoice,
    model: TTS_MODEL,
  };
}

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleAiApi(request, env, url) {
  if (!url.pathname.startsWith("/api/ai/")) return null;

  if (url.pathname === "/api/ai/status" && request.method === "GET") {
    return jsonResponse(aiConfigStatus(env));
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  const clientIp = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "local";
  if (!checkRateLimit(clientIp)) {
    return jsonResponse({ error: "rate_limited", message: "Zu viele KI-Anfragen in kurzer Zeit. Bitte kurz warten." }, 429);
  }

  let body;
  try {
    const text = await request.text();
    if (text.length > 65_536) return jsonResponse({ error: "payload_too_large" }, 413);
    body = JSON.parse(text);
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  try {
    if (url.pathname === "/api/ai/bot-move") {
      return jsonResponse(await createBotMove(body, env));
    }
    if (url.pathname === "/api/ai/review") {
      return jsonResponse(await createGameReview(body, env));
    }
    if (url.pathname === "/api/ai/review-moves") {
      return jsonResponse(await createMoveBatchComments(body, env));
    }
    if (url.pathname === "/api/ai/explain-move") {
      return jsonResponse(await createMoveExplanation(body, env));
    }
    if (url.pathname === "/api/ai/tts") {
      return jsonResponse(await createCoachSpeech(body, env));
    }
    return jsonResponse({ error: "not_found" }, 404);
  } catch (error) {
    const status = error?.status ?? 502;
    const code = error?.code ?? "ai_upstream_error";
    const message = status === 503 || status === 400
      ? error.message
      : "Die KI-Auswertung ist gerade nicht erreichbar. Bitte versuche es gleich erneut.";
    return jsonResponse({ error: code, message }, status);
  }
}
