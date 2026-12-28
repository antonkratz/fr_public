# Werkkzeug 3 for WebAssembly

**[Game development guide](docs/game-development.md)** · Choose **New → Passage** to explore a working two-room level with a sliding door, checkpoint and exit.

The [WebAssembly module](wasm/README.md) runs original C++ code for operator stacking, animation, bitmaps, meshes and scene transforms. The browser editor, .k reader, game simulation and three.js renderer come from the `werkkzeug3-web` branch. Some operators still run in JavaScript and some are missing.

The default project is `werkkzeug3_kkrieger/data/kkrieger3383.k`. The default output is store `101`, which the supplied branch loads through `5r2-scene-000`. The repository's [history](../README.md) explains how this branch differs from the release.

Follow the [editor tutorial](docs/tutorial.md) to create textures, model and animate a rotor, and build a collection game.

See [operator coverage](docs/operators.md) for creation, playback, parameter and save support.

## Run and build

Use Node.js 24, npm, Python 3 and Zig 0.13.0. The commands below install Zig locally. Skip the pip command if you have Zig 0.13.0 on your PATH or set `ZIG` to its executable path. The native comparison tests require a C++17 compiler. The optional soundtrack also requires g++ and FFmpeg with libopus.

```sh
cd web
npm ci
python3 -m pip install --target .cache/compiler ziglang==0.13.0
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
| `npm run build -- ~/Downloads/Game.k --player` | Build a saved game and open the hosted index in player mode |
| `npm start -- ~/Downloads/Demo.k` | Build and serve a saved composition |
| `npm run test:operators` | Compare Wasm with native C++ without loading a project or opening a browser |
| `npm run coverage` | Regenerate the [operator inventory](docs/operators.md) from both source trees |
| `npm test` | Rebuild the default project and run numerical, editor, game and demo tests |
| `npm run test:demos` | Check both versions of Theta and Debris against the original project files |
| `npm run test:shadows` | Check stencil shadows in headless Chromium with SwiftShader |

Each build replaces generated files in `dist/`. Copy `dist/editor.html` or `dist/player.html` to keep a self-contained version. Each contains the selected project, source modules, the compiled Wasm engine, three.js, licenses and any rendered soundtrack. Both were tested over HTTP without additional runtime HTTP requests. Direct opening from disk was not tested. The smaller `index.html` needs the other files in `dist/` and an HTTP server. Set `PORT` to change the local server port.

## Watch Theta and Debris

Choose **Open** and select a project from the repository. Playback starts at the first shot. Use **Music** to start the soundtrack at the current position. The slider, pause button and **Restart** control the picture and music together. Use **Expand** for a larger preview.

| Demo | Projects |
| --- | --- |
| fr-038: Theta | [Final](../werkkzeug3/data/theta/theta_final.k) · [Party](../werkkzeug3/data/theta/theta_party.k) |
| fr-041: Debris | [9241](../werkkzeug3/data/debris/debris_9241.k) · [9241_c](../werkkzeug3/data/debris/debris_9241_c.k) |

For example, run `npm start -- ../werkkzeug3/data/theta/theta_final.k` from `web/` to open Theta by default. The build uses the supplied [Theta recording by paniq](../werkkzeug3/data/theta/LICENSE) and renders the supplied [Debris soundtrack by Ronny](../werkkzeug3/data/debris/LICENSE) with the repository's V2 synthesizer. Both Debris projects use `debris_ost.v2m`. The browser does not open arbitrary audio paths from imported documents.

Theta uses the original event graph to animate materials, particles and the walking creature. Seeking into the creature shot also renders the earlier images that supply its eyes. Walk replays the foot positions in 10 ms steps. It does not probe the terrain. For old font pages without a saved mask or font name, the browser uses a serif fallback.

Debris uses Material 2.0 to combine colour, detail, bump and reflection maps. The opening shot shows why the order of the render passes matters. The windows are drawn first. A mask then keeps the brick wall from covering the recessed panes. The flying blocks follow the spline connected to the second input of Particles. Near 6:27, the Add operator changes the time that Explode receives, so the sky breaks apart on its own clock.

Use WebGL 2 for the image effects. On slower machines the first frame of a new shot can take several seconds to build. Playback follows the audio clock while music is on, so heavy shots can drop frames. Differences from the original include lighting and material blending, triangle-based fragments, browser font outlines, particle motion and camera noise. Canvas 2D omits image effects and render targets.

## Play

The default player plays the logo and then the eight camera shots and timed credits from `kkrieger3383.k`. Press Enter, click the scene or choose **Play** to skip to the game. **Intro** replays the sequence. Open [player.html?play](http://127.0.0.1:5173/player.html?play) to start directly at the selected spawn.

The two `monster.collection` entries for `g.robospider` and `g.hellbug` have speed 16 in this project. The browser defaults to speed 1 for those entries, matching the supplied `kkrieger.k`. [Use the project speeds](http://127.0.0.1:5173/player.html?play&speed=project) to compare. Neither mode changes the saved parameters.

Choose a spawn point and press **Play**. Move with WASD, hold left Shift to run, jump with Space and look with the arrow keys. Click the canvas to capture the mouse. Click again or press F to fire. Use 1–8 to select collected equipment and E to use an interactive zone. The starting slot has unlimited ammunition. Some other slots support continuous fire. Use R to restart, **Stop** or Escape to return to the editor, and **Music** to toggle the soundtrack. Sound effects start after a key press or click. The game template ends when you collect the four beacons.

In level 101, aim at the illuminated panels on the first five doors. Allow time for each door to rise. The later doors open on approach. Follow the spiral corridor uphill. Stand on the lift at the center of the last room until it reaches the bottom. Death returns you to the latest active checkpoint. The project has nine selectable spawns. Its checkpoint triggers skip number 3.

## Edit

The lower pane is an operator page. Each block takes inputs from overlapping blocks in the row immediately above it, from left to right. A gap of one row breaks the connection. Named loads can refer to another page.

- Select a page at the lower left, or search for an operator by name, type or ID. Select a block to edit its parameters. Double-click or press **S** to preview it. **Shift+S** or **Output** restores the project output. **G** follows the first input or link.
- Click an empty cell and use **Add operator**, press **A**, or right-click empty space. Keys **2–5** open the bitmap, mesh, scene and image effect menus. Without a cell selection, a new modifier goes below the selected block and a source goes beside it when space permits.
- Drag blocks to move them. Drag the right edge or use the right mouse button to resize. Red indicates an invalid placement. Drag a rectangle or Ctrl-click to select several blocks. Shift-drag to duplicate. **B** toggles bypass, **Delete** removes the selection, and **Ctrl+Z** undoes an edit.
- Middle-drag to pan a page. **Compact** switches between the original cell sizes. In the preview, drag to orbit, right-drag to pan and scroll to zoom.
- **Save** downloads the edited document. For imported files, **Use in new project** embeds the current .k document as a library in a JSON composition. Select named outputs with **Load → Library**.
- **New** offers Blank, Game, Passage and Demo. Connect a bitmap to **Material** through Texture 1. Place **MatLink** under a mesh and select the named material. Use **Transform → Animation** to drive a parameter with an expression. **Delay** can supply a local clock from a switch.
- **Timeline** schedules named **Time**, **Event** and **EventTime** operators in beats. **Splines** edits named curves. **Animation stack** edits the instructions on a selected operator, including those in imported documents. See the [animation tutorial](docs/tutorial.md#schedule-a-shot).
- To save a demo viewpoint, add **SCENE → Camera** in an empty column, set **Translate Z** to `-6` and click **Output**. **Free Camera** (Z) temporarily enables orbit controls. See [Camera.k](docs/examples/Camera.k) and [the camera tutorial](docs/tutorial.md#set-the-starting-view) for animated shots, Master Camera and Viewport.
- The coordinates use positive Y up and positive Z forward. Rotations use turns. **CollCube** mode 0 defines a navigable room and mode 1 defines a solid obstacle. **AutoColl** derives a bounding box from its input. **Respawn** sets the player’s starting position and direction in a game. Mode 2 zones link **Item Event** and **Collect Event**. **If** and **State** define the objective. **Monster** uses its first input as its model.

## Scope

The WebGL player combines the level's baked vertex lighting with up to four point lights and their stencil shadows. It uses the Werk material colors and texture multiplication in byte RGB. The glow around lamps and the light that they cast on nearby surfaces are approximations. The Canvas fallback uses the same baked lighting and light ranges without stencil shadows or glow.

The reader handles Werk document versions 11–14 with an optional Nova header. Tests read all 15 documents under `werkkzeug3/data/` and all eight under `werkkzeug3_kkrieger/data/`. It reconstructs overlapping rows, bypasses, hidden operators, selected scratch pages and named loads. The class table and inspector labels come from `werkops.cpp`. Some parameters are displayed as raw words. New self-contained graphs save as version 14 `.k` documents. Older JSON projects import through a conversion step. Embedded libraries and projects with text outside Windows-1252 save as JSON. The editor saves operator placement, additions, deletions, bypass and parameter edits in the original binary format. It preserves the existing pages, animation programs and Nova data.

WebAssembly compiles and runs animation expressions and evaluates spline channels. JavaScript schedules events and handles conditional branches, delays and collision triggers. Each game instance has its own switches, moving collision boxes, collectibles and enemies. The simulation runs in 10 ms steps. Monster parameters control notice and charge distances, line of sight, movement, attack timers, hit boxes, damage, spawn conditions and switches that activate subsequent waves.

The level test in `test.js` walks from spawn 1 through the doors and spiral corridor to the final lift. It disables enemies to isolate navigation. Separate tests cover combat, wave activation, ammunition, checkpoint recovery and collectible timers. A complete playthrough with combat enabled remains unverified.

**Compatibility** lists skipped operators encountered in the current preview. Unsupported nodes generally pass their first input through. A zero count does not imply exact compatibility. Mixed mesh chains can use JavaScript subdivision and selection. Preview texture resolution, material passes, lighting, particle paths and collision response can differ from the Windows version. A Demo can schedule and combine separate viewports, capture intermediate images on WebGL and draw successive layers, as in the [game counter example](docs/game-development.md#display-life-and-ammunition). Some MinMesh operations, specialist effects and parameter combinations remain unsupported. The .kkrieger player uses the project camera curves and displays the credit text as a browser overlay. It starts the game after the sequence and omits the original menu.

The build does not generate or import `.kx`, build the original Windows executable or reproduce the 96 KB packer. The optional Linux audio tool uses the repository's V2 C++ synth and a sequencer for the supplied `kkrieger6.v2m` and `effekkte_optimized.vfx`. It caches the encoded track and 25 mono clips under `.cache/`. It does not accept arbitrary V2M files.

The port draws on [werkkzeug3](../werkkzeug3/werkops.cpp), [werkkzeug3_kkrieger](../werkkzeug3_kkrieger/LICENSE.txt) and [V2](../v2/LICENSE.txt). The build includes their applicable notices and the three.js license.
