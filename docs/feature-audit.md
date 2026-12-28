# Feature and specification audit

## P17 final local verification

Final executable evidence is recorded in [final-project-status.md](final-project-status.md). The route focus defect for the direct `openings` and `friends` aliases was fixed and regression-tested. Local rules, bots, daily games, puzzles, learning, openings, analysis, profile/local history, settings, tournaments, and authenticated social flows have automated coverage of varying depth. Presence of a route or UI is not evidence that P14 or the remaining P5 server capabilities are implemented. They remain open.

Latest accessibility verification recorded: 88 unit/regression and 11 Auth/D1 tests passed; build passed; Edge selected views passed at desktop 1280×900 and mobile 390×844, including keyboard chess move selection and settings/reflow checks. Screenreader and manual contrast checks remain unperformed, and not all dynamic states were manually reviewed. This is not a WCAG 2.2 AA conformance determination. P14 and P5 remain open.

## P16 implementation update

Local data has a versioned downloadable backup and a validated, collision-safe restore path. Authenticated friendship notices are exposed by the existing Better Auth + D1 Worker through a session-protected owner-scoped inbox. Single and bulk read/delete actions are supported. Push delivery and WCAG certification are not present. P14 and P5 remain open.

Audit of [platform-spec.md](../platform-spec.md), including F01–F25 and sections 12–16. It checks consistency and engineering gaps, not Chess.com internals. REA could capture a public support article, but the main product site returned a Cloudflare security verification page; no protection was bypassed.

## Highest-priority findings

1. **GPL choice is resolved, external engine choice is not.** Owner chose to avoid GPL. Chessground/chessops/Stockfish are therefore rejected. A project-authored Worker search is now available as a labeled interim provider, with a legal bot fallback; it does not close the requirement for a verified permissively licensed production engine under F06/F13.
2. **D1 and Durable Objects do not share an atomic transaction.** Game result, rating, archive and notification can diverge on partial failure. Use a room-owned terminal event, D1 idempotent projection, outbox and reconciler; test crash boundaries.
3. **Live game semantics were underspecified.** Client clocks/moves cannot be authoritative. Exact-timeout boundary, disconnect grace, stale command handling, two-player races and DO recovery need one deterministic state machine.
4. **Tournament coordination was too vague.** A per-round DO is not enough to define event lifecycle and global pairings. Use a tournament coordinator, versioned round/pairing writes and one DO per actual game.
5. **Matchmaking had no concurrency protocol.** A unique ticket does not ensure two concurrent matchers create one room. Add atomic ticket claim, expiry, cancellation serialization and idempotent game creation.
6. **Privacy lacked enforceable policy.** Specify visibility per resource, deletion/retention, admin access, presence and message rules. Apply policy on every endpoint and reconnect, not only UI.
7. **Private use does not remove every risk.** Invite leakage, account takeover, accidental game/message disclosure, misuse between friends, rating manipulation, quotas and backup loss all remain material.
8. **Content rights were missing.** Puzzle, lesson, opening and master-game corpora need documented source and license before ingestion. A large explorer corpus is not assumed.
9. **Free-tier limits are failure boundaries.** Usage exhaustion may block APIs/DO starts. Free tier is a cost target, not uptime guarantee.
10. **Effort has low-medium confidence** until license/auth/content/tournament decisions and a DO/D1 integration spike are resolved.

## Feature-by-feature audit

| F-ID | Status | Gaps / audit requirements |
|---|---|---|
| F01 Identity | Partial | Invite lifecycle, auth-owned schema, reset/revocation, deletion, brute-force limits. |
| F02 Profile | Partial | Visibility DTO, avatar policy, username rename and presence privacy. |
| F03 Home | Underdefined | Aggregation tolerates partial module failures; no bypass of resource authorization. |
| F04 Settings | Partial | Versioned schema, allowlisted values and accessible defaults. |
| F05 Board | Partial | D01 rejects Chessground; D05 enables standard chess first and requires isolated/versioned rulesets. Validate a permissive board candidate for promotion/input parity, keyboard, touch and reduced motion. |
| F06 Local play | Partial | Bot strength/hints/takeback and non-rated classification. |
| F07 Live room | Highest risk | Clock state machine, serialized actions, reconnect, event replay, terminal projection. |
| F08 Matchmaking | Partial | Small-pool waiting state, claim/cancel race, one active ticket and rated eligibility. |
| F09 Ratings | Partial | Model, provisional period, pool keys, abort corrections, audit and tiny-sample context. |
| F10 History/review | Partial | Scoring labels, reproducibility, share privacy, job caps and cancellation. |
| F11 Social | Partial | Pair uniqueness, block precedence, request limits, visibility, disabled account behavior. |
| F12 Messaging | Incomplete | Conversation membership, report/mute, retention, payload bounds and retry-safe outbox. |
| F13 Analysis | Partial | D01 rejects Stockfish/chessops; find permissive engine/rules implementation; variation persistence, position validation and compute bounds remain. |
| F14 Puzzles | Partial | Provenance, alternate lines, hint policy, daily rollover and separate rating pool. |
| F15 Rush | Partial | Server score/deadline, interrupted run, best-score ties and rollover. |
| F16 Battle | High risk | Seed/puzzle assignment, direct challenge, timeout, tie/disconnect and result idempotency. |
| F17 Learning | Partial | Authoring/versioning, prerequisites, migration and content provenance. |
| F18 Openings | Partial | Transpositions, aliases, line tree, private repertoire, spaced recall policy and source. |
| F19 Explorer | Major source gap | D14: remains in scope after the curated F18 repertoire; dataset not selected. Do not imply a large corpus exists or automatically aggregate private games. |
| F20 Tournaments | High risk | Swiss/Arena pairing, byes, withdrawals, ties, late joins, pause/recovery and event coordinator. |
| F21 Clubs | Partial | Role hierarchy, invites, private posts, last-owner rule and audit. |
| F22 Challenges | Partial | Player vs club scope, expiry, accept race and distinction from queue tickets. |
| F23 Achievements | Underdefined | Rule versions, retroactive grants, privacy, idempotency and timezone. |
| F24 Admin/ops | Partial | Least privilege, reports, audit, backup restore, disable and runbooks. |
| F25 Responsive/a11y | Target decided; still needs implementation and verification | D15 makes WCAG 2.2 AA binding. Test current Chrome, Edge, Firefox and Safari on desktop/mobile; include keyboard, focus, contrast, screen readers, reduced motion, forms/dialogs/navigation and responsive layouts. |

## Dependency corrections

- **D09:** server receive timestamp, no lag grace, clock continues while disconnected, and strict-before deadline rule are decided. Injected-clock tests cover before/equal/after deadline and serialized move/timeout/resignation sequencing.
- **D10:** Swiss standings, automatic byes and withdrawals are decided and implemented locally. Live Battle settings, outage handling and Arena scoring remain open. See technical-decisions.md.
- **P12:** F18 now has eight original, legally replayable opening entries, a local board explorer, FEN/PGN exchange, locally persisted repertoire collections and variants, and accepted-move practice. This is a curated sample, not the F19 statistical corpus; no opening frequencies or outcome rates are available or displayed.
- **P13:** authenticated profile and social flows use the existing Better Auth session, D1 tables and exact-Origin mutation guard. Separate browser-local profiles remain device-only. Search and foreign profile access apply group visibility, active status and bilateral block checks; requests use an unordered pending-pair constraint and compare-and-swap transitions. Online challenges, presence and private game-history disclosure are not simulated.
- **P15:** unified desktop/mobile navigation now exposes all nine implemented destinations, including direct Eröffnungen and Freunde routes. The home dashboard reads actual local match, lesson/review, puzzle and repertoire storage and requests server friendship counts only through the authenticated social API. Opening PGN now enters the existing analysis handoff. No placeholder online-play path was added; P14 and P5 remain open.

- F12 messaging does not depend on F14 puzzles. Notification delivery is a generic outbox consumer of events from all modules.
- F03 home consumes F08 and other features; no service should depend on the home page.
- F10/F13 cycle is broken: game storage/replay is foundational; self-analysis consumes it; review is an analysis consumer.
- F17 lessons need board/rules/progress, not the puzzle service. A lesson may embed a puzzle step.
- F18 opening catalog/repertoire can exist without F17. Opening practice can optionally be embedded in lessons.
- D14 keeps F19 in the roadmap behind a suitable, sufficiently licensed dataset; private games are not automatically used for shared opening statistics.
- F16 battle shares room transport/state patterns with F07 but must not share human game rating pool.
- F20 tournament event coordinator serializes rounds/pairings; each game remains an independently authoritative game room.
- F09 applies once to finalized rated games; F15 rush personal bests and F16 battle rating are separate pools or scoring systems.
- **D06:** custom time controls are base 30–10,800 seconds and increment 0–60 seconds; store immutable versioned configs and validate on server. Custom controls start Casual; D07 still decides rating pools and exact preset catalog.
- **D07:** Glicko-2 and four separate pools are decided. Remaining implementation configuration: provisional threshold, rating period/inactivity rule constants, and exact preset catalog. Test wins, losses, draws, inactive players, casual/bot/aborted exclusions, and duplicate finalization.

## Testing holes to close

P10 adds Worker-client/search unit coverage and PGN evaluation round trips. Edge headless desktop and smartphone emulation passed for board input, analysis output and bot replies. Real-device/full-browser-matrix acceptance and a verified permissive production-engine license remain open. The local search scores are approximate and its move quality is not calibrated.

P11 adds an original five-course learning library with 13 lessons, interactive chess.js-validated exercises, alternative solution paths, hint/retry/solution flows, a local review queue and reload-safe course progress. Unit validation confirms each authored move line is legal. Edge desktop and smartphone emulation covered the course filter, direct board input and repetition flow. Curriculum expansion and real-device accessibility review remain ongoing product work; no unlicensed course material was used.

P12 adds eight original opening entries (Italian, Spanish, Sicilian, French, Caro-Kann, Queen's Gambit, English and King's Indian), with 10 curated sample lines and ECO labels. The shared chess.js adapter validates each line. Users can explore positions, browse legal continuations, import/export PGN and FEN, manage local white/black collections, edit/delete variants, and practice stored lines with alternatives, hints and retries. Local storage is schema-sanitized. No external opening data or third-party licenses were used. Frequency statistics remain unavailable; the broad corpus-backed F19 explorer and transposition aggregation stay out of scope until the D14 licensing/data gate is met. Node tests and Edge desktop/mobile emulation passed for the opening flow.

P13 adds server profile editing (display name, allowlisted avatar, bio, group/private visibility, opt-in presence preference and preferred modes), server-derived human game totals and existing rating-pool values, plus invited-user search, profile viewing, incoming/outgoing requests, accept/decline/cancel, friend removal and block/unblock. D1 cascade deletion removes social links with an account. Recent opponents come only from completed human games in D1; foreign aggregate totals include only group-shared games. No live game service is wired. Mutations require an active Better Auth session and exact Origin. Local profile cards and local PGN-import statistics remain separately labeled and never change server ratings.

P9 local bots and Daily Chess are implemented with heuristic bot levels and browser-local game storage. Bot strength is uncalibrated; local notification means an in-app notice when the saved game is opened/refreshed, not background or remote delivery. P2 and P5 remain open.

Cross-user object access; invite reuse; friendship/block transitions; account deletion with opponent game archive; reconnect after DO hibernation/restart; move/resign/draw/timeout race; duplicate rating projection; tournament pairing repeat; battle both-finish race; lesson content version migration; puzzle alternate solution; timezone rollover; backup restore; D1 quota exhaustion; R2 signed URL expiry; engine job resource cap; screen reader move announcements.

## Research confidence and unknowns

Public help supports broad claims for game start/time controls, bots, friend requests, analysis controls, puzzles/Rush/Battle, lessons/openings, tournament/club concepts, settings and notifications. It does not expose internals, complete UI, rating algorithms, pairing implementation or all edge rules. This plan specifies an independent product, not an asserted copy of those unknown details.

## Readiness blockers

## P0 vs later feature blockers (local reassessment)

**True P0 gates before foundations are coded:**

- D01: no specific board/rules dependencies are approved. Do a source/license/transitive-dependency review and compatibility spike before adding packages. The permissive engine question blocks bot/engine-analysis slices in P1/P4, not the whole P0 foundation.
- D02: Better Auth + D1 is selected but has not been runtime-verified in this workspace. Before production auth code, confirm Worker compatibility, schema/migrations, cookie/session behavior, revocation, per-client IP rate limits and invite-only registration. A local isolated spike can be prepared without production resources; no runtime result is evidenced in this repo yet.
- P0 operational details: define the local backup procedure/key recovery and minimum invite/admin recovery behavior before relying on them. D12's R2 feasibility blocks only R2 destination implementation; it is not a P0 gate.

**Later feature blockers:**

- Remaining live Battle and online tournament decisions block those feature implementations (P5/P7), not P0.
- D06 exact preset catalog and rated/casual eligibility details block time-control/rated-game implementation in P2; D07 provisional thresholds/period constants block rating implementation in P3. Neither blocks P0 foundations.
- D12 R2 technical gate blocks only R2 implementation. Local backup details are a P0 operations planning item, not a requirement to activate R2.
- D01 permissive chess engine blocks engine-backed bot/analysis work, not the whole P0 phase. Board/rules candidate validation is a P1 gate.

The exact P0 sequence and acceptance checks are in [implementation-roadmap.md](implementation-roadmap.md). This reassessment uses only local project documents; no new compatibility or license verification was performed.

