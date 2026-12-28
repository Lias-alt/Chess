# Design system and accessibility requirements

Planning requirements for the platform's independent visual identity. D15 makes WCAG 2.2 AA the binding design, development and acceptance target. The local settings flow adds keyboard-operable labeled controls, visible focus, scalable text, high contrast and reduced motion. Current checks do not certify WCAG conformance. Use the [W3C WCAG 2.2 Recommendation](https://www.w3.org/TR/WCAG22/) as the normative reference.

P8 accessibility evidence and remaining manual checks are tracked in [the WCAG 2.2 test matrix](accessibility-test-matrix.md). The shared shell now includes a keyboard-visible skip link, route changes move focus to the new page heading, headings retain a visible focus ring, and local notification changes announce status and restore focus. The interactive chessboard is exposed as a named group and has a non-drag keyboard move form. These changes improve access; they do not establish full WCAG conformance.

## Browser and device support

- Support current versions of Chrome, Edge, Firefox and Safari on desktop and mobile browsers.
- Do not add targeted support for obsolete browsers where doing so creates disproportionate work. Document any specific unsupported browser limitation if it affects users.
- Design and test responsive layouts at narrow mobile, tablet and desktop widths, including portrait/landscape, 200% zoom and reflow.

## Visual system

- Define original color, typography, spacing, sizing, border, elevation and motion tokens. Do not copy Chess.com branding, logos or proprietary assets.
- Do not communicate game state, selection, legality, errors, rating or results by color alone. Pair color with text, shape, icon or another perceivable cue.
- Verify text contrast against its actual background: at least 4.5:1 for normal text and 3:1 for large text. Verify non-text UI information and state indicators against adjacent colors at the applicable WCAG 2.2 AA thresholds.
- Keep focus indicators visible against each surface and ensure focused controls are not obscured by sticky headers, panels or overlays.
- Honor the operating-system reduced-motion preference. Avoid essential information depending on animation; provide a static or reduced alternative for transitions and board effects.

## Interaction requirements

- Every action available by pointer or touch must have a complete keyboard path, including menus, board squares/moves, dialogs, game controls, puzzles and settings. Do not create keyboard traps; keep logical focus order and return focus when a dialog closes.
- Use semantic headings, landmarks, labels, buttons and links. Provide accessible names and instructions for icon-only controls and status indicators.
- Forms must expose labels, required/optional state, validation errors and success feedback to assistive technology. Associate field errors with their fields and move or announce focus appropriately after submission.
- Dialogs must expose a name and purpose, manage focus while open, support keyboard dismissal when appropriate, and return focus to the invoking control.
- Navigation must have clear landmarks, current-page state and predictable focus behavior on route changes.
- Live game and puzzle updates must be perceivable without flooding screen readers. Announce meaningful moves, turn changes, check/end state and clock warnings through appropriately prioritized status messages; keep the board's interactive squares understandable by keyboard and screen reader.
- Touch controls and targets must meet the WCAG 2.2 AA target-size/spacing requirements. Provide alternatives where a chess interaction relies on dragging or precise pointer movement.

## Accessibility acceptance and test evidence

Every phase must include accessibility checks for new or changed components. P8 runs the full regression pass:

1. Automated accessibility scans on representative routes and component states. Automated scans are supporting evidence, not proof of conformance.
2. Manual keyboard-only review of navigation, sign-in, game board, puzzles, dialogs, forms and settings; verify visible focus, focus order, no traps and usable alternatives to drag interactions.
3. Manual screen-reader checks for names, roles, values, instructions, validation and live game/puzzle status on supported desktop/mobile browser combinations.
4. Contrast and non-color state checks, reduced-motion checks, zoom/reflow, responsive touch target and orientation checks.
5. Record browser/device, assistive technology, tested route/state, findings and resolved exceptions. A phase cannot claim WCAG 2.2 AA conformance based only on automated scans.

## Open design work

Exact palette, typefaces, board/piece appearance, focus-ring styling, sound/animation preferences and the specific browser/assistive-technology test matrix are design decisions for later design work. They must satisfy these requirements and retain the platform's own identity.
