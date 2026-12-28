# Architecture decision and system design

## Local preferences and notifications

`src/preferences.mjs` stores local display, board, accessibility, visibility-choice and notification-category preferences separately from local notices. Changes apply in the browser, and do not change account permissions. The same module stores a bounded list of local notices with read state. It has no remote delivery or server synchronization.

Accessibility corrections include a skip link, focus transfer to route headings, retained visible heading focus, announced local notice status, focus restoration after notice actions, and a named chessboard group linked to game status. See [the WCAG 2.2 matrix](accessibility-test-matrix.md) for what has and has not been verified. Full manual screenreader and contrast checks remain open.

## Local tournament workspace

Stored tournaments are checked for valid participant references, unique pairings per round, round order, results and lifecycle consistency before loading and saving. Invalid stored data is retained for copying and requires an explicit reset. Local Battle practice uses sequential turns, a shared puzzle order and organizer-selected duration and mistake limit. It does not create live challenges.

`src/local-tournaments.mjs` stores draft settings, participants, rounds and results independently of online rooms. Pairing automatically assigns byes and minimizes repeat opponents, then score differences. Standings sort by points, Buchholz and Sonneborn–Berger, then share places. Byes and void games have no opponent contribution. Withdrawals preserve finished games, forfeit playing games and void pending games. Legacy open games with unknown start status require classification. Calculation and migration details are in [D10](technical-decisions.md). Local Battle practice is separate from live challenges.

## Local match management

`src/local-matches.mjs` stores local matches in browser storage and reuses the game-state reducer for moves, results and clock arithmetic. Timed games continue while the page is closed and are settled on the next visit. Local clocks use the device clock and are not an authority for online games. The local UI supports presets, custom controls, saved games and analysis handoff. Timed undo is disabled. Local games do not create online records or ratings.

## P2 game-state foundation

The main Worker now registers `GameRoomObject` in `wrangler.toml`. The separate runtime fixture remains local only. D1 projection in `src/game-room-projection.mjs` stores snapshots and events using `room_sequence` to prevent older snapshots replacing newer ones. Projection is attempted after changes and retried via an alarm. Event replay is limited to 24 events per batch and continues on subsequent alarms. D1 and Durable Object storage do not share a transaction. Long outages, exhausted alarm retries and reconciliation after failures still require operational handling. WebSockets and authenticated game access are not integrated.

`src/game-room-storage.mjs` adds a transaction-based storage adapter for game state and player identifiers. Its unit tests use an in-memory storage stand-in. It has no application network interface.

`src/game-room-object.mjs` now wraps that adapter in a Durable Object class. A separate local Wrangler fixture in `verification/online/runtime/` registers the SQLite-backed class and verifies initialization, move persistence, stale sequence handling and recovery across a Wrangler restart. The main Worker does not expose this fixture.

`src/online-game-state.mjs` provides a transport-independent game reducer using the existing chess rules adapter. It tracks elapsed time, increments, move history, sequence numbers and game results. The caller must supply timestamps and serialize transitions. State can be serialized and the rules reconstructed from the move history. This module alone does not provide online rooms, persistence or an online UI. Timeout adjudication only distinguishes a lone opposing king from other material and does not cover every impossible-mate position.

## Local chess prototype

The play view now runs a local two-player standard game. `src/chess-rules.mjs` wraps chess.js and owns position, history, draw claims and result. `src/chess-ui.mjs` renders cm-chessboard, accepts pointer or keyboard form input and synchronizes the board from the rules position after each change. The board never supplies authoritative game state. `scripts/build-web.mjs` copies only browser modules, package assets and licenses to `dist/` for Workers Static Assets. Run `npm run dev -- --local` to serve the built UI locally.

The rules adapter is the future boundary for room-side validation. Online rooms and server clocks are unimplemented. Local heuristic bot matches and Daily Chess are implemented in P9. P10 adds a bounded, self-developed browser search in a module Worker as an explicitly provisional analysis provider. No third-party engine with an approved permissive license is installed; a production-strength licensed engine remains open. P11 expands the local learning view using the shared chess.js rules and board, with local course/lesson progress and original authored content. P12 adds an original eight-entry opening catalog, a local explorer, PGN/FEN exchange, locally persisted repertoire and move practice. It deliberately contains no frequency corpus. P13 uses the existing Better Auth session and D1 identity/profile/social tables for protected group-visible profile reads, self-edits, social search, friendship transitions and blocks. Browser-local profiles remain separate. P15 unifies navigation, adds direct Eröffnungen/Freunde routes and a data-backed local dashboard, and uses the existing PGN-to-analysis handoff. P2/P14 and P5 live play remain open; no online-game UI claims were added. Repetition history lives in the local game and cannot be recovered from FEN alone. The adapter handles threefold and fifty-move claims, fivefold and 75-move automatic draws, stalemate, agreement and chess.js insufficient-material detection. Rare dead positions beyond chess.js material detection are not fully adjudicated. FEN import starts a new history.

Status: partially implemented local foundation. Scope: full private feature set F01–F25 in [../platform-spec.md](../platform-spec.md). Local Worker health, Better Auth 1.7.32, invite-only signup, login/logout/session checks, private profile editing, authenticated D1 friendship flows, role-gated admin bootstrap/invite/account controls, and versioned D1 migrations 0001–0010 are implemented and locally tested. No remote Cloudflare resources or deployment are involved; online game rooms, live play and related P2/P5 capabilities remain unimplemented.

## Decision summary

Use a single modular application with Workers Static Assets, D1 for durable relational data and SQLite-backed Durable Objects for active rooms. For P1, recommend chess.js for standard rules and cm-chessboard for browser rendering. Keep rules independent of UI and transport. Defer R2 and Queues until needed and approved. P10's local search provider is an interim implementation; external engine selection remains open under D01.

Cloudflare currently recommends Workers Static Assets for new static, SPA and full-stack applications, while Pages remains supported. Thus Pages is not the greenfield recommendation, though an existing Pages project could remain on Pages. [Workers best practices](https://developers.cloudflare.com/workers/best-practices/)

## Context and trust boundaries

```text
Browser (untrusted; may be stale or malicious)
  ├─ Static UI + proposed cm-chessboard + chess.js rules + future engine Worker
  ├─ HTTPS Worker API (auth, authorization, reads/writes, queue operations)
  └─ WSS game/battle room → one SQLite Durable Object per active room
                  │
                  ├─ D1: identities, social graph, game metadata, ratings, content, progress
                  ├─ Queue (optional): bounded analysis/notifications/export jobs
                  ├─ Cron (optional): day rollover and scheduled reminders
                  └─ R2 (optional): large exports/attachments/media
```

The browser is never authoritative for legality, clock time, score, rating, tournament pairing, invite status or permissions. Worker APIs are the only normal path to D1. A Durable Object is authoritative for a live room; it validates moves and transitions, then writes a durable event/snapshot. D1 stores a searchable projection and finalized records. Define a recovery/reconciliation protocol before relying on both stores; do not pretend a D1 write and DO transaction are one atomic transaction. Per D03, profile reads require invited-group membership and privacy-setting permission; games are participant-only unless a participant creates an explicit group-scoped share. Account deletion removes profile data/messages and account links; delete or fully anonymize associated games, and delete them if reliable anonymization cannot be verified.

## Deployment and modules

- `web`: UI routes, accessible controls, board, local analysis worker. Static assets served by Workers Static Assets.
- `api`: authentication adapter, validation, authorization policies, JSON response/error mapping.
- `identity`: invite, account, profile, sessions, privacy.
- `play`: match tickets/challenges, live room protocol, completed game archive, ratings.
- `learn`: puzzles, rush/battle, lesson content/progress, openings/repertoire/explorer.
- `community`: friends/blocks/messages/notifications/clubs/challenges/tournaments/achievements.
- `operations`: admin allowlist, reports, audit events, backup/restore runbook, quotas.

Keep modules in one codebase and deployment, but enforce dependency direction: domain packages do not depend on transport/UI; API handlers call application services; room objects call pure domain transitions and persistence adapters. Use versioned schemas for API and room messages.

**D05 decided:** Phase 1 supports complete standard chess only. Model rules as a versioned ruleset interface, not as scattered `if variant` checks. Store an immutable variant/ruleset ID on games and content. Standard-chess code must remain isolated so adding Chess960 later is additive; variant-specific FEN/PGN parsing, castling semantics, move generation and test fixtures belong to their ruleset module. Do not expose unsupported variants in UI or accept unknown IDs from API clients.

## Technology decision matrix

| Technology | Responsibility | Benefits | Tradeoffs / limits | Compatibility and license | Recommendation |
|---|---|---|---|---|---|
| Workers Static Assets | Frontend plus API Worker | One deployable; current Cloudflare greenfield path; asset requests can avoid Worker code | Requires explicit asset routing/config; ecosystem examples may still use Pages | Cloudflare-supported runtime; limits vary by plan | Use for new project. |
| Pages | Alternative static frontend hosting | Familiar Git-driven builds; supported today | Cloudflare directs new projects toward Workers Static Assets; Functions share Worker limits | Still compatible; not needed in addition to Static Assets | Do not choose for greenfield unless workflow preference outweighs current recommendation. |
| Workers | API/auth/application services | Low-ops edge runtime, bindings, TypeScript support | Free request/CPU caps; runtime differs from Node; state must be external/bound | Current Workers Free limit is 100k requests/day and 10 ms CPU/request; verify before deploy. [Limits](https://developers.cloudflare.com/workers/platform/limits/) | Use. Keep handlers CPU-bounded. |
| Durable Objects (SQLite) | Active game, battle, tournament coordinator | Single-writer coordination; WebSocket support; per-room state | DO is not global relational query store; storage limits/costs and free daily thresholds; hibernation behavior matters | SQLite DOs available Free/Paid; free usage exhaustion can cause operations/startup to fail. [Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) | Use for active rooms, not every feature. Enable server WebSocket hibernation; persist durable state. |
| D1 | Relational application data | SQL/FKs/indexes; low ops; good fit for small group | SQLite concurrency/query limits; no cross-system transaction with DO; free 500 MB per DB and 5 GB/account per current limits | SQLite semantics; check constraints and FK enforcement in deployed/test environments. [Limits](https://developers.cloudflare.com/d1/platform/limits/) | Use as primary app DB; keep transaction boundaries short and batch related changes. |
| R2 | Large media, exports, optional PGN blobs | S3-compatible; no egress fees; current free Standard allowance 10 GB-month, 1M Class A and 10M Class B ops/month | Object metadata/search needs D1; lifecycle and access controls needed | R2 pricing [official page](https://developers.cloudflare.com/r2/pricing/) | Defer until actual object volume. Store small PGNs/records in D1 initially. |
| Queues | Durable retryable background jobs | Separates request latency; retries | Free 10k ops/day and 24h retention; message semantics are at-least-once, so consumers must be idempotent | [Pricing](https://developers.cloudflare.com/queues/platform/pricing/), [limits](https://developers.cloudflare.com/queues/platform/limits/) | Optional for email/export/server analysis; do not queue ordinary game moves. |
| Cron Triggers | Scheduled global jobs | No separate scheduler to operate | Small account trigger limits; a Cron wake must not be a frequent polling loop | Workers limits list 5 Cron Triggers/account on Free at audit time [limits](https://developers.cloudflare.com/workers/platform/limits/) | Use one scheduler for daily puzzle/event reminders only if needed. Use DO alarms for room-local deadlines. |
| Board libraries | Board interaction/UI | SVG rendering and input | cm-chessboard MIT, react-chessboard MIT, Chessground GPL | cm-chessboard 8.15.8 uses ES modules and no runtime dependencies. React alternative 5.12.4 requires React 19 and dnd-kit. | Recommend cm-chessboard for the existing vanilla UI. Test mobile, keyboard, screen reader and asset loading locally. Chessground excluded by D01. |
| Chess rules | Rules, FEN/PGN, variants | TypeScript rules and notation | chess.js BSD-2-Clause, chessops GPL | chess.js 1.4.0 has no declared runtime dependencies and supports standard chess. Worker and browser integration need local testing. | Recommend chess.js for standard chess. Keep a versioned rules interface for later variants. Chessops excluded by D01. |
| Stockfish | Engine analysis and bots | Strong UCI engine; WASM/browser Worker path | GPLv3; source obligations on distribution; WASM resource limits vary by device. [Official repo](https://github.com/official-stockfish/Stockfish) | Engine separate from board UI | **Rejected by D01**. F06/F13 engine remains required; choose a permissive engine after verification or return with a licensing/scope decision. |
| Karo local search | Interim analysis and bot provider | Self-developed JS alpha-beta search in a module Worker; depth and time bounded | Shallow search and material/center evaluation are not calibrated and cannot match a mature engine; repository has no declared overall license | Project source, no new dependency | **Implemented as a clearly labeled prototype only**; not a substitute for approving a third-party engine license. |
| Better Auth | Sessions and account flows | Better Auth 1.7.32 + Wrangler 4.177.0; local Worker/D1 auth and role-gated product routes tested | No reset channel; production secret bootstrap, deployed CF edge, origins and populated-schema restore remain unverified | [Cloudflare guide](https://better-auth.com/docs/guides/cloudflare), [D1 adapter](https://better-auth.com/docs/adapters/other-relational-databases), [sessions](https://better-auth.com/docs/concepts/session-management), [database](https://better-auth.com/docs/concepts/database), [password reset](https://better-auth.com/docs/authentication/email-password) | **Local integration implemented and tested; production release not deployed or validated.** No mail or paid auth service without separate approval. |

### D1 schema rules

Use opaque random IDs (UUIDv7 or random 128-bit IDs) as public identifiers; never expose sequential IDs for private entities. Store timestamps as integer UTC milliseconds or one documented ISO-8601 representation; do not mix. Use `CHECK` constraints for enums/ranges, FK `ON DELETE` behavior intentionally, unique indexes on normalized usernames/pairs/active membership, and partial indexes for pending queues. Verify SQLite/D1 foreign-key behavior in integration tests. Do not put mutable game room state only in D1 or only in browser storage.

## Live room and clock model

At room creation, store immutable time control (`base_ms`, `increment_ms`), players, rated flag and start position. The room holds current position, side to move, authoritative sequence, clocks, last server-accepted move time, status and last event ID. A clock is derived from a server timestamp anchor; never decrement/persist every second. Per D09, server-side monotonic receive time is authoritative. A valid move must arrive strictly before the active player's deadline; at or after the deadline, timeout wins. Invalid/stale commands do not change the board or pause the clock. Increment applies only after a valid pre-deadline move. Client clock is display-only and cannot pause or alter server time.

On reconnect, authenticate again, verify the user belongs to the game, attach a room connection, and return a full server snapshot plus sequence, clock anchors and remaining times. The clock kept running while disconnected. Client resends only commands with an idempotency key; room responds with prior result for duplicate key. If room state is corrupt, reconstruct from persisted snapshot + append-only events and fail closed (no rated result) if replay is inconsistent. Concurrent resignation/draw/move/timeout events use one serialized room transition; terminal state is immutable. If move timestamp equals deadline, timeout wins. Test boundary using an injected clock.

**D06 decided:** use fixed presets for Bullet, Blitz, Rapid and Classical, plus bounded custom controls. Base time must be an integer number of seconds in [30, 10,800]; increment must be an integer in [0, 60] seconds per move. Delay is not part of this decision. Reject out-of-range values and malformed/overflowing totals server-side. Keep limits in versioned server configuration, never client-only constants. Each preset/custom control has explicit casual/rated eligibility; custom controls default Casual until D07 defines rated pools. Candidate preset rows are listed in the time-control config spec before P2 and remain owner-reviewable.

**D07 decided:** use Glicko-2 with independent Bullet, Blitz, Rapid and Classical pools. Each pool stores rating, rating deviation, volatility, game count and last rated activity. Only finalized rated human games update ratings; casual, bot, aborted and invalid games do not. Provisional state is based on a versioned threshold/configuration and uncertainty is shown to users. Compute rating changes from a locked pre-result snapshot and append immutable rating events with algorithm/config version; corrections are compensating events, never edits. Label all values “private group rating,” not official ratings. Custom controls remain Casual until an explicit rated eligibility policy is approved.

## Cost and operations

Per D04, Cloudflare Free-only is mandatory. No paid upgrade, payment method, paid API/service, or paid feature activation without explicit owner approval. Worker Free has 100k requests/day; D1 Free currently 500 MB/database and 5 GB/account, with 7-day Time Travel; DO free usage is daily and can prevent starts after limits. Queues Free has 10k operations/day and 24h retention; R2 Standard free includes 10 GB-month and operation allowances. Verify current account entitlements before use. Do not rely on paid spending limits. Build quota detection and safe degradation; never enable a paid fallback automatically. Avoid Cloudflare Images, KV, analytics warehouse, Workers AI, waiting room, WAF/Bot Management and paid load-balancing services absent a newly approved need.

## Confirmed facts vs recommendations

- **Confirmed from official docs/repos:** Chessground/chessops GPL; Stockfish GPLv3; `react-chessboard` declares MIT with two runtime dependencies and calls out a11y work; `chess.js` declares BSD-2-Clause and documents rules/FEN/PGN; Better Auth documents Cloudflare setup, D1 dialect, migrations, session revocation and IP header configuration.
- **Recommendations:** modular monolith; DO room boundaries; schema/API below; all feature behavior not public should be selected for this platform.
- **Open:** final integration lockfile and asset notices, board keyboard/mobile behavior, permissively licensed engine, current account pricing, production auth-origin/IP-edge validation, password-reset delivery, populated-schema restore and technical proof for websocket/D1/DO integration.

**D08 decided:** combine original content with external sources only after license and terms review for the actual use. Record source, author/holder, license/version, required attribution and terms URL. Reject unknown/incompatible licenses and copied platform content. Stable internal content IDs allow replacing or disabling a source without breaking user progress.

**D12 desired strategy decided, technical release blocked:** automated encrypted R2 backups plus independent local copies, with D1 Time Travel for short-term recovery and regular restore tests. No implementation may begin until reliable R2 operation without a payment method and without paid usage is verified. Do not activate R2 or add payment details. The R2 Free allowance does not prove that the account can be activated without a payment method. Backup cadence, retention and key management remain open; D1 Time Travel is supplementary and currently documents seven days of Free retention.

Backup design: export and encrypt a logical D1 backup in an owner-controlled environment, preserve an independent local copy, and add R2 as the second destination only after the no-payment/no-paid-usage technical gate is cleared. D1 Time Travel (currently seven days on Free) is supplementary, not an independent backup. Define cadence, retention and key recovery before rollout; test restoration to an isolated database, verify record counts/integrity, and replay post-backup account deletions before restoring production. See the [operations runbook](operations-runbook.md).

**D13 decided:** in-app notifications are the initial channel. Consider email and browser push later only if a suitable no-cost implementation is available; do not activate paid services without explicit approval. Assess voice/video later. Daily Chess remains in scope after the core features; this sequencing does not remove it from the product plan.

**D14 decided:** the `learn` module starts with a curated opening catalog and repertoires using original or verified licensed material. Preserve a separate, provenance-aware data path for a future F19 explorer backed by a suitable, sufficiently licensed dataset; do not assume one is available. Record source, license/version, holder/author and required attribution for imported content. Private games are not automatically aggregated into shared opening statistics. Any future opt-in aggregation requires a separate explicit product/privacy decision and must honor deletion and visibility rules.

**D15 decided:** WCAG 2.2 AA is a binding development and acceptance target. Support current Chrome, Edge, Firefox and Safari on desktop and mobile; do not target obsolete browsers where the added work is disproportionate. Accessibility is a cross-cutting architecture requirement for shared components, routes, board interactions, realtime status and error handling. Require keyboard access, visible focus, sufficient contrast, semantic/screen-reader output, reduced-motion behavior, and accessible forms, dialogs and navigation. See the [design system and accessibility requirements](design-system.md).
 

# Final local audit note

P17 fixed and tested route-heading focus for the `openings` and `friends` aliases. The P16 notification API is Better Auth session protected and scopes inbox reads/updates by the resolved account ID. It supports listing and marking one notification read; it is not a full notification management service. P14's authenticated WebSocket gameplay remains unimplemented, and P5's remaining social synchronization/activity features remain open.
