import {defaults} from './src/projects.js'

// Execution is tracked explicitly, independently of menu registration.
const executed=new Set([
  1,2,3,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,
  0x18,0x19,0x1a,0x1c,0x26,0x6b,0x73,0x74,0x75,0xac,0xd2,0xea,0xeb,
  0x117,0x128,0x129,0x12c,0x133,0x134,0x182,0x184,
  0x21,0x22,0x23,0x24,0x27,0x28,0x29,0x2a,0x2b,0x2c,0x2d,0x2e,0x2f,0x30,0x31,
  0x32,0x33,0x34,0x35,0x36,0x37,0x38,0x39,0x3a,0x3b,0x3c,0x3d,0x3e,0x3f,0x41,0x43,
  0x61,0x63,0x64,
  0x81,0x82,0x83,0x84,0x85,0x86,0x87,0x88,0x89,0x8a,0x8b,0x8c,0x8d,0x8e,0x8f,
  0x90,0x91,0x92,0x93,0x94,0x95,0x96,0x9a,0x9c,0x9d,0xa0,0xa1,0xa2,0xa3,0xa5,0xa6,
  0xa7,0xa8,0xa9,0xaa,0xab,0xad,0xaf,0xb0,0xb4,0xb5,
  0xc0,0xc1,0xc2,0xc3,0xc4,0xc5,0xc6,0xc7,0xc8,0xc9,0xcb,0xcd,0xce,0xd0,0xd1,0xd3,
  0xe2,0xe3,0xe4,0xe5,0xe6,0xe7,0xe8,0xe9,0xec,0xed,0xf0,
  0x101,0x102,0x103,0x104,0x105,0x110,0x111,0x112,0x113,0x114,0x115,0x120,0x121,
  0x122,0x123,0x124,0x125,0x12a,0x12f,0x130,0x131
])
const notes={
  5:'First active event',6:'Overlapping timeline instances',7:'One active trigger instance',
  12:'Bundled sound bank only',13:'Sequential viewport passes',14:'Switch navigation',
  16:'Inventory, weapons, spawn and selected movement settings',18:'Eight links per event type',
  22:'Holds time outside the interval',0x25:'Passes bitmap through',0x3a:'Embedded uncompressed BMP or JPEG',0x3f:'Static Viewport in WebGL materials',
  0x41:'512 × 512 PNG download',0x31:'Supersampled system fonts and embedded glyphs',0x61:'Material and font page, formatted game values',0x8d:'Clips triangles and caps separate loops',
  0xb5:'Shared triangle representation',0xc2:'Fixed maximum copy count',0xc5:'Seeded particles with line, curve and connected spline paths',
  0xc8:'Foot placement and body motion, without terrain probes',0xce:'Collision box only',0xe9:'Layer tint and animated two-map materials',0xed:'Four-phase filter from geneffectipp.cpp',
  0x18:'Camera paths and bone trains',0x19:'Camera shake, approximate noise',0x1a:'Pipe sections',
  0x26:'WebGL colour texture',0x6b:'Marker endpoints and Verlet simulation',0x73:'Spline-key impulses',
  0x74:'Filtered downsampling and separable glare on WebGL',0x75:'WebGL colour and brightness ranges',0xac:'Triangle face normals',
  0xd2:'Animated texture transforms and material colors',0xd3:'WebGL demo lighting, detail, bump, cutout and reflection maps',0xea:'Active image branches in input order',0xeb:'WebGL colour capture',
  0xf0:'Event-scoped cameras and multiple viewports',0x12c:'Straight sections and elbows',
  0x133:'Browser font contours',0x134:'Triangle fragments with kinetic splines'
}
export function coverage(classes) {
  const entries=Object.entries(classes)
  const lines=[
    '# Operator coverage',
    '',
    'The full [Werk registration table](../../werkkzeug3/werkops.cpp) contains '+entries.length+' distinct command IDs, including the Unknown placeholder. **Add operator** offers '+defaults.size+' in new projects. The editor also reads the [game branch](../../werkkzeug3_kkrieger/werkops.cpp).',
    '',
    '- **Create** means that the command has an editable default record. Some commands require an input, link or timeline event before they produce output.',
    '- **Playback** describes the browser implementation. Partial means that a handler exists and that output, parameters or limits can differ from the original. Missing commands can pass an input through without executing their own effect.',
    '- **Fields** counts numeric words that have a caption in the original editor definition. The denominator includes reserved words. Other fields can appear as raw values. This count describes the inspector, independent of playback.',
    '- **Save** distinguishes commands that the editor can write into a new .k file from records that it can retain in an imported file. Existing binary documents keep their version. A saved record does not imply that the engine can evaluate it.',
    '',
    'Animation stacks can be stored on any operator. Playback evaluates scene transforms, cameras, lights, particles, selected event and switch controls, viewport and supported image passes. Static mesh and texture construction does not run again each frame. Spline curves in the document and the separate Spline blob operators use different formats.',
    '',
    'The browser uses a shared resolution for intermediate bitmaps and triangle meshes for both mesh families. Demo graphs can share rendered views, schedule separate cameras and capture intermediate images on WebGL. Camera Spline blobs are read from imported documents. Arbitrary V2 audio projects and the native executable packer remain unsupported.',
    '',
    'Run `npm run coverage` from `web/` after changing registrations or handlers. The test suite checks that this list matches the registry and that each menu entry can be saved and reopened.',
  ]
  for(const group of new Set(entries.map(([,c])=>c.group))) {
    lines.push('','## '+group,'','| ID | Operator | Create | Playback | Fields | Save | Notes |',
      '| --- | --- | --- | --- | --- | --- | --- |')
    for(const [key,c] of entries) if(c.group===group) {
      const id=Number(key),n=c.conv&255,add=defaults.has(id)
      const fields=n?c.labels.slice(0,n).filter(Boolean).length+'/'+n:'—'
      lines.push('| '+['0x'+id.toString(16).padStart(2,'0'),c.name.replaceAll('<','&lt;'),add?'Yes':'No',
        executed.has(id)?'Partial':'Missing',fields,add?'New and imported':'Retain',notes[id]||''].join(' | ')+' |')
    }
  }
  return lines.join('\n')+'\n'
}
