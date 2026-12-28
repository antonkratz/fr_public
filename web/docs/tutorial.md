# Getting started with .werkkzeug3-web

Build a [stone texture](#textures), [model a rotor](#modeling), [animate a four-second loop](#animation), and [make a game](#game). The [operator guide](#operators) explains which tools to use for each job.

Each lesson starts with a finished example. Click **Open** and select the corresponding `.k` file from `web/docs/examples/` in this checkout. To build it yourself, choose **New → Blank** unless the lesson specifies a template. Save before switching projects.

## 1. Start the editor

Install Node.js 24, npm and Python 3 with pip. From the repository root, run these commands.

```sh
cd web
npm ci
python3 -m pip install --target .cache/compiler ziglang==0.13.0
npm start -- --silent
```

Open the editor at <http://127.0.0.1:5173/>. The silent option skips the optional audio build. See the [web README](../README.md) for audio requirements and other build options.

![The editor with the scene preview at the upper left, Parameters at the upper right, Pages at the lower left, and the operator grid across the bottom](images/editor.png)

The editor initially opens the supplied project. Choose a page in **Pages** or use **Find operator…** to search by name, type, or ID. Click an operator in the grid to inspect its settings in **Parameters**. Double-click it to preview its output. **Output** restores the full project preview. Drag in the preview to orbit, right-drag to pan, and scroll to zoom.

## 2. Edit the Demo template

1. Choose **New → Demo**. The template contains a ring of repeated fins and other animated geometry.
2. Find **Crown** on the operator page. Click it to see its parameters, then double-click it to preview the repeated fins on their own.
3. Select **Fin**. It is a **MatLink** operator. The block immediately above it supplies the mesh. The **Material** field points to **Fin material**, whose **Texture 1** field points to **Grain**. Click the named input buttons to follow those links.

```text
[ Fin block ]    [ Grain ]       [ Fin material ]
[ Fin       ]
[ Crown     ]
```

**The grid determines stacked inputs.** A block reads overlapping operators in the row immediately above it, from left to right. An empty row breaks the connection. Named links can cross gaps and pages. This lets several meshes share the same material.

4. Select **Fin** and clear the **Material** menu. Preview the result, then press **Ctrl+Z** to restore the link.
5. Select **Crown**. Change **Count** from 48 to 12 and press Tab. The step between copies is still 1/48 of a turn, so the fins occupy a quarter of the ring. Set **Rotate Y** to 0.08333333 (1/12) to close the ring with twelve fins.

### Reading the recipes

Each box in a diagram is an operator. Place a box by clicking an empty cell and choosing **Add operator**, or right-click the cell. Drag a block to move it. Stretch its right edge to cover its inputs. Leave a column between independent stacks if needed. Red marks invalid placement. The grid can scroll horizontally and vertically with a middle-button drag.

A label such as **Blades** is a name that you can give a block in **Parameters**. The text beneath the heading identifies its group and type, such as **SCENE / Multiply**. Choose the indicated group when two menus have operators with the same name. Leave unlisted fields at their defaults. Press Tab after typing a number.

Click **Output** to see the combined result of the stacks. A block with another operator directly consuming it contributes through that operator. Independent outputs appear together. Double-click any intermediate block to isolate it. This is especially important for bitmaps, which need a surface to appear on an object.

<a id="textures"></a>
## 3. Create textures from patterns

Open [Stone.k](examples/Stone.k) and double-click **Merge**. The dark seams come from **Cell**. The variation inside each stone comes from **Perlin**. Double-click each input to see what it contributes.

![Merge preview showing mottled turquoise cells and its two bitmap inputs](images/Merge.png)

### Make three different materials

Start with one **BITMAP** source at a time. Double-click it to preview the pattern. Click the color swatches to set the endpoints. The hexadecimal values below are RGB colors.

| Material | Operator and settings | What to watch |
| --- | --- | --- |
| Cloudy sky | **Perlin** · Frequency 1, Octaves 4, Fadeoff 0.55, Seed 10, Color 0 `#254878`, Color 1 `#ffffff` | Raise Frequency to 3 for smaller clouds. Each increment doubles the starting frequency. Octaves add finer layers. Fadeoff controls how strongly each successive layer contributes. |
| Cracked stone | **Cell** · Max 24, Seed 1, Amplify 2, Gamma 1, Flags 1, Color 0 `#182432`, Color 1 `#80e4d8` | Flags 1 emphasizes the boundaries between neighboring cells. Try 0 to shade by distance to the nearest center. Raise Max to 64 to pack in smaller cells. |
| Glowing stripe | **Gradient** · Color 0 `#151020`, Color 1 `#ff9738`, Position 0, Angle 0, Length 0.5, Mode 1 | Mode 1 makes the center bright and both ends dark. Try Mode 0 for a one-way transition. Angle 0.25 turns the stripe by 90 degrees. |

Changing **Seed** rearranges the pattern while preserving the other controls. Reuse a seed to reproduce a particular pattern.

### Brickwork, warping and imported images

Add **BITMAP / Bricks**. Increase **Count X** for narrower stones or **Count Y** for more courses. Change **Side** to stagger adjacent rows. The first two colors control variation between stones. **Color Joints** controls the mortar. Try **Bulge** underneath it with Warp set to 0.6. The center magnifies while the corners remain in place.

Put **Unwrap** below Bricks to turn a row into a ring. **Paste** takes a background on the left and a foreground on the right. Set Size X and Y to 0.25 and Position X and Y to 0.5 to place a small foreground in the center.

For a local image, add **Import** and choose a file. The web editor embeds a BMP in the operator, limiting each dimension to 1024 pixels. The texture preview samples it on a square grid. Put **Export** at the bottom and click **Export PNG** to download a 512 × 512 image.

### Combine the stone and noise

1. Put the **Cell** recipe beside **Perlin**. Set Perlin Frequency to 2, Octaves to 4, Fadeoff to 0.55, Seed to 10 and its colors to `#607080` and `#ffffff`.
2. Stretch **BITMAP / Merge** across both in the next row. Set **Mode** to 2. This multiplies corresponding colors. White areas of the noise preserve the stone color and darker areas dim it. Compare Mode 0 for addition or Mode 1 for left minus right.
3. Add **Material** in an empty column. Give it the name *Stone material*. Choose **Merge** in **Texture 1**. Leave the color white. The default combiner starts with Color 1 and multiplies it by the texture.
4. Place **MESH / MatLink** directly below a **Cube**. Select Stone material in **Material**. Double-click MatLink.

```text
[ Cell  ][ Perlin ]                    [ Material ]
[      Merge      ]    [ Cube    ]
                       [ MatLink ]
```

![The MatLink inspector shows the reference to the material that textures the cube](images/MatLink.png)

To repeat the pattern three times, set **ScaleUV Tex1** on Material to 3. Change **Color 1 RGB** to tint the result. In **Combiner**, **Color 1 → Set** supplies the base color and **Tex 1 → Mul** multiplies it by the texture. Choose **Shading → Unlit** to keep the surface visible in darkness without illuminating nearby objects.

To soften just the grain, move Perlin up one row and insert **BITMAP / Blur** in its old position. To soften the seams as well, put Blur below Merge and choose Blur in Texture 1.

### Transparent glass and crystal

1. Add **MATERIAL / Material** and name it *Glass*. Double-click it to see the sample sphere against a checkerboard.
2. Choose **Shading → Unlit**, **Blend → Alpha** and **Depth → Read**. This keeps the glass behind solid objects and lets other transparent surfaces show through it.
3. Set **Alpha A → Color 1**. Leave **Alpha B** unused and **Alpha test** off. Under **Combiner**, set **Color 1 RGB** to `#91daff` and **Color 1 alpha** to `90`. Alpha ranges from 0 (clear) to 255 (opaque). The checkerboard should be visible through the blue tint.
4. Create a **MESH / Cylinder** with **Facets** 6, **Slices** 1 and **Mode** 0. Place **MESH / Crease** directly below it. Set **Select** to 0, **What** to **Normal** and **Type** to **Face**. Each long side now has its own lighting direction.
5. Place **MESH / MatLink** below Crease and choose *Glass* in **Material**. Put **Multiply** below MatLink to give every copy the same surface. **Double sided** also draws the back faces, which makes the tint stronger.
6. For highlights that move as you orbit, add a **BITMAP / Gradient** from `#060c21` to `#ffffff`. Set **Angle** to 0.125, **Mode** to 1 and **Length** to 0.4. Link it to **Texture 3** on *Glass*. Choose **Tex 3 mapping → Reflection** and **Tex 3 → Add**. Orbit around the cylinder to see how the faces catch different parts of the gradient.

Open [Camera.k](examples/Camera.k) and bypass *Facets* to compare the reflections. Crease changes how the surface catches light. An unlit material with only a constant color stays uniform. The gradient supplies the bright and dark areas that appear in the reflection.

**Alpha A** and **Alpha B** multiply together. Choose **Texture 1** for B to vary opacity across the surface. A black-and-white bitmap with opaque colors still has full alpha. To turn brightness into alpha, put a color bitmap on the left and the mask on the right above **Merge** with **Mode** 4. Link Merge to Texture 1.

**Alpha test** discards pixels with alpha at or below 128. Use it for cutouts such as a grate. In **Multipass** shading, the alpha test uses Texture 1 directly. Multipass also provides a separate **Envi** reflection layer and a specular map that reads the bump texture’s alpha.

**Blend** determines how the material combines with what has already been drawn. **Opaque** replaces it, **Alpha** mixes by opacity, **Add** brightens and **Sub** darkens. **Mul** and **Mul2** multiply the colors at normal and double strength. **Smooth** brightens with less clipping. **InvDestMul2** weights each color by the inverse of the other. The original `g.mat.crystal2` uses **Add** with a reflection map.

### Layer materials

Place two **Material** operators side by side. Put **Add Material** one row below them and widen it until it overlaps both. Choose Add Material in **MatLink**. Both materials now draw on the same mesh in their respective passes. For example, use an opaque lit base on the left and an unlit **Add** reflection with **Depth → Read** on the right. You can also stack a Material directly under another Material.

**Material 2.0** is a separate lit operator. **Main** supplies the base image. **Detail 1** and **Detail 2** modify it with multiplication, addition or smooth addition. **Alpha Map** cuts holes where its alpha is at most 128. **Bump** and **Detail Bump** affect surface normals. **Envi** adds a reflection. Each slot can use a named bitmap or one of up to three bitmap inputs stacked above the operator.

The browser approximates the original lighting passes. It combines the two bump maps and omits parallax and bump distortion of reflections. Reflection uses a supplied image. It does not reflect the surrounding scene or bend the view through the glass. The browser combines texture layers into one image, so use Texture 3 alone with constant colors for independent reflection movement. Intersecting transparent meshes can show sorting artifacts.

<a id="modeling"></a>
## 4. Model an object from a sketch

Open [Rotor.k](examples/Rotor.k). Imagine the silhouette as a central cylinder and eight identical blades. Model one blade, offset it from the axis, then repeat it. This approach also works for spokes, petals and gear teeth.

Coordinates use X for width, Y for height and Z for depth. Positive Y points up. Rotation fields use **turns**. Divide degrees by 360, so 90° is 0.25 and 45° is 0.125. Scale changes size, rotation changes orientation and translation changes position.

```text
[ Blade  ]             Blade = Cube
[ Copper ] [ Hub   ]   Copper and Steel = MatLink, Hub = Cylinder
[ Blades ] [ Steel ]   Blades = SCENE / Multiply
[      Rotor       ]   SCENE / Add
[       Tilt       ]   SCENE / Transform
[      Turn        ]   SCENE / Transform
```

1. **Shape the blade.** Add **Cube**. Set Scale X/Y/Z to `1.6, 0.3, 0.55`, Rotate X to `0.08` and Translate X to `1.35`. The blade center now sits 1.35 units from the origin. Create a Material with Color 1 RGB `#ff8034` and Light flags 0. Put **MatLink** below the cube and choose that material.
2. **Repeat it.** Below MatLink add **SCENE / Multiply**. Clear the default Translate X of 2 to **0**. Set Rotate Y to 0.125 and Count to 8. Preview the result. Each copy takes another step around the origin. If you see a single block, check the offset on the original cube. If the ring walks sideways, check the translation on Multiply.
3. **Make the hub.** Beside the first MatLink add **Cylinder**. Directly beneath it add a second **MatLink** linked to a blue Material (`#62bfff`, Light flags 0). Align the bottom of this stack with **Blades**.
4. **Group the pieces.** Stretch **SCENE / Add** under Blades and Steel. Below Add place **SCENE / Transform** with Rotate X 0.25. This turns the entire assembly upright. Preview **Tilt** and drag to orbit.

### Change the silhouette

Choose the operation according to what needs to change. Use **Wireframe** to see where the mesh has vertices available for deformation.

- **Straight segment to curved pipe.** Start a separate **Cylinder** with Facets 24, Slices 24 and Mode 2. Mode 2 puts its base at Y = 0. Add **MESH / Transform** with Scale `0.25, 4, 0.25`. Add **Bend 2** with Center X `-2.55`, Length 4 and Angle 0.25. The offset sets the bend radius. Compare Slices 2 and 24. The bend moves existing vertices, so long faces need subdivisions along the bend.
- **Box to tapered tower.** Put **MESH / Extrude** under a fresh **Cube**. Set Select 8, Mode 4, Count 1, Distance/Dir Y 1 and Scale X/Z 0.5. Keep Scale Y at 1. This extends the top face and halves its width and depth. Try Count 4 and Rotation Y 0.125 for a twisted taper. The original cube face masks are 1 and 2 for −X and +X, 4 and 8 for −Y and +Y, 16 and 32 for −Z and +Z.
- **Smooth surface to uneven terrain.** Put a **Grid** with 32 divisions on both axes beside **BITMAP / Perlin**. Span both with **MESH / Displace**. Set its three amplitude components to `0, 0.4, 0`. Bright and dark texels move vertices in opposite directions along the surface normal. Orbit to see the profile. Add a MatLink with a material beneath Displace to color the result.

For a more complex model, build each distinct part separately. A chair can use one scaled cube for a seat, a second for the back, and a leg copied twice along X and then twice along Z. Combine the branches with Add and place the final Transform below it. Add groups the parts and preserves their intersecting faces. For a doorway, build two posts and a lintel around the opening. The web palette has no general Boolean cutter or freehand vertex editor.

### Cut a mesh and grow a selection

Place **Cut** below a Cube. At zero rotation and offset, it keeps the half with positive X. Set **Close** to 1 to fill the opening. The web version caps separate loops independently. Inspect cuts through hollow shapes in wireframe.

On a separate Cube, stack **SelectFace → Select Grow → Extrude**. SelectFace sets mask 1 on one polygon. Select Grow reads mask 1 and expands it across each shared edge. At Amount 1 on a simple cube, the selection covers five faces. Set the extrusion mask to 1. **Select Logic** combines two masks by union, intersection or exclusive OR with Operation 0, 1 or 2.

**MINMESH** is another family of mesh operators. It uses a single selection bit. Use **← Mesh** (shown as `<- Mesh`) to pass a Mesh result to this family. Start with **MINMESH / Cube → Transform → Multiply** to compare the parameters. The [coverage table](operators.md#minmesh) lists which operations are available.

### Choose which edges stay sharp

Imagine that you want a sharp rim where a cylinder meets its caps, while the sides stay smooth. The cylinder already marks its caps with face mask 1. Set **Crease → Select** to 1, **What** to **Normal** and **Type** to **Border**. To round that rim again, add **UnCrease** with the same settings. The shape and the number of faces stay the same.

- **Border** follows the outline of the selected faces. On a closed object, selecting every face leaves no border.
- **Edge** reads the edge mask. For example, put **Select Cube** above Crease, set **Edge mask** to 2 and enclose both endpoints of the edges you want. Use **Select** 2 and **Type** Edge below it.
- **Face** affects every edge of each selected face, including edges between selected faces. **Select** 0 means all. The diagonal that the renderer uses to draw a quad stays smooth.

**What** controls which values can differ across an edge. **Normal** controls lighting and reflections. **Tangent** controls the direction used for bump mapping. **Color 0** and **Color 1** separate vertex colors. **UV 0** through **UV 3** separate texture coordinates. For example, use a UV crease to let a texture wrap around a cylinder while keeping the lighting smooth.

<a id="animation"></a>
## 5. Animate a four-second demo

Continue with **Tilt**. Put another **SCENE / Transform** below it and name it Turn. The animation belongs to the parameter that changes. A column of animation instructions reads a variable, performs arithmetic and writes the answer into that parameter each frame.

1. Under **Animation**, choose **Rotate Z** and click **Add expression**. Keep Variable **Time**, enter 0.25 in **Multiply by**, leave Function **Linear**, then click **Apply**. The angle in turns is elapsed seconds × 0.25.
2. Add an expression for **Translate Y**. Use **Time**, Multiply by 0.5, Function **Sin** and Amplitude 0.5. Click **Apply**. The vertical offset is half a unit times the sine of half a turn per second.
3. Choose **Output**. The model makes one turn and two complete vertical cycles every four seconds. **Remove** on an expression returns that parameter to its static value.

![The Turn transform with a rotation expression and the preview time bar](images/Turn.png)

Pause with the button to the left of the slider. Drag the slider and watch the seconds readout. Track one blade by temporarily changing Blades Count to 1, since eight identical blades hide some rotations.

| Time | Blade rotation | Vertical offset |
| --- | --- | --- |
| 0 s | 0° | 0 |
| 0.5 s | 45° | +0.5 |
| 1 s | 90° | 0 |
| 1.5 s | 135° | −0.5 |
| 2 s | 180° | 0 |
| 4 s | 360° | 0 |

Restore Count 8. For a ten-second loop, try 0.1 turns/s and 0.3 cycles/s. Multiply each speed by the loop length. Whole numbers mean every motion returns to its starting phase together.

Give each independently moving branch its own Transform. A Transform below Add moves the whole assembly. A Delay below Transform can supply the animation variable from a switch. The [door example](game-development.md#4-build-the-door) shows how.

In an imported Demo, the slider covers the sequence. For example, open [Theta](../../werkkzeug3/data/theta/theta_final.k) and find **endscroller**. Its Event wraps a Viewport that contains the moving text. The event starts at beat 512 and ends at beat 592. At 138 BPM that is 3:43 to 4:17. Inside that viewport, **Time** runs from 0 to 1 over those 80 beats. Previewing the text's Transform alone removes that event context.

To follow a shot in [Debris](../../werkkzeug3/data/debris/debris_9241_c.k), find **cam.debris.01**. The first input of the Viewport supplies the scene. The second supplies a Spline through ShakeEvent. Seek through the first 32 beats to see the camera follow the path. At beat 32 the next Event takes over.

For ordinary operator previews the slider displays at least 60 seconds and extends to the last scheduled event when the preview uses **Time** or a scheduled event. It stays hidden during gameplay and when previewing a game level. To inspect the motion of a switch-driven door, double-click its animated **Transform** above **Delay**.

The simple expression controls handle common waveforms. Open **Animation stack** for the complete instruction list. Saving a stack on a static operator preserves the instructions. The browser currently evaluates stacks on scene controls, cameras, lights, the viewport and supported image passes. It does not rebuild a mesh or bitmap every frame.

### Schedule a shot

Choose **New → Blank**. Stack **MESH / Cube → SCENE / Transform → ANY / Time**. Name the Time operator Shot. Use **Output** to see the result of scheduling it. The cube stays hidden until Shot has an active timeline event.

1. Open **Timeline**, set BPM to 120 and click **+ Event**. Select Shot, start 2, stop 6 and line 0. Click **Apply**.
2. Select the Transform. Add a simple **Time** expression for **Rotate Y** with multiplier 1.
3. Pause the preview and drag the time slider. The cube appears at one second, completes a turn over two seconds, and disappears at three seconds.

The timeline measures beats. The slider measures seconds. Outside an event the variable **Time** counts beats from the start. In an event it normally advances from 0 to 1. Reverse the interval endpoints to play backward. In version 14, **Keep parent time** preserves the incoming value of **Time**.

Drag bars to move them. Use the numeric fields for precise timing. **Time** uses the first active event. **Event** makes a separate instance for each overlapping event. **EventTime** also shows the scene outside an event, with time held at 0 before the first event and 1 after it. The line determines where the bar appears in the editor.

### Draw the movement

1. Open **Splines** and add a spline. Name it Lift. Set interpolation to Linear. Click **+ Key**. Set the three time/value pairs to `0 / 0`, `0.5 / 2`, and `1 / 0`. Click **Apply**.
2. Select the Transform from the shot and open **Animation stack**. Select the first block, add a **loadvar** block and move it into an empty column at row 0. Choose Time. Place **spline** below it and choose Lift. Finish with **storeparaf**. Set Parameter to Translate Y and leave only x checked. Click **Apply**.
3. Seek to two seconds. The cube is at the top of its path. Change the interpolation to Cubic to round the peak or Step to jump between values. Double-click the curve graph to insert another key. Drag a square to move a key.

A stack reads overlapping blocks in the preceding row, from left to right. A wide **add** block reads two neighboring columns. A **scalar** under an existing result multiplies by its value by default. For a three-channel spline, target Translate X and check x, y and z to write three consecutive parameter words. For different motion on each event, select its **Event spline** in Timeline and use **eventspline** in the stack.

### Set the starting view

Open [Camera.k](examples/Camera.k). The camera starts six units from a ring of twelve glass rays, inside two much larger spheres. The spheres carry the blue sky and the purple mist. Press **Restart** to see the opening shot again.

To give an existing demo a fixed starting view, add **SCENE / Camera** in an empty column. Set **Translate Z** to `-6` and click **Output**. This assumes that the sculpture is at the origin. At zero rotation the camera faces positive Z. Move it closer by changing Z to `-4`, or farther away by changing Z to `-8`. Save the project. When you reopen it, the camera determines the shot even if the surrounding sky is enormous.

Press **Z** or click **Free Camera** to inspect the scene with the mouse. Press **Z** again to return to the authored shot. To keep a new position and orientation, select the camera operator and click **Use current view** before leaving Free Camera. This copies six values into the operator. Animation expressions still override the parameters that they drive.

### Camera, Master Camera and Viewport

| Operator | What it controls |
|---|---|
| **SCENE / Camera** | A position and orientation in the scene. A Transform below it moves the camera with the rest of that branch. |
| **DEMO / Master Camera** | A shared camera and lens. Put it in a separate column. A Scene Camera takes over the position and rotation while retaining this lens. |
| **IPP / Viewport** | The rendered image. It has its own camera by default. Set **Master cam → On** to use the shared camera. Place image effects below Viewport. |

For a simple shot you can use **Viewport** alone. Place **SCENE / Add** directly below the scene branches and widen it to cover them. Place **IPP / Viewport** below Add. Leave **Master cam** off, set **Translate Z** to `-6` and set **Color** to `#10082e`. The clear color fills pixels where no geometry is visible.

In **Camera.k** all three operators work together. On the Scene page the relevant connections are

```text
                                                    [ Camera ]
[ Turn ] [ Ring ] [ Drift ] [ Swirl ]               [ Orbit  ]
[                       Scene (Add)                          ]
[                        Viewport                            ]

[ Master Camera ]
```

**Orbit** is a **SCENE / Transform**. The camera sits at `0, 0, -6` above Orbit, so rotating Orbit moves the camera around the sculpture. Select Orbit and inspect its **Rotate Y** expression. The sine wave swings the camera through 0.065 turns on either side of center in a 20-second cycle. Rotating the Camera itself would pan from a stationary point.

- **Zoom X/Y** control magnification. Start with equal values. Increasing both narrows the field of view. **Center X/Y** shift the projection without rotating the camera.
- **Near Clip** and **Far Clip** bound the visible depth. Keep Far Clip beyond the sky spheres. **Near Fog** and **Far Fog** control the transition to **Fog Color** on materials that receive fog.
- **Window** uses fractions of the image measured from the upper left. The full image goes from `0, 0` to `1, 1`. **Size → Screen** uses the display resolution. WebGL also supports offscreen sizes and red/cyan stereo.
- Camera and lens parameters accept the same animation expressions as Transform. Use **Output** to include an independent Master Camera. Previewing a mesh alone still frames that mesh automatically.

<a id="game"></a>
## 6. Build a collection game

For connected rooms, doors, triggers and checkpoints, see the [game development guide](game-development.md).

Open [Beacon.k](examples/Beacon.k). Click **Play** and collect the three beacons. Use **WASD** to move, the arrow keys or captured mouse to look, **Space** to jump and **Left Shift** to run. **R** restarts. **Stop** or **Escape** returns to editing.

![Beacon example with the spawn, room, visible floor, pillars, perimeter, collectibles and overhead light arranged as independent stacks](images/Collectibles.png)

### Build the smallest playable room

Start with **New → Blank**. Leave a column between the stacks below. Use **Output** before each play test so that the spawn, room and objective are all present.

1. **Set the playable bounds.** Add **MESH / CollCube**. The first six fields are paired minimum and maximum coordinates for X, Y and Z. Enter `-10, 10, 0, 12, -10, 10`. Set Mode 0 for a room. The floor of this volume is at Y = 0.
2. **Draw the floor.** In a separate stack add **Cube** with Scale `20, 0.2, 20` and Translate Y `-0.1`. Its upper face meets the room floor exactly. Add **MatLink** below, linked to a Material colored `#586781`. The collision volume defines where the player can walk. The cube gives that volume a visible floor.
3. **Place the player.** Add **SCENE / Respawn** at `0, 1.7, -8`, Zone 1, Direction 0. The camera faces positive Z. Add **SCENE / Light** separately at `0, 4, 0` with Range 14. Press Play and check movement before adding obstacles.
4. **Make a collectible.** Stack Sphere, Transform and Event. Set Translate Y to 1 on Transform. Name the Event *Gem*. Make a separate CollCube with X from −5 to −3, Y from 0 to 2 and Z from 3 to 5. Set Mode 2, Item Event Gem, When **Collect once**, Action **Enable switch**, Condition Switch 0 and Output Switch 16.
5. **Declare the goal.** Add a separate State. Set Switch 1, Value 4, Condition 0, Cond. Switch 16 and Cond. Value 1. Collecting the gem enables switch 16. State then requests the level-complete state. To require several items, see the [collection example](game-development.md#items-and-opponents).
6. **Add obstacles.** Make a Cube of size `1.4, 6, 1.4` at `-7, 3, 0`. Place **MESH / AutoColl** below with Mode 1, then MatLink, then **SCENE / Multiply** with Translate X 3.5 and Count 5. Walk into a pillar and through a gap. The example file uses the equivalent built-in solid flag on its pillar cube (Crease mode 33).

For an illuminated boundary like the example, make a thin cube of size `20, 0.1, 0.15` at `0, 0.1, 9.9`. Give it a MatLink referencing an unlit cyan material. Use Multiply with Translate X 0, Rotate Y 0.25 and Count 4.

### Add a moving opponent

Save your room. Open **New → Game** to inspect the template. Find **Hunter** and follow its first input with **G**. **Drone** supplies a Sphere, **Red** colors it and **Hunter** is the Monster operator. Compare the model preview with the full game. To reproduce that branch in your room, stack **Sphere → MatLink → SCENE / Monster**. Link a red Material and set **Pos X**, **Pos Y** and **Pos Z** to `3, 1, 5`. Start with **Speed** 2 and **Notice-Radius** 18. Play from the spawn and approach the opponent. Adjust one parameter at a time to see how early it reacts and how fast it closes the distance.

<a id="operators"></a>
## 7. Choose an operator

The group tells you what kind of data you are editing. For example, **BITMAP / Blur** softens a texture before it reaches a model. **IPP / Blur** processes a rendered image. See [all registered operators](operators.md) for the full list and current implementation limits.

| Group | Operators | Use |
| --- | --- | --- |
| Bitmap sources | Flat, Gradient, Cell, Perlin | Generate a solid color, ramp, cellular pattern or layered noise. |
| Bitmap filters | Color, HSCB, Range, Blur, Sharpen | Recolor, adjust hue and contrast, remap tones or change edge detail. |
| Bitmap shapes and warps | Dots, Text, GlowRect, Rotate, Twirl, Distort | Draw over a bitmap or change where its pixels are sampled. Distort takes a second bitmap to control the warp. |
| Bitmap lighting | Normals, Light, Bump | Derive directions from height or shade a texture to suggest relief. Use mesh Displace for a changing silhouette. |
| Mesh sources | Cube, Cylinder, Sphere, Torus, Grid | Start with a box, tube, ball, ring or sheet. |
| Mesh selection | Select All, Select Cube, SelectSphere, Select Random | Mark regions for later operations. Match the modifier selector to the mask you set. |
| Mesh edges | Crease, UnCrease | Separate or rejoin normals, tangents, colors or texture coordinates across selected edges. |
| Mesh editing | Extrude, Bevel, Subdivide, Delete Faces, Invert | Extend faces, shape edges, increase triangle density, open holes or flip winding. |
| Mesh deformation | Transform, Bend 2, Perlin, Displace | Reposition geometry, curve it, perturb vertices with noise or deform it from a bitmap. |
| Mapping and material | UVProject, TransEx, Material, MatLink | Generate texture coordinates, transform a vertex attribute such as UVs or apply color and a bitmap. |
| Scene assembly | Add, Transform, Multiply, Light, Delay | Collect branches, place them, repeat them, illuminate them or move them over time. |
| Game and collision | Respawn, CollCube, AutoColl, Event, State, Monster | Set the starting view, define walkable space and obstacles, and add objectives and opponents. |
| Demo cameras | Camera, Master Camera, Viewport | Set an opening shot, animate the camera and render the scene. |
| Image effects (IPP) | Blur, Crashzoom, Sharpen, Color, Merge, Mask, HSCB, Layer2D, JPEG | Process a rendered frame. In imported projects, follow the inputs to find the source viewport. |
| References | Store, Load | Read a named output from an embedded Werk document. |

## 8. Save, reopen and diagnose problems

**Save** downloads a document. New documents save as `.k`. Use **Open** to reload them. **Use in new project** embeds an imported file as a library. In those compositions, choose the named output through **Load → Library**. The embedded file and its surrounding graph are packaged together as JSON. The editor also uses JSON to preserve characters outside the Windows-1252 character set used for `.k` strings.

| Symptom | Check |
| --- | --- |
| A block seems to have no effect | Double-click it, inspect its input buttons, then press **G** to follow the first input. Check for a row gap or accidental overlap. |
| The texture disappears | Check MatLink’s Material link and the material’s Texture 1 link. |
| The time bar disappears | Press **Shift+S** to return to the full output. A static intermediate mesh has no motion. |
| A wall is visible but passable | Check its collision mode and ensure that the collision branch reaches the full output. |
| A complex imported scene looks incomplete | Open **Compatibility** to inspect skipped operators. Supported operators can also approximate individual settings. |

With the page focused, press **S** to preview, **B** to toggle bypass and **Ctrl+Z** to undo. Shift-drag to duplicate a stack after selecting its blocks with a rectangle or Ctrl-click. Save a copy before experimenting with an imported project.
