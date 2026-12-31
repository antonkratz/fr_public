import * as T from 'three'
import {OrbitControls} from './OrbitControls.js'
import {mergeGeometries} from './BufferGeometryUtils.js'
import {compile} from './geometry.js'
import {bitmapReader,materialMap} from './bitmap.js'
import {bitmapSize} from './font.js'
import {formatPrint,printGeometry} from './print.js'
import {createGame,direction,tick,fire} from './game.js'
import {chainLine} from './chains.js'
import {animate,srt} from './animation.js'
import {rig,pose,updateScripts,zoneOrigin} from './runtime.js'
import {effects} from './effects.js'
import {compositor,lampGlow} from './post.js'
import {applyCamera,cameraPose,demoCamera} from './camera.js'
import {softwareRenderer} from './software.js'
import {introSequence,loadShot} from './intro.js'
import {legacyMaterial,colorBytes,updateLights,lampPositions} from './lighting.js'
import {material20,materialInputs} from './material20.js'
import {shadowRenderer} from './shadows.js'

const V = T.Vector3
const flip = v => new V(v.x,v.y,-v.z)
const place = m => new V().setFromMatrixPosition(m)
const tau = Math.PI*2

// Only unlit passes use the blend mode saved in Base Flags.
const blends=[null,
  [T.SrcAlphaFactor,T.OneMinusSrcAlphaFactor],
  [T.OneFactor,T.OneFactor],
  [T.ZeroFactor,T.SrcColorFactor],
  [T.DstColorFactor,T.SrcColorFactor],
  [T.OneFactor,T.OneMinusSrcColorFactor],
  [T.OneFactor,T.OneFactor,T.ReverseSubtractEquation],
  [T.OneMinusDstColorFactor,T.OneMinusSrcColorFactor]
]
function blend(mat,mode) {
  if(!blends[mode]) return
  mat.transparent=true
  mat.blending=T.CustomBlending
  ;[mat.blendSrc,mat.blendDst,mat.blendEquation=T.AddEquation]=blends[mode]
  mat.userData.blend=mode
}

// Generate coordinates in camera space as in material11.vsh.
function environment(mat,mode) {
  mat.userData.envi=mode
  mat.customProgramCacheKey=()=>'werk-envi-'+mode
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec3 werkDir=normalize(normalMatrix*normal);
      ${mode===2?'werkDir=reflect(normalize((modelViewMatrix*vec4(position,1.)).xyz),werkDir);':''}
      vMapUv=(mapTransform*vec3(.5+vec2(.5,-.5)*werkDir.xy,1.)).xy;
    `)
    if(mat.alphaMap) shader.fragmentShader=shader.fragmentShader.replace('#include <alphamap_fragment>',`
      diffuseColor.rgb*=texture2D(alphaMap,vAlphaMapUv).a;
    `)
  }
}

// Material 2.0 has fixed slots instead of user-selected combiner steps.
// Translate the shared passes for rendering only. Preserve the 38 original
// words, seven links and optional stacked bitmap inputs in the document.
function preview20(op,stores) {
  const u=new Uint32Array(64),f=new Float32Array(u.buffer),flags=op.u[0]
  const bitmaps=materialInputs(op,stores)
  ;[8,9,10,11,16,17,18].forEach((word,slot)=>{
    const settings=op.u[word]
    const filter=[0,1,5,2,3][settings&7]??2
    u[slot<4?4+slot:52+slot]=(settings&0xfff8)|filter
    f[slot<4?24+slot:56+slot]=op.f[word+4]
  })
  u[9]=0x10
  u[28]=0xffffffff
  u[11]=0x40
  for(const [slot,word] of [[1,12],[2,17]])
    u[word]=([4,5,6,2,8][op.u[8+slot]>>16&15]??4)<<4
  u.set(op.u.subarray(24,38),34)
  u[48]=10|(flags&16?4:0)|(flags&1?512:0)|(flags&128?8192:0)|
    (bitmaps[3]?1024:0)|(bitmaps[6]?16:0)|(op.u[18]&65536?0:256)
  f[51]=op.f[3]
  u[52]=op.u[1]
  return {code:0xd0,u,f,bitmaps,links:op.links,alphaSource:7,specular:op.u[2],intensity:flags&64?2:1}
}

export function surfaces(doc,report,legacy=false,shadows=null,lamps=null,size=128,renderViewport,byteColor=false) {
  const stores=doc.library?new Map([...doc.library.names,...doc.names]):doc.names
  // A null preview size keeps a material's maps at the authored resolution.
  const native=size===null
  size??=128
  const read = bitmapReader(doc,size,report,renderViewport)
  const readers=new Map([[size,read]])
  // Dots stores a density per 4096 pixels. Downscaling its source
  // before evaluation removes most of the individual dots.
  function colorResolution(source) {
    if(native) return Math.max(...bitmapSize(source,stores,size))
    if(!byteColor) return size
    for(let i=0;i<128&&source&&[1,2,3].includes(source.code);i++)
      source=source.store||source.inputs[0]||stores.get(source.links[0])
    if(source?.code!==0x28) return size
    const [w,h]=bitmapSize(source,stores,size)
    return w===h?w:size
  }
  const cache = new Map()
  function texture(data,width,repeat,space,flags=2) {
    const map=new T.DataTexture(data,width,width)
    const filter=flags&7
    map.wrapS=map.wrapT=flags&256?T.ClampToEdgeWrapping:T.RepeatWrapping
    map.magFilter=filter===0||filter===4?T.NearestFilter:T.LinearFilter
    map.minFilter=[T.NearestFilter,T.LinearFilter,T.LinearMipmapLinearFilter,T.LinearMipmapLinearFilter,
      T.NearestMipmapNearestFilter,T.LinearMipmapNearestFilter][filter]??T.LinearFilter
    map.generateMipmaps=filter>=2
    if(filter===3) map.anisotropy=4
    map.repeat.setScalar(repeat)
    map.colorSpace=space
    map.needsUpdate=true
    return map
  }
  const textures=new Map()
  function readTexture(source,settings) {
    const flags=(settings&256)|([0,1,5,2,3][settings&7]??0)
    const key=source.id+'@'+flags
    if(!textures.has(key)) textures.set(key,texture(read(source),size,1,T.NoColorSpace,flags))
    return textures.get(key)
  }
  // Material accepts a preceding material. Add Material concatenates the
  // passes from every overlapping input in the page's left-to-right order.
  const passCache=new Map()
  function passes(key) {
    if(passCache.has(key)) return passCache.get(key)
    const result=[],path=new Set()
    let visits=0
    function visit(op) {
      if(!op||path.has(op)) return
      if(path.size>=128||++visits>4096) throw Error('Excessive material graph')
      path.add(op)
      if(op.code===1) visit(op.store||stores.get(op.links[0])||op.inputs[0])
      else if(op.code===0xd1) op.inputs.forEach(visit)
      else if(op.code===0xd0||op.code===0xd3) {
        if(op.code===0xd0) visit(op.inputs[0])
        result.push(surface(op))
      } else if(op.code===2||op.code===3) visit(op.inputs[0])
      path.delete(op)
    }
    visit(typeof key==='object'?key:stores.get(key))
    if(!result.length) result.push(surface(null,key))
    passCache.set(key,result)
    return result
  }
  const captures=new Map(),bindings=new Map(),overlays=new Map()
  function capture(name,map) {
    captures.set(name,map)
    for(const mat of bindings.get(name)||[]) mat.map=map
  }
  function layer(name,context) {
    const op=stores.get(name)
    if(op?.code!==0xd0||!op.program.length||!context.vars) return passes(name)[0]
    // A Layer2D executes its linked material inside the event. Keep a
    // neutral texture for the constant-colour multiplier.
    if(!overlays.has(op)) {
      const u=op.u.slice()
      u[28]=0xffffffff
      overlays.set(op,surface({...op,u}))
    }
    const mat=overlays.get(op)
    const f=animate(op,context.vars,doc.splines,context.curve)
    const u=new Uint32Array(f.buffer,f.byteOffset,f.length),color=u[28]
    mat.color.setRGB((color>>16&255)/255,(color>>8&255)/255,(color&255)/255)
    if(mat.userData.detail) setTransforms(mat,op,f)
    mat.opacity=(u[23]&15)===8?(color>>>24)/255:1
    return mat
  }
  function update(name,context) {
    const op=stores.get(name)
    if(!op?.program?.length||op.code!==0xd0) return
    const f=animate(op,context.vars,doc.splines,context.curve)
    const color=new Uint32Array(f.buffer,f.byteOffset,f.length)[28]
    for(const mat of passes(name)) {
      setTransforms(mat,op,f)
      if(mat.userData.detail) mat.color.setHex(color&0xffffff,T.LinearSRGBColorSpace)
    }
  }
  function setTransforms(mat,op,f) {
    const m=srt(f,34).elements
    for(const [map,word] of [[mat.map,4],[mat.userData.detail,5],[mat.normalMap,56]]) {
      if(!map||(op.u[word]&0x3000)!==0x2000||word===4&&op.links[1]&&!mat.userData.detail) continue
      map.matrixAutoUpdate=false
      map.matrix.set(m[0],m[4],m[12],m[1],m[5],m[13],0,0,1)
    }
  }
  return Object.assign(key=>passes(key)[0],{passes,pages:read.pages,capture,layer,update,byteColor})
  function surface(op,key=op) {
    if(cache.has(key)) return cache.get(key)
    if(op?.code===0xd3&&byteColor) {
      const mat=material20(op,stores,readTexture,shadows?.uniforms)
      cache.set(key,mat)
      return mat
    }
    if(op?.code===0xd3) op=preview20(op,stores)
    const dynamic=byteColor&&op?.code===0xd0&&op.program?.length&&op.u[9]===16&&op.u[11]===64&&
      [32,48,64].includes(op.u[12])&&stores.has(op.links[0])&&stores.has(op.links[1])
    const source=stores.get(op?.links?.[0]),width=colorResolution(source)
    if(!readers.has(width)) readers.set(width,bitmapReader(doc,width,report,renderViewport))
    const size=width,read=readers.get(width)
    const tex=dynamic?{data:read(source),width,repeat:1,flags:op.u[4]}:
      op?.code===0xd0&&materialMap(op,stores,read,width,byteColor&&!op.links[1])
    const werk=(legacy||byteColor)&&op?.code===0xd0
    const flags=op?.u[48]||0
    const multi=!!(flags&0x1e)
    const glow = !tex&&!legacy&&typeof key==='string'&&key.includes('glow')?1.5:0
    const color = new T.Color(glow?0xffbb79:tex?0xffffff:0x87909c)
    const mat = new T.MeshPhongMaterial({color,side:T.DoubleSide,shininess:24,specular:0x262320,
      emissive:color,emissiveIntensity:glow})
    const rt=tex&&op.links.find(name=>stores.get(name)?.code===0x26)
    if(tex) {
      mat.map=texture(tex.data,tex.width,tex.repeat,byteColor||werk&&multi?T.NoColorSpace:T.SRGBColorSpace,tex.flags)
      if(rt) {
        if(!bindings.has(rt)) bindings.set(rt,new Set())
        bindings.get(rt).add(mat)
        mat.map=captures.get(rt)||mat.map
      }
      mat.userData.renderPass=op.u[49]
      if(!multi) {
        const base=op.u[0]
        const unlit=new T.MeshBasicMaterial({map:mat.map,toneMapped:false,fog:!!(base&64),
          side:base&2?T.DoubleSide:base&4?T.BackSide:T.FrontSide,
          depthWrite:!!(base&256),depthFunc:base&512?T.LessEqualDepth:T.AlwaysDepth,
          alphaTest:base&1?129/255:0})
        unlit.userData.renderPass=op.u[49]
        unlit.userData.vertexMode=op.u[19]>>4&15
        blend(unlit,base>>12&15)
        // A multiply pass can shade a coplanar surface with a different
        // triangulation or instance transform. Allow for depth rounding
        // without moving the depth written by the underlying geometry.
        if((base&0x300)===0x200 && [3,4].includes(unlit.userData.blend)) {
          unlit.polygonOffset=true
          unlit.polygonOffsetUnits=-2
        }
        // A blended depth writer can sit between two opaque Werk passes.
        // Keep custom blending but prevent Three from moving it past all
        // opaque geometry (e.g. the mask for a recessed window).
        if(byteColor&&doc.version>=14&&unlit.blending===T.CustomBlending) unlit.transparent=false
        if(tex.envi) environment(unlit,tex.envi)
        if(rt) bindings.get(rt).add(unlit)
        // A render target changes after material creation. Sample it at
        // draw time in the same top-down UV space as the bitmap inputs.
        if(dynamic||byteColor&&rt&&rt===op.links[0]) {
          const second=stores.get(op.links[1]),mode=second?op.u[12]>>4&15:0
          const sign={2:'+',3:'-',4:'*'}[mode]
          if(sign) {
            unlit.userData.detail=texture(read(second),size,1,T.NoColorSpace,op.u[5])
            unlit.userData.combine=mode
            setTransforms(unlit,op,op.f)
          }
          if((op.u[9]>>4&15)===1&&(op.u[11]>>4&15)===4)
            unlit.color.setHex(op.u[28]&0xffffff,T.LinearSRGBColorSpace)
          unlit.customProgramCacheKey=()=>'werk-maps-'+!!rt+'-'+mode
          unlit.onBeforeCompile=shader=>{
            shader.uniforms.detail={value:unlit.userData.detail}
            shader.uniforms.detailMatrix={value:unlit.userData.detail?.matrix||new T.Matrix3()}
            shader.vertexShader='uniform mat3 detailMatrix; varying vec2 detailUV;\n'+shader.vertexShader.replace(
              '#include <uv_vertex>','#include <uv_vertex>\n detailUV=(detailMatrix*vec3(uv,1.)).xy;')
            shader.fragmentShader='uniform sampler2D detail; varying vec2 detailUV;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
              diffuseColor*=texture2D(map,${rt?'vec2(vMapUv.x,1.-vMapUv.y)':'vMapUv'});
              ${sign?'diffuseColor.rgb=clamp(diffuseColor.rgb'+sign+'texture2D(detail,detailUV).rgb,0.,1.);':''}
            `)
          }
        }
        cache.set(key,unlit)
        return unlit
      }
      if(!legacy&&!(op.u[0]&2)) mat.side=T.FrontSide
      if(flags&0x400) mat.alphaTest=129/255
      mat.specular.setScalar(flags&0x200?(op.u[52]>>>24)/255:0)
      if(op.specular!==undefined&&(flags&512)) mat.specular.setHex(op.specular&0xffffff)
      mat.shininess=Math.max(1,op.f[51]||32)
      mat.userData.castShadow=!!(flags&4)
      const envi=(flags&16)&&(op.bitmaps?.[6]||stores.get(op.links[6]))
      if(envi) {
        const scale=(op.u[58]&0x3000)===0x1000?op.f[62]:1
        const map=texture(read(envi),size,scale,T.SRGBColorSpace,op.u[58])
        const pass=new T.MeshBasicMaterial({map,side:mat.side,depthWrite:false,depthFunc:T.EqualDepth,
          toneMapped:false,fog:false,transparent:true,forceSinglePass:true})
        pass.userData.renderPass=op.u[49]
        if(!(flags&0x8000)) blend(pass,2)
        if((flags&0x4000)&&stores.has(op.links[0])) {
          const scale=(op.u[4]&0x3000)===0x1000?op.f[24]:1
          pass.alphaMap=texture(read(stores.get(op.links[0])),size,scale,T.NoColorSpace,op.u[4])
        }
        environment(pass,flags&256?1:2)
        mat.enviPass=pass
      }
      const normal=op.bitmaps?.[4]||stores.get(op.links[4]),detail=op.bitmaps?.[5]
      if(normal||detail) {
        const index=normal?56:57
        const scale=(op.u[index]&0x3000)===0x1000?op.f[index+4]:1
        let pixels=read(normal||detail)
        if(normal&&detail) {
          const other=read(detail),ratio=(op.u[57]&0x3000)===0x1000?op.f[61]/(scale||1):1
          pixels=pixels.slice()
          for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
            const i=4*(y*size+x),j=4*((Math.floor(y*ratio)&(size-1))*size+(Math.floor(x*ratio)&(size-1)))
            for(let c=0;c<3;c++) pixels[i+c]=(pixels[i+c]+other[j+c])/2
          }
        }
        // Bitmap_Normals writes X,Y,Z in memory order (B,G,R). WebGL
        // normal maps sample X,Y,Z from R,G,B. Leave the bitmap unchanged.
        const xyz=pixels.slice()
        for(let i=0;i<xyz.length;i+=4) {
          xyz[i]=pixels[i+2]
          xyz[i+2]=pixels[i]
        }
        mat.normalMap=texture(xyz,size,scale,T.NoColorSpace,op.u[index])
        mat.normalScale.set(.65,.65)
        if((flags&0x2200)===0x2200) {
          // Werk stores specular strength in the bump texture's alpha.
          const spec=pixels.slice()
          for(let i=0;i<spec.length;i+=4) spec[i]=spec[i+3]
          mat.specularMap=texture(spec,size,scale,T.NoColorSpace,op.u[index])
        }
      }
      if(glow) mat.emissiveMap=mat.map
    }
    if(!legacy && !byteColor && tex) {
      if(flags&2) {
        mat.color.setHex(op.u[52]&0xffffff).multiplyScalar(op.intensity||1)
        mat.emissive.setHex(op.u[53]&0xffffff)
        mat.emissiveIntensity=1
        mat.emissiveMap=mat.map
      } else {
        const plain=new T.MeshBasicMaterial({map:mat.map,side:mat.side,alphaTest:mat.alphaTest,toneMapped:false})
        plain.userData=mat.userData
        plain.enviPass=mat.enviPass
        if(rt) bindings.get(rt).add(plain)
        cache.set(key,plain)
        return plain
      }
    }
    if(werk) {
      const lit=!!(flags&2)&&!(flags&0x8000)
      legacyMaterial(mat,colorBytes(op.u[53]),lit,colorBytes(op.u[52]),true,shadows?.uniforms,lamps?.positions,byteColor,!byteColor||!!(flags&8))
    }
    cache.set(key,mat)
    return mat
  }
}

// Engine::Paint combines the mesh's MatLink offset with the material
// pass. Material 2.0 completes lighting before ordinary draws in that pass.
function order(mat,pass=0) {
  return (((mat.userData.renderPass||0)+pass)&255)*2+(mat.userData.werk20?0:1)
}

// Batch by material and spatial cell so that distant rooms can be culled.
function batches(items,material,shared=false) {
  const group = new T.Group(), sets = new Map()
  // EngMesh::PrepareJob submits one shadow job for the entire mesh,
  // on its first shadow material's pass, including faces drawn later.
  let shadowPass
  if(shared) {
    for(const item of items) if(item.geo&&!item.deform) {
      const caster=material.passes(item.material).find(mat=>mat.userData.castShadow)
      if(caster) {shadowPass=order(caster,item.pass)>>1;break}
    }
    // Keep the procedural mesh once, with one matrix per placement. This
    // matters for city scenes with hundreds of copies of the same facade.
    const copies=new Map(),single=[]
    for(const item of items) if(item.geo&&!item.deform) {
      const key=item.geo.id+'@'+(item.material?.id??item.material)+'@'+(item.pass||0)+'@'+item.shadow
      if(!copies.has(key)) copies.set(key,[])
      copies.get(key).push(item)
    }
    for(const parts of copies.values()) {
      if(parts.length<3) {single.push(...parts);continue}
      const {geo,material:key}=parts[0]
      for(const mat of material.passes(key)) for(const pass of [mat,mat.enviPass]) if(pass) {
        const obj=new T.InstancedMesh(geo,pass,parts.length)
        obj.renderOrder=order(pass,parts[0].pass)
        obj.castShadow=parts[0].shadow!==false&&!!pass.userData.castShadow
        if(obj.castShadow) obj.userData.shadowPass=shadowPass
        parts.forEach(({m},i)=>obj.setMatrixAt(i,m))
        group.add(obj)
      }
    }
    items=single
  }
  for (const {geo,m,material:key,shadow,pass=0} of items) if(geo) for(const mat of material.passes(key)) {
    const cell = place(m).divideScalar(24).floor().toArray().join()
    const colors=!!geo.attributes.color
    const id = [mat.id,pass,!!geo.index,cell,Object.keys(geo.attributes).sort().join(),shadow].join('@')
    if (!sets.has(id)) {
      const surface=colors?Object.assign(mat.clone(),{vertexColors:true}):mat
      // three.js does not copy shader callbacks when cloning a material.
      surface.onBeforeRender=mat.onBeforeRender
      surface.onBeforeCompile=mat.onBeforeCompile
      surface.customProgramCacheKey=mat.customProgramCacheKey
      surface.enviPass=mat.enviPass
      sets.set(id,{mat:surface,parts:[],shadow,pass})
    }
    const part=geo.clone().applyMatrix4(m)
    if(colors&&!mat.userData.legacyLighting) {
      // Ordinary Phong previews use a multiplicative vertex tint.
      const data=part.attributes.color.array
      for(let i=0;i<data.length;i++) data[i]+=1
    }
    sets.get(id).parts.push(part)
  }
  for(const {mat,parts,shadow,pass} of sets.values()) {
    // Sorting needs separate transparent meshes. Shadow adjacency must
    // also stay local to each solid. Welding two buildings along a common
    // edge can open their stencil volumes and darken unrelated surfaces.
    const separate=mat.transparent||parts.length===1||shared&&shadow!==false&&mat.userData.castShadow
    const geometries=separate?parts:[mergeGeometries(parts)]
    for(const geo of geometries) if(geo) {
      const mesh=new T.Mesh(geo,mat)
      mesh.renderOrder=order(mat,pass)
      mesh.castShadow=shadow!==false&&!!mat.userData.castShadow
      if(mesh.castShadow&&shared) mesh.userData.shadowPass=shadowPass
      mesh.receiveShadow=true
      group.add(mesh)
      if(mat.enviPass) group.add(Object.assign(new T.Mesh(geo,mat.enviPass),{renderOrder:mesh.renderOrder}))
    }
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
    const {box}=portal
    if(!frustum.intersectsBox(box)) continue
    if(portal.item.portal.animations && game.nodes.find(n=>n.item===portal.item)?.aperture<.02) continue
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

export function viewport(canvas,onFrame,musicTime=()=>null,onError) {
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
  let scene, world, level, game, lights, pool, actors, torch, rim
  let sectorGroups,showVolumes=false
  const overlay=document.createElement('canvas')
  overlay.style.cssText='position:absolute;inset:0;pointer-events:none;display:none'
  canvas.after(overlay)
  function drawVolumes(view) {
    const width=canvas.clientWidth,height=canvas.clientHeight
    if(overlay.width!==width||overlay.height!==height) {overlay.width=width;overlay.height=height}
    const ctx=overlay.getContext('2d')
    ctx.clearRect(0,0,width,height)
    const [x,y,right,bottom]=view?.window||[0,0,1,1]
    const w=(right-x)*width,h=(bottom-y)*height
    ctx.save()
    ctx.translate(x*width,y*height)
    ctx.beginPath()
    ctx.rect(0,0,w,h)
    ctx.clip()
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
    ctx.restore()
  }
  let stageNodes,collectibles,drawEffects,templates,material,post,layers=[],fonts,legacy,shadows,lamps,introMaterial
  function instance(items) {
    if(!templates.has(items)) templates.set(items,batches(items,material,!!level.sequence))
    return templates.get(items).clone()
  }
  function makeGroups(nodes,parent) {
    // Exec_Scene_Particles flag 0x100 submits the visible matrices
    // together. Keep one instance buffer per child mesh and material.
    const particles=new Map()
    const groups=nodes.map(({item},i)=>{
      if(level.sequence&&item.control?.code===0xc5&&(item.control.u[0]&256)&&
        item.children.every(part=>part.geo&&!part.deform)) {
        if(!particles.has(item.children)) particles.set(item.children,[])
        particles.get(item.children).push(i)
        return null
      }
      if(item.print) {
        const font=fonts(item.control.links[0])
        if(!font) return null
        const obj=new T.Mesh(new T.BufferGeometry(),font.material)
        obj.matrixAutoUpdate=false
        obj.userData.pages=font.pages
        obj.renderOrder=order(font.material)
        parent.add(obj)
        return obj
      }
      if(!item.children?.some(i=>i.geo)) return null
      const obj=instance(item.children)
      parent.add(obj)
      obj.matrixAutoUpdate=false
      return obj
    })
    groups.particles=[]
    for(const [children,indices] of particles) for(const part of children)
      for(const mat of material.passes(part.material)) {
        const mesh=new T.InstancedMesh(part.geo,mat,indices.length)
        mesh.renderOrder=order(mat,part.pass)
        mesh.frustumCulled=false
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        parent.add(mesh)
        groups.particles.push({mesh,indices,local:part.m})
      }
    return groups
  }
  function sync(nodes,groups,eye=camera) {
    for(const {mesh,indices,local} of groups.particles||[]) {
      const matrix=new T.Matrix4()
      mesh.count=0
      for(const i of indices) if(nodes[i].visible)
        mesh.setMatrixAt(mesh.count++,matrix.multiplyMatrices(nodes[i].m,local))
      mesh.instanceMatrix.needsUpdate=true
    }
    groups.forEach((obj,i)=>{
      if(!obj) return
      obj.visible=nodes[i].visible
      obj.matrix.copy(nodes[i].m)
      if(obj.visible&&nodes[i].item.print) {
        const node=nodes[i],f=node.print,flags=new Uint32Array(f.buffer,f.byteOffset,1)[0]
        const letters=obj.userData.pages[flags>>4&7]
        if(!letters) {obj.visible=false;return}
        const lines=formatPrint(node.item.control.text[0],game)
        const key=JSON.stringify([flags,...f.subarray(1),lines])
        if(key!==obj.userData.key) {
          obj.geometry.dispose()
          obj.geometry=printGeometry(lines,letters,flags,f)
          obj.userData.key=key
        }
        // Normalised mode uses the top left of the viewport as (-1,+1).
        if(flags&4) {
          eye.updateMatrixWorld()
          obj.parent.updateWorldMatrix(true,false)
          const p=eye.projectionMatrix.elements,d=eye.near*2
          obj.matrix.copy(obj.parent.matrixWorld).invert().multiply(eye.matrixWorld)
            .multiply(new T.Matrix4().makeScale(d/p[0],d/p[5],-1)
              .setPosition((p[8]-1)*d/p[0],(p[9]+1)*d/p[5],-d))
        }
      }
      obj.matrixWorldNeedsUpdate=true
    })
  }
  let freeCamera=false,playing=false, clock=0, paused=false, last=0, dirty=true, bitmap=false
  let sequence,intro,previousFrame=-1,stages=new Map()
  function clearShot() {
    if(intro?.scene) disposeScene(intro.scene)
    if(intro?.demo) {
      intro.demo.post?.dispose()
      for(const stage of stages.values()) {dropStage(stage);disposeScene(stage.scene)}
      stages.clear()
      intro.demo=null
    }
  }
  function endIntro() {
    clearShot()
    intro=null
  }
  function disposeScene(scene) {
    const assets = new Set()
    scene.traverse(obj=>{
      if(obj.shadow) assets.add(obj.shadow)
      if(obj.geometry) assets.add(obj.geometry)
      if(obj.material) {
        assets.add(obj.material)
        if(obj.material.map) assets.add(obj.material.map)
        if(obj.material.userData.detail) assets.add(obj.material.userData.detail)
        if(obj.material.specularMap) assets.add(obj.material.specularMap)
        if(obj.material.alphaMap) assets.add(obj.material.alphaMap)
        if(obj.material.normalMap) assets.add(obj.material.normalMap)
      }
    })
    for(const a of assets) a.dispose()
  }
  function dropStage(stage) {
    // Materials and textures are shared by all shots of the document.
    stage.scene.traverse(obj=>{
      shadows?.release(obj)
      if(obj.isInstancedMesh) obj.dispose()
      obj.geometry?.dispose()
    })
  }
  function clear() {
    for(const stage of stages.values()) {dropStage(stage);disposeScene(stage.scene)}
    stages.clear()
    previousFrame=-1
    endIntro()
    if (!scene) return
    post?.dispose()
    shadows?.dispose()
    for(const layer of layers) disposeScene(layer.scene)
    disposeScene(scene)
    keys.clear()
  }
  function show(doc,result,preview) {
    clear()
    level=result
    sectorGroups=new Map()
    sequence=result.campaign&&!doc.custom&&introSequence(doc)
    legacy=!doc.custom&&(level.campaign||level.items.some(i=>i.slot))
    const vp=level.viewport?.code===0xf0&&level.authoredView?level.viewport:null
    post=null
    if(!gl) level.skipped.add('Canvas 2D uses simplified lighting and omits postprocessing and particle effects')
    scene=new T.Scene()
    scene.background=new T.Color(0x111720)
    scene.fog=vp?new T.Fog(0,16,4096):new T.FogExp2(0x111720,.019)
    world=new T.Group()
    world.scale.z=-1
    scene.add(world)
    actors=[]; lights=[]; pool=[]
    bitmap=!!preview
    shadows=gl&&(legacy||level.sequence&&!doc.custom&&doc.version>=14)?shadowRenderer(renderer):null
    lamps=gl&&legacy?lampPositions(level.items,doc.names):null
    const renderViewport=gl?(op,n)=>renderBitmap(doc,op,n):undefined
    // Both generations of the demo renderer blend in byte RGB.
    const byteColor=!!(gl&&level.sequence&&!doc.custom)
    material=surfaces(doc,result.skipped,legacy,shadows,lamps,byteColor?256:128,renderViewport,byteColor)
    post=gl&&(level.sequence||level.post||vp?compositor(renderer,level,material):legacy?lampGlow(renderer):null)
    introMaterial=sequence&&surfaces(doc,result.skipped)
    templates=new WeakMap()
    game=createGame(level,result.spawns[0]||{position:new V(),yaw:0})
    // A Print consumes the first material pass at the font bitmap's own
    // resolution. A reduced preview tile would destroy the small glyphs.
    const stores=doc.library?new Map([...doc.library.names,...doc.names]):doc.names
    const fontSurfaces=new Map()
    fonts=name=>{
      let op=stores.get(name)
      for(let i=0;op&&i<128&&op.code!==0xd0&&op.code!==0xd3;i++)
        op=op.store||op.inputs[0]||stores.get(op.links[0])
      if(!op||![0xd0,0xd3].includes(op.code)) {result.skipped.add('Print material '+name);return}
      const size=Math.max(...bitmapSize(stores.get(op.links[0]),stores,128))
      if(!fontSurfaces.has(size)) fontSurfaces.set(size,surfaces(doc,result.skipped,false,null,null,size,undefined,byteColor))
      const surface=fontSurfaces.get(size)
      return {material:surface(name),pages:surface.pages}
    }
    stageNodes=makeGroups(game.nodes,world)
    layers=(level.layers||[]).map(({items,viewport},i)=>{
      const scene=new T.Scene(),world=batches(items,material)
      world.scale.z=-1
      scene.add(world)
      return {scene,viewport,groups:makeGroups(game.layers[i],world),eye:new T.PerspectiveCamera()}
    })
    collectibles=[]
    for(const [index,z] of game.zones.entries()) if(z.item.visual) {
      const obj=instance(z.item.visual)
      zoneOrigin(z.box,obj.position)
      world.add(obj)
      collectibles.push({index,obj,groups:makeGroups(z.nodes,obj)})
    }
    drawEffects=effects(world,level,instance,makeGroups,sync)
    if([0xd0,0xd1,0xd3].includes(preview?.code)) {
      // Keep the checkerboard behind the sample as the camera orbits.
      const grid=new Uint8Array([58,68,80,255,115,128,143,255,115,128,143,255,58,68,80,255])
      const map=new T.DataTexture(grid,2,2)
      map.colorSpace=T.SRGBColorSpace
      map.wrapS=map.wrapT=T.RepeatWrapping
      map.repeat.setScalar(16)
      map.needsUpdate=true
      const backdrop=new T.Mesh(new T.SphereGeometry(3,48,32),
        new T.MeshBasicMaterial({map,side:T.BackSide,toneMapped:false,fog:false}))
      const sample=new T.SphereGeometry(.82,64,40)
      scene.add(backdrop)
      for(const mat of material.passes(preview)) {
        scene.add(Object.assign(new T.Mesh(sample,mat),{renderOrder:mat.userData.renderPass||0}))
        if(mat.enviPass) scene.add(Object.assign(new T.Mesh(sample,mat.enviPass),{renderOrder:mat.userData.renderPass||0}))
      }
    } else if(preview) {
      const data=bitmapReader(doc,256,result.skipped,renderViewport)(preview)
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

      }
    }
    if(!legacy&&!preview) game.nodes.forEach(({item},index)=>{
      if(item.animatedLight) lights.push({index,pos:new V()})
      for(const child of item.children||[]) if(child.light!==undefined)
        lights.push({index,child,pos:new V()})
    })
    const castShadows=!!(vp&&!(vp.u[1]&48)&&gl&&!legacy)
    if(gl) renderer.shadowMap.enabled=castShadows
    for(let i=0;i<Math.min(legacy?4:software?3:5,lights.length);i++) {
      const light=new T.PointLight()
      if(castShadows) {
        light.castShadow=true
        light.shadow.mapSize.set(256,256)
        light.shadow.camera.near=.05
        light.shadow.normalBias=.015
      }
      pool.push(light)
      scene.add(light)
    }
    torch=new T.PointLight(0xffe2c4,6,15,1)
    rim=new T.DirectionalLight(0xfff2dc,1.8)
    rim.position.set(3,8,4)
    scene.add(torch)
    if(!legacy) scene.add(rim,new T.HemisphereLight(0xc7ddff,0xb07a6b,doc.custom?1.15:.95))
    if(vp&&(vp.u[1]&48)) {
      scene.traverse(obj=>{
        const mat=obj.material
        if(!mat?.isMeshPhongMaterial) return
        mat.specular.setScalar(0)
        if((vp.u[1]&48)===16) mat.normalScale.set(0,0)
      })
    }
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
    camera.scale.setScalar(1)
    freeCamera=false
    orbit.enabled=!level.authoredView
    if(level.authoredView) {
      applyCamera(camera,demoCamera(level,game))
      dirty=true
      return
    }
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
  function setFreeCamera(value) {
    if(!level.authoredView||playing||intro) return
    freeCamera=value
    orbit.enabled=value
    if(value) {
      const forward=camera.getWorldDirection(new V())
      const distance=-camera.position.dot(forward)
      orbit.target.copy(camera.position).addScaledVector(forward,distance>.01?distance:5)
      orbit.update()
    }
    dirty=true
  }
  function captureCamera(op) {
    const node=game.nodes.find(n=>n.item.camera&&n.item.control===op)
    const parent=node?.item.m.clone()
    if(node?.parent) parent.premultiply(node.parent.m)
    return cameraPose(camera,parent)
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
  function drawIntro(time,dt) {
    const seconds=Math.max(0,time-(intro.start??time))/1000,beat=seconds*sequence.bpm/60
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
      if(data.sequence) {
        const materials=surfaces(sequence.doc,level.skipped,false,null,null,null,undefined,!!gl)
        intro.demo={level:data,material:materials,post:gl&&compositor(renderer,data,materials)}
        intro.shot=shot
      } else {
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
    }
    if(intro.demo) {
      const time=(beat-shot.start+shot.event.start)*60/sequence.bpm
      const triangles=renderSequence(intro.demo,time,dt)
      onFrame({game,playing:false,intro:{},clock:seconds,triangles,cpu:!gl})
      return
    }
    const {pose:f,text,opacity}=intro.frame(beat)
    camera.position.set(f[6],f[7],-f[8])
    camera.rotation.set(-tau*f[3],-tau*f[4],tau*f[5],'ZYX')
    camera.fov=90
    camera.far=2000
    camera.updateProjectionMatrix()
    renderer.render(intro.scene,camera)
    onFrame({game,playing:false,intro:{text,opacity},clock:seconds,triangles:renderer.info.render.triangles,cpu:!gl})
  }
  function buildStage(level,material) {
    const scene=new T.Scene(),world=batches(level.items,material,true)
    world.scale.z=-1
    scene.add(world)
    scene.background=new T.Color()
    scene.fog=new T.Fog(0,16,4096)
    const nodes=rig(level.items),groups=makeGroups(nodes,world)
    const lamps=[],moving=[]
    for(const node of nodes) if(node.item.chain) {
      node.line=chainLine(material(node.item.control.links[0]))
      node.line.mesh.renderOrder=order(node.line.mesh.material)
      world.add(node.line.mesh)
    }
    function inspect(items,parent) {
      for(const item of items) {
        if(item.light!==undefined) lamps.push({item,parent})
        if(item.deform) {
          const geo=item.geo.clone(),obj=new T.Mesh(geo,material(item.material))
          obj.frustumCulled=false
          obj.renderOrder=order(obj.material,item.pass)
          obj.matrixAutoUpdate=false
          world.add(obj)
          moving.push({obj,item,parent})
        }
      }
    }
    inspect(level.items)
    for(const node of nodes) {
      if(node.item.animatedLight) lamps.push({item:node.item,parent:node})
      inspect(node.item.children||[],node)
    }
    const ambient=new T.AmbientLight()
    const pool=Array.from({length:Math.min(lamps.length,material.byteColor?12:software?3:8)},()=>new T.PointLight())
    scene.add(ambient,...pool)
    const particles=level.systems.size||[...level.used].some(op=>op.code===0x63)
      ?effects(world,level,instance,makeGroups,sync,material):null
    const stage={scene,nodes,groups,ambient,lamps,pool,moving,particles,material,eye:new T.PerspectiveCamera()}
    if(shadows) stage.drawPasses=(view,target,flags)=>
      shadows.drawPasses(scene,view,pool,stage.sources,target,flags)
    return stage
  }
  function updateStage(stage,shot,node,state,dt,aspect,first) {
    const {scene,nodes,groups,ambient,pool,lamps,particles,eye,material}=stage
    pose(nodes,shot,state,dt,null,node.vars,node.curve)
    const frame=stage.frame=demoCamera(shot,{time:state.time,nodes},node)
    eye.aspect=aspect
    if(first) {
      applyCamera(camera,frame,freeCamera)
      eye.copy(camera)
    } else applyCamera(eye,frame)
    sync(nodes,groups,eye)
    scene.background.setHex(frame.color)
    if(frame.fog) {
      scene.fog.color.setHex(frame.fog.color)
      scene.fog.near=frame.fog.near
      scene.fog.far=Math.max(frame.fog.far,frame.fog.near+.001)
    }
    ambient.color.setRGB(0,0,0)
    let lit=false
    stage.filters=[]
    const markers=[]
    for(const n of nodes) {
      if(n.visible&&n.item.marker) markers[n.item.control.u[0]]=n.m
      if(n.line) {
        n.line.mesh.visible=n.visible
        if(n.visible) n.line.update(n.chain,markers,eye,state.time)
      }
    }
    for(const n of nodes) if(n.visible) {
      if(n.item.materialLink) material.update(n.item.materialLink,n)
      if(n.ambient!==undefined) {
        const space=material.byteColor?T.LinearSRGBColorSpace:T.SRGBColorSpace
        ambient.color.add(new T.Color().setHex(n.ambient&0xffffff,space))
        lit=true
      }
      if(n.filter) stage.filters.push(n.filter)
    }
    stage.filters.sort((a,b)=>a.u[0]-b.u[0])
    if(!lit) ambient.color.setScalar(lamps.length ? .23 : 1)
    const sources=[]
    for(const {item,parent} of lamps) {
      if(parent&&!parent.visible) continue
      const p=item.animatedLight?parent:item
      const pos=item.animatedLight?place(parent.m):place(item.m)
      if(parent&&!item.animatedLight) pos.applyMatrix4(parent.m)
      pos.z*=-1
      sources.push({p,pos,distance:pos.distanceToSquared(eye.position)})
    }
    sources.sort((a,b)=>a.distance-b.distance)
    stage.sources=sources.map(s=>s.p)
    pool.forEach((light,i)=>{
      const source=sources[i]
      if(!source) {light.intensity=0;return}
      const {p,pos}=source
      light.position.copy(pos)
      light.color.setHex(p.light,material.byteColor?T.LinearSRGBColorSpace:T.SRGBColorSpace)
      light.intensity=p.power*Math.PI
      light.distance=p.range||1e15
      light.decay=0
    })
    for(const {obj,item,parent} of stage.moving) {
      obj.visible=!parent||parent.visible
      if(!obj.visible) continue
      obj.matrix.copy(item.m)
      if(parent) obj.matrix.premultiply(parent.m)
      obj.matrixWorldNeedsUpdate=true
      const geo=obj.geometry
      item.deform((parent?.vars||node.vars)[0][0],geo.attributes.position)
      geo.attributes.position.needsUpdate=true
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
    }
    if(particles) particles({...state,nodes},false,dt,eye)
  }
  // Bitmap_Render evaluates its viewport once with a fresh environment
  // at time zero. Read back top to bottom like the other bitmap operators.
  function renderBitmap(doc,op,n) {
    if(op?.code!==0xf0) return
    const shot=compile(doc,op,true)
    for(const reason of shot.skipped) level.skipped.add(reason)
    const stage=buildStage(shot,material),saved=renderer.getRenderTarget()
    const target=new T.WebGLRenderTarget(n,n,{colorSpace:material.byteColor?T.NoColorSpace:T.SRGBColorSpace})
    try {
      const state={time:0,switches:new Int32Array(256)}
      updateStage(stage,shot,{vars:[[0,0,0,0]]},state,0,1,false)
      renderer.setRenderTarget(target)
      renderer.render(stage.scene,stage.eye)
      const row=n*4,raw=new Uint8Array(n*row),pixels=new Uint8ClampedArray(raw.length)
      renderer.readRenderTargetPixels(target,0,0,n,n,raw)
      for(let i=0;i<n;i++) pixels.set(raw.subarray(i*row,(i+1)*row),(n-i-1)*row)
      return pixels
    } finally {
      renderer.setRenderTarget(saved)
      target.dispose()
      dropStage(stage)
    }
  }
  function renderSequence({level,material,post},clock,dt,previous=clock) {
    const program=level.sequence.frame(clock,gl?previous:clock)
    const next=new Map()
    let triangles=0,first=true
    for(const node of program.instances) {
      const shot=node.scene,key=node.op.id+'@'+level.timeline.indexOf(node.event)
      const stage=node.stage=stages.get(key)||buildStage(shot,material)
      next.set(key,stage)
      const replay=node.time!==clock
      updateStage(stage,shot,node,replay||intro?{...game,time:node.time}:game,dt,camera.aspect,first&&!replay&&!intro)
      const {scene,eye,frame}=stage
      if(!gl) {
        renderer.render(scene,eye,frame,!first)
        triangles+=renderer.info.render.triangles
      }
      if(!replay) first=false
    }
    for(const [key,stage] of stages) if(!next.has(key)) dropStage(stage)
    stages=next
    if(gl) triangles=post.draw(null,null,clock,null,program)
    else if(first) {scene.background.setHex(0);renderer.render(scene,camera)}
    return triangles
  }
  function drawSequence(dt) {
    const triangles=renderSequence({level,material,post},clock,dt,previousFrame)
    previousFrame=clock
    onFrame({game,playing:false,clock,triangles,cpu:!gl,freeCamera})
  }
  function draw(time) {
    const dt=Math.min(.15,(time-last)/1000)
    last=time
    overlay.style.display=showVolumes&&!intro&&!bitmap?'block':'none'
    if(intro) {
      drawIntro(time,dt)
      // Building the first meshes and images can take several seconds.
      // Start the clock only once the first frame has been submitted.
      if(intro) intro.start??=performance.now()
      return
    }
    if(!scene || (!dirty && !playing && (paused || !(level.previewTime||stageNodes.length+collectibles.length||level.items.some(i=>i.emitter))))) return
    dirty=false
    if(!paused) clock+=dt
    if(level.sequence) {
      const audio=paused?null:musicTime(),duration=level.sequence.duration
      if(audio!==null) clock=duration?Math.min(audio,duration-.00001):audio
      else if(duration&&clock>=duration) clock=paused?duration-.00001:clock%duration
      game.time=clock
      try {return drawSequence(paused?0:dt)}
      catch(error) {
        if(!onError) throw error
        paused=true
        onError(error)
        return
      }
    }
    if(playing) {
      tick(game,level,keys,dt)
      camera.position.copy(flip(game.player))
      camera.lookAt(camera.position.clone().add(flip(direction(game))))
    } else {
      game.time=clock
      updateScripts(level,game,paused?0:dt)
    }
    game.fps=dt?1/dt:0
    const view=level.authoredView&&!playing?demoCamera(level,game):null
    if(view) {
      applyCamera(camera,view,freeCamera)
      scene.background.setHex(view.color)
      if(view.fog) {
        scene.fog.color.setHex(view.fog.color)
        scene.fog.near=view.fog.near
        scene.fog.far=Math.max(view.fog.far,view.fog.near+.0001)
      }
    } else {
      camera.far=playing?85:2000
      camera.updateProjectionMatrix()
    }
    sync(game.nodes,stageNodes)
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
    const eye=camera.position
    if(sectorGroups.size) {
      const visible=playing?visibleSectors(level,game,camera):null
      for(const [name,group] of sectorGroups) group.visible=!visible||visible.has(name)
    }
    if(legacy) {
      updateLights(lights,pool,camera)
      lamps?.update(camera)
    } else {
      for(const lamp of lights) if(lamp.index!==undefined) {
        const node=game.nodes[lamp.index],source=lamp.child||node
        lamp.power=node.visible?source.power:0
        lamp.range=source.range||0
        lamp.light=source.light||0
        const matrix=lamp.child?new T.Matrix4().multiplyMatrices(node.m,lamp.child.m):node.m
        lamp.pos.copy(flip(place(matrix)))
      }
      const distance=p=>p.power?p.pos.distanceToSquared(eye):Infinity
      lights.sort((a,b)=>distance(a)-distance(b))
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
    if(scene.fog.isFogExp2) scene.fog.density=legacy?.004:playing?.022:.002
    if(shadows) {
      // Keep the extruded caps inside the far plane for depth-fail stencil.
      camera.projectionMatrix.elements[10]=-1
      camera.projectionMatrix.elements[14]=-2*camera.near
      shadows.draw(scene,camera,pool,lights)
      camera.updateProjectionMatrix()
    }
    if(!post) {
      if(gl) renderer.render(scene,camera)
      else renderer.render(scene,camera,view)
    }
    let triangles=post?post.draw(scene,camera,game.time,view):renderer.info.render.triangles
    if(!level.campaign||playing) for(const [i,layer] of layers.entries()) {
      const {scene,viewport,eye,groups}=layer,nodes=game.layers[i]
      const frame=demoCamera({viewport,bpm:level.bpm,splines:level.splines},{time:game.time,nodes})
      eye.aspect=level.campaign?2:camera.aspect
      applyCamera(eye,frame)
      sync(nodes,groups,eye)
      if(gl) {
        const auto=renderer.autoClear,clear=renderer.getClearColor(new T.Color())
        const [x,y,right,bottom]=frame.window
        const {clientWidth:w,clientHeight:h}=canvas
        renderer.autoClear=false
        try {
          renderer.setViewport(x*w,(1-bottom)*h,(right-x)*w,(bottom-y)*h)
          renderer.setScissor(x*w,(1-bottom)*h,(right-x)*w,(bottom-y)*h)
          renderer.setScissorTest(true)
          renderer.setClearColor(frame.color)
          renderer.clear(!!(frame.flags&1),!!(frame.flags&2),false)
          renderer.render(scene,eye)
        } finally {
          renderer.setScissorTest(false)
          renderer.setViewport(0,0,w,h)
          renderer.setClearColor(clear)
          renderer.autoClear=auto
        }
      } else {
        scene.background=frame.flags&1?new T.Color(frame.color):null
        renderer.render(scene,eye,frame,true)
      }
      triangles+=renderer.info.render.triangles
    }
    if(showVolumes&&!bitmap) drawVolumes(view)
    onFrame({game,playing,clock,triangles,cpu:!gl,freeCamera})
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
    game.yaw+=e.movementX*(game.movement?.[23]??.0025)
    game.pitch=Math.max(-1.52,Math.min(1.52,game.pitch-e.movementY*(game.movement?.[24]??.0025)))
  })
  return {show,play,stop,reset,startIntro,captureCamera,setFreeCamera,get freeCamera(){return freeCamera},get hasIntro(){return !!sequence},get playing(){return playing},
    get clock(){return clock},
    pause(value){paused=value;dirty=true},seek(t){clock=t;dirty=true},
    volumes(value){showVolumes=value;dirty=true},
    wire(value){world.traverse(obj=>{if(obj.material)obj.material.wireframe=value});dirty=true}}
}
