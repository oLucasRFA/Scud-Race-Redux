# Engine

WebGPU, WebAssembly, frame pacing and memory mapping.

## Starting points

client/src/engine-patch.js, docs/memory-mapping.md. Bare filenames refer to client/src/overlay.

Keep engine patches compatible with the pinned game revision. Coordinate shader changes with GT Studio.

## Verification

From client, run `node tools/test-engine-patch.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Engine journal in Anytype.

## Handoff at 4139b11

Map official times beyond six laps. Compare frame times and audio dropouts under four-player load.
