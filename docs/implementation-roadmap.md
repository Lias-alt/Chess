# Implementation roadmap

## P1 progress

The local standard game is implemented in the play view with chess.js 1.4.0 and cm-chessboard 8.15.8. It supports click, drag, touch, keyboard form input, promotion, orientation, legal move markers, move history, undo, reset, FEN import/export and PGN export. Draw claims and automatic draws are handled in the rules adapter. The browser build and local Worker asset delivery passed. Seven rules tests passed, alongside the existing seven P0 tests. Headless Chrome passed desktop and mobile viewport checks including simulated touch, board synchronization and FEN/PGN controls. The browser test requires Chrome or `CHROME_PATH` and a prior `npm run build`.

P1 still needs real-device and screen-reader acceptance, review of rare dead positions beyond chess.js material detection, and the separately planned engine and bot work under D01. Online rooms, server clocks and persistence remain future phases. No Cloudflare deployment was performed.

## P1 library selection

Recommend chess.js 1.4.0 and cm-chessboard 8.15.8 for standard chess. This review installs nothing. See [technical decisions](technical-decisions.md) for alternatives and license evidence.

The next step is a small local P1 integration after approval of the pinned packages. Add a versioned standard rules adapter, then connect a responsive board to its FEN state. Test legal moves, castling, en passant, promotion, checkmate, stalemate, repetition and FEN/PGN round trips. Verify the rules adapter in the Worker runtime and measure its CPU use. Test click, drag, touch, keyboard, screen reader, promotion choice and reduced motion in supported browsers. Add an accessible move input if the board extension does not cover the full keyboard path. Keep online play, engine selection and variants separate from this first increment.

Scope F01–F25 in [platform-spec.md](../platform-spec.md). Estimates include feature tests and baseline observability; exclude content authorship and legal review. Assumption: one experienced developer full-time; a small team can parallelize independent UI/content work.

## Implementation status (2026-12-28)

The P0 UI shell and local Better Auth account workflows are implemented in `index.html`, `src/style.css`, `src/app.mjs`, `src/auth.mjs` and `src/worker.mjs`. Users can register with an email-bound invite, log in/out, view/edit their own profile and see current account status. Admin bootstrap is one-time and gated by an out-of-band token/expiry; admin routes issue/revoke invites and suspend/reactivate accounts with audit events. Password recovery remains disabled pending a safe delivery channel. No production Cloudflare resources or live user data were used. Chess libraries, engine, realtime games and later feature modules remain gated/not implemented.

Latest local verification: node syntax checks passed for app/Worker/auth modules. P0 suite passed 7/7 and includes a jsdom login/logout UI state test plus navigation/SQLite schema checks. Better Auth Worker suite passed 9/9 for migration repeatability, login/session/revocation, invite validation, expired sessions, profile editing, one-time admin bootstrap, admin role checks, invite issue/revoke, account suspension/reactivation, Origin rejection, reset-disabled behavior and local IP rate limits. All migrations applied twice locally; the second run was a no-op. No remote command/resource was used. Production release remains blocked on password recovery channel, production secret/bootstrap setup, deployed Cloudflare edge validation and remote migration/restore testing.

| Phase | Deliverable and F-IDs | Dependencies | Estimate | Acceptance tests and exit criteria | Risks |
|---|---|---|---:|---|---|
| P0 Foundations | App shell, own design tokens, invite-only auth, migrations, module boundaries, CI, backup runbook, privacy defaults. F01–F04, F24–F25 foundation | Owner decisions D01–D08, D12 local-backup details; R2 remains gated by D04 | 2–4 weeks | Invite/session/CSRF tests; revoke/expiry; migration restore; no secret in bundle; access policy baseline; local encrypted export and isolated restore rehearsal; backup failure detection; 320/390/768/1280 layout smoke; keyboard nav | Auth adapter; license; retention; safe key recovery; R2 activation prerequisites |
| P1 Chess core | Board abstraction, rules adapter, input, local games, bot, FEN/PGN, local engine. F05–F06, F13 foundation | P0; license gate | 3–5 weeks | Legal move vectors; special moves; endings; promotion; notation round-trip; input parity; engine stop/caps; mobile touch | GPL; runtime compatibility |
| P2 Private online play | Challenges, private queue, room DO, server-authoritative clock, reconnect, result/archive. F07–F08, F10 storage foundation | P0/P1; D09 | 4–6 weeks | Two-client protocol; duplicate/stale/illegal frames; injected-clock before/equal/after deadline; clock continues on disconnect; reconnect snapshot/time; client cannot pause/set time; restart replay; concurrent move/timeout/resign ordering; private access | DO/D1 non-atomicity; races |
| P3 Player/social | Profiles, friends/blocks, messaging, in-app notifications, settings, private Glicko-2 ratings/stats. F02–F04, F09, F11–F12 | P0/P2; D13 | 3–5 weeks | Visibility matrix; friendship transitions; block precedence; message membership/idempotency; in-app notification preference/read state; outbox retry; Glicko-2 win/loss/draw/inactivity fixtures; Casual/bot/abort no-op; duplicate result; revision audit | Privacy and retention; rating-period policy |
| P4 Analysis/review | Self-analysis, variations, annotations, game review, evaluation graph, history filters, capped jobs. F10/F13 | P1/P2 | 3–6 weeks | PGN/FEN fuzz; save/resume variations; engine caps/cancel; deterministic review fixture; private access | Engine license and resources |
| P5 Puzzles/Rush/Battle | Provenance-controlled puzzles, daily/rated/themes, Rush/survival, private bests, direct Battle. F14–F16, F23 foundation | P1/P3 | 3–5 weeks | Correct/alternate solution; server validation; timer boundary; daily rollover; interrupted run; battle disconnect/tie; idempotent score/rating | Content supply; low concurrency |
| P6 Learning/openings | Authoring, course progress, curated openings/repertoires and practice first. F17–F18; F19 explorer is a gated follow-on in this phase when a suitable, sufficiently licensed dataset is approved. | P1/P4; D08, D14 | 4–8 weeks for planned phase; F19 dataset ingestion/aggregation effort depends on source | Resume/version; prerequisite; transposition; privacy; source/license/attribution review; aggregate consistency; empty-corpus behavior; prove private games are excluded by default | Content/data rights; dataset quality/size and license conditions |
| P7 Clubs/events | Private clubs/roles/posts/events; Swiss/Arena, standings, pairings, player/club challenges. F20–F22 | P2/P3; D10 details approved | 4–7 weeks | Role matrix; invite expiry; fixed rounds; odd-field bye assignment; withdrawals pre/in-round; tie-break fixtures; player disconnect vs server outage; duplicate pairing; coordinator recovery; privacy | D10 Swiss/Arena details and outage policy |
| P8 Full hardening | Achievement rules, accessibility/mobile polish, reports/admin, backups, observability and recovery. F23–F25 and all | P0–P7; D15; R2 only if the no-payment gate is resolved | 3–6 weeks | Cross-feature regression; automated accessibility checks plus manual WCAG 2.2 AA review; keyboard-only flows; screen-reader checks; contrast and visible-focus checks; reduced-motion behavior; accessible forms/dialogs/navigation; current Chrome/Edge/Firefox/Safari desktop and mobile; adversarial access; quotas; restore drill from each enabled destination; deletion replay after restore; backup failure alert; incident runbooks | Cross-feature defects; R2 subscription/payment prerequisite; Free-limit changes; assistive technology/browser differences |
| P9 Local bots and Daily Chess | Local heuristic bots and multi-game correspondence practice; F06/F13 local foundation | P1 local rules/UI and browser storage | Implemented locally | Bot legality/history and Daily persistence, notation, resume and local notices | Heuristic strength is limited; browser storage is device-local |
| P10 Engine and professional analysis | F13 Worker analysis, evaluations, candidates and bot provider integration | P1/P9; verified permissive engine license for production-grade engine | **Partial: local search prototype only; approved external engine remains blocked** | Worker lifecycle, FEN, scored candidates, mate, PGN eval round-trip, bot fallback | Prototype is shallow and uncalibrated; no suitable installed engine with verified compatible license |
| P11 Interactive learning | F17 learning foundation; local course, lesson, puzzle and progress flows | Existing chess.js, board UI and local storage | Implemented locally | Course discovery/filtering, legal authored lines, alternatives, hints, review queue, reload and responsive acceptance | No remote account sync; curriculum is an original initial library and can be extended |
| P12 Openings and repertoire | F18 curated opening library, explorer, private repertoire and local practice | Existing chess.js, cm-chessboard, analysis PGN/tree and local storage; D08/D14 | Implemented locally | Eight original opening records with legal lines; FEN/PGN, local CRUD, alternatives and Edge desktop/mobile flow | No licensed statistical corpus; no frequencies or win rates; transposition-aware large explorer remains gated by F19 dataset |
| P13 Profiles and social | F02 profiles and F11 private friendships on Better Auth + D1 | Existing invited-account sessions and social tables; migrations 0009–0010 | Implemented locally against authenticated Worker/D1 | Own profile editing; private search/profile projection; friend request lifecycle; blocks; server auth/Origin/status/privacy checks | No online game invitations, live presence, or unsafely inferred recent activity; pending P2/P5 capabilities remain open |
| P15 Platform integration | Shared navigation, useful data-backed dashboard, and local module handoffs | Existing routes, local storage, PGN/analysis handoff, authenticated P13 social API | Implemented locally | Nine navigation destinations; dynamic local activity/progress/repertoire; clear local vs server social state; opening PGN to analysis | No online game route; P14 and P5 remain open; analysis autosave and real device/accessibility certification remain future work |

Indicative total: 25–47 developer-weeks; roughly 6–12 months solo or 4–8 months for a small team. Confidence low-medium before decisions and license/content work.

**D13 sequencing:** email and browser push may follow P3 only after a no-cost implementation and privacy/consent behavior are confirmed. Voice/video is a later feasibility decision. Daily Chess remains planned after core play and social foundations; exact phase and correspondence-clock rules remain to be set before implementation of that feature.

## Required cross-cutting test suites

- Domain fixtures: chess legality, notation, rating, puzzle outcomes, tournament pairing/standings.
- Persistence: FK/unique/check constraints, migrations, failed transactions, backup/restore, idempotent outbox.
- API security: no auth, wrong owner, blocked user, expired invite, private resource enumeration, CSRF, malformed/oversize input, rate limit.
- Realtime: two clients, duplicate/reordered/stale events, socket close/reconnect, DO restart, simultaneous move/resign/draw/timeout, snapshot replay.
- UI: 320, 390, 768, 1024, 1440 widths; orientation, pointer/touch/keyboard, 200% zoom, reduced motion, contrast and screen reader. Run automated accessibility checks on representative routes/components and manual keyboard, screen-reader and focus-order reviews on critical flows. Target current Chrome, Edge, Firefox and Safari on desktop/mobile.
- Content: provenance/license required before publish; dataset attribution; no unknown source.
- Cost: engine, Worker/DO/D1 quotas, object-size, notification backlog, graceful degraded behavior.

## Release gates

1. No rated mode before room correctness and audit tests pass.
2. No external sharing before privacy and deletion semantics are approved.
3. No explorer corpus until license/provenance is documented.
4. No server Stockfish until license and quota policy are approved.
5. No tournament start until deterministic pairing and recovery tests pass.
6. Each phase ends with owner demo and known-limitations list.

## Blocking decisions

Before P0: auth ownership/invite recovery, GPL posture, privacy/retention, supported variants/time controls, hosting/cost tolerance, local-backup cadence/retention/key recovery. D15 accessibility target is decided; component-level acceptance criteria must be carried into each phase. D12's R2 technical gate must be resolved before implementing the R2 destination; it does not block planning or the local-copy path. Before P2: clock/timeout/reconnect policy. Before P4–P6: engine and content provenance. Before P7: tournament and battle pairings/scoring/ties/drop rules. D13 channels are sequenced as decided; Daily Chess clock/rules are required before that feature is implemented.
## P2 local progress

The transport-independent game-state reducer and local tests cover move order, clock arithmetic, increments, timeout boundaries, draws, resignation, abort and replay. P2 remains incomplete. Room persistence, online transport, challenge workflow and online UI are not integrated. Timeout mating-possibility adjudication remains incomplete for complex positions.

## P9 local progress

The play view now offers local bot matches with three heuristic levels, color choice, optional existing time controls, legal move validation, saved match history, and no rating writes. The bot is an independent `LocalBotEngine`; it is not Stockfish and its levels are not calibrated ratings. Daily Chess stores multiple games in browser localStorage, restores move sequences, exports FEN/PGN, and surfaces an in-app local turn notice. It does not provide online opponents, cross-account sync, server deadlines or email/push delivery. P2 and P5 remain open.

## P10 local progress

`AnalysisEngine` runs a self-developed alpha-beta prototype in a module Worker. The analysis view requests bounded automatic and manual searches per FEN, supports cancellation/restart, displays progress, up to five candidates, white/black-relative approximate scores and searched mate lines, and stores engine annotations separately from human comments. PGN `%eval` annotations round-trip. Bot levels can use bounded search budgets and retain the P9 legal heuristic fallback. This does **not** close the approved-engine requirement: no installed third-party engine with a verified permissive license was available, the project has no declared overall source license, and the prototype is not a professional-strength engine. Edge headless desktop and 390×844 mobile emulation passed; real-device and full browser-matrix acceptance remain open. P2 and P5 remain open.

## P11 local progress

The learning view contains five original German courses across foundations, tactics, strategy, endgames and openings, with beginner through expert levels and 13 lessons. Lessons combine explanations with board-based legal move tasks, multi-move lines, alternative solutions, staged hints, solution display, retries and a local wrong-task review queue. Course/lesson starts, completed steps, answer totals, last lesson and review completions persist in the existing versioned localStorage record; unknown IDs and malformed values are discarded. Edge desktop and 390×844 smartphone emulation covered course discovery/filtering, a board move, lesson completion, wrong-answer review and local progress. No remote endpoints or account sync were added. P2 and P5 remain open.
## P7 local progress

Local Swiss tournaments implement D10 points, Buchholz, Sonneborn–Berger and shared places. Byes are assigned automatically. Withdrawals preserve finished results, forfeit running games and void unstarted games. Legacy open games require a start-status decision. Local sequential Puzzle Battle practice is available.

Online tournaments, live battles, clubs, outage recovery and Arena scoring remain open. P2 and P5 remain dependencies. See technical-decisions.md for calculation and migration rules.

## P8 local progress

Browser-local presentation and accessibility preferences, per-category notice controls and a local notification list are implemented. Edge desktop and mobile emulation plus project regression suites passed. This does not certify WCAG 2.2 AA. Manual assistive-technology review and the full browser matrix remain outstanding. Account synchronization and remote notifications are not implemented.

## P16 local completion work

Implemented a version 1 `karo-local-backup` JSON archive for the allowlisted local match, daily chess, tournament, opening repertoire, learning, puzzle, preference, local notice and local profile stores. Export omits authentication data. Import validates format/version and supported data shapes, requires a browser confirmation, and restores only when none of the included keys already exist; collisions leave the whole import untouched. The notification view now reads the authenticated D1 inbox from `GET /api/v1/notifications`, distinguishes server rows from local notices, shows session/load/error/empty states, and marks a server notice read through an owner-scoped PATCH. WCAG work in this pass was limited to preserving existing visible focus and route heading focus plus adding labelled backup controls and live import/export status. Keyboard, focus and screen-reader behavior have not received a full manual audit; no WCAG conformance claim is made. P14 and P5 remain open.

## P17 audit status

The final local audit pass fixed route heading focus for the `openings` and `friends` aliases and added an assertion for that behavior. Unit/regression coverage is 88/88, Auth/D1 integration is 11/11, and Edge browser scenarios pass for the existing chess, local play, puzzle, learning, opening, analysis, settings and tournament flows at desktop and 390×844 mobile dimensions. See [final-project-status.md](final-project-status.md) for scope and exclusions. P14 online play and P5 complete social server integration are open; no production readiness is claimed.

Accessibility follow-up recorded: 88 unit/regression tests and 11 Auth/D1 integration tests passed; build passed. Edge selected-view checks passed at 1280×900 and 390×844. Keyboard move selection was exercised, alongside settings labels, font scaling, reduced motion and reflow. No new issues were found. Screenreader, manual contrast and exhaustive dynamic-state checks remain open. No WCAG conformance claim; P14 and P5 remain open.

P0 regression follow-up: the migration test now asserts migration `0008_game_projection_version.sql` and its `games.room_sequence` column while checking schema reproducibility. The worker smoke test now runs the main Worker under local Wrangler; importing `src/worker.mjs` directly in Node was invalid because its Durable Object module imports the runtime-only `cloudflare:workers` specifier. The local Wrangler runtime test passes. The Auth suite also passes in the local Wrangler runtime after its config, cache and log paths were directed to ignored project-local test folders; one production fail-closed check now runs through the Worker runtime instead of importing a Cloudflare-only module under Node. No permissions were elevated. Accessibility changes and criterion-level evidence are in [the WCAG test matrix](accessibility-test-matrix.md).
