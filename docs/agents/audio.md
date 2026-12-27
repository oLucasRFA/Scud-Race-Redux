# Audio

Music, sound effects and mixing.

## Starting points

client/src/menu-patch.js, redux.js. Bare filenames refer to client/src/overlay.

Keep the theme out of gameplay and attract mode. Check resume position, mute and volume.

## Verification

From client, run `node tools/test-engine-patch.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Audio journal in Anytype.

## Handoff at 4139b11

Listen through the complete loop on Windows and Android. The synthetic continuity check alone is insufficient.
