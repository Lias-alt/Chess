# Final project status

Audit date: 2026-12-28 (local workspace only)

## Implemented and locally verified

- Chess rules and board interactions, local matches, bot levels, daily chess, puzzles, lessons, opening catalog/repertoire, analysis, PGN/FEN flows, local profiles/history, local preferences and notices, local tournaments, and the dashboard have working implementations with unit, regression, or browser coverage. Coverage depth differs by module; see actual test counts below.
- Local backup v1 exports an allowlisted set of browser-local stores and excludes authentication/session data. Import checks the format/version and supported data shapes, verifies saved chess positions and daily move lines, asks before restore, and refuses all writes when any included key already exists.
- Authenticated friendship notifications are available from the local Better Auth + D1 Worker. Listing, one-item read/delete, read-all, and delete-all are scoped to the current session user; all writes pass the existing Origin check. The UI distinguishes server notices from local notices and reports action failures.
- P5 two-/three-account Auth/D1 regression now explicitly verifies profile persistence via a subsequent authenticated `/api/v1/me` read, each account’s own profile, reciprocal friend visibility after acceptance, and disappearance from both friend lists after blocking.
- Navigation transitions focus the destination heading, including the direct `openings` and `friends` aliases. The P17 regression test asserts this.

## Partial features

- P3/P5 social functionality has invite-only local Auth/D1 profile, friendship, block and some notification APIs, with integration tests. It does not provide complete profile controls, full notification management, synchronized presence, shared activity, or all account lifecycle capabilities. No public directory is intended.
- Accessibility includes visible keyboard focus, destination heading focus, labels/live status for backup actions, and user settings for contrast and reduced motion. This is not a full keyboard, screenreader, contrast or WCAG 2.2 AA audit.
- The local backup is not a server database backup and does not provide cloud sync or merge. Restores require the included keys to be absent.
- Engine analysis is the project’s local search implementation with approximate scores, not a verified professional-strength engine.

## Open or blocked

- **P14: technically implemented & locally tested (Node.js), NOT runtime/staging/production verified.** See `docs/p14-online-chess.md`. Authenticated Worker routes, `GameRoomObject`/`GameRoomCore`, `PresenceObject`/`PresenceCore`, D1 migration `0011_online_challenges.sql`, D1 projection, and Play/Friends UI are implemented and passed local Node.js integration tests (using a synthetic session map + `RawServerWebSocket` + `node:sqlite`). However, the local `@cloudflare/workerd-linux-64` binary crashes with `SIGILL` on this container CPU, so `wrangler dev --local`, real Better Auth end-to-end WebSocket sessions in `workerd`, two-browser acceptance tests, staging deployment, and production readiness remain **open / unverified**.
- **P5: open/partial.** Complete social server integration and synchronized social activity are not present. Existing protected API pieces do not establish overall completion.
- Live tournaments/battles and production operations remain open as documented in the roadmap.
- Production deployment, remote D1 migration, security review, real-device verification, and scheduled encrypted database backup/restore have not been performed.

## Security status

The local Auth/D1 integration suite exercises Better Auth sessions, invite constraints, role checks, profile visibility, friendship transitions, blocks, and notification ownership. The P16 notification endpoints require Better Auth and scope data mutations by the authenticated user. P14 endpoints enforce Origin validation, Better Auth session checks, participant ownership, server-side color assignment, message size/rate limits, sequence checks, and `try/catch` cleanup on failed room initialization (see `docs/p14-online-chess.md` for known limits such as in-memory rate/dedup reset on DO hibernation, missing unique constraint for concurrent pending challenge creation, and `userLabel()` visibility masking). Backup imports do not accept unknown keys or overwrite existing local data. These are local test results, not a penetration test or production configuration review. No production Cloudflare resources or deployments were used.

## Executed tests

### Executed in this container (2026-12-28)
- `node --check` on P14 modules (`src/online-api.mjs`, `src/online-ui.mjs`, `src/online-protocol.mjs`, `src/game-room-core.mjs`, `src/game-room-object.mjs`, `src/presence-core.mjs`, `src/presence-object.mjs`, `src/worker.mjs`): **passed**.
- `node --test verification/online/*.test.mjs`: **23 passed, 0 failed** (includes two-player HTTP/RFC-6455 WebSocket integration test against `handleOnlineApi`, `GameRoomCore`, `PresenceCore`, and `node:sqlite` with all 11 migrations; uses a synthetic test session cookie map instead of Better Auth's D1 `getSession()` flow).
- Regression suites (`chess`, `analysis`, `learning`, `openings`, `preferences`, `profile`, `puzzles`, `tournaments`, `local-play`): **66 passed, 0 failed**.
- `node --test --test-name-pattern="migrations|constraints|relationships" verification/p0/database.test.mjs`: **3 passed, 0 failed**.
- Earlier historical workspace runs (before this container import) also recorded `node --test verification/*/*.test.mjs` (**88 passed, 0 failed**), `npm run test:auth` (**11 passed, 0 failed**), and Edge headless checks at **1280×900** and **390×844** for non-P14 views.

### Blocked / prepared only (not executed in this container)
- `verification/online/runtime/check.mjs`, `wrangler dev --local`, and the `workerd` subtest in `verification/p0/database.test.mjs`: **blocked** (`workerd` `SIGILL / Illegal instruction` on container CPU).
- Real Better Auth + two-browser staging/runtime verification against Cloudflare Workers/DO/D1: **not executed**.
- `verification/p0/auth-ui.test.mjs` and `verification/p0/navigation.test.mjs`: **not executable** (missing `verification/board/node_modules/jsdom`).

Firefox, Safari, physical mobile devices, assistive technologies, performance profiling on constrained hardware, and production-origin integration were not tested.

## Production prerequisites

Before a production launch, execute the P14 `workerd` and staging test plan in `docs/p14-online-chess.md` (Worker startup, DO registration, two separate authenticated browsers, moves, clock sync, reconnect, D1 persistence, stranger rejection, live presence); finish and review P5 requirements; run a full WCAG/assistive-technology audit; review production security configuration and privacy retention; test migrations (`0001..0011`, DO `v1-game-rooms` → `v2-presence`) and restore procedures against a non-production deployment; establish independent encrypted D1 backups and recovery-key handling; and verify supported browsers/devices and operational monitoring. This project is not represented as production-ready.
