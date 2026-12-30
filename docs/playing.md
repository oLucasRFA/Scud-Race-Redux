# Scud Race Plus × Archipelago player guide

[Setup](../README.md#start-playing) · [Items](#items) · [Checks](#checks) · [Goals](#goals) · [YAML](#yaml-reference) · [Panel and HUD](#panel-hud-and-statistics) · [Race benchmark](#race-benchmark) · [DeathLink](#deathlink) · [RAM checks](#automatic-race-reporting)

## Starting Redux

Select your own Scud Race Plus ZIP on first launch. The next time you start
the app, it loads that verified local copy and the current driver's saved
cabinet data. Use **Change ROM** in the main menu to select a replacement.
The credits can be skipped. Press Start during the arcade demonstration.

### Online and LAN colors

The host can change **Race settings → Allow custom colors** before starting.
Changing the rule clears everyone's Ready status. **On (GT Studio)** is the
default. Choose **Off (arcade)** for original colors on every cabinet. This
leaves the saved garage intact. Use the same updated client on every device.

P1 uses the active profile. Under **Local drivers**, extra online players can
cycle **GT Studio** through unused profiles before marking themselves Ready.
They start with the stock design. Each player can use a different design
even if everyone selects the same GT.

With custom colors on, a driver shares the selected GT's active paint code
with the room. New linked replays can include those designs. Secret vehicles
retain their arcade appearance. See the [GT Studio guide](paint-customization.md).

### Online with local drivers

Open **Multi Player → Online**. Create a private room or join one and wait
for admission. Select **Local drivers** in the lobby. Press a button on
each gamepad to make it visible. Choose P1's input before adding another
driver. Each device supports up to four drivers, sharing at most one keyboard.

Each extra driver takes one of the eight grid positions. The host approves
each visiting driver separately. Pending requests and live reservations
count toward capacity. Use **Remove** to release an extra seat.

Mark each extra driver **Ready**, return to the lobby and confirm P1's
readiness. The host starts the race. Local views share P1's audio. Online
races cannot be paused locally. Hold Back or Esc to exit the group.
Add extra drivers again after a room restart.

### Split Screen

Open **Multi Player → Split Screen**. Press **Start** on each controller.
One keyboard can join with Enter. The first input to join is P1. Two to four
drivers can race. On the layout screen, X (Square on PlayStation) leaves
your seat. P1 changes the layout with left/right and confirms with A or ×.

| Drivers | Layouts |
|---|---|
| 2 | Vertical (side by side) or horizontal (top and bottom) |
| 3 | P1, P2 or P3 in the large left pane, or three equal panes and Live TV |
| 4 | Four equal panes |

Live TV cycles through the three drivers' views every seven seconds.
In the desktop app, connect one extended display per player before opening
Split Screen to enable **One monitor per driver**. P1 uses the display
containing the main window. Other seats use the displays shown in the preview.

Use left/right to pick a saved profile or a temporary guest. Confirm to open
your own options. Each saved profile can occupy one seat. **Use GT Studio?**
toggles your local paint overrides. **Customize cars** opens your own GT
editor. Left/right changes a value and the shoulder buttons rotate the model.
**Apply & return** saves edited cars to the selected garage and enables paint.
Guest designs last only for this session. **Cancel** discards the draft.
B, Circle or Esc returns everyone to layout and clears ready flags.

Open **Race controls** before selecting Ready. Use left/right on **Action**
and **Input**, then confirm **Apply** or **Swap**. **Done** returns to the
driver menu. **Restore defaults** resets the current device type. Each
profile keeps separate keyboard and gamepad bindings. Guest bindings last
for the session. Menu navigation, Start, Back and the analog steering axis
stay fixed.

Select **Ready** again to undo it before the last driver confirms. When all
drivers are ready the game boots separate linked cabinets locally, with P1
audio. A split race ends an active Archipelago connection. The original
arcade handles course, car and transmission selection. Choose with steering
and confirm with the accelerator. Split controls use the standard gamepad
layout, independent of single-player remapping.

| Action | Controller | Keyboard |
|---|---|---|
| Steer | Left stick or D-pad left/right | Left/right arrows |
| Accelerate / brake | RT / LT or R2 / L2 | Up/down arrows |
| Shift down / up | LB / RB or L1 / R1 | Q / E |
| Camera | X, Y, D-pad up/down | 1–4 |
| Pause / resume during a race | Start / Options on any controller | Esc |
| Exit for all drivers | Hold Back / Select | Hold Esc |

The shared pause menu freezes all cabinets and silences the race. Any driver
can resume or choose **Exit to menu** and confirm **End race**. During
arcade selection, Start retains its normal function. If a controller disconnects
during a race, reconnect it and select **Resume**.

At the finish, each driver's panel shows the result, completed laps, passes
and save status. **DNF** means the driver did not cross the finish line.
This can happen when another driver wins. A DNF counts as an attempt and
keeps completed laps and passes. Only a confirmed finish can earn a win,
podium or personal best. Exiting an ongoing race does not create a result.
Guest results are temporary. If **SAVE FAILED** appears, the result was
not written to that driver's profile.

Open **Profiles** and select a driver to review their last split result
and personal records. Race times use the arcade clock. A time qualifies
for a record only if the sum of the lap times matches the total.

Each cabinet runs a separate simulation and WebGPU renderer. More players
require more memory and graphics capacity. Split races do not create replays.

### Profiles and Options

Select the profile name at the top right, press P or controller Y, or open
**Options → Driver → Local profiles**. Each driver has a garage with five
presets per GT, video, audio, controls, cabinet saves and records. Player 1
retains previous preferences. Switching requires confirmation and reloads
the cabinet. You can rename drivers and delete inactive custom profiles.

In the Windows main menu, open **Options → Driver**. **Export profile**
saves the active driver's name, badge, race history, records, GT Studio designs,
local mode progress and core display, audio and control preferences in a JSON
file. Exports and automatic backups also include motion controls, HUD layout,
notification preferences and the Archipelago shortcut. The default folder is
`%APPDATA%\Scud Race Redux\Game Data\Profiles`. **Import profile**
creates a new driver and adds a number to duplicate names. Select the imported
driver under **Local profiles** when ready. Invalid colors, out-of-range frost
and presets for the wrong car are rejected before the driver is created.
Export again to capture later changes.

Windows moves the previous ScudRaceAP folder on first launch. If both locations contain data, the new location takes precedence and the old files remain untouched.

**Open local data folder** opens the organized Scud Race Redux folder. The JSON files
are portable snapshots. Live profiles remain in Local Storage. The export
excludes the ROM, cabinet memory, replays, caches and Archipelago
connection and seed data.

### Storage on Windows

Open **Options → Storage** from the main menu. Select a size to refresh it.
**Open local data folder** opens `%APPDATA%\Scud Race Redux\Game Data`.
On first use the game copies legacy profile exports, Archipelago address
mappings and recordings from the previous locations, keeping the originals.
Check the copies before retiring any old folders. Usage excludes old copies.

- **Back up profiles** saves changes immediately. Automatic backups keep the
  five latest distinct consecutive snapshots per driver in **Profiles/Backups**.
  To restore one, use **Open backups** to locate it, then **Driver → Import
  profile** to load the JSON as a new driver. **Garage** and **Settings**
  contain generated copies for reference. Editing them does not change the game.
- **Replays** holds new recordings. **ROM** is an optional folder for your source ZIP.
  The game keeps the imported ROM in the local databases counted under
  **Profiles & databases**. Keep those databases intact.
- **Clear caches** asks for confirmation and schedules cleanup for the next
  launch. Select it again before quitting to cancel. Only generated web, code
  and graphics caches are cleared. They rebuild as you play. See **Logs** for
  cleanup results.

Select a category by touch, Q and E or the controller shoulder buttons.
Use up and down to select a row, then left and right to adjust the value.
**Graphics** controls display, render scale and motion. **Resolution** has
dynamic resolution, fixed overrides, energy saving and advanced settings.
**Sound** adjusts the mix. **Controls** includes vibration, sensitivity,
dead zone, device bindings and the Android touch layout.

### Single Player and pause

Choose Standard, Endurance or Time Lap. Set secret car availability, track
direction, player number (1 to 8) and Custom Paint. Switching paint off keeps
your designs saved. The player number is written to the local cabinet.
Distinct factory liveries for every number have not been verified in solo play.

**Start race** inserts a credit and starts the arcade. Use the original
game selectors for course, vehicle and transmission. Hold Start in vehicle
selection for secret cars on Super Beginner or on every track with **All tracks**.
Super Beginner always runs forward. Time Lap supplies the Start modifier
during transmission selection. New rules can restart the local cabinet.

To try the **Mini Cooper S GT** prototype in Single Player, highlight
the McLaren, center the steering and steer right again at the red arrow.
Steer left to return or press the accelerator to confirm the Mini. The
other three new cards are locked. The Mini uses its green #96 model with animated wheels,
a driver and High Grip handling on the Porsche chassis. Replay recording is
unavailable for Mini runs, including Time Lap.

Press Esc, use the touch menu, or press Android Back to pause. Controller
Start pauses on the track. **Continue** resumes the same race. **Options**
keeps the game paused, including during touch layout editing. Switching
drivers is available from the main menu. **Exit to Menu** abandons the race.
The Android app plays in landscape and pauses local races in the background.

### Replays

Open **Main Menu → Replays** to play a recording or import a friend's
`.srr` file. Each race is saved automatically. The portable app writes to
**Replays** under **Options → Storage → Open local data folder**. On Android, choose a
folder when prompted or select **Choose folder** in the library. See the
[replay guide](replays.md) for controls, sharing and compatibility.

### Your first Archipelago race

Redux keeps goal flags and pending checks separate for each seed, team and
slot. Reconnect to the same team to resume. Older entries without a reliable
team identity stay on disk and are not replayed automatically. Check your
server progress after upgrading. A check that existed only in an old offline
queue may need to be completed again.

If the connection drops at the goal, reconnect. Redux rechecks the goal
and sends the completion status again when the conditions are met.

Choose **Archipelago** in the main menu. Its cabinet and progression are
separate from local races. Open **Connection**, enter the server, slot name and optional password, then choose **Connect**.
A green check confirms the slot. A red cross means the connection failed.
**Enter Arcade** stays locked until the server accepts the slot.

Choose **Inventory** to see unlocks. **Direction** defaults to Normal when
Reverse is locked. If a reconnect removes your Reverse unlock, switch back
to Normal before starting. Use **Configure HUD** to select widgets and the
panel shortcut, then choose **Start Game**.

Switching modes or drivers restarts the
cabinet and ends the connection. Local races never send checks. Your seed
starts you with one random course, one random GT car and, by default, Automatic.
The **Inventory** tab shows what you own. A badge covers each locked menu card.
The client steers past locked choices and blocks confirmation until the choice
is available. A new item takes effect as soon as the client receives it.

A **check** is a location in your world. Completing it sends the item placed
there to its owner, who can be playing a different game. You can earn several
checks in a single race. Each pays out once per seed and slot. The overlay
shows sent and received items. Check **Chat** for messages and **Connection**
for your goal and next milestones.

## Items

The names below cover the entire network item catalog. Each prefix applies
to every name in its row. Your settings determine which items exist.

| Item or prefix | Names and effects |
|---|---|
| `Course: ` | Beginner (Day), Beginner (Night), Medium, Expert, Super Beginner. Opens the corresponding course. |
| `Reverse Courses` | Enables Reverse on every reversible course you own, including future unlocks. |
| `Reverse: ` | Beginner (Day), Beginner (Night), Medium, Expert. Each opens the matching reverse direction once you own its base course. |
| `Car: ` | Porsche 911 GT2, Ferrari F40, Dodge Viper GTS-R, McLaren F1 GTR. Each GT car works on every course. |
| `Hidden Vehicle: ` | Cat, Tank, AM2 Bus, Rocket Car. Super Beginner only. Enable secret cars and hold Start during selection. |
| `Transmission: ` | Automatic, Manual. Each unlocks its corresponding gearbox. |
| `Trophy Piece` | Counts toward Trophy Hunt. Multiple pieces can be placed across worlds. |
| `Podium` | Goal-only progression item. Awarded when the configured Top N location is checked; one per distinct variant in the `podium` goal. |
| `DeathLink Shield` | Block one incoming DeathLink during a race. Requires DeathLink at generation. |
| `Double Rewards` | Double cumulative lap and overtake credit for one race. Requires lap or pass checks. |
| `Scud Coin` | Pays for a progression hint. |
| `Pit Crew Cheer`, `Checkered Flag Sticker` | Cosmetic filler with no gameplay effect. |

The generator uses an internal `Victory` event for completion logic. It is
never sent as an inventory item. Choose the course direction before starting
the game session. Restart the session to switch directions. Super Beginner
always runs forward.

### Double Rewards

Set `double_rewards` to 1 through 10 in the YAML generator. The default is
zero. After Trophy Pieces and shields, only spare filler slots can be used.
The first eligible lap or pass with an outstanding milestone activates one
charge, including that event. Both counters receive double credit until the
race ends or the slot disconnects. A second charge waits for a later race.
Placement, number of finishes, personal statistics and item deliveries stay
unchanged. Uses synchronize like shields. See **Items** for the balance.

### Scud Coins

Open **F9 → Hints → Create global Archipelago hint**. The default cost is two
coins. With five coins you can buy two hints and keep one coin. The generator
records where progression items were placed. The client chooses an eligible
location, prioritizes goal requirements such as Manual for Final Boss, and
asks the Archipelago server to create an official priority hint. The server
announces the hint in the multiworld chat and records it for the tracker.

Hint purchases are synchronized between computers for this seed and slot.
They use Archipelago's real hint system rather than a private message or a
custom chat line. When no eligible target remains, your coins are untouched.

## Checks

A variant is one course in one direction. The five forward names are the course
names above. The other four names append ` Reverse`, as in `Expert Reverse`.
Below, replace `<variant>`, `<car>` and `<N>` with the enabled names or numbers.

| Location name | Requirement |
|---|---|
| `<variant>: Finish the Race` | Cross the finish line in any position. |
| `<variant>: Top 20`, `Top 15`, `Top 10`, `Top 5`, `Top 4`, `Top 3`, `Top 2` | Finish at or above the indicated placing. Each threshold is a separate check on that variant. |
| `<variant>: 1st Place` | Win that race. |
| `Finish a Race with <car>` | Finish with this vehicle on any eligible course in per-car mode. |
| `<variant>: Finish with <car>` | Finish with that vehicle on that specific variant in per-course-and-car mode. |
| `Finish a Race with Automatic Transmission`, `Finish a Race with Manual Transmission` | Finish with the indicated gearbox. |
| `Finish 1 Race`, `Finish <N> Races` | Finish 1, 3, 5, 7, 10, then every 5 races through 100 by default. Repeat courses and any finishing position count. |
| `Overtake <N> Cars` | Accumulate 20, 40, 60, …, 1,000 passes by default. |
| `Complete <N> Laps` | Accumulate 5, 10, 15, …, 500 completed laps by default. |

**Only the finish order counts.** Reaching fifth and finishing eighth earns
Finish, Top 20, Top 15 and Top 10. A win earns all seven course checks that
are still open. Time Up grants no finish, position, vehicle or gearbox check.

Laps and overtakes unlock during eligible races. You keep those totals after
a timeout. The client estimates passes from positive changes in rank. Losing
places never subtracts progress, and passing the same rival again counts.
Rapid exchanges between samples can be missed. Partial totals stay on this
computer per seed, team and slot. On another computer the client can recover
the highest checked milestones from the server.

With all defaults there are 63 course checks, eight vehicle checks, two
transmission checks, 50 overtake checks, 100 lap checks and 23 finish
milestones, **246 in total**. Each valid finish adds one even if the course
checks were already sent. A timeout, including DeathLink, adds none.
Existing seeds retain their original location lists. Generate with 1.1.0
or later to include finish milestones.

## Goals

Choose one value for `goal`. The client reports completion to Archipelago when
you meet its condition. Repeat wins on one variant count once.

| Goal | How to finish |
|---|---|
| `win_all_courses` | Win every enabled forward course. Reverse wins do not replace forward wins. |
| `win_count` | Win the requested number of distinct variants. Both directions count separately. |
| `trophy_hunt` | Receive the required percentage of Trophy Pieces. Ten pieces at 70% require seven. The generator lowers the total to fit available filler slots. |
| `grand_slam` | Win every enabled variant, including all enabled reverse races. |
| `podium` | Finish within the configured Top N (1st through 5th) on the requested number of distinct course variants. Each variant counts once. |
| `final_boss` | Win the required number of other variants, then win Expert Reverse with Manual. Use forward Expert if Reverse is off. An early victory must be repeated after qualifying. |
| `check_percentage` | Complete the specified fraction of your own enabled checks. At 70% of 246 you need 173. |

For `podium`, `podium_required` is the number of distinct variants that must
meet the configured finishing-position threshold. `podium_position` sets that
threshold: `1` means Top 1, `2` means Top 2, through `5` for Top 5. Each
variant counts once, regardless of repeat results. The matching position
location must be checked by the client.

Percentages round up. Win, podium and prerequisite counts are capped at the
number of eligible variants. Final Boss still requires driving Manual when
both transmissions are freely available.

## YAML presets

**Archipelago → Generate YAML** includes starter presets for common goals and difficulty
styles: **Balanced**, **Casual**, **Challenge**, **Podium Top 5**,
**Trophy Hunt**, **Grand Slam**, **Final Boss** and **Check Percentage**.
Selecting a preset fills the form, but every generated setting remains
editable before downloading the YAML. Choose **Custom** to retain the current
form values.

## YAML reference

For a new player file open **Archipelago → Generate YAML** before connecting. Enter a player
name, choose a goal and select **Export YAML**. Choose a destination in the save dialog. The default filename is `PlayerName-scudrace.yaml`. Changing the goal hides
irrelevant goal parameters and omits them from the exported file. This
does not edit an existing YAML or change an active multiworld.

The Archipelago Launcher also generates a static template showing all
options. If you already have custom common settings, keep them and copy
the desired game-specific fields into your file. These are all
game-specific fields with their defaults. Keep the Launcher's player name,
game selection and common Archipelago options. Generate a new seed after
changing progression settings.

```yaml
Scud Race Plus:
  goal: win_all_courses
  wins_required: 4                  # 1–9, win_count
  trophy_pieces_total: 10           # 1–50, trophy_hunt
  trophy_pieces_percentage: 70      # 1–100, trophy_hunt
  podium_required: 5                # 1–9 distinct variants meeting the position threshold
  podium_position: 3                # 1–5 (Top N) that counts for the Podium goal
  
  # Archipelago → Generate YAML also includes selectable presets: Balanced, Casual, Challenge,
  # Podium Top 5, Trophy Hunt, Grand Slam, Final Boss and Check Percentage.
  final_boss_wins_required: 3       # 0–8 other wins
  check_percentage_required: 70    # 10–100, check_percentage
  reverse_mode: single_item         # "off", single_item, per_course
  include_super_beginner: true
  super_beginner_can_start: false
  hidden_vehicles: true
  car_checks: per_car               # "off", per_car, per_course_and_car
  randomize_transmission: true
  starting_transmission: automatic  # automatic, manual, random
  transmission_checks: true
  finish_race_checks: true
  finish_race_limit: 100            # 1–100 finishes
  finish_race_interval: 5           # 1–90, spacing after 10
  overtake_checks: true
  overtake_interval: 1              # 1–50 blocks of 20 passes
  overtake_limit: 1000              # 20–1000 passes
  lap_checks: true
  lap_interval: 1                   # 1–100 blocks of 5 laps
  lap_limit: 500                    # 5–500 laps
  scud_coin_percentage: 40          # 0–100 chance per filler slot
  coins_per_hint: 2                 # 1–5
  death_link_shields: 0             # 0 to 10, capped by remaining filler
  double_rewards: 0             # 0 to 10, capped by remaining filler
  death_link: false
```

- **Courses.** Removing Super Beginner removes hidden items and checks too.
  Allowing it as a start adds it to the random draw. Turning off hidden
  vehicles removes their item locks and checks. Reverse can be excluded,
  unlocked together or unlocked separately for each course.
- **Equipment.** Choose no vehicle checks, one per vehicle, or one per legal
  vehicle and variant combination. With transmission randomization disabled,
  both gearboxes are available and the starting gearbox and transmission
  checks are ignored. Disabling only transmission checks keeps the item locks.
- **Finishes.** The first milestones are 1, 3, 5, 7 and 10. Only thresholds
  at or below the limit appear. An interval of 8 and a limit of 27 give
  1, 3, 5, 7, 10, 18 and 26. The client stores partial totals with the
  same seed, team and slot rules as laps.
- **Laps and overtakes.** Each toggle enables one series. Multiply the interval by
  its block size, then take all multiples up to the limit. For example,
  `overtake_interval: 2` and `overtake_limit: 100` produce 40 and 80.
  `lap_interval: 3` and `lap_limit: 45` produce 15, 30 and 45. An interval
  above the limit gives no checks in that series.
- **Coins.** The percentage applies independently to each remaining filler
  slot. Setting it to zero removes coin drops.
- **Saved presets.** Save custom YAML settings under Generate YAML, then load,
  delete, export or import them as JSON. Presets are local to this computer;
  they never change a generated or active seed.

## DeathLink

Set `death_link_shields` to 1 through 10 when generating a DeathLink seed to
replace spare filler after any Trophy Pieces. The default is zero. **Items**
shows remaining uses after inventory and progress synchronize. An incoming
DeathLink that would end an active race consumes one shield automatically.
Menus, an ordinary timeout and outgoing DeathLinks never use one. The spent
inventory index syncs to the slot. Avoid simultaneous play on the same slot
because two devices can use the same charge before the server updates.

Enable `death_link: true` or change **F9 → Connection → DeathLink** while
connected. The checkbox saves a local override for this seed, team and slot.
A local Time Up sends one death to other linked players. An incoming death
sets the active single-player race timer to zero and lets the game handle
Time Up. The overlay shows the source and the log records the cause.

Incoming deaths during menus, rolling starts or after the finish have no
effect on your next race. A received death never triggers a return death.
Leaving a race and finishing outside the podium do not send deaths.

## Automatic race reporting

The desktop client reads the pinned game's shared arcade RAM about ten times
per second. It recognizes the race phase, checks your course, vehicle and
transmission against your inventory, and tracks lap and position changes.
At the finish it waits for the saved result to settle. This avoids counting
cooldown position changes. The client maps each earned name to the server's
location ID and sends \`LocationChecks\`. Archipelago distributes the items.

Outgoing checks remain queued until Archipelago confirms them, so a brief
connection drop does not silently discard earned locations. Unexpected
WebSocket disconnections, including drops during the login handshake, trigger
automatic reconnection with a growing retry delay.

Use single-player mode for this integration. Linked arcade sessions are
excluded. Reports are automatic. If a result is missing, check the connection
state and messages in **Chat**.
See the [RAM reference](memory-mapping.md) for offsets and the
[build guide](building.md) for local tests.

## Panel, HUD and statistics

During an Archipelago race, press **F9** or click **Archipelago Menu**.
Change the shortcut under **Enter Arcade → Configure HUD** or in the **Stats** tab.
The examples below use the default shortcut. The complete panel can be resized
from its lower-right corner. Its dimensions are saved on this computer and
restored the next time the client opens. The panel has **Inventory**, **Next checks**,
**Hints**, **Chat**, **Stats** and **Connection** tabs.

### Android touch access

In an Archipelago race, tap **AP** beside the game,
sound and fullscreen controls to open or close the Archipelago panel without
automatically opening the on-screen keyboard. The fullscreen control appears
when the installed WebView supports the Fullscreen API. Use **Options → Controls → Touch & keyboard**
to edit the touch layout. The steering pad, accelerator, brake and
gear controls support simultaneous touch input.

### Session progress and race history

The **Stats** tab presents session progress in colored, icon-led tiles for
races, wins, Top 3 finishes, completed laps, overtakes and checked locations.
It also shows recent races, best finishing position, average position and
client-observed session duration. The duration uses the desktop client's clock,
not the game's official race timer. Race history can be exported as CSV or JSON
for analysis outside the client.

Scud Race slots on the same Archipelago team can be compared through the
multiworld standings. Race records and cumulative totals are stored through
Archipelago DataStorage and shared by clients using the same seed, team and
player slot. Each installation writes its own bounded race history. Records
are merged by unique ID, while cumulative counters are merged independently
per installation so concurrent progress from two computers is not lost.
Connected clients refresh shared progress periodically.

Notification preferences in **Stats** are local to each computer. Race-result,
item and goal notifications can be enabled independently. Progress messages
distinguish updates made on this computer from changes received from another
installation, so a local check is not presented as remote activity.

### Custom race HUD

Open **Enter Arcade → Configure HUD** before launch or **F9 → Stats** during play. Enable **Show race HUD** to
display the floating in-game windows. Use the individual checkboxes to choose
which windows are visible. The defaults are the race-recording indicator,
next checks, goal progress and overtakes.

Every HUD window can be moved independently by dragging its title bar and
resized from its lower-right corner. Each window remembers its own position
and dimensions on this computer. When you maximize or restore the game,
each window keeps its distance from the nearest horizontal and vertical
edges. On smaller screens, windows temporarily fit inside the available
space. If a menu overlaps a widget, that widget hides until the menu closes
or there is room for it again. The text and icons adapt to the window size. Enable **Transparent HUD backgrounds** to remove the window and
milestone-card fills, leaving the text and icons over the game. Transparent
windows wrap long labels and grow to fit the text up to the screen height.
Turning transparency off restores your chosen dimensions. While dragging
or resizing a window, a dark translucent preview appears temporarily so its
footprint remains visible; it disappears when the adjustment ends.

The **LIVE** indicator appears only while a valid race is active and the
Archipelago connection is recording it. It uses a red dot and red outlined
text. The **Goal progress** window includes a trophy icon. **Overtakes** shows
the number of passes made in the current race and uses the same rising-arrow
symbol as the Stats menu.

The **Next checks** window shows three unfinished overtake, lap and race-finish
milestones by default. Change the count from one to five in the HUD settings.
Each entry includes its current progress and a progress bar. Completed or
no-longer-relevant entries fade out as the list updates.

HUD colors can use the Scud Race palette or **Custom** colors. Custom mode
provides separate primary and accent color pickers. The opacity control,
window visibility, positions, dimensions and colors are saved locally on this
computer.

### Checks, themes and settings backup

The **Checks** view groups completed and remaining locations into collapsible
sections for race results, cars and transmissions, race milestones and other
checks. Each section shows its own completion count and progress bar. This
replaces the former separate daily-challenge and achievement presentation.

The **Interface theme** selector in **F9 → Stats** includes palettes
inspired by **Scud Race**, **Daytona USA**, **Sega Rally**, **Crazy Taxi**,
**Initial D Arcade Stage**, **OutRun**, **Virtua Racing**, **SEGA GT** and
**After Burner**. Choose **Custom** to edit the main color, its darker shade,
the accent and border/focus color. Button text automatically chooses a
readable light or dark color. The custom palette and selected theme are
saved locally and included in Settings backup. Themes affect only the
Archipelago panel, not the game's original menu or the race HUD.

Use **Settings backup** in the Stats area to export or restore supported local
preferences. The backup includes panel dimensions, interface theme, HUD
visibility, each floating HUD window's position and dimensions, custom HUD colors, notification preferences, controller
configuration, GT paint colors, finishes, wheel colors, race numbers, GT
and YAML presets and the compatible game memory map. It does not include passwords or server credentials, pending location
checks, race progress or synchronized race history. A restored memory map must
match the target game revision and map version.

## Chat and commands

Press **F9 → Chat** and type a message. Press Enter or click Send. Use
\`!help\` for the server command list, \`!hint\` for server hints and \`!players\`
for players. The local \`/help\` command works offline.

Chat styling helps separate player names, item names, locations and hint
messages. Progression, useful, filler and trap items use distinct visual
treatments. Official hints also display their hint status, making priority
hints easier to recognize. Chat includes received items, race results,
connection messages and the server-rendered announcement for Scud Coin hints.

## Android race performance

Open **Options → Graphics**. **Adaptive racing**
is on by default in Enhanced mode. It limits how many pixels the GPU draws
for the 3D scene from the starting sequence through the race. The image can
look softer, especially on high-resolution screens. Menus, the car selection
screen, touch controls and the 2D HUD keep their usual resolution.

Turn it off to use your regular render scale throughout the race. The app
remembers the setting on this device. Classic stays at 496 × 384. Explicit
dynamic resolution, manual override and energy saving take priority over
the automatic race setting.

Choose a **Race profile** on this device. At 16:9, Performance targets up
to 960 × 540, Balanced 1280 × 720 and Quality 1600 × 900. Automatic starts
at Balanced, uses the Performance budget under moderate thermal stress and
reduces it to 854 × 480 under severe or higher stress. The client samples
the Android thermal status every 15 seconds while visible with the setting on.
It returns to the usual budget as the phone cools. Unknown status uses
Balanced. The aspect ratio, arcade minimum, tilt padding and your own scale
can change the actual dimensions. Manual profiles keep their selected budget.

When comparing runs, use the **FPS** line for the number of frames drawn.
The **Hz** line shows how fast the game simulation is running. For a fair
comparison, keep the same car, course, camera and motion settings.

## Motion steering

### Phone tilt steering (Android)

The pinned mobile game source includes **Mobile Tilt Steering**. Enable it in
**Options → Controls → Touch & keyboard**, hold the phone in landscape as if it were a steering
wheel with the screen facing you, then select **Calibrate center** and keep
the phone still for the three-second calibration. Touch steering remains
available. You can adjust the full steering angle and dead zone or invert the
direction. If the browser blocks motion access, allow the site's motion
sensors in Android browser site settings and reload the game. Recalibrate
after rotating the screen.


Open **Options → Controls → Controller setup → Steering & feedback → Motion steering**.
Controller menu navigation pauses in Control, Keyboard and Experimental
while you bind buttons or test input. Use the mouse or keyboard to leave.

1. Start a [DSU / Cemuhook](https://v1993.github.io/cemuhook-protocol/) server on
   this PC that supports your controller and publishes motion on UDP port
   26760. The client listens only on 127.0.0.1. A standard gamepad driver
   alone may expose buttons and sticks without exposing motion sensors.
2. Select the matching DSU pad (1–4). Auto blends accelerometer tilt and
   gyro roll. Choose accelerometer alone or gyro pitch, yaw or roll for
   different sensor orientations. Use Invert if necessary.
3. Hold the controller steady and press **Center**. Check the live meter.
   Lower the full-lock angle for sharper steering. Raise the deadzone for
   shaky hands. Recenter gyro-only steering if it drifts.
4. A deliberate stick movement overrides tilt. If packets stop for 400 ms
   steering returns to the stick. Set DSU to Off to use the original
   Sony WebHID option again. Wheel input takes priority over gamepad input.

## GT Studio

Open **Main Menu → GT Studio** after loading your ROM. Use LB/RB or Q/E to
switch cars. Rotate with the right stick, J/L or a drag. Use the directional
pad to select a color channel and adjust hue, saturation and value.
A or Enter applies the preview. B or Esc cancels. Compare with the original
using Y or C. The studio uses the game's own Real3D models and shaders.

Each profile has five saved liveries per GT in addition to the active design.
See the [GT Studio guide](paint-customization.md) for finishes, wheel colors,
race numbers, glass, sponsor graphics, presets, paint codes and the team garage. Enable **Custom Paint**
in Single Player to use the active designs.

All four GT cars support both colors. The selection screen shows each car's
two body colors on its thumbnail, even before you highlight it. The same colors
appear on the rotating 3D model and on your car during the race. The game
still dims unselected cards and flashes the current choice. This lighting
and the reflections on the 3D model can make the colors look different from
the swatches. **Factory reset** resets the selected car’s body, finish,
wheels, number, plate colors, window tint, decals and thumbnail. Hidden vehicles and other players' clients stay unchanged.

Factory color references are approximations from Scud Race Plus gameplay
captures: Porsche 911 GT2 yellow/red, Ferrari F40 GTE yellow/blue, Dodge Viper
GTS-R white/blue and McLaren F1 GTR blue/orange. The original paint is restored
when both overrides are cleared.

## Race benchmark

Open **F9 → Stats → Race benchmark** on Windows or use the Archipelago
button on Android. Press **Start benchmark**, close the menus and drive.
The test collects up to 30 seconds during an active Archipelago race.
It stops when the race ends or you press **Stop**. Keep the car, camera
and course the same when comparing two runs.

FPS measures submitted frames. Hz counts simulated fields. The 1% low
uses the slowest one percent of frame intervals. The p95 and p99 values
show how long the longer intervals take. Memory covers the render targets
and draw buffer only. Results stay local and are independent of the manual
diagnostics in Experimental.

### Diagnostic report

After measuring, choose **Export diagnostics (JSON)**. The desktop client downloads
the file. Android opens the system document picker. If the WebView message API is
unavailable the Android client tries to copy the JSON to the clipboard instead.

The report contains frame samples, percentiles, CPU submission cost, resolution,
WebAssembly memory size and available device information (including GPU, phone
model and WebView version). On Android 10 or later the thermal status is a system
severity level measured around the end of the run. It is not a temperature reading.
Review this information before sharing. Export is manual and excludes the ROM,
server credentials, chats and seed data.

## Race engineer

Open **Connection → Race engineer** after connecting. Choose **Most checks with
a win**, **Goal progress** or **Just finish**. Suggestions use the current slot,
unlocks and outstanding checks. A direction change requires restarting the arcade.
The estimate excludes lap, pass and cumulative race milestones. For goals without
a specific race target, such as Trophy Hunt, the engineer looks for more checks
without revealing item placements. It never sends a check or changes your setup.

## Post-race results

An accepted automatic finish shows your place, laps, passes, best position for
that course, car and transmission in the available history, and confirmed seed
progress. Turn off **Stats → Notifications → Race results** to hide the popup.
**Stats → Last race** keeps the full list until disconnect, including new
milestone checks, pending confirmations and recipients reported by the server.
No scouting is requested. A check with no delivery message has no recipient label.

## Personal records

**Stats → Personal records** lists best race and lap times for each course
direction, car, transmission and lap count in the synchronized race history.
The results card shows individual laps and a comparison to the previous best.
Only consistent arcade finish records qualify. Comparisons use raw ticks.
Displayed times use 57 ticks per second truncated to hundredths. An individual
split can differ by a hundredth from the cabinet display. History exports retain
`raceTicks` and `lapTicks` separately from the observed wall time `durationMs`.

### Android race vibration

Enable **Options → Controls → Race haptics** in an Archipelago session
for a short pulse on an overtake, a medium pulse for completing a lap and a
longer pulse at the finish. This device preference starts off. It needs a phone
with vibration support and a valid Archipelago race. Closely spaced pass pulses
are throttled. The app does not vibrate while the game is in the background.

## Team time trials

Connect two or more Scud Race slots on the same Archipelago team. Open
**Stats → Time trials** to compare one best finish per slot. Select a class
by course, direction, vehicle, gearbox and lap count. Equal times share
a rank. The gap is relative to the leader. Best lap can come from another
race in that class. The comparison uses the existing synchronized history
and refreshes every 30 seconds while Stats is visible. It awards no checks.
