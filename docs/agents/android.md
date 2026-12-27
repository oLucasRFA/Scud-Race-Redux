# Android

WebView, touch controls, APK compatibility and performance.

## Starting points

client/android, client/scripts/build-android.js. Bare filenames refer to client/src/overlay.

Rebuild assets before bundle tests. Distinguish packaging from hardware validation. Preserve the signing identity.

## Verification

From client, run `node tools/test-android-bundle.js` as a baseline. Run `node scripts/build-android.js` first. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Android journal in Anytype.

## Handoff at 4139b11

Test ROM selection, touch input, sound, replays and recovery on a phone.
