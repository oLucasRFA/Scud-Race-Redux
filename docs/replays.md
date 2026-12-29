# Scud Race Replays

Choose **Replays** in the main menu to browse races on this device. Recordings are shared across local profiles and sorted by date. Each entry shows the driver's profile name, course, car, transmission, direction, result and duration. Filters cover finished runs, Time Lap, Archipelago, Multi Player and incomplete runs.

## Where to find a race

| Platform | Location |
|---|---|
| Windows portable | **Options → Storage → Open local data folder → Replays**. Legacy recordings beside the executable are copied on migration. |
| Android | Select a writable folder in the Android system picker. Use **Choose folder** in Replays to change it. Changing folders leaves the old files in place. |
| Browser test build | The current site's IndexedDB. Export a copy before clearing site data. |

If you cancel the picker, lose folder access or the installation directory is read-only, the client tries to keep a local copy. Open the library after restoring write access to retry saving it. You can also use **Export**. Pending local files may be lost if you clear app data or uninstall. Only grant access to a folder intended for replays.

The game saves a race after the finish settles, on Time Up, or when leaving a running race through **Exit to Menu**. Leaving a selector creates no file. **Retired** and **Time up** identify incomplete runs. Demonstrations and playback never create recordings. Force-closing the app can lose a race still in progress.

### File names, quick start and session cache

New recordings and exports use the course, car, profile, local date and time, and a short identifier. For example, `Beginner (Day) - Porsche 911 GT2 - Player 1 - 2026-12-23 20-40-19 - 1c7c87822174.srr`. Opening the library also updates the old automatic `SRR-<hash>.srr` names when possible. Custom names stay unchanged. The file name and recording both contain the driver's profile name.

**On disk** includes the saved `.srr` and its local startup index. The combined budget is 20,000,000 bytes per race. The game measures each candidate index, including its header, and reserves 64 KiB for storage overhead. The portable file still has its own 8 MiB limit. Export sends only this file.

**Cached** shows the approximate size of the full index in RAM. The game builds it as you drive. It stores the original vertex bits and stereo samples, so it can still take hundreds of MiB. The displayed size excludes temporary buffers, object overhead and GPU memory. Opening a cached race skips simulation. The session holds up to 768 MiB of packed data for completed races and evicts the least recently used first.

**Quick start** means the game can open the first part of a race from disk after the app closes or the full index leaves RAM. It saves complete batches of 64 fields, their textures, model pages and sound in the app's IndexedDB. Short recordings can fit in full. The library starts reading the selected recording's index while you browse.

For a partial index, you can pause, use Freecam and step through the saved fields as soon as the picture appears. A separate cabinet checks the recording and builds the remaining fields in order. Playback starts from the saved portion while the cabinet catches up. Orange marks playback progress, light grey marks indexed pictures ahead and dark grey marks the remaining work. The indexed percentage shows how much of the timeline is available. A jump beyond that point waits for the selected field. You can change the destination at any time. A slow device may need to buffer again during playback.

**Prepare on play** appears when neither index is available. With a local ROM, older and imported recordings start after the cabinet reaches the race and prepares about one second of pictures (or the entire race if shorter). The viewer saves the startup index if a complete batch fits and storage is available. Deleting a recording through the library removes both indexes. Clearing app data can also remove the startup index. The game can rebuild it from the original recording.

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
| Follow next multiplayer driver | V | R3 (right stick click) | P1 › / P2 › etc. |
| Toggle driver markers | M | L3 (left stick click) | Tags |
| Hide or show controls | H | Back / Share | Hide UI / tap the picture |
| Return | Esc | B / Circle | Library or Android Back |

Hold a step control to take over the playhead. Release it to continue playing if the replay was running, or stay on the selected frame if it was paused. Each frame on the counter represents one simulation field, including any repeated arcade pictures. The centre button shows two bars during playback and a triangle while paused. At the finish you can step back or press Play to watch again. Hiding the viewer leaves the game's own graphics intact.

**Camera** cycles through Recorded, Close, Far, Bumper and Cockpit. Freecam starts from the selected view. Drag to look, use WASD to move, Q / E for height, the mouse wheel to move forward or back and R to reset. On a gamepad, move with the left stick and look with the right. On touchscreens drag the left half to move and the right half to look. Hold a second finger down and drag the first for height. The camera works while paused. Freecam draws both sides of the submitted models and ignores the original camera’s clipping planes. The recording cabinet can still omit scenery and traffic outside its own view.

**Seeking** is immediate within the indexed part of the recording. Sound stops while you scrub or hold a step control and resumes from the selected position. Replay preparation leaves the `.srr` file, garage, cabinet scores, race history and Archipelago checks unchanged.

## Share a race

1. Select the recording and choose **Export**. You can also copy a `.srr` file directly from the replay folder.
2. The recipient needs their own compatible ROM and Redux client. Choose **Import .srr** or copy the file into the selected folder and reopen the library.
3. Confirm the driver and circuit, then choose **Play**. The original camera inputs and paint are replayed automatically.

**Delete** asks for confirmation and removes the selected file from its actual location. Export a copy first if you want to keep it. A repeated import selects the existing recording. Invalid, oversized and incompatible files are skipped.

## Ghost Battle

Choose **Ghost Battle** from the main menu. **New Time Lap** starts a local Time Lap using your current cabinet options. Finish it to save a rival, or use **Import .srr** to add another driver's run. The list accepts completed local Time Laps with a matching engine and consistent official lap and race times. It excludes timeouts, retirements, Standard, Endurance, linked and Archipelago recordings.

Choose the circuit, your GT car and your transmission. The library lists compatible runs on that circuit, including runs with other cars and transmissions. Check the direction shown under each driver. Use the dropdowns to narrow the list and **Time** to reverse the order. Up/down selects a rival or changes a focused filter. Left/right moves between actions and filters. Select **Start battle** to race.

The cabinet uses the recorded course and direction with your chosen car and transmission and hands control over at the start of racing. The cyan car follows the original path on the arcade clock and fades as the cars overlap. It occupies no race position and cannot collide. GT models use cabinet or showroom geometry. Secret vehicles and views lacking a GT mesh use a simplified silhouette. The running gap estimates your time difference at the closest point on the same lap. A minus sign means you are ahead. Completed lap splits and the final result use official ticks. The lower total wins. An exact tie is a dead heat.

**Options → Ghost HUD** changes the accent, corner, scale and background opacity. Positive metres mean you are ahead along the recorded path. Distance and rolling gaps disappear when the car strays too far from that path. A lap split briefly replaces the rolling gap at the line.

Pause to resume, restart or quit. The finish camera keeps moving under a **WIN**, **LOSE** or **DRAW** banner. On the results screen, compare each lap and choose **Rematch** or **Select rival**. Challenges leave profile statistics, cabinet records, Archipelago progress and the source recording unchanged.

New Time Laps include a world-space pose per racing field up to 40,000 fields. This adds 64 bytes per field to the portable file, counted within the same combined disk budget. Older recordings without this data require an initial pass through the original inputs in an isolated cabinet. The last such trajectory is reused during this session if browser storage is available. The original file is unchanged.

## Multiplayer viewpoints

Split screen, LAN and private online races use one recording per device. Cycle through the linked drivers during playback or while paused. Switching drivers preserves the timeline and exits freecam. Return to the recording driver for the original viewpoint. Driver numbers refer to link slots. Audio, arcade HUD and recorded controls belong to the recording driver throughout.

**Tags** shows arcade-style numbers above the other drivers. The followed car has no marker. In Freecam or while following another driver, **YOU** identifies the recording driver's car whenever it is in view. The control works independently of the playback controls and input display.

Older linked recordings rebuild their camera index on first playback. The indexer uses each driver's position and orientation to restore distant or omitted cars, preferring a detailed model from the same driver and then a matching GT from the race. If neither is available, the viewer can load a factory model from the imported ROM through GT Studio. This runs in the background, so a car can briefly be missing or simplified on a cold cache. This fallback covers the four standard GTs. It requires a valid driver pose. Paint, wheel rotation, reflections and shadows may differ from the original view.

## Format and limits

An SRR1 file stores the engine revision, rules, stable car and course IDs, finish data, validated paint code, profile display name and date. The command stream counts simulation fields, including the start of the cabinet session needed to reproduce the current race. It includes gameplay button and pedal values. Linked races also contain compressed cabinet data consumed by the game. Archipelago timeouts triggered by DeathLink can be reproduced offline. The file includes no ROM, cabinet memory dump, passwords or chat. Share only replays whose driver name you are comfortable making public.

The viewer checks a SHA-256 digest for accidental damage and compares game state at checkpoints. If playback drifts, it stops and reports the mismatch. The digest does not certify a competitive result. Official race and lap times are displayed when the arcade clock and splits agree. Otherwise the viewer shows playback duration.

The limits are 8 MiB per file, 216,000 simulation fields per cabinet session (about an hour), and a 32 MiB buffer for linked race data. Start a fresh cabinet session for extended play. Very long races or large linked grids may hit the recording limits.

## Tests for contributors

From `client`, run `npm run test:replays` for file, timing, linked data and portable folder checks. The integration tests need Playwright, a WebGPU-capable Chromium build, the local game server with cross-origin isolation and your own ROM. Set `SCUDAP_PORT` for the server and `CHROMIUM_PATH` to override the browser.

```sh
node tools/test-replay-rom.js /path/to/scudp.zip
node tools/test-replay-link-rom.js /path/to/scudp.zip
node tools/test-ghost-rom.js /path/to/scudp.zip /path/to/finished-time-lap.srr
```

The first test drives through the arcade, saves, deletes, imports and plays a race. It checks the combined storage budget and deletion, then reports session loads, full indexing, first seek and audio timing. A reload without the session handoff measures time to the first interactive picture and continuous playback. The test checks that crossing the saved portion keeps the audio clock and that reversing across it restores the same picture. It compares a rendered picture from the live index with the same field in the isolated cabinet and in the rebuilt session index. Set `SCUDAP_SCREENSHOTS` to an output directory to save pictures and compare the same Freecam view before and after reversing 100 fields on a sufficiently long recording. Use `SCUDAP_TIMELAP=1` for Time Lap, `SCUDAP_REPLAY_MODE=ap` for the separate offline Archipelago cabinet or `SCUDAP_MOCK_SAF=1` to test the Android bridge protocol. The second connects two local engines without a public room, then loads a single offline viewer. The tests skip most GPU draws to keep software rendering practical. Native folder picking and permission persistence still need device testing.

The Ghost Battle test imports a local Time Lap, drives with the recorded inputs and checks synchronized positions, cabinet checkpoints, identical lap and race ticks, an unchanged profile and a single recording. It runs a WebGPU draw for the overlapping GT and checks for graphics errors.
