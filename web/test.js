import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {Vector3} from 'three'
import {readWerk} from './src/werk.js'
import {bounds,compile} from './src/geometry.js'
import {fromStore,template,projectDoc,extendClasses} from './src/projects.js'
import {createGame,fire,tick,floorAt} from './src/game.js'
import {bitmapReader} from './src/bitmap.js'

const source='../werkkzeug3_kkrieger/data/'
const read=name=>Uint8Array.from(readFileSync(source+name)).buffer
const classes=JSON.parse(readFileSync('dist/classes.json'))
extendClasses(classes)
const doc=readWerk(read('kkrieger3383.k'))
const level=compile(doc,doc.names.get('101'))

test('read every supplied branch document and reject partial data',()=>{
  for(const file of readdirSync(source).filter(n=>n.endsWith('.k'))) {
    const bytes=read(file)
    const d=readWerk(bytes)
    assert.ok(d.ops.length && d.pages.length)
    assert.throws(()=>readWerk(bytes.slice(0,100)),/length/)
  }
  assert.equal(doc.pages.length,221)
  assert.equal(doc.ops.length,31350)
  assert.equal(doc.names.get('101').inputs[0].code,0xc1)
})

test('binary parameter edit preserves the rest of the document',()=>{
  const bytes=read('kkrieger3383.k')
  const op=readWerk(bytes).ops[14751]
  const expected=bytes.slice()
  new DataView(expected).setFloat32(op.f.byteOffset+8,-20,true)
  op.f[2]=-20
  assert.deepEqual(bytes,expected)
  assert.equal(readWerk(bytes).ops[14751].f[2],-20)
})

test('level 101 contains geometry, rooms and monsters, with navigable spawns',()=>{
  assert.equal(level.rooms.length,41)
  assert.equal(level.spawns.length,9)
  assert.equal(level.items.filter(i=>i.enemy).length,240)
  assert.ok(bounds(level.items).getSize(new Vector3()).z>440)
  for(const spawn of level.spawns) {
    assert.notEqual(floorAt(level,spawn.position),null)
    const game=createGame(level,spawn)
    for(let i=0;i<60;i++) tick(game,level,new Set(['KeyW']),1/60)
    assert.ok(game.player.distanceTo(spawn.position)>5)
  }
})

test('web game round trip, collision, hits and pickup objective',()=>{
  const d=projectDoc(JSON.parse(JSON.stringify(template('Game'))),classes)
  const scene=compile(d,d.root)
  const game=createGame(scene,scene.spawns[0])
  assert.equal(floorAt(scene,new Vector3(0,1.7,0)),null)
  assert.equal(floorAt(scene,new Vector3(0,1.7,25)),null)
  game.enemies[0].position.set(0,1.7,-5)
  fire(game,scene)
  assert.equal(game.enemies[0].life,15)
  game.reload=0
  fire(game,scene)
  assert.equal(game.score,1)
  assert.equal(game.pickups.length,4)
  for(const pickup of game.pickups) {
    game.player.copy(pickup.position).setY(1.7)
    tick(game,scene,new Set(),.01)
  }
  assert.equal(game.ended,'All beacons collected')
})

test('animated demo reuses the bitmap and repeats the fin',()=>{
  const d=projectDoc(template('Demo'),classes)
  const scene=compile(d,d.root)
  assert.equal(scene.items.find(i=>i.motion).motion.length,48)
  const op=d.names.get('Grain')
  const pixels=bitmapReader(d,32)(op)
  assert.deepEqual(pixels,bitmapReader(d,32)(op))
  op.u[5]++
  assert.notDeepEqual(pixels,bitmapReader(d,32)(op))
})

test('embedded .k library resolves original loads after saving',()=>{
  const project=fromStore(doc,'o.r1.roots01')
  const d=projectDoc(JSON.parse(JSON.stringify(project)),classes)
  const items=compile(d,d.root).items
  assert.ok(items.length>100)
  assert.deepEqual(bounds(items),bounds(compile(doc,doc.names.get('o.r1.roots01')).items))
})

test('invalid graphs fail without recursion or unbounded copies',()=>{
  const p=template('Game')
  p.nodes[0].inputs=['Room']
  p.nodes[1].inputs=['Start']
  assert.throws(()=>projectDoc(p,classes),/Circular/)
  const d=projectDoc(template('Demo'),classes)
  d.names.get('Crown').u[9]=1000000
  assert.throws(()=>compile(d,d.root),/Multiply limit/)
})

test('built player includes the supplied source project and local modules',()=>{
  const manifest=JSON.parse(readFileSync('dist/manifest.json'))
  assert.equal(manifest.root,'101')
  assert.deepEqual(readFileSync('dist/'+manifest.file),readFileSync(source+manifest.name))
  assert.ok(readFileSync('dist/three.module.min.js').length>100000)
  if(manifest.music) assert.equal(readFileSync('dist/music.ogg').toString('ascii',0,4),'OggS')
})

test('standalone pages embed the same binary, assets and module graph',()=>{
  for (const mode of ['editor','player']) {
    const html=readFileSync('dist/'+mode+'.html','utf8')
    assert.ok(html.includes('data-mode="'+mode+'"'))
    assert.doesNotMatch(html,/<script[^>]+ src=|<link rel="stylesheet"/)
    const files=JSON.parse(html.match(/<script id="files" type="application\/json">(.*?)<\/script>/)[1])
    const decode=url=>Buffer.from(url.split(',')[1],'base64')
    assert.deepEqual(decode(files['project.k']),readFileSync(source+'kkrieger3383.k'))
    const {imports}=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1])
    for(const url of Object.values(imports)) {
      // Three.js includes import examples in its documentation comments.
      const module=decode(url).toString().replace(/\/\*\*[\s\S]*?\*\//g,'')
      for(const [,name] of module.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g))
        assert.ok(imports[name],name)
    }
  }
})
