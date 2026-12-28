# API and WebSocket contracts

Mixed status: the existing table below is the target contract for F01–F25; the routes in “Implemented local account routes” are live in the local Worker and use the exact simple JSON response shapes listed there. Maps to [platform-spec.md](../platform-spec.md) and [database-schema.md](database-schema.md). Do not assume the aspirational error envelope below is used by current handlers.

## Shared protocol rules

- Base `/api/v1`; HTTPS only; same-site secure session cookie, `HttpOnly`, `Secure`, `SameSite=Lax` or stricter after OAuth validation. CSRF token for cookie-authenticated mutations.
- JSON input with strict schema, content-type and size limits. Unknown fields rejected for security-sensitive requests. All timestamps UTC milliseconds; IDs opaque.
- Authenticated requests resolve a server-side user ID; never accept caller-supplied `user_id` as authority. Every object read/write invokes explicit policy.
- Mutation endpoints accept `Idempotency-Key` (random opaque client key) where a retry could create duplicate state. Store scoped result for a bounded retention period.
- **D05:** variant fields accept only active `variant_rulesets` IDs. Initially only `standard` is enabled. Every created game stores the exact ruleset version; older game reads always use that version.
- **D06:** controls are selected by immutable config ID/version. Custom controls use integer seconds, base 30–10,800 and increment 0–60. Server validates bounds and rated/casual eligibility from versioned config; client labels are never authoritative.
- Pagination uses opaque cursor and stable ordering. Private endpoints return 404/403 consistently according to the enumeration policy.
- Rate limits are per account plus IP/device signals; thresholds are configurable and must not punish ordinary reconnect/retry behavior.

## REST endpoints

### Implemented local account routes

All Better Auth routes are served under `/api/auth/*` by Better Auth 1.7.32. Email signup requires the `x-chess-invite` header and a valid one-use email-bound invitation. Better Auth owns password and session handling. Reset routes are disabled. App API mutations require an exact configured `Origin`; all personalized responses use `Cache-Control: no-store`.

| Method / path | Purpose and response | Auth / authorization | Validation and errors |
|---|---|---|---|
| `GET /api/v1/me` | Own allowlisted profile including ID, handle, display name, avatar, bio, visibility, presence preference, preferred modes and join date | Better Auth session; active account | Missing, expired, revoked or disabled session → `401 {error:"unauthorized"}` |
| `PATCH /api/v1/me/profile` | Update own display name, allowlisted avatar, bio, group/hidden visibility, presence preference and preferred modes | Authenticated self; caller cannot choose a user ID | Exact Origin; lengths/types/visibility/mode allowlist; invalid → `400`, no active session → `401` |
| `GET /api/v1/users?query=` | Search up to 20 active invited-group profiles by ID, handle or display name; group-visible profiles only | Better Auth session; block checks both directions | Minimum two characters; excludes self, hidden profiles and blocked pairs; no email/session fields |
| `GET /api/v1/users/{id}` | Allowlisted profile, true server-derived human-game summary and four rating pools | Authenticated self or invited group-visible profile; block checks both directions | Hidden/blocked/disabled targets → generic `404`; foreign game totals include only games explicitly shared to the invited group; no bot results |
| `GET /api/v1/social` | Friends, incoming/outgoing pending requests, own blocks and recent completed human opponents | Better Auth session; active account | Only active profiles; block filters; recent opponent names only for group-visible accounts |
| `POST /api/v1/friend-requests` `{userId}` | Create or return the caller's pending request | Authenticated active account; active group-visible target; neither side blocked | Exact Origin; self, friend, reverse pending and duplicate checks; unique unordered pending pair |
| `PATCH /api/v1/friend-requests/{id}` `{action:accept|decline|cancel}` | Accept/decline incoming or cancel own outgoing request | Only addressee may accept/decline; requester may cancel | Exact Origin; pending compare-and-swap; accepted friendship inserted in D1 batch; stale transition → `409` |
| `DELETE /api/v1/friends/{userId}` | Remove existing friendship | Authenticated self | Exact Origin; idempotent normalized pair delete |
| `PUT/DELETE /api/v1/blocks/{userId}` | Block/unblock a known active group account | Authenticated self | Exact Origin; blocking removes friendship and closes pending requests; all search/profile/request reads enforce blocks |
| `GET /api/v1/admin/first-invite-status` | `{available:boolean}` for the one-time initial invite bootstrap | Public, boolean only | Available only while bootstrap secret is configured, unexpired, unconsumed and no admin/first invite exists |
| `POST /api/v1/admin/first-invite` | `{email,expiresInDays,bootstrapToken}` → `{id,token,expiresAt}` | Out-of-band bootstrap token, exact Origin; before any account exists | D1 batch claims and creates exactly one email-bound invite; token returned once; wrong/reused/expired → generic `403`/`409`; audited without secret/email |
| `GET /api/v1/admin/bootstrap-status` | `{available:boolean}` | Authenticated invited member | Exposes no secret or user data; unavailable after one-time claim, expiry, or existing admin |
| `POST /api/v1/admin/bootstrap` | `{token}` → `{ok:true}` | Authenticated active member plus out-of-band bootstrap token | Exact Origin; conditional one-use D1 claim; wrong/unavailable token → generic `403`/`409`; writes audit event |
| `GET /api/v1/admin/invites` | Up to 100 invite status rows; excludes token and email hash | Active admin role | No raw token/PII; `401` unauthenticated, `403` non-admin |
| `POST /api/v1/admin/invites` | `{email,expiresInDays}` → `{id,token,expiresAt}`; token returned once | Active admin | Exact Origin, email format, 1–30 days; audit event; token stored hashed |
| `POST /api/v1/admin/invites/{id}/revoke` | `{ok:true}` | Active admin | Exact Origin; only unused, unrevoked invites; otherwise `409`; audit event |
| `GET /api/v1/admin/users` | Up to 100 `{id,handle,role,status,createdAt}` rows; no email | Active admin | `401` unauthenticated, `403` non-admin |
| `POST /api/v1/admin/users/{id}/suspend`, `/unsuspend` | `{id,status,sessionsRevoked}` | Active admin | Exact Origin; cannot suspend self or the last active admin; suspend deletes Better Auth sessions; both changes audited |

First-admin setup has two one-use steps under `ADMIN_BOOTSTRAP_TOKEN` (32+ characters) and future `ADMIN_BOOTSTRAP_EXPIRES_AT`: use the setup form to create exactly one email-bound invite, register that account, then claim the admin role while signed in using the same bootstrap token. No values belong in source control; the verification config contains test-only values. Production configuration and deployment remain untested.

| Method / path | Purpose and body → response | Auth / authorization | Validation, idempotency, errors |
|---|---|---|---|
| `POST /auth/invitations/consume` | `{token,username,password}` → session + public user | Anonymous; valid unexpired invite | Hash token, use transaction, cap attempts; invalid/used/expired → generic 400/409; idempotency by invite consumption |
| `POST /auth/sign-in`, `POST /auth/sign-out` | Better Auth credentials/session lifecycle | Anonymous or current session | CSRF where applicable, brute-force throttling, password policy; do not disclose account existence |
| `POST /admin/accounts/{userId}/recovery` and `POST /auth/recovery/consume` | Manual recovery, then single-use password reset | Admin with step-up auth issues capability; user consumes it | Verify identity out of band; capability hash, one use, short expiry; force revoke of all old sessions; audit without storing/logging raw capability. Exact Better Auth APIs must be verified before implementation. No email delivery implied. |
| `GET /me`, `PATCH /me/profile`, `GET/PATCH /me/settings`, `DELETE /me` | Own account/profile/settings/deletion | Authenticated self; deletion requires reauth/confirmation | Allowlisted fields; version/ETag conflict; idempotent deletion; remove personal data/messages/account links; preserve only reliably anonymized games, else delete; legal privacy requirements take precedence |
| `GET /users?query=`, `GET /users/{username}` | Find/list public profiles | Authenticated, invite-only | Search length/rate limit; visibility and blocks applied before results; no email/session fields |
| `GET /ratings/me`; `GET /users/{username}/ratings` | Read private group ratings | Self or invited member allowed by target profile visibility | Only Bullet/Blitz/Rapid/Classical pools; label provisional/uncertainty; suppress if profile settings disallow; no write endpoint exposed to clients |
| `POST /invites`, `GET /invites`, `DELETE /invites/{id}` | Issue, list, revoke invites | Admin or owner | Expiry/use cap; token shown once; hash stored; duplicate/revoke race → 409 |
| `POST /friend-requests` `{username}` | Request friendship | Authenticated; both active, not blocked | Self/duplicate/limit checks; idempotency key; pending result returned on retry |
| `GET /friend-requests?direction=`, `PATCH /friend-requests/{id}` `{action:accept|decline|cancel}` | List/respond | Request recipient accepts/declines; requester cancels | State transition compare-and-swap; stale transition → 409 |
| `DELETE /friends/{userId}`, `PUT /blocks/{userId}`, `DELETE /blocks/{userId}` | Remove friend/block/unblock | Authenticated self | No self-action; block immediately suppresses messaging/challenges; idempotent |
| `POST /conversations` `{recipient}`; `GET /conversations`; `GET /conversations/{id}/messages?cursor=` | Create/list/read private conversations | Member only; block policy | Recipient must be eligible; stable cursor; response never includes other conversations |
| `POST /conversations/{id}/messages` `{client_message_id,body}`; `PATCH /conversations/{id}/read` `{through_message_id}`; `POST /conversations/{id}/messages/{messageId}/report` | Send/read/report messages | Conversation member; report access restricted to reporter/assigned admin | D11 90-day expiry; block/mute; max length; idempotent client ID; report stores minimum evidence, never grants general admin conversation access |
| `GET /notifications`; `PATCH /notifications/{id}` `{read:true}`; `PATCH /notifications/preferences` | Inbox/preferences | Self | Type/channel allowlist; idempotent read; no secret payloads |
| `POST /challenges` `{opponent_id,settings}`; `GET /challenges?state=`; `POST /challenges/{id}/accept`; `POST .../decline`; `DELETE ...` | Direct game challenge | Participant; club role if club challenge | Allowed time/variant; no blocked users; expiry/version checks; accept idempotent; conflicts return 409 |
| `POST /matchmaking/tickets` `{mode,variant,rated,base_ms,increment_ms}`; `DELETE /matchmaking/tickets/{id}`; `GET /matchmaking/tickets/{id}` | Join/cancel/check private queue | Authenticated self | One active ticket/user; mode/rated eligibility; key idempotency; expiry and no duplicate pairing; 429 when quota reached |
| `GET /games/{id}`; `GET /games?cursor=&filters=`; `GET /games/{id}/pgn`; `POST /games/{id}/report` | Game snapshot/archive/export/report | Participant or active group member with non-revoked share; admin for report queue | Participant-only by default; PGN sanitized; cursor stable; report idempotent |
| `POST /games/{id}/shares`; `GET /games/{id}/shares`; `DELETE /games/{id}/shares/{shareId}` | Voluntary share/revoke within invited group | Game participant only | No public bearer link; idempotent create/revoke; verify active group membership on read; revoke immediately affects access |
| `POST /games/{id}/analysis` `{engine,limits}`; `GET /analysis-jobs/{id}`; `POST /analyses`; `GET/PATCH/DELETE /analyses/{id}` | Start bounded review; saved annotations/variations | Participant/owner | Depth/time/queue quotas; only allowlisted engines; owner checks; cancellation idempotent; 429/503 job capacity |
| `GET /puzzles/next?mode=&theme=&rating=`; `POST /puzzles/{id}/attempt` `{attempt_id,moves,hints,duration_ms}` | Serve puzzle and submit attempt | Authenticated; puzzle public-to-members | Server validates move sequence and timing bounds; client result not trusted; unique attempt id; wrong/correct result and rating outcome |
| `POST /rush-runs` `{mode,seed}`; `POST /rush-runs/{id}/attempt`; `POST /rush-runs/{id}/finish`; `GET /rush-runs/{id}` | Rush/survival lifecycle | Self | Server owns deadline/score; validate each solution; immutable finished run; finish idempotent |
| `POST /puzzle-battles` `{opponent_id|queue_ticket,settings}`; `POST /puzzle-battles/{id}/join`; `GET /puzzle-battles/{id}` | Create/direct/queue a battle | Participant | Fixed policy limits, opponent not blocked, same puzzle-battle pool, idempotent room creation; insufficient players → wait/cancel, never silently pair outside private group |
| `GET /courses`; `GET /courses/{id}/lessons`; `GET /lessons/{id}`; `PUT /lesson-progress/{id}` | Browse and resume learning | Member; content visibility applied | Published content version; progress monotonic rules; optimistic version conflict |
| `GET /openings?query=&eco=`; `GET /openings/{id}`; `GET /openings/{id}/explore?fen=` | Opening catalog/explorer | Member | Canonical position parse; licensed dataset filter; bounded query; no-data is valid empty response |
| `GET/POST /repertoires`; `PATCH/DELETE /repertoires/{id}`; `PUT/DELETE /repertoires/{id}/lines/{lineId}` | Manage own repertoire | Owner only | Validate position/line ancestry; version conflict; no cross-user write |
| `POST /clubs`; `GET /clubs`; `GET/PATCH /clubs/{id}`; `POST /clubs/{id}/invites`; `POST /clubs/{id}/members/{userId}/role` | Private club and membership | Member or required club role | Invite-only visibility; role matrix; last owner cannot be removed; audit role changes |
| `GET/POST /clubs/{id}/posts`; `PATCH/DELETE /clubs/{id}/posts/{postId}` | Club communication | Active member; moderator for removal | Membership rechecked; bounded content; soft-delete/audit; no private post leak |
| `POST /tournaments`; `GET /tournaments`; `GET /tournaments/{id}`; `POST /tournaments/{id}/entries`; `DELETE /tournaments/{id}/entries/me` | Create/list/join/withdraw event | Owner/club coordinator or invited member | Format/settings schema; status/version checks; duplicate join idempotent; minimum entrants policy defined |
| `POST /tournaments/{id}/start`; `POST /tournaments/{id}/rounds/{roundId}/pairings`; `POST /tournaments/{id}/pause|resume|cancel` | Operator actions | Owner/authorized coordinator | Strong version check; only legal lifecycle transitions; idempotency key; all changes audited |
| `GET /tournaments/{id}/standings`; `GET /tournaments/{id}/rounds/{n}` | Pairings/standings | Entrant or private club member per visibility | Standings computed from finalized results; never expose private participant data to nonmembers |
| `GET /achievements`; `GET /users/{id}/achievements`; `GET /me/streaks` | Read progress | Public profile visibility or self | Visibility filtering; achievement rules are server-evaluated, never user submitted |
| `GET /admin/reports`; `PATCH /admin/reports/{id}`; `POST /admin/users/{id}/disable`; `POST /admin/backups/export` | Admin operations | Explicit admin role + step-up auth | Audit every action; CSRF; no bulk destructive operation without confirmation; export access logged |

## WebSocket room contract

Endpoint: `GET /api/v1/rooms/{roomId}/ws` after HTTP session auth. Validate `Origin`, session, room membership and current block/ban state at upgrade. Do not put bearer tokens in query strings. If platform cookie upgrade is not safe/reliable, use a short-lived single-use signed ticket minted by an authenticated POST and consume it once. Enforce max message/frame size, schema version, per-socket rate and allowed event types. Close with policy-specific codes; never trust a client-provided player identity.

Envelope: `{v:1, room_id, event_id, client_seq?, type, payload}`. Server envelope: `{v:1, room_id, seq, server_time_ms, type, payload}`. `seq` is strictly monotonic per room. Client sequence is for deduplication/diagnostics only.

| Client → server event | Payload | Auth/validation/idempotency | Server response |
|---|---|---|---|
| `room.join` | `{last_seen_seq}` | Room participant; single active identity/socket policy | `room.snapshot` with board/FEN, clocks, status, moves/events after seq, server time |
| `game.move` | `{uci, expected_seq, command_id}` | Current player, active game, legal move, expected seq, unique command id; server receive time strictly before deadline | `game.move_committed` or `room.error` + authoritative snapshot; equality resolves to timeout |
| `game.draw_offer` | `{command_id}` | Current participant, active game, offer throttled | `game.draw_offered` |
| `game.draw_reply` | `{accept, offer_seq, command_id}` | Opponent of current offer; offer still current | `game.finished` or `game.draw_offer_cleared` |
| `game.resign` | `{command_id}` | Participant, nonterminal | `game.finished` |
| `game.abort` | `{command_id}` | Only pre-first-move and policy allows | `game.finished` with aborted status |
| `game.rematch_request` | `{command_id}` | Completed participant game | `rematch.pending/accepted/declined`; creates new challenge idempotently |
| `room.ping` | `{nonce}` | Socket rate limited | `room.pong` with server time |
| `battle.answer` | `{battle_id,puzzle_id,moves,command_id}` | Active battle participant; validated against current assigned puzzle and room sequence | `battle.score`, next puzzle or terminal result |
| `battle.resign` | `{command_id}` | Active participant | `battle.finished` |

Server → client events: `room.snapshot`, `game.move_committed`, `clock.anchor`, `game.draw_offered`, `game.draw_offer_cleared`, `game.finished`, `room.presence` (opt-in), `room.reconnecting`, `room.error`, `battle.puzzle`, `battle.score`, `battle.finished`, `tournament.state_changed`. Snapshot includes server sequence and remaining clock values. There is no client event to pause or set a clock.

## Matchmaking and rating rules

1. Ticket creation is idempotent and inserts one active row per user. Queue pairing claims two eligible tickets in one serialized coordinator operation; if claim fails, retry without exposing either user’s private details.
2. Queue inputs are allowlisted time controls/modes. Custom controls have strict min/max and rated eligibility policy.
3. The matched room is created exactly once; both ticket states link to the same game. Cancel races are serialized; if match already committed, return the game reference only to its participant.
4. Rating updates occur only after a terminal rated result. Unique `(game_id,user_id,pool_key)` prevents duplicate application. Aborted, unrated, bot and invalid games do not change human rating. Corrections create compensating events, not edits to history.

## Puzzle Battle and tournament semantics

Puzzle Battle uses a single room coordinator. It issues puzzle IDs/positions to each participant, validates solutions server-side, maintains scores/errors, and records the result once. Timer is server-owned; clients render anchors. **D10 principles:** direct challenges, tied score is a draw. Duration, mistake cap, whether both players see identical puzzles and resignation remain open; D09 no-grace server time applies to disconnects unless the owner changes it. Reconnect returns authoritative score/current puzzle/time.

Tournament coordinator integration remains planned. Local D10 rules are documented in technical-decisions.md. The online coordinator must apply the same standings, bye and withdrawal semantics once integrated. Outage recovery and Arena scoring remain open. No tournament endpoint is implemented by the local workspace.

## Error catalog and client retry

`AUTH_REQUIRED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT`, `EXPIRED`, `RATE_LIMITED`, `ROOM_NOT_READY`, `GAME_OVER`, `ILLEGAL_MOVE`, `STALE_SEQUENCE`, `IDEMPOTENCY_CONFLICT`, `QUOTA_EXCEEDED`, `CONTENT_UNAVAILABLE`, `SERVICE_UNAVAILABLE`, `INTERNAL`. Retry only `retryable:true`; preserve idempotency key. Never retry a move with a new command ID after uncertain delivery; reconnect and query snapshot first.

## Contract tests

Contract tests must assert status/error envelope, auth context, policy boundary, input constraints, idempotency, and response privacy for every listed route. WebSocket tests must simulate duplicate frames, stale sequence, malformed payload, oversized payload, cross-user room join, revoked session, blocked user, disconnect during transition, and replay from a fresh DO instance.

