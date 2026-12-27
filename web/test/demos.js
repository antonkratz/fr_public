// Exercise the actual shipped graphs. Document parsing alone cannot catch
// event scopes, missing camera inputs or a compiler expanding inactive shots.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readWerk,defaultOutput} from '../src/werk.js'
import {compile} from '../src/geometry.js'
import {bitmapReader} from '../src/bitmap.js'
import {demoCamera} from '../src/camera.js'
import {rig,pose} from '../src/runtime.js'

function load(name) {
  const doc=readWerk(Uint8Array.from(readFileSync('../werkkzeug3/data/'+name+'.k')).buffer)
  const level=compile(doc,defaultOutput(doc))
  assert.ok(level.previewTime&&level.authoredView&&level.sequence)
  return {doc,level,frame:beat=>level.sequence.frame(beat*60/doc.bpm)}
}
function checkTimeline({doc,level,frame}) {
  const boundaries=new Set(doc.timeline.filter(e=>!e.disabled).flatMap(e=>[e.start,e.stop]))
  const seen=new Set()
  for(const start of [...boundaries].sort((a,b)=>a-b)) {
    const beat=start+.001
    if(beat*60/doc.bpm>=level.sequence.duration) continue
    const {instances,outputs}=frame(beat)
    assert.ok(outputs.length,'no demo output at beat '+beat)
    for(const node of instances) {
      const {event,scene,op}=node
      if(event) assert.ok(event.start<=beat&&beat<event.stop)
      const game={time:beat*60/doc.bpm,nodes:rig(scene.items),switches:new Int32Array(256)}
      pose(game.nodes,scene,game,0,null,node.vars,node.curve)
      const camera=demoCamera(scene,game,node)
      assert.ok([...camera.matrix.elements,camera.zoomX,camera.zoomY].every(Number.isFinite),'invalid camera #'+op.id)
      seen.add(op)
    }
  }
  // Font3D obtains glyph contours from browser Canvas.
  assert.deepEqual([...level.skipped].filter(code=>code!==0x133),[])
  return seen.size
}

for(const version of ['final','party']) test('Theta '+version+' executes the image graph and times the credits',()=>{
  const demo=load('theta/theta_'+version),{frame,doc}=demo
  const opening=frame(8)
  assert.deepEqual(opening.instances.map(i=>i.event.name),['finale'])
  const merge=opening.outputs[0]
  assert.equal(merge.op.code,0xe7)
  assert.equal(merge.inputs[0],merge.inputs[1].inputs[0].inputs[0])
  assert.equal(opening.instances[0].scene,frame(9).instances[0].scene)
  assert.deepEqual(frame(290).instances.map(i=>i.event.name),['generation9rt','generation5'])
  const scroll=beat=>frame(beat).instances.find(i=>i.event?.name==='endscroller')
  assert.equal(scroll(511.99),undefined)
  for(const beat of [512,552,591]) {
    const n=scroll(beat),nodes=rig(n.scene.items)
    pose(nodes,n.scene,{time:beat*60/doc.bpm},0,null,n.vars)
    const text=nodes.find(x=>x.item.print)
    assert.ok(text.visible)
    assert.ok(Math.abs(text.m.elements[13]-(-8.52+26.16*(beat-512)/80))<.001)
  }
  assert.equal(scroll(592),undefined)
  assert.equal(checkTimeline(demo),version==='party'?21:20)
})

for(const suffix of ['','_c']) test('Debris 9241'+suffix+' switches city shots and follows the camera spline',()=>{
  const demo=load('debris/debris_9241'+suffix),{frame,level}=demo
  // Bitmap Render consumes a viewport, which must never be read as a bitmap.
  const render=demo.doc.ops.find(o=>o.code===0x3f),pixels=new Uint8ClampedArray(64)
  let renders=0
  const read=bitmapReader(demo.doc,4,level.skipped,(viewport,n)=>{
    assert.equal(viewport.code,0xf0)
    assert.equal(n,4)
    assert.ok(compile(demo.doc,viewport,true).items.length)
    renders++
    return pixels
  })
  assert.equal(read(render),pixels)
  assert.equal(read(render),pixels)
  assert.equal(renders,1)
  const first=frame(0).instances[0]
  assert.equal(first.event.name,'cam.debris.01')
  assert.ok(!level.used.has(demo.doc.ops[253]),'later city was built eagerly')
  const start=demoCamera(first.scene,{time:0,nodes:[]},first)
  assert.deepEqual(start.matrix.elements.slice(12,15),[-21.928869247436523,19.613210678100586,5.920006275177002])
  const mid=frame(16).instances[0]
  assert.equal(mid.scene,first.scene)
  assert.notDeepEqual(demoCamera(mid.scene,{time:16*60/196,nodes:[]},mid).matrix.elements,start.matrix.elements)
  const city=frame(32).instances[0]
  assert.equal(city.event.name,'cam.code.05')
  assert.ok(city.scene.items.length>100000)
  assert.ok(new Set(city.scene.items.map(i=>i.geo)).size<3000)
  assert.equal(frame(64).instances[0].event.name,'cam.visuals.02')
  assert.equal(checkTimeline(demo),74)
})
