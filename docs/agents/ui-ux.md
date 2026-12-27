# UI/UX

Menu navigation, motion, HUD and accessibility.

## Starting points

redux-menu.js, redux-menu.css, redux-panels.js. Bare filenames refer to client/src/overlay.

Preserve keyboard, touch and controller parity. Check focus, reduced motion and back navigation.

## Verification

From client, run `node tools/test-ui-performance.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the UI/UX journal in Anytype.

## Handoff at 4139b11

Exit opens directly. Verify navigation on Android and check the title transition after switching cabinets.
