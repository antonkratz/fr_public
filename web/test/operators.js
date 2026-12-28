// No demo files or GPU. Compare the same browser entry points that the editor
// calls against the independent, direct C++ invocations in wasm/reference.cpp.
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Matrix4} from 'three'
import {bitmapReader} from '../src/bitmap.js'
import {cameraPath} from '../src/paths.js'
import {applyPath,selectScene,pathCodes,sceneCodes,legacyMesh,legacyPrimitives,legacyModifiers,originalPixels,minMesh,animate,spline,sceneMatrices,relative,sceneLight,particles,
  bitmapCodes,primitives,modifiers} from '../src/core.js'

const classes=JSON.parse(readFileSync('dist/classes.json'))
const ref=execFileSync('.cache/reference',{stdio:['ignore','pipe','inherit'],maxBuffer:16<<20})
let offset=0,checks=0,fixtures=0,maxError=0,label=''
const seen=new Set()
function op(code,values,inputs=[]) {
  const {types,name}=classes[code]
  label=name+' (0x'+code.toString(16)+')'
  assert.equal(values.length,types.length,label)
  const f=new Float32Array(values.length),u=new Uint32Array(f.buffer)
  values.forEach((value,i)=>{ (/[feg]/.test(types[i])?f:u)[i]=value })
  fixtures++
  seen.add(code)
  return {name,code,inputs,f,u}
}
function exact(x,n=4) {
  const expected=ref.readUIntLE(offset,n)
  if(x!==expected) assert.fail(label+' at byte '+offset+' got '+x+', expected '+expected)
  offset+=n
  checks++
}
function close(values) {
  for(const x of values) {
    const expected=ref.readFloatLE(offset),err=Math.abs(x-expected)
    if(!(Number.isFinite(err)&&err<=2e-6*Math.max(1,Math.abs(expected))))
      assert.fail(label+' at byte '+offset+' got '+x+', expected '+expected)
    maxError=Math.max(maxError,err)
    offset+=4
    checks++
  }
}
function texture(node) {
  const rgba=bitmapReader({names:new Map()},32)(node)
  label=classes[node.code].name
  const raw=originalPixels(rgba)
  assert.equal(raw.length,4096)
  for(const lane of raw) exact(lane,2)
  return rgba
}
const a=0xff203245,b=0xffe2ba88,c=0xff789ace
const base=op(0x34,[5,5,a,b,.25,.125,1,0])
const layer=op(0x21,[5,5,c])
assert.deepEqual([...texture(layer).slice(0,4)],[120,154,206,255])
texture(base)
for(let mode=0;mode<4;mode++) texture(op(0x22,[5,5,1,4,.625,77,mode,1.25,1,a,b]))
texture(op(0x32,[5,5,a,b,c,19,43,2,1,3,.05,42,.5]))
texture(op(0x3d,[5,5,a,b,c,.15,.1,6,3,77,23,8,.5,1]))
for(let mode=0;mode<6;mode++) texture(op(0x23,[mode,c],[base]))
for(let mode=0;mode<11;mode++) texture(op(0x24,[mode],[base,layer]))
for(let mode=0;mode<4;mode++) texture(op(0x2a,[mode],[base,layer,base]))
for(let mode=0;mode<2;mode++) texture(op(mode?0x27:0x39,[.2,.5,.3,.4,.1,.15,c,.9,1,1,mode],[base]))
texture(op(0x28,[a,c,1000,13],[base]))
texture(op(0x29,[18,.08,.12,1],[base]))
texture(op(0x2b,[.125,.75,1,1],[base]))
texture(op(0x2c,[.25,1,1,.5,.5,0,0,0],[base]))
texture(op(0x2d,[.25,3],[base,layer]))
texture(op(0x2e,[1,3],[base]))
assert.deepEqual([...texture(op(0x2e,[1,1],[layer])).slice(0,4)],[255,128,128,255])
texture(op(0x2f,[2,.5,.5,1,0,.5,a,b,.125,1,1],[base]))
texture(op(0x30,[2,.5,.5,1,0,.5,a,b,.125,1,1,c,4,.25],[base,layer]))
texture(op(0x33,[0,2],[base]))
texture(op(0x35,[3,a,b],[base]))
texture(op(0x36,[.125,1,1,.5,.5,0,c,2,3,0xffffffff],[base]))
// A zero scale skips the first linear copy. Later copies have negative scale.
texture(op(0x36,[0,0,1,.5,.5,0,0xffffffff,0,2,0xffffffff],[base]))
texture(op(0x36,[.125,1,0,.5,.5,0,c,0,3,0xffffffff],[base]))
const readBitmap=bitmapReader({names:new Map()},32)
assert.throws(()=>readBitmap(op(0x36,[0,0,1,.5,.5,0,c,16,2,0xffffffff],[base])),/Invalid bitmap parameters/)
texture(op(0x37,[.125,1,.75,.75,.5,.5,0],[base]))
texture(op(0x38,[2,.08,.12,1],[base]))
texture(op(0x3b,[.2,0,0,0,.1,0,0,0,-.2],[base]))
texture(op(0x3c,[1],[base]))
texture(op(0x3e,[.5],[base]))
texture(op(0x43,[1,1,.5,.5,.5,.25,0,0],[base,layer]))
texture(op(0x2b,[0,1,1,1],[op(0x22,[5,5,2,3,.5,42,0,1,1,a,b])]))

function geometry(chain) {
  const {geo,vertices,faces}=minMesh(chain,read)
  exact(vertices.length)
  for(let j=0;j<vertices.length;j++) {
    for(const name of ['position','normal','uv','uv1']) {
      const {array,itemSize:n}=geo.attributes[name]
      close(array.subarray(j*n,j*n+n))
    }
    exact(vertices[j],1)
  }
  exact(geo.index.count)
  for(let j=0;j<geo.index.count;j++) {
    exact(geo.index.array[j])
    if(j%3===2) exact(faces[Math.floor(j/3)],1)
  }
}
const t=[2,3,1,.125,.25,0,-1,2,4]
const read=bitmapReader({names:new Map()},32)
function classic(node,...ops) {
  const {geo,vertices,faces}=legacyMesh(node,true,ops,read)
  for(let i=0;i<faces.length;i++) {
    exact(faces[i],1)
    for(const j of geo.index.array.subarray(i*3,i*3+3)) {
      exact(vertices[j],1)
      for(const name of ['position','normal','uv',...(geo.attributes.color?['color']:[])]) {
        const {array,itemSize:n}=geo.attributes[name]
        close(array.subarray(j*n,j*n+n))
      }
    }
  }
  exact(0xdeadbeef)
}
const id=[1,1,1,0,0,0,0,0,0]
const cube=op(0x81,[1,1,1,1,...id]),grid=op(0x9d,[0,4,3])
classic(op(0x81,[2,3,1,11,...t]))
classic(op(0x82,[16,4,2,1,0]))
classic(op(0x83,[9,7,1,.25,.5,1,0]))
classic(op(0x84,[12,8]))
classic(grid)
classic(cube,op(0x85,[65792,2]))
classic(cube,op(0x86,[65792,2,0,.5,0,1.1,.1,1.1]))
classic(grid,op(0x88,[0,...t]))
classic(grid,op(0x89,[0,...t,5,5]))
classic(grid,op(0x89,[0,...t,0,3]))
classic(grid,op(0x8e,[0,.25]))
classic(grid,op(0x8f,[0,1,2,3],[grid,layer]))
classic(grid,op(0x91,[0,...t,.1,.2,.3]))
classic(cube,op(0x93,[1]))
classic(cube,op(0x94,[65792,2,137,19]))
classic(cube,op(0xa0,[0,...id,...t,0,0,-.5,.5,1]))
classic(cube,op(0xa9,[1,2,0]),op(0xa1,[65792,131584,263168,0]))
classic(cube,op(0xa9,[1,2,0]),op(0xa2,[1,257,2,1]))
classic(grid,op(0xa3,[]))
classic(cube,op(0x87,[0,.75,2]))
classic(cube,op(0x8c,[0,4,0]))
classic(grid,op(0x8c,[0,4,1]))
classic(grid,op(0xa4,[0,.5,.25,1]),op(0x88,[0,...t]))
for(let i=0;i<4;i++) classic(cube,op(0xa5,[0,...t,i]))
classic(cube,op(0x88,[0,...t]),op(0xa6,[0,135]))
classic(grid,op(0xa8,[65792,2,0,0,0,.8,1,.8]))
classic(cube,op(0xaa,[1,2,0,0,.95]))
classic(cube,op(0xab,[0,0,0,0,0,0,1,.25]))
geometry([op(0x100,[])])
geometry([op(0x101,[1,3,2])])
geometry([op(0x102,[2,3,4,14,...t])])
geometry([op(0x103,[7,5,1,.25,.5,.75,0])])
geometry([op(0x104,[13,7])])
geometry([op(0x105,[9,3,2,2,0])])
const chain=[op(0x101,[0,6,5])]
for(const [code,data] of [[0x112,[6]],[0x113,[2,0,0,0,.6,1,.7]],[0x120,[1,...t]],
  [0x121,[36,...t,0,0]],[0x115,[0]],[0x122,[0,.125]],[0x123,[0,1,2,3]],[0x124,[0,...t,.1,.2,.3]],
  [0x125,[0,0,0,0,.1,0,2,.25]],[0x113,[10,0,0,0,2,2,2]],[0x114,[]]]) {
  chain.push(op(code,data,[grid,layer]))
  if(code!==0x113||data[0]===2) geometry(chain)
}

for(let mode=0;mode<3;mode++) {
  const seq=[op(0x101,[0,3,4]),op(0x112,[6]),op(0x132,[0]),op(0x132,[2]),op(0x132,[1])]
  geometry(seq)
  seq.push(op(0x126,[mode,2,.125,.25,.5]))
  geometry(seq)
  seq.push(op(0x12a,[]))
  geometry(seq)
  seq.push(op(0x131,[7]))
  geometry(seq)
}
for(const value of [0,.5,1.5,2.75,7]) exact(selectScene(op(0x185,[value]).f,3))
for(let mode=0;mode<6;mode++) {
  const f=new Float32Array(16+9*4),u=new Uint32Array(f.buffer)
  u.set([4,mode?3:2,0,mode])
  f.set([1,2,-1,1,-.5,.25],4)
  u[10]=mode&1
  f.set([0,0,0,0,1,0,0,0,1,
    0,.25,1,0,2,0,.5,0,.875,
    0,.75,1,2,4,.125,0,.25,.75,
    0,1,1,3,6,0,0,.25,1],16)
  const path={...op(0x18,[]),blobOffset:0,blob:f.byteLength}
  const root=mode&1?op(0x1c,[1.5,2,.5,2],[path]):path
  const sample=cameraPath({buffer:f.buffer},root,new Set())
  label='BlobSpline mode '+mode
  for(let i=-1;i<=9;i++) {
    const {matrix,zoom}=sample(i/8)
    close([...matrix.elements,zoom])
  }
  close(applyPath(sample,op(0x181,[.375]).f[0]).elements)
}

label='KSplineChannel'
for(let interpolation=0;interpolation<3;interpolation++) for(let i=-1;i<=17;i++)
  close([spline({interpolation,keys:[[[0,-1],[.25,1],[.75,.5],[1,2]]]},i/16)[0]])
label='KA_NOISE, KA_MUL, KA_STOREPARAFLOAT'
const animated={f:new Float32Array(5),program:[2,28,24,159].map((byte,y)=>({
  byte,x:0,y,width:1,param:y===3?1:0,auto:0,value:[2]
}))}
for(let i=-2;i<=9;i++) close(animate(animated,[[i/8,0,0,0]]).slice(1))
const first=[.375,.5,.75,1.25],second=[.125,2,3,4]
const curves=new Map([['test',{keys:[[[0,-1],[.25,1],[.75,.5],[1,2]]],interpolation:1}]])
const values={22:[-.25,1,2,3],23:0xf0c8120f,24:[-2.5],25:'test',29:[.25,.5],30:[16,196]}
function step(byte,y,x=0,param=0) {
  return {byte,x,y,width:2,auto:0,param,value:values[byte]}
}
for(let byte=2;byte<=33;byte++) {
  label='animation byte '+byte
  const program=[]
  if(byte>=7 && (byte<22 || byte>24)) {
    program.push(step(2,0))
    if((byte>=11 && byte<=15)||byte===31) {
      program[0].width=1
      program.push(step(2,0,1,1))
    }
  }
  const row=+!!program.length
  program.push(step(byte,row),step(159,row+1))
  const vars=[first,second]
  vars[28]=[1,2,3,0]
  close(animate({f:Float32Array.from(second),program},vars,curves,'test'))
}
for(const byte of [128,144,160,176,208,224,240]) {
  label='masked store '+byte
  const program=[step(2,0),step(byte|5,1,0,byte===128?2:0)]
  const vars=[first,second,second.slice()]
  const result=animate({f:Float32Array.from(second),program},vars)
  const output=byte===128?Float32Array.from(vars[2]):result
  for(const bits of new Uint32Array(output.buffer)) exact(bits)
}
const scale=[1,1,1],turn=[0,.25,0],pos=[0,0,-6]
for(const code of [0xc0,0xc3,0xc2,0xc6]) {
  const n=code===0xc2?12:1
  const node=op(code,[...scale,...turn,...pos,...(n>1?[n]:code===0xc0?[0]:[])])
  close(sceneMatrices(node.f,code,n))
}
const light=sceneLight(op(0xc4,[...turn,...pos,0,1,0xffffff,2,0]).f)
close([...light.m.elements,light.range])
for(const node of [op(0xc9,[1,2,3,1]),op(0xc7,[0,-1,0,1,0,0,1,1,0])]) {
  for(let i=0;i<(node.code===0xc7?2:1);i++) {
    const m=new Matrix4()
    relative(m,node,node.f,i)
    close(m.elements)
  }
}
const batch=particles(op(0xc5,[24,16,31,1,2,3,1,2,1,1,1,0,.25,...pos,...scale,0,-1,0,.25,.3,...turn,1,1,.3]).f,16)
close(batch.matrices)
close(batch.fractions)
assert.equal(offset,ref.length)
for(const id of [...pathCodes,...sceneCodes,...legacyPrimitives,...legacyModifiers,...bitmapCodes,...primitives,...modifiers]) assert.ok(seen.has(id),id)
console.log(seen.size+' operator IDs, '+fixtures+' graph nodes, '+checks+' numeric comparisons, maximum float error '+maxError)
