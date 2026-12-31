import {coverage} from './coverage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {Vector3,Scene,Mesh,MeshBasicMaterial,PerspectiveCamera,PlaneGeometry,Color,DataTexture,PointLight} from 'three'
import {fits} from './src/page.js'
import {animate} from './src/animation.js'
import {readWerk,changeWerk,defaultOutput,reviseWerk,editString} from './src/werk.js'
import {bounds,compile} from './src/geometry.js'
import {defaults,expression,stackProject,fromStore,template,projectDoc,openProject,writeProject} from './src/projects.js'
import {createGame,fire,tick,floorAt} from './src/game.js'
import {demoCamera,applyCamera,cameraPose} from './src/camera.js'
import {zoneOrigin,updateScripts} from './src/runtime.js'
import {visibleSectors,surfaces,viewport} from './dist/view.js'
import {bitmapReader,materialMap,bitmapFile} from './src/bitmap.js'
import {formatPrint,printGeometry} from './src/print.js'
import {softwareRenderer} from './src/software.js'
import {colorBytes,updateLights,lampPositions} from './src/lighting.js'
import {legacyMesh} from './src/core.js'
import {introSequence,loadShot} from './src/intro.js'
import {effects} from './src/effects.js'

const source='../werkkzeug3_kkrieger/data/'
const read=name=>Uint8Array.from(readFileSync(source+name)).buffer
const classes=JSON.parse(readFileSync('dist/classes.json'))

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

test('stack width, order, row gaps and bypass determine web inputs after reopening',()=>{
  const p=stackProject({version:1,nodes:[
    {name:'Grain',code:0x22,inputs:[],values:[]},
    {name:'Fin block',code:0x81,inputs:[],values:[]},
    {name:'Fin',code:0x8f,inputs:['Fin block','Grain'],values:[]},
    {name:'Crown',code:0xc2,inputs:['Fin'],values:[]}
  ]},classes)
  const inputs=name=>projectDoc(p,classes).names.get(name).inputs.map(o=>o.name)
  const [grain,block,fin]=p.nodes
  assert.deepEqual(inputs('Fin'),['Fin block','Grain'])
  fin.width=4
  assert.deepEqual(inputs('Fin'),['Fin block'])
  fin.width=8
  ;[grain.x,block.x]=[block.x,grain.x]
  assert.deepEqual(inputs('Fin'),['Grain','Fin block'])
  grain.y--
  assert.deepEqual(inputs('Fin'),['Fin block'])
  fin.bypass=true
  assert.deepEqual(inputs('Crown'),['Fin block'])
  const reopened=projectDoc(JSON.parse(JSON.stringify(p)),classes)
  assert.equal(reopened.names.get('Crown').inputs[0].name,'Fin block')
  assert.equal(fits(p.nodes,[{op:grain,x:block.x,y:block.y,width:1}],192,96),false)
  assert.equal(fits(p.nodes,[{op:grain,x:block.x-1,y:block.y,width:1}],192,96),true)
})

test('binary stacking preserves opaque records, event indices and surrounding bytes',()=>{
  const original=doc.names.get('101'),page=original.page
  const moved=changeWerk(doc,[{op:original,x:0,y:95,width:2}])
  const o=moved.names.get('101')
  assert.deepEqual([o.x,o.y,o.width],[0,95,2])
  const restore=changeWerk(moved,[{op:o,x:original.x,y:original.y,width:original.width}])
  assert.deepEqual(restore.buffer,doc.buffer)
  const cube={code:129,u:new Uint32Array(13),conv:classes[129].conv,page,x:0,y:94,width:2}
  const copy={copy:original,page,x:0,y:95,width:2}
  const next=changeWerk(doc,[],new Set(),[cube,copy])
  assert.equal(next.ops.at(-1).inputs[0],next.ops.at(-2))
  assert.equal(next.ops.at(-1).name,'')
  assert.deepEqual(changeWerk(next,[],new Set(next.ops.slice(-2))).buffer,doc.buffer)
  const fewer=changeWerk(doc,[],new Set([doc.ops[0]]))
  for(const [i,event] of doc.timeline.entries()) if(event.index>0&&event.index<doc.ops.length)
    assert.equal(fewer.timeline[i].index,event.index-1)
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
  assert.equal(level.items.filter(i=>i.box && !(i.mode&7)).length,41)
  assert.ok(level.rooms.length>41)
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

test('Passage keeps cross-page links, door collision, visibility and progression after reload',()=>{
  const project=template('Passage')
  const d=openProject(writeProject(projectDoc(project,classes),classes),classes)
  const scene=compile(d,d.root)
  assert.equal(d.pages.length,4)
  assert.equal(d.names.get('First hall').inputs[0],d.names.get('Second hall').inputs[0])
  assert.deepEqual(scene.rooms.map(r=>r.sector),['South','North'])
  const game=createGame(scene,scene.spawns[0])
  const camera=new PerspectiveCamera(70,1,.045,85)
  const visible=()=>{
    camera.position.copy(game.player)
    camera.position.z*=-1
    return visibleSectors(scene,game,camera)
  }
  const doorway=new Vector3(0,1.7,6)
  assert.equal(floorAt(scene,doorway,game),null)
  assert.deepEqual([...visible()],['South'])
  const forward=new Set(['KeyW'])
  tick(game,scene,forward,1)
  tick(game,scene,forward,.5)
  assert.ok(visible().has('North'))
  camera.rotation.y=Math.PI
  assert.ok(!visible().has('North'))
  tick(game,scene,forward,.65)
  assert.equal(floorAt(scene,doorway,game),1.7)
  assert.equal(game.checkpoint.zone,2)
  tick(game,scene,forward,1)
  assert.equal(game.ended,'Level complete')
})

function advance(game,seconds,...buttons) {
  const keys=new Set(buttons)
  for(let t=seconds;t>1e-6;t-=1) tick(game,level,keys,Math.min(1,t))
}

test('logo and attract cameras follow the project timeline and credit events',()=>{
  const sequence=introSequence(doc)
  assert.deepEqual(sequence.shots.map(s=>s.event.name),
    ['event.logo','cam16','cam29','cam40','cam32','cam30','cam38','cam09','cam39'])
  assert.equal(sequence.shots.at(-1).stop,160)
  assert.equal(sequence.credits.length,9)
  const [opening,...cameras]=sequence.shots
  const logo=loadShot(sequence,opening)
  const first=logo.sequence.frame(0),middle=logo.sequence.frame(8*60/doc.bpm)
  assert.equal(first.outputs[0].op.code,0xe8) // IPP Mask
  assert.equal(first.instances.length,1)
  const view=first.instances[0]
  assert.equal(view.scene.items.filter(i=>i.geo).length,11)
  assert.equal(view.scene.items.filter(i=>i.light!==undefined).length,2)
  assert.equal(view.scene.viewport,view.op)
  assert.notDeepEqual(demoCamera(view.scene,{time:0,nodes:[]},view).matrix.elements,
    demoCamera(view.scene,{time:8*60/doc.bpm,nodes:[]},middle.instances[0]).matrix.elements)
  assert.equal(logo.sequence.frame(16*60/doc.bpm).instances.length,0)
  for(const shot of cameras) {
    const {items,frame}=loadShot(sequence,shot)
    assert.ok(items.some(i=>i.geo))
    const a=frame(shot.start),b=frame((shot.start+shot.stop)/2)
    assert.notDeepEqual(a.pose.slice(3,9),b.pose.slice(3,9))
    if(shot.start===16) {
      assert.equal(a.text,'.theprodukkt')
      assert.match(b.text,/\.kkrieger/)
    }
  }
})

test('a whole-mesh MatLink preserves native displacement, polygon selection and the original texture orientation',()=>{
  // Supply asymmetric embedded coverage so the test also runs without a
  // browser font. The original graph displaces a grid then cuts away faces.
  const n=128,bytes=new Uint8Array(8+n*n)
  bytes.set([3,0,n,0,n,0,64,0])
  for(let y=24;y<90;y++) bytes.fill(7,8+y*n+16,8+y*n+48)
  const text=doc.ops.find(o=>o.code===0x31&&o.text[0]==='k')
  const flat=text.inputs[0]
  const u=text.u.slice()
  u[5]=128
  const glyph={...text,u,bytes,inputs:[{...flat,u:Uint32Array.of(7,7,0xff000000)}]}
  const names=new Map(doc.names).set('r.kkrieger.k',glyph)
  const d={...doc,names}
  const root=names.get('o.logo.k01')
  const chain=[]
  let op=root.inputs[0]
  while(op.code!==0x96) {chain.unshift(op);op=op.inputs[0]}
  const reference=legacyMesh(op.inputs[0],false,chain,bitmapReader(d,n))
  const [item]=compile(d,root).items
  assert.equal(item.material,op.links[0])
  assert.ok(reference.geo.index.count>0)
  assert.deepEqual(item.geo.index.array,reference.geo.index.array)
  assert.deepEqual(item.geo.attributes.position.array,reference.geo.attributes.position.array)
  const paint=surfaces(d,new Set(),false,null,null,null,undefined,true)
  const ink=paint('mat.letter.k')
  assert.equal(ink.userData.blend,2)
  assert.equal(ink.map.image.width,n)
  const pixel=x=>ink.map.image.data[4*(50*n+x)]
  assert.equal(pixel(24),255)
  assert.equal(pixel(n-1-24),0)
})

test('campaign movement uses the alternate project speeds without editing the document',()=>{
  const game=createGame(level,level.spawns[0])
  const fast=game.enemies.filter(e=>e.item.speed===16)
  assert.deepEqual(new Set(fast.map(e=>e.item.monster.inputs[0].links[0])),new Set(['g.robospider','g.hellbug']))
  assert.ok(fast.every(e=>e.speed===1&&e.item.monster.f[6]===16))
  assert.ok(game.enemies.every(e=>e.item.speed===16||e.speed===e.item.speed))
  const e=fast[0]
  game.enemies=[e]
  e.position.set(0,0,-10)
  e.state='active'
  advance(game,1)
  assert.ok(Math.abs(e.position.z+10.91)<.001)
  const raw=createGame(level,level.spawns[0],{projectSpeeds:true})
  assert.ok(raw.enemies.every(e=>e.speed===e.item.speed))
})

test('crawler hit emits one bounded burst that scatters and falls',()=>{
  const world=new Scene(),camera=new PerspectiveCamera()
  const draw=effects(world,level,()=>new Scene(),()=>[],()=>{})
  const game=createGame(level,level.spawns[0])
  game.displaySlot=-1
  const hit={...level.events[3][0],position:new Vector3()}
  game.effects.push(hit)
  function heights(age) {
    hit.age=age
    draw(game,true,.01,camera)
    const mesh=world.children[0]
    return Array.from({length:mesh.count},(_,i)=>mesh.instanceMatrix.array[16*i+13])
  }
  assert.equal(heights(.1).length,25)
  const early=heights(.3),late=heights(1.4)
  assert.equal(early.length,64)
  assert.ok(Math.min(...early)<0&&Math.max(...early)>0)
  assert.equal(late.length,64)
  assert.ok(late.reduce((a,b)=>a+b)<0)
  assert.equal(heights(1.76).length,0)
})

test('first-person model draws, rests, walks and changes slots',()=>{
  const parts=compile(doc,doc.names.get('g.obj.gun.simple')).items
  assert.ok(parts.some(i=>i.material==='g.mat.weapon.pistol'&&i.faces.every(f=>!(f&1))))
  assert.ok(parts.some(i=>i.material==='g.mat.crystal_container_mat'&&i.faces.every(f=>f&1)))
  const game=createGame(level,level.spawns[0])
  advance(game,.6)
  assert.equal(game.modelTime,.25)
  advance(game,.3,'KeyW')
  assert.ok(game.modelTime>.25&&game.modelTime<.75)
  game.values[9]=1
  advance(game,.01,'Digit2')
  assert.equal(game.displaySlot,0)
  advance(game,.7)
  assert.equal(game.displaySlot,1)
  assert.equal(game.modelTime,.25)
})

test('walk from spawn 1 to the final lift with combat isolated',()=>{
  const game=createGame(level,level.spawns[0])
  game.enemies=[]
  function walk(x,z,wait=0,jump=false) {
    const dx=x-game.player.x,dz=z-game.player.z
    game.yaw=Math.atan2(dx,dz)
    advance(game,Math.hypot(dx,dz)/6+wait,'KeyW',...(jump?['Space']:[]))
  }
  function panel(id) {
    if(game.selected && !game.values[4+(game.selected>>1)]) advance(game,.01,'Digit1')
    const zone=game.zones.find(r=>r.item.zone.u[13]===id&&r.item.zone.u[10]===145)
    const aim=zone.box.getCenter(new Vector3()).sub(game.player)
    game.yaw=Math.atan2(aim.x,aim.z)
    game.pitch=Math.asin(aim.y/aim.length())
    fire(game,level)
    assert.equal(game.switches[id],0)
    advance(game,5)
    assert.equal(game.switches[id],1)
  }
  walk(0,9)
  panel(221)
  walk(0,34,0,true)
  assert.equal(game.switches[221],0)
  assert.equal(game.selected,1)
  walk(0,54)
  walk(-8,60)
  for(const [i,x] of [-25,-61,-104,-137].entries()) {
    walk(x,60)
    panel(222+i)
  }
  walk(-180,60)
  assert.equal(game.checkpoint.zone,5)
  for(let i=1;i<=24;i++) {
    const t=Math.PI*i/12
    walk(-180-16*Math.sin(t),44+16*Math.cos(t))
  }
  assert.ok(game.player.y>32)
  walk(-250,60,3)
  assert.equal(game.checkpoint.zone,6)
  walk(-268,60)
  for(let i=1;i<=6;i++) {
    const t=i*Math.PI/12
    walk(-268-24*Math.sin(t),84-24*Math.cos(t))
  }
  walk(-292,110,3)
  walk(-292,160,4)
  assert.equal(game.checkpoint.zone,7)
  walk(-292,208,6)
  assert.equal(game.checkpoint.zone,8)
  walk(-292,355.1)
  assert.equal(game.switches[231],1)
  advance(game,5)
  walk(-292,384)
  assert.equal(game.checkpoint.zone,9)
  advance(game,5)
  assert.equal(game.switches[176],1)
  assert.ok(game.player.y>55 && game.player.y<59)
  assert.equal(game.ended,'')
  advance(game,21)
  assert.equal(game.ended,'Level complete')
})

test('original monster activation, ranged attacks, kill switch, next wave and continue',()=>{
  const game=createGame(level,level.spawns[0])
  const boss=game.enemies.find(e=>e.item.kill===192)
  const next=game.enemies.find(e=>e.item.spawnSwitch===192)
  game.enemies=[boss,next]
  game.player.set(-87,2.25,60)
  game.yaw=-Math.PI/2
  advance(game,3)
  assert.equal(boss.state,'active')
  assert.equal(next.state,'idle')
  assert.ok(game.shots.some(s=>!s.player))
  for(let i=0;i<20;i++) {
    advance(game,.01,'KeyF')
    advance(game,.24)
  }
  assert.ok(game.health<100)
  assert.equal(game.score,1)
  assert.equal(boss.state,'dead')
  assert.ok(game.sounds.some(s=>s.id===19))
  assert.equal(game.switches[192],1)
  assert.notEqual(next.state,'idle')
  game.player.set(-120,2,60)
  advance(game,.02)
  assert.equal(game.checkpoint.zone,4)
  game.health=0
  advance(game,.01)
  assert.deepEqual(game.player,game.checkpoint.position)
  assert.equal(game.health,100)
  assert.equal(boss.life,0)
})

test('the game draws its HUD through the second Demo viewport and the original If and Transform',()=>{
  const game=createGame(level,level.spawns[0])
  assert.equal(level.layers[0].viewport,doc.names.get('menu_main').inputs[0])
  const nodes=game.layers[0]
  const active=()=>nodes.filter(n=>n.item.print&&n.visible)
  assert.equal(active().length,1)
  const hud=active()[0],op=hud.item.control
  assert.equal(op.links[0],'font1.mat')
  assert.equal(op.u[0]>>4&7,1)
  const eye=new PerspectiveCamera(70,2)
  applyCamera(eye,demoCamera(level.layers[0],{nodes,time:0}))
  const top=new Vector3().setFromMatrixPosition(hud.m).project(eye)
  assert.ok(Math.abs(top.x+.949)<.001&&Math.abs(top.y-.986)<.001)
  assert.equal(formatPrint(op.text[0],game)[10].line,'ammo: inf')
  game.health=80
  game.displaySlot=game.selected=3
  game.values[5]=21
  const lines=formatPrint(op.text[0],game)
  assert.equal(lines[0].line.trim(),'life: 080')
  assert.equal(lines[10].line,'ammo: 021')
  fire(game,level)
  assert.equal(formatPrint(op.text[0],game)[10].line,'ammo: 020')
  game.switches[1]=1
  updateScripts(level,game,0)
  assert.equal(hud.visible,false)
  assert.ok(active().some(n=>n.item.control.text[0].includes('continue')))
})

test('Print chooses switch branches, escapes separators and aligns variable-width glyphs',()=>{
  const state={switches:[1,2],health:1080,values:[0,17,0,0,25]}
  const lines=formatPrint('%3l; %2a; %3w0; %2s1;\n%i1=2A|B;%|%i1!=2A|B; %s1x|y|z\\|;',state)
  assert.deepEqual(lines,[{line:'080 17 025 02',center:-1},{line:'AB z|',center:1}])
  const letters=[]
  letters[65]={x:0,y:0,x1:.25,y1:.5,pre:-.125,advance:.25}
  letters[66]={x:.5,y:.5,x1:1,y1:1,pre:0,advance:.5}
  const geo=printGeometry(formatPrint('A%|B\nA',state),letters,0x102,[0,2,1,.25,.5,0])
  const legacy=printGeometry(formatPrint('A%|B\nA',state),letters,0x13,[0,2,1,.25,.5])
  assert.deepEqual(legacy.attributes.position.array,geo.attributes.position.array)
  assert.equal(geo.index.count,18)
  assert.deepEqual([...geo.attributes.position.array.slice(0,6)],[-1.5,.5,0,-.5,.5,0])
  assert.equal(geo.attributes.position.getX(4),.25)
  assert.equal(geo.attributes.position.getY(8),-1)
  assert.deepEqual([...geo.attributes.uv.array.slice(8,12)],[.5,.5,1,.5])
})

test('Text reads embedded Werk glyph metrics and coverage through a linked material after a .k round trip',()=>{
  const bytes=new Uint8Array(2568+64),v=new DataView(bytes.buffer)
  bytes.set([3,1,8,0,8,0,16,0])
  ;[4,8,-1,8,2].forEach((value,i)=>v.setInt16(8+65*10+2*i,value,true))
  bytes[2568+17]=7
  bytes[2568+18]=4
  const material=[...defaults.get(0xd0)]
  material[0]=0x1202
  material[23]=4
  material[48]=0
  const project=stackProject({version:1,nodes:[
    {name:'Background',code:0x21,values:[3,3,0],inputs:[]},
    {name:'Letters',code:0x31,values:[0,0,.5,0,0xffffffff,0xa0,0,0,1],inputs:['Background'],
      text:'A',strings:['A','Times New Roman'],image:Buffer.from(bytes).toString('base64')},
    {name:'Ink',code:0xd0,values:material,links:['Letters'],inputs:[]},
    {name:'Caption',code:0x61,values:[32],links:['Ink'],inputs:[],text:'A\nA'},
    {name:'Scene',code:0xf0,values:[],inputs:[]},
    {name:'Overlay',code:0xf0,values:[4,2],inputs:['Caption']},
    {name:'Output',code:13,values:[],inputs:['Scene','Overlay']}
  ]},classes)
  const file=writeProject(projectDoc(project,classes),classes),d=openProject(file,classes)
  assert.deepEqual(writeProject(d,classes),file)
  const scene=compile(d,d.root)
  assert.equal(scene.layers.length,1)
  const print=scene.layers[0].items[0].control
  assert.equal(print.text[0],'A\nA')
  const paint=surfaces(d,new Set(),false,null,null,8)
  const mat=paint(print.links[0])
  assert.equal(mat.userData.blend,1)
  assert.equal(mat.map.image.data[4*17+3],255)
  assert.equal(mat.map.image.data[4*18+3],146)
  assert.equal(mat.map.image.data[3],0)
  assert.deepEqual(paint.pages[2][65],{x:.125,y:.25,x1:.375,y1:.75,pre:-1/32,advance:9/32})
})

test('starting slot, continuous fire, ammo pools and empty slots',()=>{
  const game=createGame(level,level.spawns[0])
  game.enemies=[]
  advance(game,.6,'KeyF')
  assert.equal(game.values[4],25)
  assert.equal(game.sounds.filter(s=>s.id===19).length,1)
  game.values[9]=1
  advance(game,.01,'Digit2')
  advance(game,.3,'KeyF')
  assert.equal(game.selected,1)
  assert.equal(game.values[4],22)
  game.values[10]=1
  advance(game,.3,'Digit3')
  advance(game,.01,'KeyF')
  assert.equal(game.selected,2)
  assert.equal(game.values[4],22)
  assert.equal(game.sounds.at(-1).id,15)
})

test('pickup models start at the bottom center of their trigger boxes',()=>{
  const pickups=createGame(level,level.spawns[0]).zones.filter(z=>z.item.visual)
  assert.ok(pickups.length)
  for(const {box} of pickups) {
    const center=box.getCenter(new Vector3())
    assert.deepEqual(zoneOrigin(box,new Vector3()),center.setY(box.min.y))
  }
})

test('collectibles use the original limits and respawn timers',()=>{
  const game=createGame(level,level.spawns[0])
  game.enemies=[]
  const pickup=game.zones.find(z=>z.item.zone.u[10]===88&&z.item.zone.u[13]===0)
  game.health=55
  game.player.copy(pickup.box.getCenter(new Vector3())).setY(2)
  advance(game,.1)
  assert.equal(game.health,85)
  advance(game,29)
  assert.equal(game.health,85)
  advance(game,1)
  assert.equal(game.health,100)
})

test('campaign mesh and bitmap graphs require only browser text rendering in Node',()=>{
  const skipped=new Set(level.skipped),read=bitmapReader(doc,32,skipped)
  const keys=new Set()
  function inspect(items) {
    for(const item of items) {
      if(item.material) keys.add(item.material)
      if(item.geo) for(const attr of Object.values(item.geo.attributes))
        assert.ok(attr.array.every(Number.isFinite))
      for(const child of [item.enemy,item.children,item.visual,item.death]) if(child) inspect(child)
    }
  }
  inspect(level.items)
  for(const group of level.events) for(const e of group) if(e) inspect(e.items)
  for(const key of keys) {
    let op=doc.names.get(key)
    while(op && op.code!==0xd0) op=op.code===1?doc.names.get(op.links[0]):op.inputs[0]
    if(op) for(const link of op.links) if(link) read(doc.names.get(link))
  }
  assert.deepEqual([...skipped],typeof OffscreenCanvas==='undefined'?[0x31]:[])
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
  assert.equal(game.zones.length,4)
  for(const zone of game.zones) {
    assert.ok(zone.item.visual.length)
    assert.equal(game.ended,'')
    zone.box.getCenter(game.player).setY(1.7)
    tick(game,scene,new Set(),.03)
  }
  assert.equal(game.ended,'Level complete')
})

test('cylinder origin is independent of caps and preserves rim selections',()=>{
  for(const mode of [0,1,2,3]) {
    const d=projectDoc({version:1,nodes:[
      {name:'Cylinder',code:0x82,values:[16,4,mode,1],inputs:[]}
    ]},classes)
    const {items}=compile(d,d.root)
    const {min,max}=bounds(items),base=mode&2?0:-.5
    // The original quarter turn uses the SSE sine polynomial.
    assert.ok(Math.abs(min.y-base)<3e-6 && Math.abs(max.y-base-1)<3e-6)
    const {geo,vertices}=items[0]
    for(const [i,mask] of vertices.entries()) {
      const y=geo.attributes.position.getY(i)
      // Triangulate adds the cap centers after the rim mask is assigned.
      const rim=Math.hypot(geo.attributes.position.getX(i),geo.attributes.position.getZ(i))>.49
      assert.equal(mask,Number(rim&&(Math.abs(y-min.y)<1e-6||Math.abs(y-max.y)<1e-6)))
    }
  }
})

function hexagon(...ops) {
  const nodes=[[0x82,[6,1,1,1,0]],...ops].map(([code,values],i)=>
    ({name:'Step '+i,code,values,inputs:i?['Step '+(i-1)]:[]}))
  const d=projectDoc(stackProject({version:1,nodes},classes),classes)
  const bytes=writeProject(d,classes),saved=openProject(bytes,classes)
  assert.deepEqual(writeProject(saved,classes),bytes)
  return compile(saved,saved.root).items[0]
}

const sharp=[0x8a,[0,0,2]],smooth=[0x8b,[0,0,2]]
const direction=(geo,i)=>new Vector3().fromBufferAttribute(geo.attributes.normal,geo.index.array[i])

test('Crease and UnCrease round-trip as Werk operators and keep the UV seam independent',()=>{
  const {geo}=hexagon(sharp)
  assert.equal(geo.attributes.position.count,24)
  for(let face=0;face<6;face++) {
    const n=direction(geo,6*face)
    for(let j=1;j<6;j++) assert.ok(n.distanceTo(direction(geo,6*face+j))<1e-6)
    assert.ok(Math.abs(n.dot(direction(geo,6*((face+1)%6)))-.5)<1e-6)
  }
  const round=hexagon(sharp,smooth).geo
  assert.equal(round.attributes.position.count,14)
  const {normal,position,uv}=round.attributes
  for(let i=0;i<position.count;i++) {
    assert.ok(Math.abs(normal.getX(i)-2*position.getX(i))<4e-6)
    assert.ok(Math.abs(normal.getZ(i)-2*position.getZ(i))<4e-6)
  }
  assert.equal(Math.min(...uv.array),0)
  assert.equal(Math.max(...uv.array),1)
})

test('Border, Edge and Face use separate selection masks and skip quad diagonals',()=>{
  const select=[0x86,[2<<8,2,.25,0,0,.6,2,1.1]]
  const border=hexagon(select,[0x8a,[2,0,0]])
  assert.deepEqual([...border.faces],[2,2,2,2,2,2,0,0,0,0,0,0])
  assert.equal(border.geo.attributes.position.count,16)
  assert.equal(hexagon(select,[0x8a,[2,0,2]]).geo.attributes.position.count,20)
  assert.equal(hexagon(select,[0x8a,[2,0,1]]).geo.attributes.position.count,14)
  const edge=[0x86,[4,2,.433,0,.25,.05,2,.05]]
  const cut=[0x8a,[4,0,1]]
  assert.equal(hexagon(edge,cut).geo.attributes.position.count,16)
  assert.equal(hexagon(edge,cut,[0x8b,[4,0,1]]).geo.attributes.position.count,14)
  assert.equal(hexagon(edge,[0x85,[4,1]],cut).geo.attributes.position.count,14)
  const random=[0x94,[0x40404,2,128,37]]
  const chosen=hexagon(random,cut)
  assert.deepEqual(chosen.geo.index.array,hexagon(random,cut).geo.index.array)
  assert.ok(chosen.faces.includes(4)&&chosen.faces.includes(0))
  for(let i=0;i<12;i+=2) assert.equal(chosen.faces[i],chosen.faces[i+1])
})

test('UV, color and tangent creases separate only their own values',()=>{
  for(let what=1;what<8;what++) {
    const cut=[0x8a,[0,what,2]]
    const {geo}=hexagon(cut,sharp,smooth)
    assert.equal(geo.attributes.position.count,24)
    assert.ok(direction(geo,2).distanceTo(direction(geo,6))<1e-6)
    if(what===1) {
      const {normal,tangent}=geo.attributes
      for(let i=0;i<tangent.count;i++) {
        const t=new Vector3().fromBufferAttribute(tangent,i)
        assert.ok(Math.abs(t.length()-1)<1e-6)
        assert.ok(Math.abs(t.dot(new Vector3().fromBufferAttribute(normal,i)))<1e-6)
        assert.equal(Math.abs(tangent.getW(i)),1)
      }
    }
    const joined=hexagon(cut,[0x8b,[0,what,2]])
    assert.equal(joined.geo.attributes.position.count,what===4?12:14)
  }
  const writeColor=[0x89,[0,1,1,1,0,0,0,0,0,0,1,3]]
  const colorAt=(geo,i)=>new Vector3().fromBufferAttribute(geo.attributes.color,geo.index.array[i])
  const shared=hexagon(sharp,writeColor).geo
  const split=hexagon(sharp,[0x8a,[0,2,2]],writeColor).geo
  assert.ok(colorAt(shared,2).distanceTo(colorAt(shared,6))<1e-6)
  assert.ok(colorAt(split,2).distanceTo(colorAt(split,6))>.9)
})

test('Hard edges survive subdivision and displacement without cracks or extra extrusion walls',()=>{
  const refined=hexagon(sharp,[0x87,[0,0,1]],[0x8e,[0,.2]])
  const {geo,seams}=refined,points=new Map()
  assert.equal(geo.index.count,144)
  for(let i=0;i<seams.points.length;i++) {
    const p=new Vector3().fromBufferAttribute(geo.attributes.position,i),id=seams.points[i]
    if(points.has(id)) assert.ok(points.get(id).distanceTo(p)<1e-6)
    points.set(id,p)
  }
  assert.equal(points.size,36)
  assert.equal(geo.attributes.position.count,54)
  const extruded=hexagon(sharp,[0x9a,[0,0,4,1,0,1,0]])
  assert.equal(extruded.geo.index.count,36+12*6)
  const inverted=hexagon(sharp,[0xa3,[0]])
  assert.ok(direction(inverted.geo,0).dot(direction(hexagon(sharp).geo,0))<-.999)
})

test('radial collision cells meet at the axis and retain both end planes',()=>{
  const d=projectDoc({version:1,nodes:[
    {name:'CollCube',code:0x9c,values:[-1,1,0,4,-1,1,17,1,8,6],inputs:[]}
  ]},classes)
  const {solids}=compile(d,d.root)
  assert.equal(solids.length,8*6)
  for(const cell of solids) {
    assert.equal(cell.planes.length,5)
    assert.ok(cell.containsPoint(new Vector3(0,cell.min.y,0)))
    assert.equal(cell.max.y-cell.min.y,.5)
  }
})

test('both doorway roots extend into the corridor after bending',()=>{
  const roots=level.items.filter(i=>i.sector==='sc.ro03'&&i.material==='mat.root.01b')
  assert.equal(roots.length,2)
  const [right,left]=roots.map(i=>bounds([i])).sort((a,b)=>a.min.x-b.min.x)
  assert.ok(left.min.x<0 && left.min.y<0)
  assert.ok(right.max.x>-5 && right.max.z>13 && right.min.y<0)
})

test('mesh face selections, extrusion and the shared image graph',()=>{
  const d=projectDoc({version:1,nodes:[
    {name:'Cube',code:0x81,values:[],inputs:[]},
    {name:'Top',code:0x9a,values:[8,0,2,4,0,.5,0],inputs:['Cube']},
    {name:'Blur',code:0xe3,values:[],inputs:['Top']},
    {name:'Tint',code:0xe6,values:[],inputs:['Blur']},
    {name:'Merge',code:0xe7,values:[],inputs:['Blur','Tint']}
  ]},classes)
  const scene=compile(d,d.root)
  assert.equal(scene.post.op.code,0xe7)
  assert.equal(scene.post.inputs[0],scene.post.inputs[1].inputs[0])
  assert.equal(bounds(scene.items).max.y,1)
  assert.equal(scene.items[0].geo.index.count,36+4*24)
})

test('flat bump inputs, HSV and the contrast curve match the Werk operators',()=>{
  const d=projectDoc({version:1,nodes:[
    {name:'base',code:0x21,values:[7,7,0xff804020],inputs:[]},
    {name:'flat',code:0x2e,values:[1,0],inputs:['base']},
    {name:'normal',code:0x2e,values:[1,1],inputs:['base']},
    {name:'bump',code:0x30,values:[2,.5,.5,.5,0,.5,0xffffffff,0xffffffff,1,1,1,0xffffffff,4,1],inputs:['base','flat']},
    {name:'gray',code:0x2b,values:[0,0,1,1],inputs:['base']},
    {name:'contrast',code:0x2b,values:[0,1,2,1],inputs:['base']}
  ]},classes)
  const read=bitmapReader(d,8)
  const pixel=name=>Array.from(read(d.names.get(name)).slice(0,3))
  assert.deepEqual(pixel('flat'),[128,128,128])
  assert.deepEqual(pixel('normal'),[255,128,128])
  assert.deepEqual(pixel('bump'),pixel('base'))
  assert.deepEqual(pixel('gray'),[128,128,128])
  assert.deepEqual(pixel('contrast'),[16,1,0])
})

test('corridor lighting starts at black and preserves the project lamps and shadow flags',()=>{
  const wall=level.items.find(i=>i.sector==='sc.ro02'&&i.material==='mat.bricks.big02')
  const baked=wall.geo.attributes.color.array
  assert.equal(Math.min(...baked),0)
  assert.ok(Math.max(...baked)>.1&&Math.max(...baked)<.2)
  const lights=level.items.filter(i=>i.sector==='sc.ro02'&&i.light!==undefined)
  assert.equal(lights.length,2)
  assert.ok(lights.every(l=>l.lightFlags&2))
  const lamps=lampPositions(level.items,doc.names)
  const camera=new PerspectiveCamera()
  camera.position.set(0,2,21)
  camera.updateMatrixWorld()
  lamps.update(camera)
  assert.ok(lamps.positions.some(p=>p.z===-5&&p.w>0))
})

test('Werk lights use raw RGB, projected size, frustum culling and distance fade',()=>{
  const camera=new PerspectiveCamera(70,1,.1,85)
  const lights=[[2,1],[8,-40],[1,-10],[16,-46],[5,-8]].map(([range,z])=>({
    range,pos:new Vector3(0,0,z),light:0x808040,power:.5
  }))
  const pool=lights.map(()=>new PointLight())
  updateLights(lights,pool,camera)
  assert.deepEqual(pool.slice(0,3).map(l=>l.position.z),[1,-8,-40])
  assert.deepEqual(pool[0].color.toArray(),colorBytes(0x808040))
  assert.equal(pool[2].intensity,Math.PI*.25)
  assert.equal(pool.at(-1).intensity,0)
  camera.rotation.y=Math.PI
  updateLights(lights,pool,camera)
  assert.equal(pool.filter(l=>l.intensity>0).length,1)
})

test('corridor brick and tile layers preserve contrast without white clipping',()=>{
  const read=bitmapReader(doc,128)
  for(const name of ['mat.bricks.big02','mat.fliesen03']) {
    const mat=doc.names.get(name)
    const {data,width,repeat}=materialMap(mat,doc.names,read,128)
    assert.equal(repeat,name==='mat.bricks.big02'?.125:.25)
    assert.equal(data.length,width*width*4)
    const red=data.filter((_,i)=>!(i%4))
    const avg=red.reduce((a,b)=>a+b)/red.length
    assert.ok(avg>20&&avg<155,name+' mean '+avg)
    assert.ok(red.some(x=>x>avg+20)&&red.some(x=>x<avg-20))
    assert.ok(red.filter(x=>x===255).length<red.length*.02)
  }
})

function glassProject() {
  const project=stackProject(template('Demo'),classes)
  const node=project.nodes.find(n=>n.name==='Fin material')
  const v=node.values
  v[0]=0x1200 // alpha blend, depth read only
  v[23]=8 // alpha A = Color 1
  v[28]=0x80404040
  v[48]=0
  const grain=project.nodes.find(n=>n.name==='Grain')
  grain.code=0x21
  grain.values=[7,7,0x40ffffff]
  return projectDoc(project,classes)
}

test('Material alpha sources, fades and cutouts survive a .k round trip',()=>{
  const d=openProject(writeProject(glassProject(),classes),classes)
  const op=d.names.get('Fin material'),read=bitmapReader(d,8)
  const pixel=()=>Array.from(materialMap(op,d.names,read,8).data.slice(0,4))
  assert.deepEqual(pixel(),[64,64,64,128])
  op.u[23]=0x48 // Color 1 times Tex 1
  assert.equal(pixel()[3],32)
  op.u[23]|=0x300
  assert.equal(pixel()[3],95)
  op.u[11]=0x44 // fade the multiplied texture by its own alpha
  assert.equal(pixel()[0],16)
  op.u[48]=0x40a
  const cutout=surfaces(d)('Fin material')
  assert.equal(cutout.transparent,false)
  assert.equal(cutout.alphaTest,129/255)
  assert.equal(cutout.map.image.data[3],64)
})

test('Merge uses the second input brightness as alpha and keeps the original RGB',()=>{
  const d=projectDoc({version:1,nodes:[
    {name:'tint',code:0x21,values:[7,7,0xff38cafe],inputs:[]},
    {name:'mask',code:0x34,values:[7,7,0xff000000,0xffffffff,0,0,1,0],inputs:[]},
    {name:'glass',code:0x24,values:[4],inputs:['tint','mask']}
  ]},classes)
  const data=bitmapReader(d,8)(d.names.get('glass'))
  assert.deepEqual([...data.slice(0,4)],[56,202,254,0])
  assert.deepEqual([...data.slice(16,20)],[56,202,254,127])
})

test('Material 2.0 and Add Material preserve their original records and stacked passes',()=>{
  const nodes=[]
  function add(name,code,x,y,width=3,links=[]) {
    nodes.push({name,code,x,y,width,links,values:[],inputs:[]})
  }
  add('Base',0xd3,0,1,3,['Main','Detail','','Mask'])
  add('Glint',0xd0,3,1)
  add('Finish',0xd1,0,2,6)
  add('Main',0x21,7,1)
  add('Detail',0x21,10,1)
  add('Mask',0x21,13,1)
  add('Prism',0x82,0,4)
  add('Link',0x96,0,5,3,['Finish'])
  const d=projectDoc({version:1,title:'Materials',stacked:true,nodes},classes)
  d.names.get('Main').u[2]=0xff808080
  d.names.get('Detail').u[2]=0xff4080ff
  d.names.get('Mask').u[2]=0x90ffffff
  d.names.get('Glint').u[48]=0
  d.names.get('Glint').u[0]=0x2200
  const bytes=writeProject(d,classes)
  assert.equal(classes[0xd1].conv,0x07000000)
  const loaded=openProject(bytes,classes)
  assert.deepEqual(writeProject(loaded,classes),bytes)
  const item=compile(loaded,loaded.root).items.find(i=>i.geo)
  const passes=surfaces(loaded).passes(item.material)
  assert.equal(passes.length,2)
  assert.equal(passes[0].alphaTest,129/255)
  assert.deepEqual([...passes[0].map.image.data.slice(0,4)],[32,64,128,144])
  assert.equal(passes[1].userData.blend,2)
})

test('original crystal and flame use additive blending, saved rock blend flags are inactive',()=>{
  const get=surfaces(doc,new Set(),true)
  const crystal=get('g.mat.crystal2')
  assert.equal(crystal.userData.blend,2)
  assert.equal(crystal.userData.envi,2)
  assert.equal(crystal.depthWrite,false)
  assert.equal(get('g.flame_material').userData.blend,2)
  assert.equal(get('mat.rock.01').transparent,false)
})

test('all eight Werk blend modes render over the background, including shared edges and mipmaps',()=>{
  let pixels
  const context={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{pixels=img.data}}
  const renderer=softwareRenderer({getContext:()=>context})
  renderer.setSize(32,32)
  const scene=new Scene(),camera=new PerspectiveCamera(90,1,.1,20)
  scene.background=new Color(0x808080)
  const project=glassProject(),glass=project.names.get('Fin material')
  const mesh=new Mesh(new PlaneGeometry(2,2))
  mesh.position.z=-2
  scene.add(mesh)
  const sample=()=>{
    renderer.render(scene,camera)
    assert.equal(pixels[4*(15*32+16)],pixels[4*(16*32+16)])
    return pixels[4*(16*32+16)]
  }
  for(const [mode,expected] of [64,96,192,32,64,160,64,128].entries()) {
    glass.u[0]=0x200|(mode<<12)
    mesh.material=surfaces(project)(glass)
    assert.equal(mesh.material.transparent,mode!==0)
    assert.equal(sample(),expected,'mode '+mode)
  }
  glass.u[0]=0x1201 // alpha test must reject 128
  mesh.material=surfaces(project)(glass)
  assert.equal(sample(),128)
  glass.u[0]=0x1200
  mesh.material=surfaces(project)(glass)
  const nearer=new Mesh(mesh.geometry,mesh.material)
  nearer.position.z=-1
  glass.u[28]=0x80ffffff
  nearer.material=surfaces(project)(glass)
  scene.add(nearer)
  assert.equal(sample(),176)
  scene.children.reverse()
  assert.equal(sample(),176)
})

test('Canvas fallback clips at the near plane and depth tests in either draw order',()=>{
  let pixels
  const context={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{pixels=img.data}}
  const renderer=softwareRenderer({getContext:()=>context})
  renderer.setSize(64,64)
  const scene=new Scene(),camera=new PerspectiveCamera(70,1,.1,20)
  scene.background=new Color(0)
  const plane=color=>new Mesh(new PlaneGeometry(2,2),new MeshBasicMaterial({color}))
  const red=plane(0xff0000),blue=plane(0x0000ff)
  red.position.z=-.4
  red.rotation.y=.8
  blue.position.z=-2
  scene.add(red,blue)
  for(let i=0;i<2;i++) {
    renderer.render(scene,camera)
    const center=4*(32*64+32)
    assert.ok(pixels[center]>0&&pixels[center+2]===0)
    scene.children.reverse()
  }
  red.material.map=new DataTexture(new Uint8Array([255,255,255,0]),1,1)
  red.material.alphaTest=.45
  renderer.render(scene,camera)
  assert.ok(pixels[4*(32*64+32)+2]>0)
})

function demoShot(nodes) {
  const project=stackProject({version:1,title:'Shot',nodes},classes)
  const bytes=writeProject(projectDoc(project,classes),classes)
  const d=openProject(bytes,classes)
  assert.deepEqual(writeProject(d,classes),bytes)
  const level=compile(d,d.root)
  assert.equal(level.authoredView,true)
  assert.equal(level.spawns.length,0)
  const game=createGame(level,{position:new Vector3(),yaw:0})
  const camera=new PerspectiveCamera(70,2)
  function sample(time) {
    game.time=time
    updateScripts(level,game,0)
    const frame=demoCamera(level,game)
    applyCamera(camera,frame)
    return frame
  }
  return {camera,level,sample}
}

test('Scene Camera controls an animated shot inside a large sky sphere without a spawn',()=>{
  const {camera,level,sample}=demoShot([
    {name:'Sphere',code:0x84,inputs:[],values:[]},
    {name:'Sky',code:0xc3,inputs:['Sphere'],values:[50,50,50]},
    {name:'Eye',code:0xc6,inputs:[],values:[1,1,1,0,0,.125,0,0,-6]},
    {name:'Orbit',code:0xc3,inputs:['Eye'],values:[],program:expression(4,.25)}
  ])
  assert.equal(level.previewTime,true)
  sample(0)
  assert.deepEqual(camera.position.toArray(),[0,0,6])
  assert.ok(Math.abs(cameraPose(camera)[2]-.125)<1e-6)
  sample(1)
  assert.ok(camera.position.distanceTo(new Vector3(-5.999979615211487,0,0))<1e-6)
  assert.ok(camera.getWorldDirection(new Vector3()).x>.999)
  sample(0)
  assert.ok(camera.position.z===6)
})

test('Viewport uses its own pose or the shared camera and animated master lens',()=>{
  function shot(shared) {
    const values=[...defaults.get(0xf0)]
    values[1]=shared?7:3
    values[2]=0xff2b1755
    values[8]=-4
    values[9]=120
    values[10]=.25
    values[11]=.5
    values[12]=-.25
    values[13]=2
    values[14]=1.5
    return demoShot([
      {name:'Eye',code:0xc6,inputs:[],values:[1,1,1,0,0,0,0,1,-8]},
      {name:'Cube',code:0x81,inputs:[],values:[]},
      {name:'Scene',code:0xc1,inputs:['Cube','Eye'],values:[]},
      {name:'Window',code:0xf0,inputs:['Scene'],values},
      {name:'Master',code:15,inputs:[],values:[0,0,0,0,0,-5,200,.5],program:expression(10,.5)}
    ])
  }
  const {sample,camera}=shot(false)
  const frame=sample(1)
  assert.equal(frame.color,0x2b1755)
  assert.deepEqual(camera.position.toArray(),[0,0,4])
  assert.equal(camera.near,.25)
  assert.equal(camera.far,120)
  const origin=new Vector3().project(camera)
  assert.equal(origin.x,.5)
  assert.equal(origin.y,-.25)
  assert.equal(camera.projectionMatrix.elements[0],2)
  assert.ok(Math.abs(camera.projectionMatrix.elements[5]-3)<1e-6)
  const shared=shot(true)
  shared.sample(3)
  assert.deepEqual(shared.camera.position.toArray(),[0,1,8])
  assert.equal(shared.camera.near,.5)
  assert.equal(shared.camera.far,200)
  assert.equal(shared.camera.projectionMatrix.elements[0],1.5)
  assert.equal(shared.level.previewTime,true)
})

test('Master Camera and Viewport expressions animate independently and respect Free Camera',()=>{
  const master=demoShot([{code:15,name:'Master',values:[0,0,0,0,0,-6],inputs:[],program:expression(1,.125)}])
  master.sample(2)
  assert.ok(master.camera.getWorldDirection(new Vector3()).x>.999)
  const window=demoShot([{code:0xf0,name:'Window',values:[],inputs:[],program:expression(8,-2)}])
  const frame=window.sample(4)
  assert.equal(window.camera.position.z,8)
  assert.equal(window.level.previewTime,true)
  window.camera.position.x=5
  applyCamera(window.camera,frame,true)
  assert.equal(window.camera.position.x,5)
  applyCamera(window.camera,frame)
  assert.equal(window.camera.position.x,0)
})

test('Camera.k opens inside the sky, seeks deterministically and restores its authored view',t=>{
  const bytes=Uint8Array.from(readFileSync('docs/examples/Camera.k')).buffer
  const d=openProject(bytes,classes),level=compile(d,d.root)
  assert.deepEqual(writeProject(d,classes),bytes)
  assert.equal(level.skipped.size,0)
  assert.equal(level.previewTime,true)
  let next,pixels,frame
  const events={addEventListener(){},removeEventListener(){}}
  const context={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:img=>{pixels=img.data}}
  const canvas={...events,style:{},dataset:{},clientWidth:200,clientHeight:100,
    getContext:()=>context,after(){},getRootNode:()=>document}
  const globals={location:{search:'?renderer=cpu'},window:events,document:{...events,createElement:()=>({style:{}})},
    requestAnimationFrame:fn=>{next=fn},ResizeObserver:class {observe(){}},devicePixelRatio:1}
  for(const [key,value] of Object.entries(globals)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key])
    globalThis[key]=value
  }
  const view=viewport(canvas,f=>{frame=f})
  view.show(d,level)
  view.pause(true)
  next(0)
  const start=pixels.slice()
  assert.ok(frame.triangles>1000)
  assert.ok(new Set(start).size>128)
  const camera=d.names.get('Camera'),vp=d.names.get('Viewport')
  assert.ok(Math.abs(view.captureCamera(camera)[5]+6)<1e-6)
  view.setFreeCamera(true)
  view.seek(5)
  next(1000)
  assert.ok(Math.abs(view.captureCamera(vp)[4]-1.05)<.01)
  assert.ok(Math.abs(view.captureCamera(vp)[3])<1e-6)
  view.setFreeCamera(false)
  next(2000)
  assert.ok(view.captureCamera(vp)[3]<-2)
  assert.notDeepEqual(pixels,start)
  view.seek(0)
  next(3000)
  assert.deepEqual(pixels,start)
  // Keep the camera, shape and material identical. Only the reflection
  // directions on the rays change when we smooth their side edges.
  const facets=d.names.get('Facets')
  assert.equal(facets.code,0x8a)
  facets.u[2]=0
  view.show(d,compile(d,d.root))
  view.pause(true)
  view.seek(0)
  next(3500)
  assert.notDeepEqual(pixels,start)
  facets.u[2]=2
  vp.f.set([.25,.25,.75,.75],20)
  d.names.get('Master Camera').f[6]=1
  view.show(d,level)
  next(4000)
  assert.deepEqual([...pixels.slice(0,4)],[0,0,0,255])
  const center=4*(50*200+100)
  assert.deepEqual([...pixels.slice(center,center+4)],[9,7,36,255])
})

test('preview time follows the selected output, independent of game animation',()=>{
  assert.equal(level.previewTime,false)
  assert.equal(compile(doc,doc.names.get('cam16')).previewTime,true)
  assert.equal(compile(doc,doc.names.get('logo')).previewTime,true)

  const passage=projectDoc(template('Passage'),classes)
  assert.equal(compile(passage,passage.root).previewTime,false)
  assert.equal(compile(passage,passage.names.get('Door delay')).previewTime,false)
  assert.equal(compile(passage,passage.names.get('Raise')).previewTime,true)

  const demo=projectDoc(template('Demo'),classes)
  assert.equal(compile(demo,demo.root).previewTime,true)
  assert.equal(compile(demo,demo.names.get('Tilt')).previewTime,false)
  const spin=demo.names.get('Spin')
  for(const instruction of spin.program) if(instruction.byte===2) instruction.param=1
  assert.equal(compile(demo,spin).previewTime,false)
})

test('animated demo reuses the bitmap and repeats the fin',()=>{
  const d=projectDoc(template('Demo'),classes)
  const scene=compile(d,d.root)
  assert.equal(scene.items.find(i=>i.control?.name==='Revolve').children.length,48)
  const op=d.names.get('Grain')
  const pixels=bitmapReader(d,32)(op)
  assert.deepEqual(pixels,bitmapReader(d,32)(op))
  op.u[5]++
  assert.notDeepEqual(pixels,bitmapReader(d,32)(op))
})

test('new documents round-trip original operator records, links and expressions',()=>{
  for(const title of ['Blank','Demo','Game','Passage']) {
    const project=stackProject(template(title),classes)
    const bytes=writeProject(projectDoc(project,classes),classes)
    const original=readWerk(bytes)
    assert.ok(original.ops.every(o=>o.code<512))
    const reopened=openProject(bytes,classes)
    assert.deepEqual(writeProject(reopened,classes),bytes)
    if(title==='Demo') {
      assert.equal(original.names.get('Fin').links[0],'Fin material')
      assert.equal(original.names.get('Fin material').links[0],'Grain')
      assert.equal(original.names.get('Revolve').program[0].byte,2)
    }
  }
})

test('older JSON graphs convert to material links, animation instructions and collectible events',()=>{
  const nodes=[
    {name:'Mesh',code:129,values:[],inputs:[]},
    {name:'Texture',code:34,values:[],inputs:[]},
    {name:'Paint',code:514,values:[0xffffffff,0,2],inputs:['Mesh','Texture']},
    {name:'Turn',code:513,values:[0,.25,0,.5,1],inputs:['Paint']},
    {name:'Gem',code:512,values:[1,1,2],inputs:[]},
    {name:'Pair',code:194,values:[1,1,1,0,0,0,4,0,0,2],inputs:['Gem']},
    {name:'Start',code:19,values:[0,1.7,0,1,0],inputs:[]}
  ]
  const project=stackProject({version:1,nodes},classes)
  const d=openProject(writeProject(projectDoc(project,classes),classes),classes)
  assert.ok(d.ops.every(o=>o.code<512))
  assert.equal(d.names.get('Paint').code,0x96)
  assert.equal(d.names.get('Paint material').links[0],'Texture')
  assert.equal(d.names.get('Turn').code,0xc3)
  const scene=compile(d,d.root),game=createGame(scene,scene.spawns[0])
  assert.equal(game.zones.length,2)
  for(const x of [1,5]) {
    assert.equal(game.ended,'')
    game.player.set(x,1.7,2)
    tick(game,scene,new Set(),.04)
  }
  assert.equal(game.ended,'Level complete')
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
  if(manifest.music) {
    assert.equal(readFileSync('dist/music.ogg').toString('ascii',0,4),'OggS')
    const bank=readFileSync('dist/effects.pcm'),ids=new Set()
    for(let p=0;p<bank.length;) {
      ids.add(bank.readUInt32LE(p))
      const end=p+8+2*bank.readUInt32LE(p+4)
      assert.ok(end<=bank.length && bank.subarray(p+8,end).some(x=>x))
      p=end
    }
    assert.equal(ids.size,25)
    assert.ok(ids.has(19))
  }
})

test('standalone pages embed the same binary, assets and module graph',()=>{
  for (const mode of ['editor','player']) {
    const html=readFileSync('dist/'+mode+'.html','utf8')
    assert.ok(html.includes('data-mode="'+mode+'"'))
    assert.doesNotMatch(html,/<script[^>]+ src=|<link rel="stylesheet"/)
    const files=JSON.parse(html.match(/<script id="files" type="application\/json">(.*?)<\/script>/)[1])
    const decode=url=>Buffer.from(url.split(',')[1],'base64')
    assert.deepEqual(decode(files['project.k']),readFileSync(source+'kkrieger3383.k'))
    if(files['music.ogg']) assert.deepEqual(decode(files['effects.pcm']),readFileSync('dist/effects.pcm'))
    const {imports}=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1])
    for(const url of Object.values(imports)) {
      // Three.js includes import examples in its documentation comments.
      const module=decode(url).toString().replace(/\/\*\*[\s\S]*?\*\//g,'')
      for(const [,name] of module.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g))
        assert.ok(imports[name],name)
    }
  }
})

test('both branches have native readers, including v14, nested demos and anonymous outputs',()=>{
  const path='../werkkzeug3/data/'
  const files=readdirSync(path,{recursive:true}).filter(s=>s.endsWith('.k'))
  let latest=0
  for(const file of files) {
    const bytes=Uint8Array.from(readFileSync(path+file)).buffer
    const d=readWerk(bytes)
    assert.ok(defaultOutput(d),file)
    if(d.version===14) latest++
    if(file==='intro.k') assert.equal(compile(d,defaultOutput(d)).previewTime,true)
    if(file==='default.k') {
      const op=d.ops.find(o=>o.program.length)
      const edited=reviseWerk(d,{op,program:[...op.program,{x:1,y:1,width:1,byte:30,value:[.125,.875]}]})
      assert.deepEqual(edited.ops[op.id].program.at(-1).value,[.125,.875])
      assert.deepEqual(reviseWerk(edited,{op:edited.ops[op.id],program:op.program}).buffer,bytes)
      const changed=reviseWerk(d,{timeline:[...d.timeline,{...d.timeline[0],flags:1}],bpm:130})
      assert.equal(changed.bpm,130)
      assert.equal(changed.timeline.at(-1).flags,1)
      const curves=reviseWerk(changed,{splines:[...changed.splineList,{name:'test',kind:0,page:0,keys:[[[0,1]]],interpolation:2}]})
      assert.equal(curves.splines.get('test').keys[0][0][1],1)
      assert.deepEqual(new Uint8Array(curves.buffer,curves.layout.blobs),new Uint8Array(changed.buffer,changed.layout.blobs))
    }
  }
  assert.ok(latest>=8)
  assert.equal(Object.keys(classes).length,218)
})

function stack(codes) {
  return projectDoc({version:1,stacked:true,nodes:codes.map((code,y)=>({
    name:'N'+y,code,x:0,y,width:3,values:[...defaults.get(code)],inputs:[]
  }))},classes)
}
const cue={name:'N2',index:2,start:2,stop:6,line:0,velocity:.7,modulation:.4,select:3,
  interval:[.25,.75],color:0xff00ffff,srt:[1,1,1,0,0,0,0,0,0],curve:'path',flags:0,disabled:0}

test('v14 stores every animation constant kind, event intervals, page splines and BPM',()=>{
  const m=stack([0x81,0xc3,6]).custom
  m.timeline=[cue,{...cue,start:3,flags:1},{...cue,disabled:1}]
  m.bpm=120
  m.splines=[{name:'path',page:0,kind:0,interpolation:1,keys:[[[0,0],[1,2]],[[0,1],[1,0]]]}]
  m.nodes[1].program=[2,26,0x91].map((byte,y)=>({byte,param:byte===0x91?6:0,x:0,y,width:1,auto:0}))
  const constants=[[22,[1,2,3,4]],[23,0xff00bb22],[24,[2]],[25,'path'],[29,[.25,.25]],[30,[.125,.75]]]
  constants.forEach(([byte,value],x)=>m.nodes[1].program.push({byte,value,x:x+1,y:0,width:1,param:0,auto:0}))
  const bytes=writeProject(projectDoc(m,classes),classes),d=openProject(bytes,classes)
  assert.equal(d.version,14)
  assert.deepEqual(writeProject(d,classes),bytes)
  const scene=compile(d,d.root),game=createGame(scene,{position:new Vector3(),zone:0,yaw:0})
  assert.equal(scene.items.length,2)
  game.time=2
  updateScripts(scene,game,0)
  assert.equal(game.nodes[1].m.elements[12],1)
  assert.equal(game.nodes[3].vars[0][0],4)
  assert.equal(game.nodes[3].curve,'path')
  game.time=3
  updateScripts(scene,game,0)
  assert.ok(game.nodes.every(n=>!n.visible))
})

test('native timeshift, pow2 and log2 instructions',()=>{
  const op=stack([0xc3]).ops[0]
  op.program=[24,30,33,32,145].map((byte,y)=>({byte,x:0,y,width:1,param:6,value:byte===30?[64,192]:[.5]}))
  assert.ok(Math.abs(animate(op,[])[6]-.5*Math.LN2**2)<1e-6)
})

test('EventTime holds the first and last poses across seeks',()=>{
  const project=stack([0x81,0xc3,22]).custom
  project.timeline=[cue]
  project.nodes[1].program=expression(6,2)
  const d=projectDoc(project,classes),scene=compile(d,d.root)
  const game=createGame(scene,{position:new Vector3(),zone:0,yaw:0})
  for(const [time,x] of [[8,2],[0,0],[4,1]]) {
    game.time=time
    updateScripts(scene,game,0)
    assert.equal(game.nodes[1].m.elements[12],x)
  }
})

test('MinMesh and Mesh creation, polygon selection, mask logic, growth and clipping',()=>{
  for(const code of [0x101,0x102,0x103,0x104,0x105]) {
    const d=stack([code,0x120,0x12a])
    assert.ok(compile(d,d.root).items[0].geo.index.count)
  }
  const selected=stack([0x81,0xa9,0xa1])
  const item=compile(selected,selected.root).items[0]
  // GenMesh face zero is the +Z polygon. Its original mask is 32.
  assert.deepEqual([...item.faces],[37,37,16,16,6,6,8,8,0,0,0,0])
  const grown=stack([0x81,0xa9,0xa2])
  assert.equal(compile(grown,grown.root).items[0].faces.filter(x=>x&1).length,10)
  const cut=stack([0x81,0x8d])
  cut.ops[1].u[3]=1
  const g=compile(cut,cut.root).items[0].geo
  g.computeBoundingBox()
  assert.equal(g.boundingBox.min.x,0)
  assert.equal(g.boundingBox.max.x,.5)
  assert.ok(g.attributes.position.array.every(Number.isFinite))
})

test('embedded BMP survives .k, and bitmap transforms operate on pixels',()=>{
  const pixels=Uint8Array.of(3,4,5,255,6,7,8,255,9,10,11,255,12,13,14,255)
  const image=bitmapFile({width:2,height:2,data:pixels})
  const p=stack([0x3a,0x3e,0x33,0x33]).custom
  p.nodes[0].image=Buffer.from(image).toString('base64')
  p.nodes[3].values[0]=1
  const bytes=writeProject(projectDoc(p,classes),classes),d=openProject(bytes,classes)
  assert.deepEqual(writeProject(d,classes),bytes)
  const read=bitmapReader(d,2)
  assert.deepEqual([...read(d.ops[1])],[...pixels])
  // Bitmap_Wavelet quantizes the result to 0x7fe0.
  assert.notDeepEqual([...read(d.ops[2])],[...pixels])
  assert.ok(read(d.ops[3]).every((v,i)=>Math.abs(pixels[i]-v)<=2))
  const bricks=stack([0x3d,0x3c])
  const tile=bitmapReader(bricks,64)
  assert.ok(new Set(tile(bricks.ops[0])).size>24)
  assert.notDeepEqual(tile(bricks.ops[1]),tile(bricks.ops[0]))
})

test('authored game settings and weapon links work without the bundled level',()=>{
  const p=stack([16,18,0x81,6]).custom
  p.nodes[1].links=['N3']
  p.nodes[1].values=[1]
  p.nodes[2].y=4
  p.nodes[3].y=5
  p.nodes[0].values[0]=71
  p.nodes[0].values[40]=.5
  const d=openProject(writeProject(projectDoc(p,classes),classes),classes)
  const scene=compile(d,d.root),game=createGame(scene,scene.spawns[0])
  assert.equal(game.health,71)
  assert.ok(scene.events[1][0].items[0].geo)
  fire(game,scene)
  assert.equal(game.reload,.5)
})

test('binary string edits preserve references and every following section',()=>{
  const d=readWerk(read('intro.k')),event=d.names.get('event1')
  const renamed=editString(d,event,'name',0,'a much longer cue')
  assert.equal(renamed.timeline[0].name,'a much longer cue')
  assert.deepEqual(editString(renamed,renamed.ops[event.id],'name',0,'event1').buffer,d.buffer)
  const load=d.ops.find(o=>o.code===1&&o.links[0])
  const changed=editString(d,load,'links',0,'new reference')
  assert.equal(changed.ops[load.id].links[0],'new reference')
  assert.deepEqual(editString(changed,changed.ops[load.id],'links',0,load.links[0]).buffer,d.buffer)
})

test('Multiply supplies Select per copy and animated lights inherit the scene transform',()=>{
  const p=stack([0xc4,0xc3,0xc2]).custom
  p.nodes[0].program=expression(9,2,undefined,3)
  p.nodes[1].program=expression(6,3,undefined,3)
  const d=projectDoc(p,classes),scene=compile(d,d.root)
  const game=createGame(scene,{position:new Vector3(),zone:0,yaw:0})
  const lights=game.nodes.filter(n=>n.item.animatedLight)
  assert.deepEqual(lights.map(n=>n.power),[0,2,4,6])
  assert.deepEqual(lights.map(n=>n.m.elements[12]),[0,5,10,15])
})

test('Scene Select wraps the animated input index in stack order',()=>{
  const d=projectDoc({version:1,stacked:true,nodes:[
    {name:'A',code:0xc6,x:0,y:0,width:2,values:[...defaults.get(0xc6)],inputs:[]},
    {name:'B',code:0xc6,x:2,y:0,width:2,values:[...defaults.get(0xc6)],inputs:[]},
    {name:'Which',code:0x185,x:0,y:1,width:4,values:[3],inputs:[]}
  ]},classes)
  const scene=compile(d,d.root)
  const game=createGame(scene,{position:new Vector3(),zone:0,yaw:0})
  const cameras=game.nodes.filter(n=>n.item.camera)
  assert.deepEqual(cameras.map(n=>n.visible),[false,true])
})

test('every Add operator entry can be saved and reopened, and the coverage list matches',()=>{
  assert.equal(coverage(classes),readFileSync('docs/operators.md','utf8'))
  for(const code of defaults.keys()) {
    const d=stack([code]),bytes=writeProject(d,classes),loaded=openProject(bytes,classes)
    assert.equal(loaded.ops[0].conv,classes[code].conv)
    assert.equal(loaded.ops[0].u.length,classes[code].conv&255)
    assert.deepEqual(writeProject(loaded,classes),bytes,classes[code].name)
  }
})

test('renaming a spline updates event, instruction and operator references in native documents',()=>{
  const p=stack([0x81,0xc3,5,7]).custom
  p.timeline=[cue]
  p.nodes[1].program=[{x:0,y:0,width:1,byte:25,value:'path',param:0,auto:0}]
  p.nodes[3].curves=['path']
  p.splines=[{name:'path',page:0,kind:0,interpolation:1,keys:[[[0,0],[1,2]]]}]
  const d=readWerk(writeProject(projectDoc(p,classes),classes))
  function rename(doc,name) {
    return reviseWerk(doc,{splines:[{...doc.splineList[0],name}],renames:new Map([[doc.splineList[0].name,name]])})
  }
  const changed=rename(d,'long curve name')
  assert.equal(changed.timeline[0].curve,'long curve name')
  assert.equal(changed.ops[1].program[0].value,'long curve name')
  assert.equal(changed.ops[3].curves[0],'long curve name')
  assert.deepEqual(rename(changed,'path').buffer,d.buffer)
})

test('PlaySample triggers on activation, respects its interval and reduces volume with distance',()=>{
  const p=stack([12,0xc3]).custom
  p.nodes[0].values=[0,1,1,12,0,.5,2]
  p.nodes[1].values[6]=2
  const d=projectDoc(p,classes),scene=compile(d,d.root)
  const game=createGame(scene,{position:new Vector3(),zone:0,yaw:0})
  assert.deepEqual(game.sounds,[{id:12,volume:.5}])
  game.time=.25
  updateScripts(scene,game,.25)
  assert.equal(game.sounds.length,1)
  game.time=.5
  updateScripts(scene,game,.25)
  assert.equal(game.sounds.length,2)
})

test('KKriegerPara applies movement in native tick units to authored levels',()=>{
  const p=stack([16]).custom
  p.nodes[0].values[31]=-4
  p.nodes[0].values[30]=2
  p.nodes[0].values[26]=.02
  p.nodes[0].values[18]=.25
  p.nodes[0].values[28]=.21
  const d=projectDoc(p,classes),scene=compile(d,d.root),game=createGame(scene,scene.spawns[0])
  tick(game,scene,new Set(['KeyW']),.02)
  assert.ok(Math.abs(game.player.z-(-4+.02+.035))<1e-6)
  tick(game,scene,new Set(['Space']),.01)
  assert.ok(Math.abs(game.player.y-2.2)<1e-6)
})
