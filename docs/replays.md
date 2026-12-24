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

### File names and session cache

New recordings and exports use the course, car, profile, local date and time, and a short identifier. For example, `Beginner (Day) - Porsche 911 GT2 - Player 1 - 2026-12-23 20-40-19 - 1c7c87822174.srr`. Opening the library also updates the old automatic `SRR-<hash>.srr` names when possible. Custom names stay unchanged. The file name and recording both contain the driver's profile name.

**Replay file** is the size of the saved `.srr`. Each recording has an 8 MiB file limit, below 20 MB. The app no longer writes a separate playback index to disk. On upgrade, it removes the old disposable `scud-replay-cache` database. This leaves the recordings, ROM and cabinet saves in place.

**Cached** shows the approximate size of the compressed index in RAM. The game builds this index as you drive. It keeps each picture independently accessible, stores only referenced model pages and preserves the original vertex bits and stereo samples. The index can still take hundreds of MiB. The displayed size excludes working buffers, object overhead and GPU memory.

Opening a cached race skips cabinet simulation. The app transfers indexes in memory across internal menu reloads. Closing the app releases them. The session keeps up to 768 MiB of packed data for completed races and evicts the least recently used first. Deleting a race clears its index. An oversized index, an interrupted transfer or a device without service worker support can also leave a race uncached.

**Prepare on play** means the game needs to rebuild and verify the index from the recording once. This can take about as long as the race itself. Subsequent opens can reuse the result during the same session.

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Browse races | Up / Down | D-pad up / down | Tap a row |
| Choose an action | Left / Right | D-pad left / right | Tap the action |
| Play or confirm | Enter | A / Cross | Play or confirm |
| Cycle filters | F | Y / Triangle | Filter above the list |
| Play or pause | Space / Enter | A / Cross / Start | Centre button |
| Step back or forward 1 frame | Comma / Period | LB / RB | ◀ 1 / 1 ▶ |
| Step back or forward 5 frames | [ / ] | LT / RT | ◀◀ 5 / 5 ▶▶ |
| Seek by ten seconds | Left / Right | D-pad left / right | Drag the timeline |
| Go to the start | Up | D-pad up | Drag to the start |
| Cycle views | C | X / Square | Camera name |
| Toggle free camera | F | Y / Triangle | Freecam |
| Hide or show controls | H | Back / Share | Hide UI / tap the picture |
| Return | Esc | B / Circle | Library or Android Back |

Hold a step control to take over the playhead. Release it to continue playing if the replay was running, or stay on the selected frame if it was paused. Each frame on the counter represents one simulation field, including any repeated arcade pictures. The centre button shows two bars during playback and a triangle while paused. At the finish you can step back or press Play to watch again. Hiding the viewer leaves the game's own graphics intact.

**Camera** cycles through Recorded, Close, Far, Bumper and Cockpit. Freecam starts from the selected view. Drag to look, use WASD to move, Q / E for height, the mouse wheel to move forward or back and R to reset. On a gamepad, move with the left stick and look with the right. On touchscreens drag the left half to move and the right half to look. Hold a second finger down and drag the first for height. The camera works while paused. Freecam draws both sides of the submitted models and ignores the original camera’s clipping planes. Objects omitted entirely by the arcade can still be missing.

**Seeking** works immediately after the viewer opens. Sound stops while you scrub or hold a step control and resumes from the selected position. If the cache is absent, incomplete or incompatible, the viewer runs the isolated cabinet and checks the recording once before playback. This includes the first playback after restarting the app. The viewer keeps the rebuilt index in memory if space permits. The .srr file, garage, cabinet scores, race history and Archipelago checks stay unchanged.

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

The first test drives through the arcade, saves, deletes, imports and plays a race. It checks the file size and absence of persistent replay indexes, then reports both cached opens, index time, first seek time and audio timing. It compares a rendered picture from the live index with the same field in the isolated cabinet and in the rebuilt session index. Set `SCUDAP_SCREENSHOTS` to an output directory to save pictures and compare the same Freecam view before and after reversing 100 fields on a sufficiently long recording. Use `SCUDAP_TIMELAP=1` for Time Lap, `SCUDAP_REPLAY_MODE=ap` for the separate offline Archipelago cabinet or `SCUDAP_MOCK_SAF=1` to test the Android bridge protocol. The second connects two local engines without a public room, then loads a single offline viewer. The tests skip most GPU draws to keep software rendering practical. Native folder picking and permission persistence still need device testing.
