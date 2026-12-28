// Exercise the actual shipped graphs. Document parsing alone cannot catch
// event scopes, missing camera inputs or a compiler expanding inactive shots.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readWerk,defaultOutput} from '../src/werk.js'
import {compile} from '../src/geometry.js'
import {bitmapReader} from '../src/bitmap.js'
import {demoCamera,applyCamera} from '../src/camera.js'
import {materialInputs} from '../src/material20.js'
import {Matrix4,PerspectiveCamera,PlaneGeometry,Vector3} from 'three'
import {explode} from '../src/deform.js'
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

test('Theta builds the pyramid, rings, circular platforms and half torus from operators',()=>{
  const {doc,frame}=load('theta/theta_final')
  const read=bitmapReader(doc,256)
  const rings=read(doc.names.get('tex.BWCircle'))
  for(let i=0;i<10;i++) {
    const x=128+Math.round((i+.5)*12.8)
    assert.equal(rings[4*(128*256+x)],i%2*255)
  }
  const wave=read(doc.names.get('tex.BWTriWave'))
  assert.ok(wave[4*(32*256+128)]>200)
  assert.ok(wave[4*(192*256+128)]<20)
  const mesh=id=>{
    const item=compile(doc,doc.ops[id]).items[0]
    const geo=item.geo.clone().applyMatrix4(item.m)
    geo.computeBoundingBox()
    return geo
  }
  const pyramid=mesh(1430),arc=mesh(872)
  assert.equal(pyramid.index.count,24)
  assert.ok(Math.abs(pyramid.boundingBox.max.y-.837)<.0001)
  assert.ok(arc.boundingBox.min.z>=-1e-6&&arc.boundingBox.max.z>1)
  const cap=mesh(70).attributes.uv
  assert.ok(Math.max(...cap.array.filter((_,i)=>i%2))-Math.min(...cap.array.filter((_,i)=>i%2))>.99)
  assert.ok(frame(241.5).instances[0].vars[15].every(x=>Math.abs(x-241.5)<1e-8))
})

test('Seeking Theta restores the eye captures and replays the same Walk pose',()=>{
  const {level}=load('theta/theta_final')
  const seek=level.sequence.frame(199,100)
  assert.deepEqual(seek.instances.map(n=>n.event.name),['g10rttfinale','g10rttfinale','generation12'])
  assert.ok(seek.instances[0].time<196)
  const shot=seek.instances.at(-1)
  const sample=(nodes,time)=>{
    const [node]=level.sequence.frame(time,time-.01).instances
    assert.equal(node.scene,shot.scene)
    pose(nodes,shot.scene,{time},0,null,node.vars,node.curve)
    const body=nodes.find(n=>n.item.control.code===0xc8)
    return [body.m.elements.slice(12,15),body.vars[16],body.vars[17]]
  }
  const nodes=rig(shot.scene.items),direct=sample(nodes,199)
  assert.ok(direct[0][2]>15&&direct[0][2]<25)
  assert.notDeepEqual(direct[1],direct[2])
  assert.notDeepEqual(sample(nodes,198),direct)
  assert.deepEqual(sample(nodes,199),direct)
  assert.equal(level.sequence.frame(200,199).instances.length,1)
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
  const pass=name=>first.scene.items.find(i=>i.material===name).pass
  assert.equal(pass('m.window.single01-on'),0)
  assert.equal(pass('m.mobile-hole.01'),4)
  assert.equal(pass('m.sky.04'),8)
  assert.ok(!level.used.has(demo.doc.ops[253]),'later city was built eagerly')
  const start=demoCamera(first.scene,{time:0,nodes:[]},first)
  assert.deepEqual(start.matrix.elements.slice(12,15),[-21.928869247436523,19.613210678100586,5.920006275177002])
  const camera=new PerspectiveCamera()
  applyCamera(camera,start)
  const sky=new Vector3(0,0,-start.far*2).applyMatrix4(camera.projectionMatrix)
  assert.ok(sky.z<1&&sky.z>0)
  const mid=frame(16).instances[0]
  assert.equal(mid.scene,first.scene)
  assert.notDeepEqual(demoCamera(mid.scene,{time:16*60/196,nodes:[]},mid).matrix.elements,start.matrix.elements)
  const city=frame(32).instances[0]
  assert.equal(city.event.name,'cam.code.05')
  assert.ok(city.scene.items.length>100000)
  assert.ok(new Set(city.scene.items.map(i=>i.geo)).size<3000)
  // The renderer evaluates textures lazily. Compiling the shot alone missed
  // the zero-scale RotateMul in the wall material's normal map.
  const materials=new Set(city.scene.items.map(i=>demo.doc.names.get(i.material)))
  const textures=new Set([...materials].filter(m=>m?.code===0xd3)
    .flatMap(m=>materialInputs(m,demo.doc.names)).filter(Boolean))
  const border=demo.doc.names.get('b.wall.border03')
  assert.ok(textures.has(border))
  const readCity=bitmapReader(demo.doc,128)
  for(const input of textures) assert.equal(readCity(input).length,128*128*4)
  assert.ok(new Set(readCity(border)).size>4,'wall normal map must contain surface detail')
  assert.equal(frame(64).instances[0].event.name,'cam.visuals.02')
  assert.equal(checkTimeline(demo),74)
})

test('Debris combines stacked brick layers with a linked bump map in byte RGB',()=>{
  const {doc}=load('debris/debris_9241')
  const slots=materialInputs(doc.names.get('m.bricks.03g-3'),doc.names)
  assert.equal(slots[0].links[0],'t.bricks.03g')
  assert.equal(slots[1].links[0],'r.bricks.ov-8-01')
  assert.equal(slots[4],doc.names.get('b.bricks.05'))
  const image=bitmapReader(doc,128)(slots[0])
  const [r,g,b]=[0,1,2].map(c=>image.reduce((sum,x,i)=>sum+(i%4===c?x:0),0)/16384)
  assert.ok(r>g&&g>b&&g>65&&b>50)
})

test('Explode keeps cap normals separate from side normals when a letter breaks up',()=>{
  const f=new Float32Array(21),u=new Uint32Array(f.buffer)
  f[3]=.25
  f[8]=f[9]=f[10]=1
  const [piece]=explode([{geo:new PlaneGeometry(),m:new Matrix4(),pass:4}],{f,u})
  assert.equal(piece.pass,4)
  const {position,normal}=piece.geo.attributes
  assert.equal(normal.getZ(0),1)
  assert.equal(normal.getZ(3),-1)
  assert.equal(Math.abs(normal.getZ(6)),0)
  const original=position.array.slice()
  piece.deform(.5,position)
  assert.notDeepEqual(position.array,original)
  piece.deform(0,position)
  assert.deepEqual(position.array,original)
})

test('Debris particles follow the connected spline and Scene Add sets the sky explosion time',()=>{
  const {level}=load('debris/debris_9241_c')
  function at(time) {
    const [shot]=level.sequence.frame(time).instances
    const nodes=rig(shot.scene.items)
    pose(nodes,shot.scene,{time},0,null,shot.vars,shot.curve)
    return {nodes,shot}
  }
  const particle=at(233).nodes.find(n=>n.visible&&n.item.particlePath)
  const local=particle.item.particlePath(particle.vars[11][0],0)
  const center=particle.item.m.clone().multiply(local.matrix)
  const offset=center.invert().multiply(particle.m)
  assert.ok(new Vector3().setFromMatrixPosition(offset).length()<4)
  const {nodes,shot}=at(386.6)
  const sky=nodes.find(n=>n.item.children?.some(i=>i.deform&&i.material==='m_sky03_backn'))
  assert.equal(sky.vars[0][0],Math.fround(shot.vars[0][0]*8))
  const {position,uv}=sky.item.children.find(i=>i.deform).geo.attributes
  // Mesh_Sphere emits the bottom cap first. Check the UV orientation
  // at the highest vertex independently of the renderer's index order.
  let top=0
  for(let i=1;i<position.count;i++) if(position.getY(i)>position.getY(top)) top=i
  assert.ok(position.getY(top)>120&&uv.getY(top)<.05)
})
