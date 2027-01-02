# Vehicle Lab

Developer experiment for the [vehicle expansion](redux-roadmap.md). No new vehicle
is registered with the arcade engine. No ROM or player data goes into the preview.

## Inspect a self-contained GLB

From client/tools/vehicle-lab, use Node 24 and a separate three@0.180.0 installation.
Pass the Three.js package directory itself, including its license and examples.

```sh
node fixture.mjs /path/to/node_modules/three Compact-GT.glb
node build.cjs /path/to/node_modules/three Vehicle-Lab.html Compact-GT.glb
```

Open the generated HTML offline. Drop a trusted, embedded GLB under 32 MiB.
The page starts with a procedural compact test car. This is a scale and pivot
fixture, not the artist's Mini. The tool uses Three.js lighting, not Real3D.
It reports original XYZ bounds before fitting the view. Check for oversized
studio floors, parent transforms and camera framing. The fixture faces +Z,
uses +Y up and meters, and rolls Wheel_FL, Wheel_FR, Wheel_RL and Wheel_RR
around local X. Matching names do not establish correct hub placement.
See the [art checklist](vehicle-art-guide.md).

## Handling experiment

Engine 8c0e87b9, Redux 89dc961. Call the CommonJS export of
`client/tools/test-handling-rom.js` with a fresh Playwright page at the local
Redux client origin and the user's ZIP path. Allow four minutes. Use a
disposable context only. It writes the selection byte in temporary RAM.
Never run this experiment in a linked race or use its results as a replay.

Super Beginner, automatic, 71 samples from phase 21. Steering 158 at fields
12–29, brake 255 at 36–53, full throttle otherwise. World X after braking
and displacement per field are trajectory measurements in engine units.

| Selection | Slot type | X at 54 | Step 54 |
| --- | ---: | ---: | ---: |
| Porsche, both controls | 4 | 135.845230 | 1.253161 |
| Ferrari | 6 | 135.908310 | 1.265343 |
| Porsche, force Ferrari throughout phase 21 sample | 4 | 136.123169 | 1.245158 |
| Porsche, force Ferrari only on field 0 | 4 | 135.832382 | 1.252983 |
| Porsche, force Ferrari only during steering | 4 | 136.121887 | 1.249176 |

Two local Edge runs reproduced all reported samples. Changing 0x104f47
during steering affected trajectory without changing the sampled slot type
at 0x181205. A selection override is not a physics profile. The next test
should isolate steering, acceleration and braking on separate runs, monitor
heading and lateral velocity, and exclude collisions. Those initial tests
did not identify an independent grip parameter or fifth engine slot.

## Isolated inputs and lateral damping

Use the same disposable harness with a third argument to test-handling-rom.js.
The default remains the selection test. Additional suites return 71 samples
per trial, each containing XYZ, nine basis components, then big-endian
floats at 0x181234, 0x181278, 0x18127c, 0x181280, 0x181498 and 0x1814b0.

- **baseline** runs Porsche, Ferrari, Viper, McLaren in each group. First
  full throttle, then braking alone at fields 12–39, then steering alone
  at 12–29. Speed is distance per simulation field. The rolling start
  cannot measure acceleration from rest or top speed.
- **impulse** runs a Porsche control and four one-field changes at field 20.
  Adding 0.03 at 0x181278 changed world X by +0.916 at field 54. Subtracting
  0.08 at 0x181280 changed world Z by -2.471. The same subtraction at
  0x181234 or 0x181498 produced no measured X/Z difference at fields 21,
  30 or 54. The vertical component has not been independently verified.
- **grip** subtracts a fraction of the velocity projected onto the local
  right axis from field 12 onwards, above a 0.002 deadband. Use
  node client/tools/report-grip.js traces.json on the JSON return value.
  This is an experimental velocity correction on the Porsche, not a tire
  coefficient or a native fifth vehicle. It must stay outside live sessions.

| GT | Step at 12 | Full throttle at 40 | Braking at 40 |
| --- | ---: | ---: | ---: |
| Porsche | 1.38984 | 1.40677 | 1.15047 |
| Ferrari | 1.39058 | 1.40853 | 1.17209 |
| Viper | 1.39189 | 1.41291 | 1.13377 |
| McLaren | 1.38796 | 1.40734 | 1.12368 |

| Steering | Correction per field | Peak absolute slip proxy | X travel | Step at 40 |
| --- | ---: | ---: | ---: | ---: |
| 158 | 0% | 5.245° | 4.514 | 1.40623 |
| 158 | 2% | 4.811° | 4.788 | 1.40414 |
| 158 | 5% | 4.224° | 5.141 | 1.40223 |
| 158 | 10% | 3.539° | 5.634 | 1.40064 |
| 98 | 0% | 5.233° | -4.574 | 1.40618 |
| 98 | 5% | 4.214° | -5.224 | 1.40220 |

The slip proxy is the angle between displacement and chassis forward in
the local lateral/forward plane. Compare fields 12–40 only. Later in the
left trial the absolute angle exceeds 10 degrees even without correction.
Contact was not instrumented. The 10% right trial also exceeds 5 degrees
later. Check stability during recovery, road contact, banking, collisions,
low speeds and replay determinism before tuning a playable profile.

## Recovery and wall contact

Run the recovery suite in the same isolated harness. Pass its JSON result
to node client/tools/report-recovery.js traces.json. Trials are paired
stock Porsche then 5% lateral damping, without any GLB or vehicle swap.
Fields 12–17 use steering 158 or 98 for the short turns. Braking lasts
from 18 through 45. The combined case steers right through 21 and the
wall case steers left through 29. Samples append horizontal displacement
error and a flag indicating a velocity write.

| Super Beginner | Peak slip proxy, stock / damped | Settled field, stock / damped |
| --- | --- | --- |
| Short right | 2.393° / 2.227° | 34 / 32 |
| Short left | 2.399° / 2.250° | 34 / 33 |
| Straight braking | 0.028° / 0.028° | All 71 samples identical |
| Right with braking | 3.923° / 3.474° | 45 / 38 |

Settled means remaining below 0.5° from that field through field 70,
with at least five samples. The first ten-field steering attempt hit
the left boundary, so both short turns were rerun with six fields.
Neither shorter trial triggered the contact heuristic.

A separate stock camera capture showed sparks at the left barrier at
field 55 in the longer wall case. Horizontal displacement disagreed with
the sampled X/Z velocity by over 0.04 units at field 49 stock and 46
with damping. The experiment suspends correction for 15 fields starting
at each such event. No further writes occurred through field 70 in either
wall trial. Earlier contact is a trade-off: the same steering input causes
more lateral travel. The pause cannot prevent contact or undo a changed
approach. This is a flat-straight heuristic, not a verified collision flag.
Do not enable it in the game without testing slopes, jumps, traffic and
longer recovery windows.

## Longitudinal and terrain tests

Use the suite name as the third argument of test-handling-rom.js. Run
`node client/tools/report-dynamics.js SUITE traces.json` on each returned
JSON array. All trials start with the Porsche and automatic transmission.
These are local experiments only. No Mini asset or live gameplay hook is needed.

### longitudinal

Eight straight runs start with the same field-12 pose. Input changes last
from field 12 through 63. Step is the magnitude of position change in
simulation units. A forward velocity increment of 0.0005 per field moved
step 64 from 1.42133 to 1.44554. Clamping the forward component to 1.40
yielded 1.40072 at field 64 and 1.40484 after release at 70. This transient
clamp does not establish a native maximum speed. Under braking, an extra
decrement of 0.002 moved step 64 from 0.95431 to 0.85889. These interventions
do not identify engine torque, tire friction or a brake force constant.
Trials 6–8 probe automatic shift thresholds under continuous throttle.

### terrain and guarded

Each run samples 1,600 consecutive race fields at full throttle with centered
steering and normal traffic. The terrain suite pairs stock and 5% damping
on Super Beginner and Expert. The initial Expert correction ran on 29 fields
with absolute chassis right-axis Y above 0.08. Lateral correction in the
vehicle frame can change world vertical speed on a bank.

The guarded suite inhibits edits at speed <= 0.3 or absolute right-axis Y
or absolute vertical velocity >= 0.08. Both suites pause for 15 fields on
3D displacement error above 0.04. The reporter checks finite samples,
edit eligibility and pauses. Excluded counts below cover only the speed
and orientation gates, with overlapping reasons counted once.

| Course | Height range | Excluded fields | Damped fields |
| --- | ---: | ---: | ---: |
| Super Beginner | 0.00 | 0 | 695 |
| Expert | 39.93 | 455 | 231 |
| Beginner Day | 35.25 | 1024 | 83 |
| Beginner Night | 13.57 | 438 | 229 |
| Medium | 11.01 | 226 | 40 |

Do not infer faster laps from these runs. Centered steering can lead to
wall contact and different paths. Discontinuities do not distinguish
traffic collisions, jumps or wall contact. The gates need a wheel-contact
signal and directed tests before any production use.

### shifts

Four Super Beginner trials brake from fields 12 through 46, then accelerate.
Two independent runs matched all 940 common samples. The second run also
tracked the gear byte at 0x18133F. The reporter checks transitions through
field 180 against the pinned build, before later path divergence.

| Single write at field 12 | Fourth to third | Third to fourth |
| --- | ---: | ---: |
| Stock | 39 | — |
| 0x105240 = 0.98 | — | — |
| 0x10521C = 1.21 | 39 | 153 |
| 0x105240 = 1.28 | 26 | — |

The original floats are approximately 1.17787 and 1.27286 respectively.
The gear change at 153 coincides with the RPM candidate at 0x181344
dropping to 5,141. Evidence supports automatic shift thresholds for this
gear pair. Gear ratios, torque curves, other vehicles and manual mode
remain unverified. No ROM data is included in the test tools.

## Mini Cooper S GT

These historical handling trials use the original Porsche-based correction.
Single Player now uses the [local chassis adapter](#local-chassis-adapter).
Keep the prototype as the fallback for an incompatible memory layout. Run node client/tools/test-mini.js for the
offline checks. Pass mini or miniStraight to the handling harness and
pass each resulting JSON file to node client/tools/report-mini.js.

Each four-run group uses Porsche AT, Mini AT, Porsche MT, Mini MT. MT
holds fourth. The mini suite compares a straight, a 34-field brake and
recovery, and steering 158 on fields 12–29 with no brake or drift input.
The miniStraight suite holds Start at transmission selection for Time Lap.
All distances are in world units per simulation field.

| Metric | Porsche AT | Mini AT | Porsche MT | Mini MT |
| --- | ---: | ---: | ---: | ---: |
| Mean step, Time Lap 120–169 | 1.45067 | 1.34064 | 1.45542 | 1.38059 |
| Step increase, recovery 34–90 | 0.06725 | 0.15032 | 0.05176 | 0.13902 |
| Peak slip proxy, turn 12–40 | 5.245° | 3.557° | 5.359° | 3.814° |
| X travel, turn 12–40 | 4.514 | 5.322 | 4.587 | 5.500 |

Use the earlier 50–79 window on the traffic straight. Porsche speed drops
abruptly around field 95 in traffic and 175 in Time Lap. Straight windows
show the Mini reaching a plateau below measured Porsche speed, not the
Porsche's absolute top speed. The two gearboxes start recovery at different
speeds, so compare only within each pair.

Provisional settings: 1.34 AT and 1.38 MT forward limits, 0.00165 extra
forward speed per field tapering over the final 0.12, and 8.5% lateral
damping above 0.3 speed. Full throttle settles an overspeed rolling start
gradually. Coasting and braking disable longitudinal assistance. Contact
heuristics, bank and vertical motion can suspend the entire correction.
The limits are targets, not absolute clamps. Full laps without drift,
replays, traffic and human control still need validation.

## Arcade selection

### 2026-12-29 - Single Player prototype

The second page uses the existing 496 x 384 foreground layer. In GPU TileGen
mode the client supplies 8-bit patterns and palettes in banks 0x28 through
0x2b and edits the layer 0 name table on the renderer side. Leaving the page
restores the original banks from the cabinet, including on a clean frame.
CPU TileGen uses the equivalent pixels in a temporary front buffer. The
preview reads the rotating vehicle instance in the original 3D scene and
keeps the cabinet's flashing corner mesh. The confirmation summary reuses
the same generated card. No separate HTML menu is involved.

The pinned client ships compiled game code. Redux runs this extension at
the field and render boundaries. It leaves the original game checkout and
ROM untouched. The working cursor is distinct from the vehicle ID. Holding
START on the original page keeps the hidden bank available. The Mini holds
the first cursor position on page two while the game resolves ID 4. The
normal accelerator path still advances the cabinet to transmission select.
The original compact fixture has been replaced in the game by the Mini 96 model.

Run the single-player checks with npm run test:single in client. For a
local ROM check, pass a disposable Playwright page at the patched client
origin and a local ZIP path to the function exported by
client/tools/test-selector-rom.js. It uses synthetic controls and temporary
cabinets. Close the page after testing.

| Edge test on Windows | Result at phase 21 |
| --- | --- |
| Hold START on Super Beginner | Observed 0, 2, 1, 3 in order and started with 3 |
| Mini after returning to McLaren | Super Beginner AT and Beginner Day MT, donor ID 4 |
| Return from Mini and confirm McLaren | Super Beginner AT, stock ID 7 |

Visual checks covered the arrow, second page, rotating preview, summary
and start. Full races, physical Android input, standalone handling tables
and replay support remain open. Recheck cursor offsets, instance layout and
unused tile banks when changing the pinned engine.

## Mini 96 model

### 2026-12-29 - Body, driver and materials

The [runtime GLB](../client/src/overlay/mini-cooper-s-gt.glb) is an edited
version of the project owner's Mini-Cooper-S-GT-96.glb. The Blender source
export is an authoring input and is not needed to play. Run these commands from client with Three.js r180, Python 3.10+,
NumPy, Pillow and the original input. The intermediate GLB still carries
the geometry used to generate the livery. Keep it outside the game.

~~~sh
node tools/vehicle-lab/prepare-mini.mjs /path/to/three /path/to/Mini-Cooper-S-GT-96.glb /tmp/mini-prepared.glb
python3 tools/vehicle-lab/bake-mini.py /tmp/mini-prepared.glb src/overlay/mini-cooper-s-gt.glb
node tools/vehicle-lab/mini-card.js --write
node tools/vehicle-lab/mini-card.js
npm run test:single
~~~

The baked GLB has 76,518 triangles, 40 meshes and 26 materials. It uses meters,
+Y up and +Z forward. The 16 mm lift changes the shell and interior height
relative to the axles. The donor supplies the suspension simulation.
The model keeps the original racing graphics, removes the
driver lettering and carries a white Unipart sponsor plate. The bake
places the wordmark, winged Mini emblem, inspection sticker and tow arrow
in unused atlas space. The boot shares the door's Cooper S artwork.
A red tow eye sits to the left of the exhausts in chase view. Older
prepared inputs with raised APEX GT text are supported by the same bake. The deck under the seats is open for the new cabin.

The client reads a fixed subset of GLB with translation-only pivots and
indexed geometry. Hub nodes steer the front calipers with the wheels.
Wheel nodes roll about local X using a radius of 263 mm. The GLB has
no baked motion clips. The original custom driver was retired on December 30.

The stock GTs use RGB555 reflection maps for bodywork and glass. The Mini
samples those maps from the player's running cabinet with its own normals,
paint and separate glass pass. The renderer uses the active viewport's
sun, ambient light and fog. No extracted textures are included.

The Windows Edge check used simulated inputs for 102 racing fields each
on Super Beginner and Beginner Day. Verified changing wheel angle, steering
in both directions and brake input. Inspected front, rear, side, cockpit
and race views. Run node tools/test-mini-model.js from client to check
the bundled asset and motion without a ROM. Physical mobile performance,
finish cameras and full-lap testing remain open.

### 2027-01-01 - Stage 3 artwork

The prepared GLB at b7340b1 also works as the input to bake-mini.py.
The script targets the #96 material order and fold planes. Review the
material slots and sticker regions when changing that source. The old
93,794-triangle authoring model is not a drop-in replacement for the race
asset. Rebuild the photo whenever the race GLB changes.

The first pass reduced each rolling wheel from 3,050 to 280 triangles. The tread,
shoulder and shallow lip use 20 segments. The eight spokes, center, nuts
and tire markings share a masked disc. Keep the calipers on the hubs.
A single 512 × 280 RGBA atlas carries those faces and the exterior livery.
The two flanks use separate UV islands so the numbers stay forward on
both doors. The card reader expects one unfiltered PNG IDAT. The game
decodes that same image once and uploads it per renderer. The GPU uses
the red and green vertex lanes for UV on the decal and rim surfaces.
The two passes and the 14-float vertex stride are unchanged.

The Mini shader now uses the viewport ambient and diffuse response for
the whole body and ink, with separate highlights for paint, glass and
metal. Only a matching exterior instance immediately before the donor
body is resized. The footprint ratios come from the collision bounds,
not a measurement of the shadow mesh. Keep the road transform, opacity
and height. Missing or unrelated instances are left alone.

Local checks covered the Blender import and four studio views, card
regeneration, synthetic shadow and jump packets, fold boundaries, wheel
contacts, native paint and engine patch tests. Compare the footprint,
lettering at speed, night lighting and glass in real WebGPU races and
on Android. The Blender preview cannot establish those results.

### 2027-01-01 - Mini wheel revision

Each wheel now uses 560 triangles. The raised outer lip, inset barrel,
spoke carrier, hub and cap use separate depth steps. The masked atlas
retains eight gold spokes, highlighted edges, nuts and the tire stencil.
The card baker keeps the previous palette by default. Use --refit with
--write only when a new livery requires different colors.

The exterior renderer transforms the four contact samples into body
space and matches each by its position. The road plane covers missing
samples. Each wheel and its stationary brake travel together. Compression
above 32 mm lifts the visual assembly to clear the arch. On jumps, droop
returns to rest as the distance to the road grows. This leaves the original
suspension settings, grip, wheel radius and collision volume unchanged.

From phase 22 through 27, wheel animation follows signed chassis displacement
per simulation field. Camera motion and repeated draws cannot advance it.
The private physics profile still releases after phase 23. Test with
node tools/test-mini-model.js. Real race checks remain open for uneven
surfaces, high-speed camera cuts, GOAL deceleration and the final stop.

### 2026-12-30 - Arcade driver

The Mini uses the active cabinet's animated driver and steering wheel.
The client positions up to 14 visible parts relative to the steering hub,
scales them together to 80% and moves them into the Mini's seat. The
renderer writes only the fitted instances to the GPU. The ROM and its
animation data stay local. The GLB supplies a wheel for selection and
frames without a native wheel. The selector shows an empty driver's seat.

Windows Edge tests with simulated controls verified all 14 parts in 102
Super Beginner and 229 Beginner Day race fields. Close-up camera checks
covered both steering directions. Switching through the four cabinet
views also tested partial driver visibility.

### 2026-12-30 - Mini cockpit

The cockpit packet drops the wheel axles used to identify exterior cars.
The renderer checks the local panel transforms, color tables and steering
hub instead. The bumper transition can also drop the hub. Only the Mini
uses this path. The Mini's own bonnet and instrument panel remain visible
with the cabinet's animated hands. The center dial reads the same travel
per field as the road wheels. The two smaller gauges are decorative.

At the same point on Beginner Day, the Porsche and Ferrari show mostly
bonnet, the Viper exposes its round instruments and the McLaren shows both
hands. The Mini keeps its three round dials, matte dash and low steering
wheel below the driving line. The cockpit omits the overhead sun strip.

Windows Edge with simulated controls covered the cockpit, bumper, return
to cockpit, near chase and far chase in a 395-field run. Physical Android,
finish cameras and complete races remain unverified.

## Mini collision and body motion

### 2026-12-30 - Single Player fixes

- Keep the Mini selection card while the cabinet still draws the final
  summary. On Super Beginner the card persisted for another 69 fields
  after phase 17. Use the tile signature to stop drawing it on the grid.
- With both local IDs at 4, replace the runtime bounds at `0x10d650`
  and the eight cached contact corners. The Mini shell measures 1.68 m
  across and 3.27 m long. Account for the longitudinal offset at
  `0x10d0e0` and the cabinet's negative Z forward axis. Check the donor
  signature before installing and restore only an unchanged installation.
  The shared vehicle tables, drivetrain and suspension stay intact.
- Use the rendered body matrix for the shell, driver and removal of CPU
  panels. Over a jump the road reference can sit 1.30 m below the shell.
  During a cut to bumper view the axles disappear before the steering hub.
- Advance speed vibration and cosmetic front, rear, left and right dents
  once per race field. A rising contact timer at `0x18134f` gates the
  local velocity and position corrections. Sustained contact keeps the
  same dent. Starting over clears it. Damage has no performance penalty.

Windows Edge, local ROM, simulated controls. In Super Beginner AT, hold
full throttle and set steering to 98 during fields 12 through 29 of phase
21 (center 128 otherwise). Stock bounds registered contact at field 45,
Mini bounds at 46. At field 80 the center ran 10.4 cm closer to the wall.
The left dent persisted without accumulating on each field. A separate
350-field check used a controlled vertical impulse at field 30 and cycled
through the four views. The airborne shell followed the panel matrix,
the donor stayed hidden and landing alone caused no dent. The bumper
view intentionally omits the car. Run the Node checks in
`test:single` for the selection, handling, motion and packet fixtures.
Natural jumps over full races, traffic contact on every side, finish
cameras and physical Android remain open.

### 2026-12-30 - Graphics on damaged panels

The Porsche and Ferrari use texture IDs for their racing graphics. In the
pre-bake Mini GLB, the number field, digits and sponsor marks were separate meshes.
Applying the same nonlinear offset to every vertex left broad triangles
spanning dents in the underlying panel. This could hide smaller lettering.

The authoring pass now cuts each layer at the same body-space folds. The
vertex shader compresses the ends, folds the side between the arches and
adjusts the normals for lighting. Lift fades up the pillars to keep the
roof straight. The tires and control joints stay rigid. After removing
zero-area faces, the mesh grew from 61,958 to 93,794 triangles. Retest the cost on
physical Android. See the [art guide](vehicle-art-guide.md).

In a fresh Super Beginner AT run on Windows Edge, hold full throttle and
steer at 255 from field 14 through 55. Contact at field 51 produced front
and right damage weights of 0.808 and 0.809. Inspect field 70 in isolation
using its recorded weights, then zero the weights for the comparison view.
These weights describe the visual response, not a measure of car health.
Five additional synthetic views with all four damage weights at maximum
covered both flanks, the rear window, the roofline and the spoiler.

## Local chassis adapter

### 2026-12-30 - Expansion identity and Mini physics

The immutable catalog in `client/src/overlay/vehicles.js` owns the four
expansion keys. Selection carries the active catalog entry into the race.
Local history stores vehicleId alongside the display name. Usage counts
resolve old names, and record updates merge both generations of best times.
The cabinet still boots a Porsche at slot 4. Never infer a Mini from 4 alone.
Replay, Ghost Battle and linked play remain disabled for this vehicle.

The pinned cabinet uses a shared parameter column at 0x657e0 with 16-byte
spacing. At grid initialization the adapter checks the local IDs, table
signature, hull and axle. It builds a private column in an observed empty
range at 0x13f800, points only 0x181490 at it and updates the local caches.
The area is empirical and has no allocator guarantee across engine builds.
If occupied, the adapter declines installation. If an owned value changes
unexpectedly, release the remaining unchanged values and fall back to the
earlier velocity adjustment. Revalidate on every engine update.

The current fictional tune uses 960 kg, four forward gears, a final drive
of 3, separate spring and damper settings and an RPM-to-torque curve.
Forward force uses gear ratio, wheel radius, arcade scaling and drag.
The correction runs during stable powered travel. Braking, neutral, hard
contacts, banks and airborne recovery retain cabinet behavior. AT and MT
target 1.34 and 1.38 travel units per field. They are not hard clamps.
The stock solver and audio path remain in use. Torque and suspension
values are gameplay settings, not manufacturer measurements.

The four fixed axle anchors start at 0x10d0e8 with stride 0x108. The
GLB wheel centers are at lateral ±0.731 m and longitudinal ±1.018 m,
with a rolling radius of 0.263 m. Ground contacts start at 0x18130c.
Do not write the working list at 0x10d8b8. Impacts reorder it and remove
unloaded wheels. Treating it as fixed caused a fallback on Medium at field
433 and Beginner Night at 369. Collision corners must follow changes to
the center of gravity even if their previous bytes still match.

Run npm run test:single and npm run test:profiles in client. The local
test-selector-rom.js harness checks both transmissions, the next racer's
pointer, actual contact spacing, the secret bank and stock return. Use
a disposable page at the patched origin and a locally supplied ROM.
Future entries need their own measured parameters, model adapter and
selection art before enabling them. Check native slot compatibility first.

Windows Edge with a local ROM and simulated inputs, pinned build 8c0e87b9.
The final five-course run sampled 720 fields per course, 3,600 total.
Medium, Expert and Beginner Day used AT. Beginner Night and Super Beginner
used MT in fourth. All samples retained the private local column, the
original next-racer column and a recognized exterior body. A separate
Medium MT start from rest engaged first through fourth on fields 1, 99,
179 and 298 after direct gear inputs on 0, 98, 178 and 297. Super Beginner
AT downshifted to third under braking and returned to fourth under power.
These were short runs, not completed races. The speed target comparison
used synthetic fourth-gear samples. Full-lap balance, long sessions and
physical Android performance remain open.

## Stage 2 Single Player

### 2026-12-31 change log

- 16–21. Added a disposable Playwright race helper with a grid follower for Medium, a bus passing input for Super Beginner, controlled traffic approaches, body recognition and finish clock checks. These inputs exist only in the test helper.
- 22–23. Replaced the number placeholder with a native palette render of the #96 GLB. Run node tools/vehicle-lab/mini-card.js --write from client after a model change. Selection and confirmation use one card. The gearbox selector uses the Mini ratings, including the outgoing transmission field.
- 24. Mixed an original four-cylinder tone into the local speaker ring at two firing pulses per revolution. The game still supplies the underlying engine audio. The layer follows the accelerator and RPM and shares the cabinet output volume. No samples or additional playback clock.

### Race evidence

Windows Edge, pinned client 8c0e87b9, local ZIP, simulated inputs, AT, Standard. Nine finishes, 34 laps. Countdown extended for unattended runs. No change to race progress, car pose or AI. A straight wheel timed out on Medium and could get pinned behind the bus on Super Beginner. Use the controls below to reproduce the successful attempts.

| Course | Laps | Forward fields | Reverse fields | Input |
| --- | ---: | ---: | ---: | --- |
| Beginner Day | 4 | 19,546 | 18,164 | Full throttle |
| Beginner Night | 4 | 20,183 | 14,790 | Full throttle |
| Medium | 3 | 10,443 | 10,473 | Follow the moving grid |
| Expert | 3 | 37,114 | 21,476 | Full throttle |
| Super Beginner | 6 | 20,425 | Unavailable | Steer away from the bus at low speed |

These are counts of phase 21 fields, not leaderboard times. All nine kept the private chassis through racing and retained the Mini identity into phases 22 and 23. The first six Day, Night and Expert runs checked lap crossings and phase transitions. The later Medium and Super Beginner runs also checked the official clock and identified an exterior in all 250 observed finish fields each. A separate Day Time Lap finish passed those stronger checks too. Super Beginner WebGPU screenshots showed the Mini in the GOAL camera cuts. No exhaustive pixel check of every jump or every camera was performed.

From client, require tools/test-mini-race-rom.js. Call run.matrix(pageFactory,zipPath) with a fresh Playwright page at the patched origin per run, or run(page,zipPath,options) on a disposable page. Use course 1 with followGrid enabled or course 4 with passBus enabled. For partial runs use fields or lapLimit. The helper returns cumulative lapCrossings separately from the official finish clock. The stricter matrix wrapper was added after the individual runs.

### Balance probes

Beginner Day AT, same wheel input. Use lapLimit 1 for the first lap. For recovery use timeLap true, brakeFields 75 and fields 450. Compare samples 7, 8 and 30 (fields 70, 80 and 300). Speeds are arcade distance per field. Lower braking speed means more speed shed. Contact counts include repeated scrapes.

| Car | First lap fields | Speed at 70 | Recovery gain 80–300 |
| --- | ---: | ---: | ---: |
| Mini | 3894 | 0.8500 | 0.4330 |
| Porsche | 5268 | 0.8803 | 0.2870 |
| Ferrari | 4899 | 0.8319 | 0.3295 |
| Viper | 5114 | 0.9143 | 0.2782 |
| McLaren | 5039 | 0.8302 | 0.3573 |

The straight-wheel test rewards wall recovery. Keep the current tune pending clean human laps. In Standard at field 90, Mini AT/MT measured 1.341/1.381 versus Porsche 1.500/1.506 before traffic. At field 150 the Mini speedometer matched its 278/286 km/h labels. The rolling start, gravity and impacts can exceed the powered targets. These measurements establish the relative order on this straight, not absolute maxima.

Use course 0, fields 320 and contactTest front or rear. The two probes held close alignment for 95 and 20 fields, with no missing body. The contact timer did not fire in either close formation. Super Beginner logged 40 front, 7 rear and 23 left proximity candidates at timer rises. Proximity alone cannot distinguish a wall from a vehicle impulse. Keep dedicated impact attribution, human handling, speaker listening and physical Android checks open.

### 2027-01-01 - Mini camera revision

Cockpit recognition measures lift along the road normal and checks the
paired panels and steering hub or bumper pose. After GOAL the car remains
selected through phase 27 even if the cursor changes. A cursor mismatch
releases the chassis. The finish renderer prefers the opaque view containing a body vertex.
When that match and the full world view are absent, the finish
renderer uses the largest opaque non-sky draw by vertex count.

Run `npm run test:single` in client. Live validation remains open. Follow
the bonnet and dashboard through takeoff and landing, then check the
podium, scrolling credits and return to a stock car.

### Mini drift recovery and traffic pace

The lateral assist fades between lateral/forward speed ratios of 0.035
and 0.175. At full slip it retains 8% of its original strength. Recovery
takes 24 eligible fields. The engine adapter also fades longitudinal
compensation during slides. Steering input and gearing stay unchanged.

In local Standard and Endurance races with the private chassis mounted,
the adapter eases fast opponents toward 101.5% of the Mini's AT or MT
target. This is a soft correction, at most 0.004 per field, with no
minimum speed. It only affects forward, stable motion consistent with
the measured displacement. The candidate GT columns at 0x657e0 through
0x657ec are inferred from the table stride. Unknown columns are skipped.

Run npm run test:single in client. Synthetic checks cover both slide
directions, assist recovery, missing chassis, both gearboxes, contact,
reverse, slower traffic, Time Lap and finish. In live races verify the
columns and velocity response, then compare straight speeds and clean
lap gaps with the previous build. Check drift exits on banked curves.

### Mini rear impacts and wing

Rear deformation reaches 0.19 m at full damage below the window seal
and fades out at roof height. Joint 7 isolates the baked wing trim,
stripe and graphics by material and position. Recheck this mask if
rebaking the GLB. The bracket bases follow the boot. The blade pitches
with rear damage and leans toward the inferred impact side. A centered
hit adds pitch without adding lateral tilt. The signed lateral impulse
is an estimate, not a measured contact point.

Run npm run test:single and node tools/vehicle-lab/mini-card.js in client.
Check rear-center and both corner impacts in chase view, including decal
alignment and bracket attachment. A new race must start undamaged.

### Mini skid mark alignment

The local renderer keeps the latest 360 race poses and matches dark CPU
triangle pairs against both ends of a donor tire path. It translates
matching edges to the Mini axle and half-track in world space, preserving
the native ribbon width and timing. Only the upload copy is changed.
The assumed ribbon format and donor centers are provisional. Check a live
capture for front and rear marks during braking, slides and camera changes.
Other packet formats and marks older than the pose history are not corrected.

## Mini factory colors

2027-01-02. Single Player now uses Player Number for the Mini selection card,
rotating preview and race model when Custom Paint is off. P1 uses the original
GLB. Enabling Custom Paint restores the previous rendering path without
writing to GT Studio profiles. This change does not add a Mini editor or
multiplayer support.

| Player | Body | Roof and stripes | Wheels |
| --- | --- | --- | --- |
| 1 | British Racing Green #165B33 | Ivory #F3EFE2 | Gold |
| 2 | Red #D92128 | White | Silver |
| 3 | Blue #174BC1 | White | Gold |
| 4 | Yellow #FFCE16 | Black | Graphite |
| 5 | Old English White #F5F0DC | Green | Gold |
| 6 | Purple #7136A5 | White | Silver |
| 7 | Orange #F46B16 | Black | Graphite |
| 8 | Black #20232B | Red | Gold |

After changing the palette in vehicles.js, run
`node tools/vehicle-lab/mini-card.js --write` from client. Check P4, P2, P1
and Custom Paint on in sequence to catch stale rim or card colors.
