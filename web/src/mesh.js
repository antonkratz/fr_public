import * as T from 'three'
import {noise,werkRandom} from './bitmap.js'
import {cubicProjection,forEdges,channels,edgeKey,diagonal,rebuild,selectEdges,selectFaces,share,tangents} from './crease.js'
import {srt} from './animation.js'

const V=T.Vector3, tau=Math.PI*2
const vector=(f,i=0)=>new V().fromArray(f,i)
const at=(attr,i)=>new V().fromBufferAttribute(attr,i)
const selected=(bits,mask)=>!mask || (mask===-1?!(bits&1):!!(bits&mask))

// The later MinMesh family retains the original parameter layouts for
// primitives but uses a single selection bit and packed attribute numbers.
const mini={0x101:0x9d,0x102:0x81,0x103:0x83,0x104:0x84,0x105:0x82,
  0x110:0x96,0x111:0x92,0x112:0x85,0x113:0x86,0x114:0x93,0x115:0xa3,
  0x120:0x88,0x121:0x89,0x122:0x8e,0x123:0x8f,0x124:0x91,0x125:0xab,
  0x12a:0x8c,0x12f:0x95,0x131:0xa6}
export function meshOp(op) {
  const code=mini[op.code]
  if(!code) return op
  let {f,u}=op
  const flags=u[0]
  if(code===0x85) u=[(flags&2?65536:0)|(flags&4?256:0),flags&1?2:1]
  if(code===0x86) {u=[65792,flags&3];f=[0,0,...f.slice(1)]}
  if(code===0x93) u=[1]
  if(code===0xa6) u=[0,flags]
  if(op.code>=0x120&&op.code<=0x124) {
    u=[...u]
    u[0]=[0,1,-1][flags&3]
    if(code===0x89) {
      u[10]=[0,5,6][flags>>2&7]
      u[11]=[0,5,6][flags>>5&7]
    }
  }
  return {...op,code,u,f}
}

export function transfer(items,{u,f}) {
  const names=['position',...channels]
  const mat=srt(f,1),v=new V()
  return items.map(item=>{
    if(!item.geo) return item
    const geo=item.geo.clone().applyMatrix4(item.m),a=geo.attributes
    if(u[10]===2&&!a.tangent) tangents(geo,item.seams)
    const src=a[names[u[10]]],dest=names[u[11]]
    if(!src||!dest) return item
    const n=u[11]>=5?2:u[11]===2?4:3
    if(!a[dest]) geo.setAttribute(dest,new T.BufferAttribute(new Float32Array(src.count*n),n))
    for(let i=0;i<src.count;i++) if(selected(item.vertices?.[i],u[0])) {
      v.set(src.getX(i),src.getY(i),src.itemSize>2?src.getZ(i):0).applyMatrix4(mat)
      if(n===2) a[dest].setXY(i,v.x,v.y)
      else a[dest].setXYZ(i,v.x,v.y,v.z)
    }
    item={...item,geo,m:new T.Matrix4()}
    share(item,dest)
    if(dest==='position') {
      geo.boundingBox=geo.boundingSphere=null
      return rebuild(item)
    }
    if(dest==='uv'&&a.tangent) tangents(geo,item.seams)
    return item
  })
}

// Mesh_SelectRandom takes the high byte of sGetRnd, sampling the edges
// first, then vertices, then faces. Ratio and seed are both bytes.
function randomSelection(ratio,seed) {
  seed=Math.imul(seed,31744)^(seed<<23)
  const draw=werkRandom(seed)
  return ()=>(draw()>>>24)<=ratio
}

// Combine the three independent eight-bit mask sets. Never change the
// attribute seam flags in the high bits of an edge.
function logic(item,[a,b,dest,mode]) {
  const idx=item.geo.index.array
  const vertices=new Uint8Array(item.vertices||item.geo.attributes.position.count)
  const faces=new Uint8Array(item.faces||idx.length/3)
  function combine(bits,shift) {
    if(!(((a|b)>>shift)&255)) return bits
    const mask=(dest>>shift)&255
    const x=!!(bits&(a>>shift&255))!==!!(mode&4),y=!!(bits&(b>>shift&255))!==!!(mode&8)
    const hit=[x||y,x&&y,x!==y,x][mode&3]!==!!(mode&16)
    return hit?bits|mask:bits&~mask
  }
  const seams=item.seams&&selectEdges(item,[],bits=>combine(bits,0))
  for(let i=0;i<faces.length;i++) faces[i]=combine(faces[i],8)
  for(let i=0;i<vertices.length;i++) vertices[i]=combine(vertices[i],16)
  if(mode&32 && dest&0xff00) {
    const mask=dest>>16&255
    for(let i=0;i<vertices.length;i++) vertices[i]&=~mask
    idx.forEach((v,i)=>{if(faces[Math.floor(i/3)]&(dest>>8)) vertices[v]|=mask})
  }
  return {...item,faces,vertices,seams}
}

function select(item,{code,u,f}) {
  const {geo,m}=item,p=geo.attributes.position,idx=geo.index.array
  const center=vector(f,2),size=vector(f,5).multiplyScalar(.5)
  const vertices=new Uint8Array(item.vertices||p.count)
  const faces=new Uint8Array(item.faces||idx.length/3)
  const hit=new Uint8Array(p.count)
  const mode=code===0xa2?u[2]&3:u[1]&3
  function mark(value,bits,on) {
    if(mode>=2||on) value&=~bits
    if(mode!==1&&(mode===3?!on:on)) value|=bits
    return value
  }
  if(code===0xa9||code===0xa2) {
    let index=0
    // Count original polygons, skipping the second triangle of each quad.
    const group=code===0xa9&&selectFaces(item,hit,()=>index++===u[2])
    if(code===0xa9) {
      for(let i=0;i<faces.length;i++) faces[i]=mark(faces[i],u[0],group[i])
      return {...item,faces}
    }
    const distance=new Int32Array(faces.length).fill(-1),queue=[],neighbors=new Map()
    if(item.seams) forEdges(idx,item.seams,(key,i,j)=>{
      if(j<0) return
      const a=Math.floor(i/3),b=Math.floor(j/3)
      const cost=item.seams.edges.get(key)&diagonal?0:1
      if(!neighbors.has(a)) neighbors.set(a,[])
      if(!neighbors.has(b)) neighbors.set(b,[])
      neighbors.get(a).push([b,cost])
      neighbors.get(b).push([a,cost])
    })
    faces.forEach((bits,i)=>{if(selected(bits,u[0])) {queue.push(i);distance[i]=0}})
    for(let k=0;k<queue.length;k++) {
      const i=queue[k]
      for(const [j,cost] of neighbors.get(i)||[]) {
        const d=distance[i]+cost
        if(d<=u[3]&&(distance[j]<0||distance[j]>d)) {distance[j]=d;queue.push(j)}
      }
    }
    for(let i=0;i<faces.length;i++) faces[i]=mark(faces[i],u[1]&255,distance[i]>=0)
    idx.forEach((x,i)=>{if(distance[Math.floor(i/3)]>=0) hit[x]=1})
    for(let i=0;i<p.count;i++) vertices[i]=mark(vertices[i],u[1]>>8,hit[i])
    return {...item,faces,vertices}
  }
  const direction=code===0xaa?new V(0,1,0).applyEuler(new T.Euler(-f[2]*tau,0,-f[3]*tau,'XYZ')):null
  const normal=direction&&new T.Matrix3().getNormalMatrix(m)
  const random=code===0x94?randomSelection(u[2],u[3]):null
  if(!random) for(let i=0;i<p.count;i++) {
    const v=at(p,i).applyMatrix4(m).sub(center)
    hit[i]=direction?at(geo.attributes.normal,i).applyNormalMatrix(normal).dot(direction)>=2*f[4]-1:code===0x85 || (code===0xa8?v.divide(size).lengthSq()<=1:
      Math.abs(v.x)<=size.x && Math.abs(v.y)<=size.y && Math.abs(v.z)<=size.z)
  }
  const seams=item.seams&&(random||(u[0]&255))?selectEdges(item,hit,(value,on)=>mark(value,u[0]&255,on),random):item.seams
  if(random) {
    const shared=new Map()
    for(let i=0;i<p.count;i++) {
      const point=seams.points[i],value=random()
      if(!shared.has(point)) shared.set(point,value)
      hit[i]=shared.get(point)
    }
  }
  const chosen=selectFaces(item,hit,random)
  for(let i=0;i<faces.length;i++) faces[i]=mark(faces[i],(u[0]>>8)&255,chosen[i])
  if(u[1]&4) {
    hit.fill(0)
    idx.forEach((x,i)=>{if(chosen[Math.floor(i/3)]) hit[x]=1})
  }
  for(let i=0;i<p.count;i++) vertices[i]=mark(vertices[i],u[0]>>>16,hit[i])
  return {...item,vertices,faces,seams}
}

// GenMesh::Subdivide operates on logical faces. Split UVs and normals
// must not turn the six sides of a cube into six independent surfaces.
function subdivide(item,alpha,selection) {
  const {geo,seams:{points,edges}}=item,idx=geo.index.array
  if(idx.length>1800000) throw Error('Mesh refinement limit')
  const rings=new Map()
  forEdges(idx,item.seams,(key,i,j)=>{
    if(j<0||!(edges.get(key)&diagonal)) return
    const prev=k=>k%3?k-1:k+2
    rings.set(Math.floor(i/3),[idx[i],idx[prev(j)],idx[j],idx[prev(i)]])
    rings.set(Math.floor(j/3),null)
  })
  const pos=geo.attributes.position
  const positions=Array.from({length:pos.count},(_,i)=>at(pos,i))
  const newPoints=Array.from(points),bits=Array.from(item.vertices||new Uint8Array(pos.count))
  // Logical IDs can be sparse after splitting a mesh by material.
  let nextPoint=points.reduce((max,id)=>Math.max(max,id+1),0)
  const weights=[],sums=new Map(),lines=new Map(),polygons=[],untouched=[]
  function insert(vertices,id) {
    const index=positions.length,p=new V()
    for(const i of vertices) p.add(positions[i])
    positions.push(p.divideScalar(vertices.length))
    weights.push(vertices)
    newPoints.push(id??nextPoint++)
    bits.push(vertices.reduce((b,i)=>b|bits[i],0))
    return index
  }
  for(let i=0;i<idx.length/3;i++) {
    const rim=rings.has(i)?rings.get(i):Array.from(idx.subarray(3*i,3*i+3))
    if(!rim) continue
    const mask=item.faces?.[i]||0
    if(!selected(mask,selection)) {
      untouched.push({rim,mask})
      continue
    }
    const center=insert(rim)
    bits[center]=mask
    const mid=rim.map((a,j)=>{
      const b=rim[(j+1)%rim.length],key=edgeKey(points[a],points[b])
      if(!sums.has(points[a])) sums.set(points[a],{sum:new V(),count:0})
      const acc=sums.get(points[a])
      acc.sum.add(positions[b]).add(positions[center])
      acc.count+=2
      if(!lines.has(key)) lines.set(key,{copies:new Map(),centers:[],flags:edges.get(key)||0})
      const line=lines.get(key),copy=edgeKey(a,b)
      line.centers.push(center)
      if(!line.copies.has(copy)) {
        const m=insert([a,b],line.id)
        line.id??=newPoints[m]
        line.copies.set(copy,m)
      }
      return line.copies.get(copy)
    })
    polygons.push({rim,mid,center,mask})
  }
  // On a selection boundary, retain the unsplit neighbor but include
  // the shared midpoint in its rim. Do not leave a gap in the surface.
  const edgesOut=new Map(),indices=[],faces=[]
  for(const {rim,mask} of untouched) {
    const ring=[]
    for(const [j,a] of rim.entries()) {
      ring.push(a)
      const b=rim[(j+1)%rim.length],key=edgeKey(points[a],points[b])
      const line=lines.get(key)
      if(!line) {
        if(edges.has(key)) edgesOut.set(key,edges.get(key))
        continue
      }
      const copy=edgeKey(a,b)
      if(!line.copies.has(copy)) line.copies.set(copy,insert([a,b],line.id))
      ring.push(line.copies.get(copy))
    }
    if(ring.length===4&&rim.length===4) {
      const [a,b,c,d]=ring
      indices.push(a,b,d,b,c,d)
      edgesOut.set(edgeKey(points[b],points[d]),diagonal)
      faces.push(mask,mask)
    } else if(ring.length===3) {
      indices.push(...ring)
      faces.push(mask)
    } else {
      const center=insert(rim)
      for(const [i,a] of ring.entries()) {
        indices.push(a,ring[(i+1)%ring.length],center)
        faces.push(mask)
      }
    }
  }
  const seams={points:Uint32Array.from(newPoints),edges:edgesOut,tangents:item.seams.tangents}
  const boundary=new Map()
  for(const line of lines.values()) if(line.centers.length===1) {
    const [a,b]=weights[line.copies.values().next().value-pos.count]
    for(const [i,j] of [[a,b],[b,a]]) {
      if(!boundary.has(points[i])) boundary.set(points[i],new V())
      boundary.get(points[i]).add(positions[j])
    }
  }
  for(let i=0;i<pos.count;i++) {
    const acc=sums.get(points[i])
    if(boundary.has(points[i])) positions[i].multiplyScalar(1-alpha/4).addScaledVector(boundary.get(points[i]),alpha/8)
    else if(acc) positions[i].multiplyScalar(1-4*alpha/acc.count).addScaledVector(acc.sum,4*alpha/(acc.count**2))
  }
  for(const {copies,centers,flags} of lines.values()) for(const i of copies.values()) {
    if(centers.length===2) positions[i].multiplyScalar(1-alpha*.5)
      .addScaledVector(positions[centers[0]],alpha*.25).addScaledVector(positions[centers[1]],alpha*.25)
    if(flags) for(const j of weights[i-pos.count]) seams.edges.set(edgeKey(newPoints[i],points[j]),flags)
  }
  for(const {rim,mid,center,mask} of polygons) for(let j=0;j<rim.length;j++) {
    const a=rim[j],b=mid[j],d=mid[(j+rim.length-1)%rim.length]
    indices.push(a,b,d,b,center,d)
    seams.edges.set(edgeKey(newPoints[b],newPoints[d]),diagonal)
    faces.push(mask,mask)
  }
  const out=new T.BufferGeometry().setFromPoints(positions)
  out.setIndex(indices)
  for(const [name,attr] of Object.entries(geo.attributes)) {
    if(['position','normal','tangent'].includes(name)) continue
    const n=attr.itemSize,data=new Float32Array(positions.length*n)
    data.set(attr.array)
    weights.forEach((source,i)=>{
      for(let k=0;k<n;k++) for(const j of source) data[(pos.count+i)*n+k]+=data[j*n+k]/source.length
    })
    out.setAttribute(name,new T.BufferAttribute(data,n))
  }
  return rebuild({...item,geo:out,vertices:Uint8Array.from(bits),faces:Uint8Array.from(faces),seams},true)
}

// Operate on indexed triangles. Share new edge points between neighboring
// triangles, and add extrusion walls only along a selection's boundary.
function topology(item,{code,u,f},rings=1) {
  const {geo}=item,src=geo.index.array
  if(src.length>1800000) throw Error('Mesh refinement limit')
  const pos=geo.attributes.position,uv=geo.attributes.uv
  const points=Array.from({length:pos.count},(_,i)=>at(pos,i))
  const coords=Array.from({length:pos.count},(_,i)=>new T.Vector2().fromBufferAttribute(uv,i))
  const bits=Array.from(item.vertices||new Uint8Array(pos.count))
  const indices=[],faces=[],edges=new Map(),copies=new Map()
  const ids=item.seams&&Array.from(item.seams.points)
  const flags=ids&&new Map(item.seams.edges),newIds=new Map(),sources=[]
  const extra=channels.slice(2).filter(name=>name!=='uv'&&geo.attributes[name])
  let nextId=ids?ids.reduce((n,x)=>Math.max(n,x+1),0):0
  function duplicate(a,b) {
    if(extra.length) sources.push([a,b])
    if(!ids) return
    const k=edgeKey(ids[a],ids[b])
    if(!newIds.has(k)) newIds.set(k,nextId++)
    const id=newIds.get(k)
    ids.push(id)
    // Refinement replaces each edge with two edges. A former quad's
    // internal diagonal becomes ordinary unmarked triangle edges.
    const value=flags.get(k)&~diagonal
    if(a!==b&&value) {
      flags.set(edgeKey(ids[a],id),value)
      flags.set(edgeKey(id,ids[b]),value)
    }
  }
  function emit(a,b,c,mask) {indices.push(a,b,c);faces.push(mask)}
  const key=(a,b)=>Math.min(a,b)*pos.count+Math.max(a,b)
  const adjacent=new Map()
  function mid(a,b) {
    const k=key(a,b)
    if(edges.has(k)) return edges.get(k)
    const n=points.length
    duplicate(a,b)
    points.push(points[a].clone().lerp(points[b],.5))
    coords.push(coords[a].clone().lerp(coords[b],.5))
    bits.push(bits[a]&bits[b])
    edges.set(k,n)
    for(const [i,j] of [[a,b],[b,a]]) {
      if(!adjacent.has(i)) adjacent.set(i,[])
      adjacent.get(i).push(j)
    }
    return n
  }
  const center=new V(),chosen=[]
  for(let i=0;i<src.length;i+=3) if(selected(item.faces?.[i/3],u[0])) {
    chosen[i/3]=true
    for(let j=i;j<i+3;j++) copies.set(src[j],null)
  }
  // GenMesh::Extrude distributes the transform across all rings. Mode 2
  // uses the selected surface's average normal, mode 4 a fixed direction.
  const offset=new V(),scale=new V(1,1,1),rotation=new T.Euler()
  const local=code===0x90 || !!(u[2]&8)
  if(local) {
    for(const i of copies.keys()) center.add(points[i])
    center.divideScalar(copies.size||1)
  }
  if(code===0x9a) {
    const count=u[3],mode=u[2]&6
    if(mode===2) {
      for(const i of copies.keys()) offset.add(at(geo.attributes.normal,i))
      offset.normalize().multiply(vector(f,4))
    } else if(mode===4) offset.copy(vector(f,4))
    offset.divideScalar(count)
    for(let k=0;k<3;k++) scale.setComponent(k,Math.sign(f[7+k])*Math.abs(f[7+k])**(1/count))
    rotation.set(...vector(f,10).multiplyScalar(tau/count).toArray(),'ZYX')
  }
  // Mesh_Extrude retains the original normals across rings. Only the
  // final ring carries the selected cap. The intermediate walls stay put.
  if(copies.size*rings>1000000) throw Error('Mesh refinement limit')
  if(code===0x9a||code===0x90) for(let ring=0;ring<rings;ring++) {
    if(ring) newIds.clear()
    for(const i of copies.keys()) {
      const previous=copies.get(i)??i
      copies.set(i,points.length)
      duplicate(previous,previous)
      const v=points[previous].clone().sub(center)
      if(code===0x90) v.multiplyScalar(1-f[2]).addScaledVector(at(geo.attributes.normal,i),f[1])
      else {
        if((u[2]&6)===0||(u[2]&6)===6) {
            offset.copy(at(geo.attributes.normal,i))
            if(ring) offset.applyEuler(new T.Euler(...vector(f,10).multiplyScalar(tau*ring/u[3]).toArray(),'ZYX'))
            offset.multiply(vector(f,4)).divideScalar(u[3])
          }
        if(local) v.multiply(scale).applyEuler(rotation).add(offset)
        else v.add(offset).multiply(scale).applyEuler(rotation)
      }
      points.push(v.add(center))
      coords.push(coords[i].clone())
      bits.push(bits[i])
    }
  }
  for(let i=0;i<src.length;i+=3) {
    const a=src[i],b=src[i+1],c=src[i+2],mask=item.faces?.[i/3]||0
    if(!chosen[i/3]) emit(a,b,c,mask)
    else if(code===0xa3) emit(a,c,b,mask)
    else if(code===0x87) {
      const x=mid(a,b),y=mid(b,c),z=mid(c,a)
      emit(a,x,z,mask);emit(b,y,x,mask);emit(c,z,y,mask);emit(x,y,z,mask)
    } else if(code===0x90||code===0x9a) {
      emit(copies.get(a),copies.get(b),copies.get(c),mask)
      for(const [i,j] of [[a,b],[b,c],[c,a]]) {
        const k=ids?edgeKey(ids[i],ids[j]):key(i,j)
        if(ids&&flags.has(k)) flags.set(edgeKey(ids[copies.get(i)],ids[copies.get(j)]),flags.get(k))
        if(!edges.delete(k)) edges.set(k,[i,j])
      }
    }
  }
  if(code===0x87) {
    const old=points.slice()
    for(const [i,neighbors] of adjacent) {
      const avg=new V()
      for(const j of neighbors) avg.add(old[j])
      points[i]=old[i].clone().lerp(avg.divideScalar(neighbors.length),.375*f[1])
    }
  } else for(const [i,j] of edges.values()) {
    let a=i,b=j
    for(let ring=rings-1;ring>=0;ring--) {
      const c=copies.get(j)-ring*copies.size,d=copies.get(i)-ring*copies.size
      if(ids) flags.set(edgeKey(ids[a],ids[c]),diagonal)
      emit(a,b,c,u[1]);emit(a,c,d,u[1])
      a=d;b=c
    }
  }
  const out=new T.BufferGeometry().setFromPoints(points)
  out.setIndex(indices)
  out.setAttribute('uv',new T.Float32BufferAttribute(coords.flatMap(v=>v.toArray()),2))
  for(const name of extra) {
    const attr=geo.attributes[name]
    const size=attr.itemSize,data=new Float32Array(points.length*size)
    data.set(attr.array)
    sources.forEach(([a,b],i)=>{
      for(let j=0;j<size;j++) data[(pos.count+i)*size+j]=(data[a*size+j]+data[b*size+j])*.5
    })
    out.setAttribute(name,new T.BufferAttribute(data,size))
  }
  const seams=ids&&{points:Uint32Array.from(ids),edges:flags,tangents:!!geo.attributes.tangent}
  item={...item,geo:out,vertices:Uint8Array.from(bits),faces:Uint8Array.from(faces),seams}
  share(item,'position')
  return rebuild(item,true)
}

// Clip each indexed triangle, interpolating all corner attributes. Keep
// separate render vertices at UV seams but stitch the contour by position.
function cut(item,f,close) {
  const geo=item.geo.clone().applyMatrix4(item.m),idx=geo.index.array
  const normal=new V(1,0,0).applyEuler(new T.Euler(-tau*f[0],-tau*f[1],0,'XYZ'))
  const attrs=Object.keys(geo.attributes),data=Object.fromEntries(attrs.map(k=>[k,[]]))
  const indices=[],faces=[],bits=[],ids=[],points=new Map(),copies=new Map(),boundary=new Map()
  const point=i=>new V().fromArray(data.position,i*3)
  function corner(a,b,t) {
    const key=a===b?-1-a:edgeKey(a,b)
    if(copies.has(key)) return copies.get(key)
    for(const name of attrs) {
      const {array,itemSize:n}=geo.attributes[name]
      for(let j=0;j<n;j++) data[name].push(array[n*a+j]*(1-t)+array[n*b+j]*t)
    }
    const id=bits.length
    bits.push(item.vertices?.[a]&item.vertices?.[b])
    const p=point(id).toArray().map(x=>Math.round(x*1e6)).join()
    if(!points.has(p)) points.set(p,id)
    ids.push(points.get(p))
    copies.set(key,id)
    return id
  }
  function face(a,b,c,mask) {
    if(a===b||a===c||b===c) return
    indices.push(a,b,c)
    faces.push(mask)
  }
  const distance=Array.from({length:geo.attributes.position.count},(_,i)=>at(geo.attributes.position,i).dot(normal)+f[2])
  for(let i=0;i<idx.length;i+=3) {
    const polygon=[],slice=[]
    for(let j=0;j<3;j++) {
      const a=idx[i+j],b=idx[i+(j+1)%3],x=distance[a],y=distance[b]
      if(x>=0) polygon.push(corner(a,a,0))
      if((x>=0)!==(y>=0)) {
        const k=x===0?corner(a,a,0):y===0?corner(b,b,0):corner(a,b,x/(x-y))
        polygon.push(k)
        slice.push(ids[k])
      }
    }
    for(let j=2;j<polygon.length;j++) face(polygon[0],polygon[j-1],polygon[j],item.faces?.[i/3]||0)
    if(close&&slice.length===2&&slice[0]!==slice[1]) for(const j of [0,1]) {
      if(!boundary.has(slice[j])) boundary.set(slice[j],new Set())
      boundary.get(slice[j]).add(slice[1-j])
    }
  }
  const axis=new V().crossVectors(normal,Math.abs(normal.y)<.9?new V(0,1,0):new V(1,0,0)).normalize()
  const up=new V().crossVectors(axis,normal)
  for(const start of boundary.keys()) {
    let i=start
    const ring=[]
    do {
      ring.push(i)
      const next=boundary.get(i)?.values().next().value
      if(next===undefined) break
      boundary.get(i).delete(next)
      boundary.get(next).delete(i)
      i=next
    } while(i!==start)
    if(i!==start||ring.length<3) continue
    const path=ring.map(k=>new T.Vector2(point(k).dot(axis),point(k).dot(up)))
    const base=bits.length
    ring.forEach((k,j)=>{
      for(const name of attrs) {
        const n=geo.attributes[name].itemSize
        if(name==='normal') data[name].push(-normal.x,-normal.y,-normal.z)
        else if(name==='uv') data[name].push(...path[j].toArray())
        else data[name].push(...data[name].slice(n*k,n*k+n))
      }
      bits.push(bits[k])
      ids.push(k)
    })
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(path,[])) face(base+a,base+b,base+c,0)
  }
  const out=new T.BufferGeometry()
  for(const name of attrs) out.setAttribute(name,new T.Float32BufferAttribute(data[name],geo.attributes[name].itemSize))
  out.setIndex(indices)
  out.normalizeNormals()
  return {...item,geo:out,m:new T.Matrix4(),seams:{points:Uint32Array.from(ids),edges:new Map()},
    vertices:Uint8Array.from(bits),faces:Uint8Array.from(faces)}
}

export function modify(items,op,read) {
  const {code,u,f}=op
  const pixels=code===0x8f?read(op.inputs[1]):null
  const slots=code===0xad?items.filter(i=>i.slot).map(i=>({...i.slot,pos:new V().setFromMatrixPosition(i.m)})):[]
  const dir=new V().setFromSphericalCoords(1,(.25-f[4])*tau,f[3]*tau)
  const lights=code===0xad&&u[8]===2?slots:[{pos:vector(f),color:u[5],power:f[6],range:f[7]}]
  return items.map(item=>{
    if(!item.geo) return item
    if(code===0x8d) return cut(item,f,u[3])
    if(code===0xa1) return logic(item,u)
    if([0x85,0x86,0x94,0xa8,0xa2,0xa9,0xaa].includes(code)) return select(item,op)
    let geo=item.geo.clone().applyMatrix4(item.m)
    item={...item,geo,m:new T.Matrix4()}
    if([0x87,0x90,0x93,0x9a,0xa3].includes(code)) {
      const count=code===0x87?u[2]:code===0x9a?u[3]:1
      if(code===0x9a&&count>1&&count<=255&&[0,2,4].includes(u[2]&6)&&!(u[1]&u[0])&&!(u[2]&8))
        return topology(item,op,count)
      if(count>8) throw Error('Too many mesh refinements')
      for(let j=0;j<count;j++) item=code===0x87&&item.seams&&f[1]?
        subdivide(item,f[1],u[0]):topology(item,op)
      return item
    }
    const {position:p,uv,normal}=geo.attributes
    const mat=code===0xad?null:srt(f,1)
    if(code===0xa5&&item.seams&&(u[10]===0||u[10]===3)) return cubicProjection(item,mat,u[0],u[10]===0)
    // Mesh_Color accumulates irradiance. Unlit vertices start at black.
    if(code===0xad&&!geo.attributes.color)
      geo.setAttribute('color',new T.BufferAttribute(new Float32Array(p.count*3),3))
    for(let i=0;i<p.count;i++) {
      if(code!==0xad&&!selected(item.vertices?.[i],u[0])) continue
      const v=at(p,i),n=at(normal,i)
      if(code===0xad) {
        const color=at(geo.attributes.color,i)
        for(const light of lights) {
          const d=light.pos.clone().sub(v),r=d.length()
          const strength=u[8]===3?1:u[8]===0?n.dot(dir):r<light.range?n.dot(d)*(1/(r||1)-1/light.range):0
          if(strength>0) color.addScaledVector(new V(light.color>>16&255,light.color>>8&255,light.color&255),strength*light.power/255)
        }
        geo.attributes.color.setXYZ(i,color.x,color.y,color.z)
        continue
      }
      if(code===0xa5) {
        const {x,y,z}=v.applyMatrix4(mat)
        if(u[10]===1||u[10]===2) uv.setXY(i,.5-Math.atan2(x,z)/tau,u[10]===1?-y:.5-Math.atan2(y,Math.hypot(x,z))/Math.PI)
        else {
          n.transformDirection(mat)
          const a=Math.abs(n.x),b=Math.abs(n.y),c=Math.abs(n.z)
          uv.setXY(i,a>b&&a>c?z:x,b>a&&b>c?z:y)
        }
        continue
      }
      if(code===0x88) v.applyMatrix4(mat)
      if(code===0x8e) v.addScaledVector(n,f[1])
      if(code===0x91) {
        const q=v.clone().applyMatrix4(mat)
        v.addScaledVector(vector(f,10),noise((q.x+q.z*.43)/256,(q.y+q.z*.71)/256,256,0))
      }
      if(pixels) {
        const j=4*((Math.floor(64*uv.getY(i))&63)*64+(Math.floor(64*uv.getX(i))&63))
        v.addScaledVector(n.multiply(vector(f,1)),(pixels[j]+pixels[j+1]+pixels[j+2])/765-.5)
      }
      p.setXYZ(i,v.x,v.y,v.z)
    }
    share(item,code===0xad?'color':code===0xa5?'uv':'position')
    if(code===0xa5&&geo.attributes.tangent) tangents(geo,item.seams)
    geo.boundingBox=geo.boundingSphere=null
    return code===0xad||code===0xa5?item:rebuild(item)
  })
}
