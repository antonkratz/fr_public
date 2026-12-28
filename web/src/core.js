// The editor, headless tests and both self-contained HTML files use the same
// reactor. No WASI filesystem, window system or graphics imports are needed.
import {diagonal,edgeKey} from './crease.js'
import {BufferGeometry,BufferAttribute,Matrix4} from 'three'

async function load() {
  if(import.meta.url.startsWith('file:') && typeof process!=='undefined') {
    const {readFileSync}=await import('node:fs')
    return readFileSync(new URL('../.cache/werk.wasm',import.meta.url))
  }
  const url=import.meta.url.startsWith('data:')?
    JSON.parse(document.getElementById('files').textContent)['werk.wasm']:
    new URL('./werk.wasm',import.meta.url)
  const response=await fetch(url)
  if(!response.ok) throw Error('Cannot load werk.wasm')
  return response.arrayBuffer()
}
const {instance}=await WebAssembly.instantiate(await load(),{
  wasi_snapshot_preview1:{
    random_get(p,n) {
      crypto.getRandomValues(new Uint8Array(w.memory.buffer,p,n))
      return 0
    }
  }
})
const w=instance.exports
w._initialize()
w.init()

// Allocation can detach old memory views. Construct views after each call.
const floats=(p,n)=>new Float32Array(w.memory.buffer,p,n)
const bytes=(p,n)=>new Uint8Array(w.memory.buffer,p,n)
function set(values) {
  if(values.length>260) throw Error('Too many parameter words')
  const buffer=floats(w.params(),260)
  buffer.fill(0)
  buffer.set(values)
}

export function connect(ops) {
  const n=ops.length
  if(!n) return
  if(n>65536) throw Error('Too many operators on one page')
  const p=w.pageLayout(n)
  const rows=new Int32Array(w.memory.buffer,p,n*5)
  ops.forEach(({x,y,width,hidden,bypass},i)=>rows.set([x,y,width,+!!hidden,+!!bypass],i*5))
  const address=w.connectPage()
  const links=new Int32Array(w.memory.buffer,address)
  ops.forEach((op,i)=>{
    const start=links[i*2],count=links[i*2+1]
    op.inputs=Array.from(links.subarray(start,start+count),index=>ops[index])
  })
}

export const sceneCodes=new Set([0xc0,0xc2,0xc3,0xc4,0xc5,0xc6,0xc7,0xc9,0x181,0x185])
export function selectScene(f,count) {
  set(f)
  return w.selectScene(count)
}
export function applyPath(path,time,beat) {
  if(!path.bindSpline) return path(time,beat).matrix
  path.bindSpline()
  return new Matrix4().fromArray(floats(w.applyPath(time),16))
}
export function sceneMatrices(f,code,count=1) {
  set(f)
  const ptr=w.scene(code,count)
  if(!ptr) throw Error('Invalid scene count')
  return floats(ptr,16*count).slice()
}
export function matrix(f,i=0,code=0) {
  const values=floats(w.params(),9)
  for(let k=0;k<9;k++) values[k]=f[i+k]
  return new Matrix4().fromArray(floats(w.scene(code,1),16))
}

export function sceneLight(f) {
  const m=new Matrix4().fromArray(sceneMatrices(f,0xc4))
  return {m,range:floats(w.params(),11)[10]}
}
export function relative(m,op,f,index=0) {
  set(f)
  floats(w.params()+64,16).set(m.elements)
  const result=floats(w.relative(op.code,index),16)
  // Collinear limb axes or a zero target can have no defined orientation.
  if(result.every(Number.isFinite)) m.fromArray(result)
}
export const pathCodes=new Set([0x18,0x1c])
let currentPath
export function blobPath(doc,op,scale) {
  if(!op.blob||op.blob<64) throw Error('Missing Spline data at #'+op.id)
  const header=new DataView(doc.buffer,op.blobOffset,64)
  const count=header.getUint32(0,true),mode=header.getUint32(12,true)
  if(mode>5 || !count || count>1000000 || count*36+64>op.blob)
    throw Error('Invalid Spline keys at #'+op.id)
  const data=new Uint8Array(doc.buffer,op.blobOffset,64+36*count)
  function bind() {
    if(currentPath===bind) return
    const size=64+36*Math.max(2,count)
    const ptr=w.pathBuffer(size)
    const dst=bytes(ptr,size)
    dst.set(data)
    if(count===1) {
      // Calc interpolates between two keys. Hold a single key constant.
      dst.copyWithin(100,64,100)
      dst[0]=2
      floats(ptr,34)[17]=0
      floats(ptr,34)[26]=1
    }
    if(scale) set(scale.f)
    w.bindPath(+!!scale)
    currentPath=bind
  }
  function sample(time) {
    bind()
    const m=w.evalPath(time)
    return {matrix:new Matrix4().fromArray(floats(m,16)),zoom:floats(w.params(),1)[0]}
  }
  sample.bindSpline=bind
  return sample
}

export function particles(f,count,curve,path) {
  path?.bindSpline?.()
  if(curve) loadCurves([curve])
  set(f)
  const p=w.particles(count,+!!curve,path?.bindSpline?2:+!!path)
  if(!p) throw Error('Invalid particle count')
  return {matrices:floats(p,count*16).slice(),fractions:floats(w.phase(),count).slice()}
}

function loadCurves(list) {
  let count=0
  for(const curve of list) for(const k of curve?.keys||[]) count+=k?.length||0
  if(count>2000000) throw Error('Too many animation keys')
  const p=w.reserveKeys(count),output=floats(p,count*2)
  let index=0
  list.forEach((curve,i)=>{
    for(let c=0;c<4;c++) {
      const keys=curve?.keys[c]||[]
      w.channel(i,curve?.interpolation||0,c,index,keys.length)
      for(const key of keys) {
        output[2*index]=key[0]
        output[2*index+1]=key[1]
        index++
      }
    }
  })
}
export function spline(curve,time) {
  if(!curve) return [0,0,0,0]
  loadCurves([curve])
  return Array.from(floats(w.sample(time),4))
}

const programs=new WeakMap()
function compile(op) {
  const names=[],stores=new Set()
  let event=false
  for(const [i,a] of op.program.entries()) {
    const {byte,param=0,value}=a
    if(byte===23||byte===25) new Uint32Array(w.memory.buffer,w.params(),1)[0]=
      byte===23?value:names.push(value)-1
    else if([22,24,29,30].includes(byte)) set(value)
    if(byte===26) event=true
    if(byte>=128&&byte<144) stores.add(param)
    if(!w.instruction(i,a.x,a.y,a.width,byte,param,a.auto||0))
      throw Error('Invalid animation instruction at #'+op.id)
  }
  const n=w.connect(op.program.length)
  const result={code:bytes(w.program(),n).slice(),names,event,stores}
  programs.set(op.program,result)
  return result
}
export function animate(op,vars,curves,eventCurve) {
  if(!op.program?.length) return op.f
  const {code,names,event,stores}=programs.get(op.program)||compile(op)
  const list=names.map(name=>curves?.get(name))
  if(event) list.push(curves?.get(eventCurve))
  if(list.length) loadCurves(list)
  const v=floats(w.variables(),128)
  v.fill(0)
  for(let i=0;i<32;i++) {
    if(vars[i]) v.set(vars[i],i*4)
    else if(i>=28) v[4*i+i-28]=1
  }
  bytes(w.program(),code.length).set(code)
  set(op.f)
  const result=floats(w.execute(event?names.length:-1),op.f.length).slice()
  for(const i of stores) vars[i]=Array.from(v.subarray(i*4,i*4+4))
  return result
}

const originals=new WeakMap()
export function originalPixels(rgba) { return originals.get(rgba) }
export const bitmapCodes=new Set([0x21,0x22,0x23,0x24,0x27,0x28,0x29,0x2a,0x2b,0x2c,0x2d,0x2e,0x2f,0x30,
  0x32,0x33,0x34,0x35,0x36,0x37,0x38,0x39,0x3b,0x3c,0x3d,0x3e,0x43])
const sources=new Set([0x21,0x22,0x32,0x34,0x3d])
function upload(index,n,rgba) {
  const p=w.pixels(index,n,n)
  const dst=new Uint16Array(w.memory.buffer,p,n*n*4)
  const original=originals.get(rgba)
  if(original) dst.set(original)
  else for(let i=0;i<dst.length;i++) dst[i]=rgba[i+(i%4===0?2:i%4===2?-2:0)]*257>>1
}
export function bitmap(op,n,a,b,c) {
  const size=Math.log2(n)
  if(!Number.isInteger(size)||size<0||size>12) throw Error('Invalid bitmap size')
  if(!sources.has(op.code)) upload(0,n,a)
  if([0x24,0x2a,0x2d,0x30,0x43].includes(op.code)) upload(1,n,b)
  if(op.code===0x2a) upload(2,n,c)
  set(op.f)
  const p=w.bitmap(op.code,size,size)
  if(!p) throw Error('Invalid bitmap parameters at #'+op.id+' (0x'+op.code.toString(16)+')')
  const raw=new Uint16Array(w.memory.buffer,p,n*n*4).slice()
  const rgba=new Uint8ClampedArray(raw.length)
  for(let i=0;i<raw.length;i+=4) {
    rgba[i]=raw[i+2]>>7
    rgba[i+1]=raw[i+1]>>7
    rgba[i+2]=raw[i]>>7
    rgba[i+3]=raw[i+3]>>7
  }
  originals.set(rgba,raw)
  return rgba
}

// GenMesh uses edge numbers with the direction in the low bit. Multiple
// vertices at a crease share First (position), with their own other channels.
export const legacyPrimitives=new Set([0x81,0x82,0x83,0x84,0x9d])
export const legacyModifiers=new Set([0x85,0x86,0x87,0x88,0x89,0x8c,0x8e,0x8f,0x91,0x93,0x94,
  0xa0,0xa1,0xa2,0xa3,0xa4,0xa5,0xa6,0xa8,0xa9,0xaa,0xab])
function displacement(node,read) {
  const image=read(node.inputs[1])
  upload(0,Math.sqrt(image.length/4),image)
}
export function legacyMesh(op,trackEdges=false,chain=[],read) {
  set(op.f)
  let count=w.legacyPrimitive(op.code)
  if(!count) throw Error('Invalid mesh parameters at #'+op.id+' (0x'+op.code.toString(16)+')')
  for(const node of chain) {
    if(node.code===0x8f) displacement(node,read)
    set(node.f)
    count=w.legacyModify(node.code)
    if(!count) throw Error('Invalid mesh modifier at #'+node.id)
  }
  const words=(ptr,n)=>new Int32Array(w.memory.buffer,ptr,n)
  const data=floats(w.vertexBuffer(),count*20)
  const vertex=words(w.meshVertices(),count*8)
  const face=words(w.meshFaces(),w.meshFaceCount()*6)
  const edge=words(w.meshEdges(),w.meshEdgeCount()*12)
  const colors=chain.some(node=>node.code===0x89&&(node.u[11]&15)===3)?[]:null
  const vertices=[],faces=[],points=[],edges=new Map(),indices=[],p=[],n=[],uv=[]
  const remap=new Int32Array(count).fill(-1)
  function corner(id) {
    if(remap[id]!==-1) return remap[id]
    const first=vertex[id*8+2],pos=first*20,base=id*20
    p.push(data[pos],data[pos+1],data[pos+2])
    n.push(data[base+4],data[base+5],data[base+6])
    uv.push(data[base+16],data[base+17])
    if(colors) colors.push(data[base+12],data[base+13],data[base+14])
    vertices.push(vertex[id*8]&255)
    points.push(first)
    return remap[id]=points.length-1
  }
  for(let k=0;k<face.length;k+=6) if(face[k+1]) {
    let e=face[k+2]
    const polygon=[]
    do {
      if(e<0 || e>=edge.length/6 || polygon.length>edge.length/6) throw Error('Invalid edge loop')
      const start=(e>>1)*12,side=e&1
      polygon.push(corner(edge[start+7+side]))
      if(trackEdges) {
        const a=vertex[edge[start+7]*8+2],b=vertex[edge[start+8]*8+2]
        const flags=(edge[start]&255)|((edge[start+11]&510)<<7)
        if(flags) edges.set(edgeKey(a,b),flags)
      }
      e=edge[start+1+side]
    } while(e!==face[k+2])
    for(let j=2;j<polygon.length;j++) {
      indices.push(polygon[0],polygon[j-1],polygon[j])
      faces.push(face[k]&255)
      if(trackEdges && j>2) edges.set(edgeKey(points[polygon[0]],points[polygon[j-1]]),diagonal)
    }
  }
  const geo=new BufferGeometry()
  for(const [name,array,size] of [['position',p,3],['normal',n,3],['uv',uv,2]])
    geo.setAttribute(name,new BufferAttribute(Float32Array.from(array),size))
  if(colors) geo.setAttribute('color',new BufferAttribute(Float32Array.from(colors),3))
  geo.setIndex(indices)
  const seams=trackEdges?{points:Uint32Array.from(points),edges}:null
  return {geo,seams,vertices:Uint8Array.from(vertices),faces:Uint8Array.from(faces)}
}

// Keep the polygon list, seam faces, both UV sets and selection flags while
// evaluating a chain. Triangulate only when handing the result to WebGL.
export const primitives=new Set([0x100,0x101,0x102,0x103,0x104,0x105])
export const modifiers=new Set([0x112,0x113,0x114,0x115,0x120,0x121,0x122,0x123,0x124,0x125,0x126,0x12a,0x131,0x132])
export function minMesh(chain,read) {
  for(const op of chain) {
    if(op.code===0x123) displacement(op,read)
    set(op.f)
    if(!(primitives.has(op.code)?w.primitive(op.code):w.modify(op.code)))
      throw Error('Invalid mesh parameters at #'+op.id)
  }
  const nv=w.vertexCount(),nf=w.faceCount(),vp=w.vertices(),fp=w.faces()
  const v=floats(vp,21*nv),vb=bytes(vp,84*nv)
  const faces32=new Uint32Array(w.memory.buffer,fp,21*nf),fb=bytes(fp,84*nf)
  const geo=new BufferGeometry(),vertices=new Uint8Array(nv),indices=[],faces=[]
  const attribute=(name,start,n)=>{
    const a=new Float32Array(nv*n)
    for(let j=0;j<nv;j++) for(let k=0;k<n;k++) a[n*j+k]=v[21*j+start+k]
    geo.setAttribute(name,new BufferAttribute(a,n))
  }
  attribute('position',2,3)
  attribute('normal',5,3)
  attribute('uv',11,2)
  attribute('uv1',13,2)
  for(let j=0;j<nv;j++) vertices[j]=vb[84*j]
  for(let i=0;i<nf;i++) {
    const count=fb[84*i+1],base=21*i+5
    if(!fb[84*i+2]) continue
    for(let j=2;j<count;j++) {
      indices.push(faces32[base],faces32[base+j-1],faces32[base+j])
      faces.push(fb[84*i])
    }
  }
  geo.setIndex(indices)
  return {geo,vertices,faces:Uint8Array.from(faces)}
}
