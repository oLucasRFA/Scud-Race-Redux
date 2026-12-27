# Multiplayer

Split screen, multiple displays, LAN and online sessions.

## Starting points

split-ui.js, split-lobby.js, split-race.js, split-studio.js. Bare filenames refer to client/src/overlay.

Preserve shared pause, P1 audio and per-driver isolation. Distinguish simulated controllers from physical devices.

## Verification

From client, run `node tools/test-split.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Multiplayer journal in Anytype.

## Handoff at 4139b11

Repeat three- and four-player races including spectator and results. Finish an online and a LAN race between devices.
