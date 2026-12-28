# Operator coverage

The full [Werk registration table](../../werkkzeug3/werkops.cpp) contains 218 distinct command IDs, including the Unknown placeholder. **Add operator** offers 153 in new projects. The [game branch](../../werkkzeug3_kkrieger/werkops.cpp) contains 193 IDs.

Playback includes 86 Wasm commands (27 bitmap, 47 mesh, 10 scene and 2 spline), 85 JavaScript commands and 47 missing entries, including placeholders.

The table lists the original C++ initialization and execution functions. It omits Exec_Misc_Nop. The build checks that the original definition and a browser binding exist for all 86 IDs marked Wasm. The [numerical tests](../test/operators.js) compare each of those IDs with a native build.

- **Wasm** uses the original bitmap, spline or scene routine with browser adapters. **Wasm chain** uses the original mesh routine on a contiguous chain that starts at a supported primitive. Mixed graphs can still use JavaScript. See the [port notes](../wasm/README.md) for limits.
- **Create** means that the command has an editable default record. Some commands require an input, link or timeline event before they produce output.
- **Playback** describes the browser implementation. JS means that the browser still supplies the implementation. All paths can differ in output, supported parameters or resource limits. Missing commands can pass an input through without executing their own effect.
- **Fields** counts numeric words that have a caption in the original editor definition. The denominator includes reserved words. Other fields can appear as raw values. This count describes the inspector, independent of playback.
- **Save** distinguishes commands that the editor can write into a new .k file from records that it can retain in an imported file. Existing binary documents keep their version. A saved record does not imply that the engine can evaluate it.

Animation stacks can be stored on any operator. Playback evaluates scene transforms, cameras, lights, particles, selected event and switch controls, viewport and supported image passes. Static mesh and texture construction does not run again each frame. Spline curves in the document and the separate Spline blob operators use different formats.

The browser uses a shared resolution for intermediate bitmaps and triangle meshes for both mesh families. Demo graphs can share rendered views, schedule separate cameras and capture intermediate images on WebGL. Camera Spline blobs are read from imported documents. Arbitrary V2 audio projects and the native executable packer remain unsupported.

Run `npm run coverage` from `web/` after changing registrations or handlers. The test suite checks that this list matches the registry and that each menu entry can be saved and reopened.

## ANY

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x01 | Load | `Init_Misc_Load` / `Exec_Misc_Load` | Yes | JS | — | New and imported |  |
| 0x02 | Store | `Init_Misc_Nop` | Yes | JS | — | New and imported |  |
| 0x03 | Nop | `Init_Misc_Nop` | Yes | JS | — | New and imported |  |
| 0x04 | Unknown | `Init_Misc_Nop` | No | Missing | — | Retain |  |
| 0x05 | Time | `Init_Misc_Nop` / `Exec_Misc_Time` | Yes | JS | — | New and imported | First active event |
| 0x06 | Event | `Init_Misc_Event` / `Exec_Misc_Event` | Yes | JS | 1/1 | New and imported | Overlapping timeline instances |
| 0x07 | Trigger | `Init_Misc_Trigger` / `Exec_Misc_Trigger` | Yes | JS | 18/18 | New and imported | One active trigger instance |
| 0x08 | Delay | `Init_Misc_Nop` / `Exec_Misc_Delay` | Yes | JS | 7/7 | New and imported |  |
| 0x09 | If | `Init_Misc_If` / `Exec_Misc_If` | Yes | JS | 2/2 | New and imported |  |
| 0x0a | SetIf | `Init_Misc_Nop` / `Exec_Misc_SetIf` | Yes | JS | 4/4 | New and imported |  |
| 0x0b | State | `Init_Misc_Nop` / `Exec_Misc_State` | Yes | JS | 5/5 | New and imported |  |
| 0x0c | PlaySample | `Init_Misc_Nop` / `Exec_Misc_PlaySample` | Yes | JS | 7/7 | New and imported | Bundled sound bank only |
| 0x0e | Menu | `Init_Misc_Nop` / `Exec_Misc_Menu` | Yes | JS | 3/5 | New and imported | Switch navigation |
| 0x16 | EventTime | `Init_Misc_EventTime` / `Exec_Misc_EventTime` | Yes | JS | — | New and imported | Holds time outside the interval |

## DEMO

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x0d | Demo | `Init_Misc_Demo` / `Exec_Misc_Demo` | Yes | JS | — | New and imported | Sequential viewport passes |
| 0x0f | Master Camera | `Init_Misc_MasterCam` / `Exec_Misc_MasterCam` | Yes | JS | 12/12 | New and imported |  |

## SCENE

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x10 | KKriegerPara | `Init_KKrieger_Para` / `Exec_KKrieger_Para` | Yes | JS | 57/57 | New and imported | Inventory, weapons, spawn and selected movement settings |
| 0x11 | Monster | `Init_KKrieger_Monster` / `Exec_KKrieger_Monster` | Yes | JS | 29/29 | New and imported |  |
| 0x12 | KKriegerEvents | `Init_KKrieger_Events` / `Exec_KKrieger_Events` | Yes | JS | 1/1 | New and imported | Eight links per event type |
| 0x13 | Respawn | `Init_KKrieger_Respawn` / `Exec_KKrieger_Respawn` | Yes | JS | 5/5 | New and imported |  |
| 0x14 | SplashDamage | `Init_KKrieger_SplashDamage` / `Exec_KKrieger_SplashDamage` | Yes | JS | 3/3 | New and imported |  |
| 0x15 | MonsterFlags | `Init_KKrieger_MonsterFlags` / `Exec_KKrieger_MonsterFlags` | Yes | JS | 3/3 | New and imported |  |
| 0x63 | PartEmitter | `Init_Effect_PartEmitter` / `Exec_Effect_PartEmitter` | Yes | JS | 20/20 | New and imported |  |
| 0x6a | WalkTheSpline | `Init_Effect_WalkTheSpline` / `Exec_Effect_WalkTheSpline` | No | Missing | 6/6 | Retain |  |
| 0xc0 | Scene | `Init_Scene_Scene` / `Exec_Scene_Scene` | Yes | Wasm | 10/10 | New and imported |  |
| 0xc1 | Add | `Init_Scene_Add` / `Exec_Scene_Add` | Yes | JS | — | New and imported |  |
| 0xc2 | Multiply | `Init_Scene_Multiply` / `Exec_Scene_Multiply` | Yes | Wasm | 10/10 | New and imported | Fixed maximum copy count |
| 0xc3 | Transform | `Init_Scene_Transform` / `Exec_Scene_Transform` | Yes | Wasm | 9/9 | New and imported |  |
| 0xc4 | Light | `Init_Scene_Light` / `Exec_Scene_Light` | Yes | Wasm | 10/11 | New and imported |  |
| 0xc5 | Particles | `Init_Scene_Particles` / `Exec_Scene_Particles` | Yes | Wasm | 30/30 | New and imported | Seeded particles with line, curve and connected spline paths |
| 0xc6 | Camera | `Init_Scene_Camera` / `Exec_Scene_Camera` | Yes | Wasm | 9/9 | New and imported |  |
| 0xc7 | Limb | `Init_Scene_Limb` / `Exec_Scene_Limb` | Yes | Wasm | 9/9 | New and imported |  |
| 0xc8 | Walk | `Init_Scene_Walk` / `Exec_Scene_Walk` | No | JS | 39/39 | Retain | Foot placement and body motion, without terrain probes |
| 0xc9 | Rotate | `Init_Scene_Rotate` / `Exec_Scene_Rotate` | Yes | Wasm | 4/4 | New and imported |  |
| 0xca | Forward | `Init_Scene_Forward` / `Exec_Scene_Forward` | No | Missing | 1/1 | Retain |  |
| 0xcb | Sector | `Init_Scene_Sector` / `Exec_Scene_Sector` | Yes | JS | — | New and imported |  |
| 0xcd | Portal | `Init_Scene_Portal` / `Exec_Scene_Portal` | Yes | JS | 8/8 | New and imported |  |
| 0xce | Physic | `Init_Scene_Physic` / `Exec_Scene_Physic` | Yes | JS | 9/12 | New and imported | Collision box only |
| 0xcf | ForceLights | `Init_Scene_ForceLights` / `Exec_Scene_ForceLights` | No | Missing | 2/2 | Retain |  |
| 0xd2 | MatHack | `Init_Scene_MatHack` / `Exec_Scene_MatHack` | No | JS | — | Retain | Animated texture transforms and material colors |
| 0x180 | Adjust Pass | `Init_Scene_AdjustPass` / `Exec_Scene_AdjustPass` | No | Missing | 1/1 | Retain |  |
| 0x181 | Apply Spline | `Init_Scene_ApplySpline` / `Exec_Scene_ApplySpline` | Yes | Wasm | 1/1 | New and imported |  |
| 0x182 | Marker | `Init_Scene_Marker` / `Exec_Scene_Marker` | No | JS | 1/1 | Retain |  |
| 0x183 | LOD | `Init_Scene_LOD` / `Exec_Scene_LOD` | No | Missing | 1/1 | Retain |  |
| 0x184 | Ambient | `Init_Scene_Ambient` / `Exec_Scene_Ambient` | No | JS | 1/1 | Retain |  |
| 0x185 | Select | `Init_Scene_Select` / `Exec_Scene_Select` | Yes | Wasm | 1/1 | New and imported |  |

## SPLINE

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x18 | Spline | `Init_Misc_Spline` | No | Wasm | — | Retain | Camera paths and bone trains |
| 0x19 | ShakeEvent | `Init_Misc_Shaker` | No | JS | 17/17 | Retain | Camera shake, approximate noise |
| 0x1a | PipeSpline | `Init_Misc_PipeSpline` | No | JS | — | Retain | Pipe sections |
| 0x1b | MetaSpline | `Init_Misc_MetaSpline` | No | Missing | 8/8 | Retain |  |
| 0x1c | SplineScale | `Init_Misc_SplineScale` | No | Wasm | 4/4 | Retain |  |

## BITMAP

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x21 | Flat | `Bitmap_Flat` | Yes | Wasm | 3/3 | New and imported |  |
| 0x22 | Perlin | `Bitmap_Perlin` | Yes | Wasm | 11/11 | New and imported |  |
| 0x23 | Color | `Bitmap_Color` | Yes | Wasm | 2/2 | New and imported |  |
| 0x24 | Merge | `Bitmap_Merge` | Yes | Wasm | 1/1 | New and imported |  |
| 0x25 | Format | `Bitmap_Format` | No | Missing | 3/3 | Retain | Passes bitmap through |
| 0x26 | Render Target | `Bitmap_RenderTarget` | Yes | JS | 3/3 | New and imported | WebGL colour texture |
| 0x27 | GlowRectOld | `Bitmap_GlowRect` | Yes | Wasm | 11/11 | New and imported |  |
| 0x28 | Dots | `Bitmap_Dots` | Yes | Wasm | 4/4 | New and imported |  |
| 0x29 | Blur | `Bitmap_Blur` | Yes | Wasm | 4/4 | New and imported |  |
| 0x2a | Mask | `Bitmap_Mask` | Yes | Wasm | 1/1 | New and imported |  |
| 0x2b | HSCB | `Bitmap_HSCB` | Yes | Wasm | 4/4 | New and imported |  |
| 0x2c | Transform | `Bitmap_Rotate` | Yes | Wasm | 8/8 | New and imported |  |
| 0x2d | Distort | `Bitmap_Distort` | Yes | Wasm | 2/2 | New and imported |  |
| 0x2e | Normals | `Bitmap_Normals` | Yes | Wasm | 2/2 | New and imported |  |
| 0x2f | Light | `Bitmap_Light` | Yes | Wasm | 11/11 | New and imported |  |
| 0x30 | Bump | `Bitmap_Bump` | Yes | Wasm | 14/14 | New and imported |  |
| 0x31 | Text | `Bitmap_Text` | Yes | JS | 9/9 | New and imported | Supersampled system fonts and embedded glyphs |
| 0x32 | Cell | `Bitmap_Cell` | Yes | Wasm | 13/13 | New and imported |  |
| 0x33 | Wavelet | `Bitmap_Wavelet` | Yes | Wasm | 2/2 | New and imported |  |
| 0x34 | Gradient | `Bitmap_Gradient` | Yes | Wasm | 8/8 | New and imported |  |
| 0x35 | Range | `Bitmap_Range` | Yes | Wasm | 3/3 | New and imported |  |
| 0x36 | TransformMul | `Bitmap_RotateMul` | Yes | Wasm | 10/10 | New and imported |  |
| 0x37 | Twirl | `Bitmap_Twirl` | Yes | Wasm | 7/7 | New and imported |  |
| 0x38 | Sharpen | `Bitmap_Sharpen` | Yes | Wasm | 4/4 | New and imported |  |
| 0x39 | GlowRect | `Bitmap_GlowRect` | Yes | Wasm | 11/11 | New and imported |  |
| 0x3a | Import | `Bitmap_Import` | Yes | JS | — | New and imported | Embedded uncompressed BMP or JPEG |
| 0x3b | ColorBalance | `Bitmap_ColorBalance` | Yes | Wasm | 9/9 | New and imported |  |
| 0x3c | Unwrap | `Bitmap_Unwrap` | Yes | Wasm | 1/1 | New and imported |  |
| 0x3d | Bricks | `Bitmap_Bricks` | Yes | Wasm | 14/14 | New and imported |  |
| 0x3e | Bulge | `Bitmap_Bulge` | Yes | Wasm | 1/1 | New and imported |  |
| 0x3f | Render | `Bitmap_Render` / `Exec_Bitmap_Render` | No | JS | 2/2 | Retain | Static Viewport in WebGL materials |
| 0x40 | RenderAuto | `Bitmap_RenderAuto` / `Exec_Bitmap_RenderAuto` | No | Missing | 3/3 | Retain |  |
| 0x41 | Export | `Bitmap_Export` | Yes | JS | 1/1 | New and imported | 512 × 512 PNG download |
| 0x42 | Import 2 | `Bitmap_Import2` | No | Missing | 1/1 | Retain |  |
| 0x43 | Paste | `Bitmap_Paste` | Yes | Wasm | 8/8 | New and imported |  |
| 0x44 | VectorPath | `Bitmap_VectorPath` | No | Missing | 2/2 | Retain |  |
| 0x190 | GeloetTex | `Bitmap_Geloet` | No | Missing | 11/11 | Retain |  |

## EFFECT

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x60 | Dummy | `Init_Effect_Dummy` / `Exec_Effect_Dummy` | No | Missing | 3/3 | Retain |  |
| 0x61 | Print | `Init_Effect_Print` / `Exec_Effect_Print` | Yes | JS | 6/6 | New and imported | Material and font page, formatted game values |
| 0x64 | PartSystem | `Init_Effect_PartSystem` / `Exec_Effect_PartSystem` | Yes | JS | 12/12 | New and imported |  |
| 0x65 | Chaos1 | `Init_Effect_Chaos1` / `Exec_Effect_Chaos1` | No | Missing | 13/13 | Retain |  |
| 0x66 | Tourque | `Init_Effect_Tourque` / `Exec_Effect_Tourque` | No | Missing | 15/15 | Retain |  |
| 0x67 | Stream | `Init_Effect_Stream` / `Exec_Effect_Stream` | No | Missing | 36/36 | Retain |  |
| 0x68 | ImgLayer | `Init_Effect_ImageLayer` / `Exec_Effect_ImageLayer` | No | Missing | 4/4 | Retain |  |
| 0x69 | Billboards | `Init_Effect_Billboards` / `Exec_Effect_Billboards` | No | Missing | 4/4 | Retain |  |
| 0x6b | ChainLine | `Init_Effect_ChainLine` / `Exec_Effect_ChainLine` | No | JS | 21/21 | Retain | Marker endpoints and Verlet simulation |
| 0x6c | aRTifakktory | `Init_Effect_JPEG` / `Exec_Effect_JPEG` | No | Missing | 5/5 | Retain |  |
| 0x6d | LineShuffle | `Init_Effect_LineShuffle` / `Exec_Effect_LineShuffle` | No | Missing | 1/1 | Retain |  |
| 0x6e | BillboardField | `Init_Effect_BillboardField` / `Exec_Effect_BillboardField` | No | Missing | 15/15 | Retain |  |
| 0x6f | BP06Spirit | `Init_Effect_BP06Spirit` / `Exec_Effect_BP06Spirit` | No | Missing | 17/17 | Retain |  |
| 0x70 | BP06Jungle | `Init_Effect_BP06Jungle` / `Exec_Effect_BP06Jungle` | No | Missing | 12/12 | Retain |  |
| 0x71 | Geloet2D | `Init_Effect_Geloet2D` / `Exec_Effect_Geloet2D` | No | Missing | 11/11 | Retain |  |
| 0x72 | GeloetMesh | `Init_Effect_GeloetMesh` / `Exec_Effect_GeloetMesh` | No | Missing | 8/8 | Retain |  |
| 0x73 | Water | `Init_Effect_Water` / `Exec_Effect_Water` | No | JS | 6/6 | Retain | Spline-key impulses |
| 0x74 | Glare | `Init_Effect_Glare` / `Exec_Effect_Glare` | No | JS | 11/11 | Retain | Filtered downsampling and separable glare on WebGL |
| 0x75 | Color Correction | `Init_Effect_ColorCorrection` / `Exec_Effect_ColorCorrection` | No | JS | 11/11 | Retain | WebGL colour and brightness ranges |
| 0x76 | Grid stuff | `Init_Effect_GridStuff` / `Exec_Effect_GridStuff` | No | Missing | 4/4 | Retain |  |
| 0x77 | Cubehorde | `Init_Effect_Cubes` / `Exec_Effect_Cubes` | No | Missing | 17/17 | Retain |  |
| 0x78 | Bounceworm | `Init_Effect_BounceWorm` / `Exec_Effect_BounceWorm` | No | Missing | 7/7 | Retain |  |
| 0x79 | Wirbeln | `Init_Effect_Wirbeln` / `Exec_Effect_Wirbeln` | No | Missing | 12/12 | Retain |  |
| 0x7a | XSI2Cube | `Init_Effect_XSI2Cube` / `Exec_Effect_XSI2Cube` | No | Missing | 1/1 | Retain |  |
| 0x7b | Cubemorpher | `Init_Effect_CubeMorpher` / `Exec_Effect_CubeMorpher` | No | Missing | — | Retain |  |
| 0x7d | ImageJukebox | `Init_Effect_ImageJukebox` / `Exec_Effect_ImageJukebox` | No | Missing | 5/5 | Retain |  |

## IMGLIST

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x7c | ImageList | `Init_Misc_ImageList` | No | Missing | 2/2 | Retain |  |

## MESH

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0x81 | Cube | `Mesh_Cube` | Yes | Wasm chain | 13/13 | New and imported |  |
| 0x82 | Cylinder | `Mesh_Cylinder` | Yes | Wasm chain | 5/5 | New and imported |  |
| 0x83 | Torus | `Mesh_Torus` | Yes | Wasm chain | 7/7 | New and imported |  |
| 0x84 | Sphere | `Mesh_Sphere` | Yes | Wasm chain | 2/2 | New and imported |  |
| 0x85 | Select All | `Mesh_SelectAll` | Yes | Wasm chain | 2/2 | New and imported |  |
| 0x86 | Select Cube | `Mesh_SelectCube` | Yes | Wasm chain | 8/8 | New and imported |  |
| 0x87 | Subdivide | `Mesh_Subdivide` | Yes | Wasm chain | 3/3 | New and imported |  |
| 0x88 | Transform | `Mesh_Transform` | Yes | Wasm chain | 10/10 | New and imported |  |
| 0x89 | TransEx | `Mesh_TransformEx` | Yes | Wasm chain | 12/12 | New and imported |  |
| 0x8a | Crease | `Mesh_Crease` | Yes | JS | 3/3 | New and imported |  |
| 0x8b | UnCrease | `Mesh_UnCrease` | Yes | JS | 3/3 | New and imported |  |
| 0x8c | Triangulate | `Mesh_Triangulate` | Yes | Wasm chain | 3/3 | New and imported |  |
| 0x8d | Cut | `Mesh_Cut` | Yes | JS | 4/4 | New and imported | Clips triangles and caps separate loops |
| 0x8e | Extrude Normal | `Mesh_ExtrudeNormal` | Yes | Wasm chain | 2/2 | New and imported |  |
| 0x8f | Displace | `Mesh_Displace` | Yes | Wasm chain | 4/4 | New and imported |  |
| 0x90 | Bevel | `Mesh_Bevel` | Yes | JS | 4/4 | New and imported |  |
| 0x91 | Perlin Displace | `Mesh_Perlin` | Yes | Wasm chain | 13/13 | New and imported |  |
| 0x92 | Add | `Mesh_Add` | Yes | JS | — | New and imported |  |
| 0x93 | Delete Faces | `Mesh_DeleteFaces` | Yes | Wasm chain | 1/1 | New and imported |  |
| 0x94 | Select Random | `Mesh_SelectRandom` | Yes | Wasm chain | 4/4 | New and imported |  |
| 0x95 | Multiply | `Mesh_Multiply` | Yes | JS | 17/17 | New and imported |  |
| 0x96 | MatLink | `Mesh_MatLink` | Yes | JS | 2/2 | New and imported |  |
| 0x99 | BeginRec | `Mesh_BeginRecord` | No | Missing | — | Retain |  |
| 0x9a | Extrude | `Mesh_Extrude` | Yes | JS | 13/13 | New and imported |  |
| 0x9c | CollCube | `Mesh_CollisionCube` | Yes | JS | 14/14 | New and imported |  |
| 0x9d | Grid | `Mesh_Grid` | Yes | Wasm chain | 3/3 | New and imported |  |
| 0xa0 | Bend | `Mesh_Bend` | Yes | Wasm chain | 24/24 | New and imported |  |
| 0xa1 | Select Logic | `Mesh_SelectLogic` | Yes | Wasm chain | 4/4 | New and imported |  |
| 0xa2 | Select Grow | `Mesh_SelectGrow` | Yes | Wasm chain | 4/4 | New and imported |  |
| 0xa3 | Invert | `Mesh_Invert` | Yes | Wasm chain | — | New and imported |  |
| 0xa4 | Set Pivot | `Mesh_SetPivot` | Yes | Wasm chain | 4/4 | New and imported |  |
| 0xa5 | UVProject | `Mesh_UVProjection` | Yes | Wasm chain | 11/11 | New and imported |  |
| 0xa6 | Center | `Mesh_Center` | Yes | Wasm chain | 2/2 | New and imported |  |
| 0xa7 | AutoColl | `Mesh_AutoCollision` | Yes | JS | 6/6 | New and imported |  |
| 0xa8 | SelectSphere | `Mesh_SelectSphere` | Yes | Wasm chain | 8/8 | New and imported |  |
| 0xa9 | SelectFace | `Mesh_SelectFace` | Yes | Wasm chain | 3/3 | New and imported |  |
| 0xaa | SelectAngle | `Mesh_SelectAngle` | Yes | Wasm chain | 5/5 | New and imported |  |
| 0xab | Bend 2 | `Mesh_Bend2` | Yes | Wasm chain | 8/8 | New and imported |  |
| 0xac | SmAngle | `Mesh_SmoothAngle` | Yes | JS | 1/1 | New and imported | Triangle face normals |
| 0xad | Color | `Mesh_Color` | Yes | JS | 9/9 | New and imported |  |
| 0xae | Bend Spline | `Mesh_BendS` | No | Missing | 7/7 | Retain |  |
| 0xaf | Light Slot | `Mesh_LightSlot` | Yes | JS | 6/6 | New and imported |  |
| 0xb0 | ShadowEnable | `Mesh_ShadowEnable` | Yes | JS | 1/1 | New and imported |  |
| 0xb1 | XSI | `Mesh_XSI` | No | Missing | — | Retain |  |
| 0xb3 | SingleVert | `Mesh_SingleVert` | No | Missing | — | Retain |  |
| 0xb4 | Multiply 2 | `Mesh_Multiply2` | Yes | JS | 20/20 | New and imported |  |

## SMESH

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0xb2 | BSP | `Mesh_BSP` | No | Missing | — | Retain |  |

## MINMESH

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0xb5 | &lt;- Mesh | `Mesh_ToMin` | Yes | JS | — | New and imported | Shared triangle representation |
| 0x100 | SingleVert | `MinMesh_SingleVert` | Yes | Wasm chain | — | New and imported |  |
| 0x101 | Grid | `MinMesh_Grid` | Yes | Wasm chain | 3/3 | New and imported |  |
| 0x102 | Cube | `MinMesh_Cube` | Yes | Wasm chain | 13/13 | New and imported |  |
| 0x103 | Torus | `MinMesh_Torus` | Yes | Wasm chain | 7/7 | New and imported |  |
| 0x104 | Sphere | `MinMesh_Sphere` | Yes | Wasm chain | 2/2 | New and imported |  |
| 0x105 | Cylinder | `MinMesh_Cylinder` | Yes | Wasm chain | 5/5 | New and imported |  |
| 0x106 | XSI | `MinMesh_XSI` | No | Missing | — | Retain |  |
| 0x107 | MTetra | `MinMesh_MTetra` | No | Missing | 1/1 | Retain |  |
| 0x108 | OBJ | `MinMesh_OBJ` | No | Missing | — | Retain |  |
| 0x10f | Kopuli | `MinMesh_Kopuli` | No | Missing | — | Retain |  |
| 0x110 | MatLink | `MinMesh_MatLink` | Yes | JS | 2/2 | New and imported |  |
| 0x111 | Add | `MinMesh_Add` | Yes | JS | — | New and imported |  |
| 0x112 | Select All | `MinMesh_SelectAll` | Yes | Wasm chain | 1/1 | New and imported |  |
| 0x113 | Select Cube | `MinMesh_SelectCube` | Yes | Wasm chain | 7/7 | New and imported |  |
| 0x114 | Delete Faces | `MinMesh_DeleteFaces` | Yes | Wasm chain | — | New and imported |  |
| 0x115 | Invert | `MinMesh_Invert` | Yes | Wasm chain | — | New and imported |  |
| 0x116 | MatLinkId | `MinMesh_MatLinkId` | No | Missing | 2/2 | Retain |  |
| 0x117 | MatInput | `MinMesh_MatLink` | Yes | JS | 2/2 | New and imported |  |
| 0x120 | Transform | `MinMesh_TransformEx` | Yes | Wasm chain | 10/10 | New and imported |  |
| 0x121 | TransEx | `MinMesh_TransformEx` | Yes | Wasm chain | 10/12 | New and imported |  |
| 0x122 | Extrude Normal | `MinMesh_ExtrudeNormal` | Yes | Wasm chain | 2/2 | New and imported |  |
| 0x123 | Displace | `MinMesh_Displace` | Yes | Wasm chain | 4/4 | New and imported |  |
| 0x124 | Perlin Displace | `MinMesh_Perlin` | Yes | Wasm chain | 13/13 | New and imported |  |
| 0x125 | Bend 2 | `MinMesh_Bend2` | Yes | Wasm chain | 8/8 | New and imported |  |
| 0x126 | Extrude | `MinMesh_Extrude` | Yes | Wasm chain | 5/5 | New and imported |  |
| 0x127 | BakeAnimation | `MinMesh_BakeAnimation` | No | Missing | 2/2 | Retain |  |
| 0x128 | BoneChain | `MinMesh_BoneChain` | No | JS | 8/8 | Retain |  |
| 0x129 | BoneTrain | `MinMesh_BoneTrain` | No | JS | 3/3 | Retain |  |
| 0x12a | Triangulate | `MinMesh_Triangulate` | Yes | Wasm chain | — | New and imported |  |
| 0x12b | Compress | `MinMesh_Compress` | No | Missing | — | Retain |  |
| 0x12c | Pipe | `MinMesh_Pipe` | No | JS | 4/4 | Retain | Straight sections and elbows |
| 0x12d | ScaleAnim | `MinMesh_ScaleAnim` | No | Missing | 1/1 | Retain |  |
| 0x12e | RenderAutoMap | `MinMesh_RenderAutoMap` | No | Missing | 1/1 | Retain |  |
| 0x12f | Multiply | `MinMesh_Multiply` | Yes | JS | 16/17 | New and imported |  |
| 0x130 | Multiply 2 | `MinMesh_Multiply2` | Yes | JS | 20/20 | New and imported |  |
| 0x131 | Center | `MinMesh_Center` | Yes | Wasm chain | 1/1 | New and imported |  |
| 0x132 | Select Logic | `MinMesh_SelectLogic` | Yes | Wasm chain | 1/1 | New and imported |  |
| 0x133 | Font3D | `MinMesh_Font3D` | No | JS | 3/3 | Retain | Browser font contours |
| 0x134 | Explode | `MinMesh_Explode` | No | JS | 21/21 | Retain | Triangle fragments with kinetic splines |

## MATERIAL

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0xd0 | Material | `Init_Material_Material` / `Exec_Material_Material` | Yes | JS | 47/64 | New and imported |  |
| 0xd1 | Add Material | `Material_Add` | Yes | JS | — | New and imported |  |
| 0xd3 | Material 2.0 | `Init_Material_Material20` / `Exec_Material_Material20` | Yes | JS | 36/42 | New and imported | WebGL demo lighting, detail, bump, cutout and reflection maps |

## IPP

| ID | Operator | Original functions | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0xe2 | Copy | `Init_IPP_Copy` / `Exec_IPP_Copy` | Yes | JS | 3/3 | New and imported |  |
| 0xe3 | Blur | `Init_IPP_Blur` / `Exec_IPP_Blur` | Yes | JS | 5/5 | New and imported |  |
| 0xe4 | Crashzoom | `Init_IPP_Crashzoom` / `Exec_IPP_Crashzoom` | Yes | JS | 6/6 | New and imported |  |
| 0xe5 | Sharpen | `Init_IPP_Sharpen` / `Exec_IPP_Sharpen` | Yes | JS | 4/4 | New and imported |  |
| 0xe6 | Color | `Init_IPP_Color` / `Exec_IPP_Color` | Yes | JS | 4/4 | New and imported |  |
| 0xe7 | Merge | `Init_IPP_Merge` / `Exec_IPP_Merge` | Yes | JS | 4/4 | New and imported |  |
| 0xe8 | Mask | `Init_IPP_Mask` / `Exec_IPP_Mask` | Yes | JS | 1/1 | New and imported |  |
| 0xe9 | Layer2D | `Init_IPP_Layer2D` / `Exec_IPP_Layer2D` | Yes | JS | 11/11 | New and imported | Layer tint and animated two-map materials |
| 0xea | Select | `Init_IPP_Select` / `Exec_IPP_Select` | Yes | JS | — | New and imported | Active image branches in input order |
| 0xeb | Rendertarget | `Init_IPP_RenderTarget` / `Exec_IPP_RenderTarget` | Yes | JS | — | New and imported | WebGL colour capture |
| 0xec | HSCB | `Init_IPP_HSCB` / `Exec_IPP_HSCB` | Yes | JS | 5/5 | New and imported |  |
| 0xed | JPEG | `Init_IPP_JPEG` / `Exec_IPP_JPEG` | Yes | JS | 3/3 | New and imported | Four-phase filter from geneffectipp.cpp |
| 0xf0 | Viewport | `Init_IPP_Viewport` / `Exec_IPP_Viewport` | Yes | JS | 24/24 | New and imported | Event-scoped cameras and multiple viewports |

## Differences in the game registry

These commands differ in parameter encoding, labels, name or function bindings. The Wasm build uses the main tree’s algorithms. A matching command ID does not establish that two historical implementations produce the same result.

| ID | Main encoding | Game encoding | Game functions |
| --- | --- | --- | --- |
| 0x19 | bffffffffffffffff | bffffffffffffffff | `Init_Misc_Shaker` |
| 0x27 | eeeeeecegbb | eeeeeeceebb | `Bitmap_GlowRect` |
| 0x29 | bggg | bggg | `Bitmap_Blur` |
| 0x2c | eggeebbb | eggeebbb | `Bitmap_Rotate` |
| 0x2d | eb | eb | `Bitmap_Distort` |
| 0x2e | gb | eb | `Bitmap_Normals` |
| 0x2f | bgggeeccege | beeeeecceee | `Bitmap_Light` |
| 0x30 | bgggeeccegecge | bgggeecceeecge | `Bitmap_Bump` |
| 0x31 | eeggcbbgg | eeeecbbee | `Bitmap_Text` |
| 0x32 | bbcccbbggbebf | bbcccbbeebebf | `Bitmap_Cell` |
| 0x33 | bb | be | `Bitmap_Wavelet` |
| 0x34 | bbccgegb | bbcceeeb | `Bitmap_Gradient` |
| 0x36 | eggeebcbbc | eggeebcbbc | `Bitmap_RotateMul` |
| 0x37 | ggeeeeb | ggeeeeb | `Bitmap_Twirl` |
| 0x38 | beee | beee | `Bitmap_Sharpen` |
| 0x39 | eeeeeecegbb | eeeeeeceebb | `Bitmap_GlowRect` |
| 0x3d | bbcccffbbbbbff | bbcccffbbbbbff | `Bitmap_Bricks` |
| 0x63 | bbsffffffffffffffbgg | bbsffffffffffffff | `Init_Effect_PartEmitter` / `Exec_Effect_PartEmitter` |
| 0x64 | bmcccffffffb | bscccffffffb | `Init_Effect_PartSystem` / `Exec_Effect_PartSystem` |
| 0x66 | biibffffffffffb | biibffffffffffb | `Init_Effect_Tourque` / `Exec_Effect_Tourque` |
| 0x91 | bfffeeeffffff | bfffeeeffffff | `Mesh_Perlin` |
| 0xc4 | eeefffbecff | eeefffbecff | `Init_Scene_Light` / `Exec_Scene_Light` |
| 0xc5 | sibgggggggggfgggffffffffffffff | bibgggggggggfggg | `Init_Scene_Particles` / `Exec_Scene_Particles` |
| 0xd0 | iii-iiiiiiiiiiiiiiiii--iffffccccf-fffeeefffffeffiiifii--iiiiffff | iii-iiiiiiiiiiiiiiiii--iffffccccf-fffeeefffffeffiiifii--iiiiffff | `Init_Material_Material` / `Exec_Material_Material` |
| 0xd3 | iccgg---iiiiggggiii-ggg-gggggggggggggggggg | iccgg---iiiiggggiii-ggg-gggggggggggggg | `Init_Material_Material20` |
| 0xe2 | bcf | bcf | `Init_IPP_Copy` / `Exec_IPP_Copy` |
| 0xe3 | bfebb | bfebb | `Init_IPP_Blur` / `Exec_IPP_Blur` |
| 0xe4 | bbgeee | bbgeee | `Init_IPP_Crashzoom` / `Exec_IPP_Crashzoom` |
| 0xe5 | becb | becb | `Init_IPP_Sharpen` / `Exec_IPP_Sharpen` |
| 0xe6 | bcbc | bcbc | `Init_IPP_Color` / `Exec_IPP_Color` |
| 0xe7 | bbbc | bbbc | `Init_IPP_Merge` / `Exec_IPP_Merge` |
| 0xe8 | b | b | `Init_IPP_Mask` / `Exec_IPP_Mask` |
| 0xe9 | bfffffffffb | bfffffffffb | `Init_IPP_Layer2D` / `Exec_IPP_Layer2D` |
| 0xec | bgggg | bgggg | `Init_IPP_HSCB` / `Exec_IPP_HSCB` |
| 0xed | bbg | bbg | `Init_IPP_JPEG` / `Exec_IPP_JPEG` |
| 0xf0 | bicggggggffffffcffggffff | bicggggggffffffcffggffff | `Init_IPP_Viewport` / `Exec_IPP_Viewport` |
| 0x103 | bbffeeb | bbffeeb | `MinMesh_Torus` |
| 0x106 | — | — | `MinMesh_XSI` |
| 0x121 | iggggggfffbb | bggggggfffbb | `MinMesh_TransformEx` |
| 0x124 | bfffeeeffffff | bfffeeeffffff | `MinMesh_Perlin` |
| 0x129 | fbf | fb | `MinMesh_BoneTrain` |
| 0x12c | bfff | bff | `MinMesh_Pipe` |

The following commands occur only in the main registry.

0x16 EventTime, 0x1c SplineScale, 0x41 Export, 0x42 Import 2, 0x43 Paste, 0x44 VectorPath, 0x71 Geloet2D, 0x72 GeloetMesh, 0x73 Water, 0x74 Glare, 0x75 Color Correction, 0x76 Grid stuff, 0x77 Cubehorde, 0x78 Bounceworm, 0x79 Wirbeln, 0x7a XSI2Cube, 0x7b Cubemorpher, 0x7c ImageList, 0x7d ImageJukebox, 0x108 OBJ, 0x12b Compress, 0x133 Font3D, 0x134 Explode, 0x185 Select, 0x190 GeloetTex.
