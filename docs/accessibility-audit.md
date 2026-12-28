# Accessibility audit (WCAG 2.2 AA)

Status reflects automated checks run in this workspace; it is not a conformance claim.

| Area | Status | Evidence / limitation |
|---|---|---|
| Keyboard navigation | Partly checked | Route links and destination heading focus are tested. Chess has keyboard move-from/move-to controls. Every dynamic module and dialog still needs a manual tab/operation pass. |
| Focus visibility/order | Partly checked | Global `:focus-visible` rule and route heading focus exist; browser test verifies each main route heading and skip link. Nested dialogs and dynamically inserted controls need manual review. |
| Semantic structure/headings | Partly checked | Main views use labelled sections and H1 headings. Automated tests cover route H1; all generated lesson/profile/analysis heading levels were not exhaustively audited. |
| Accessible names/labels | Partly checked | Existing browser check inspects visible route controls for names and settings labels. Dynamically rendered chessboard squares and every icon-only state need manual review. |
| Status/error announcements | Partly checked | Game status, move feedback, dashboard and settings statuses use live regions. Announcements across all task, import, auth and analysis states need manual screenreader validation. |
| Contrast/state distinction | Not fully verified | High contrast preference exists. No exhaustive computed contrast scan or manual palette/state review has been performed. |
| Reduced motion | Partly checked | User preference is applied and browser-tested; review all transitions and third-party board animations manually. |
| Chessboard keyboard use | Partly checked | Select-based move entry and board input tests exist. No complete keyboard-only/screenreader game was performed. |
| Dialogs/menus/notices/errors | Partly checked | Native confirmation is used for destructive restore/delete-all; notice actions have statuses. Native dialog announcement, focus return and all error paths need manual verification. |
| Responsive layout | Automated spot checks passed | Edge desktop 1280×900 and mobile emulation 390×844 cover selected views and reflow, not every content/state combination. |

## Manual checklist (required before claiming WCAG 2.2 AA)

### Keyboard

- [ ] With mouse unavailable, reach and operate every route, menu, form, filter, notification action, import/export action, lesson, puzzle and analysis control.
- [ ] Confirm Tab/Shift+Tab order follows visual/task order; no keyboard traps; Escape and focus return work for every dialog/menu.
- [ ] Play a full local game using only keyboard, including selecting source/destination, promotion, undo and board orientation. Verify errors and legal destinations are understandable.
- [ ] Confirm focus remains visible at 200% zoom and high contrast on all interactive states.

### Screenreader

- [ ] Test NVDA with Edge/Firefox and VoiceOver with Safari where available; record versions and platform.
- [ ] Verify landmark and heading navigation on all routes, including generated lesson, profile, opening, analysis and settings content.
- [ ] Verify every chess square exposes coordinate, piece/empty state, selection, legal-move/result feedback; complete moves and promotion without relying on visual markers.
- [ ] Verify live status is announced once and in useful order for moves, errors, save/import, analysis progress, notification updates and auth actions.
- [ ] Verify form labels, required/invalid states, confirmation dialogs and focus restoration.

### Contrast and visual states

- [ ] Measure normal and high-contrast text, muted text, buttons, focus rings, board squares/pieces, markers, links and disabled/error/success states against WCAG AA ratios.
- [ ] Confirm state is not conveyed by color alone (selected square, check, legal move, unread, errors, active navigation).
- [ ] Check 200% text zoom, 400% reflow, forced-colors mode, reduced motion and mobile portrait/landscape without clipped controls or horizontal page scroll.
- [ ] Record tool, browser, viewport, screenshots/results, failures and follow-up fixes; do not mark complete until resolved and retested.

## Automated coverage run (latest recorded run)

- Unit/regression: **88 passed, 0 failed**.
- Auth/D1 integration: **11 passed, 0 failed**.
- Build: passed.
- Edge desktop **1280×900** and mobile emulation **390×844**: selected views passed, including chess, local play, puzzles, learning/openings, analysis, profile history, tournaments and settings.
- Keyboard move selection on the chessboard was exercised. Settings labels, font scaling, reduced-motion preference and reflow were checked.
- No new issues were found in that run.

These are automated/ scripted checks and selected interaction checks only. They do not establish that every dynamic state or view was manually audited. Screenreader testing remains open. Manual contrast measurements remain open. No WCAG 2.2 AA conformance claim is made.
