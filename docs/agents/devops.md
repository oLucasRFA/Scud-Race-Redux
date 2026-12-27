# DevOps

Packaging, CI, release checks and changelogs.

## Starting points

docs/building.md, .github/workflows, client/package.json. Bare filenames refer to client/src/overlay.

Keep workflows manual. Prepare hashes and checks for the director. Never publish independently.

## Verification

From client, run `node tools/test-electron.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the DevOps journal in Anytype.

## Handoff at 4139b11

The last release predates the storage and wheel changes. Verify both packages before any authorized replacement.
