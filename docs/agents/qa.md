# QA

Independent regression testing and release evidence.

## Starting points

client/tools, docs/playing.md, docs/building.md. Bare filenames refer to client/src/overlay.

Review independently. Report reproduction steps, expected and observed behavior and severity. Avoid product edits.

## Verification

From client, run `node tools/test-game.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the QA journal in Anytype.

## Handoff at 4139b11

Verify Windows storage migration with disposable data. Test Android hardware, loop continuity and replay portability.
