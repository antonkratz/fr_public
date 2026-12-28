"""Select platform-independent definitions from the unchanged PC sources."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

here = Path(__file__).resolve().parent
cache = here.parent / '.cache'
cache.mkdir(exist_ok=True)
os.chdir(here)
source = here.parents[1] / 'werkkzeug3'
parts = []
sections = {}


def include(name):
    parts.append(f'#include "{name}"')


def original(file, *ranges, edits=()):
    # Keep source locations in diagnostics, including in the generated unit.
    lines = (source / file).read_text(encoding='latin1').splitlines()
    code = '\n'.join(f'#line {a} "werkkzeug3/{file}"\n' + '\n'.join(lines[a-1:b])
                     for a, b in ranges)
    # A shifted line range can still compile when a statement disappears.
    sections.setdefault(file, []).append(hashlib.sha256(code.encode()).hexdigest())
    for old, new in edits:
        if old not in code:
            raise ValueError(f'{file} no longer contains {old}')
        code = code.replace(old, new)
    parts.append(code)


include('platform.hpp')
original('_types.hpp', (253, 268), (358, 383), (794, 848), (915, 1073))
# Use the original portable LCG in place of the x86 assembly branch.
original('_types.cpp', (41, 46), (48, 56), (79, 119), (1627, 1723),
         (2302, 2337), (2506, 2512), (2577, 2590), (2692, 2769), (2804, 2817), (2843, 2929), (2973, 3036), (4171, 4204))
original('kdoc.hpp', (22, 26), (65, 145), (581, 611))
original('werkkzeug.hpp', (112, 165), edits=[(': public sObject', '')])
parts.append('};')
original('winpara.cpp', (1599, 1644))
original('_types.hpp', (1925, 1943))
parts.append('struct KInstanceMem { bool Reset=true; sVector *DeleteArray; };')
original('genscene.cpp', (1472, 1488))
include('runtime.hpp')
original('_types.hpp', (1077, 1118))
original('_types.cpp', (172, 322), (3054, 3084), (3117, 3140))
original('genblobspline.hpp', (9, 17), (21, 44), (88, 109))
original('genblobspline.cpp', (113, 134), (166, 289), (404, 433), (649, 662), (802, 830),
         edits=[('sDelete(Spline);', 'delete[] (sU8 *)Spline; Spline=nullptr;'),
                ('delete bs;', 'delete[] (sU8 *)bs;')])
# Exclude editor change notifications. Guard the fixed bytecode buffer before
# recursive input expansion and again before emitting each command.
original('werkkzeug.cpp', (4770, 4902), (4915, 4995), edits=[
    ('sVERIFY(CodeCount<4096);', 'return !error; }'),
    ('if(oa->Error)\n    return sTRUE;', 'if(oa->Error || CodeCount>4050) return sTRUE;'),
    ('oa->ByteCodePtr = CodeCount;', 'if(CodeCount>4050) return sTRUE; oa->ByteCodePtr = CodeCount;'),
    ('<KK_MAXVAR)\n', '<KK_MAXVAR);\n'), ('<64)\n','<64);\n'),
    ('*((sU16 *)(CodeBuffer+CodeCount)) = i;', 'memcpy(CodeBuffer+CodeCount,&i,2);')])
original('kdoc.cpp', (1087, 1471), edits=[
    ('*(sVector *)bytecode','readPacked<sVector>(bytecode)'),
    ('*(sF32 *)bytecode','readPacked<sF32>(bytecode)'),
    ('*(sU16 *)bytecode','readPacked<sU16>(bytecode)')])
# MSVC placed the three sF323 parameters consecutively on the x86 stack.
original('genscene.cpp', (280, 300), (318, 321), (362, 367), (386, 407), (414, 417), (487, 503),
         edits=[('&s.x', 'sFSRT{{s,r,t}}.v')])
original('kdoc.cpp', (1539, 1555), (1562, 1629))
original('genscene.cpp', (426, 472), (522, 610), (1083, 1126),
         (1512, 1612), (1625, 1712), (1718, 1726), (1731, 1732), (1736, 1736), (1754, 1768),
         edits=[('light.Id = (sInt) op;', 'light.Id = 0;'),
                ('Engine->AddLightJob(light);','kenv->light=light; *kenv->output=kenv->ExecStack.Top();'),
                ('op->ExecInputs(kenv);', 'ExecSceneInputs(op,kenv,0);'),
                ('while(f>=1.0f)', 'if(f>4096) f=fmodf(f,1); while(f>=1.0f)')])
original('genbitmap.hpp', (14, 22))
include('pixels.hpp')
original('genbitmap.cpp', (26, 29), (42, 169), (228, 251), (444, 471),
         edits=[('sInt vi = value >> 5;', 'value=sRange7fff(value); sInt vi = value >> 5;')])
include('filters.hpp')
original('genbitmap.cpp', (857, 1290), (1448, 1566), (1576, 2210),
         (2523, 3113), (3231, 3575), (3755, 3847), edits=[
             ('GenBitmap *b0,...)', 'GenBitmap *b0,GenBitmap *b1)'),
             ('(&b0)[i]', 'b1'),
             ('__asm { emms };', ''),
             ('delete[] qq;', 'delete[] (sU64*)qq;'),
             ('__m64', 'sU64'),
             # At the centre of a twirl the interpolation weight is zero.
             # The PC code still read element 1025 past the lookup table.
             ('sInt ind = (value >> 6);', 'if(value>=65536) return table[1024]; sInt ind = (value >> 6);'),
             ('sInt ind = (value >> 7);', 'value=sRange7fff(value); sInt ind = (value >> 7);'),
             ('if(rx!=0 && ry!=0)', 'if(fabs(rx)>=1.f/32768 && fabs(ry)>=1.f/32768)'),
             ('static const int tileSize = 16;', 'const int tileSize=sMin(16,sMin(bm->XSize,bm->YSize));'),
             ('cells[0][i] =', 'cells[i/3][i%3] ='),
             ('if(flags & 4)\n    {\n      if(cells', 'if((flags & 4) && tx>=3)\n    {\n      if(cells')])
original('_types.hpp', (1122,1125))
parts.append('};')
original('genminmesh.hpp', (10, 65), (151, 168))
include('mesh.hpp')
original('genminmesh.cpp', (18, 41), (244, 252), (665, 928), (1103, 1367),
         (1597, 1905), (2294, 2481), (2482, 2488), (2501, 2548), (2555, 2618), (3265, 3511), (5447, 5465),
         edits=[('sCmpMem(', 'memcmp('),
                ('sInt origFaceCount = mesh->Faces.Count;', 'sInt origFaceCount = mesh->Faces.Count; if(origFaceCount<=0) return mesh;'),
                ('delete[] mesh->Faces.Array;', 'mesh->Faces.Resize(outFaceCount);'),
                ('mesh->Faces.Array = outFaces;', 'if(outFaceCount) memcpy(mesh->Faces.Array,outFaces,sizeof(GenMinFace)*outFaceCount);'),
                ('mesh->Faces.Alloc = mesh->Faces.Count = outFaceCount;', 'delete[] outFaces;'),
                ('GenMinFace *aface = &mesh->Faces[adjacent];', 'GenMinFace *aface = adjacent<0 ? nullptr : &mesh->Faces[adjacent];'),
                ('sFtol(t0[j])', 'int(floorf(t0[j]))'), ('sInt *tess=&tx;', 'sInt tess[]={tx,ty,tz};')])
original('genmesh.hpp', (132, 135))
parts.append('};')
original('genmesh.hpp', (24, 36), (55, 106), (204, 227), (248, 252), (257, 262),
         (264, 282), (295, 296), (305, 395), (412, 412), (418, 431),
         edits=[(': public KObject', ''), ('sArray<', 'ArrayBuffer<')])
parts.append('GenMesh::GenMesh() : VertBuf(nullptr), Pivot(-1), GotNormals(false) {}')
parts.append('GenMesh::~GenMesh() { delete[] VertBuf; }')
original('genmesh.cpp', (28, 110), (570, 714), (775, 1028), (1101, 1369),
         (1371, 1852), (1995, 2332), (2560, 2628), (2720, 2721), (2733, 2775), (2782, 2782), (2899, 2995), (3085, 3089), (3099, 3107),
         (4045, 4052), (4501, 4722), (3112, 3292), (3524, 3690), (3729, 3951),
         (3970, 3995), (4010, 4021), (4068, 4087), (4175, 4245), (4746, 4843),
         (4354, 4497), edits=[
             ('register ', ''),
             ('sU32 Temp[128];', 'ArrayBuffer<sU32> buffer; buffer.Resize(2*Edge.Count+2); sU32 *Temp=buffer.Array;'),
             ('sVERIFY(count<64);', 'sVERIFY(count<buffer.Count);'),
             ('sFtol(t0[j])', 'int(floorf(t0[j]))'),
             ('(sVector&) ampl.x', 'sVector{ampl.x,ampl.y,ampl.z,0}'),
             ('(sVector&)center.x,(sVector&)size.x', 'sVector{center.x,center.y,center.z,0},sVector{size.x,size.y,size.z,0}'),
             ('edges = &nedges + 1;', 'int args[8]; sVERIFY(nedges<=8); va_list ap; va_start(ap,nedges); for(i=0;i<nedges;i++) args[i]=va_arg(ap,int); va_end(ap); edges=args;'),
             ('(&tx)[j]', '(j==0?tx:j==1?ty:tz)')])
# Keep page topology independent of UI notifications and project name storage.
include('page.hpp')
parts.append('namespace page {')
original('werkkzeug.cpp', (5099, 5174))
parts.append('po->save(in,inc); } } } }')
manifest = here / 'sources.json'
if '--refresh-source' in sys.argv:
    manifest.write_text(json.dumps(sections, indent=2) + '\n')
else:
    expected = json.loads(manifest.read_text())
    changed = [name for name in expected.keys() | sections.keys()
               if expected.get(name) != sections.get(name)]
    if changed:
        sys.exit('Review C++ source ranges in wasm/build.py before --refresh-source: '
                 + ', '.join(sorted(changed)))
# The native executable deliberately excludes the browser dispatcher.
include('reference.cpp' if '--native' in sys.argv else 'api.cpp')

unit = cache / ('native.cpp' if '--native' in sys.argv else 'operators.cpp')
content = '\n'.join(parts) + '\n'
if not unit.exists() or unit.read_text() != content:
    unit.write_text(content)
flags = ['-std=c++17', '-O2', '-fno-strict-aliasing', '-fwrapv', '-ffp-contract=off',
         '-fno-exceptions', '-fno-rtti', '-I.', str(unit)]
if '--check' in sys.argv:
    subprocess.run([os.getenv('CXX', 'c++'), '-fsyntax-only', *flags], check=True)
    sys.exit()
if '--native' in sys.argv:
    if '--sanitize' in sys.argv:
        flags += ['-O1', '-g', '-fsanitize=address,undefined', '-fno-sanitize-recover=all']
    subprocess.run([os.getenv('CXX', 'c++'), '-DNATIVE', *flags,
                    '-o', cache / 'reference'], check=True)
    sys.exit()
zig = os.getenv('ZIG') or shutil.which('zig') or cache / 'compiler/ziglang/zig'
if not Path(zig).exists() and not shutil.which(str(zig)):
    sys.exit('Run python3 -m pip install --target .cache/compiler ziglang==0.13.0 from web/')
os.environ.setdefault('ZIG_GLOBAL_CACHE_DIR', str(cache / 'zig'))
os.environ.setdefault('ZIG_LOCAL_CACHE_DIR', str(cache / 'local'))
subprocess.run([zig, 'c++', '-target', 'wasm32-wasi', '-mexec-model=reactor',
                '-nostdlib++', '-Wl,-z,stack-size=1048576', '-s', *flags,
                '-o', cache / 'werk.wasm'], check=True)
