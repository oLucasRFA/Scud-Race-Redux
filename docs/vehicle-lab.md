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
