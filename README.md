<p align="center">
  <img src="readme/menu-logo.png" width="540" alt="Scud Race Redux">
</p>

<p align="center"><strong>WINDOWS &nbsp; / &nbsp; ANDROID &nbsp; • &nbsp; 1–4 LOCAL DRIVERS</strong></p>
<p align="center">
  <a href="#start-playing"><b>START PLAYING</b></a> &nbsp; ／ &nbsp;
  <a href="#inside-redux">GALLERY</a> &nbsp; ／ &nbsp;
  <a href="#from-arcade-to-redux">FEATURES</a> &nbsp; ／ &nbsp;
  <a href="docs/redux-roadmap.md">ROADMAP</a>
</p>

<img src="readme/divider.svg" width="100%" alt="">
<img src="readme/redux-road.png" width="100%" alt="A custom Porsche 911 GT2 throwing sparks along the waterfront on the Beginner course">

**Scud Race Redux** is a fan-made way to play Sega’s *Scud Race Plus* on Windows and Android. Take a GT car through the original arcade courses, race three friends on one PC, or save a Time Lap run and chase your own ghost.

The project grew out of [Scud Race Plus Archipelago](https://github.com/oLucasRFA/Scud-Race-Plus-Archipelago). You can play locally without an Archipelago account or server.

> **Bring your own complete Scud Race Plus ROM ZIP.** The game data is not included in this repository or its builds.

## Start playing

1. **Get the client.** Check [Releases](https://github.com/oLucasRFA/Scud-Race-Redux/releases) or the latest successful [manual build](https://github.com/oLucasRFA/Scud-Race-Redux/actions/workflows/build.yml) for `windows-client` or `android-apk`. If no build is available yet, follow the [build guide](docs/building.md). Android users should check the [WebView requirements](client/android/README.md).
2. **Choose your ZIP.** The client verifies the file and saves a local copy for future launches. Use **Change ROM** to switch it later.
3. **Press Start** during the arcade demonstration. Press any button on the title screen, then choose **Single Player** for your first race.

## Inside Redux

<table>
<tr>
<td width="50%"><a href="readme/redux-main.png"><img src="readme/redux-main.png" alt="Redux main menu with Single Player selected"></a><br><b>01 &nbsp; / &nbsp; MAIN MENU</b><br>Browse modes with the controller or arrow keys.</td>
<td width="50%"><a href="readme/redux-setup.png"><img src="readme/redux-setup.png" alt="Single Player race settings"></a><br><b>02 &nbsp; / &nbsp; RACE SETUP</b><br>Set the rules before entering the arcade.</td>
</tr>
<tr>
<td><a href="readme/redux-studio.png"><img src="readme/redux-studio.png" alt="GT Studio showing the Porsche 911 GT2 with number 24 inside its original BPR decal"></a><br><b>03 &nbsp; / &nbsp; GT STUDIO</b><br>Pick a finish, paint the wheels and set your number.</td>
<td><a href="readme/redux-driver.png"><img src="readme/redux-driver.png" alt="Driver profile with a custom badge, race statistics and favorite car"></a><br><b>04 &nbsp; / &nbsp; DRIVER PROFILE</b><br>Track personal records and see your most-used car.</td>
</tr>
</table>

**Drive the Porsche from the gallery.** In **GT Studio → Paint Code**, import `SRP1-0-99AA00-FF0011-M-W33BBFF-N24` to try the matte finish, blue wheels and race number 24. Save your current design to **My Liveries** first if you want to keep it.

Choose any number from **00** to **99**. Adjust the number ink and plate color separately while keeping the original border and sponsor strips. Tint the windows or pick a logo in **Decals** to recolor it across the car. To bring back the factory number without changing the paint, choose **Race Number → Digits → Restore original → Apply**.

<img src="readme/divider.svg" width="100%" alt="">

## From arcade to Redux

Redux runs the arcade game through [johannruiz’s web port](https://github.com/johannruiz/scudrace-plus-web). The cars, courses and driving physics come from the original game. Redux adds ways to set up, share and revisit races.

| Arcade starting point | What Redux adds |
| --- | --- |
| One driver per cabinet | **Split Screen** for 2–4 drivers on one PC. Choose horizontal or vertical for two, a larger view or spectator tile for three, and an equal grid for four. Players can also use separate monitors. |
| Linked cabinets | **Online and LAN** rooms for network races. Cross-device testing is still in progress. |
| Factory liveries | **[GT Studio](docs/paint-customization.md)** previews the original Real3D models. Save five designs per GT per profile and share paint codes. |
| Cabinet records | **Local profiles** keep each driver’s settings, garage, results and personal bests separate. |
| A run against the clock | **[Replays](docs/replays.md)** let you scrub, step frame by frame, change cameras and inspect steering, throttle and brake inputs. **Ghost Battle** puts a saved Time Lap run back on track. |
| Arcade controls | **Pause**, controller navigation, keyboard controls and Android touch controls. Streamers can add a local [OBS race overlay](docs/streaming.md) on Windows. |

**Planning a couch race?** Open **Multi Player → Split Screen**. Each driver presses Start, picks a profile and chooses whether to use their custom paint. The race starts when everyone is ready.

**Grand Prix** is planned. See the [roadmap](docs/redux-roadmap.md) for upcoming work and validation status.

## Archipelago Multiworld

<p align="center">
  <a href="readme/archipelago-redux.png"><img src="readme/archipelago-redux.png" width="400" alt="Archipelago × Scud Race Redux"></a>
</p>

Race to unlock courses, cars and transmissions across games in [Archipelago](https://archipelago.gg). Install the **apworld** package, create your [player file](docs/playing.md#yaml-reference) in **Archipelago → Generate YAML** and join your room through **Connection**. Once connected, choose **Enter Arcade** to review unlocks, select a direction and configure your HUD. During play, open **Archipelago Menu** with **F9** by default or tap **AP** on Android for chat, hints and upcoming checks. Optional **DeathLink** shares timeouts with linked players.

<img src="readme/divider.svg" width="100%" alt="">

## Documentation

- [Player guide](docs/playing.md): items, checks, goals, YAML options, panel,
  race HUD, interface themes, Android controls, statistics, benchmark and records.
- [GT paint customization](docs/paint-customization.md): factory references,
  local presets, share codes, team garage, finishes, rims, race numbers and backups.
- [OBS browser source](docs/streaming.md): publish a minimal live race overlay
  from the Windows client to OBS on the same computer.
- [Android APK guide](client/android/README.md): build instructions, touch
  controls, WebView requirements, race performance and device features.
- [Build guide](docs/building.md): local development, tests, packaging and releases.
- [Architecture](docs/architecture.md): client components, rendering hooks,
  Archipelago protocol, local tools and cross-device synchronization.
- [Memory mapping reference](docs/memory-mapping.md): the bundled RAM map and
  automatic race-check requirements.
- [Third-party notices](THIRD_PARTY_NOTICES.md): upstream components and licenses.

## Credits and support

- [Sponsor johannruiz](https://github.com/sponsors/johannruiz) for the original web port.
- [Sponsor oLucasRFA](https://github.com/sponsors/oLucasRFA) for the Archipelago mod by LucasRFA and DesertCoach.

## Disclaimers

- This project HEAVILY utilizes AI. Several models were used.
- The desktop client embeds the [web port fork](https://github.com/oLucasRFA/scudrace-plus-web), pinned in `client/game-source.json`.
- This unofficial fan project is unaffiliated with Sega. Scud Race belongs to Sega.
- The integration uses the [MIT license](LICENSE). The web port retains its Apache-2.0 license and notices. See [third-party credits](THIRD_PARTY_NOTICES.md).
