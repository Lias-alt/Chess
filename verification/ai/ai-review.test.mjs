import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyMove,
  summarizeGameReview,
  expectedPoints,
  formatEval,
  evalToBarPercent,
  MOVE_CLASS_ORDER,
} from "../../src/move-classification.mjs";
import { aiConfigStatus, createBotMove, createCoachSpeech, createMoveBatchComments, handleAiApi, TTS_MODEL, COACH_VOICES } from "../../src/ai-core.mjs";

test("all 10 move classification helpers compute expected points and eval formatting", () => {
  assert.equal(MOVE_CLASS_ORDER.length, 10);
  assert.equal(Math.round(expectedPoints(0, null, "w") * 100), 50);
  assert.ok(expectedPoints(500, null, "w") > 0.8);
  assert.ok(expectedPoints(500, null, "b") < 0.2);
  assert.equal(formatEval(140, null), "+1,4");
  assert.equal(formatEval(-80, null), "-0,8");
  assert.equal(formatEval(0, 3), "M3");
  assert.equal(formatEval(0, -2), "-M2");
  assert.equal(evalToBarPercent(0, 2), 98);
  assert.equal(evalToBarPercent(0, -2), 2);
});

test("classifies book, best, missed checkmate, and blunder moves accurately", () => {
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const book = classifyMove({
    fenBefore: startFen,
    move: { color: "w", san: "e4", from: "e2", to: "e4" },
    evalBefore: { cp: 30, mate: null },
    evalAfter: { cp: 25, mate: null },
    candidatesBefore: [{ san: "e4", from: "e2", to: "e4", scoreCp: 30, mate: null }],
    movesBefore: [],
  });
  assert.equal(book.key, "book");
  assert.equal(book.symbol, "B");

  const missedMate = classifyMove({
    fenBefore: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
    move: { color: "w", san: "Kf1", from: "g1", to: "f1" },
    evalBefore: { cp: 29999, mate: 1 },
    evalAfter: { cp: 100, mate: null },
    candidatesBefore: [{ san: "Re8#", from: "e1", to: "e8", scoreCp: 29999, mate: 1 }],
    movesBefore: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "d6", "O-O", "Nf6", "Re1", "O-O"],
  });
  assert.equal(missedMate.key, "miss");
  assert.equal(missedMate.missedMate, 1);
  assert.match(missedMate.explanation, /Schachmatt in 1/);

  const blunder = classifyMove({
    fenBefore: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    move: { color: "w", san: "Ke2", from: "e1", to: "e2" },
    evalBefore: { cp: 30, mate: null },
    evalAfter: { cp: -600, mate: null },
    candidatesBefore: [{ san: "Bb5", from: "f1", to: "b5", scoreCp: 30, mate: null }],
    movesBefore: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "d6", "a3", "a6", "h3", "h6"],
  });
  assert.equal(blunder.key, "blunder");
  assert.equal(blunder.symbol, "??");
});

test("summarizeGameReview calculates accuracy, counts and prioritized key moments", () => {
  const summary = summarizeGameReview([
    { ply: 1, color: "w", key: "book", epLoss: 0, missedMate: null },
    { ply: 2, color: "b", key: "best", epLoss: 0, missedMate: null },
    { ply: 3, color: "w", key: "blunder", epLoss: 0.45, missedMate: null },
    { ply: 4, color: "b", key: "miss", epLoss: 0.3, missedMate: 2 },
  ]);
  assert.ok(summary.accuracy.w < 50);
  assert.ok(summary.accuracy.b < summary.accuracy.w || summary.accuracy.b < 80);
  assert.equal(summary.counts.w.blunder, 1);
  assert.equal(summary.counts.b.miss, 1);
  assert.equal(summary.keyMoments.length, 2);
});

test("ai-core reports missing key honestly without leaking secrets", async () => {
  const status = aiConfigStatus({ GEMINI_API_KEY: "" });
  assert.equal(status.configured, false);
  assert.equal(status.model, "gemini-3.5-flash-lite");
  assert.equal(status.levels.length, 5);

  await assert.rejects(
    () => createBotMove({ fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", level: "1200" }, { GEMINI_API_KEY: "" }),
    (err) => err.status === 503 && err.code === "ai_not_configured",
  );

  const req = new Request("https://karo.example/api/ai/status", { method: "GET" });
  const res = await handleAiApi(req, { GEMINI_API_KEY: "" }, new URL(req.url));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.configured, false);
  assert.equal("apiKey" in body, false);
});

test("ai-core rejects invalid FEN and unsupported methods cleanly", async () => {
  await assert.rejects(
    () => createBotMove({ fen: "invalid fen", level: "1200" }, { GEMINI_API_KEY: "dummy" }),
    (err) => err.status === 400 && err.code === "invalid_fen",
  );
  const getReq = new Request("https://karo.example/api/ai/review", { method: "GET" });
  const res = await handleAiApi(getReq, { GEMINI_API_KEY: "" }, new URL(getReq.url));
  assert.equal(res.status, 405);
});

test("ai-core TTS exposes free Gemini voices and validates input strictly", async () => {
  const status = aiConfigStatus({ GEMINI_API_KEY: "" });
  assert.equal(status.ttsModel, TTS_MODEL);
  assert.equal(TTS_MODEL, "gemini-3.8-flash-lite-tts");
  assert.equal(status.voices.length, Object.keys(COACH_VOICES).length);
  assert.equal(status.voices.length, 5);

  await assert.rejects(
    () => createCoachSpeech({ text: "   ", voice: "Charon" }, { GEMINI_API_KEY: "" }),
    (err) => err.status === 400 && err.code === "invalid_text",
  );
  await assert.rejects(
    () => createCoachSpeech({ text: "Guter Zug!", voice: "UnknownVoice" }, { GEMINI_API_KEY: "" }),
    (err) => err.status === 400 && err.code === "invalid_voice",
  );
  await assert.rejects(
    () => createCoachSpeech({ text: "Guter Zug!", voice: "Charon" }, { GEMINI_API_KEY: "" }),
    (err) => err.status === 503 && err.code === "ai_not_configured",
  );

  const getTts = new Request("https://karo.example/api/ai/tts", { method: "GET" });
  const getRes = await handleAiApi(getTts, { GEMINI_API_KEY: "" }, new URL(getTts.url));
  assert.equal(getRes.status, 405);

  const postTts = new Request("https://karo.example/api/ai/tts", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Starker Zug!", voice: "Kore" }),
  });
  const postRes = await handleAiApi(postTts, { GEMINI_API_KEY: "" }, new URL(postTts.url));
  assert.equal(postRes.status, 503);
  const body = await postRes.json();
  assert.equal(body.error, "ai_not_configured");
});

test("ai-core move-by-move batch coaching validates input and rejects unconfigured requests", async () => {
  await assert.rejects(
    () => createMoveBatchComments({ moves: [] }, { GEMINI_API_KEY: "" }),
    (err) => err.status === 400 && err.code === "invalid_moves",
  );
  await assert.rejects(
    () => createMoveBatchComments({
      moves: [{ ply: 1, color: "w", playedSan: "e4", label: "Buchzug", symbol: "B", evalBeforeCp: 30, evalAfterCp: 25 }],
    }, { GEMINI_API_KEY: "" }),
    (err) => err.status === 503 && err.code === "ai_not_configured",
  );

  const getBatch = new Request("https://karo.example/api/ai/review-moves", { method: "GET" });
  const getRes = await handleAiApi(getBatch, { GEMINI_API_KEY: "" }, new URL(getBatch.url));
  assert.equal(getRes.status, 405);

  const postBatch = new Request("https://karo.example/api/ai/review-moves", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      moves: [{ ply: 1, color: "w", playedSan: "e4", label: "Buchzug", symbol: "B", evalBeforeCp: 30, evalAfterCp: 25 }],
    }),
  });
  const postRes = await handleAiApi(postBatch, { GEMINI_API_KEY: "" }, new URL(postBatch.url));
  assert.equal(postRes.status, 503);
  const body = await postRes.json();
  assert.equal(body.error, "ai_not_configured");
});
