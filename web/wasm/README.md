# Werkkzeug 3 engine for WebAssembly

Follow the [setup instructions](../README.md#run-and-build). From `web/`, run `npm run test:operators` to build and compare the two targets. This command needs neither a demo file nor a GPU.

## What runs where

[build.py](build.py) selects definitions from the [original Windows source tree](../../werkkzeug3/) and compiles them together with small platform adapters. It leaves the original files intact. The generated C++ has source locations for diagnostics. Zig compiles it to a WebAssembly module with an initialization function and callable entry points. The hosted editor loads `dist/werk.wasm`. The standalone editor and player include the same bytes in the HTML.

| Original source | Code that runs in Wasm | Browser responsibilities |
| --- | --- | --- |
| [werkkzeug.cpp](../../werkkzeug3/werkkzeug.cpp) | The input search and ordering in `WerkPage::Connect1`, including hidden and bypassed operators | Editing, page and name lookup, validation and .k file I/O |
| [werkkzeug.cpp](../../werkkzeug3/werkkzeug.cpp), [winpara.cpp](../../werkkzeug3/winpara.cpp), [kdoc.cpp](../../werkkzeug3/kdoc.cpp) | Animation stack compiler, opcode table, bytecode interpreter and spline interpolation | Event timing, variables, spline names and invalidating cached results |
| [genblobspline.cpp](../../werkkzeug3/genblobspline.cpp) | Initializing, scaling and evaluating camera and particle paths, including quaternion interpolation | Reading the blob and resolving paths, ShakeEvent and PipeSpline |
| [genbitmap.cpp](../../werkkzeug3/genbitmap.cpp) | Bitmap creation and filters, including Perlin, Cell, Normals and Bump | Graph traversal, preview size, font rendering, imports and texture upload |
| [genmesh.cpp](../../werkkzeug3/genmesh.cpp), [genminmesh.cpp](../../werkkzeug3/genminmesh.cpp) | Separate GenMesh edge loops and GenMinMesh polygon lists, supported primitives, selection, extrusion, subdivision, triangulation and other modifiers | Choosing chains, converting polygons to indexed triangles, mixed graphs and collision handling |
| [genscene.cpp](../../werkkzeug3/genscene.cpp) | Local scene, transform, multiply, camera, light, particle, limb and rotation calculations, Select and Apply Spline | Child traversal, parent transforms, game simulation, materials and WebGL rendering |

The [operator inventory](../docs/operators.md) maps every registered ID to the original initialization and execution functions. The build reads both versions of `werkops.cpp`. For commands that differ between the game and main trees, it uses the main tree for the Wasm implementation. The last section of the inventory lists registration differences. Matching registrations alone cannot establish identical algorithms.

## Passing data between the browser and C++

[core.js](../src/core.js) packs parameters into 32-bit words in the order declared in the registration table. [api.cpp](api.cpp) calls typed C++ entry points. Calls are synchronous. Copy results before reusing an output buffer, and obtain new typed array views after a call that can grow Wasm memory. The module needs no Windows GUI, Direct3D or filesystem imports. The browser supplies the WASI random byte import. Procedural noise uses the engine's own seeded generator and tables.

Bitmaps keep the original four 16-bit lanes in BGRA order between C++ operations. The renderer receives RGBA8. The browser supplies shared inputs to preserve earlier graph results. This matters for operations that read neighboring pixels while they write. The editor currently computes intermediate textures at one square preview size and overrides the output size of Rotate. Projects that rely on different resolutions within one chain can differ from Windows.

The mesh evaluator walks back through supported modifiers to a primitive, then evaluates that sequence in C++. It keeps polygon topology across static Store, Load and Nop operators until the last operation. A JavaScript operation, variable assignment or collision branch can interrupt a sequence. The remaining operations can then use the earlier triangle-based JavaScript implementation. Static meshes and bitmaps are not regenerated on every animation frame. The renderer still implements material passes, shadows and postprocessing independently.

## Numerical regression tests

1. The system C++ compiler builds `.cache/reference` from the selected original sources and [reference.cpp](reference.cpp). The fixtures call C++ functions directly with typed arguments. The executable excludes the browser dispatcher.
2. [test/operators.js](../test/operators.js) builds the same inputs from command IDs and parameter words. It calls the browser code under Node and compares the results with the native program's binary output. The animation tests use hand-written native bytecode to check the browser's expression compiler as well as the interpreter. They exercise the instructions from `KA_LOADVAR` to `KA_POW2`, all seven masked store variants, all three channel interpolation types and all six BlobSpline modes.
3. Bitmap channels, selection masks, indices and packed stores must agree exactly. Vertex positions, normals, texture coordinates, matrices, particle phases, spline samples and animation values must be finite and differ by at most `0.000002 × max(1, abs(reference))`. The test checks that it consumed the entire reference stream and exercised every ID in the Wasm sets.
4. `npm test` also checks the editor, game and sample documents. `npm run test:shadows` runs the WebGL lighting test in Chromium.

The native program and Wasm module share the portable C++ adapters. These tests detect differences in parameter decoding, call order, output conversion and target arithmetic. They cannot detect an error shared by both builds. They do not establish bit-for-bit agreement with the original Windows executable or cover every parameter combination.

## Source changes and platform dependencies

The original assumes 32-bit x86, MSVC argument layout and unaligned reads. [platform.hpp](platform.hpp) supplies fixed-width types, allocation, arithmetic and the scalar form of the SSE trigonometry routine. [pixels.hpp](pixels.hpp) and [filters.hpp](filters.hpp) implement the MMX pixel operations in scalar C++. [mesh.hpp](mesh.hpp), [runtime.hpp](runtime.hpp) and [page.hpp](page.hpp) supply the portions of the original object interfaces needed here. The build script lists substitutions for stack arguments, bytecode access, rendering callbacks and array bounds. In particular, Twirl returns the last table entry at the upper endpoint to avoid reading past it.

To add a command, locate its registered function, include the source and dependencies in `build.py`, add its browser binding and add matching fixtures to both tests. Review the generated `.cache/operators.cpp`. The hashes in [sources.json](sources.json) cover selected source sections before substitutions. They catch line shifts that might otherwise omit statements while still compiling. After reviewing intentional range changes, run these commands from `web/`.

```sh
python3 wasm/build.py --refresh-source --check
npm run coverage
npm run test:operators
```

For a native bounds and undefined behavior check with a compiler that supports AddressSanitizer and UBSan, run

```sh
python3 wasm/build.py --native --sanitize
.cache/reference > /dev/null
```
