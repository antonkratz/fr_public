import * as T from 'three'
import {OrbitControls} from './OrbitControls.js'
import {mergeGeometries} from './BufferGeometryUtils.js'
import {bitmapReader,materialMap} from './bitmap.js'
import {createGame,direction,tick,fire} from './game.js'
import {pose,updateScripts,zoneOrigin} from './runtime.js'
import {effects} from './effects.js'
import {compositor,lampGlow} from './post.js'
import {animate} from './animation.js'
import {softwareRenderer} from './software.js'
import {introSequence,loadShot} from './intro.js'
import {legacyMaterial,colorBytes,updateLights,lampPositions} from './lighting.js'
import {shadowRenderer} from './shadows.js'

const V = T.Vector3
const flip = v => new V(v.x,v.y,-v.z)
const place = m => new V().setFromMatrixPosition(m)
const tau = Math.PI*2

function surfaces(doc,report,legacy=false,shadows=null,lamps=null) {
  const stores=(doc.library||doc).names
  const size=128
  const read = bitmapReader(doc,size,report)
  const cache = new Map()
  function texture(data,width,repeat,space) {
    const map=new T.DataTexture(data,width,width)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.magFilter=T.LinearFilter
    map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=true
    map.repeat.setScalar(repeat)
    map.colorSpace=space
    map.needsUpdate=true
    return map
  }
  return key=>{
    if(cache.has(key)) return cache.get(key)
    const custom = typeof key==='object'
    let op = custom?key:stores.get(key)
    for(let i=0;i<20 && op && op.code!==0xd0 && !custom;i++)
      op = op.code===1?stores.get(op.links[0]):op.inputs[0]
    const tex = custom?(op.inputs[1] && {data:read(op.inputs[1]),width:size,repeat:op.f[2]}):
      op?.code===0xd0&&materialMap(op,stores,read,size)
    // The title's letter planes use separate distorted glyphs as cutout masks.
    const letter=!custom&&tex&&tex.width===size&&op.links[0]?.match(/^[rt]\.kkrieger\.([krieg]2?)(?:back01)?$/)
    const glyph=letter&&stores.get('r.kkrieger.'+letter[1])
    const werk=legacy&&!custom&&op?.code===0xd0&&!glyph
    const flags=werk?op.u[48]:0
    const glow = custom?op.f[1]:(!werk&&key?.includes('glow')?1.5:0)
    const color = new T.Color(custom?op.u[0]&0xffffff:glow?0xffbb79:tex?0xffffff:0x87909c)
    const mat = new T.MeshPhongMaterial({color,side:T.DoubleSide,shininess:24,specular:0x262320,
      emissive:color,emissiveIntensity:glow})
    if(tex) {
      if(glyph) {
        const mask=read(glyph),pixels=tex.data.slice()
        for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
          const i=(y*size+x)*4,j=(y*size+size-1-x)*4
          for(let c=0;c<3;c++) pixels[i+c]=Math.max(115-c*18,tex.data[j+c])
          pixels[i+3]=mask[j]
        }
        tex.data=pixels
        mat.alphaTest=.45
        mat.emissiveIntensity=1.25
      }
      mat.map=texture(tex.data,tex.width,tex.repeat,werk?T.NoColorSpace:T.SRGBColorSpace)
      const normal=!custom&&stores.get(op.links[4])
      if(normal) {
        const scale=werk&&(op.u[56]&0x3000)===0x1000?op.f[60]:1
        mat.normalMap=texture(read(normal),size,scale,T.NoColorSpace)
        mat.normalScale.set(.65,.65)
      }
      if(glow||glyph) mat.emissiveMap=mat.map
    }
    if(werk) {
      const lit=!!(flags&2)&&!(flags&0x8000)
      mat.specular.setScalar(flags&0x200?(op.u[52]>>>24)/255:0)
      mat.shininess=Math.max(1,op.f[51]||32)
      mat.userData.castShadow=!!(flags&4)
      legacyMaterial(mat,colorBytes(op.u[53]),lit,colorBytes(op.u[52]),true,shadows?.uniforms,lamps?.positions)
    }
    cache.set(key,mat)
    return mat
  }
}

// Batch by material and spatial cell so that distant rooms can be culled.
function batches(items,material) {
  const group = new T.Group(), sets = new Map()
  for (const {geo,m,material:key,shadow,flat} of items) if(geo) {
    const cell = place(m).divideScalar(24).floor().toArray().join()
    const mat = material(key)
    const colors=!!geo.attributes.color
    const id = [mat.id,cell,Object.keys(geo.attributes).sort().join(),shadow,!!flat].join('@')
    if (!sets.has(id)) {
      const surface=colors||flat?Object.assign(mat.clone(),{vertexColors:colors,flatShading:!!flat}):mat
      // three.js does not copy shader callbacks when cloning a material.
      surface.onBeforeCompile=mat.onBeforeCompile
      surface.customProgramCacheKey=mat.customProgramCacheKey
      sets.set(id,{mat:surface,parts:[],shadow})
    }
    const part=geo.clone().applyMatrix4(m)
    if(colors&&!mat.userData.legacyLighting) {
      // Ordinary Phong previews use a multiplicative vertex tint.
      const data=part.attributes.color.array
      for(let i=0;i<data.length;i++) data[i]+=1
    }
    sets.get(id).parts.push(part)
  }
  for(const {mat,parts,shadow} of sets.values()) {
    const merged = parts.length===1?parts[0]:mergeGeometries(parts)
    if(merged) group.add(Object.assign(new T.Mesh(merged,mat),{castShadow:shadow!==false&&!!mat.userData.castShadow,receiveShadow:true}))
  }
  return group
}

// A portal projects to a window on the screen. Each successive opening
// must intersect the window left by the preceding portals (engine.cpp, PortalVisR).
export function visibleSectors(level,game,camera) {
  const visible=new Set()
  for(const room of level.rooms) {
    if(room.sector && room.containsPoint(game.player) &&
       room.planes.every(p=>p.distanceToPoint(game.player)>=-.001)) visible.add(room.sector)
  }
  if(!visible.size) return null
  camera.updateMatrixWorld()
  const projection=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  projection.scale(new V(1,1,-1))
  const frustum=new T.Frustum().setFromProjectionMatrix(projection)
  const screen=new T.Box2(new T.Vector2(-1,-1),new T.Vector2(1,1))
  const queue=[...visible].map(name=>({name,cost:0,window:screen}))
  const visited=new Map()
  const openings=[]
  for(const portal of level.portals) {
    const {box,gate}=portal
    if(gate&&!game.switches[gate] || !frustum.intersectsBox(box)) continue
    const rect=new T.Box2()
    for(let i=0;i<8;i++) {
      const p=new V(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z)
      const q=p.applyMatrix4(projection)
      // A near-plane crossing can project behind the eye. Keep the full window.
      if(q.z < -1 || q.z > 1) {rect.copy(screen);break}
      rect.expandByPoint(new T.Vector2(q.x,q.y))
    }
    openings.push({...portal,rect})
  }
  for(const {name,cost,window} of queue) {
    const prior=visited.get(name)||[]
    if(prior.some(v=>v.cost<=cost && v.window.containsBox(window))) continue
    prior.push({cost,window})
    visited.set(name,prior)
    visible.add(name)
    for(const edge of openings) {
      const side=edge.ends.indexOf(name)
      if(side<0 || cost+edge.cost>=256) continue
      const next=window.clone().intersect(edge.rect)
      if(!next.isEmpty()) queue.push({name:edge.ends[1-side],cost:cost+edge.cost,window:next})
    }
  }
  return visible
}

export function viewport(canvas,onFrame) {
  const gameOptions={projectSpeeds:new URLSearchParams(location.search).get('speed')==='project'}
  let gl,renderer
  if(new URLSearchParams(location.search).get('renderer')!=='cpu') {
    try {
      gl=canvas.getContext('webgl2',{alpha:false,antialias:false,failIfMajorPerformanceCaveat:false})
      if(gl) renderer=new T.WebGLRenderer({canvas,context:gl})
    } catch(error) {
      console.warn('WebGL 2 initialization failed. Switching to Canvas 2D.',error)
      const replacement=canvas.cloneNode(false)
      canvas.replaceWith(replacement)
      canvas=replacement
      gl=null
    }
  }
  if(!renderer) renderer=softwareRenderer(canvas)
  canvas.dataset.renderer=gl?'webgl2':'cpu'
  const gpu=gl?.getParameter(gl.RENDERER)
  const debug=gpu==='WebKit WebGL'&&gl.getExtension('WEBGL_debug_renderer_info')
  const software=!gl||/llvmpipe|swiftshader|software/i.test(debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gpu)
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=.8
  const camera = new T.PerspectiveCamera(70,1,.045,2000)
  const orbit = new OrbitControls(camera,canvas)
  const keys = new Set()
  let scene, world, level, game, lights, pool, motions, actors, pickups, torch, rim
  let sectorGroups,showVolumes=false
  const overlay=document.createElement('canvas')
  overlay.style.cssText='position:absolute;inset:0;pointer-events:none;display:none'
  canvas.after(overlay)
  function drawVolumes() {
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(overlay.width!==w||overlay.height!==h) {overlay.width=w;overlay.height=h}
    const ctx=overlay.getContext('2d')
    ctx.clearRect(0,0,w,h)
    camera.updateMatrixWorld()
    const matrix=camera.matrixWorldInverse.clone().scale(new V(1,1,-1))
    const corners=Array.from({length:8},()=>new V())
    const a=new V(),b=new V()
    function outline(box) {
      corners.forEach((p,i)=>p.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,
        i&4?box.max.z:box.min.z).applyMatrix4(matrix))
      for(let i=0;i<8;i++) for(const bit of [1,2,4]) {
        if(i&bit) continue
        a.copy(corners[i])
        b.copy(corners[i|bit])
        const near=-camera.near
        if(a.z>near&&b.z>near) continue
        if(a.z>near) a.lerp(b,(near-a.z)/(b.z-a.z))
        if(b.z>near) b.lerp(a,(near-b.z)/(a.z-b.z))
        a.applyMatrix4(camera.projectionMatrix)
        b.applyMatrix4(camera.projectionMatrix)
        ctx.moveTo((1+a.x)*w/2,(1-a.y)*h/2)
        ctx.lineTo((1+b.x)*w/2,(1-b.y)*h/2)
      }
    }
    function layer(color,items) {
      ctx.beginPath()
      for(const item of items) if(!item.disabled) outline(item.box||item)
      ctx.strokeStyle=color
      ctx.stroke()
    }
    layer('#44faff',level.rooms)
    layer('#ff6055',level.solids)
    layer('#ff6055',game.moving)
    layer('#ffe34a',game.zones)
    layer('#ca82ff',level.portals)
  }
  let stageNodes,collectibles,drawEffects,templates,material,post,caption,legacy,shadows,lamps,introMaterial
  function instance(items) {
    if(!templates.has(items)) templates.set(items,batches(items,material))
    return templates.get(items).clone()
  }
  function makeGroups(nodes,parent) {
    return nodes.map(({item})=>{
      if(!item.children?.some(i=>i.geo)) return null
      const obj=instance(item.children)
      parent.add(obj)
      obj.matrixAutoUpdate=false
      return obj
    })
  }
  function sync(nodes,groups) {
    groups.forEach((obj,i)=>{
      if(!obj) return
      obj.visible=nodes[i].visible
      obj.matrix.copy(nodes[i].m)
      obj.matrixWorldNeedsUpdate=true
    })
  }
  let playing=false, clock=0, paused=false, last=0, dirty=true, bitmap=false
  let sequence,intro
  function clearShot() {
    if(intro?.scene) disposeScene(intro.scene)
  }
  function endIntro() {
    clearShot()
    intro=null
  }
  function disposeScene(scene) {
    const assets = new Set()
    scene.traverse(obj=>{
      if(obj.geometry) assets.add(obj.geometry)
      if(obj.material) {
        assets.add(obj.material)
        if(obj.material.map) assets.add(obj.material.map)
        if(obj.material.normalMap) assets.add(obj.material.normalMap)
      }
    })
    for(const a of assets) a.dispose()
  }
  function clear() {
    endIntro()
    if (!scene) return
    post?.dispose()
    shadows?.dispose()
    caption?.remove()
    disposeScene(scene)
    keys.clear()
  }
  function show(doc,result,preview) {
    clear()
    level=result
    sectorGroups=new Map()
    sequence=result.campaign&&!doc.custom&&introSequence(doc)
    legacy=!doc.custom&&(level.campaign||level.items.some(i=>i.slot))
    post=gl&&(level.post?compositor(renderer,level):legacy?lampGlow(renderer):null)
    if(!gl) level.skipped.add('Canvas 2D uses simplified lighting and omits postprocessing and particle effects')
    scene=new T.Scene()
    scene.background=new T.Color(0x111720)
    scene.fog=new T.FogExp2(0x111720,.019)
    world=new T.Group()
    world.scale.z=-1
    scene.add(world)
    motions=[]; actors=[]; pickups=[]; lights=[]; pool=[]
    bitmap=!!preview
    shadows=gl&&legacy?shadowRenderer(renderer):null
    lamps=gl&&legacy?lampPositions(level.items,doc.names):null
    material=surfaces(doc,result.skipped,legacy,shadows,lamps)
    introMaterial=sequence&&surfaces(doc,result.skipped)
    templates=new Map()
    game=createGame(level,result.spawns[0]||{position:new V(),yaw:0})
    caption=null
    if(game.nodes.some(n=>n.item.print)) {
      caption=document.createElement('pre')
      caption.style.cssText='position:absolute;inset:15% 5%;pointer-events:none;text-align:center;color:white;text-shadow:0 1px 3px black'
      canvas.parentElement.append(caption)
    }
    stageNodes=makeGroups(game.nodes,world)
    collectibles=[]
    for(const [index,z] of game.zones.entries()) if(z.item.visual) {
      const obj=instance(z.item.visual)
      zoneOrigin(z.box,obj.position)
      world.add(obj)
      collectibles.push({index,obj,groups:makeGroups(z.nodes,obj)})
    }
    drawEffects=effects(world,level,instance,makeGroups,sync)
    if(preview) {
      const data=bitmapReader(doc,256,result.skipped)(preview)
      const map=new T.DataTexture(data,256,256)
      map.colorSpace=T.SRGBColorSpace
      map.needsUpdate=true
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false,fog:false})))
    } else {
      const linked=new Set(result.portals.flatMap(p=>p.ends))
      const sections=new Map()
      for(const item of result.items) {
        const key=linked.has(item.sector)?item.sector:null
        if(!sections.has(key)) sections.set(key,[])
        sections.get(key).push(item)
      }
      for(const [name,items] of sections) {
        const group=batches(items,material)
        world.add(group)
        if(name) sectorGroups.set(name,group)
      }
      for(const item of result.items) {
        if(item.light!==undefined) lights.push({...item,pos:flip(place(item.m))})
        if(item.enemy) {
          const obj=instance(item.enemy)
          const groups=makeGroups(game.enemies[actors.length].body,obj)
          obj.position.copy(place(item.m))
          actors.push({obj,groups})
          world.add(obj)
        }
        if(item.motion) {
          const parent=new T.Group(), obj=batches(item.motion,material)
          parent.applyMatrix4(item.m)
          parent.add(obj)
          world.add(parent)
          motions.push({item,obj})
        }
        if(item.pickup) {
          const obj=new T.Mesh(new T.OctahedronGeometry(.54),new T.MeshPhongMaterial({color:0x88ffff,emissive:0x009fba,flatShading:true}))
          obj.applyMatrix4(item.m)
          pickups.push(obj)
          world.add(obj)
        }
      }
    }
    for(let i=0;i<Math.min(legacy?4:software?3:5,lights.length);i++) {
      const light=new T.PointLight()
      pool.push(light)
      scene.add(light)
    }
    torch=new T.PointLight(0xffe2c4,6,15,1)
    rim=new T.DirectionalLight(0xfff2dc,1.8)
    rim.position.set(3,8,4)
    scene.add(torch)
    if(!legacy) scene.add(rim,new T.HemisphereLight(0xc7ddff,0xb07a6b,doc.custom?1.15:.95))
    clock=0
    reset(result.spawns[0])
  }
  function reset(spawn,fit=true) {
    endIntro()
    game=createGame(level,spawn||{position:new V(0,1.7,-6),yaw:0},gameOptions)
    sync(game.nodes,stageNodes)
    playing=false
    camera.fov=70
    camera.near=.045
    orbit.enabled=true
    if(fit) {
      const box=new T.Box3().setFromObject(scene)
      if(box.isEmpty()) {
        for(const item of [...level.rooms,...level.solids,...game.zones,...level.portals]) box.union(item.box||item)
      }
      const target=box.getCenter(new V())
      const r=Math.max(.5,box.getSize(new V()).length()*.72)
      camera.position.copy(target).add(new V(.72,.49,.95).normalize().multiplyScalar(r))
      orbit.target.copy(target)
      if(bitmap) camera.position.set(0,0,1.65)
    }
    if(spawn) {
      camera.position.copy(flip(game.player))
      orbit.target.copy(camera.position).addScaledVector(flip(direction(game)),6)
    }
    orbit.update()
    dirty=true
  }
  function play(spawn) {
    reset(spawn,false)
    playing=true
    orbit.enabled=false
    keys.clear()
    dirty=true
    canvas.focus()
  }
  function stop() {
    if(intro) return reset(intro.spawn,false)
    if(!playing) return
    playing=false
    orbit.target.copy(camera.position).addScaledVector(flip(direction(game)),6)
    orbit.enabled=true
    orbit.update()
    if(document.pointerLockElement===canvas) document.exitPointerLock()
    dirty=true
  }
  function startIntro(spawn) {
    if(!sequence) return play(spawn)
    stop()
    keys.clear()
    orbit.enabled=false
    intro={spawn}
    canvas.focus()
  }
  function drawIntro(time) {
    intro.start??=time
    const seconds=(time-intro.start)/1000,beat=seconds*sequence.bpm/60
    const shot=sequence.shots.find(s=>s.start<=beat&&beat<s.stop)
    if(!shot) return play(intro.spawn)
    if(shot!==intro.shot) {
      clearShot()
      let data
      try {
        data=loadShot(sequence,shot)
      } catch(error) {
        console.warn('Could not load intro shot',shot.event.name,error)
      }
      if(!data) return play(intro.spawn)
      const stage=new T.Scene()
      stage.background=new T.Color(0x080a0f)
      const objects=batches(data.items,introMaterial)
      objects.scale.z=-1
      stage.add(objects,new T.HemisphereLight(0xfff4e4,0x938391,1.2))
      for(const item of data.items) if(item.light!==undefined) {
        const light=new T.PointLight(item.light,item.power*42,item.range,1.6)
        light.position.copy(flip(place(item.m)))
        stage.add(light)
      }
      Object.assign(intro,{shot,scene:stage,frame:data.frame})
    }
    const {pose:f,zoom,text,opacity}=intro.frame(beat)
    camera.position.set(f[6],f[7],-f[8])
    camera.rotation.set(-tau*f[3],-tau*f[4],tau*f[5],'ZYX')
    camera.fov=360/Math.PI*Math.atan(1/(zoom||1))
    camera.far=2000
    camera.updateProjectionMatrix()
    renderer.render(intro.scene,camera)
    onFrame({game,playing:false,intro:{text,opacity},clock:seconds,triangles:renderer.info.render.triangles,cpu:!gl})
  }
  function draw(time) {
    const dt=Math.min(.15,(time-last)/1000)
    last=time
    overlay.style.display=showVolumes&&!intro&&!bitmap?'block':'none'
    if(intro) return drawIntro(time)
    if(!scene || (!dirty && !playing && (paused || !(motions.length+pickups.length+stageNodes.length+collectibles.length||level.items.some(i=>i.emitter))))) return
    dirty=false
    if(!paused) clock+=dt
    if(playing) {
      tick(game,level,keys,dt)
      camera.position.copy(flip(game.player))
      camera.lookAt(camera.position.clone().add(flip(direction(game))))
    } else {
      game.time=clock
      updateScripts(level,game,paused?0:dt)
    }
    sync(game.nodes,stageNodes)
    if(caption) caption.textContent=game.nodes.filter(n=>n.visible&&n.item.print).map(n=>
      n.item.control.text[0].replace(/%i(\d+)=(\d+)([^;]*);/g,(_,i,v,text)=>game.switches[i]===+v?text:'')
        .replace(/%\d*l;/g,game.health).replace(/%\d*W;/g,game.values[4])).join('\n')
    const vp=level.viewport
    if(vp?.code===0xf0 && !level.campaign) {
      const f=animate(vp,[Array(4).fill(game.time)],level.splines)
      const cam=game.nodes.find(n=>n.visible&&n.item.camera)
      if(cam) {
        camera.position.copy(flip(place(cam.m)))
        camera.lookAt(camera.position.clone().add(flip(new V().setFromMatrixColumn(cam.m,2))))
      } else {
        camera.position.set(f[6],f[7],-f[8])
        camera.rotation.set(-tau*f[3],-tau*f[4],tau*f[5],'ZYX')
      }
      camera.fov=360/Math.PI*Math.atan(1/(f[14]||1))
      camera.near=f[10]||.045
      scene.background.setHex(vp.u[2]&0xffffff)
    }
    for(const {obj,groups,index} of collectibles) {
      const z=game.zones[index]
      obj.visible=!z.cooldown&&!z.disabled
      if(obj.visible) {
        zoneOrigin(z.box,obj.position)
        pose(z.nodes,level,game,paused?0:dt)
        sync(z.nodes,groups)
      }
    }
    drawEffects(game,playing,dt,camera)
    for(const {item,obj} of motions) {
      obj.rotation.set(...item.spin.clone().multiplyScalar(tau*clock).toArray(),'ZYX')
      obj.position.y=item.bounce*Math.sin(clock*tau*item.rate)
    }
    actors.forEach(({obj,groups},i)=>{
      const e=game.enemies[i]
      obj.visible=e.life>0 && e.state!=='idle' && (!playing ||
        (e.state!=='spawned' && e.position.distanceToSquared(game.player)<45**2))
      if(!obj.visible) return
      obj.position.copy(e.position)
      obj.rotation.y=e.yaw
      pose(e.body,level,game,dt,e)
      sync(e.body,groups)
    })
    pickups.forEach((obj,i)=>{
      obj.visible=!game.pickups[i].taken
      obj.rotation.y=clock*2
      obj.position.y=game.pickups[i].position.y+.18*Math.sin(clock*3)
    })
    const eye=camera.position
    camera.far=playing?85:2000
    camera.updateProjectionMatrix()
    if(sectorGroups.size) {
      const visible=playing?visibleSectors(level,game,camera):null
      for(const [name,group] of sectorGroups) group.visible=!visible||visible.has(name)
    }
    if(legacy) {
      updateLights(lights,pool,camera)
      lamps?.update(camera)
    } else {
      lights.sort((a,b)=>a.pos.distanceToSquared(eye)-b.pos.distanceToSquared(eye))
      pool.forEach((l,i)=>{
        const p=lights[i]
        l.position.copy(p.pos)
        l.color.setHex(p.light)
        l.intensity=p.power*42
        l.distance=p.range
        l.decay=1.6
      })
    }
    torch.position.copy(eye)
    torch.intensity=legacy?(game.flash?1:0):game.flash?12:2.5
    rim.intensity=level.rooms.length ? .38 : 1.9
    scene.fog.density=legacy?.004:playing?.022:.002
    if(shadows) {
      // Keep the extruded caps inside the far plane for depth-fail stencil.
      camera.projectionMatrix.elements[10]=-1
      camera.projectionMatrix.elements[14]=-2*camera.near
      shadows.draw(scene,camera,pool,lights)
      camera.updateProjectionMatrix()
    }
    if(!post) renderer.render(scene,camera)
    const triangles=post?post.draw(scene,camera,game.time):renderer.info.render.triangles
    if(showVolumes&&!bitmap) drawVolumes()
    onFrame({game,playing,clock,triangles,cpu:!gl})
  }
  function resizeViewport() {
    const {clientWidth:w,clientHeight:h}=canvas
    if(!w||!h) return
    const pixelBudget=!gl?190000:software?440000:3000000
    renderer.setPixelRatio(Math.min(Math.sqrt(pixelBudget/(w*h)),1.6,devicePixelRatio))
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    dirty=true
  }
  resizeViewport()
  new ResizeObserver(resizeViewport).observe(canvas)
  renderer.setAnimationLoop(draw)
  orbit.addEventListener('change',()=>{dirty=true})
  window.addEventListener('keydown',e=>{
    if(intro&&['Enter','Space','Escape'].includes(e.code)&&e.target===canvas) {
      e.preventDefault()
      return play(intro.spawn)
    }
    if (!playing || e.target.matches('input,textarea,select')) return
    if(e.code==='Escape') stop()
    if(e.code==='KeyF'&&!e.repeat) fire(game,level)
    if (e.code==='Space'||e.code.startsWith('Arrow')) e.preventDefault()
    keys.add(e.code)
  })
  window.addEventListener('keyup',e=>keys.delete(e.code))
  window.addEventListener('blur',()=>keys.clear())
  canvas.addEventListener('pointerdown',e=>{
    if(intro&&e.button===0) return play(intro.spawn)
    if(!playing || e.button!==0) return
    if(document.pointerLockElement!==canvas) canvas.requestPointerLock?.()?.catch(()=>{})
    else {keys.add('Mouse0');fire(game,level)}
  })
  window.addEventListener('pointerup',()=>keys.delete('Mouse0'))
  document.addEventListener('mousemove',e=>{
    if(!playing || (document.pointerLockElement!==canvas && !(e.buttons&1))) return
    game.yaw+=e.movementX*.0025
    game.pitch=Math.max(-1.52,Math.min(1.52,game.pitch-e.movementY*.0025))
  })
  return {show,play,stop,reset,startIntro,get hasIntro(){return !!sequence},get playing(){return playing},
    pause(value){paused=value;dirty=true},seek(t){clock=t;dirty=true},
    volumes(value){showVolumes=value;dirty=true},
    wire(value){world.traverse(obj=>{if(obj.material)obj.material.wireframe=value});dirty=true}}
}
