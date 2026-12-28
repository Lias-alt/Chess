import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";

const inviteHeader = "x-chess-invite";

export async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashInviteEmail(env, email) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.AUTH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(normalizeEmail(email)));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export async function createInvite(env, { email, createdBy = null, expiresAt }) {
  const normalizedEmail = normalizeEmail(email);
  const expires = Number(expiresAt);
  if (!normalizedEmail || !Number.isFinite(expires) || expires <= Date.now()) throw new TypeError("Invite email and future expiry are required");
  const random = crypto.getRandomValues(new Uint8Array(32));
  const token = [...random].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const id = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO invites (id, token_hash, created_by, intended_email_hash, max_uses, uses, expires_at, created_at)
    VALUES (?, ?, ?, ?, 1, 0, ?, ?)`)
    .bind(id, await sha256(token), createdBy, await hashInviteEmail(env, normalizedEmail), expires, Date.now()).run();
  return token;
}

export async function createBootstrapInvite(env, { email, expiresAt }) {
  const normalizedEmail = normalizeEmail(email);
  const expires = Number(expiresAt);
  if (!normalizedEmail || !Number.isFinite(expires) || expires <= Date.now()) throw new TypeError("Invite email and future expiry are required");
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const id = crypto.randomUUID();
  const now = Date.now();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE admin_bootstrap_state SET bootstrap_invite_id = ?, bootstrap_invite_issued_at = ?
      WHERE singleton = 1 AND bootstrap_invite_id IS NULL AND consumed_at IS NULL AND ? < ?
      AND NOT EXISTS (SELECT 1 FROM app_users WHERE role = 'admin')`)
      .bind(id, now, now, Number(env.ADMIN_BOOTSTRAP_EXPIRES_AT)),
    env.DB.prepare(`INSERT INTO invites (id, token_hash, created_by, intended_email_hash, max_uses, uses, expires_at, created_at)
      SELECT ?, ?, NULL, ?, 1, 0, ?, ? FROM admin_bootstrap_state
      WHERE singleton = 1 AND bootstrap_invite_id = ? AND bootstrap_invite_issued_at = ?`)
      .bind(id, await sha256(token), await hashInviteEmail(env, normalizedEmail), expires, now, id, now),
    env.DB.prepare(`INSERT INTO audit_events (id, actor_id, event_type, subject_type, subject_id, metadata_json, created_at)
      SELECT ?, NULL, 'admin.bootstrap_invite.created', 'invite', ?, '{}', ?
      WHERE changes() = 1`)
      .bind(crypto.randomUUID(), id, now),
  ]);
  if ((results[0]?.meta?.changes ?? 0) !== 1 || (results[1]?.meta?.changes ?? 0) !== 1) throw new Error("Bootstrap invite unavailable");
  return { id, token, expiresAt: expires };
}

function authConfig(env) {
  if (!env.DB) throw new Error("D1 binding unavailable");
  if (typeof env.AUTH_SECRET !== "string" || env.AUTH_SECRET.length < 32) throw new Error("Auth secret unavailable");
  if (typeof env.AUTH_BASE_URL !== "string") throw new Error("Auth base URL unavailable");
  const baseURL = new URL(env.AUTH_BASE_URL);
  if (env.APP_ENV === "production" && baseURL.protocol !== "https:") throw new Error("Production auth requires HTTPS");
  const origins = String(env.AUTH_ALLOWED_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  if (!origins.includes(baseURL.origin)) throw new Error("Auth base origin must be explicitly trusted");
  if (origins.some((origin) => new URL(origin).origin !== origin)) throw new Error("Allowed origins must be exact origins without paths");
  return { baseURL: baseURL.origin, origins };
}

async function ensureAppUser(env, user) {
  const userId = String(user.id);
  const handle = `p-${userId.replace(/[^a-z0-9]/gi, "").slice(0, 29)}`.toLowerCase();
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO app_users (id, auth_user_id, handle, normalized_handle, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(auth_user_id) DO NOTHING`)
      .bind(userId, userId, handle, handle, now, now),
    env.DB.prepare(`INSERT INTO profiles (user_id, display_name, created_at, updated_at)
      VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at`)
      .bind(userId, String(user.name || "Spieler").slice(0, 80), now, now),
    env.DB.prepare(`INSERT INTO user_settings (user_id, settings_json, schema_version, updated_at)
      VALUES (?, '{}', 1, ?) ON CONFLICT(user_id) DO NOTHING`).bind(userId, now),
  ]);
}

async function validateInvite(env, email, token) {
  if (typeof token !== "string" || token.length < 32 || token.length > 256) return null;
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;
  const emailHash = await hashInviteEmail(env, normalizedEmail);
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(`SELECT id FROM invites
    WHERE token_hash = ? AND intended_email_hash = ? AND revoked_at IS NULL AND expires_at > ? AND uses < max_uses AND max_uses = 1`)
    .bind(tokenHash, emailHash, Date.now()).first();
  return row ? { emailHash, tokenHash } : null;
}

export function createAuth(env) {
  const { baseURL, origins } = authConfig(env);
  return betterAuth({
    appName: "Private Chess",
    baseURL,
    basePath: "/api/auth",
    secret: env.AUTH_SECRET,
    trustedOrigins: origins,
    database: env.DB,
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
    },
    session: { expiresIn: 7 * 24 * 60 * 60, updateAge: 24 * 60 * 60, freshAge: 15 * 60 },
    disabledPaths: ["/request-password-reset", "/reset-password"],
    rateLimit: { enabled: true, storage: "database", window: 60, max: 10 },
    advanced: {
      useSecureCookies: true,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: true, path: "/" },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const valid = await validateInvite(env, ctx.body?.email, ctx.headers?.get?.(inviteHeader));
        if (!valid) throw new APIError("FORBIDDEN", { message: "A valid invitation is required." });
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-up/email") return;
        const returned = ctx.context.returned;
        if (returned instanceof APIError) return;
        const valid = await validateInvite(env, ctx.body?.email, ctx.headers?.get?.(inviteHeader));
        if (!valid) throw new APIError("INTERNAL_SERVER_ERROR", { message: "Registration could not be finalized." });
        const consumed = await env.DB.prepare(`UPDATE invites SET uses = uses + 1
          WHERE token_hash = ? AND intended_email_hash = ? AND revoked_at IS NULL AND expires_at > ? AND uses = 0 AND max_uses = 1
          RETURNING id`).bind(valid.tokenHash, valid.emailHash, Date.now()).first();
        if (!consumed) throw new APIError("INTERNAL_SERVER_ERROR", { message: "Registration could not be finalized." });
      }),
    },
    databaseHooks: {
      user: {
        create: { after: async (user) => ensureAppUser(env, user) },
        update: { after: async (user) => {
          await env.DB.prepare("UPDATE profiles SET display_name = ?, updated_at = ? WHERE user_id = ?")
            .bind(String(user.name || "Spieler").slice(0, 80), Date.now(), String(user.id)).run();
        } },
        delete: { after: async (user) => {
          await env.DB.prepare("DELETE FROM app_users WHERE auth_user_id = ?").bind(String(user.id)).run();
        } },
      },
      session: {
        create: { before: async (session) => {
          let user = await env.DB.prepare("SELECT status FROM app_users WHERE auth_user_id = ?").bind(String(session.userId)).first();
          if (!user) {
            const authUser = await env.DB.prepare('SELECT id, name FROM "user" WHERE id = ?').bind(String(session.userId)).first();
            if (authUser) {
              await ensureAppUser(env, authUser);
              user = await env.DB.prepare("SELECT status FROM app_users WHERE auth_user_id = ?").bind(String(session.userId)).first();
            }
          }
          if (!user || user.status !== "active") throw new APIError("FORBIDDEN", { message: "Account is unavailable." });
        } },
      },
    },
  });
}

export async function getCurrentAppUser(request, env, auth = createAuth(env)) {
  const result = await auth.api.getSession({ headers: request.headers });
  if (!result?.user) return null;
  const row = await env.DB.prepare(`SELECT u.id, u.handle, u.status, u.role, p.display_name, p.avatar_key, p.bio, p.visibility, p.show_presence, p.created_at, p.preferred_modes_json
    FROM app_users u JOIN profiles p ON p.user_id = u.id WHERE u.auth_user_id = ?`)
    .bind(String(result.user.id)).first();
  if (!row || row.status !== "active") return null;
  return { id: row.id, handle: row.handle, status: row.status, role: row.role,
    displayName: row.display_name, avatarKey: row.avatar_key, bio: row.bio, visibility: row.visibility, showPresence: Boolean(row.show_presence), joinedAt: row.created_at,
    preferredModes: (() => { try { const modes=JSON.parse(row.preferred_modes_json); return Array.isArray(modes)?modes:[]; } catch { return []; } })() };
}

export async function suspendAccount(env, authUserId) {
  const results = await env.DB.batch([
    env.DB.prepare("UPDATE app_users SET status = 'disabled', updated_at = ? WHERE auth_user_id = ? AND status <> 'deleted'")
      .bind(Date.now(), String(authUserId)),
    env.DB.prepare('DELETE FROM "session" WHERE "userId" = ?').bind(String(authUserId)),
  ]);
  if (results[0]?.meta?.changes !== 1) throw new Error("Account mapping not found");
  return { status: "disabled", sessionsRevoked: results[1]?.meta?.changes ?? 0 };
}

export async function changeAccountStatus(env, actorId, targetId, status) {
  if (!['active', 'disabled'].includes(status)) throw new TypeError('Invalid account status');
  if (actorId === targetId) throw new Error('Self status changes are not allowed');
  const target = await env.DB.prepare('SELECT id, auth_user_id, role, status FROM app_users WHERE id = ?')
    .bind(String(targetId)).first();
  if (!target || target.status === 'deleted' || target.status === 'deletion_pending') throw new Error('Account unavailable');
  if (target.role === 'admin' && status === 'disabled') {
    const admins = await env.DB.prepare("SELECT COUNT(*) AS count FROM app_users WHERE role = 'admin' AND status = 'active'").first();
    if ((admins?.count ?? 0) <= 1) throw new Error('Cannot disable the last active administrator');
  }
  const now = Date.now();
  const statements = [env.DB.prepare(`UPDATE app_users SET status = ?, updated_at = ?
    WHERE id = ? AND status IN ('active', 'disabled')`).bind(status, now, target.id)];
  if (status === 'disabled' && target.auth_user_id) {
    statements.push(env.DB.prepare('DELETE FROM "session" WHERE "userId" = ?').bind(target.auth_user_id));
  }
  statements.push(env.DB.prepare(`INSERT INTO audit_events (id, actor_id, event_type, subject_type, subject_id, metadata_json, created_at)
    VALUES (?, ?, ?, 'app_user', ?, '{}', ?)`).bind(crypto.randomUUID(), actorId, `account.${status}`, target.id, now));
  const result = await env.DB.batch(statements);
  if (result[0]?.meta?.changes !== 1) throw new Error('Account status was not changed');
  return { id: target.id, status, sessionsRevoked: status === 'disabled' ? result[1]?.meta?.changes ?? 0 : 0 };
}

export async function updateOwnProfile(env, userId, profile) {
  const now = Date.now();
  const setters=["display_name = ?","bio = ?","visibility = ?","show_presence = ?"], values=[profile.displayName,profile.bio,profile.visibility,profile.showPresence?1:0];
  if(profile.avatarKey!==undefined){setters.push("avatar_key = ?");values.push(profile.avatarKey);}
  if(profile.preferredModes!==undefined){setters.push("preferred_modes_json = ?");values.push(JSON.stringify(profile.preferredModes));}
  setters.push("updated_at = ?");values.push(now,userId,userId);
  const result=await env.DB.prepare(`UPDATE profiles SET ${setters.join(", ")} WHERE user_id = ? AND EXISTS (SELECT 1 FROM app_users WHERE id = ? AND status = 'active')`).bind(...values).run();
  return (result.meta?.changes ?? 0) === 1;
}

export const authInviteHeader = inviteHeader;
