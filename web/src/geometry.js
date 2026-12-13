// Geometry operators adapted from genmesh.cpp and genscene.cpp.
// Coordinates and rotations stay in Werk space until the renderer flips Z.
import * as T from 'three'
const M = T.Matrix4, V = T.Vector3, tau = Math.PI*2
const vec = (a,i=0) => new V().fromArray(a,i)
const rotation = (x,y,z) => new M().makeRotationFromEuler(new T.Euler(x*tau,y*tau,z*tau,'ZYX'))
const srt = (f,i=0) => rotation(f[i+3],f[i+4],f[i+5]).scale(vec(f,i)).setPosition(vec(f,i+6))
const clamp = x => Math.max(0, Math.min(1,x))
const segments = n => Math.min(48,Math.max(1,n||1))
const part = (data,m=new M()) => ({...data,m})
const transform = (items,m) => items.map(item=>part(item,m.clone().multiply(item.m)))
const point = item => new V().setFromMatrixPosition(item.m)

export function bounds(items) {
  const b = new T.Box3()
  for (const {geo,m} of items) if (geo) {
    if (!geo.boundingBox) geo.computeBoundingBox()
    b.union(geo.boundingBox.clone().applyMatrix4(m))
  }
  return b
}

function vertices(items, edit) {
  const v = new V()
  return items.map(item=>{
    if (!item.geo) return item
    const geo = item.geo.clone().applyMatrix4(item.m)
    const p = geo.attributes.position
    for (let i=0;i<p.count;i++) {
      edit(v.fromBufferAttribute(p,i))
      p.setXYZ(i,v.x,v.y,v.z)
    }
    geo.computeVertexNormals()
    geo.boundingBox = geo.boundingSphere = null
    return part({...item,geo})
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
    for (const {geo,m} of items) if (geo) {
      const p = geo.attributes.position
      for (let i=0;i<p.count;i++) {
        const t = temp.fromBufferAttribute(p,i).applyMatrix4(m).dot(axis)
        lo = Math.min(lo,t); hi = Math.max(hi,t)
      }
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

export function compile(doc,root) {
  const stores = (doc.library||doc).names
  const cache = new Map(), active = new Set(), skipped = new Set(), used = new Set()
  let work = 0, vertexWork = 0
  function visit(op) {
    if (!op) return []
    if (cache.has(op)) return cache.get(op)
    if (active.has(op) || active.size>512) throw Error('Invalid link chain at #'+op.id)
    active.add(op)
    used.add(op)
    const result = evaluate(op)
    work += result.length+1
    if (work>3000000) throw Error('Scene is too large')
    active.delete(op)
    if (op.name || doc.custom) cache.set(op,result)
    return result
  }
  function evaluate(op) {
    const {inputs,links,code,f,u} = op
    const first = () => visit(inputs[0])
    const all = () => inputs.flatMap(visit)
    const primitive = geo => {
      vertexWork += geo.attributes.position.count
      if (vertexWork>2000000) throw Error('Too many vertices')
      return [part({geo})]
    }
    switch(code) {
      case 1:
        if (!stores.has(links[0])) skipped.add('Load '+links[0])
        return visit(stores.get(links[0]))
      case 2: case 3: case 0xcb: case 0xcd: return first()
      case 0x92: case 0xc1: return all()
      case 0x81: {
        const geo = new T.BoxGeometry(1,1,1,...Array.from(u.slice(0,3),segments))
        if (u[3]&8) {
          const uv = geo.attributes.uv, n = geo.attributes.normal
          for (let i=0;i<uv.count;i++) {
            uv.setXY(i,uv.getX(i)*f[n.getX(i)?6:4],uv.getY(i)*f[n.getY(i)?6:5])
          }
        }
        if (u[3]&4) geo.translate(0,.5,0)
        const out = primitive(geo)
        if (u[3]&48) {
          geo.computeBoundingBox()
          out.push(volume(geo.boundingBox,((u[3]>>4)&3)-1 | ((u[3]>>4)&4)))
        }
        return transform(out,srt(f,4))
      }
      case 0x82: return primitive(new T.CylinderGeometry(.5,.5,1,Math.max(3,segments(u[0])),segments(u[1]),!!(u[2]&1)))
      case 0x83: return primitive(new T.TorusGeometry(f[2],f[3],segments(u[1]),segments(u[0])))
      case 0x84: return primitive(new T.SphereGeometry(.5,segments(u[0]),segments(u[1])))
      case 0x9d: return primitive(new T.PlaneGeometry(1,1,segments(u[1]),segments(u[2])).rotateX(-Math.PI/2))
      case 0xc0: case 0xc3: return transform(all(),srt(f))
      case 0x88:
        if (u[0]) { skipped.add('Selection masks'); return first() }
        return transform(first(),srt(f,1))
      case 0x89: {
        if (u[10]!==5 || u[11]!==5) { skipped.add(code); return first() }
        const m = srt(f,1), v = new V()
        return first().map(item=>{
          if (!item.geo) return item
          const geo = item.geo.clone(), uv = geo.attributes.uv
          for(let i=0;i<uv.count;i++) {
            v.set(uv.getX(i),uv.getY(i),0).applyMatrix4(m)
            uv.setXY(i,v.x,v.y)
          }
          return {...item,geo}
        })
      }
      case 0x95: case 0xc2: {
        const source = first(), out = [], step = srt(f), m = new M()
        if (source.length*u[9]>150000 || u[9]>4096) throw Error('Multiply limit at #'+op.id)
        if (u[10]) skipped.add('Multiply flags')
        for (let i=0;i<u[9];i++) {
          for (const item of source) out.push(part(item,m.clone().multiply(item.m)))
          m.multiply(step)
        }
        return out
      }
      case 0x96: return first().map(i=>i.geo ? {...i,material:links[0]} : i)
      case 0xa0: case 0xab: return bend(first(),op)
      case 0xa6: {
        const items = first(), box = bounds(items), v = box.getCenter(new V()).negate()
        const mask = u[1]
        return transform(items,new M().makeTranslation(mask&1?v.x:0,mask&2?(mask&128?-box.min.y:v.y):0,mask&4?v.z:0))
      }
      case 0x9c: {
        const box = new T.Box3().setFromPoints([new V(f[0],f[2],f[4]),new V(f[1],f[3],f[5])])
        return [...first(),volume(box,u[6])]
      }
      case 0xa7: {
        const items = first()
        return [...items,volume(bounds(items).expandByScalar(f[0]),u[1])]
      }
      case 0xc4: return [part({light:u[8]&0xffffff, power:f[9],range:f[10]},new M().setPosition(vec(f,3)))]
      case 0x13: return [part({spawn:u[3],yaw:f[4]},new M().setPosition(vec(f)))]
      case 0x11: return [part({enemy:first(),speed:f[6],notice:f[7],life:u[10]},rotation(...f.slice(0,3)).setPosition(vec(f,3)))]
      // Web extensions use the same input and transform convention.
      case 0x200: return [part({pickup:true},new M().setPosition(vec(f)))]
      case 0x201: return [part({motion:first(),spin:vec(f),bounce:f[3],rate:f[4]})]
      case 0x202: return first().map(i=>i.geo ? {...i,material:op} : i)
      case 0x203: return visit(op.store)
      default:
        skipped.add(code)
        return first()
    }
  }
  const items = visit(root)
  const solids = [], rooms = [], spawns = []
  for (const item of items) {
    if (item.box && !(item.mode&4) && (item.mode&3)<2 && !item.box.isEmpty())
      (item.mode&1 ? solids : rooms).push(item.box.clone().applyMatrix4(item.m))
    if (item.spawn!==undefined) spawns.push({zone:item.spawn,position:point(item),yaw:item.yaw})
  }
  spawns.sort((a,b)=>a.zone-b.zone)
  return {items,solids,rooms,spawns,skipped,used}
}
