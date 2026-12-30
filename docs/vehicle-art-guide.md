# Vehicle art guide for Scud Race Redux

Use this when starting a car or resuming a session without the conversation.
The [vehicle roadmap](redux-roadmap.md#custom-vehicle-expansion-prototype) owns the
roster, handling goals, reference links and default colors. This guide covers
how to build and review original art. Lucas approves changes to the design.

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
  the track width and low stance suggest stability. High Grip is a handling
  target, never a reason to distort the steering geometry.
- **Open design choices.** Number, typography, extra accent lines, wheel
  design and aero details need visual review. Keep them editable. Record
  approvals in the next handoff.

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
replays and paint codes. The [planned integration](redux-roadmap.md#asset-direction-and-integration)
still requires a verified asset path. Do not register or replace a playable
car as part of an art review.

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
