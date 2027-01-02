# Vehicle art guide for Scud Race Redux

Use this when starting a car or resuming a session without the conversation.
The [vehicle roadmap](redux-roadmap.md#custom-vehicle-expansion-prototype) owns the
roster, handling goals, reference links and default colors. This guide covers
how to build and review original art. Lucas approves changes to the design.

**Resume here** — [Mini integration findings](#mini-integration-findings)
cover the first playable prototype. The [lab notebook](vehicle-lab.md#mini-96-model)
contains the export command, measurements, test scope and earlier experiments.

## Start with the race camera

1. Read the car's roadmap entry. Pick three things a player must recognize
   from behind. Draw the side profile with the axle centers, glass line,
   overhangs and roof height marked. Check the wheelbase against a period
   reference before adding trim.
2. Block out the car in one color. Look from the side, low front three-quarter
   and elevated rear three-quarter. Check the shadow alone. If the outline
   depends on badges or decals, correct the proportions first.
3. Add the dominant color, one contrasting shape and the wheels. Check the
   rear at about 160 pixels wide on light and dark backgrounds. This is a
   review heuristic. It is independent of the game's resolution.
4. Add the lamps, window seals, intakes and number. Turn the car under a
   fixed light. Keep only details that improve the silhouette, motion,
   color separation or a close GT Studio view.
5. Save the source, reimport the export and compare the same angles.
   Record what was actually tested. A Blender render cannot verify the
   race renderer, paint editor, collisions or handling.

## What to take from the original four

Use the [GT Studio reference table and gameplay captures](paint-customization.md)
for visual comparisons. The pairs describe editable swatches inferred
from gameplay screenshots. Use them as starting colors before lighting. Compare
large areas instead of matching a bright highlight pixel.

| Reference | Color relationship | Lesson for a new car |
| --- | --- | --- |
| Porsche 911 GT2 | Yellow + red | Keep the roof arc, wide rear haunches and wing distinct at distance. |
| Ferrari F40 GTE | Yellow + blue | Let the wedge, squared tail and integrated wing frame the rear. |
| Dodge Viper GTS-R | White + blue | Carry the paired stripes over changes of plane without jumps at seams. |
| McLaren F1 GTR | Blue + orange | Use a strong accent to describe a very low nose and a wider tail. |

These are artistic observations. The following construction choices are Redux
recommendations. No original per-car triangle count, wheel segmentation,
texture budget or proprietary assembly hierarchy is assumed here.

## Shape, shading and materials

- Spend silhouette edges on fender lips, roof corners, the outline of the
  glass, tire shoulders, spoilers and the front splitter. Use broad panels
  between them. Keep wheel centers fixed while adjusting arch clearance.
- Let highlights travel across the hood and shoulders with smooth normals.
  Split normals at panel steps, glass seals, openings and aero edges. A narrow
  bevel can catch a bright line. Avoid rounding every cut into a soft blob.
- Look for one broad, moving reflection and a clear dark side on glossy paint.
  Keep color visible in shadows. Use a cooler, darker reflection on glass,
  bright lamp cores with dark surrounds and subdued rubber. Reserve the
  strongest flashes for painted crowns, metal lips and lamps.
- Give the cockpit depth with a seat silhouette, dash and cage. Keep the
  interior darker than the glass. Avoid a bright second scene inside the car.
- Place geometry where parallax or the outline changes. Use graphics for
  lettering, small vents and fine surface lines when preparing a race version.
  Check filtering at distance. Avoid forced pixelation, dense scratches,
  heavy ambient occlusion and reflections baked into the body color.
- Leave space around a large number. Face lettering outward on both doors.
  Use original graphics. Never distribute extracted game meshes, ROM
  textures, team logos or photographs with a new asset.

### What the current code establishes

[GT Studio](paint-customization.md) documents adjacent 128 × 128 reflection
maps for the two paint colors and a third map used by glass. Some lamps
share the glass map on the F40 and McLaren. That size applies to those maps
only. Preserve separate lamp and glass controls in new work. Check the
[paint helpers](../client/src/overlay/paint-utils.js),
[studio renderer](../client/src/overlay/studio-renderer.js) and
[pinned Real3D shader](https://github.com/oLucasRFA/scudrace-plus-web/blob/8c0e87b9e846fc14cb1e6c2f6568bdc50120c925/shaders/r3d.wgsl#L252-L315)
before proposing a runtime mapping. A glTF material is a visual proxy.
Matching its roughness value alone will not reproduce the arcade lighting.

## New roster palette and shape checks

Use sRGB hex inputs. Convert them to linear values when an authoring API
expects linear RGB. If this table drifts, follow the roadmap and update it.

| Car | Primary / secondary | Other colors | Preserve at a glance |
| --- | --- | --- | --- |
| Mini Cooper S GT | `#165B33` / `#F3EFE2` | `#E7BD37` rims, `#252525` trim | Square upright cabin, tiny overhangs, separate round lights, broad arches |
| Skyline GT-R LM R33 | `#C51C30` / `#F4F4F4` | `#262626` trim | Long coupe, high rear deck, paired circular lamps on each side |
| Lotus Elise GT1 | `#F6D027` / `#222222` | `#EEEEEE` detail | Low nose, compact canopy, deep side intakes, broad wing |
| BMW M3 E36 GT2 | `#F4F4F4` / `#3399DD` | `#253887` and `#DC2539` graphics | Upright coupe, twin kidneys, rectangular lights, stepped trunk |

### Mini Cooper S GT / High Grip

Use the 1990s classic Rover Mini as the reference. The GT preparation is
fictional. See the [BMW Group timeline](https://www.press.bmwgroup.com/united-kingdom/article/detail/T0330170EN_GB/classic-mini-timeline%3A-1959-2000)
and the [roadmap](redux-roadmap.md#custom-vehicle-expansion-prototype).

- **Front.** Keep the headlights proud of the fenders, with smaller indicators
  below. Frame a horizontally slatted grille. Follow the hood crown with
  twin ivory stripes. Leave air between the grille, oil cooler and splitter.
- **Side.** Use a short hood, near-vertical pillars, a generous glass area and
  gold wheels pushed toward the corners. Lower the sill and widen the track
  without chopping the roof. Keep a visible dark gap around the tires.
- **Chase view.** Preserve the ivory roof edge, green boot lid and upright
  corner lamps. Keep the wing compact enough to see the rear window. Let
  the track width and low stance suggest stability. Keep the Unipart plate
  legible between the vertical lamps, with Cooper S below it. High Grip is a handling
  target, never a reason to distort the steering geometry.
- **Open design choices.** Number, typography, extra accent lines, wheel
  design and aero details need visual review. Keep them editable. Record
  approvals in the next handoff.

## Mini integration findings

**December 30, 2026 · Single Player** · `mini-cooper-s-gt` · #96.
The working baseline is the [bundled GLB](../client/src/overlay/mini-cooper-s-gt.glb).
Keep the owner's Blender export as the input to the [preparation script](../client/tools/vehicle-lab/prepare-mini.mjs).
Running the script on its own output would repeat the shaping and interior work.
The original Blender project is not required to play.

### Match the arcade at driving distance

Compare on Beginner Day at the same point after the rolling start, with the
same aspect ratio and camera. The Porsche and Ferrari show mostly bonnet.
The Viper exposes round instruments. The McLaren frames both hands around a
central wheel. The Mini keeps three dials low in the frame, a matte fascia
and a strip of green bonnet. Only the center speedometer moves. Check its
direction under braking and confirm the red marks sit on the high-speed side.

| Symptom | What worked on #96 | Check on the next car |
| --- | --- | --- |
| Boxy highlights or floating graphics | Crown the bonnet and roof, soften the arches and apply the same deformation to glass, normals and decals. Keep door graphics flat. | Sweep the light across the roof and inspect numbers at chase distance. |
| Cabin hidden behind glass | The source had a solid deck across the beltline. Open it on existing loops. Draw opaque surfaces first and outward-facing glass last without depth writes. | Inspect both sides and the rear shelf. Check that the glass reflects while the driver stays visible. |
| Wheels float or brakes spin | Raise the shell and interior 16 mm together. Keep the tires tangent to the ground. Roll the wheels around local X, steer the front hubs and keep calipers on the hubs. | Measure the new tire radius. The Mini uses 263 mm. Integrate travel once per emulated field. |
| Driver overlaps the headrest | Remove the duplicate pilot. Move the entire seat, trim and belts together. A partial vertex selection stretched 32 triangles. | Inspect the seat edges and both hands at full lock and during a gear change. |
| Roof or sun strip blocks the HUD | Keep the roof intact outside. In first person, omit the glass pass and clip overhead and rear geometry. Hold the eye inside the cabin during the camera cut. | Check the horizon, side pillars and mirrors throughout the transition. |

### Runtime boundaries that matter

- **Selection.** [The selector](../client/src/overlay/redux-cars.js) uses a
  page and cursor separate from the cabinet vehicle ID. Page two starts
  after McLaren. The Mini still resolves to Porsche ID 4. Preserve the
  START secret bank, return to McLaren, transmission and confirmation.
  The selector supplies no driver, so keep an empty seat and preview wheel.
- **Rendering.** The [renderer](../client/src/overlay/compact-renderer.js)
  accepts translation-only pivots and indexed triangles. Bake rotations and
  scale. Use meters, +Y up and +Z forward. Cabinet X and Z are reversed.
  The baked export has 76,518 triangles, 40 meshes and 26 materials.
  Use the [two-step export](vehicle-lab.md#mini-96-model). Keep the
  UV-mapped wheel faces and decals in the embedded PNG. The two door
  layouts must read correctly from outside, with both numbers forward.
  Treat these as measurements for this asset. Sample the running cabinet's
  reflection maps and match its sun, ambient light and fog.
- **Impact folds.** Cut the final model in body space after shaping it.
  Split the door, trim and textured decal panels along the same planes. Preserve their small depth offsets. Rebuild the GLB and
  check the fold planes in `test-mini-model.js` when changing the shader.
  Inspect both sides at grazing angles and under full compression. Fit
  the entire car in the frame, including mirrors, splitter and rear wing.
- **Driver.** Exterior packets can carry 14 animated parts before the
  shadow and a steering hub after the road wheels. Fit the parts around
  that hub as a group. The Mini uses 80% scale and a GLB mount at
  (0.31, 0.906, 0.245) m. Re-measure both for another cabin. Disable
  interpolation from the donor's previous pose on adjusted instances.
  Preserve the native shifter reach across the centerline.
- **Camera.** The four-wheel matcher fails in cockpit view. Match the
  local panel transforms, color tables and hub. The interior can send
  only four arm parts and no shadow. The bumper transition can omit the
  hub too. Recheck these signatures for each donor and engine revision.
  Replace both CPU-painted panels and GPU instances. Leave rivals intact.
- **Physics and identity.** Bind each GLB to a stable Redux key. Match
  half-track, axle offsets, tire radius and [collision bounds](vehicle-lab.md#local-chassis-adapter)
  to the exported mesh in meters. Measure world contacts after a rolling
  start. The cabinet can drop unloaded wheels from its temporary contact
  list. Never treat its order as the permanent suspension layout.

### Reproduce and continue

From `client`, run `node tools/test-mini-model.js`, `node tools/test-mini.js`
and `node tools/test-engine-patch.js`. Follow the [selector test](vehicle-lab.md#arcade-selection)
with a local ROM. Check cockpit → bumper → cockpit → near chase → far chase.
Compare steering, braking, gear changes and the hood color at each cut.
Windows Edge with simulated controls covered 395 fields in the camera run.
The four stock references used the same course. Physical Android, a full
race and finish cameras remain open. Next, repeat these checks through the
finish before using the Mini as the template for another body.

## Assembly and handoff

Suggested authoring convention for new work, subject to the importer.

| Group | Contract to check |
| --- | --- |
| Body | Document units, forward axis, ground plane and axle centers. Use a common vehicle root. |
| Running gear | Four independent wheel pivots at hub centers. Front steering turns around local up and rolling uses the axle. Keep fixed calipers out of rolling meshes. |
| Paint | Independent primary, secondary, accent, trim and wheel finish. Keep sidewall and tread addressable separately. |
| Glass and lights | Separate windows, headlamps, indicators and rear lenses. Recolor the body and confirm each one stays intact. |
| Graphics | Keep the number field, digits and other markings independent. Check winding, mirrored text, clipping and flicker. |
| Presentation | Exclude floor, lights, cameras and reference objects from the exchange asset. Keep an editable Blender source. |

Record triangle and material counts after export. Compare variants on the
target renderer before setting budgets. Maintain the original IDs, saves,
replays and paint codes. Use the [Mini prototype](#mini-integration-findings)
as a reference. Keep new roster entries in review until their own asset
path, cockpit fit and vehicle identity have been checked.

### Resume a review

Copy this checklist into the handoff with the asset revision.

- [ ] State the vehicle key, reference links, author, source file and export.
- [ ] List the approved palette and the artistic choices awaiting approval.
- [ ] Attach matching front, side, rear and chase views. Label concept,
      reimport and in-game captures separately.
- [ ] Check wheel movement, ground contact, outward normals, panel gaps,
      lighting response, decal readability and independent recoloring.
- [ ] Record dimensions, axis convention, mesh counts, exporter version,
      known defects, untested platforms and the next decision for Lucas.
