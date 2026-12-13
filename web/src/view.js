import * as T from 'three'
import {OrbitControls} from './OrbitControls.js'
import {mergeGeometries} from './BufferGeometryUtils.js'
import {bitmapReader} from './bitmap.js'
import {createGame,direction,tick,fire} from './game.js'

const V = T.Vector3
const flip = v => new V(v.x,v.y,-v.z)
const place = m => new V().setFromMatrixPosition(m)
const tau = Math.PI*2

function surfaces(doc,report) {
  const stores=(doc.library||doc).names
  const read = bitmapReader(doc,64,report)
  const cache = new Map()
  return key=>{
    if(cache.has(key)) return cache.get(key)
    const custom = typeof key==='object'
    let op = custom?key:stores.get(key)
    for(let i=0;i<20 && op && op.code!==0xd0 && !custom;i++)
      op = op.code===1?stores.get(op.links[0]):op.inputs[0]
    const tex = custom?op.inputs[1]:stores.get(op?.links[0])
    const glow = custom?op.f[1]:(key?.includes('glow')?1.5:0)
    const color = new T.Color(custom?op.u[0]&0xffffff:glow?0xffbb79:tex?0xffffff:0x87909c)
    const mat = new T.MeshPhongMaterial({color,side:T.DoubleSide,shininess:24,specular:0x262320,
      emissive:color,emissiveIntensity:glow})
    if(tex) {
      const data = read(tex)
      const map = new T.DataTexture(data,64,64)
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.magFilter = T.LinearFilter
      map.minFilter = T.LinearMipmapLinearFilter
      map.generateMipmaps=true
      map.repeat.setScalar(custom?op.f[2]:1)
      map.colorSpace = T.SRGBColorSpace
      map.needsUpdate = true
      mat.map=map
      mat.bumpMap=map
      mat.bumpScale=.03
    }
    cache.set(key,mat)
    return mat
  }
}

// Batch by material and spatial cell so that distant rooms can be culled.
function batches(items,material) {
  const group = new T.Group(), sets = new Map()
  for (const {geo,m,material:key} of items) if(geo) {
    const cell = place(m).divideScalar(24).floor().toArray().join()
    const mat = material(key)
    const id = mat.id+'@'+cell
    if (!sets.has(id)) sets.set(id,{mat,parts:[]})
    sets.get(id).parts.push(geo.clone().applyMatrix4(m))
  }
  for(const {mat,parts} of sets.values()) {
    const merged = parts.length===1?parts[0]:mergeGeometries(parts)
    if(merged) group.add(new T.Mesh(merged,mat))
  }
  return group
}

export function viewport(canvas,onFrame) {
  const renderer = new T.WebGLRenderer({canvas,antialias:false})
  const gl=renderer.getContext()
  const debug=gl.getExtension('WEBGL_debug_renderer_info')
  const software=debug && /llvmpipe|swiftshader|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  renderer.outputColorSpace = T.SRGBColorSpace
  const camera = new T.PerspectiveCamera(70,1,.045,2000)
  const orbit = new OrbitControls(camera,canvas)
  const keys = new Set()
  let scene, world, level, game, lights, pool, motions, actors, pickups, torch, rim
  let playing=false, clock=0, paused=false, last=0, dirty=true, bitmap=false
  function clear() {
    if (!scene) return
    const assets = new Set()
    scene.traverse(obj=>{
      if(obj.geometry) assets.add(obj.geometry)
      if(obj.material) { assets.add(obj.material); if(obj.material.map) assets.add(obj.material.map) }
    })
    for(const a of assets) a.dispose()
    keys.clear()
  }
  function show(doc,result,preview) {
    clear()
    level=result
    scene=new T.Scene()
    scene.background=new T.Color(0x111720)
    scene.fog=new T.FogExp2(0x111720,.019)
    world=new T.Group()
    world.scale.z=-1
    scene.add(world)
    motions=[]; actors=[]; pickups=[]; lights=[]; pool=[]
    bitmap=!!preview
    const material=surfaces(doc,result.skipped)
    if(preview) {
      const data=bitmapReader(doc,256,result.skipped)(preview)
      const map=new T.DataTexture(data,256,256)
      map.colorSpace=T.SRGBColorSpace
      map.needsUpdate=true
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map,side:T.DoubleSide})))
    } else {
      world.add(batches(result.items,material))
      const templates=new Map()
      for(const item of result.items) {
        if(item.light!==undefined) lights.push({...item,pos:flip(place(item.m))})
        if(item.enemy) {
          if(!templates.has(item.enemy)) templates.set(item.enemy,batches(item.enemy,material))
          const obj=templates.get(item.enemy).clone()
          obj.applyMatrix4(item.m)
          actors.push(obj)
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
    for(let i=0;i<Math.min(software?3:5,lights.length);i++) {
      const light=new T.PointLight()
      pool.push(light)
      scene.add(light)
    }
    torch=new T.PointLight(0xffe2c4,30,15,1.5)
    rim=new T.DirectionalLight(0xfff2dc,1.8)
    rim.position.set(3,8,4)
    scene.add(torch,rim,new T.HemisphereLight(0xc7ddff,0xb07a6b,doc.custom?1.15:.65))
    clock=0
    reset(result.spawns[0])
  }
  function reset(spawn,fit=true) {
    game=createGame(level,spawn||{position:new V(0,1.7,-6),yaw:0})
    playing=false
    orbit.enabled=true
    if(fit) {
      const box=new T.Box3().setFromObject(scene)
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
    if(!playing) return
    playing=false
    orbit.target.copy(camera.position).addScaledVector(flip(direction(game)),6)
    orbit.enabled=true
    orbit.update()
    if(document.pointerLockElement===canvas) document.exitPointerLock()
    dirty=true
  }
  function draw(time) {
    const dt=Math.min(.05,(time-last)/1000)
    last=time
    if(!scene || (!dirty && !playing && (paused || !(motions.length+pickups.length)))) return
    dirty=false
    if(!paused) clock+=dt
    if(playing) {
      tick(game,level,keys,dt)
      camera.position.copy(flip(game.player))
      camera.lookAt(camera.position.clone().add(flip(direction(game))))
    }
    for(const {item,obj} of motions) {
      obj.rotation.set(...item.spin.clone().multiplyScalar(tau*clock).toArray(),'ZYX')
      obj.position.y=item.bounce*Math.sin(clock*tau*item.rate)
    }
    actors.forEach((obj,i)=>{
      const e=game.enemies[i]
      obj.visible=e.life>0 && (!playing || e.position.distanceToSquared(game.player)<45**2)
      obj.position.copy(e.position)
    })
    pickups.forEach((obj,i)=>{
      obj.visible=!game.pickups[i].taken
      obj.rotation.y=clock*2
      obj.position.y=game.pickups[i].position.y+.18*Math.sin(clock*3)
    })
    const eye=camera.position
    lights.sort((a,b)=>a.pos.distanceToSquared(eye)-b.pos.distanceToSquared(eye))
    pool.forEach((l,i)=>{
      const p=lights[i]
      l.position.copy(p.pos)
      l.color.setHex(p.light)
      l.intensity=p.power*74
      l.distance=p.range
      l.decay=1.6
    })
    torch.position.copy(eye)
    torch.intensity=game.flash ? 105 : 12
    rim.intensity=level.rooms.length ? .38 : 1.9
    scene.fog.density=playing?.022:.002
    camera.far=playing?85:2000
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    onFrame({game,playing,clock,triangles:renderer.info.render.triangles})
  }
  new ResizeObserver(()=>{
    const {clientWidth:w,clientHeight:h}=canvas
    if(!w||!h) return
    const pixelBudget=software?440000:3000000
    renderer.setPixelRatio(Math.min(Math.sqrt(pixelBudget/(w*h)),1.6,devicePixelRatio))
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    dirty=true
  }).observe(canvas)
  renderer.setAnimationLoop(draw)
  orbit.addEventListener('change',()=>{dirty=true})
  window.addEventListener('keydown',e=>{
    if (!playing || e.target.matches('input,textarea,select')) return
    if(e.code==='Escape') stop()
    if (e.code==='Space'||e.code.startsWith('Arrow')) e.preventDefault()
    keys.add(e.code)
  })
  window.addEventListener('keyup',e=>keys.delete(e.code))
  window.addEventListener('blur',()=>keys.clear())
  canvas.addEventListener('pointerdown',e=>{
    if(!playing || e.button!==0) return
    if(document.pointerLockElement!==canvas) canvas.requestPointerLock?.()?.catch(()=>{})
    else fire(game,level)
  })
  document.addEventListener('mousemove',e=>{
    if(!playing || (document.pointerLockElement!==canvas && !(e.buttons&1))) return
    game.yaw+=e.movementX*.0025
    game.pitch=Math.max(-1.52,Math.min(1.52,game.pitch-e.movementY*.0025))
  })
  return {show,play,stop,reset,get playing(){return playing},
    pause(value){paused=value;dirty=true},seek(t){clock=t;dirty=true},
    wire(value){world.traverse(obj=>{if(obj.material)obj.material.wireframe=value});dirty=true}}
}
