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
heading and lateral velocity, and exclude collisions. No independent grip
parameter, fifth engine slot or custom collision shape is confirmed.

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
