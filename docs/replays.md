# Scud Race Replays

Choose **Replays** in the main menu to browse races on this device. Recordings are shared across local profiles and sorted by date. Each entry shows the driver's profile name, course, car, transmission, direction, result and duration. Filters cover finished runs, Time Lap, Archipelago, Multi Player and incomplete runs.

## Where to find a race

| Platform | Location |
|---|---|
| Windows portable | **Scud Race Replays** beside the launched `.exe`. Keep this folder when moving the game. |
| Android | Select a writable folder in the Android system picker. Use **Choose folder** in Replays to change it. Changing folders leaves the old files in place. |
| Browser test build | The current site's IndexedDB. Export a copy before clearing site data. |

If you cancel the picker, lose folder access or the installation directory is read-only, the client tries to keep a local copy. Open the library after restoring write access to retry saving it. You can also use **Export**. Pending local files may be lost if you clear app data or uninstall. Only grant access to a folder intended for replays.

The game saves a race after the finish settles, on Time Up, or when leaving a running race through **Exit to Menu**. Leaving a selector creates no file. **Retired** and **Time up** identify incomplete runs. Demonstrations and playback never create recordings. Force-closing the app can lose a race still in progress.

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Browse races | Up / Down | D-pad up / down | Tap a row |
| Choose an action | Left / Right | D-pad left / right | Tap the action |
| Play or confirm | Enter | A / Cross | Play or confirm |
| Cycle filters | F | Y / Triangle | Filter above the list |
| Pause or resume | Space / Enter | A / Cross / Start | Pause / Resume |
| Seek by ten seconds | Left / Right | D-pad left / right | −10s or +10s |
| Restart | Up | D-pad up | Restart |
| Return | Esc | B / Circle | Library, Back or Android Back |

Tap the picture to reveal the controls and drag the timeline for a specific moment. The viewer simulates the original race from the beginning, so rewinding or restarting may take a few seconds. Sound is muted during seeking. Playback uses a disposable cabinet. It leaves the local garage, cabinet scores, race history and Archipelago checks alone.

## Share a race

1. Select the recording and choose **Export**. You can also copy a `.srr` file directly from the replay folder.
2. The recipient needs their own compatible ROM and Redux client. Choose **Import .srr** or copy the file into the selected folder and reopen the library.
3. Confirm the driver and circuit, then choose **Play**. The original camera inputs and paint are replayed automatically.

**Delete** asks for confirmation and removes the selected file from its actual location. Export a copy first if you want to keep it. A repeated import selects the existing recording. Invalid, oversized and incompatible files are skipped.

## Format and limits

An SRR1 file stores the engine revision, rules, stable car and course IDs, finish data, validated paint code, profile display name and date. The command stream counts simulation fields, including the start of the cabinet session needed to reproduce the current race. It includes gameplay button and pedal values. Linked races also contain compressed cabinet data consumed by the game. Archipelago timeouts triggered by DeathLink can be reproduced offline. The file includes no ROM, cabinet memory dump, passwords or chat. Share only replays whose driver name you are comfortable making public.

The viewer checks a SHA-256 digest for accidental damage and compares game state at checkpoints. If playback drifts, it stops and reports the mismatch. The digest does not certify a competitive result. Official race and lap times are displayed when the arcade clock and splits agree. Otherwise the viewer shows playback duration.

The limits are 8 MiB per file, 216,000 simulation fields per cabinet session (about an hour), and a 32 MiB buffer for linked race data. Start a fresh cabinet session for extended play. Very long races or large linked grids may hit the recording limits. Ghost Battle is a separate roadmap item.

## Tests for contributors

From `client`, run `npm run test:replays` for file, timing, linked data and portable folder checks. The integration tests need Playwright, a WebGPU-capable Chromium build, the local game server with cross-origin isolation and your own ROM. Set `SCUDAP_PORT` for the server and `CHROMIUM_PATH` to override the browser.

```sh
node tools/test-replay-rom.js /path/to/scudp.zip
node tools/test-replay-link-rom.js /path/to/scudp.zip
```

The first test drives through the arcade, saves, deletes, imports and plays a race. Use `SCUDAP_TIMELAP=1` for Time Lap, `SCUDAP_REPLAY_MODE=ap` for the separate offline Archipelago cabinet or `SCUDAP_MOCK_SAF=1` to test the Android bridge protocol. The second connects two local engines without a public room, then loads a single offline viewer. The tests skip most GPU draws to keep software rendering practical. Native folder picking and permission persistence still need device testing.
