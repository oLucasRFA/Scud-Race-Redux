# GT Studio

In Online and LAN rooms, the host controls [Allow custom colors](playing.md#online-and-lan-colors).
Set your active design before joining. A host can switch the room to arcade
colors without changing anyone's saved designs.

Open **Main Menu → GT Studio** after importing your ROM. All four GT cars
are available before your first race. Highlighting GT Studio starts preparing
the showroom. A blue and orange ring appears if the selected car is still
loading. You can edit during this step. Complete poses are cached on this
device, and the next visit restores the selected car first. Changing the
ROM or clearing site data can require a fresh capture.
Select a car, then **Primary**, **Secondary** or **Wheels & tires**. Each change previews
immediately. **Apply** saves it to the active profile. Back discards the draft.
**Stock** restores one channel when you apply it. **Factory reset** restores
the entire active design after confirmation and keeps your five saved liveries.

| Action | Standard gamepad | Keyboard |
|---|---|---|
| Move or adjust | D-pad or left stick | Arrows |
| Accept / Back | A / B | Enter / Esc |
| Change car in editor | LB / RB | Q / E |
| Inspect / Return to editor | Click right stick / B | I / Esc |
| Rotate / Auto spin | Right stick / X | J and L / Space |
| Toggle factory comparison | Y | C |
| Undo / Redo in editor | LT / RT | Z / Y |

In the color editor, move up or down to select hue, saturation, value or
the swatches. Left and right adjust the selection. Hold to speed up, then
tap for fine adjustments. Accept on a slider to apply the draft.

For exact HEX entry on a gamepad, press LB or RB in the color editor. Use
left and right to select a digit and up and down to change it. A applies
the design. B returns to the sliders with the draft intact. Q/E provide
the same precision mode on the keyboard. With a
mouse or touchscreen, drag across the color square and hue strip, tap a
swatch or type six HEX digits. The left sample shows the starting color.
The right one follows the edit. Rotate by dragging the car. **Inspect**
expands the preview without applying the draft. Compare and rotate in this
view, then go back to continue editing. In **Race number → Digits**, use left and
right or type two digits on the keyboard.

Single Player's **Custom Paint** switch controls whether saved overrides
appear on the track. It does not disable the studio or erase your designs.

## GT factory paint references

These HEX values are editable starting points inferred from screenshots of the
four selectable GT cars in Scud Race Plus. They are not official Sega palette
values. The original in-game liveries remain the factory default until a local
override is chosen.

| Car | Primary | Secondary | Reference |
|---|---|---|---|
| Porsche 911 GT2 #22 Elf Haberthur Racing | Yellow `#FFD330` | Red `#C92F35` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/187.jpg) |
| Ferrari F40 GTE #27 Ennea/Igol | Yellow `#F5DC20` | Blue `#183F8A` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/185.jpg) |
| Dodge Viper GTS-R #32 Viper Team Oreca | White `#F2F0E9` | Blue `#2861A8` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/191.jpg) |
| McLaren F1 GTR #2 Gulf Racing | Blue `#174778` | Orange `#F07828` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/186.jpg) |

## How the client identifies paint

The two paint areas often have the same white vertex tint. Their factory
colors come from adjacent 128 × 128 reflection maps. The table gives the
packed texture words observed with the pinned renderer and a local
Scud Race Plus ROM. The Ferrari stores its yellow primary in the second slot.

| Car | Selection primary | Selection secondary | Race primary | Race secondary |
|---|---|---|---|---|
| Porsche 911 GT2 | `0x4800400` | `0x4800480` | `0x4a00400` | `0x4a00480` |
| Ferrari F40 | `0x4800680` | `0x4800600` | `0x4a00480` | `0x4a00400` |
| Dodge Viper GTS-R | `0x4880400` | `0x4880480` | `0x4a00400` | `0x4a00480` |
| McLaren F1 GTR | `0x4880600` | `0x4880680` | `0x4a00400` | `0x4a00480` |

During selection the texture pair identifies the model. During the race
the player uses a shared pair, so the client reads the active GT car from
RAM. The studio preview uses the same mapping as selection.

The client tags opaque, textured body triangles in a copy of the CPU vertex
stream. The Viper's front bumper continues the stripe with a non-specular
material (`0x700031`) that also follows **Secondary**. It packs RGB into the upper 24 bits of the
micro-texture field and preserves the low byte. The shader replaces the
factory hue while retaining reflection brightness, highlights and scene
lighting. Glass uses the third reflection map. The F40 and McLaren share that
map with lamp covers, which the client filters by opacity or local position.
Decal and number colors apply to the selected car's model instances. With no override
the renderer uploads the original data.

## Selection thumbnails

The four pictures are part of the game's 496 × 384 front layer. During car
selection and confirmation the compose shader reads that layer in HUD
coordinates. It uses a mask around the body panels and the factory colors
to separate the two paint areas. It reads the original card border to keep
the game's highlighting and dimming. The mask is specific to the pinned
game layout. The 2D pictures retain their own shading, so small details
may differ from the 3D models.

The studio supplies both paint overrides for every card in display order
(Porsche, Ferrari, Viper, McLaren). Each channel keeps the original pixels
until the player chooses a color. The same shader runs with CPU and GPU tile
generation. No ROM images are bundled with the client.

## Checking both colors with a local ROM

Run `npm run test:paint` from `client` to check the mapping with synthetic
vertices. Then use a local ROM ZIP to verify the rendered result. Keep
the ROM out of the repository and CI artifacts.

1. Open **Main Menu → GT Studio**. Choose **Factory reset** and confirm.
2. Rotate each car and compare the two factory areas with the table above.
3. Apply magenta (`#FF00FF`) to primary only. Reset and apply green
   (`#00FF00`) to secondary only. Each change should affect a different
   area. Apply both. Enable **Custom Paint** in Single Player and select
   **Start race**. Choose a course and compare the thumbnail, rotating model and studio
   preview. Move the cursor across all four cars and check the highlighted
   and dimmed pictures. The names, frames and backgrounds should stay intact.
4. Confirm the car and transmission. Compare the paint during the opening
   camera sequence and while driving. Check that the windows, sponsor
   logos, lamps and other cars retain their original appearance.
5. Repeat for all four GT cars. Restart with saved paint and try **Factory reset** on one car. Only that thumbnail and its 3D paint should reset.

## Save and share a paint job

Highlight a saved slot in **My liveries** to preview the design without
changing the active paint. Choose an empty slot and **Save here** to keep
the active design. Overwriting or deleting a
saved design requires confirmation. **Load** applies the entire design.
**Delete** keeps the active design. Undo and redo affect the active car's
edits only. The undo history lasts for the current page session.

Use **Paint code → Copy code** to share a design. In the import field,
paste the code or select **Paste**, then choose **Import** and confirm the
vehicle. Clipboard access depends on the browser. For example,
`SRP1-0-FFD330-STOCK` sets the Porsche primary to yellow and restores the
factory secondary. No login, seed, unlock or ROM data is part of the code.

An optional `-X` suffix stores each edited detail as a one-digit hexadecimal
index followed by six RGB digits. Indices 0, 1 and 2 identify windows, ink and
plate. The remaining indices follow the car's decal list. For example,
`SRP1-1-STOCK-FF2970-X00EBBFF` gives the Viper pink stripes and cyan windows.
Earlier codes load with stock detail colors.

## Team garage

Connect to a slot and open **Items → Team garage**. Select a vehicle in the
GT Studio first. **Share selected car** sends one code for that vehicle
to the team's Archipelago DataStorage key. A new share replaces the slot's
previous design for that car. **Unshare selected car** removes the entry.
Use **Refresh** on another device or team slot, select a design and press
**Apply to my car**. This changes only the local paint. Save your existing
colors to a preset first if you want to keep them.

Publishing is optional. The team selector is a convenience filter. Anyone
with access to the room's DataStorage may see or modify codes. No files,
account details or ROM data are part of a design.

## Paint finish

Select **Standard**, **Matte** or **Metallic** in the studio. Each finish works with
stock colors, custom colors or a mix of both on the 3D preview, selector
model and race car. Leave both color channels on **Stock** to change only
the finish. **Standard** restores the original factory shading on stock panels.
Matte softens reflections. Metallic increases contrast and highlights. Decals
and the flat selection cards keep their original shading.
Presets and share codes carry the finish with the colors. Old codes load as
Standard. **Factory reset** clears the finish and both color overrides.

## Wheels and tires

Open **Wheels & tires** in GT Studio or the split-screen editor. **Rims** sets
both axles. Use **Rear override** to give the rear pair a different color.
Reset that override to match the front again. **Sidewall** colors the outer
face of each tire and **Tread** colors the surface that touches the road.
These choices are cosmetic and do not affect grip or handling.

In GT Studio, choose **Stock** and **Apply** to clear one color. Presets and
share codes store all four colors. Existing rim-only designs still color both
axles and leave the tires unchanged. Flat selection photos still show body
colors only.

## Race numbers

Choose **Race number → Digits** and select **00** through **99**. Use
**Restore original** and **Apply** to restore the factory digits. Choose
**Number ink** or **Plate color** to change either color independently,
even with the factory number.

The studio, 3D selector and race use the car's existing number plates.
Custom digits fit inside the factory number field. The decal keeps its
border, sponsor strips and shading. The wider plate uses larger numerals.
Rotate the preview to see the door. The chase camera can hide the plates.
The flat selection cards still show the original markings.

Presets and the team garage share the number with the rest of the design.
For example, `SRP1-0-STOCK-STOCK-N07` gives the Porsche number 07 with
factory paint and wheels. Codes without the number suffix restore the
original race number.

## Windows and decals

Use **Window tint** to color the glass while keeping its transparency.
Open **Decals** and pick a thumbnail. Each GT has seven editable graphics
including the windshield banner, except the F40 which has eight. Changing
one graphic affects every copy of that design on the car. For example, the
Viper's Cica logos on the hood and doors share a color. Use **Stock** and
**Apply** to undo just that tint. Flat selection cards show body colors only.

In split screen, open **Customize cars → Glass & decals**. Use left and right
on **Decal** to choose a graphic, then adjust **Decal tint**. The same page
includes **Windows**, **Ink** and **Plate**. Save with **Apply & return**.

## Back up your designs

Use **Settings backup → Export backup** to keep the saved paint colors,
finish, wheel color, number, ink, plate, glass, decals and five presets per car.
**Import backup** applies the saved settings immediately. Import only
updates fields present in the file, so older backups leave newer options
untouched. An invalid number or a preset for the wrong car cancels the import.


## Local integration test

With the client running on its default loopback port, run
`node tools/test-gt-studio-rom.js /path/to/your.zip` from `client` in an
environment with Playwright and Chromium. Override `CHROMIUM_PATH` and
`SCUDAP_PORT` if necessary. This optional test runs in a fresh browser
profile, supplies a virtual standard gamepad, checks all four models,
cancels and applies edits, loads presets and imports a code. It also checks
the identity of the original arcade session. No ROM is included in CI.
