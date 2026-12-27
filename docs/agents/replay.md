# Replay

Recording, playback, caching and ghosts.

## Starting points

redux-replays.js, replay-format.js, ghost-battle.js, docs/replays.md. Bare filenames refer to client/src/overlay.

Preserve older recordings. Compare official laps, times and finish. Playback must not grant progression.

## Verification

From client, run `node tools/test-ghost.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Replay journal in Anytype.

## Handoff at 4139b11

Check an imported replay and ghost on a second compatible installation.
