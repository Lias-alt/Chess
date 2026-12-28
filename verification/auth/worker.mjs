import productWorker from "../../src/worker.mjs";
import { createInvite, sha256, suspendAccount } from "../../src/auth.mjs";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (env.APP_ENV !== "auth-spike") return new Response("Not found", { status: 404 });

    if (url.pathname === "/_spike/invite" && request.method === "POST") {
      const { email } = await request.json().catch(() => ({}));
      try {
        const token = await createInvite(env, { email, expiresAt: Date.now() + 10 * 60_000 });
        return Response.json({ token }, { status: 201 });
      } catch {
        return Response.json({ error: "invalid_test_invite" }, { status: 400 });
      }
    }

    if (url.pathname === "/_spike/suspend" && request.method === "POST") {
      const { authUserId } = await request.json().catch(() => ({}));
      if (typeof authUserId !== "string") return Response.json({ error: "invalid_test_user" }, { status: 400 });
      try {
        return Response.json(await suspendAccount(env, authUserId));
      } catch {
        return Response.json({ error: "suspension_failed" }, { status: 404 });
      }
    }

    if (url.pathname === "/_spike/invite-uses" && request.method === "POST") {
      const { token } = await request.json().catch(() => ({}));
      if (typeof token !== "string") return Response.json({ error: "invalid_test_token" }, { status: 400 });
      const row = await env.DB.prepare("SELECT uses FROM invites WHERE token_hash = ?")
        .bind(await sha256(token)).first();
      return Response.json({ uses: row?.uses ?? null });
    }

    if (url.pathname === "/_spike/expire-session" && request.method === "POST") {
      const { token } = await request.json().catch(() => ({}));
      if (typeof token !== "string") return Response.json({ error: "invalid_test_token" }, { status: 400 });
      const result = await env.DB.prepare('UPDATE "session" SET "expiresAt" = ? WHERE token = ?').bind(Date.now() - 1000, token).run();
      return Response.json({ changed: result.meta?.changes ?? 0 });
    }

    if (url.pathname === "/_spike/status" && request.method === "GET") {
      const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('user','session','account','verification','rateLimit','invites') ORDER BY name").all();
      return Response.json({ tables: tables.results.map((row) => row.name) });
    }

    if (url.pathname === "/_spike/production-auth-check" && request.method === "GET") {
      const productionRequest = new Request("https://chess.example/api/auth/get-session", {
        headers: { origin: "https://chess.example" },
      });
      return productWorker.fetch(productionRequest, { ...env, APP_ENV: "production" }, ctx);
    }

    return productWorker.fetch(request, env, ctx);
  },
};
