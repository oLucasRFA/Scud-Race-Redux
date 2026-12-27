# Profiles

Local profiles, storage, backups and migrations.

## Starting points

redux-profiles.js, race-profiles.js, client/src/storage-manager.js. Bare filenames refer to client/src/overlay.

Use disposable profiles for tests. Preserve existing saves and avoid merging populated destinations.

## Verification

From client, run `node tools/test-storage-manager.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Profiles journal in Anytype.

## Handoff at 4139b11

fad6d8b moved Windows data to Scud Race Redux/Game Data. Check import and recovery on a packaged build.
