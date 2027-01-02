# Scud Race Redux

Development roadmap • Branch `main` • Starting revision `a938839`

Scud Race Redux aims to make the arcade game feel at home on a console. The cabinet runs in the background, and Archipelago is one of several ways to play. A driver should be able to start a race and return to the menu using only a controller. New cars and courses need stable identifiers so that adding content preserves saved championships, paint designs and older replays.

## High-priority validation

Windows QA through the follow-up to `4948248`. Desktop browser tests used disposable profiles. Local ROM checks used simulated controls. Long runs extended the arcade countdown in the test harness.

| Area | Evidence | Remaining check |
| --- | --- | --- |
| Online | Two browser peers recovered reserved seats after a lobby disconnect and host restart, then added local pads for 2+2, 3+3 and 4+4. A full grid refused a ninth driver. Lockstep stopped growing clock drift in a local 2+2 race. UDP discovery and WebSocket transport passed separately on loopback. | Check latency, jitter and slow peers between machines. Lobby recovery does not establish mid-race recovery. |
| Replays | Verified restored cars at fields 2140 and 2620 of a 2+2 Super Beginner replay in Edge, including a test with the race mesh cache disabled. Spectator cameras and Freecam support toggleable driver markers. A six-lap Super Beginner replay passed 325 checks in each of two fresh browser profiles at 720p and 1080p. All splits and the 18,293-tick total matched. Twelve simulated clock cases covered 30/60/120 Hz, two field rates and audio drift. | Compare physical devices and refresh rates with live sound. Check remote liveries, wheel motion and scenery outside the recorded view. |
| Split Screen | Isolated Electron run at 1080p with four simulated pads and 180 seconds of active racing averaged 57.35–57.39 FPS per view. All four remained linked, paused and resumed. No new underruns or silent samples during racing. Summed process working sets at minute boundaries were 4,046, 4,126 and 4,038 MiB. | Check audible quality with physical controllers and longer runs. Memory was higher than in the earlier run. |
| Ghost Battle | 960 simulated handoff and finish cases cover five course IDs, eight GT and gearbox combinations per side and three outcomes. The Porsche matched all six Super Beginner splits and tied at 5:20.92. A second line won all six laps in 5:19.17 against 5:20.92. The WIN banner and Victory report matched the 1.75 s margin. Defeat was also verified. See trajectory checks below. | Finish Medium with a faster line. Repeat live rival and result UI checks outside Super Beginner. |
| Archipelago | A two-slot local 0.6.8 server accepted a reconnect during course selection. Five real Super Beginner laps awarded a Trophy Piece and the server confirmed goal completion. | Verify a remote session and both players finishing. |
| Android | WebView bundle checks passed for input, startup, recovery and integration hooks. | Physical Android performance, controls, audio and replay playback. |
| GT Studio | 144 simulated upload cases cover four GTs, four seats, racing, finish and results with paint on, off and restored. Showroom captures confirmed red stock digits on F40 and McLaren and dark digits on Porsche and Viper. Explicit black worked and the reset capture matched the original byte for byte. All eight EEPROM player settings produced identical texture RAM on the Porsche grid in Super Beginner. | Check linked shading and the other GT grids before claiming eight distinct factory paints. |

### Mixed-party race follow-up

Two local browser pages exchanged records over BroadcastChannel with two simulated controllers each. The isolated Super Beginner run disabled browser background throttling, muted audio and sampled rendering every 100 fields. With asynchronous simulation the host pair reached six and five laps at 17,361 and 17,147 ticks. The guests reached four laps each at 10,410 and 9,683 ticks.

Live solo and split peers now use the engine's lockstep transport. Replays retain their recorded mode. In the 2+2 retest all four entered the linked race at field 1,469. The initial spread of 24 ticks at matching local field counts stayed constant from field 3,000 through 20,000. A guest finished six laps at 18,051 ticks. The other three timed out after five laps at 18,056 ticks, with four distinct ranks overall. Lockstep can slow the whole room when one machine falls behind. The original arcade rules mark unfinished drivers as DNF when the winner finishes. Preserve this behavior and evaluate synchronization using clock drift during the race.

### Four-player performance

The earlier experimental build with reduced worker spinning averaged about 40.75 FPS and recorded 91 new underruns over 180 seconds. The final run used default spinning, drained unused audio rings and allowed dynamic resolution to fall to 50% under load. Final scale was 100% on all four views. The experiments changed several variables together.

Only the four-board mixer can slow playback by up to 4% when the queue runs low. For larger shortages it crossfades unread stereo samples, with 17 splices during the timed race. The underrun counter was already at two before timing began and stayed there. The window was muted. Automated tests also cover a stopped producer, ring wrap, stereo polarity and a return to solo playback.

### Time Lap trajectory checks

The local ROM test compares each visible car position with its decoded ghost projected through the original camera. The bounds below round up to the next thousandth of a millimetre. This measures recording precision independently of live race pacing.

| Course | Car | Laps checked | Samples | Maximum error |
| --- | --- | ---: | ---: | ---: |
| Super Beginner | Porsche | 6 | 18,294 | 0.181 mm |
| Beginner Day | Porsche | 4 | 22,830 | 0.298 mm |
| Beginner Night | Ferrari | 4 | 24,168 | 0.341 mm |
| Medium | Viper | 1 (partial race) | 19,201 | 0.334 mm |
| Expert | McLaren | 3 | 31,717 | 0.396 mm |

Run `client/tools/test-ghost-trajectory-rom.js` as a Playwright helper with a fresh page at the patched client origin and a local ROM path. Pass course and car IDs, optional steering amplitude and an optional lap limit. For Medium use `(page, file, 1, 5, 0, 1)`. Both attempts at the full race reached the harness timeout. Partial captures report their sample count in place of official finish ticks.

## Latest review

**Linked GT Studio colors** (`890f805`, `ec116d5`, `f09f209`). Two local
LAN clients running the ROM showed distinct green and pink Porsches with
custom colors on. The same test showed the original yellow and white cars
with the rule off and no paint messages. A simulated 2+2 Online grid
covered all four GTs. Replay tests covered code validation and switching
to a painted opponent in a guest recording with an injected test design.
Cross-network play and physical Android performance still need verification.

Audit 01 covers goal delivery after reconnect, team isolation, paint rollback,
profile transfer and validation, backup folder errors and Android asset naming.
A local Archipelago 0.6.8 server with two disposable slots confirmed automatic reconnection, queued check delivery and goal status after a forced drop. The original goal condition was simulated. The subsequent local ROM run above confirmed a real Trophy Hunt goal.

| Status | Area | Result or next test |
| --- | --- | --- |
| Implemented | Menu | Titles keep their line breaks. The carousel floats gently between inputs. On confirmation, the arrows slide out, the other cards drop away and the selected card grows into a named transition that waits for the next screen. Reduced motion skips the sequence. The logo and loading ring are centered together. The interface adds a blue highlight to REDUX. |
| Implemented | GT Studio | The car rotates slowly by default. Pause with the on-screen button, Space, Xbox X or PlayStation Square. Manual rotation is continuous. The animated editor includes decal previews, window tint and separate number and plate colors. Preset save, reset and reload passed on all four GTs with a simulated controller. |
| Verified on Windows | Paint | All four GTs completed six laps of Super Beginner with automated input and extra time. Number 64, custom plate colors, decals and rims stayed active through the finish and results. Selection and confirmation use the original arcade photos with the two saved body colors. Physical Android and compact split-screen tests remain open. |
| Implemented | Audio | MoveMenu, ConfirmMenu and BackMenu follow the interface volume and mute setting. An Electron test with the ROM confirmed one sound per main menu action with cabinet volume at zero. All three WAV files were verified in the Android WebView bundle. |
| Implemented | Branding | Both README logos use the menu lettering and its blue highlight. Refresh both captures when the menu logo changes. |
| Under review | Multiplayer | Repeat the three-driver spectator test and validate four physical controllers. Test Online and LAN between two machines. |
| Pending | Android | Test the ROM, touch controls, audio and replays on a physical device. |
| Planned | Custom vehicles | Four-car roster and driving-style concepts approved. Engine feasibility, original assets, balancing and integration remain to be implemented. |
| Planned | Grand Prix | Define the course list, rules, scoring and saved progress. New courses require collision and AI support. |

## Startup and main menu

On first launch, **Choose ROM ZIP** opens the file picker. After verification, the client automatically restores the local ROM copy and the driver's NVRAM on subsequent launches. **Change ROM** lets the player replace the file or return to the previous copy. The app does not include a ROM.

The cabinet starts behind skippable credits. Attract mode begins with the track already visible. Tap **Press Start** or press Enter, Space or controller Start to reach the title screen without spending a credit. The client hides the ROM's INSERT COIN(S) prompt during this phase. Press any button to open the carousel. Back or Esc returns to the title screen, where the attract mode timer runs.

If the cabinet misses the demo during startup, Redux pauses it and opens the title screen or returns to the profile menu. The next local race starts a fresh cabinet session. The console records the last arcade state and the number of fields with readable RAM. This recovery path does not reset saved data.

**Single Player** opens the five local race settings. **Multi Player** offers network and split-screen modes. **Archipelago** starts a separate session. **GT Studio** opens the garage and **Options** opens settings. **Replays** opens the local library. **Ghost Battle** accepts a completed Time Lap run or another driver's imported run. Grand Prix remains a preview and the final development milestone.

## Local profiles

Personal records and the latest split result use country flags with model codes. The Mini uses its BPR number 96, including legacy records saved by name. Native arcade rankings still require a verified flag and row mapping.

Select the driver's name at the top right of the main menu, press P on the keyboard or Y on a controller, or open **Options → Driver → Local profiles**. Player 1 keeps the settings and garage from the previous installation. New profiles start empty and require unique names. Confirm **Switch** to restart the cabinet, restore the saved ROM and load the driver's preferences before the menu opens.

Each profile stores the active paint and five presets per GT, video, audio, controls, gyroscope, HUD and race settings, NVRAM, race counts and personal records. The profile screen shows attempts, finishes, wins, podiums, laps, overtakes and available official times. Recent results are limited to 100 entries. Personal records are retained. Demonstrations and online multiplayer do not count toward local results. A timeout counts as an attempt without a record time. The local progress API can store future modes separately for each driver.

Archipelago uses a separate cabinet and server connection. Single Player runs locally without Archipelago locks or checks. Changing modes or profiles closes any active connection. Reconnect manually when needed. Archipelago progress stays in the client's seed and slot storage. All profiles share the ROM file and memory map. Drivers can rename profiles and confirm deletion of an inactive, noninitial profile. The original profile is protected to preserve legacy data.

The startup, attract mode and menu layouts may change as development continues.

## Single Player race rules

Choose Standard (Sprint), native Endurance or Time Lap. The client automatically holds Start during transmission confirmation for Time Lap. Grand Prix has a separate menu entry reserved for championships. Select a player number from 1 to 8, Secret Cars, course direction and Custom Paint. Turning off Custom Paint restores factory visuals while preserving the editable garage. Settings belong to the active profile.

The client writes the player number and game mode to local EEPROM using fields verified in the ROM's TEST menu. These rules do not apply to Archipelago or linked rooms. Endurance uses the ROM's race length. Medium showed 40 laps during testing.

The same GT with player numbers 1 and 8 displayed the same factory paint in a single cabinet. The optional test in `client/tools/test-factory-rom.js` compares all 4,194,304 texels at field 100 of the grid phase for settings 1 through 8. It takes a Playwright page at the local client origin and a ROM ZIP path. EEPROM values were set, but the eight distinct liveries remain unverified. Custom Paint works independently of player number. Time Lap records are separate from Standard and do not award wins or podiums. Official times for races longer than six laps still need mapping.

### Arcade selection and pause

**Start race** inserts a credit and presses Start. Choose the course, car and transmission in the ROM. The client ignores legacy direct selection fields when loading profiles. **Secret Cars** can cover Super Beginner alone or every course. Hold Start during car selection. Super Beginner always runs in the forward direction.

During selection or racing, pause with Esc, the in-game menu button or Android Back. Controller Start also pauses on track. Pausing stops emulation and releases driving inputs. **Continue** resumes play. **Options** keeps the game paused while editing controls over the race image. **Exit to Menu** abandons the race and returns to the main menu. Network sessions follow lobby rules.

### Options and Android

Use touch, Q and E or controller shoulder buttons to switch between Graphics, Resolution, Sound, Controls and Driver. Settings apply to the current profile. Switch drivers outside the pause menu. Android starts in landscape and supports either orientation. A forced portrait window pauses local play and asks the player to rotate the device. Backgrounding the app also pauses local play.

Archipelago opens with **Connection**, **Generate YAML** and **Enter Arcade**. The arcade requires an authenticated slot. Drivers can review their inventory, select Normal or unlocked Reverse courses and configure the HUD before launch. YAML export filters goal parameters and opens a native file picker on Windows and Android.

The race overlay opens only during Archipelago play. It includes inventory, next checks, hints, chat, stats and connection controls. Drivers can change the default F9 shortcut in **Configure HUD** or tap **AP** on Android.

## GT Studio

The main menu opens a garage with all four GTs from the ROM, even before the first race. Highlighting GT Studio starts loading models. The local cache prioritizes the selected car. A blue and orange ring indicates any remaining wait.

The car rotates around the midpoint between the axles with fixed projection and smooth reflection changes between adjacent angles. The directional pad adjusts hue, saturation and brightness. The right stick rotates the car. Edit two body colors, wheels, finish, windows, number, ink, plate and individual decals. Compare against factory paint, undo and redo edits, save five designs per vehicle per profile and import SRP1 codes. See the [GT Studio guide](paint-customization.md) for controls.

## Startup and navigation design

1. Show credits on black for the original game and SEGA, the port and Redux. Use short, skippable transitions and identify Redux as a fan project. Check names and attributions against the [port's NOTICE](https://github.com/oLucasRFA/scudrace-plus-web/blob/8c0e87b9e846fc14cb1e6c2f6568bdc50120c925/NOTICE) before finalizing the artwork.
2. Prepare the engine during credits. Request the ROM before the first demonstration and restore the local copy on later launches. Offer the picker again for missing or invalid files. Show engine errors with a retry option.
3. Loop the actual arcade demonstration with **Press Start**. Wait for button release before accepting another input. Opening the menu must never insert a credit, start a race, record a replay or generate checks.
4. The original proposal called for a 60-second main menu timeout and restoring the previous selection on Start. The current design restricts the attract loop to the title screen. Keep it inactive in submenus, imports, rooms and connected sessions.

Use the Dreamcast, PS3 and Xbox 360 Daytona USA menus as references for timing and legibility. Use original Scud Race artwork and icons. Preserve the supplied four-GT wallpaper, darken it with a separate orange overlay and use blue and orange gradient bars at the top and bottom. The early nine-mode list on the right kept the blue and orange car visible on the left. The current layout uses a carousel.

Highlight the focused item with color and an icon. Fade its description in and slide it down from the title over about 180 ms. Leave room for two lines without shifting other items. Cancel previous animations during rapid navigation and support reduced motion.

The footer should reflect the last intentional input. Show arrows, Enter and Esc for keyboards and the directional pad, confirm and back symbols for the active controller mapping. Ignore analog drift. Provide touch targets and a visible back control on Android. On short screens, scroll lists while keeping the selection, description and footer visible.

## Main menu

| Option | Proposed icon | Selection text |
| --- | --- | --- |
| Single Player | Helmet | Choose the rules and start the arcade. |
| Grand Prix | Trophy | Choose a championship and race for the title. |
| Multi Player | Two cars | Race online, over a local network or in split screen. |
| Replays | Film | Watch your races or import a friend's replay. |
| Ghost Battle | Car outline | Chase a Time Lap ghost and beat its time. |
| Archipelago | Connected islands | Connect to a multiworld and race for checks. |
| GT Studio | Spray gun | Design, save and share your liveries. |
| Options | Gear | Manage your profile, graphics, sound and controls. |
| Exit | Door | Save your settings and exit the game. |

Mark features under development and keep all setup paths within Redux.

## Milestones and acceptance criteria

| Milestone | Deliverable | Validation |
| --- | --- | --- |
| 1. Startup and menu | Credits, ROM selection, attract mode, Start, navigation, per-profile Options and Exit. | Start with and without a saved ROM, run two demonstration cycles, hold Start, switch input devices, race and return to the same item. |
| 2. Single Player and GT Studio | Local racing, arcade selection, pause and garage are implemented. Player IDs are distinct in EEPROM. See factory paint investigation above. | Test factory paint by player number, load all five slots per GT and check the car in a race. |
| 3. Archipelago | Connection, race setup, progression and return to the menu. | Test a restricted slot, disconnect, reconnect and verify that free play leaves progress unchanged. |
| 4. Replays | Automatic recording, library, playback, import, export and deletion are implemented. | Restart the app and play a full race. Import it on another compatible installation and compare laps, time and result. |
| 5. Ghost Battle | Circuit and independent GT/gearbox selection, filtered Time Lap library, 3D ghost, configurable HUD, finish verdict and rematch. | Repeat the Super Beginner comparison on the other four courses. Verify that it cannot affect position, physics or checks. |
| 6a. Split Screen | Layouts for 2–4 drivers, multiple monitors, individual GT Studio, shared pause and per-profile results. Two physical controllers and two monitors verified on Windows. | Run an extended session with four physical controllers and measure audio and frame stability on Windows and Android. |
| 6b. Online and LAN | Private lobby and desktop LAN implemented. | Complete a race between two devices. Phone testing was postponed. |
| 6c. Custom vehicle expansion | Single Player prototype: Mini Cooper S GT with High Grip handling, arcade selection and the articulated #96 model. Three slots reserved. | Check human race balance and Android performance, complete the other models, integrate GT Studio, replays and networking. See [vehicle design](#custom-vehicle-expansion-prototype). |
| 7. Grand Prix | Planned after the course catalog expands. Includes championships, individual schedules, scoring and standings. | Complete two schedules with separate progress and resume a round without awarding points twice. |

### Custom vehicle expansion (prototype)

The first Redux vehicle expansion was approved on 2026-12-29. Add four
independently selectable vehicles alongside the original four GTs, preserving
the original roster, driving characteristics and existing save data. The goal
is eight distinct cars from eight manufacturers, each with a short English
driving-style subtitle on its selection card.

These are design targets for arcade handling, not measured specifications of
the real cars or verified engine parameters. The Mini is a fictional GT
preparation based on a period production car; the other three have documented
1990s GT competition variants. All four new meshes and liveries should be
original work. The reference links identify real vehicles and historical
shapes; they are not a license to redistribute photographs, sponsor artwork,
or third-party game assets.

#### Roster and driving styles

| Vehicle | Selection subtitle | Target difficulty | Stable vehicle key |
| --- | --- | --- | --- |
| Porsche 911 GT2 | Easy Driving | Beginner | Preserve existing ID |
| Ferrari F40 GTE | Normal Driving | Intermediate | Preserve existing ID |
| Dodge Viper GTS-R | High Torque | Intermediate | Preserve existing ID |
| McLaren F1 GTR | High Speed | Advanced | Preserve existing ID |
| Mini Cooper S GT | High Grip | Beginner | `mini-cooper-s-gt` |
| Nissan Skyline GT-R LM (R33, 1995) | High Acceleration | Intermediate | `skyline-r33-gt-r-lm` |
| Lotus Elise GT1 (1997) | Late Braking | Intermediate | `lotus-elise-gt1` |
| BMW M3 E36 GT2 (1997) | Controlled Drift | Advanced | `bmw-m3-e36-gt2` |

The [Redux catalog](../client/src/overlay/vehicles.js) assigns these string keys.
The Mini is playable. Skyline, Elise and M3 are reserved. The original
eight numeric IDs remain unchanged. The current second page follows the table order. The final unlock policy remains open.

All new vehicle profiles must have a lower automatic speed ceiling than their
manual equivalent. Preserve the original cabinet cars.

#### Mini Cooper S GT — High Grip

[Factory colors](vehicle-lab.md#mini-factory-colors) follow Player Number in Single Player when Custom Paint is off. Enabling Custom Paint disables the factory override.

The [selection prototype](vehicle-lab.md#arcade-selection) reached the track in both gearboxes. The Mini has its own dashboard, bonnet and working speedometer. It uses the [live arcade driver and steering wheel](vehicle-lab.md#mini-96-model) in exterior and cockpit views. Its [collision hull, suspension motion and visual damage](vehicle-lab.md#mini-collision-and-body-motion) work in Single Player with a [private chassis profile](vehicle-lab.md#local-chassis-adapter). The cabinet still loads slot 4. Replay recording remains disabled for this vehicle.

[Stage 3 artwork](vehicle-lab.md#2027-01-01---stage-3-artwork) adds simpler wheels, a shared livery atlas, revised highlights and a smaller road shadow. The selection card was regenerated. The [wheel revision](vehicle-lab.md#2027-01-01---mini-wheel-revision) adds recessed rims, independent visual wheel travel and post-finish rotation. Check contact and roll through GOAL, plus lighting and shadows in day and night races and on Android.

[Skid mark alignment](vehicle-lab.md#mini-skid-mark-alignment) has synthetic coverage. Confirm the native ribbon format and alignment in a live slide.

The [Mini rear livery](vehicle-lab.md#mini-96-model) includes the Unipart plate, Mini and Cooper S marks, inspection sticker and an arrow above the tow eye. Check readability in chase view.

The [rear damage revision](vehicle-lab.md#mini-rear-impacts-and-wing) adds deeper rear folds and a bending wing. Confirm alignment in chase view after center and corner impacts.

The [handling revision](vehicle-lab.md#mini-drift-recovery-and-traffic-pace) adds progressive grip recovery and a gearbox-specific traffic pace adjustment. Live handling and opponent pace checks remain open.

The [camera revision](vehicle-lab.md#2027-01-01---mini-camera-revision) covers airborne shell offsets and inset finish scenes in synthetic tests. Verify both views over jumps and a podium finish through the last credit.

The number and sponsor graphics now fold with the Mini's panels. The [Stage 2 runs](vehicle-lab.md#stage-2-single-player) reached the finish on all nine layouts. The native selector uses a photo baked from the GLB and shows 278 km/h AT and 286 km/h MT. A four-cylinder layer follows throttle and RPM. Human balance, individual traffic impact attribution, airborne camera coverage and physical Android testing remain open.

The local profile supplies the torque curve, four ratios, shift points,
mass, spring and damper settings and GLB-aligned contacts. The cabinet
still solves road contact, impacts, gear engagement and engine audio.

- **Role:** an accessible alternative to the Porsche for drivers who struggle
  with the drift mechanic. The Mini should reward a clean grip line rather
  than requiring the player to initiate and sustain a slide.
- **Handling:** front-wheel-drive-inspired response, high lateral grip,
  predictable steering and a stable rear axle. Suppress unnecessary drift
  initiation and limit sustained slip angles; release steering and regain
  traction smoothly. Aim for mild, progressive understeer at the grip limit
  rather than an exaggerated loss of the ability to turn. Understeer itself
  is not the feature: the defining advantage is grip and stability.
- **Trade-off:** top speed below the Porsche in both transmissions, high
  acceleration and less benefit from drift techniques, compensated by good
  cornering speed, consistent exits and a forgiving recovery window.
- **Model:** original race-prepared classic Rover Mini Cooper S, using the
  mid-to-late-1990s body as inspiration. Compact square cabin, round lights,
  rectangular grille, flared arches, lowered stance, front splitter and a
  small rear wing. The existing green/white low-poly concept is the visual
  starting point; refine proportions and separate the four wheels.
- **Historical basis:** Rover reintroduced the Mini Cooper in 1990; the
  official timeline records a limited-edition Cooper S in 1995 and Cooper S
  Works in 1999. Do not present the fictional Redux GT as an official
  period GT homologation.

Default Redux livery: British Racing Green body, ivory-white roof and twin
hood stripes, gold wheels and dark trim. Keep the compact silhouette
recognizable in the chase camera.

| Material/channel | HEX | Application |
| --- | --- | --- |
| Primary | `#165B33` | British Racing Green body and arches |
| Secondary | `#F3EFE2` | Ivory roof and hood stripes |
| Wheels/accent | `#E7BD37` | Gold rims and optional thin accent |
| Trim | `#252525` | Splitter, wing, bumpers/trim |

References: [BMW Group — Classic Mini timeline, 1959–2000](https://www.press.bmwgroup.com/united-kingdom/article/detail/T0330170EN_GB/classic-mini-timeline%3A-1959-2000);
[BMW Group — Mini Cooper history and front-wheel-drive layout](https://www.press.bmwgroup.com/portugal/article/detail/T0358814PT/the-mini-cooper-the-synonym-for-driving-fun-for-over-60-years);
[Michelin — handling and understeer](https://thetiredigest.michelin.com/performance-handling).

#### Nissan Skyline GT-R LM R33 — High Acceleration

- **Role:** strongest intended launch and short-to-medium-speed recovery.
  Reward gear choice and exits from slower corners.
- **Handling:** short effective gearing and strong acceleration in the
  lower and middle speed range. Use a progressive throttle response, moderate
  lateral grip and a controllable drift. The selected Le Mans GT-R LM is
  rear-wheel drive, not the AWD road-going Skyline GT-R. Do not assume an
  AWD handling model or claim that the existing engine supports drivetrain
  simulation until investigated.
- **Trade-off:** top speed below the McLaren, diminishing acceleration near
  its speed ceiling, and average braking/cornering. Differentiate it from
  the Viper's High Torque identity by favoring short-ratio launches and
  low/mid-speed recovery, rather than broadly available pulling power.
- **Model:** distinctive R33 nose and headlamps, broad rear quarters,
  circular tail lamps, extended race bumper and GT wing. Use the 1995
  NISMO GT-R LM competition car as the shape reference.

Default Redux livery: red body, white secondary graphics/number plate and
charcoal trim. This is an original Redux color scheme, not a claim about
the historical NISMO livery.

| Material/channel | HEX | Application |
| --- | --- | --- |
| Primary | `#C51C30` | Racing red body |
| Secondary | `#F4F4F4` | White stripes and contrasting panels |
| Trim | `#262626` | Dark splitter, wing and wheel finish |

References: [Nissan Heritage — 1995 NISMO GT-R LM, specifications and imagery](https://www.nissan-global.com/EN/HERITAGE_COLLECTION/skyline_gt-r_1995.html);
[Nissan Heritage — NISMO at Le Mans](https://www.nissan-global.com/EN/HERITAGE_COLLECTION/short_story/en_p41-01.html);
[Nissan Heritage — GT-R LM road homologation car](https://www.nissan-global.com/EN/HERITAGE_COLLECTION/skyline_gt-r_1996.html).

#### Lotus Elise GT1 — Late Braking

- **Role:** gain time before and during corner entry through strong braking,
  precise turn-in and stability while decelerating. Intended for players who
  plan their braking points and driving lines.
- **Handling:** strongest intended controllable deceleration, a short
  stopping-distance target, progressive brake response and predictable
  weight-transfer-inspired turn-in. Allow the player to brake later and
  transition into a turn without excessive rear instability. Grip and
  drift should remain useful but should not equal the Mini's grip specialty
  or the BMW's sustained drift specialty.
- **Trade-off:** moderate acceleration and top speed relative to the
  specialist Skyline and McLaren. Late braking must still require timing;
  excessive entry speed should cost the driver time rather than guarantee
  an effortless corner.
- **Model:** 1997 Elise GT1 race body, low closed cockpit, sculpted nose,
  wide arches, side intakes and GT rear wing. Preserve the characteristic
  compact mid-engined profile.

Default Redux livery: bright yellow body, black lower sections and wing,
white details and number plate.

| Material/channel | HEX | Application |
| --- | --- | --- |
| Primary | `#F6D027` | Racing yellow body |
| Secondary | `#222222` | Black contrasting panels and wing |
| Detail | `#EEEEEE` | White accents/number plate |

References: [FIA Historic Database — Lotus GT1 homologation form (1997)](https://historicdb.fia.com/sites/default/files/car_attachment/1601035801/homologation_form_number_6_group_g.pdf);
[Racing Sports Cars — 1997 Elise GT1 chassis and race history](https://www.racingsportscars.com/chassis/archive/115-06.html);
[Racing Sports Cars — 1997 yellow Elise GT1 reference](https://www.racingsportscars.com/chassis/archive/Elise-97__13%23.html).

#### BMW M3 E36 GT2 — Controlled Drift

- **Role:** advanced car for drivers who have mastered arcade drifting.
  Reward smooth countersteer, sustained slip and transitions between
  consecutive corners.
- **Handling:** rear-wheel-drive-inspired behavior, predictable drift
  initiation and a wider controllable slip-angle window. Maintain more
  speed during a well-executed drift, allow smooth corner-to-corner
  transitions and give the driver a meaningful countersteering response.
  Excessive slip, poor throttle control or late recovery should still
  scrub speed and risk a spin or time loss.
- **Trade-off:** reduced grip-line advantage versus the Mini and less
  forgiving behavior for inexperienced drivers. Moderate acceleration,
  top speed and braking rather than another straight-line specialist.
- **Model:** 1997 PTG-era E36 M3 GT2 competition silhouette, boxy two-door
  body, kidney grille, rectangular headlamps, widened arches, racing
  bumper and rear wing. BMW documents the PTG E36 M3's 1997–98 GT2
  championship success.

Default Redux livery: white body, light blue, dark blue and red accents in
an original geometric racing layout. The palette evokes period motorsport
colors; use original stripe placement and no copied team/sponsor graphics.

| Material/channel | HEX | Application |
| --- | --- | --- |
| Primary | `#F4F4F4` | White body |
| Secondary | `#3399DD` | Light blue graphics |
| Accent | `#253887` | Dark blue graphics |
| Accent | `#DC2539` | Red graphics |

References: [BMW Group Classic — E36 M3 GT homologation model](https://www.bmwgroup-classic.com/en/models/bmw-classics/product-description-page.ad-463-8.bmw-m3-gt-coupe-e36.html);
[BMW Group — PTG E36 GT2 competition and championship history](https://newsroom.bmwgroup.com/americas/bmw-of-north-america-and-the-petersen-automotive-museum-celebrate-50-years-of-the-3-series-in-a-new-exhibit);
[PTG Racing — BMW M3 race program](https://www.ptgracinginc.com/bmw-m3.html).

#### Asset direction and integration

[Vehicle Lab](vehicle-lab.md) now provides offline GLB inspection and a
repeatable handling experiment. The test fixture is separate from the game.
The Mini uses its [revised #96 GLB](vehicle-lab.md#mini-96-model) for
selection and racing. Its thumbnail remains provisional. Verify physical
Android performance, full laps and the independent chassis before release.

Use the [vehicle art guide](vehicle-art-guide.md) for proportions, shading,
material separation and camera checks before submitting a new model.

- Build original low-poly meshes in Blender with the visual vocabulary of
  late-1990s arcade racers: clean silhouettes, economical geometry,
  saturated colors, sharp highlights and restrained surface detail. Start
  with solid material colors and refine the look in the real renderer.
- Retain editable `.blend` sources and export interchange models such as
  `.glb`; determine whether a separate native asset converter or renderer
  import path is needed. Use documented asset ownership/provenance and do
  not bundle ROM contents.
- Separate body primary/secondary materials, additional accent masks,
  glass, lamps, trim, decals/number plates, rims and tires. Keep four
  independent wheel pivots, consistent units, coordinate system, scale
  and origin. Match the axis and camera conventions used by GT Studio.
  Define per-car collision bounds, wheelbase and track width.
- Provide original selection thumbnails and showroom previews. Extend
  GT Studio to cover finishes, paint channels, glass, rims, race number,
  decals, five saved designs per car and versioned share codes. Preserve
  legacy SRP1 imports and original GT presets. Turning custom colors off
  must restore the new vehicle's own default livery.
- First investigate where the pinned engine resolves the vehicle catalog,
  geometry, physics, gear ratios, collision parameters, AI and selections.
  A visual-only prototype with a legacy vehicle's physics may be used to
  validate asset rendering, but it must be labeled as such and is not an
  independently playable vehicle. Full delivery requires all four cars to
  coexist with the stock roster and have distinct handling in simulation.
- Evaluate whether a versioned vehicle manifest or optional custom-car pack
  can safely describe geometry, materials, default paint, physics and
  compatibility. Determine the feasible route from evidence in the current
  engine rather than committing to unsupported ROM indices or parameters.
  Keep the ROM requirement unchanged; no ROM data should be packaged.
- Version vehicle and physics mappings across profiles, records, Grand Prix,
  replay metadata and linked cabinets. Check content availability/revision
  before a session; never silently map a missing car to an existing GT.
  Keep old recordings readable and ensure deterministic synchronized
  simulation. Review Archipelago unlock/check compatibility separately;
  existing seeds and APWorld IDs must remain valid.

#### Balance and acceptance

The design intent is competitive parity across the course catalog, not
identical lap times or authentic horsepower values. Start by measuring
original vehicles and repeat comparable tests with both gearboxes on every
available track and supported direction. Do not assign final numerical
physics values before locating verified engine parameters.

- Compare launch and rolling acceleration, sustained top speed, braking
  distance from common entry speeds, corner entry/midpoint/exit speed,
  drift angle and speed loss, grip recovery, collision recovery and
  complete lap times. Use reproducible input scripts and human playtests.
- Verify that the Mini can win through consistent cornering without learning
  drift, the Skyline wins time in launch and recovery, the Lotus rewards
  later braking, and the BMW rewards skilled sustained drifts. Ensure
  no specialization is a universal advantage or an automatic handicap.
- Verify selection, thumbnails, physics, wheels, cameras, collision and
  paint in every mode: local Standard, Endurance, Time Lap, split screen,
  Online/LAN, Replays, Ghost Battle and future Grand Prix. Test AI
  participation where supported. Validate Archipelago separately without
  changing legacy unlocks/checks.
- Confirm saved garage designs, legacy paint codes, profiles, records and
  replays survive adding the four cars. Validate mixed stock/custom grids
  and multiplayer content/version mismatch handling; test on Windows and
  physical Android devices, including four-seat performance.
- Mark implementation and balance verified only after actual in-game
  testing with the applicable local ROM and compatible engine revision.

### Racing, profiles and paint

- **Single Player** offers Standard, Endurance and Time Lap. **Grand Prix** has its own main menu entry.
- Reuse **Secret Cars** across all courses and support **Reverse Tracks**. Keep Super Beginner forward-only and display the restriction until ROM compatibility is verified.
- Keep the profile name, cabinet player number (1–8) and Archipelago slot independent. Verify how the ROM selects factory paint and whether changing it requires restarting the cabinet.
- **Custom Paint** switches between factory paint and the selected GT's active design without deleting it. Preserve body colors, wheels, finish, number, glass, plate colors, decals, five designs per GT and share codes. Compare the thumbnail, 3D model and race appearance. Evaluate secret cars separately.
- **Options** covers profiles, graphics, resolution, audio, controls and gyroscope. Accessibility and storage management are future work.
- **Archipelago** reuses race setup controls with its own connection and unlocks. Separate progress by room, team and slot. Local and Grand Prix races must never generate checks. Archipelago races must leave local campaigns, points and records unchanged. Locks and unlocks must stay within their mode. Test switching modes under one profile and returning after disconnection.

### Online multiplayer

**GT Studio.** Online and LAN hosts can switch [Allow custom colors](playing.md#online-and-lan-colors)
off for a factory grid. When enabled, each driver shares only the selected
GT's active paint code. New multiplayer recordings can preserve rival
designs. Check long races, wheel motion and appearance at different
distances on separate devices, including a mixed local and remote grid.

**Connectivity update.** Online uses WebRTC with direct P2P by default. The
invitation service still handles room discovery. Share the five-character code
instead of a local web address. The lobby reports the selected route and
initial round-trip time when available. **Online > P2P / Relay > Test** checks
candidate gathering. A successful check cannot guarantee a connection to
another network. If direct negotiation fails, try a different network or
configure an [optional private TURN server](../server/turn/README.md) before
creating or joining the room. The previous third-party credential endpoint
has been removed. No hosted relay or permanent credentials are bundled.

Two local Edge peers exchanged data and reported P2P with default address
privacy. The lobby test used simulated signaling. Still pending are a
cross-network race, a verified TURN route and a physical Android test.

Private hosts and guests can each field up to four local drivers within the
eight-seat grid. Browser tests covered removal, rejection of a ninth request
and a two-plus-two race start with the ROM over a simulated transport.
Internet play between physical machines and a full eight-driver race remain
unverified.

**Multi Player → Online** opens the private room lobby for two to eight drivers. Choose a driver name and select **Create Private Room** to receive requests or **Join** to use an invitation or code. The host controls admission and race rules. The lobby shows grid slots, ready status, invitations and chat. Compact displays use **Room** and **Chat** tabs. Back returns to mode selection.

The public directory remains disabled. The optional `tools/test-redux-online.js` test uses Playwright, locally served Android assets and simulated data. Validation with two connected devices is pending.

### Local Network on desktop

Under **Multi Player → Local Network**, select **Create LAN Room**. On the second PC, open the same mode and select a room under **Nearby Rooms** or enter its code. The host approves the request. Once everyone is ready, select **Start Game**. LAN uses the Online lobby's grid, chat and rules.

Each host machine supports one room. Discovery sends UDP queries on the subnet. Connections use direct WebSockets over TCP. Both protocols use host port 47832. Discovery and joining by code require IPv4 broadcasts to reach the host. Use the same trusted private network with Wi-Fi client isolation disabled. Local traffic is unencrypted. Joining and racing require no external server. Android LAN integration is pending.

Run `node tools/test-lan.js` from `client`. With updated Android assets served on localhost port 47814 and Playwright and Chromium installed, run `node tools/test-lan-room.js`. The test runs desktop networking in two contexts and blocks external HTTP requests. Append the path to your ROM ZIP to test communication between two running cabinets.

### Local profiles and split screen

Each profile has its own garage, five designs per GT, statistics, settings, records and progress. Switching profiles should restore everything before the next race. Test two profiles using different designs on the same car, including after restarting the game. Local progression can evolve independently of Archipelago. GT Studio remains unrestricted.

**Multi Player → Split Screen** supports two to four participants. Press Start on each controller. One keyboard can join with Enter. P1 chooses a vertical or horizontal split for two, a larger view for any driver or a grid with Live TV for three, or an equal grid for four. Live TV cycles through the three drivers' cameras. Desktop users can open a window per driver when enough extended displays are available.

Each participant selects a unique profile or a guest, sets **Use GT Studio** and can edit all four designs in their own area. Back cancels setup for everyone. When everyone selects **Ready**, locally linked cabinets start in sync with P1 audio. During a race, Start on any controller or Esc pauses all cabinets. Resume or confirm a group exit from the menu. Holding Back or Esc ends the session. Race controls can be remapped independently by profile for keyboard and gamepad. One recording per device now supports switching linked drivers with V, R3 or the on-screen driver button. Separate recordings per local seat remain an open decision.

**Validation results**

- Local ROM tests reached racing with two, three and four simulated controllers. On Windows, two physical controllers and two extended monitors confirmed independent views and P1 audio, with a brief frame drop at startup. Simulated controllers confirmed shared pause in two windows and with four drivers.
- A Super Beginner test with two profiles and extra time recorded six laps, a win and the best time for the Ferrari. The Porsche recorded five laps and an unfinished attempt. Both histories remained separate after reloading. A four-profile run with simulated controls and extended time verified distinct renderer paint settings and persisted histories after reload. P4 won in six laps. The other three completed five laps without receiving a win or record. Four physical controllers and extended Windows and Android performance tests remain pending.
- Local cabinets exchange data through shared memory. Graphics preparation and setup of the next cabinet overlap ROM loading, with one decompression at a time. For four drivers on machines with up to 12 logical processors, the engine limits concurrent scene creation. In a 30-second 1080p test with four simulated controllers, each view averaged 56.7–56.8 FPS. Memory use was about 3.8 GB. Audio briefly dropped twice. Pause and resume stayed synchronized.

To repeat the results test, serve updated Android assets on localhost port 47811. From `client`, with Playwright and Chromium installed, run `node tools/test-split-rom.js PATH_TO_ZIP 2 --results`. This uses disposable profiles, simulated controllers and extra countdown time. The ROM determines laps, times and standings. The browser test speeds up simulation and renders only some frames, so it cannot measure FPS.

- Four drivers now use compact geometry buffers and release the dormant menu GPU device. The mixer resets on cabinet switches and refills to its adaptive target after a four-seat stall. A 60-second Windows Electron run at 1080p with four simulated pads measured 57.49–57.51 FPS per view. The audio underrun count stayed at two throughout the sample, with both events before sampling. Shared pause and resume passed. Summed process working sets were about 4,004 MiB after resume. A repeatable RAM reduction and extended physical-device audio stability remain unverified.

### Grand Prix

Grand Prix is the final milestone, scheduled after the course catalog expands. **Main Menu → Grand Prix** will open championship selection. Each GP needs a stable identifier and schedule. Bind progress to the driver profile, championship and schedule version at the start. Future course additions must preserve ongoing results.

Choose one car for the entire championship. Show the schedule and car before the first race. The initial schedule follows the [client's course names](../client/src/overlay/ap-data.js).

1. Super Beginner
2. Beginner (Day)
3. Beginner (Night)
4. Medium
5. Expert

After each race, show the finishing position and points for the round, update the overall standings and preview the next course. After the final race, display the standings, champion and results by round. The proposed autosave writes each round once to the active profile after the race.

Verify with the ROM whether the same opponents can be tracked and the full finishing order retrieved across all five races. Standings need persistent driver identities. A grid position or car model alone cannot identify a driver. Define how to handle absences and retirements before finalizing scoring.

### Replays and ghosts

The [replay library](replays.md) uses `.srr` files. Recording follows the [engine's simulation fields](https://github.com/oLucasRFA/scudrace-plus-web/blob/8c0e87b9e846fc14cb1e6c2f6568bdc50120c925/engine-host.js). Playback starts in an isolated cabinet and checks synchronization points. Network recordings store other cabinets' responses for offline playback.

- Windows saves recordings under **%APPDATA%/Scud Race Redux/Game Data/Replays**. Options → Storage shows disk usage, schedules cache cleanup and manages automatic driver backups. Android users choose a folder through the system picker.
- The library supports filtering, watching, pausing, seeking in either direction, restarting, importing, exporting and confirmed deletion. Demonstrations and playback do not generate files.
- The viewer keeps the cabinet active during navigation. Step forward or backward by one or five frames, hold to repeat, change cameras, use the free camera or hide controls.
- Finish, timeout and retirement labels distinguish incomplete runs. Playback checks the format version, engine revision and race data.
- **Ghost Battle** accepts completed local Time Lap runs with consistent official times. **New Time Lap** starts a run to record the first ghost. **Import .srr** accepts another driver's compatible recording.
- The start reproduces the original cabinet selection, matching course, direction, rules, car, transmission and lap count. The lowest total time wins. The panel estimates the gap on the same lap and shows a split at the line. Results compare each lap using the arcade clock and offer a rematch.
- The ghost appears only in the 3D scene. It has no collisions or ranking and generates no additional race recording, profile progress or checks. New files include the trajectory. For older files, a temporary cabinet verifies the replay and prepares the trajectory before the start. The session caches the most recent trajectory while space permits.

### Early technical investigations

Following the first race through the new menu, investigate these questions alongside mode planning.

1. How does the current engine revision start and stop each mode and select factory liveries 1–8?
2. Does playback stay synchronized across frame rates and resolutions? Measure storage per minute and recording overhead.
3. Can LAN work without external services, and can two independent views share a simulation? Measure memory, frame time, audio and input latency before committing to player counts or mobile split-screen support.

## Open decisions

- **Grand Prix** — How many drivers score points? How should ties and timeouts work?
- **Endurance** — Start with native arcade rules. Consider custom duration later.
- **Split Screen** — Should each window have its own resolution setting? Should each driver get a separate replay?

The initial platform uses WebAssembly and WebGPU. Evaluate a native version separately if testing reveals a specific limitation. Give each implementation its own commit, update the guide and test with the ROM before marking it verified.

See the [architecture](architecture.md), [player guide](playing.md), [GT Studio guide](paint-customization.md) and [memory map](memory-mapping.md).
