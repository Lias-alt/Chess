# Security and privacy specification

Planning threat model for F01–F25. Not a security certification. See [API contracts](api-contracts.md) and [database schema](database-schema.md).

## Assets and boundaries

Protect credentials/sessions, invitation tokens, private profiles/preferences, messages, private games, ratings, learning records, club/tournament membership, reports, analysis jobs, backups and secrets. Boundaries: untrusted browser; authenticated Worker API; room Durable Objects; D1/R2/Queues; administrators; CI and Cloudflare account credentials; optional email/OAuth.

## Risk register

| Risk | Private-group relevance | Required controls |
|---|---|---|
| Invite forwarding or unauthorized signup | High | No public registration; random high-entropy invite; token hash at rest; keyed email binding; expiry/use cap/revocation; email uniqueness serializes races; consume only after successful Better Auth signup; login throttles. |
| Account/session compromise | High | Maintained auth library; Secure/HttpOnly/SameSite cookie; rotate session; expiry/revoke; CSRF; reset throttles; never tokens in URL/log/client storage. |
| Broken object authorization | High | Central policies for every game, message, profile, club, report and export; recheck current membership every request/reconnect; adversarial cross-user tests. |
| Private data leak | High | Private defaults; public DTO allowlist; no DB object serialization; no shared caching of personalized responses; enumeration-resistant errors. |
| Clock/move/result manipulation | High | DO owns state; validate legality, turn, status and deadline; server timestamp only; sequence and idempotency; exactly-once terminal transition; D1 reconciliation. |
| WebSocket room hijack | High | Origin/session validation; membership check; optional one-use short-lived room ticket; frame/schema/size/rate caps; reauthorize reconnect; close after disable/revocation. |
| Duplicate/reordered/racing commands | High | Unique command IDs, monotonic room sequence, deterministic state machine, serialized terminal actions, idempotent outbox/projections, restart/fault tests. |
| Harassment or accidental disclosure | Medium/high | Block/mute/report, membership-only reads, bounded messages, retention policy, admin report workflow; no public discovery. |
| Rating/puzzle/achievement abuse | Medium | Server validates answers/results; rated/casual separation; immutable rating events; achievement rules server evaluated; correction events audited. |
| Engine exhaustion | Medium | Browser Worker default; hard limits/cancel; server queue quotas and per-user concurrency; no engine work in request handler. |
| Dependency/license supply-chain | High before adoption | Pin versions; inspect advisories and licenses; include notices/source obligations. GPL license decision required before Chessground/chessops/Stockfish use. |
| Admin compromise | Medium | Minimum admins, step-up authentication, no shared accounts, audited actions, quick revocation, tested recovery. |
| Quota exhaustion | Medium | Usage/spend alerts; user quotas; backpressure and graceful errors; avoid per-second alarms; no promise of free-tier availability. |
| Malicious uploads | Low if uploads omitted; medium if enabled | Prefer no arbitrary uploads initially; otherwise size/type allowlist, random keys, active-content rejection, expiring URLs and moderation. |
| Public spam/large-scale attacks | Lower for private app, still possible | Rate limits, invitation gate, platform-level protections; add advanced bot/WAF services only if exposure warrants cost. |

## Auth/session and authorization

- **D02 decided:** Better Auth + D1; invite-only provisioning; no email provider or paid external service without owner approval. High-entropy invite tokens are stored only as hashes and bound to a keyed hash of one normalized email address. Admin invite creation is role-gated; the raw token is returned once and never included in the admin list or logs. Signup uses Better Auth and existing invite checks.
- Manual password recovery is a sensitive admin action: verify the user's identity out of band, issue a single-use short-expiry reset capability, require the user to set a new password, revoke all prior sessions, and audit the action without logging the token. If this cannot be implemented safely using supported Better Auth APIs, stop and return with the constraint rather than adding custom credential storage.
- Delegate password hashing/reset to selected auth system. Rotate and revoke sessions after reset, account disable and privilege change.
- Session cookie: Secure, HttpOnly, narrow Path, SameSite appropriate to OAuth. CSRF protection for cookie mutations. Validate Origin.
- Product Worker settings: 7-day session expiry, daily expiry refresh, 15-minute fresh-session window for sensitive Better Auth operations, 12–128 character password limits, D1-backed rate limit of 10 requests/minute baseline plus Better Auth route rules. These values are explicit in code and should be reviewed before production exposure.
- **Local integration (2026-12-28):** Better Auth 1.7.32 emitted Secure/HttpOnly/SameSite=Lax cookies; session retrieval returned `Cache-Control: no-store`; session revocation and logout invalidated sessions. `/api/v1/me` returns only the caller's allowlisted profile fields and status/role. Own-profile writes ignore caller-supplied user IDs. Admin APIs authorize from the current server session and `app_users.role`; browser controls are not trusted. Admin creation, invite revocation, and account status changes are audited without tokens or private email values. Account suspension disables the account and deletes its Better Auth sessions in a D1 batch; blocked accounts cannot create a new session.
- **P13 social integration:** every social read uses the current active Better Auth session; every mutation passes the existing exact-Origin guard. Search/profile projection requires active group-visible targets and excludes pairs blocked in either direction. Friend transitions verify requester/addressee roles and pending state in SQL; acceptance creates the normalized friendship in a D1 batch. Blocking removes friendship and closes pending requests. The unordered pending-pair unique index prevents cross-direction duplicates. Foreign profile game totals include only explicitly group-shared completed human games; bot games are excluded. Local browser profiles are never accepted as server identity or rating input.
- **Local Auth regression run (2026-12-28):** 9/9 Auth tests passed in the isolated local Wrangler Worker and D1 runtime. Wrangler logs/config/cache were stored under ignored project-local test paths. This is local test evidence only, not a production Cloudflare deployment or edge-security certification.
- Better Auth trusted-origin checks rejected absent and foreign `Origin` headers. In production, auth requests fail closed unless Worker request metadata (`request.cf`) is present; rate limiting uses only `CF-Connecting-IP`. Local tests verified header-based buckets but did not exercise the Cloudflare public edge or prove header authenticity outside that boundary.
- Password reset endpoints are disabled. Better Auth requires a `sendResetPassword` delivery callback to enable the reset flow; no email provider or other trusted recovery channel has been selected. Do not add a manual password override. Recovery remains a deliberate unavailable feature until a secure no-cost delivery/recovery channel is approved.
- Email binding is not email verification. Since no delivery service is configured, the invitation token is the bearer credential and must be delivered directly to the intended friend through a trusted channel; the email hash only restricts the address entered during signup.
- First-admin setup is a two-step one-time flow gated by an out-of-band `ADMIN_BOOTSTRAP_TOKEN` (at least 32 characters) and future `ADMIN_BOOTSTRAP_EXPIRES_AT` timestamp. Before any account exists, the token can create exactly one email-bound invite; the invited person registers, then uses the same token while authenticated to claim the first admin role. The token must be stored only as a local/Cloudflare secret binding and must not be put into source control or logged. A singleton D1 row plus conditional batches prevents reuse. The local test-only values in `verification/auth/wrangler.toml` are not production credentials. Do not expose bootstrap configuration in production until a high-entropy secret and short setup window have been created out-of-band.
- For a local first-admin setup, add `AUTH_SECRET`, `AUTH_BASE_URL`, `AUTH_ALLOWED_ORIGINS`, `ADMIN_BOOTSTRAP_TOKEN`, and `ADMIN_BOOTSTRAP_EXPIRES_AT` to an ignored local `.dev.vars` file. Generate a fresh random bootstrap token outside the repository and give it a brief expiry. Use the first-invite form to issue one invite, register that exact email, sign in, and complete admin bootstrap in the profile view; then remove the bootstrap token/expiry from `.dev.vars`. Never reuse the test-only token from the verification config.
- Profile/admin mutations require an exact trusted `Origin`. The current cookie is `SameSite=Lax`, but the API also checks Origin on state-changing `/api/v1` calls. There is no email delivery: admins must hand the invitation token to the intended person through a trusted channel, and the token is visible once in the issuer's browser.
- Admin API currently lists up to 100 users/invites, can issue/revoke invites and suspend/reactivate accounts. Suspending the current actor is rejected; the final active admin cannot be disabled. Admins have no message-reading API. Password reset remains unavailable.
- No bearer tokens in query, logs, analytics or referrers. If WebSocket cookie handshake is unsuitable, issue a room/user-bound, single-use, short-lived ticket and consume it once.
- Never trust client-supplied user IDs, clock values, rating values, puzzle result, achievement or tournament result.

| Resource | Owner/participant | Other invitee | Club coordinator | Admin |
|---|---|---|---|---|
| Own private profile/settings | Read/write | No private fields | No implicit access | Exceptional audited support only |
| Public-within-group profile | Allowed fields | Allowed fields | Same | Same |
| Private game/analysis | Participants/owner | Deny unless shared | No implicit access | No default access |
| Messages | Conversation members | Deny | No | Reported content only under disclosed policy |
| Club private content | Active member | Deny | Assigned permissions | Audited repair only |
| Tournament | Eligible entrant/member | Deny per visibility | Authorized event role | Audited repair |
| Reports/audit | Reporter receipt only | Deny | No | Role-gated |

Blocks override friend, message, challenge, presence and discovery behavior. Enforce server-side; hiding buttons is not authorization.

## Data minimization and lifecycle

**D11 decided:** private message bodies are retained for 90 days and automatically purged; tell users this at message entry/settings. Administrators have no general message-reading capability. A report may preserve only the minimum submitted message excerpt for a case, accessible only to the assigned handler with an audit event. Case evidence expires under a defined retention deadline; legal duties override ordinary purge only to the required extent.

- Do not collect age, phone or precise location without an approved need. Avoid storing IP/device fingerprint in product tables.
- Presence is opt-in and ephemeral. Keep sensitive routes private and no-store; no personalized shared-cache response.
- **D03 decided:** profiles are visible only to invited group members as the owner's privacy settings allow. Games are visible only to participants unless voluntarily shared within the invited group. No public or bearer-link sharing.
- Account export covers profile, settings, games/PGNs, ratings, progress and repertoire. Export is authenticated, expiring and access-logged.
- Deletion removes personal profile data and messages, revokes sessions and account-linked invitations, friendship/block/share links, and user-specific ratings/progress. A game may remain only after complete anonymization and removal of every link to the deleted account; if reliable anonymization cannot be demonstrated, delete the game and dependent statistics. Applicable deletion/privacy obligations take priority over historical stats. Backup expiry and restore-time deletion replay must be documented.
- Game/audit/report retention still needs policy. Security logs exclude message bodies, raw tokens, passwords and full PGNs. A 90-day message purge must be automated, repeat-safe, monitored and tested against backups/restore so deleted content is not casually revived.

## Operations, secrets, backup

**D12 desired strategy:** automated encrypted R2 backup plus independent local copies, D1 Time Travel as a short-term supplement (currently documented as seven days on Free), regular restore tests and logged backup failures. **Technical release blocker:** no implementation until reliable R2 operation without a payment method and without paid usage is verified. Do not activate R2 or add payment details. Backup cadence, retention and key management remain open.

See the [operations runbook](operations-runbook.md) for the planned backup and recovery steps. The backup cadence, retention and key recovery policy remain open and must be fixed before operational rollout.

- Local backup automation must keep credentials off the app server/client bundle; encrypt before leaving the owner-controlled machine or use a separately managed backup encryption key. Verify backup age/checksum and alert on missed runs; test restore to non-production.

- Treat backup encryption keys as separate secrets: restrict who can access them, keep a recovery copy separate from the backup files, and document key rotation and loss recovery. Backup logs must contain run IDs, timestamps, sizes/checksums and outcome, never message bodies, credentials or encryption keys. Restore procedures must replay later account/message deletion actions so a restored snapshot does not accidentally reintroduce deleted personal data.

- Worker secrets only through platform bindings; separate environment values; narrow CI tokens and rotation.
- Encrypted scheduled D1 export or supported point-in-time recovery plus independent logical backup; perform a restore test before inviting friends and periodically thereafter.
- Monitor auth failures, room errors/restarts, DO/D1 quotas, queue backlog and backup success without collecting unnecessary personal content.
- Incident runbooks: leaked invite, account takeover, private leak, corrupt game, stuck tournament, quota exhaustion, restore.
- Small group reduces abuse volume, not interpersonal risk; provide block/report and one accountable operator.

## Open decisions

Invite recovery, session TTL, email verification, external share capability, report evidence retention, backup retention/key recovery, a no-payment R2 activation path, server analysis, acceptable rated-play integrity. Resolve auth/privacy choices before P0. D11 message retention/access and D12 backup strategy are decided; their implementation details remain to be specified in the runbook.
# P17 audit status

The local Auth/D1 integration suite passed 11 tests, including private social API checks and owner-scoped notification read behavior. The local backup allowlists browser-local data only, excludes account/session storage, validates supported structures, rejects unsupported versions, and refuses an import atomically when any target key already exists. This evidence is limited to the local test Worker and local browser storage; it is not a production penetration test, external security review, or evidence of deployed configuration. P14 has no verified authenticated two-client WebSocket flow. P5 remains partial; account-wide social synchronization and activity features are not implemented.
