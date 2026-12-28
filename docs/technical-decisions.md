# Technical decision register

## P1 local implementation

Installed exact versions `chess.js` 1.4.0 (BSD-2-Clause) and `cm-chessboard` 8.15.8 (MIT). Both packages declare no runtime dependencies. The build copies their licenses with the browser files. No React integration was added. The local rules adapter and board are connected in the play view. Tests cover move legality, special moves, check/mate, stalemate, draw claims and automatic draws, FEN/PGN and board synchronization. Headless Chrome was exercised at 1280×900 and 390×844 with mouse and emulated touch. Local Worker asset delivery passed. Real-device touch and screen-reader testing remain open. No remote resources were created.

## Chess libraries, recommendation for P1

**Recommended pair** — `chess.js` 1.4.0 for standard rules and `cm-chessboard` 8.15.8 for the browser board. D01 remains in force. These are candidates for the next local integration step. No package was installed or added to the application in this review.

| Candidate | License and dependencies | Scope and trade-offs | Decision |
|---|---|---|---|
| chess.js 1.4.0 | BSD-2-Clause, no runtime dependencies in the manifest | TypeScript, legal moves, check/mate/stalemate, castling, en passant, promotion, FEN and PGN. No AI. Pure JS makes Worker use plausible, but work per request must be measured locally. | Recommend for standard chess. [Manifest](https://github.com/jhlywa/chess.js/blob/master/package.json), [API](https://jhlywa.github.io/chess.js/) |
| cm-chessboard 8.15.8 | MIT, no runtime dependencies in the manifest | ES modules, responsive SVG, click/drag input, CSS themes, extensions for accessibility and promotion. Browser DOM and assets required. Keyboard and touch behavior need real-device checks. | Recommend for the current vanilla UI. [Manifest](https://github.com/shaack/cm-chessboard/blob/master/package.json), [README](https://github.com/shaack/cm-chessboard) |
| react-chessboard 5.12.4 | MIT, React and React DOM 19 peers, dnd-kit core and modifiers | Responsive, configurable pieces and drag/touch interaction. Requires introducing React and a build integration. Upstream lists accessibility improvements as unfinished. | Alternative if React is adopted later. [Release](https://github.com/Clariity/react-chessboard/releases), [manifest](https://github.com/Clariity/react-chessboard/blob/main/package.json) |
| chessops / Chessground | GPL | Rules and board respectively, with useful variant and interaction features. | Excluded by D01. [chessops](https://github.com/niklasf/chessops), [Chessground](https://github.com/lichess-org/chessground) |
| Kokopu | LGPL-3.0 | Rules and PGN/FEN support. | Excluded under the current no-GPL-family policy. [Repository](https://github.com/yo35/kokopu) |

The existing isolated verification metadata confirms chess.js 1.4.0 and react-chessboard 5.12.4. The latter's local production tree includes MIT-licensed dnd-kit core 6.3.1, modifiers 9.0.0, accessibility 3.1.1 and utilities 3.2.2, React/React DOM 19.2.3 and scheduler 0.27.0, plus tslib 2.9.1 (0BSD). This is a snapshot of the existing local tree. Recheck the resolved lockfile and asset notices before integration. The cm-chessboard manifest declares version 8.15.8 and no runtime dependencies. [Package listing](https://www.npmjs.com/package/cm-chessboard)

No browser, Worker performance or accessibility test was run for this recommendation. Standard chess rule edge cases, draw claims, mobile gestures, keyboard and screen-reader operation remain acceptance checks. Engine selection for bot play and analysis remains open under D01.

Both board candidates render positions and collect input. The rules adapter must validate each move with chess.js and handle promotion explicitly. The board does not replace PGN parsing or adjudicate results. For live games, validate again in the authoritative room. A Worker has no browser DOM, so the board stays in the client. Verify draw claims and automatic draw rules separately, including repetition and move counters. FEN alone does not preserve repetition history.

Decision register for the partially implemented platform. See [architecture](architecture.md), [database](database-schema.md), [API](api-contracts.md), [security](security-and-privacy.md), [audit](feature-audit.md), and [roadmap](implementation-roadmap.md).

## ADR-001: Modular monolith

**Status:** recommend. TypeScript modular application, one Worker deploy serving API and Workers Static Assets. A small invite-only group does not justify microservices. Keep domain modules behind typed interfaces and enforce dependency direction. Revisit only when measured scale/isolation requires it.

## ADR-002: Durable Objects for active rooms

**Status:** recommend. SQLite-backed Durable Object per live game/battle; one coordinator DO per tournament, with game rooms separate. Single-writer state and WebSocket fit. Enable hibernation, persist snapshot/events, and reconcile D1 projections because D1 and DO do not share a transaction. Free daily quota exhaustion can fail operations.

## ADR-003: D1 as primary relational store

**Status:** recommend. One D1 for users, settings, social, game metadata, ratings, content, tournaments and progress. Keep small PGNs inline initially. Current docs show 500 MB per Free database, 5 GB/account, and 7-day Free Time Travel. Revisit Postgres/Supabase only if measured query/size/concurrency needs justify another service.

## ADR-004: Workers Static Assets over Pages for a new app

**Status:** recommend. Cloudflare’s official best-practices page says Workers Static Assets is recommended for new sites/apps; Pages continues to work. Use Pages only if the owner prefers its workflow. Recheck at P0.

## ADR-005: R2 deferred

**Status:** recommend. Add for larger media/exports/PGNs, not for a handful of games. Current Standard free allowance lists 10 GB-month, 1M Class A and 10M Class B monthly operations, with free egress. Pricing can change.

## ADR-006: Queues optional, Cron minimal

Queue only retryable background tasks (email, exports, optional server analysis), with idempotent consumers. Current Free docs list 10k operations/day and 24-hour retention. Queue is not for normal move delivery. Use one Cron scheduler for daily/scheduled work if needed; room-local DO alarms for room deadlines. Avoid frequent wake loops.

## ADR-007: Better Auth selected; local runtime gate passed

**D02 remains decided:** Better Auth + D1. An isolated local spike using Better Auth 1.7.32 and Wrangler 4.177.0 passed Worker startup, D1-backed migration, signup/login/logout, session lookup/revocation, invite-only policy, Secure/HttpOnly/SameSite cookie checks, and D1 rate-limit checks keyed by `CF-Connecting-IP`. The product Worker integration is now implemented and tested locally; this decision record preserves the spike and release limitations below. Do not write custom password/session machinery.

## ADR-008: Avoid GPL dependencies

**Status:** **Entschieden** (owner selected option 1: avoid GPL). Do not use Chessground, chessops or Stockfish. Their official repos state GPL-3.0-or-later / GPLv3 terms: [Chessground](https://github.com/lichess-org/chessground), [chessops](https://github.com/niklasf/chessops), [Stockfish](https://github.com/official-stockfish/Stockfish).

**Earlier review** — The initial review confirmed chess.js 1.4.0 and examined react-chessboard. The current recommendation at the top of this document supersedes that review.

The React board remains an alternative. Its current upstream README lists accessibility improvements as unfinished. See the updated comparison above.

The current P1 recommendation is chess.js with cm-chessboard. Both still require local integration checks. The engine remains a required F06/F13 feature and has no approved permissive candidate.

## P9 local bot and Daily Chess

No external engine was added. `LocalBotEngine` uses legal moves from chess.js and a small material/capture/center heuristic with three effort/noise profiles. Levels are product choices, not calibrated Elo claims. The interface accepts FEN and level and returns a candidate move; `StandardGame` validates and commits it. Bot games use local match storage and are not rated. Daily Chess uses browser localStorage with an initial FEN and replayable legal move list; it has no account sync, server clock or remote notification channel.

## P10 provisional local search

No installed dependency supplies a browser-ready engine with a verified permissive license. The decision to avoid GPL remains in force; Stockfish was not downloaded or bundled. A small project-authored alpha-beta search in `analysis-search.mjs` runs behind `AnalysisEngine` in a module Worker and is clearly labeled as an interim heuristic. It supports depth/time caps, progress, candidate moves, centipawn-style approximate material scores and mate detection in searched lines. It is not a calibrated or professional-strength engine. The repo has no declared overall source license, so this code is not presented as an approved externally licensed engine. `LocalBotEngine` can use it with bounded level budgets and falls back to the P9 heuristic if the Worker is unavailable. A verified permissively licensed engine remains required to close P10.

## P11 local learning

Learning content is original repository data in `learning-content.mjs`, separated from UI and progress logic. `chess.js` validates every answer line; the same board component handles pointer/touch tasks and a legal-move selector supports keyboard operation. The existing `karo.learning.v1` localStorage key was extended compatibly with started lessons, answer totals and a deduplicated task review queue. No new package, endpoint or account synchronization was introduced. Course completion is derived from completed lesson steps rather than fabricated statistics.

## ADR-009: Browser engine first

Run engine in a dedicated Web Worker for local analysis and bot play where practical. Bound time/depth/memory and support cancellation. Server analysis is optional, queued and quota-limited. Cache by position, engine/version and search budget.

## ADR-010: Private by default

No public signup; profiles visible only to invited group members as allowed by settings; games visible only to participants unless voluntarily shared within the invited group; opt-in presence; private messaging; minimum operational telemetry. D03 is decided: account deletion removes personal profile data and messages; a game may remain only after all personal data and account links are reliably removed. If that cannot be established, delete the game. Privacy and applicable deletion obligations take precedence over statistics.

## Owner decisions

| ID | Decision | Recommendation | Due | Blocking |
|---|---|---|---|---|
| D01 | GPL/compliance posture | Avoid GPL; evaluate permissive board/rules candidates and separately verify an engine | Decided for licensing posture; exact engine **Noch offen** |
| D02 | Auth source and invite recovery | Better Auth + D1; one-time invites; manual recovery initially; no mail service absent approval | **Entschieden** |
| D03 | Privacy, visibility, deletion | Strictly private; participant-only games unless shared; group-visible profiles subject to settings; delete profile/messages; retain games only after reliable full anonymization and removal of account links; privacy/legal deletion takes precedence | **Entschieden** |
| D04 | Deploy/cost | Cloudflare Free-only; no paid upgrade, payment method, paid API/service, or activation without explicit approval; quota exhaustion must fail safely | **Entschieden** |
| D05 | Variants | Complete reliable standard chess first; keep separate ruleset modules and a versioned variant ID for future Chess960/other variants | **Entschieden** |
| D06 | Time controls | Fixed Bullet/Blitz/Rapid/Classical presets plus custom: base 30 s–3 h; increment 0–60 s/move; reject invalid combinations; bounds configurable; presets and custom controls have separate rated/casual eligibility; custom starts Casual | **Entschieden** (preset list remains to be finalized before P2) |
| D07 | Rating model/claims | Glicko-2 pools per Bullet/Blitz/Rapid/Classical; account for provisional rating and uncertainty; only rated human games update; append-only revisions; private group ratings, not official; inactivity increases uncertainty per chosen period rule | **Entschieden** (provisional threshold/period constants remain configurable) |
| D08 | Content provenance | Own content plus external sources only after concrete-use license/terms review; record origin, license, author, attribution; reject unknown/incompatible terms; exchangeable sources; no copied platform content | **Entschieden** |
| D09 | Clock lag/timeout | Server-authoritative; server receive time; no lag grace; clock continues on disconnect; strict deadline; reconnect snapshot | **Entschieden** |
| D10 | Tournament/Battle policies | Friendly small-group model decided: direct Puzzle Battles; tied score = draw; Swiss with fixed rounds; byes for odd fields; support withdrawals; published tie-break order. Disconnect/reconnect details remain open; see proposals below. | **Turnierregeln entschieden; Online- und Battle-Details offen** |
| D11 | Message retention/admin access | Auto-delete private messages after 90 days; admins cannot inspect messages generally; only minimal case-scoped evidence for a report; transparent notice; legal duties prevail | **Entschieden** |
| D12 | Backups | Option 3 selected: automated encrypted R2 backups plus independent local copies; D1 Time Travel is supplementary only (currently documented as 7 days on Free). R2 cannot be implemented until it is verified to operate reliably without a payment method or paid usage. Backup cadence, retention and key management remain open. | **Grundsatz Entschieden; technische Freigabe und Details Noch offen** |
| D13 | Notifications, voice/video, Daily Chess | Option 1: in-app notifications first; consider email and browser push later only if a suitable no-cost implementation is available; assess voice/video later; Daily Chess remains in scope after core features. No paid services without explicit approval. | **Entschieden** |
| D14 | Openings and explorer | Option 1: first build a curated repertoire from original or verified licensed content. Keep the full F19 opening explorer in the roadmap for when a suitable, sufficiently licensed dataset is found. Record source, license and required attribution. Never use private games for shared opening statistics automatically. | **Entschieden** |
| D15 | Accessibility/browser target | Option 1: WCAG 2.2 AA is a binding development and test target. Support current Chrome, Edge, Firefox and Safari on desktop and mobile; no targeted support for obsolete browsers where it creates disproportionate work. Require full keyboard operation, visible focus, sufficient contrast, meaningful screen-reader support, reduced-motion support, accessible forms/dialogs/navigation, and recurring automated plus manual accessibility testing. | **Entschieden** |

## Official facts checked for this audit (2026-12-27)

- Cloudflare recommends Workers Static Assets for new applications: [Workers best practices](https://developers.cloudflare.com/workers/best-practices/).
- Workers Free currently lists 100,000 requests/day and 10 ms CPU/request: [limits](https://developers.cloudflare.com/workers/platform/limits/).
- D1 limits currently list 500 MB per Free database, 5 GB/account and 7-day Free Time Travel: [limits](https://developers.cloudflare.com/d1/platform/limits/).
- Durable Objects Free supports SQLite storage; documented free exhaustion may make further operations or starts fail: [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/).
- Queues Free currently includes 10,000 operations/day and 24-hour retention: [pricing](https://developers.cloudflare.com/queues/platform/pricing/).
- R2 Standard free allowance currently lists 10 GB-month, 1M Class A, 10M Class B and free egress: [pricing](https://developers.cloudflare.com/r2/pricing/).
- Better Auth docs: [Cloudflare guide](https://better-auth.com/docs/guides/cloudflare), [database adapters](https://better-auth.com/docs/adapters/other-relational-databases).
- Licenses: [Chessground](https://github.com/lichess-org/chessground), [chessops](https://github.com/niklasf/chessops), [Stockfish](https://github.com/official-stockfish/Stockfish).
- D15 standard: [W3C Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/).

## Better Auth compatibility spike (2026-12-28; local only)

Official documentation describes a Cloudflare Workers setup and lists Cloudflare D1 under supported community relational dialects. The Cloudflare guide says Better Auth uses Node.js APIs; the Worker compatibility date/`nodejs_compat` requirement must be aligned with the chosen deployment config. It explicitly warns that Worker requests do not provide the client address as `X-Forwarded-For` and instructs configuring `CF-Connecting-IP`; otherwise Better Auth rate limiting can collapse to one shared bucket per path. [Cloudflare guide](https://better-auth.com/docs/guides/cloudflare), [D1 adapter listing](https://better-auth.com/docs/adapters/other-relational-databases).

The docs describe cookie-based sessions, sign-out/session revoke APIs, schema generation and programmatic migrations for the built-in Kysely adapter; migration support is not identical for alternate ORM adapters. Email/password signup is documented, but invite-only registration is an application policy, not a documented built-in invite gate: public signup must be disabled or guarded by server-side invitation validation. [Security](https://better-auth.com/docs/reference/security), [session management](https://better-auth.com/docs/concepts/session-management), [database/migrations](https://better-auth.com/docs/concepts/database), [email/password](https://better-auth.com/docs/authentication/email-password).

**Runtime results:** Better Auth 1.7.32 and Wrangler 4.177.0 ran in an isolated local Worker with a separate local D1 database. The Better Auth D1/Kysely schema was snapshotted as `migrations/0004_better_auth_schema.sql`; Wrangler applied the versioned schema migrations twice, with the second run reporting no work. Tests passed for email-bound invite rejection, failed signup followed by successful reuse, concurrent same-invite signup (one account/one consumption), login, session retrieval, revocation, logout, invalid credentials, disabled-account rejection, private API authorization, Origin/CSRF checks, cookie attributes, no-store responses, production fail-closed behavior without Cloudflare metadata, and D1 rate limits keyed by `CF-Connecting-IP`. No remote Cloudflare resource was used. The runtime package was pinned at 1.7.32; no additional package was installed in the isolated auth directory.
`npm audit --omit=dev` reported zero known vulnerabilities for the installed production dependency tree at the time of this check. This does not replace ongoing lockfile/advisory monitoring.
Session policy is explicitly set to a seven-day expiry, daily refresh and 15-minute fresh-session window; passwords require 12–128 characters. Better Auth's migration CLI is documented for Kysely-backed schemas, but the installed runtime is 1.7.32 while the registry CLI package inspected during this task reports 1.4.21; that version pairing was not installed or tested. Production uses a checked-in schema snapshot and Wrangler migrations, not startup-time schema mutation. Re-generate and review a new snapshot when changing Better Auth versions.

**Production limitations:** password reset/recovery remains disabled because there is no approved delivery channel; Better Auth's official flow requires a configured reset callback. Email binding is not email verification; the invitation token is the bearer credential and must be delivered to the intended invitee through a trusted channel. The invite is consumed only after a successful signup, and the unique Better Auth email row serializes same-email races. The local harness supplied `CF-Connecting-IP`; only the deployed Worker/Cloudflare edge can establish its trust boundary. Rate limiting was not tested across production isolate restarts or distributed traffic. D1 restore/rollback and migrations against a populated remote schema were not tested. No remote deployment occurred.

**Local account/admin UI implementation (2026-12-28):** `app_users.role` defaults to `member`; `migrations/0007_admin_roles.sql` adds the role and one-use bootstrap state. The first admin must be an authenticated invitee and present an out-of-band bootstrap token with a future expiry. This operation is conditional and one-time; there is no public admin signup or code-embedded production secret. Admin APIs authorize from the server session, check exact `Origin` on mutations, and audit invite issue/revoke and account suspend/unsuspend. The admin can list users without emails, list invite status without raw tokens, issue an email-bound invite (raw bearer token returned once), revoke unused invites, and suspend/reactivate accounts. Suspending revokes sessions and the last active admin cannot be disabled. User profile fields can only be updated for the current authenticated account. Local D1 tests cover these routes and UI tests cover login/logout state changes. Production startup still requires `AUTH_SECRET` and exact `AUTH_BASE_URL` / `AUTH_ALLOWED_ORIGINS`; `ADMIN_BOOTSTRAP_TOKEN` and `ADMIN_BOOTSTRAP_EXPIRES_AT` must be set out-of-band only for the controlled first-admin window.

**Decision:** core Better Auth + Workers + local D1 runtime gate **passed** and local product auth/admin integration is implemented and tested. The product auth release gate is **not fully passed**: password recovery intentionally remains unavailable; production secrets/bootstrap and Cloudflare edge behavior have not been configured or verified; D1 restore and populated remote schema migrations have not been tested; no remote deployment was authorized. Keep D02 and the existing architecture.

Revalidate quotas, prices, versions and package compatibility at implementation time.

## D12 backup feasibility note

Owner decided on R2 plus independent local copies, with D1 Time Travel as short-term recovery. Official Cloudflare docs say an R2 subscription requires completing checkout ([R2 setup](https://developers.cloudflare.com/r2/get-started/)); Cloudflare billing docs state a primary payment method is required to purchase Cloudflare services ([billing profile](https://developers.cloudflare.com/billing/get-started/create-billing-profile/)). This conflicts with D04: Free-only, no payment method, and no paid service activation without express approval. Therefore R2 is **not activated or assumed usable**. Current R2 Free allowance is 10 GB-month, 1M Class A and 10M Class B operations, but “free usage” does not remove the account subscription/checkout prerequisite. D1 Time Travel is always on and currently retains 7 days on Free ([D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)). Until the owner later resolves the R2 gate, plan a local encrypted scheduled export plus D1 Time Travel as a fallback, and mark the requested R2 copy as unmet. Do not silently replace R2 or ask the user to enter payment details.

The planned operational procedure is in [operations-runbook.md](operations-runbook.md). Backup cadence, retention, recovery objectives and key custody remain open implementation-planning details.

## D10 – Verbindliche Turnierregeln

**Entschieden.** Schweizer System mit vorab festgelegter Rundenzahl. Die Rangfolge verwendet Gesamtpunkte, Buchholz, Sonneborn–Berger und bei vollständigem Gleichstand einen geteilten Platz. Es gibt keine automatische Stichpartie. Die Platznummerierung folgt 1, 1, 3.

### Berechnung

- Punkte stammen aus den gespeicherten Ergebnissen und der vor Turnierbeginn festgelegten Sieg- und Remiswertung. Ein Freilos bringt 1 Punkt, eine Niederlage 0.
- Buchholz ist die Summe der aktuellen Gesamtpunkte der tatsächlichen Gegner je gewerteter Paarung. Wiederholte Gegner zählen je gespielter Paarung. Eine als Niederlage gewertete laufende Partie zählt als Begegnung.
- Sonneborn–Berger addiert die gegnerischen Gesamtpunkte bei einem Sieg und die Hälfte bei einem Remis. Bei einer Niederlage ist der Beitrag 0. Die Wertung wird nach jeder Ergebnisänderung für alle Teilnehmer neu berechnet, auch für Zurückgezogene.
- Freilose und entfallene, nicht begonnene Partien haben keinen Gegnerbeitrag zu Buchholz oder Sonneborn–Berger. Entfallene Partien geben beiden 0 Punkte. Es werden keine fiktiven Gegner ergänzt.

### Freilose

Die Paarungslogik bevorzugt aktive Teilnehmer mit der geringsten bisherigen Freilosanzahl. Unter diesen minimiert sie wiederholte Gegner, danach wird die niedrigste Punktzahl bevorzugt, dann der Punktabstand der Paarungen und zuletzt die stabile Teilnehmerkennung. Haben alle aktiven Teilnehmer bereits ein Freilos, wird nach derselben Reihenfolge erneut vergeben. Die Oberfläche zeigt diese Ausnahme an. Historische Freilospunkte aus älteren gespeicherten Turnieren bleiben erhalten; neue Freilose erhalten 1 Punkt.

### Rückzüge

Abgeschlossene Ergebnisse und bereits erzielte Punkte bleiben erhalten. Bei einer laufenden Partie erhält der Gegner den Sieg. Eine noch nicht begonnene Paarung entfällt ohne Punkte. Zurückgezogene Teilnehmer nehmen an zukünftigen Paarungen nicht teil. Alte gespeicherte offene Paarungen ohne Startstatus müssen vor einem Rückzug ausdrücklich als begonnen oder noch nicht begonnen eingeordnet werden.

### Weiterhin offen

Live-Battle-Dauer, Fehlerlimit und Verbindungsregeln, Serverausfälle, Arena-Wertung und eine verbindliche Farbverteilung sind noch nicht entschieden. Die lokale Battle-Übung verwendet ausdrücklich gewählte Einstellungen und keine Live-Verbindung.

## P13 local integration

Existing Better Auth + D1 sessions authorize a private invited-group social directory and friendship operations. The implementation reuses `profiles`, `friendship_requests`, `friendships`, `blocks`, `notifications`, `games`, `game_shares` and `rating_pools`. Migrations 0009–0010 enforce one pending request per unordered pair and store allowlisted preferred modes. Foreign user game totals include only completed human games explicitly shared to the invited group. No public registration, player market, live presence, online challenge or deployment is introduced. Browser-local profiles remain independent of account identity.
