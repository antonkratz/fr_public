# Werkkzeug 3 for the browser

This is a partial reimplementation for openSUSE. It reads the original operator graph in `werkkzeug3_kkrieger/data/kkrieger3383.k` and evaluates it in JavaScript with three.js. The default output is store `101`, which the supplied branch loads through `5r2-scene-000`. The repository's [history](../README.md) explains how this branch differs from the release.

## Run and build

From the repository root, use Node.js 24 and npm. The build uses local copies of three.js. The optional soundtrack also requires g++ with C++17 and FFmpeg with libopus.

```sh
cd web
npm ci
npm start
```

Open [the editor](http://127.0.0.1:5173/) or [the player](http://127.0.0.1:5173/player.html). Both use WebGL 2 when available. If the browser cannot create a WebGL context, the player automatically draws the same three.js scene using Canvas 2D. The triangle counter shows **CPU** in this mode. The fallback uses lower resolution, simplified lighting and no particle or postprocessing passes. It can be slower on complex scenes. To force it, open [the CPU player](http://127.0.0.1:5173/player.html?renderer=cpu).

To try Mesa through ANGLE on X11, close Chromium first so that it picks up the launch flags.

```sh
LIBGL_ALWAYS_SOFTWARE=1 chromium --use-gl=angle --use-angle=gl --ozone-platform=x11 http://127.0.0.1:5173/player.html
```

These commands run from `web/`.

| Command | Result |
| --- | --- |
| `npm run build` | Build the supplied game project |
| `npm run build -- --silent` | Skip the soundtrack and sound effects |
| `npm run build -- ../werkkzeug3_kkrieger/data/kkrieger3383.k --root=sc.ro02` | Show a single sector |
| `npm run build -- ~/Downloads/Game.json --player` | Build a saved game and open the hosted index in player mode |
| `npm start -- ~/Downloads/Demo.json` | Build and serve a saved composition |
| `npm test` | Rebuild the default project and run the tests |
| `npm run test:shadows` | Check stencil shadows in headless Chromium with SwiftShader |

Each build replaces generated files in `dist/`. Copy `dist/editor.html` or `dist/player.html` to keep a self-contained version. Each contains the selected project, source modules, three.js, licenses and any rendered soundtrack. Both were tested over HTTP without additional runtime HTTP requests. Direct opening from disk was not tested. The smaller `index.html` needs the other files in `dist/` and an HTTP server. Set `PORT` to change the local server port.

## Play

The default player plays the logo and then the eight camera shots and timed credits from `kkrieger3383.k`. Press Enter, click the scene or choose **Play** to skip to the game. **Intro** replays the sequence. Open [player.html?play](http://127.0.0.1:5173/player.html?play) to start directly at the selected spawn.

The two `monster.collection` entries for `g.robospider` and `g.hellbug` have speed 16 in this project. The browser defaults to speed 1 for those entries, matching the supplied `kkrieger.k`. [Use the project speeds](http://127.0.0.1:5173/player.html?play&speed=project) to compare. Neither mode changes the saved parameters.

Choose a spawn point and press **Play**. Move with WASD, hold left Shift to run, jump with Space and look with the arrow keys. Click the canvas to capture the mouse. Click again or press F to fire. Use 1–8 to select collected equipment and E to use an interactive zone. The starting slot has unlimited ammunition. Some other slots support continuous fire. Use R to restart, **Stop** or Escape to return to the editor, and **Music** to toggle the soundtrack. Sound effects start after a key press or click. The game template ends when you collect the four beacons.

In level 101, aim at the illuminated panels on the first five doors. Allow time for each door to rise. The later doors open on approach. Follow the spiral corridor uphill. Stand on the lift at the center of the last room until it reaches the bottom. Death returns you to the latest active checkpoint. The project has nine selectable spawns. Its checkpoint triggers skip number 3.

## Edit

- Select a page or search all operators by name, type or ID. Double-click an operator or use **Preview** to isolate its result. Follow the connections below the viewport. **Output** restores the project view. Drag to orbit, right drag to pan and scroll to zoom.
- For imported `.k` files, edit numeric and color parameters in the inspector. **Save** downloads the document with the edited words in place. Unknown records and the Nova data remain in the file. Ctrl+Z undoes an edit.
- **Use in new project** embeds the entire current `.k` file, including edits, in a JSON library. Select other named outputs with **Werk store**. For example, select `g.robospider`, use it in a new project, and add **Animate**. Saving the JSON includes the entire library.
- **New** offers a blank project, a game and an animated demo. Add operators using the dropdown on the left. A modifier takes the selected operator as its first input. Change connections with the inspector's input selectors. Select the empty entry to disconnect. Outputs without consumers appear together in the scene. A **Surface** takes a mesh followed by an optional bitmap. An **Animate** rotates and moves a mesh over time. Use the time slider to inspect the result.
- The coordinates use positive Y up and positive Z forward. Rotations use turns. **CollCube** mode 0 defines a navigable room and mode 1 defines a solid obstacle. **AutoColl** derives a bounding box from its input. **Respawn** supplies the camera position and direction. **Pickup** adds an objective. **Monster** uses its first input as its model.

## Scope

The WebGL player combines the level's baked vertex lighting with up to four point lights and their stencil shadows. It uses the Werk material colors and texture multiplication in byte RGB. The glow around lamps and the light that they cast on nearby surfaces are approximations. The Canvas fallback uses the same baked lighting and light ranges without stencil shadows or glow.

The reader handles Werk document versions 11–13 with an optional Nova header. Tests cover all eight supplied branch documents. It reconstructs overlapping rows, bypasses, hidden operators, selected scratch pages and named loads. The class table and inspector labels come from `werkops.cpp`. Some parameters are displayed as raw words. New graphs use JSON. The editor does not write new graph layouts to the original binary format.

The browser interprets animation expressions, splines, timed events, conditional branches, delays and collision triggers. Each game instance has its own switches, moving collision boxes, collectibles and enemies. The simulation runs in 10 ms steps. Monster parameters control notice and charge distances, line of sight, movement, attack timers, hit boxes, damage, spawn conditions and switches that activate subsequent waves.

The level test in `test.js` walks from spawn 1 through the doors and spiral corridor to the final lift. It disables enemies to isolate navigation. Separate tests cover combat, wave activation, ammunition, checkpoint recovery and collectible timers. A complete playthrough with combat enabled remains unverified.

**Compatibility** lists skipped operators encountered in the current preview. Unsupported nodes generally pass their first input through. A zero count does not imply exact compatibility. The browser approximates subdivision and selection, textures, material passes, lighting, particles, limb motion and collision response. It supports a single viewport source for image effects. Some MinMesh operations, specialist effects and parameter combinations remain unsupported. The player uses the project camera curves and displays the credit text as a browser overlay. It starts the game after the sequence and omits the original menu.

The build does not generate or import `.kx`, build the original Windows executable or reproduce the 96 KB packer. The optional Linux audio tool uses the repository's V2 C++ synth and a sequencer for the supplied `kkrieger6.v2m` and `effekkte_optimized.vfx`. It caches the encoded track and 25 mono clips under `.cache/`. It does not accept arbitrary V2M files.

The port draws on [werkkzeug3_kkrieger](../werkkzeug3_kkrieger/LICENSE.txt) and [V2](../v2/LICENSE.txt). The build includes their applicable notices and the three.js license.
