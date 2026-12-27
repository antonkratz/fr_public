// GenMesh stores positions once, but a face corner may have its own normal,
// tangent, colors and UVs. Three.js has one index for all of those attributes.
// Keep the logical point IDs and the edge flags alongside the render indices.
import * as T from 'three'

export const channels=['normal','tangent','color','color1','uv','uv1','uv2','uv3']
// Low byte: edge selection masks. Next byte: one bit per attribute.
export const diagonal=0x10000
const normal=0x100,tangent=0x200,uv0=0x1000
export const edgeKey=(a,b)=>Math.min(a,b)*0x4000000+Math.max(a,b)
const next=i=>i%3===2?i-2:i+1
const prev=i=>i%3===0?i+2:i-1

// Only the primitive knows which vertices are copies at its texture seams.
// Never weld by position after deformation or between separate meshes.
export function primitiveEdges(geo) {
  const {position,uv,normal:n}=geo.attributes,idx=geo.index.array
  const points=Uint32Array.from({length:position.count},(_,i)=>i)
  const edges=new Map(),p=geo.parameters
  let start=0,end=idx.length
  if(geo.type==='CylinderGeometry') {
    const w=p.radialSegments,h=p.heightSegments
    for(let y=0;y<=h;y++) points[y*(w+1)+w]=y*(w+1)
    end=6*w*h
    if(!p.openEnded) for(let side=0;side<2;side++) {
      const base=(w+1)*(h+1)+side*(2*w+1)
      points.fill(base,base,base+w)
      for(let x=0;x<=w;x++) points[base+w+x]=side*h*(w+1)+x%w
    }
  } else if(geo.type==='SphereGeometry') {
    const w=p.widthSegments,h=p.heightSegments
    for(let y=0;y<=h;y++) {
      const first=y*(w+1)
      if(y===0||y===h) points.fill(first,first,first+w+1)
      else points[first+w]=first
    }
    start=3*w
    end-=3*w
  } else if(geo.userData.ring) {
    const {tx,ty,closed}=geo.userData.ring
    for(let y=0;y<=ty;y++) for(let x=0;x<=tx;x++)
      points[y*(tx+1)+x]=(y%ty)*(tx+1)+(closed?x%tx:x)
    end=6*tx*ty
    if(!closed) for(let i=0;i<ty;i++) {
      const base=(tx+1)*(ty+1)+i
      points[base]=i*(tx+1)
      points[base+ty]=i*(tx+1)+tx
    }
  } else if(geo.type==='TorusGeometry') {
    const w=p.tubularSegments,h=p.radialSegments
    for(let y=0;y<=h;y++) for(let x=0;x<=w;x++) points[y*(w+1)+x]=(y%h)*(w+1)+x%w
  } else if(geo.type==='BoxGeometry') {
    const seen=new Map()
    for(let i=0;i<points.length;i++) {
      const key=[position.getX(i),position.getY(i),position.getZ(i)].join(',')
      if(!seen.has(key)) seen.set(key,i)
      points[i]=seen.get(key)
    }
  } else if(geo.type!=='PlaneGeometry') end=0
  // Each grid quad is emitted as (a,b,d), (b,c,d). Its diagonal is
  // internal to a Werk face, even after a bend makes it non-planar.
  for(let i=start;i+5<end;i+=6)
    edges.set(edgeKey(points[idx[i+1]],points[idx[i+2]]),diagonal)
  const state={points,edges}
  forEdges(idx,state,(key,i,j)=>{
    if(j<0) return
    const a=idx[i],b=idx[next(j)],c=idx[next(i)],d=idx[j]
    if(a===b&&c===d) return
    const differs=(attr,x,y)=>Math.abs(attr.getX(x)-attr.getX(y))>1e-5||
      Math.abs(attr.getY(x)-attr.getY(y))>1e-5||
      (attr.itemSize>2&&Math.abs(attr.getZ(x)-attr.getZ(y))>1e-5)
    let flags=edges.get(key)||0
    if(geo.type==='BoxGeometry'&&geo.userData.smooth) flags|=uv0
    else if(differs(n,a,b)||differs(n,c,d)) flags|=normal|tangent
    if(differs(uv,a,b)||differs(uv,c,d)) flags|=uv0
    if(flags) edges.set(key,flags)
  })
  return state
}

// Each index is also the corner where a directed edge starts.
export function forEdges(idx,{points},visit) {
  const open=new Map()
  for(let i=0;i<idx.length;i++) {
    const a=points[idx[i]],b=points[idx[next(i)]],key=edgeKey(a,b)
    const other=open.get(key)
    if(other===undefined) open.set(key,i)
    else {
      open.delete(key)
      visit(key,other,i)
    }
  }
  for(const [key,i] of open) visit(key,i,-1)
}

export function selectEdges(item,hit,mark,random) {
  const idx=item.geo.index.array,state=item.seams
  const edges=new Map(state.edges)
  forEdges(idx,state,(key,i)=>{
    const flags=edges.get(key)||0
    if(flags&diagonal) return
    const on=random?random():hit[idx[i]]&&hit[idx[next(i)]]
    const value=mark(flags,on)
    if(value) edges.set(key,value)
    else edges.delete(key)
  })
  return {...state,edges}
}

// Selection applies to the whole original polygon, including both triangles
// of a quad. A seeded random selection takes one sample per face.
export function selectFaces(item,hit,random) {
  const idx=item.geo.index.array
  const faces=new Uint8Array(idx.length/3)
  const pair=new Int32Array(faces.length).fill(-1)
  if(item.seams) forEdges(idx,item.seams,(key,i,j)=>{
    if(j>=0&&(item.seams.edges.get(key)&diagonal)) {
      const a=Math.floor(i/3),b=Math.floor(j/3)
      pair[a]=b
      pair[b]=a
    }
  })
  const inside=i=>hit[idx[i]]&&hit[idx[i+1]]&&hit[idx[i+2]]
  for(let i=0;i<faces.length;i++) {
    const other=pair[i]
    if(other>=0&&other<i) continue
    faces[i]=random?random():inside(3*i)&&(other<0||inside(3*other))
    if(other>=0) faces[other]=faces[i]
  }
  return faces
}

// GenMesh::Triangulate type 0 inserts the mean of the face corners.
// Subsequent selections can move that vertex independently of the rim.
export function triangulate(item,[mask,threshold,type]) {
  if(threshold>4) return item
  const {geo,seams}=item,idx=geo.index.array
  const edges=new Map(seams.edges),fans=new Map()
  forEdges(idx,seams,(key,i,j)=>{
    if(j<0||!(edges.get(key)&diagonal)||(mask&&!(item.faces?.[Math.floor(i/3)]&mask))) return
    edges.delete(key)
    if(!type) {
      const rim=[idx[i],idx[prev(j)],idx[j],idx[prev(i)]]
      fans.set(Math.floor(i/3),rim)
      fans.set(Math.floor(j/3),null)
    }
  })
  if(!fans.size) return {...item,seams:{...seams,edges}}
  const count=geo.attributes.position.count,points=new Uint32Array(count+fans.size/2)
  points.set(seams.points)
  const result=new T.BufferGeometry(),indices=[],faces=[],vertices=new Uint8Array(points.length)
  if(item.vertices) vertices.set(item.vertices)
  for(const [name,attr] of Object.entries(geo.attributes)) {
    const data=new attr.array.constructor(points.length*attr.itemSize)
    data.set(attr.array)
    result.setAttribute(name,new T.BufferAttribute(data,attr.itemSize,attr.normalized))
  }
  let center=count
  for(let i=0;i<idx.length/3;i++) {
    const rim=fans.get(i),flags=item.faces?.[i]||0
    if(rim===null) continue
    if(!rim) {
      indices.push(idx[3*i],idx[3*i+1],idx[3*i+2])
      faces.push(flags)
      continue
    }
    points[center]=center
    for(const {array,itemSize:n} of Object.values(result.attributes))
      for(let c=0;c<n;c++) for(const v of rim) array[center*n+c]+=array[v*n+c]*.25
    for(let j=0;j<4;j++) {
      indices.push(rim[j],rim[(j+1)%4],center)
      faces.push(flags)
    }
    center++
  }
  result.setIndex(indices)
  return {...item,geo:result,vertices,faces:Uint8Array.from(faces),seams:{...seams,edges,points}}
}

// GenMesh::CubicProjection selects whole faces by their dominant axis
// and splits the UV channel where neighboring projections disagree.
export function cubicProjection(item,mat,mask,real) {
  const {geo,seams}=item,idx=geo.index.array,p=geo.attributes.position
  const axes=new Int8Array(idx.length/3)
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),n=a.clone()
  for(let i=0;i<idx.length;i+=3) {
    if(mask&&!(item.faces?.[i/3]&mask)) continue
    T.Triangle.getNormal(a.fromBufferAttribute(p,idx[i]),b.fromBufferAttribute(p,idx[i+1]),
      c.fromBufferAttribute(p,idx[i+2]),n)
    let axis=Math.abs(n.y)>Math.abs(n.x)?2:1
    if(Math.abs(n.z)>Math.abs(n.getComponent(axis-1))) axis=3
    axes[i/3]=n.getComponent(axis-1)>0?axis:-axis
  }
  const edges=new Map(seams.edges)
  forEdges(idx,seams,(key,i,j)=>{
    if(j>=0&&(edges.get(key)&diagonal)) axes[Math.floor(j/3)]=axes[Math.floor(i/3)]
  })
  forEdges(idx,seams,(key,i,j)=>{
    if(j>=0&&axes[Math.floor(i/3)]!==axes[Math.floor(j/3)]) edges.set(key,(edges.get(key)||0)|uv0)
  })
  item=split({...item,seams:{...seams,edges}})
  const {position,uv}=item.geo.attributes
  item.geo.index.array.forEach((v,i)=>{
    const axis=axes[Math.floor(i/3)]
    if(!axis) return
    const sign=real?Math.sign(axis):1
    const {x,y,z}=a.fromBufferAttribute(position,v).applyMatrix4(mat)
    if(Math.abs(axis)===1) a.set(z*sign,-y,0)
    else if(Math.abs(axis)===2) a.set(x,-z*sign,0)
    else a.set(-x*sign,-y,0)
    uv.setXY(v,a.x,a.y)
  })
  if(item.geo.attributes.tangent) tangents(item.geo,item.seams)
  return item
}

export function smoothAngle(item,angle) {
  if(!item.seams) return item
  const {index,attributes:{position}}=item.geo
  const edges=new Map(item.seams.edges),limit=Math.cos(angle*Math.PI/2)
  const face=i=>{
    const j=i-i%3
    const vertex=k=>new T.Vector3().fromBufferAttribute(position,index.getX(k))
    return T.Triangle.getNormal(vertex(j),vertex(j+1),vertex(j+2),new T.Vector3())
  }
  forEdges(index.array,item.seams,(key,i,j)=>{
    const flags=edges.get(key)||0
    if(j>=0&&!(flags&diagonal)&&Math.abs(face(i).dot(face(j)))<limit)
      edges.set(key,flags|normal|tangent|1)
  })
  return rebuild(split({...item,seams:{...item.seams,edges,tangents:true}}))
}

export function crease(item,{code,u}) {
  const [mask,what,type]=u,bit=0x100<<what
  const idx=item.geo.index.array,state=item.seams
  const edges=new Map(state.edges)
  const face=i=>i>=0&&(!mask||!!(item.faces?.[Math.floor(i/3)]&mask))
  forEdges(idx,state,(key,i,j)=>{
    const flags=edges.get(key)||0
    if(flags&diagonal) return
    const selected=type===0?face(i)!==face(j):type===1?!mask||!!(flags&mask):face(i)||face(j)
    if(!selected) return
    const value=code===0x8a?flags|bit:flags&~bit
    if(value) edges.set(key,value)
    else edges.delete(key)
  })
  const seams={...state,edges,tangents:state.tangents||what===1}
  item={...item,seams}
  if(code===0x8b&&what>=2&&item.geo.attributes[channels[what]]) {
    item.geo=item.geo.clone()
    share(item,channels[what])
  }
  item=split(item)
  if(code===0x8a&&mask) {
    const {geo}=item,vertices=item.vertices||new Uint8Array(geo.attributes.position.count)
    for(let i=0;i<vertices.length;i++) vertices[i]&=~mask
    geo.index.array.forEach((x,i)=>{if(face(i)) vertices[x]|=mask})
    item.vertices=vertices
  }
  if(what===0) return rebuild(item)
  if(what===1||what===4&&item.geo.attributes.tangent) directions(item.geo,item.seams,true)
  return item
}

// Connected corners around a point form a smoothing group. Build a
// separate partition for each channel so a UV cut cannot split lighting.
function groups(idx,state,mask) {
  const parent=Uint32Array.from({length:idx.length},(_,i)=>i)
  function root(i) {
    while(parent[i]!==i) {
      parent[i]=parent[parent[i]]
      i=parent[i]
    }
    return i
  }
  function join(i,j) {
    const a=root(i),b=root(j)
    if(a!==b) parent[b]=a
  }
  forEdges(idx,state,(key,i,j)=>{
    if(j<0||(state.edges.get(key)&mask)) return
    if(state.points[idx[i]]===state.points[idx[j]]) {
      join(i,j);join(next(i),next(j))
    } else {
      join(i,next(j));join(next(i),j)
    }
  })
  for(let i=0;i<idx.length;i++) parent[i]=root(i)
  return parent
}

// Attribute edits may produce different values on render vertices that
// represent one Werk value. Average each distinct contribution once.
export function share(item,name) {
  if(!item.seams) return
  const {geo,seams}=item,idx=geo.index.array,attr=geo.attributes[name]
  const group=name==='position'?null:groups(idx,seams,0x100<<channels.indexOf(name))
  const count=new Uint32Array(group?idx.length:seams.points.reduce((n,id)=>Math.max(n,id+1),0))
  const size=attr.itemSize,values=new Float64Array(count.length*size)
  const seen=new Uint8Array(attr.count)
  for(let i=0;i<idx.length;i++) {
    const x=idx[i]
    if(seen[x]) continue
    seen[x]=1
    const g=group?group[i]:seams.points[x]
    count[g]++
    for(let k=0;k<size;k++) values[g*size+k]+=attr.array[x*size+k]
  }
  for(let i=0;i<idx.length;i++) {
    const x=idx[i],g=group?group[i]:seams.points[x]
    if(count[g]>1) for(let k=0;k<size;k++) attr.array[x*size+k]=values[g*size+k]/count[g]
  }
}

function split(item) {
  const {geo:src,seams}=item,idx=src.index.array
  const corners=groups(idx,seams,0xff00),ids=new Map(),take=[]
  const indices=Array.from(corners,(group,i)=>{
    if(!ids.has(group)) {
      ids.set(group,take.length)
      take.push(idx[i])
    }
    return ids.get(group)
  })
  const geo=new T.BufferGeometry()
  geo.setIndex(indices)
  for(const [name,a] of Object.entries(src.attributes)) {
    const attr=new T.BufferAttribute(new a.array.constructor(take.length*a.itemSize),a.itemSize,a.normalized)
    for(let i=0;i<take.length;i++) attr.copyAt(i,a,take[i])
    geo.setAttribute(name,attr)
  }
  const vertices=item.vertices&&Uint8Array.from(take,i=>item.vertices[i])
  const points=Uint32Array.from(take,i=>seams.points[i])
  return {...item,geo,vertices,seams:{...seams,points}}
}

// GenMesh::CalcNormals weights each corner by the two squared edge lengths.
// Use polygon neighbors instead of giving a quad's diagonal two votes.
function directions(geo,state,isTangent) {
  const idx=geo.index.array,{position,uv,normal:n}=geo.attributes
  const group=groups(idx,state,isTangent?tangent|uv0:normal)
  const sums=new Float64Array(idx.length*3)
  const bitangents=isTangent&&new Float64Array(sums.length)
  const a=new T.Vector3(),b=new T.Vector3(),v=new T.Vector3(),p=new T.Vector3()
  const other=new Int32Array(idx.length).fill(-1)
  forEdges(idx,state,(key,i,j)=>{
    if(j>=0&&(state.edges.get(key)&diagonal)) {other[i]=j;other[j]=i}
  })
  for(let i=0;i<idx.length;i++) {
    if(other[i]>=0) continue
    let back=prev(i)
    if(other[back]>=0) back=prev(other[back])
    const x=idx[i],y=idx[next(i)],z=idx[back]
    p.fromBufferAttribute(position,x)
    a.fromBufferAttribute(position,y).sub(p)
    b.fromBufferAttribute(position,z).sub(p)
    if(isTangent) {
      const dy=uv.getY(y)-uv.getY(x),dz=uv.getY(z)-uv.getY(x)
      const ux=uv.getX(y)-uv.getX(x),uz=uv.getX(z)-uv.getX(x)
      const det=ux*dz-uz*dy
      if(Math.abs(det)<1e-20) continue
      p.copy(b).multiplyScalar(ux).addScaledVector(a,-uz).multiplyScalar(Math.sign(det)).normalize()
      const k=group[i]*3
      bitangents[k]+=p.x;bitangents[k+1]+=p.y;bitangents[k+2]+=p.z
      v.copy(a).multiplyScalar(dz).addScaledVector(b,-dy).multiplyScalar(Math.sign(det)).normalize()
    } else {
      const weight=a.lengthSq()*b.lengthSq()
      if(weight<1e-20) continue
      v.crossVectors(a,b).divideScalar(weight)
    }
    const k=group[i]*3
    sums[k]+=v.x;sums[k+1]+=v.y;sums[k+2]+=v.z
  }
  const width=isTangent?4:3
  const dest=new T.BufferAttribute(new Float32Array(position.count*width),width)
  for(let i=0;i<idx.length;i++) {
    const x=idx[i]
    v.fromArray(sums,group[i]*3)
    if(isTangent) {
      a.fromBufferAttribute(n,x)
      v.addScaledVector(a,-a.dot(v))
    }
    v.normalize()
    dest.setXYZ(x,v.x,v.y,v.z)
    if(isTangent) dest.setW(x,b.crossVectors(a,v).dot(p.fromArray(bitangents,group[i]*3))<0?-1:1)
  }
  geo.setAttribute(isTangent?'tangent':'normal',dest)
}

export function rebuild(item,splitCorners=false) {
  if(!item.seams) {
    item.geo.computeVertexNormals()
    return item
  }
  if(splitCorners) item=split(item)
  directions(item.geo,item.seams,false)
  if(item.geo.attributes.tangent||item.seams.tangents) directions(item.geo,item.seams,true)
  return item
}

export function tangents(geo,state) {
  if(state) directions(geo,state,true)
  else geo.computeTangents()
}
