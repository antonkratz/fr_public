# Operator coverage

The full [Werk registration table](../../werkkzeug3/werkops.cpp) contains 218 distinct command IDs, including the Unknown placeholder. **Add operator** offers 147 in new projects. The editor also reads the [game branch](../../werkkzeug3_kkrieger/werkops.cpp).

- **Create** means that the command has an editable default record. Some commands require an input, link or timeline event before they produce output.
- **Playback** describes the browser implementation. Partial means that a handler exists and that output, parameters or limits can differ from the original. Missing commands can pass an input through without executing their own effect.
- **Fields** counts numeric words that have a caption in the original editor definition. The denominator includes reserved words. Other fields can appear as raw values. This count describes the inspector, independent of playback.
- **Save** distinguishes commands that the editor can write into a new .k file from records that it can retain in an imported file. Existing binary documents keep their version. A saved record does not imply that the engine can evaluate it.

Animation stacks can be stored on any operator. Playback evaluates scene transforms, cameras, lights, particles, selected event and switch controls, viewport and supported image passes. Static mesh and texture construction does not run again each frame. Spline curves in the document and the separate Spline blob operators use different formats.

The browser uses a shared resolution for intermediate bitmaps and triangle meshes for both mesh families. Demo graphs can share rendered views, schedule separate cameras and capture intermediate images on WebGL. Camera Spline blobs are read from imported documents. Arbitrary V2 audio projects and the native executable packer remain unsupported.

Run `npm run coverage` from `web/` after changing registrations or handlers. The test suite checks that this list matches the registry and that each menu entry can be saved and reopened.

## ANY

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x01 | Load | Yes | Partial | — | New and imported |  |
| 0x02 | Store | Yes | Partial | — | New and imported |  |
| 0x03 | Nop | Yes | Partial | — | New and imported |  |
| 0x04 | Unknown | No | Missing | — | Retain |  |
| 0x05 | Time | Yes | Partial | — | New and imported | First active event |
| 0x06 | Event | Yes | Partial | 1/1 | New and imported | Overlapping timeline instances |
| 0x07 | Trigger | Yes | Partial | 18/18 | New and imported | One active trigger instance |
| 0x08 | Delay | Yes | Partial | 7/7 | New and imported |  |
| 0x09 | If | Yes | Partial | 2/2 | New and imported |  |
| 0x0a | SetIf | Yes | Partial | 4/4 | New and imported |  |
| 0x0b | State | Yes | Partial | 5/5 | New and imported |  |
| 0x0c | PlaySample | Yes | Partial | 7/7 | New and imported | Bundled sound bank only |
| 0x0e | Menu | Yes | Partial | 3/5 | New and imported | Switch navigation |
| 0x16 | EventTime | Yes | Partial | — | New and imported | Holds time outside the interval |

## DEMO

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x0d | Demo | Yes | Partial | — | New and imported | Sequential viewport passes |
| 0x0f | Master Camera | Yes | Partial | 12/12 | New and imported |  |

## SCENE

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x10 | KKriegerPara | Yes | Partial | 57/57 | New and imported | Inventory, weapons, spawn and selected movement settings |
| 0x11 | Monster | Yes | Partial | 29/29 | New and imported |  |
| 0x12 | KKriegerEvents | Yes | Partial | 1/1 | New and imported | Eight links per event type |
| 0x13 | Respawn | Yes | Partial | 5/5 | New and imported |  |
| 0x14 | SplashDamage | Yes | Partial | 3/3 | New and imported |  |
| 0x15 | MonsterFlags | Yes | Partial | 3/3 | New and imported |  |
| 0x63 | PartEmitter | Yes | Partial | 20/20 | New and imported |  |
| 0x6a | WalkTheSpline | No | Missing | 6/6 | Retain |  |
| 0xc0 | Scene | Yes | Partial | 10/10 | New and imported |  |
| 0xc1 | Add | Yes | Partial | — | New and imported |  |
| 0xc2 | Multiply | Yes | Partial | 10/10 | New and imported | Fixed maximum copy count |
| 0xc3 | Transform | Yes | Partial | 9/9 | New and imported |  |
| 0xc4 | Light | Yes | Partial | 10/11 | New and imported |  |
| 0xc5 | Particles | Yes | Partial | 30/30 | New and imported | Seeded particles with line, curve and connected spline paths |
| 0xc6 | Camera | Yes | Partial | 9/9 | New and imported |  |
| 0xc7 | Limb | Yes | Partial | 9/9 | New and imported |  |
| 0xc8 | Walk | No | Partial | 39/39 | Retain | Foot placement and body motion, without terrain probes |
| 0xc9 | Rotate | Yes | Partial | 4/4 | New and imported |  |
| 0xca | Forward | No | Missing | 1/1 | Retain |  |
| 0xcb | Sector | Yes | Partial | — | New and imported |  |
| 0xcd | Portal | Yes | Partial | 8/8 | New and imported |  |
| 0xce | Physic | Yes | Partial | 9/12 | New and imported | Collision box only |
| 0xcf | ForceLights | No | Missing | 2/2 | Retain |  |
| 0xd2 | MatHack | No | Partial | — | Retain | Animated texture transforms and material colors |
| 0x180 | Adjust Pass | No | Missing | 1/1 | Retain |  |
| 0x181 | Apply Spline | No | Missing | 1/1 | Retain |  |
| 0x182 | Marker | No | Partial | 1/1 | Retain |  |
| 0x183 | LOD | No | Missing | 1/1 | Retain |  |
| 0x184 | Ambient | No | Partial | 1/1 | Retain |  |
| 0x185 | Select | No | Missing | 1/1 | Retain |  |

## SPLINE

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x18 | Spline | No | Partial | — | Retain | Camera paths and bone trains |
| 0x19 | ShakeEvent | No | Partial | 17/17 | Retain | Camera shake, approximate noise |
| 0x1a | PipeSpline | No | Partial | — | Retain | Pipe sections |
| 0x1b | MetaSpline | No | Missing | 8/8 | Retain |  |
| 0x1c | SplineScale | No | Partial | 4/4 | Retain |  |

## BITMAP

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x21 | Flat | Yes | Partial | 3/3 | New and imported |  |
| 0x22 | Perlin | Yes | Partial | 11/11 | New and imported |  |
| 0x23 | Color | Yes | Partial | 2/2 | New and imported |  |
| 0x24 | Merge | Yes | Partial | 1/1 | New and imported |  |
| 0x25 | Format | No | Missing | 3/3 | Retain | Passes bitmap through |
| 0x26 | Render Target | Yes | Partial | 3/3 | New and imported | WebGL colour texture |
| 0x27 | GlowRectOld | Yes | Partial | 11/11 | New and imported |  |
| 0x28 | Dots | Yes | Partial | 4/4 | New and imported |  |
| 0x29 | Blur | Yes | Partial | 4/4 | New and imported |  |
| 0x2a | Mask | Yes | Partial | 1/1 | New and imported |  |
| 0x2b | HSCB | Yes | Partial | 4/4 | New and imported |  |
| 0x2c | Transform | Yes | Partial | 8/8 | New and imported |  |
| 0x2d | Distort | Yes | Partial | 2/2 | New and imported |  |
| 0x2e | Normals | Yes | Partial | 2/2 | New and imported |  |
| 0x2f | Light | Yes | Partial | 11/11 | New and imported |  |
| 0x30 | Bump | Yes | Partial | 14/14 | New and imported |  |
| 0x31 | Text | Yes | Partial | 9/9 | New and imported | Supersampled system fonts and embedded glyphs |
| 0x32 | Cell | Yes | Partial | 13/13 | New and imported |  |
| 0x33 | Wavelet | Yes | Partial | 2/2 | New and imported |  |
| 0x34 | Gradient | Yes | Partial | 8/8 | New and imported |  |
| 0x35 | Range | Yes | Partial | 3/3 | New and imported |  |
| 0x36 | TransformMul | Yes | Partial | 10/10 | New and imported |  |
| 0x37 | Twirl | Yes | Partial | 7/7 | New and imported |  |
| 0x38 | Sharpen | Yes | Partial | 4/4 | New and imported |  |
| 0x39 | GlowRect | Yes | Partial | 11/11 | New and imported |  |
| 0x3a | Import | Yes | Partial | — | New and imported | Embedded uncompressed BMP or JPEG |
| 0x3b | ColorBalance | Yes | Partial | 9/9 | New and imported |  |
| 0x3c | Unwrap | Yes | Partial | 1/1 | New and imported |  |
| 0x3d | Bricks | Yes | Partial | 14/14 | New and imported |  |
| 0x3e | Bulge | Yes | Partial | 1/1 | New and imported |  |
| 0x3f | Render | No | Partial | 2/2 | Retain | Static Viewport in WebGL materials |
| 0x40 | RenderAuto | No | Missing | 3/3 | Retain |  |
| 0x41 | Export | Yes | Partial | 1/1 | New and imported | 512 × 512 PNG download |
| 0x42 | Import 2 | No | Missing | 1/1 | Retain |  |
| 0x43 | Paste | Yes | Partial | 8/8 | New and imported |  |
| 0x44 | VectorPath | No | Missing | 2/2 | Retain |  |
| 0x190 | GeloetTex | No | Missing | 11/11 | Retain |  |

## EFFECT

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x60 | Dummy | No | Missing | 3/3 | Retain |  |
| 0x61 | Print | Yes | Partial | 6/6 | New and imported | Material and font page, formatted game values |
| 0x64 | PartSystem | Yes | Partial | 12/12 | New and imported |  |
| 0x65 | Chaos1 | No | Missing | 13/13 | Retain |  |
| 0x66 | Tourque | No | Missing | 15/15 | Retain |  |
| 0x67 | Stream | No | Missing | 36/36 | Retain |  |
| 0x68 | ImgLayer | No | Missing | 4/4 | Retain |  |
| 0x69 | Billboards | No | Missing | 4/4 | Retain |  |
| 0x6b | ChainLine | No | Partial | 21/21 | Retain | Marker endpoints and Verlet simulation |
| 0x6c | aRTifakktory | No | Missing | 5/5 | Retain |  |
| 0x6d | LineShuffle | No | Missing | 1/1 | Retain |  |
| 0x6e | BillboardField | No | Missing | 15/15 | Retain |  |
| 0x6f | BP06Spirit | No | Missing | 17/17 | Retain |  |
| 0x70 | BP06Jungle | No | Missing | 12/12 | Retain |  |
| 0x71 | Geloet2D | No | Missing | 11/11 | Retain |  |
| 0x72 | GeloetMesh | No | Missing | 8/8 | Retain |  |
| 0x73 | Water | No | Partial | 6/6 | Retain | Spline-key impulses |
| 0x74 | Glare | No | Partial | 11/11 | Retain | Filtered downsampling and separable glare on WebGL |
| 0x75 | Color Correction | No | Partial | 11/11 | Retain | WebGL colour and brightness ranges |
| 0x76 | Grid stuff | No | Missing | 4/4 | Retain |  |
| 0x77 | Cubehorde | No | Missing | 17/17 | Retain |  |
| 0x78 | Bounceworm | No | Missing | 7/7 | Retain |  |
| 0x79 | Wirbeln | No | Missing | 12/12 | Retain |  |
| 0x7a | XSI2Cube | No | Missing | 1/1 | Retain |  |
| 0x7b | Cubemorpher | No | Missing | — | Retain |  |
| 0x7d | ImageJukebox | No | Missing | 5/5 | Retain |  |

## IMGLIST

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x7c | ImageList | No | Missing | 2/2 | Retain |  |

## MESH

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0x81 | Cube | Yes | Partial | 13/13 | New and imported |  |
| 0x82 | Cylinder | Yes | Partial | 5/5 | New and imported |  |
| 0x83 | Torus | Yes | Partial | 7/7 | New and imported |  |
| 0x84 | Sphere | Yes | Partial | 2/2 | New and imported |  |
| 0x85 | Select All | Yes | Partial | 2/2 | New and imported |  |
| 0x86 | Select Cube | Yes | Partial | 8/8 | New and imported |  |
| 0x87 | Subdivide | Yes | Partial | 3/3 | New and imported |  |
| 0x88 | Transform | Yes | Partial | 10/10 | New and imported |  |
| 0x89 | TransEx | Yes | Partial | 12/12 | New and imported |  |
| 0x8a | Crease | Yes | Partial | 3/3 | New and imported |  |
| 0x8b | UnCrease | Yes | Partial | 3/3 | New and imported |  |
| 0x8c | Triangulate | Yes | Partial | 3/3 | New and imported |  |
| 0x8d | Cut | Yes | Partial | 4/4 | New and imported | Clips triangles and caps separate loops |
| 0x8e | Extrude Normal | Yes | Partial | 2/2 | New and imported |  |
| 0x8f | Displace | Yes | Partial | 4/4 | New and imported |  |
| 0x90 | Bevel | Yes | Partial | 4/4 | New and imported |  |
| 0x91 | Perlin Displace | Yes | Partial | 13/13 | New and imported |  |
| 0x92 | Add | Yes | Partial | — | New and imported |  |
| 0x93 | Delete Faces | Yes | Partial | 1/1 | New and imported |  |
| 0x94 | Select Random | Yes | Partial | 4/4 | New and imported |  |
| 0x95 | Multiply | Yes | Partial | 17/17 | New and imported |  |
| 0x96 | MatLink | Yes | Partial | 2/2 | New and imported |  |
| 0x99 | BeginRec | No | Missing | — | Retain |  |
| 0x9a | Extrude | Yes | Partial | 13/13 | New and imported |  |
| 0x9c | CollCube | Yes | Partial | 14/14 | New and imported |  |
| 0x9d | Grid | Yes | Partial | 3/3 | New and imported |  |
| 0xa0 | Bend | Yes | Partial | 24/24 | New and imported |  |
| 0xa1 | Select Logic | Yes | Partial | 4/4 | New and imported |  |
| 0xa2 | Select Grow | Yes | Partial | 4/4 | New and imported |  |
| 0xa3 | Invert | Yes | Partial | — | New and imported |  |
| 0xa4 | Set Pivot | No | Missing | 4/4 | Retain |  |
| 0xa5 | UVProject | Yes | Partial | 11/11 | New and imported |  |
| 0xa6 | Center | Yes | Partial | 2/2 | New and imported |  |
| 0xa7 | AutoColl | Yes | Partial | 6/6 | New and imported |  |
| 0xa8 | SelectSphere | Yes | Partial | 8/8 | New and imported |  |
| 0xa9 | SelectFace | Yes | Partial | 3/3 | New and imported |  |
| 0xaa | SelectAngle | Yes | Partial | 5/5 | New and imported |  |
| 0xab | Bend 2 | Yes | Partial | 8/8 | New and imported |  |
| 0xac | SmAngle | Yes | Partial | 1/1 | New and imported | Triangle face normals |
| 0xad | Color | Yes | Partial | 9/9 | New and imported |  |
| 0xae | Bend Spline | No | Missing | 7/7 | Retain |  |
| 0xaf | Light Slot | Yes | Partial | 6/6 | New and imported |  |
| 0xb0 | ShadowEnable | Yes | Partial | 1/1 | New and imported |  |
| 0xb1 | XSI | No | Missing | — | Retain |  |
| 0xb3 | SingleVert | No | Missing | — | Retain |  |
| 0xb4 | Multiply 2 | Yes | Partial | 20/20 | New and imported |  |

## SMESH

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0xb2 | BSP | No | Missing | — | Retain |  |

## MINMESH

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0xb5 | &lt;- Mesh | Yes | Partial | — | New and imported | Shared triangle representation |
| 0x100 | SingleVert | No | Missing | — | Retain |  |
| 0x101 | Grid | Yes | Partial | 3/3 | New and imported |  |
| 0x102 | Cube | Yes | Partial | 13/13 | New and imported |  |
| 0x103 | Torus | Yes | Partial | 7/7 | New and imported |  |
| 0x104 | Sphere | Yes | Partial | 2/2 | New and imported |  |
| 0x105 | Cylinder | Yes | Partial | 5/5 | New and imported |  |
| 0x106 | XSI | No | Missing | — | Retain |  |
| 0x107 | MTetra | No | Missing | 1/1 | Retain |  |
| 0x108 | OBJ | No | Missing | — | Retain |  |
| 0x10f | Kopuli | No | Missing | — | Retain |  |
| 0x110 | MatLink | Yes | Partial | 2/2 | New and imported |  |
| 0x111 | Add | Yes | Partial | — | New and imported |  |
| 0x112 | Select All | Yes | Partial | 1/1 | New and imported |  |
| 0x113 | Select Cube | Yes | Partial | 7/7 | New and imported |  |
| 0x114 | Delete Faces | Yes | Partial | — | New and imported |  |
| 0x115 | Invert | Yes | Partial | — | New and imported |  |
| 0x116 | MatLinkId | No | Missing | 2/2 | Retain |  |
| 0x117 | MatInput | Yes | Partial | 2/2 | New and imported |  |
| 0x120 | Transform | Yes | Partial | 10/10 | New and imported |  |
| 0x121 | TransEx | Yes | Partial | 10/12 | New and imported |  |
| 0x122 | Extrude Normal | Yes | Partial | 2/2 | New and imported |  |
| 0x123 | Displace | Yes | Partial | 4/4 | New and imported |  |
| 0x124 | Perlin Displace | Yes | Partial | 13/13 | New and imported |  |
| 0x125 | Bend 2 | Yes | Partial | 8/8 | New and imported |  |
| 0x126 | Extrude | No | Missing | 5/5 | Retain |  |
| 0x127 | BakeAnimation | No | Missing | 2/2 | Retain |  |
| 0x128 | BoneChain | No | Partial | 8/8 | Retain |  |
| 0x129 | BoneTrain | No | Partial | 3/3 | Retain |  |
| 0x12a | Triangulate | Yes | Partial | — | New and imported |  |
| 0x12b | Compress | No | Missing | — | Retain |  |
| 0x12c | Pipe | No | Partial | 4/4 | Retain | Straight sections and elbows |
| 0x12d | ScaleAnim | No | Missing | 1/1 | Retain |  |
| 0x12e | RenderAutoMap | No | Missing | 1/1 | Retain |  |
| 0x12f | Multiply | Yes | Partial | 16/17 | New and imported |  |
| 0x130 | Multiply 2 | Yes | Partial | 20/20 | New and imported |  |
| 0x131 | Center | Yes | Partial | 1/1 | New and imported |  |
| 0x132 | Select Logic | No | Missing | 1/1 | Retain |  |
| 0x133 | Font3D | No | Partial | 3/3 | Retain | Browser font contours |
| 0x134 | Explode | No | Partial | 21/21 | Retain | Triangle fragments with kinetic splines |

## MATERIAL

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0xd0 | Material | Yes | Partial | 47/64 | New and imported |  |
| 0xd1 | Add Material | Yes | Partial | — | New and imported |  |
| 0xd3 | Material 2.0 | Yes | Partial | 36/42 | New and imported | WebGL demo lighting, detail, bump, cutout and reflection maps |

## IPP

| ID | Operator | Create | Playback | Fields | Save | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 0xe2 | Copy | Yes | Partial | 3/3 | New and imported |  |
| 0xe3 | Blur | Yes | Partial | 5/5 | New and imported |  |
| 0xe4 | Crashzoom | Yes | Partial | 6/6 | New and imported |  |
| 0xe5 | Sharpen | Yes | Partial | 4/4 | New and imported |  |
| 0xe6 | Color | Yes | Partial | 4/4 | New and imported |  |
| 0xe7 | Merge | Yes | Partial | 4/4 | New and imported |  |
| 0xe8 | Mask | Yes | Partial | 1/1 | New and imported |  |
| 0xe9 | Layer2D | Yes | Partial | 11/11 | New and imported | Layer tint and animated two-map materials |
| 0xea | Select | Yes | Partial | — | New and imported | Active image branches in input order |
| 0xeb | Rendertarget | Yes | Partial | — | New and imported | WebGL colour capture |
| 0xec | HSCB | Yes | Partial | 5/5 | New and imported |  |
| 0xed | JPEG | Yes | Partial | 3/3 | New and imported | Four-phase filter from geneffectipp.cpp |
| 0xf0 | Viewport | Yes | Partial | 24/24 | New and imported | Event-scoped cameras and multiple viewports |
