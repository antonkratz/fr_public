// Geometry operators adapted from genmesh.cpp and genscene.cpp.
// Coordinates and rotations stay in Werk space until the renderer flips Z.
import {cameraPath} from './paths.js'
import {fontMesh} from './outline.js'
import {makePipe,pipeSegments} from './pipe.js'
import {boneChain,boneTrain,explode,water} from './deform.js'
import {demoSequence} from './demo.js'
import * as T from 'three'
import {smoothAngle,primitiveEdges,crease,rebuild,share,triangulate} from './crease.js'
import {srt} from './animation.js'
import {bitmapReader,hash,werkRandom} from './bitmap.js'
import {modify,meshOp,transfer} from './mesh.js'
const M = T.Matrix4, V = T.Vector3, tau = Math.PI*2
const vec = (a,i=0) => new V().fromArray(a,i)
const rotation = (x,y,z) => new M().makeRotationFromEuler(new T.Euler(x*tau,y*tau,z*tau,'ZYX'))
const clamp = x => Math.max(0, Math.min(1,x))
const segments = n => Math.min(48,Math.max(1,n||1))
const part = (data,m=new M()) => ({...data,m})
const transform = (items,m) => items.map(item=>part(item,m.clone().multiply(item.m)))
const point = item => new V().setFromMatrixPosition(item.m)

// Mesh_Torus sweeps GenMesh::Ring around Y. Its U coordinate runs
// around the tube, V along the arc. An open arc retains both end faces.
function torus(u,f) {
  const tx=Math.max(3,Math.min(256,u[0])),ty=Math.max(3,Math.min(256,u[1]))
  const phase=f[4]??.5,arc=f[5]??1,closed=arc===1
  const ri=u[6]&1?(f[2]-f[3])/2:f[3],ro=u[6]&1?f[2]-ri:f[2]
  const p=[],uv=[],idx=[],stride=tx+1
  const geo=new T.BufferGeometry()
  for(let y=0;y<=ty;y++) for(let x=0;x<=tx;x++) {
    const angle=tau*arc*x/tx,b=tau*(y+phase)/ty
    const r=ro-ri*Math.sin(b)
    p.push(-r*Math.cos(angle),ri*((u[6]&2?1:0)-Math.cos(b)),r*Math.sin(angle))
    uv.push(y/ty,x/tx)
    const a=y*stride+x
    if(x<tx&&y<ty) idx.push(a,a+stride,a+1,a+stride,a+stride+1,a+1)
  }
  if(!closed) for(const end of [0,tx]) {
    const start=p.length/3
    for(let i=0;i<ty;i++) {
      const j=i*stride+end
      p.push(...p.slice(3*j,3*j+3))
      uv.push(i/ty,end/tx)
      if(i>1) idx.push(start,start+i-(end?1:0),start+i-(end?0:1))
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  geo.userData.ring={tx,ty,closed}
  return geo
}

export function bounds(items) {
  const b = new T.Box3()
  for (const {geo,m} of items) if (geo) {
    if (!geo.boundingBox) geo.computeBoundingBox()
    b.union(geo.boundingBox.clone().applyMatrix4(m))
  }
  return b
}

// A collision cube is also a mesh. Retain the individual cells when bending
// ramps and corners so physics follows the curve instead of cutting across it.
function cells(item) {
  if(item.cells) return item.cells
  const {box,grid=[1,1,1]}=item
  const [nx,ny,depth]=grid.map(n=>Math.max(1,Math.min(16,n)))
  // Mesh_CollisionCube mode 16 divides the cylinder into radial wedges.
  // Their vertices also contribute to Mesh_Bend's automatic range.
  const radial=item.mode&16, nz=radial?Math.max(3,depth):depth
  const size=box.getSize(new V())
  const result=[]
  for(let z=0;z<nz;z++) for(let y=0;y<ny;y++) for(let x=0;x<nx;x++) {
    const points=[]
    for(let k=0;k<8;k++) {
      const t=new V((x+(k&1))/nx,(y+((k>>1)&1))/ny,(z+(k>>2))/nz)
      if(radial) {
        const angle=tau*(z+1-(k&1))/nz, radius=(x+(k>>2))/(2*nx)
        t.set(.5+radius*Math.sin(angle),t.y,.5+radius*Math.cos(angle))
      }
      points.push(t.multiply(size).add(box.min))
    }
    result.push(points)
  }
  return result
}

function collisionBox(points) {
  const box=new T.Box3().setFromPoints(points)
  const center=box.getCenter(new V())
  // At the cylinder axis the inner edge collapses to a single point.
  const bottom=points[0].equals(points[1])?[0,5,4]:[0,1,4]
  const top=points[2].equals(points[3])?[2,6,7]:[2,6,3]
  box.planes=[]
  for(const [i,j,k] of [bottom,top,[0,2,1],[4,5,6],[0,4,2],[1,3,5]]) {
    const plane=new T.Plane().setFromCoplanarPoints(points[i],points[j],points[k])
    if(plane.distanceToPoint(center)<0) plane.negate()
    if(plane.normal.lengthSq()>.9) box.planes.push(plane)
  }
  return box
}

function vertices(items, edit) {
  const v = new V()
  return items.map(item=>{
    if(item.box) {
      const grid=cells(item).map(cell=>cell.map(p=>{
        const v=p.clone().applyMatrix4(item.m)
        edit(v)
        return v
      }))
      return part({...item,cells:grid,box:new T.Box3().setFromPoints(grid.flat())})
    }
    if (!item.geo) return item
    const geo = item.geo.clone().applyMatrix4(item.m)
    const p = geo.attributes.position
    for (let i=0;i<p.count;i++) {
      edit(v.fromBufferAttribute(p,i))
      p.setXYZ(i,v.x,v.y,v.z)
    }
    geo.boundingBox = geo.boundingSphere = null
    return rebuild(part({...item,geo}))
  })
}

function bend(items,{f,u,code}) {
  if (code === 0xab) {
    const m = rotation(f[3],f[4],f[5]).setPosition(vec(f).negate())
    const inv = m.clone().invert(), axis = new V(0,0,1)
    return vertices(items,v=>{
      const y = v.applyMatrix4(m).y
      v.y -= Math.max(0,Math.min(y,f[6]))
      v.applyAxisAngle(axis,clamp(y/(f[6]||1))*tau*f[7]).applyMatrix4(inv)
    })
  }
  const a = srt(f,1), b = srt(f,10), temp = new V()
  const axis = new V(0,1,0).applyMatrix4(rotation(f[19],0,f[20]).transpose())
  const mode = u[23]
  let lo = f[21], hi = f[22]
  if (mode&2) {
    lo = Infinity; hi = -Infinity
    function include(v,m) {
      const t=v.applyMatrix4(m).dot(axis)
      lo=Math.min(lo,t); hi=Math.max(hi,t)
    }
    for(const item of items) {
      const {geo,m}=item
      if(item.box) for(const cell of cells(item)) for(const v of cell) include(temp.copy(v),m)
      if(!geo) continue
      const p=geo.attributes.position
      for(let i=0;i<p.count;i++) include(temp.fromBufferAttribute(p,i),m)
    }
  }
  return vertices(items,v=>{
    let t = clamp((v.dot(axis)-lo)/(hi-lo||1))
    switch (mode&5) {
      case 1: t = t*t*(3-2*t); break
      case 4: t = 1-Math.abs(t-.5)*2; break
      case 5: t = t*t*(16+t*(16*t-32)); break
    }
    temp.copy(v).applyMatrix4(b)
    v.applyMatrix4(a).lerp(temp,t)
  })
}

function volume(box,mode) {
  return part({box,mode})
}

// Only expose the slider when seeking the preview clock affects this output.
// Weapon events, monster rigs and pickups run on their own clocks.
const isPass=code=>code>=0xe2&&code<=0xe9||code===0xec||code===0xed
function usesPreviewTime(items,timeline,used) {
  const readsTime=op=>op.program.some(a=>a.byte===2&&a.param===0)
  function timed({control:op,children,delay}) {
    if(!op) return false
    if(op.code===5||op.code===6||op.code===22)
      return timeline?.some(e=>!e.disabled&&(e.name&&e.name===op.name||e.index===op.id))
    // Delay can replace the Time variable with its switch-driven value.
    if(delay&&((delay.u[0]>>4)&3)===0) return false
    return readsTime(op)||(op.code!==7&&children?.some(timed))
  }
  if(items.some(timed)) return true
  for(const op of used) if((op.code===0xf0||isPass(op.code))&&readsTime(op)) return true
  return false
}

export function compile(doc,root,shot=false) {
  const source=doc.library||doc, stores = doc.library?new Map([...source.names,...doc.names]):source.names
  const campaign=!!stores.get('101') && (root===stores.get('101') || root===stores.get('5r2-scene-000') ||
    doc.ops.some(o=>o.store===stores.get('101')))
  let settings=campaign?stores.get('5r2-scene-000')?.inputs[0]?.inputs.find(i=>i.code===16):null
  if(campaign&&!settings) settings=source.ops.findLast(o=>o.code===16&&o.u[32])
  const cache = new Map(), active = new Set(), skipped = new Set(), used = new Set()
  const read=bitmapReader(doc,64,skipped)
  const layers=[]
  let viewport,post
  // Image processing graphs can reuse one viewport on several branches.
  const passes=new Map()
  function pipeline(op) {
    if(!op) return null
    if(passes.has(op)) return passes.get(op)
    passes.set(op,null)
    let node
    if(op.code===1) node=pipeline(op.local?op.inputs[0]:stores.get(op.links[0]))
    else if(isPass(op.code)) {
      used.add(op)
      node={op,inputs:op.inputs.map(pipeline)}
    } else if(op.code===2||op.code===3) node=pipeline(op.inputs[0])
    else {
      if(viewport && op!==viewport) skipped.add('Multiple viewport sources')
      if(!viewport) viewport=op
      node=null
    }
    passes.set(op,node)
    return node
  }
  // A shared input may feed both a creased and an ordinary branch.
  // Only build the logical edge graph for branches that need it.
  const edgeCache=new Map()
  const counted=new WeakSet()
  let work = 0, vertexWork = 0, particleBudget=8192
  function visit(op,trackEdges=false) {
    if (!op) return []
    if(op.code===0x87||op.code===0x8a||op.code===0x8b||[0x94,0xa1,0xa2,0xa5,0xa9,0xaa,0xac].includes(op.code)||op.code===0x8c||op.code===0x12a) trackEdges=true
    const results=trackEdges?edgeCache:cache
    if (results.has(op)) return results.get(op)
    if (active.has(op) || active.size>512) throw Error('Invalid link chain at #'+op.id)
    active.add(op)
    used.add(op)
    const result = evaluate(meshOp(op),trackEdges)
    // Store, Load and Nop can all return the very same array.
    work++
    if(!counted.has(result)) {work+=result.length;counted.add(result)}
    if (work>3000000) throw Error('Scene is too large')
    active.delete(op)
    if (op.name || doc.custom) results.set(op,result)
    return result
  }
  function evaluate(op,trackEdges) {
    const {inputs,links,code,f,u} = op
    const first = () => visit(inputs[0],trackEdges)
    const all = () => inputs.flatMap(input=>visit(input,trackEdges))
    const primitive = geo => {
      vertexWork += geo.attributes.position.count
      if (vertexWork>2000000) throw Error('Too many vertices')
      return [part({geo,seams:trackEdges?primitiveEdges(geo):null})]
    }
    switch(code) {
      case 1:
        if(op.store) return visit(op.store,trackEdges)
        if(doc.custom && doc.ops[op.id]===op) return first()
        if (!stores.has(links[0])) skipped.add('Load '+links[0])
        return visit(stores.get(links[0]),trackEdges)
      case 2: case 3:
        return op.program?.some(a=>a.byte>=128&&a.byte<144)?[part({control:op,children:first()})]:first()
      case 0xd0: case 0xd1: case 0xd3: return []
      case 0xd2: return [part({control:op,materialLink:links[0]})]
      case 0xac: return first().map(i=>smoothAngle(i,f[0]))
      case 0x12c: {
        let input=inputs[0]
        for(let i=0;input&&i<128&&[1,2,3].includes(input.code);i++)
          input=input.code===1?stores.get(input.links[0]):input.inputs[0]
        if(input?.code!==0x1a||!inputs[1]) return []
        used.add(input)
        const meshes=inputs.slice(1).map(o=>visit(o))
        return makePipe(pipeSegments(source,input),meshes,meshes.map(bounds),op)
      }
      case 0x128: {
        const items=first()
        return boneChain(items,op,bounds(items))
      }
      case 0x129: {
        const path=cameraPath(source,inputs[1],used)
        return first().map(item=>boneTrain(item,path,op))
      }
      case 0x133: {
        const geo=fontMesh(op)
        if(!geo) {skipped.add(code);return []}
        return primitive(geo)
      }
      case 0x134: return explode(first(),op,inputs[1]&&read(inputs[1]))
      case 0x73: {
        const input=inputs[0]
        if(input) used.add(input)
        return water(source,op,input)
      }
      case 0x117: return first().map(i=>i.geo?{...i,material:inputs[1]}:i)
      case 6: {
        const events=source.timeline?.filter(e=>!e.disabled&&(e.index===op.id||e.name&&e.name===op.name))||[]
        if(!events.length) return []
        const children=first()
        return events.map(event=>part({control:op,event,children}))
      }
      case 5: case 22: case 10: case 11: case 14:
        return [part({control:op,children:all()})]
      case 7: {
        const event=stores.get(links[0])
        return [...all(),part({control:op,children:visit(event?.inputs[0])})]
      }
      case 0xe2: case 0xe3: case 0xe4: case 0xe5: case 0xe6: case 0xe7: case 0xe8: case 0xe9: case 0xec: case 0xed:
        post=pipeline(op)
        return viewport?visit(viewport):[]
      case 0xf0:
        if(shot) {viewport=op;return first()}
        if(viewport&&viewport!==op) {
          layers.push({viewport:op,items:all()})
          return []
        }
        viewport=op
        return all()
      case 0x0f: return [part({control:op,masterCamera:true})]
      case 8: {
        const items=first()
        // Portals have a delay on their aperture, not on the adjoining sector.
        return items.map(i=>i.portal||i.control&&!i.delay?{...i,delay:op}:i)
      }
      case 9: return inputs.map((input,index)=>part({control:op,index,children:visit(input)}))
      case 12: return [...all(),part({control:op,sample:op})]
      case 0x6b: return [part({control:op,chain:true})]
      case 0x184: return [part({control:op,ambient:true})]
      case 0x182: return [part({control:op,marker:true,children:first()})]
      case 0x74: case 0x75: return [part({control:op,filter:true})]
      case 0x61: return [part({control:op,print:true,children:all()})]
      case 13: case 18: return all()
      case 20: return [...all(),part({splash:op})]
      case 0x63: return [part({emitter:op})]
      case 0x64: return [part({system:op})]
      case 0xc6: return [part({control:op,camera:true})]
      case 0xc5: {
        const children=first(),particlePath=cameraPath(source,inputs[1],used)
        const count=Math.min(u[1],4096,particleBudget)
        if(count<u[1]) skipped.add('Scene particle preview limit')
        particleBudget-=count
        return Array.from({length:count},(_,index)=>part({control:op,index,children,particlePath}))
      }
      case 16: settings=op; return all()
      case 21: {
        let pending=true
        return all().map(i=>{
          if(!pending||!i.enemy) return i
          pending=false
          return {...i,kill:u[0],spawnSwitch:u[1],flags:i.flags|u[2]}
        })
      }
      case 0xcb: return first().map(i=>({...i,sector:op.name}))
      case 0xcd: return [...first(),part({portal:op})]
      case 0x92: return all()
      case 0xc1:
        // Exec_Scene_Add can write variables (including KV_TIME) for
        // the whole subtree, even when no child has its own program.
        return op.animations?[part({control:op,children:all()})]:all()
      case 0x81: {
        const geo = new T.BoxGeometry(1,1,1,...Array.from(u.slice(0,3),segments))
        const {uv,position:p,normal:n}=geo.attributes
        const vertices=new Uint8Array(p.count),faces=new Uint8Array(geo.index.count/3)
        const [sx,sy,sz]=u[3]&8?f.slice(4,7):[1,1,1]
        for(let i=0;i<p.count;i++) {
          const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
          const a=n.getX(i),b=n.getY(i),c=n.getZ(i)
          // Mesh_Cube creases each face before Face2Vert and Sel2Mask.
          // A corner has separate UV vertices for the three faces.
          vertices[i]=a?(a>0?2:1):b?(b>0?8:4):(c>0?32:16)
          const offset=u[3]&2?(c<0?sz:a>0?sz+sx:c>0?2*sz+sx:0):0
          uv.setXY(i,offset+(a?(a*z+.5)*sz:((b?1:-c)*x+.5)*sx),b?(.5-b*z)*sz:(.5-y)*sy)
        }
        for(let i=0;i<faces.length;i++) {
          const j=geo.index.getX(i*3)
          faces[i]=vertices[j]
        }
        geo.userData.smooth=!(u[3]&1)
        if (u[3]&4) geo.translate(0,.5,0)
        const out = primitive(geo)
        Object.assign(out[0],{vertices,faces})
        if (u[3]&48) {
          geo.computeBoundingBox()
          out.push(volume(geo.boundingBox,((u[3]>>4)&3)-1 | ((u[3]>>4)&12)))
        }
        return transform(out,srt(f,4))
      }
      case 0x82: {
        const geo=new T.CylinderGeometry(.5,.5,1,Math.max(3,segments(u[0])),segments(u[1]),!!(u[2]&1))
        const out=primitive(geo)
        const faces=new Uint8Array(geo.index.count/3)
        faces.fill(1,geo.groups[0].count/3)
        const pos=geo.attributes.position,vertices=new Uint8Array(pos.count)
        for(let j=0;j<pos.count;j++) vertices[j]=Math.abs(pos.getY(j))===.5?1:0
        // Mesh_Cylinder sets the cap masks before moving the origin to the base.
        if(u[2]&2) geo.translate(0,.5,0)
        Object.assign(out[0],{vertices,faces})
        return out
      }
      case 0x83: return primitive(torus(u,f))
      case 0x84: {
        const w=Math.min(256,Math.max(3,u[0])),h=Math.min(256,Math.max(2,u[1]))
        const geo=new T.SphereGeometry(.5,w,h+2)
        // Mesh_Sphere and MinMesh_Sphere start each ring at -Z. V runs
        // from top to bottom, with caps half a step beyond the last ring.
        const {position,uv,normal}=geo.attributes
        for(let y=0;y<=h+2;y++) for(let x=0;x<=w;x++) {
          const row=Math.max(0,Math.min(h,y-1)),angle=tau*x/w,lat=(row+.5)*Math.PI/(h+1)
          const i=y*(w+1)+x,cap=y===0||y===h+2,r=cap?0:Math.sin(lat)
          const a=-r*Math.sin(angle),b=Math.cos(lat),c=-r*Math.cos(angle)
          position.setXYZ(i,.5*a,.5*b,.5*c)
          normal.setXYZ(i,a,cap?Math.sign(b):b,c)
          uv.setXY(i,1-x/w,row/h)
        }
        return primitive(geo)
      }
      case 0x9d: {
        const w=segments(u[1]),h=segments(u[2])
        const geo=new T.PlaneGeometry(1,1,w,h).rotateX(-Math.PI/2)
        if(doc.ops[op.id]?.code===0x101) return primitive(geo)
        // Mesh_Grid keeps the lower face and optionally the upper face.
        // They have independent normals, mirrored U and distinct face masks.
        const both=u[0]&1,n=geo.attributes.position.count
        const idx=geo.index.array,out=[],faces=[]
        for(const attr of Object.values(geo.attributes)) {
          const a=attr.array
          if(both) {
            attr.array=new Float32Array(a.length*2)
            attr.array.set(a)
            attr.array.set(a,a.length)
            attr.count*=2
          }
        }
        for(let i=0;i<n;i++) {
          geo.attributes.normal.setXYZ(i,0,-1,0)
          geo.attributes.uv.setX(i,1-geo.attributes.uv.getX(i))
        }
        for(let side=0;side<=both;side++) for(let i=0;i<idx.length;i+=6) {
          const [a,b,d,,c]=idx.subarray(i,i+6)
          if(side) out.push(a+n,b+n,d+n,b+n,c+n,d+n)
          else out.push(a,d,b,d,c,b)
          const x=i/6%w,y=Math.floor(i/6/w)
          const row=y===0||y===h-1,col=x===0||x===w-1
          const mask=(side?2:1)|(row?4:8)|(col?16:32)|(col&&row?64:128)
          faces.push(mask,mask)
        }
        geo.setIndex(out)
        const result=primitive(geo)
        result[0].faces=new Uint8Array(faces)
        return result
      }
      case 0xc0: case 0xc3:
        return op.animations?[part({control:op,children:all()})]:transform(all(),srt(f))
      case 0xc7: return inputs.map((input,index)=>part({control:op,index,children:visit(input)}))
      case 0xc8: case 0xc9: return [part({control:op,children:first()})]
      case 0xce: {
        const half=vec(f,4).multiplyScalar(.5)
        return [...first(),part({box:new T.Box3(half.clone().negate(),half),mode:1,physics:op})]
      }
      case 0x88:
        return u[0]?modify(first(),op,read):transform(first(),srt(f,1))
      case 0x85: case 0x86: case 0x87: case 0x8e: case 0x8f: case 0x90: case 0x91:
      case 0x8d: case 0xa1: case 0xa2: case 0xa9: case 0xaa:
      case 0x93: case 0x94: case 0x9a: case 0xa3: case 0xa5: case 0xa8: case 0xad:
        return modify(first(),op,read)
      case 0x8c: return first().map(i=>i.seams?triangulate(i,u):i)
      case 0x8a: case 0x8b: return first().map(i=>i.geo?crease(i,op):i)
      case 0xaf: return [part({slot:{color:u[3],power:f[4],range:f[5]}},new M().setPosition(vec(f)))]
      case 0xb0: return first().map(i=>i.geo?{...i,shadow:!!u[0]}:i)
      case 0x89: return transfer(first(),op)
      case 0xb5: return first().map(i=>i.geo?{...i,vertices:i.vertices?.map(x=>x&1),faces:i.faces?.map(x=>x&1)}:i)
      case 0xb4: case 0x130: {
        // Mesh_Multiply2 iterates three nested XYZ grids, X first.
        const choices=inputs.map(input=>visit(input,trackEdges)),out=[]
        if(!choices.length) return out
        const axes=[1,2,3,7,8,9,14,15,16]
        const draw=werkRandom(u[0])
        let count=axes.reduce((n,i)=>n*u[i],1)
        if(count>1024) count=1
        for(let i=0;i<count;i++) {
          const xyz=[0,0,0]
          let step=i
          for(const [j,k] of axes.entries()) {
            xyz[j%3]+=(step%u[k])*f[k+3]
            step=Math.floor(step/u[k])
          }
          const pick=Math.min(choices.length-1,draw()%(choices.length+u[13]))
          if(out.length+choices[pick].length>150000) throw Error('Multiply limit at #'+op.id)
          for(const copy of transform(choices[pick],new M().makeTranslation(...xyz))) out.push(copy)
        }
        return out
      }
      case 0x95: case 0xc2: {
        const source = code===0xc2?all():first(), out = [], step = srt(f), m = new M()
        if (source.length*u[9]>150000 || u[9]>4096) throw Error('Multiply limit at #'+op.id)
        if(code===0xc2&&(op.animations||source.some(i=>i.control))) {
          return Array.from({length:u[9]},(_,index)=>part({control:op,index,children:source}))
        }
        const local=new M(),spin=f.length>=16?rotation(...f.slice(13,16)):new M()
        for (let i=0;i<u[9];i++) {
          for (const item of source) {
            const copy=part(item,m.clone().multiply(local).multiply(item.m))
            if(item.geo && i && (u[10]&1 || f[16])) {
              copy.geo=item.geo.clone()
              const {position:p,uv,normal}=copy.geo.attributes
              for(let j=0;j<p.count;j++) {
                if(u[10]&1) uv.setXY(j,uv.getX(j)+i*f[11],uv.getY(j)+i*f[12])
                if(f[16]) for(let k=0;k<3;k++) p.array[3*j+k]+=i*f[16]*normal.array[3*j+k]
              }
              if(f[16]&&copy.seams) {
                share(copy,'position')
                rebuild(copy)
              }
            }
            out.push(copy)
          }
          if(u[10]&2) m.copy(srt(f.slice(0,9).map((v,k)=>k<3?1+(v-1)*hash(i,k,op.id):v*(2*hash(i,k,op.id)-1))))
          else m.multiply(step)
          local.multiply(spin)
        }
        return out
      }
      case 0x96: return first().flatMap(i=>{
        if(!i.geo) return [i]
        if(!u[0]||!i.faces) return [{...i,material:links[0],pass:u[1]||0}]
        const parts=[[],[]],masks=[[],[]],idx=i.geo.index.array
        for(let j=0;j<i.faces.length;j++) {
          const group=i.faces[j]&u[0]?1:0
          parts[group].push(idx[3*j],idx[3*j+1],idx[3*j+2])
          masks[group].push(i.faces[j])
        }
        return parts.flatMap((indices,j)=>{
          if(!indices.length) return []
          const geo=i.geo.clone()
          geo.setIndex(indices)
          return [{...i,geo,faces:Uint8Array.from(masks[j]),material:j?links[0]:i.material,pass:j?u[1]||0:i.pass}]
        })
      })
      case 0xa0: case 0xab: return bend(first(),op)
      case 0xa6: {
        const items = first(), box = bounds(items), v = box.getCenter(new V()).negate()
        const mask = u[1]
        return transform(items,new M().makeTranslation(mask&1?v.x:0,mask&2?(mask&128?-box.min.y:v.y):0,mask&4?v.z:0))
      }
      case 0x9c: {
        const box = new T.Box3().setFromPoints([new V(f[0],f[2],f[4]),new V(f[1],f[3],f[5])])
        const item={...volume(box,u[6]),grid:Array.from(u.slice(7,10))}
        if((u[6]&3)===2) {
          item.zone=op
          if(links[0]) item.visual=visit((doc.ops[op.id]===op?doc:source).names.get(links[0])?.inputs[0])
          if(links[1]) {
            const event=(doc.ops[op.id]===op?doc:source).names.get(links[1])
            if(event) item.collect={items:visit(event.inputs[0]),duration:event.f[0]||1}
          }
        }
        return [...first(),item]
      }
      case 0xa7: {
        const items = first()
        return [...items,{...volume(bounds(items).expandByScalar(f[0]),u[1]),grid:Array.from(u.slice(2,5))}]
      }
      case 0xc4:
        if(op.animations) return [part({control:op,animatedLight:true})]
        return [part({light:u[8]&0xffffff,lightFlags:u[6],power:f[9],range:f[10]},new M().setPosition(vec(f,3)))]
      case 0x13: return [part({spawn:u[3],yaw:f[4]},new M().setPosition(vec(f)))]
      case 0x11: return [part({enemy:first(),death:visit(inputs[1]),speed:f[6],notice:f[7],life:u[10],monster:op,
        flags:u[9],kill:u[17],spawnSwitch:u[28]},rotation(...f.slice(0,3)).setPosition(vec(f,3)))]
      // Web extensions use the same input and transform convention.
      default:
        skipped.add(code)
        return first()
    }
  }
  // The editor's synthetic root combines the unconsumed tails.
  const output=doc.custom&&root===doc.root&&root.inputs.length===1?root.inputs[0]:root
  const sequence=!shot&&!campaign&&output&&demoSequence(doc,output,stores,used,op=>{
    const scene=compile(doc,op,true)
    for(const o of scene.used) used.add(o)
    for(const reason of scene.skipped) skipped.add(reason)
    return scene
  })
  const items = sequence?[]:visit(root)
  // Store 101 is the level only. The player executes the remaining inputs
  // of root_2's sequence after drawing the level, each with its own camera.
  if(campaign&&!viewport) {
    const sequence=stores.get('root_2')?.inputs[0]
    if(sequence?.code===13) {
      for(const input of sequence.inputs.slice(1)) {
        const items=visit(input)
        if(viewport) layers.push({viewport,items})
        viewport=null
      }
    }
  }
  const events=[],systems=new Map()
  if(campaign||[...used].some(o=>o.code===18)) {
    for(const op of source.ops) if(op.code===18&&(campaign||used.has(op))) {
      events[op.u[0]]=op.links.map(name=>{
        const event=stores.get(name)
        if(!event) return null
        return {items:visit(event.inputs[0]),duration:event.f[0]}
      })
    }
    if(campaign) for(const item of visit(stores.get('particles-systems'))) if(item.system) systems.set(item.system.u[0],item.system)
  }
  for(const item of items) if(item.system) systems.set(item.system.u[0],item.system)
  const portals=[]
  const solids = [], rooms = [], spawns = [], shotOnly=[],extraRooms=[]
  for (const item of items) {
    if(doc.custom && item.portal?.links[0] && item.portal.links[1]) {
      const {f,u,links}=item.portal
      const box=new T.Box3().setFromPoints([new V(f[0],f[2],f[4]),new V(f[1],f[3],f[5])])
      box.applyMatrix4(item.m)
      portals.push({ends:links,box,item,cost:f[7]<.02?256:u[6]})
    }
    if (item.box && (item.mode&3)<2 && !item.box.isEmpty()) {
      const list=item.mode&4?(item.mode&1?shotOnly:extraRooms):item.mode&1?solids:rooms
      const parts=item.cells||cells(item.mode&16?item:{box:item.box})
      for(const cell of parts) {
        const box=collisionBox(cell.map(v=>v.clone().applyMatrix4(item.m)))
        box.sector=item.sector
        list.push(box)
      }
    }
    if (item.spawn!==undefined) spawns.push({zone:item.spawn,position:point(item),yaw:item.yaw})
  }
  if(settings&&!spawns.length) spawns.push({zone:0,position:vec(settings.f,29),yaw:0})
  spawns.sort((a,b)=>a.zone-b.zone)
  const previewTime=!!sequence||!campaign&&!settings&&!spawns.length&&
    (usesPreviewTime(items,source.timeline,used)||layers.some(l=>usesPreviewTime(l.items,source.timeline,used)))
  const win=campaign?source.ops.find(o=>o.code===9 && o.u[0]===2 && o.inputs[0]?.code===11 && o.inputs[0].u[1]===4):null
  const authoredView=!!sequence||!campaign&&(viewport?.code===0xf0||[...used].some(o=>o.code===0xc6||o.code===0x0f))
  const path=viewport?.code===0xf0&&cameraPath(source,viewport.inputs[1],used)
  return {path,authoredView,items,solids,rooms,portals,shotOnly,extraRooms,spawns,skipped,used,settings,win,campaign,events,systems,previewTime,
    sequence,viewport,post,layers,splines:source.splines,timeline:source.timeline,bpm:source.bpm}
}
