# Independent Chess Platform: Product and Technical Specification

**Status:** planning only; no implementation started  
**Research boundary:** public Chess.com help pages and a controlled REA browser run. Chess.com’s main site returned a Cloudflare security verification page in that run, so the actual product UI and flows could not be inspected. No restriction was bypassed. Features below are split between documented facts and recommendations for this independent product.

## 1. Product goal and design boundary

Build a web-first chess platform with online games, computer opponents, analysis, tactics practice, learning, player profiles, and social play. Give it its own name, visual identity, layout, color system, board themes, icons, wording, and interaction details. Use Chess.com help material only to understand broad feature concepts and documented workflows; do not copy its screen composition, logos, piece artwork, text, or other proprietary assets.

### Product principles

- A player can reach a casual online game quickly, and can configure a time control when they want more choice.
- The server owns the authoritative state of live games, clocks, results, ratings, and puzzle outcomes.
- The board works with mouse, touch, keyboard, and assistive technology.
- Core chess play remains usable on a small screen and on a slow connection.
- Features are released in slices that can be operated safely before adding social and learning complexity.

## 2. Information architecture

Proposed top-level areas:

1. **Home** — continue a recent activity, start a game, enter a puzzle, or resume a lesson.
2. **Play** — quick play, time control selection, custom challenge, bots, daily/correspondence games, tournaments (later).
3. **Puzzles** — rated tactics, themed practice, daily puzzle, timed rush, head-to-head battle (later).
4. **Learn** — lesson paths, searchable lesson library, opening explorer (later), saved study material.
5. **Analysis** — blank board, import PGN/FEN, open a played game, engine lines, variations, export.
6. **Players** — player search, public profile, friends and incoming requests.
7. **Profile** — rating by mode, recent games, results, public activity and privacy controls.
8. **Settings** — board and piece theme, input method, sound, accessibility, privacy, notifications, account/security.

Desktop can use a persistent navigation rail plus page content. Mobile should use a compact top bar and a bottom navigation or menu sheet, with the board and primary action receiving the most space. This is a product recommendation, not an observation of Chess.com’s current UI.

## 3. Functional requirements and behavior

### 3.1 Account and identity

- Support account creation, sign-in, sign-out, password reset and optional OAuth.
- Allow a guest to use local analysis and possibly unrated bot play; require an account for persistent ratings, friends and cloud history.
- Keep public profile fields separate from private account/security fields.
- Provide account deletion/export and privacy settings before public launch.
- Apply rate limits and anti-automation checks to registration, login and friend requests.

### 3.2 Home and discovery

- Show clear primary actions: quick game, choose time, bot game, puzzle, continue lesson.
- Show recent games and unfinished learning only when available.
- Allow the user to rearrange or hide optional cards in a later release.
- Every card/action has loading, empty, error, disabled, and success states.

### 3.3 Live online chess

**Create/join flow:** choose a time control (initially fixed presets), optionally choose rated/casual, request a match, show queue state and cancel action, then enter a game when paired. Direct challenges should use an invite link or friend picker and a clear accept/decline state.

**Game state:** waiting, active, reconnecting, opponent-disconnected, draw offer pending, ended, aborted. A game record contains players, variant, time control, current position, move list, whose turn, both remaining clocks, status, result, timestamps, and rating effects.

**Move handling:** client submits a legal move candidate and a client timestamp for UX. The server validates legality, player-to-move, game status, and clock deadline; it commits the move and authoritative clock update, then broadcasts it. Clients reconcile against server sequence numbers. Illegal or stale moves are rejected with a resync response.

**Controls:** offer/accept/decline draw; resign with confirmation; abort only before first move; rematch request after completion; report/block opponent; optional chat with safety and moderation controls. Chess.com’s help documentation describes abort as pre-first-move and resign after the game starts, and notes automatic abort cases for disconnect/tournament end; use these as broad behavior references, not as a requirement to duplicate exact rules. [Abort guidance](https://support.chess.com/en/articles/8609759-what-does-it-mean-to-abort-a-game-how-do-i-do-it)

**Clock and disconnect policy:** server time is authoritative. Persist a compact event log so reconnect can restore the game. Define grace periods and abandoned-game outcomes as explicit product policy; do not copy a competitor’s undisclosed thresholds. Display reconnecting status and preserve a safe local board view until server sync completes.

### 3.4 Matchmaking and ratings

- Match by mode, time control, approximate rating band, region/latency where useful, and queue age.
- Widen rating bands gradually; cap waiting and allow cancel.
- Keep rating pools separate for bullet, blitz, rapid, classical, puzzles and bots.
- Use a known rating model (e.g. Glicko-2) only after selecting and documenting the model and provisional-game policy.
- Record immutable rating events with before/after values and game reference.
- Detect repeated pairing abuse, sandbagging patterns and suspicious rating changes for review.

### 3.5 Computer opponents

- Offer difficulty selection and explain the engine strength in plain language.
- Use Stockfish in a Web Worker for local play where practical; cap depth/time and handle low-end devices.
- Make hint, takeback and training mode explicit options; do not count assisted games as rated human games.
- Bots must be clearly labeled and must not enter human matchmaking/rating pools.

### 3.6 Friends and profiles

- Search by unique username; show profile preview before request.
- Friendship states: none, outgoing pending, incoming pending, accepted, blocked.
- Request actions: accept, decline, cancel, remove, block; enforce request limits and prevent duplicates.
- Public profile: display name/avatar, ratings by mode, recent public games and selected statistics. Let users hide online status and restrict messages.
- Chess.com’s help pages describe friend requests from a member profile or username and accept/decline/ignore states; this is a broad workflow reference. [Friend requests](https://support.chess.com/en/articles/8609433-how-do-i-send-a-friend-request)

### 3.7 Game history and review

- Store each completed game’s PGN, result, time control, players, rating deltas, and timestamps.
- Provide filters by color, result, opponent, date and mode; paginate the archive.
- Game review identifies candidate mistakes and turning points using an engine, but clearly communicates that engine evaluations are estimates.
- Offer move list, evaluation graph, move classifications, time-used-per-move, and jump-to-position.
- Allow export/download PGN and open game in self-analysis.
- Chess.com help documents Game Review accuracy, move classifications and self-analysis, with some features varying by membership. [Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work)

### 3.8 Analysis board

- Load standard starting position, a played game, pasted PGN/FEN, or a user-built position.
- Support move navigation, undo/redo, board flip, legal-move indicators, variation tree, annotations, and export.
- Position setup lets the user place/remove pieces and set side-to-move/castling/en-passant fields; validate FEN before accepting.
- Engine panel shows evaluation, principal variation and depth; permit pause and bounded analysis.
- Chess.com’s help documents these broad capabilities, including position setup, FEN/PGN load, engine options and game metadata. [Analysis board](https://support.chess.com/en/articles/8583825-how-do-i-use-the-analysis-board)

### 3.9 Puzzles

- Puzzle record: start FEN, solution line(s), theme tags, source/license, difficulty estimate, and explanation.
- Modes: daily, rated, theme practice; timed rush and versus battle only after core puzzle UX works.
- Interaction states: loading, user-to-move, correct continuation, wrong move, completed, abandoned, next puzzle.
- Update puzzle rating only for rated mode. Track attempts and hints separately.
- Puzzle Rush style modes can end after a chosen error threshold; exact threshold and scoring should be this product’s own policy. Chess.com documents daily/rated/theme modes, Rush and Battle. [Puzzles](https://support.chess.com/en/articles/8608686-how-do-puzzles-work-on-chess-com)

### 3.10 Learning and openings

- Organize lessons into courses with units, prerequisites, progress and an interactive board.
- Support lesson steps: explain, prompt, validate move, give hint, show answer, continue.
- Search/filter by topic, difficulty and format.
- Opening explorer is a separate data feature requiring licensed/appropriately sourced game data; do not assume public availability of any competitor dataset.
- Chess.com’s help describes lesson paths, searchable library, and topic groups such as openings, strategy, tactics and endgames. [Lessons](https://support.chess.com/en/articles/8609703-how-do-lessons-work)

### 3.11 Settings, notifications and accessibility

- Settings groups: board/pieces, gameplay, profile, interface, social/privacy, notifications, accessibility, account/security.
- Notification channels: in-app first; email/push optional, user-controlled and rate limited.
- Board preferences include color palette, piece set, coordinate labels, animation, sound and move-input method. Use original artwork and combinations.
- Provide keyboard navigation, focus visibility, non-color status cues, reduced-motion support, screen-reader move announcements, high-contrast mode, scalable text and low-time alerts.
- Chess.com’s help documents configurable board/piece appearance, move input, sound, interface, profile, social and notification settings. [Settings](https://support.chess.com/en/articles/8615285-how-do-i-manage-my-settings), [notifications](https://support.chess.com/en/articles/8618508-how-do-i-manage-my-notifications)

## 4. Component map

**Shared UI:** AppShell, Navigation, PageHeader, Dialog, Toast, SearchBox, Avatar, RatingBadge, EmptyState, LoadingState, ErrorPanel, ConfirmAction.

**Chess domain:** ChessBoard (Chessground), MoveList, Clock, GameStatus, EvaluationBar, VariationTree, PositionEditor, PromotionPicker, GameControls, PGN/FEN importer/exporter.

**Feature modules:** MatchmakingPanel, ChallengeCard, BotPicker, PuzzleSession, LessonPlayer, GameReviewPanel, ProfileSummary, RatingChart, FriendsPanel, NotificationCenter, SettingsForms.

Components should expose explicit state props and avoid making network calls directly. Feature services own API calls; domain types and validation stay shared between client and server where safe.

## 5. Data model

| Entity | Core fields | Notes |
|---|---|---|
| User | id, username, email, password/auth provider refs, created_at, status | Email/private identifiers never appear in public profile APIs. |
| Profile | user_id, display_name, avatar_ref, bio, locale, visibility | Public and private settings split. |
| UserSettings | user_id, board_theme, piece_theme, sounds, input_mode, accessibility_json | Validate enumerations; keep user preference changes versioned. |
| Friendship | requester_id, addressee_id, status, timestamps | Unique normalized pair; block state should take priority. |
| Game | id, mode, variant, white_id, black_id, initial_fen, final_fen, pgn, status, result, time_control, timestamps | PGN can be stored in a row or object storage as volume grows. |
| GameEvent | game_id, sequence, event_type, payload, server_time | Append-only log for replay, recovery and audit. |
| Rating | user_id, pool, rating, deviation, volatility, updated_at | One row per rating pool. |
| RatingEvent | game_id, user_id, before, after, reason | Supports audit and corrections. |
| Puzzle | id, fen, solution, themes, difficulty, explanation, source_ref | Use only licensed or original puzzle material. |
| PuzzleAttempt | user_id, puzzle_id, outcome, duration, hints, created_at | Separate rated score changes from raw attempt history. |
| Lesson / LessonStep | course metadata, step type, content, expected moves | Content authored or licensed for this platform. |
| LessonProgress | user_id, lesson_id, state, current_step, updated_at | Resume across devices. |
| Notification | user_id, type, payload, read_at, created_at | Minimize sensitive payload and expiry old rows. |

## 6. API and event contracts

HTTP API examples (proposed):

- `POST /v1/games/queue` and `DELETE /v1/games/queue/{ticket}`
- `POST /v1/challenges`; `POST /v1/challenges/{id}/accept`
- `GET /v1/games/{id}`; `GET /v1/users/{username}/games`
- `POST /v1/friend-requests`; `PATCH /v1/friend-requests/{id}`
- `GET /v1/profile/{username}`; `GET /v1/ratings/me`
- `GET /v1/puzzles/next`; `POST /v1/puzzles/{id}/attempt`
- `GET /v1/lessons`; `PATCH /v1/lesson-progress/{id}`
- `POST /v1/analysis` (bounded async job if server-side analysis is enabled)

Durable Object websocket events (proposed):

- Client → room: `join`, `move`, `offer_draw`, `answer_draw`, `resign`, `abort`, `rematch`, `ping`.
- Room → clients: `snapshot`, `move_committed`, `clock`, `draw_offer`, `game_finished`, `opponent_connection`, `error`, `pong`.
- Every event carries `game_id`, monotonic `sequence`, and schema version. Server validates each event against authoritative state. Avoid sending a full board on every clock tick; broadcast clock anchors and reconcile locally.

## 7. Recommended infrastructure

**MVP:** Cloudflare Pages for frontend; Workers for REST endpoints; one Durable Object per live game; D1 for users, settings, game metadata, relationships and ratings; R2 only when PGN/analysis artifacts grow. Use a schema migration process and backups from the beginning.

**Chess libraries:** Chessground is a reasonable board UI candidate; chessops can provide legal move/state logic; use the same rules library on server and client where runtime permits. Server validation remains required. Run Stockfish in a browser Web Worker for user-initiated analysis first. This limits server compute but varies by device. Later, offer a metered server/cloud analysis job with queue, depth/time caps and cache.

**Authentication:** Better Auth may fit if its current Workers and D1 integration supports the needed sessions, email flows and OAuth providers. Verify official compatibility and security guidance before committing. Keep an alternative of a managed auth provider if maintenance cost outweighs the data/control benefits.

**Cost and limits:** Free tiers are useful for a prototype, but production cost depends on active games, websocket duration, database reads/writes, engine use, email and abuse. Enforce quotas and observe per-feature cost before promising free unlimited analysis.

## 8. Feature dependencies and delivery order

1. Chess rules, board interaction, account/session and core data model.
2. Bot/local play and PGN export; validate board and move history.
3. Live game rooms, clocks, reconnect, completion and game archive.
4. Matchmaking and rating events.
5. Profiles, friend requests, blocks and notification center.
6. Analysis and game review.
7. Puzzle content pipeline and rated practice.
8. Lessons, progress and opening explorer.
9. Tournaments, clubs, moderation tooling and scaling work.

Do not launch rated play until game integrity, reconnects, clock authority, abuse reporting and operational monitoring are solid.

## 9. QA scenarios required before release

- Start and cancel queue; pair two clients; simultaneous stale moves; illegal move; promotion; castling; checkmate/stalemate; draw offer races.
- Browser refresh, network loss, tab backgrounding, both players disconnecting, server restart, duplicate event retry.
- Clock boundary at timeout; no client clock tampering; correct rated/casual result; idempotent finish handling.
- Mobile board touch, landscape/portrait, keyboard-only navigation, screen-reader announcements, reduced motion and high contrast.
- Friend request duplicate/limit/block flows; private profile and notification preferences.
- PGN/FEN invalid input, malformed imported data, large game archive pagination.
- Puzzle wrong/correct move, hint, abandon, repeat attempt and rating update idempotency.

## 10. Research status, gaps and effort

| A. Complete within scope | B. Partial | C. Not verified / blocked |
|---|---|---|
| REA captured the public help-center article accessibility tree at a 390×844 viewport. | Public documentation covers start-game choices, time controls, bots, friends, puzzles, lessons, analysis, settings and notifications. | Chess.com main product pages: REA received a Cloudflare verification page. No bypass attempted. |
| This independent-platform spec defines proposed feature states, data entities, APIs and sequencing. | The public help page lists feature categories but not every branch, actual UI state or exact layout. | Pixel-level layout, exact color/type/spacing, animations, responsive behavior of game pages, complete signup and authenticated features, private APIs/data structures, server internals and production performance. |

**Open product decisions:** guest access; supported variants; rated modes and rating formula; time control presets; direct challenge policy; chat scope; moderation staffing; puzzle/lesson content licensing; server vs. browser analysis; backups and data-retention policy; intended peak concurrency; budget and paid plans.

**Effort estimate (assumptions):** 6–10 weeks for a small team to deliver a narrow play MVP with accounts, bot mode, live games, clocks, reconnect and history; 4–8 months for a robust platform adding ratings, social, analysis, puzzles, learning, moderation and production hardening. Largest risks are real-time correctness, fair-play abuse, engine cost, content supply/licensing, auth compatibility, and scope expansion.

## 11. Evidence used

- [Chess.com Help Center: Welcome to Chess.com](https://support.chess.com/en/articles/8615318-welcome-to-chess-com)
- [Starting a game](https://support.chess.com/en/articles/8609779-how-do-i-start-a-game-on-chess-com)
- [Time controls](https://support.chess.com/en/articles/8584509-how-do-time-controls-work-on-chess-com)
- [Playing bots](https://support.chess.com/en/articles/8614091-how-can-i-play-against-the-chess-com-bots)
- [Friend requests](https://support.chess.com/en/articles/8609433-how-do-i-send-a-friend-request)
- [Analysis board](https://support.chess.com/en/articles/8583825-how-do-i-use-the-analysis-board)
- [Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work)
- [Puzzles](https://support.chess.com/en/articles/8608686-how-do-puzzles-work-on-chess-com)
- [Lessons](https://support.chess.com/en/articles/8609703-how-do-lessons-work)
- [Settings](https://support.chess.com/en/articles/8615285-how-do-i-manage-my-settings)
- [Notifications](https://support.chess.com/en/articles/8618508-how-do-i-manage-my-notifications)

All UI patterns, data model fields, API shapes, security controls, infrastructure choices and roadmap items in this document are recommendations for the new platform unless explicitly attributed to a public help source above.

## 12. Project correction: full private-platform scope

This addendum supersedes the earlier narrow-MVP framing. The target is a **feature-complete private platform for a small invited group**, with architecture for all areas from the start and staged delivery. A public user base is not required for most play, analysis, learning, social or club features. Public leaderboards, global matchmaking, creator ecosystems and large-scale content moderation can be omitted or scoped to the private group without removing the corresponding product modules.

“Complete” means each planned feature below has a defined contract and test coverage; it does not imply reproducing Chess.com’s undocumented implementation or exact rules. Where the source behavior is not publicly documented, this platform’s behavior is a product decision and must be recorded before implementation.

### Private-group feasibility

| Feature | Useful with few invited players? | Private-group adaptation |
|---|---|---|
| Live games, direct challenges, bots, analysis, game archive | Yes | Core value; direct invites matter more than a large public queue. |
| Ratings, stats, achievements, streaks | Yes | Private ratings/leaderboards; show small-sample warning and allow casual mode. |
| Friends, messages, notifications | Yes | Invite-only contacts, presence opt-in, private chat and mute/block controls. |
| Puzzle Rush and daily puzzles | Yes | Personal bests and group comparison; puzzle supply must be original or licensed. |
| Puzzle Battle | Sometimes | Direct challenge first; automatic matchmaking only when enough players are online. Support bot/practice alternative if the queue is empty. |
| Tournaments | Yes | Scheduled Swiss and Arena with manual/direct enrollment; allow low participant counts and define byes/ties. |
| Clubs | Yes | One default private club can serve the group; still support roles, posts, events and settings. Multiple clubs are optional. |
| Opening explorer / learning / lessons | Yes | Use authored or licensed course material and an openly licensed or self-collected game dataset. A large public corpus is unnecessary for practice lines. |
| Global public leaderboards, large moderation operation, creator marketplace | Low value | Defer or exclude; retain interfaces only if future expansion is intended. |

## 13. Full feature matrix

Dependencies use IDs in the first column. Tests are release acceptance tests, not optional suggestions. “Unspecified” means public information was not enough to lock the exact behavior; choose a platform policy and test it.

| ID / area | Function and subfunctions | Depends on | Required acceptance tests | Specification confidence |
|---|---|---|---|---|
| F01 Identity | Invite allowlist; create account; sign in/out; password reset; session expiry; optional OAuth; account export/delete | DB, Auth | Valid/invalid credentials; expired/revoked session; invite reuse; reset expiry; account deletion cascade/export | Common product scope; exact Chess.com flows not inspected |
| F02 Profile | Username, avatar, bio, locale, visibility, online status | F01, Storage | Unique usernames; private fields never leak; avatar constraints; visibility matrix | Broad concept documented; specific fields are our choice |
| F03 Home | Quick actions; recent games; continue lesson; puzzle entry; notifications summary; customizable cards | F01, F05, F08, F12 | Empty/new account; returning account; failed data request; hidden/reordered card persistence | Help docs show feature entry points; exact layout blocked |
| F04 Settings | Board/pieces; sounds; input; language; theme; accessibility; privacy; gameplay; account/security | F01, F02 | Each setting persists; invalid values rejected; keyboard/screen-reader; reset defaults | Settings categories documented; exact option list may differ |
| F05 Game board | Board orientation; click/drag/touch/keyboard moves; legal highlights; promotion; notation; move list; sound; animation | chessops, Chessground | All legal move classes; promotion choice; undo only in allowed modes; input parity; reduced motion | Product-level design |
| F06 Local play | Setup; bot opponent; difficulty; hints; takeback; training/analysis toggle | F05, Stockfish | Legal game end states; hints disabled/enabled; engine time cap; bot never rated as human | Bot help documents some options; exact strength mapping unspecified |
| F07 Live game room | Room create/join; snapshot; move commit; clocks; draw offer; resign; abort; rematch; reconnect; abandonment | F01, F05, DO | Two clients agree on sequence; stale/illegal move rejected; clock timeout; promotion; disconnect/rejoin; duplicate event idempotency | Broad actions documented; protocol and exact thresholds unspecified |
| F08 Matchmaking | Invite queue; direct challenge; preset/custom time; rated/casual; cancel; private group pairing | F07, F11 | Queue cancel; concurrent pairing; no-opponent state; expired invite; duplicate pairing prevented | Time control selection documented; private pairing logic our choice |
| F09 Ratings | Separate pools; provisional period; rating events; history; private group standings | F07, F08 | Deterministic rating update; draw; abort; unrated game; correction audit; small sample label | Exact Chess.com algorithm not verified; choose a documented model |
| F10 History/review | Archive; filters; PGN; move times; replay; evaluation graph; accuracy; classifications; share/private link | F07, F13 | PGN round-trip; filter/pagination; replay final state; evaluation job failure/retry; privacy access | Review concepts documented; scoring/classification algorithms unspecified |
| F11 Social | Friend search/request/accept/decline/cancel/remove/block; online presence; challenge friend | F01, F02, F07 | State transitions; duplicate request; blocked user cannot message/challenge; privacy; request limits | Request states documented; choose private-group limits |
| F12 Messaging/notifications | 1:1 messages; unread/read; mute; report; in-app notifications; optional email/push; club event notices | F01, F11, F14 | Access control; block/mute; unread count; notification preference; duplicate delivery; abuse rate limits | Notification channels documented; chat features need additional product policy |
| F13 Analysis | Start position; import/export FEN/PGN; edit position; variations; annotations; engine lines; depth/time cap; save analysis | F05, Stockfish, F10 | FEN validation; variation persistence; illegal setup warnings; engine stop; line navigation; PGN export | Board capabilities documented; analysis UI and limits not verified |
| F14 Puzzles | Daily; rated; themes; rating range; hints; solution; review missed puzzles; attempt history | F05, DB | Correct/incorrect line; alternate accepted line; hint rating policy; duplicate attempt; daily rollover | Modes documented; puzzle content/sourcing is our responsibility |
| F15 Puzzle Rush | 3/5 minute; survival; mistake limit; score; personal best; run review; group board | F14, F09 | Timer boundary; mistake-out; correct sequence; interrupted run; best-score update; restart | Modes and summary broadly documented; rules must be selected independently |
| F16 Puzzle Battle | Direct challenge; optional queue; synchronous puzzle streams; score; mistakes; timeout; result | F14, F07, F09 | Simultaneous start; disconnect policy; equal score/tiebreak; one player eliminated; no queue fallback | Public docs describe 3-minute/rating match; exact parity is not goal; private rules choose explicitly |
| F17 Learning | Course catalog; lesson paths; interactive steps; hints; skip/unlock; progress; search/filter | F05, F14 | Step validation; resume; prerequisite; skip confirmation; content version migration | Broad lesson categories documented; lesson authoring schema is ours |
| F18 Openings | Opening catalog; ECO/name aliases; lines; color choice; practice vs bot; spaced recall; personal repertoire | F13, F17 | Transposition normalization; line recall; valid position; source attribution; import/export repertoire | Explorer concepts documented; datasets/licensing and complete taxonomy unspecified |
| F19 Game Explorer | Browse licensed/public-domain/self-generated games; position move frequencies; outcomes; example games | F13, Data pipeline | Dataset attribution; aggregate consistency; filter boundaries; unavailable-data state | Public help describes this feature class; source dataset unavailable/not inspected |
| F20 Tournaments | Create; invite/enroll; Arena; Swiss; rounds; pairings; standings; results; pause/cancel | F07, F09, F11 | Pairings valid; no self-play; byes; drop/withdraw; tie-break; late join; restart recovery | Formats documented generally; small-group tournament rules are product choices |
| F21 Clubs | Private club; invite/member roles; about; events; posts; club standings; notification settings | F01, F11, F12, F20 | Invite-only access; role permissions; member removal; private page leak; event visibility | Club concept documented; exact feature surface not verified |
| F22 Challenges | Player challenges; club challenges (optional); incoming/outgoing; accept/decline/cancel; status/expiry | F07, F11, F20, F21 | Expired/duplicate challenge; access control; cancellation race; event audit | Broad concept documented; private implementation policy to define |
| F23 Achievements | Milestones; streaks; firsts; personal bests; group-visible badges; progress | F09, F14, F15, F17 | Idempotent unlock; retroactive award; privacy; timezone/day rollover; no false award | Not fully researched; define original achievements and rules |
| F24 Admin/operations | Invite management; user disable; content tools; abuse reports; backups; logs; metrics; incident recovery | All | Role escalation; backup restore; audit completeness; data deletion; alert delivery | Internal requirement for private app; exact operations surface is our choice |
| F25 Responsive/accessibility | Small-screen navigation; board resizing; touch; keyboard; contrast; screen reader; reduced motion | F03-F23 | Viewport matrix; keyboard-only; contrast; screen-reader; zoom; touch targets | Main Chess.com mobile app/page not observed; own conformance target required |

## 14. Architecture revised for full scope and low cost

Use a **modular monolith** for HTTP APIs and content workflows, with a Durable Object as the live authority for each active game, tournament round, or puzzle battle. Avoid separate microservices for a small group. Keep modules behind typed interfaces so the deployment can later split hot workloads without redesigning domain contracts.

- **Pages:** frontend shell and static assets; original board/piece artwork and content.
- **Workers:** auth integration, profile/social, game archive, puzzle/lesson/opening APIs, tournament orchestration, notification dispatch and admin routes.
- **Durable Objects:** one per live game; one coordinator per tournament; one room for a puzzle battle. Keep event handlers idempotent and persist snapshots plus append-only events.
- **D1:** relational source of truth for users, settings, invitations, relationships, games metadata, ratings, puzzle/lesson progress, tournaments, clubs, messages metadata and achievements.
- **R2:** optional for larger PGNs, user exports, lesson media and engine artifacts; do not introduce until D1 size/query needs warrant it.
- **Queue/Cron:** asynchronous analysis jobs, scheduled daily puzzle rollover, tournament reminders and notifications. Use quotas; do not run engine search inside request handlers.
- **Stockfish:** browser Worker first for private self-analysis and game review. Offer bounded queued server analysis only if browser limits are inadequate. Cache by position, engine/version and search budget.
- **Auth:** verify Better Auth’s current D1/Workers support before choosing it. For invited users, email verification and allowlist are enough initially; no public OAuth breadth is needed unless desired.
- **Realtime:** WebSocket room events with schema version, sequence and authoritative server timestamps. Presence can be ephemeral and opt-in; avoid a global presence service.
- **Search/data:** start with D1 indexes and small in-memory/cache lookup for the private group. Opening/game explorer needs a legal and attributed data source; a curated original repertoire can ship before large-scale aggregates.
- **Backups:** scheduled D1 export and tested restore; export user PGNs; secrets stored only in platform bindings.

The main cost lever is **not** to omit modules, but to bound expensive execution: per-user engine seconds, maximum depth, queued jobs, media size, email volume and retained events. Small-group tournament and battle modes can be invite-triggered rather than maintaining public pools.

## 15. Dependency-aware roadmap and estimates

Estimates assume one experienced full-stack developer working steadily, existing design/dev environment, and no commercial content licensing negotiations. They include implementation plus feature acceptance tests and basic observability, but exclude major content production and long-term moderation. Calendar time will vary.

| Phase | Scope | Dependencies | Estimate | Exit tests |
|---|---|---|---:|---|
| P0 Foundations | Domain schema; auth/invites; CI; migrations; design tokens; accessibility baseline; logging/backups | None | 2–3 weeks | Invite/session tests; migration rollback/restore; secrets and access-control checks; keyboard shell navigation |
| P1 Chess core | Board; rules; local game; clocks; PGN/FEN; bot; initial engine worker | P0 | 3–5 weeks | Legal move suite; special moves; game endings; input parity; engine stop/cap; PGN/FEN round-trip |
| P2 Private online play | Durable Object game room; direct challenge; private queue; clocks; reconnect; archive; casual/rated flags | P0, P1 | 4–6 weeks | Two-client protocol; race/duplicate events; disconnect/restart; clock authority; private access; replay recovery |
| P3 Player layer | Profiles; friend graph; messages; notifications; settings; group ratings; achievements | P0, P2 | 3–5 weeks | Privacy matrix; friendship state machine; block/mute; unread; notification preference; rating and achievement idempotency |
| P4 Analysis suite | Self-analysis; variations; review; evaluation graph; annotations; game archive filters; bounded engine jobs | P1, P2 | 3–5 weeks | Engine budget; save/resume variations; review reproducibility; PGN export; archive permissions and pagination |
| P5 Tactics | Puzzle content pipeline; rated/themed/daily; Rush; Rush survival; scoreboards; Battle direct challenge | P1, P3 | 3–5 weeks | Puzzle correctness; daily rollover; score/best idempotency; timers; elimination; disconnect/tie policy |
| P6 Learning/openings | Lesson authoring; paths/progress; opening catalog; practice lines; curated explorer dataset | P1, P4 | 4–8 weeks | Lesson resume/validation; transposition tests; source attribution; import/export; no-data fallback |
| P7 Clubs/events | Private club; roles; posts; tournaments (Swiss/Arena); club calendar/challenges | P2, P3 | 4–7 weeks | Role matrix; tournament pairing/byes/ties/withdrawal; event recovery; private-content leak tests |
| P8 Full hardening | Mobile polish; screen reader; abuse controls; restore drill; load/latency; error reporting; data export/delete | P0-P7 | 3–5 weeks | Full regression; viewport/accessibility suite; recovery drill; rate limit; security/privacy review |

Indicative total: **25–44 developer-weeks** (roughly 6–11 months for one developer, or 4–7 months for a small team with parallel work). The phases keep interfaces and data structures ready for the full plan, while still allowing usable releases along the way. A tournament feature can be implemented after live-game reliability even though its schema and event contracts are reserved from Phase 0.

### Cross-phase release gates

1. **Correctness gate:** server validation, idempotency, state-machine tests, and event replay for every competitive mode.
2. **Privacy gate:** guest/public/private visibility tests for every profile, game, message, club and invite endpoint.
3. **Content gate:** every puzzle, lesson, opening note and game corpus has documented provenance and permission to use.
4. **Cost gate:** resource budgets and visible per-user quotas for engine jobs, storage and messaging before enabling cloud compute.
5. **Recovery gate:** tested backup and restore, reconnect after worker/DO restart, and operator procedure for a stuck tournament.

## 16. Explicitly unresolved details

- Chess.com’s actual main-site UI, exact micro-interactions, responsive layouts, menu contents and hidden/error/loading states remain unobserved because REA was served a Cloudflare security verification page.
- Chess.com internal API, backend services, storage schema, clock protocol, matchmaking/rating algorithms, anti-cheat models and engine configuration are not public evidence and are not inferred here.
- The puzzle battle tie rules, opening/game corpus licensing, exact analysis labels, achievement catalog, and private tournament policies for this platform need product decisions.
- Whether to support daily chess, variants, voice/video, club forums, live streaming, imported studies, subscriptions or multi-device push is outside the minimum full-scope matrix and should be explicitly accepted or excluded before P0.
- Better Auth + D1 compatibility and current free-tier quotas must be verified against current official documentation before P0 implementation.

**Approval checkpoint:** this document is planning only. No project implementation has begun. Start coding only after the user approves the scope and the unresolved decisions that affect the first phase.
