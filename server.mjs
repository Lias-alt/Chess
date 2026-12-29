import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { aiConfigStatus, createBotMove, createGameReview, createMoveBatchComments, createMoveExplanation, createCoachSpeech } from "./src/ai-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, "dist");
const port = Number(process.env.PORT) || 3000;
const host = "0.0.0.0";

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "64kb" }));

const aiRateBuckets = new Map();
const allowAiRequest = (key) => {
  const now = Date.now();
  const id = String(key || "local").slice(0, 120);
  let bucket = aiRateBuckets.get(id);
  if (!bucket || now - bucket.start > 60_000) {
    bucket = { start: now, count: 0 };
    aiRateBuckets.set(id, bucket);
  }
  if (aiRateBuckets.size > 500) {
    for (const [k, v] of aiRateBuckets) if (now - v.start > 60_000) aiRateBuckets.delete(k);
  }
  bucket.count++;
  return bucket.count <= 35;
};

const isSameOrigin = (req) => {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = (req.get("x-forwarded-host") || "").split(",")[0].trim();
    const requestHost = req.get("host") || "";
    return originHost === requestHost || (forwardedHost && originHost === forwardedHost);
  } catch {
    return false;
  }
};

// AI endpoints (shared core logic with Cloudflare Worker)
app.get("/api/ai/status", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(aiConfigStatus(process.env));
});

const wrapAiRoute = (handler) => async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!isSameOrigin(req)) {
    return res.status(403).json({ error: "forbidden_origin", message: "Anfrage aus dieser Herkunft nicht erlaubt." });
  }
  if (!allowAiRequest(req.ip || "local")) {
    return res.status(429).json({ error: "rate_limited", message: "Zu viele KI-Anfragen in kurzer Zeit. Bitte kurz warten." });
  }
  try {
    const payload = await handler(req.body ?? {}, process.env);
    return res.json(payload);
  } catch (error) {
    const status = error?.status ?? 502;
    const code = error?.code ?? "ai_upstream_error";
    const message = status === 503 || status === 400
      ? error.message
      : "Die KI-Auswertung ist gerade nicht erreichbar. Bitte versuche es gleich erneut.";
    return res.status(status).json({ error: code, message });
  }
};

app.post("/api/ai/bot-move", wrapAiRoute(createBotMove));
app.post("/api/ai/review", wrapAiRoute(createGameReview));
app.post("/api/ai/review-moves", wrapAiRoute(createMoveBatchComments));
app.post("/api/ai/explain-move", wrapAiRoute(createMoveExplanation));
app.post("/api/ai/tts", wrapAiRoute(createCoachSpeech));

// Health endpoints
app.get("/api/v1/health", (_req, res) => {
  res.json({ status: "ok", environment: process.env.APP_ENV ?? "aistudio-local" });
});

app.get("/api/v1/health/database", (_req, res) => {
  res.status(503).json({ status: "unavailable", reason: "d1_binding_not_configured" });
});

// Auth / account status stubs (Cloudflare D1 + Better-Auth are unavailable in Node.js local mode)
app.get("/api/v1/admin/first-invite-status", (_req, res) => {
  res.json({ available: false });
});

app.get("/api/v1/admin/bootstrap-status", (_req, res) => {
  res.json({ available: false });
});

app.get(["/api/v1/me", "/api/v1/social", "/api/v1/notifications"], (_req, res) => {
  res.status(401).json({ error: "unauthorized" });
});

app.all("/api/auth", (_req, res) => {
  res.status(503).json({ error: "auth_unavailable" });
});

app.all("/api/auth/*", (_req, res) => {
  res.status(503).json({ error: "auth_unavailable" });
});

app.all("/api/v1/online/*", (_req, res) => {
  res.status(503).json({ error: "rooms_unavailable" });
});

app.all(["/api/v1/presence", "/api/v1/presence/*"], (_req, res) => {
  res.status(503).json({ error: "presence_unavailable" });
});

app.all("/api/v1/*", (_req, res) => {
  res.status(503).json({ error: "service_unavailable" });
});

// Static assets built by scripts/build-web.mjs
app.use(
  express.static(distDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith(".mjs") || filePath.endsWith(".js")) {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      } else if (filePath.endsWith(".wasm")) {
        res.setHeader("Content-Type", "application/wasm");
      }
    },
  }),
);

// SPA fallback for top-level routes only
app.get("*", (req, res, next) => {
  if (
    req.path.startsWith("/api/") ||
    req.path.startsWith("/src/") ||
    req.path.startsWith("/vendor/")
  ) {
    return next();
  }
  return res.sendFile(path.join(distDir, "index.html"));
});

app.listen(port, host, () => {
  console.log(`Karo server running at http://${host}:${port}`);
});
