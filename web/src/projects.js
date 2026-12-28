import {Vector3} from 'three'
import {saveFont} from './font.js'
import {srt} from './animation.js'
import {readWerk,connect,records} from './werk.js'

const white = 0xffffffff
function material(color=white,scale=1,lit=true) {
  const v=Array(64).fill(0)
  v[0]=0x300
  for(const i of [5,6,7,56,58]) v[i]=2
  for(const i of [25,26,27,34,35,36,43,44,60,62]) v[i]=1
  v[4]=0x1002
  v[9]=0x10
  v[11]=0x40
  v[24]=scale
  v[28]=color
  v[48]=lit?0x20b:0
  v[51]=32
  v[52]=white
  v[53]=0xff000000
  return v
}

const material20=[0x10,white,white,16,.01,0,0,0,2,2,2,2,1,1,1,1,2,2,2,0,1,1,1,0,
  1,1,1,0,0,0,0,0,0,1,1,0,0,0]
const grids=[0,1,1,1,0,0,0,1,1,1,0,0,0,0,1,1,1,0,0,0]
const identity=[1,1,1,0,0,0,0,0,0]
// Edit_Misc_MasterCam, Edit_Scene_Camera and Edit_IPP_Viewport in werkops.cpp.
const masterCamera=[0,0,0,0,0,0,4096,.125,0,0,1,1]
const viewport=[4,3,0xff000000,...masterCamera,0xff000000,4096,16,.015,2,0,0,1,1]
export const defaults = new Map([
  [3,[]],[5,[]],[7,[0,.5,1,1,0,1,1,0,...identity,white]],[12,[0,1,.5,0,1,0,0]],[13,[]],[14,[1,2,1,0,0]],
  [16,[100,100,10,10,0,0,0,0,50,50,50,50,50,50,50,50,7,.01,.05,.05,.05,.55,2,.01,.01,
    .005,.005,.005,.35,0,0,0,...Array(24).fill(0),.05]],
  [18,[0]],[20,[10,4,1]],[22,[]],[0x61,[16,1,1,0,0,0]],
  [0xc0,[...identity,0]],[0xc7,[0,-1.5,0,0,0,1,1,1,2]],[0xc9,[0,0,1,2]],
  [0xce,[0,0,0,0,1,1,1,0,0,0,1,0]],[0xe2,[5,white,1]],
  [0xb5,[]],[0xb4,grids],[0x130,grids],
  [0xa0,[0,...identity,...identity,0,0,0,1,2]],[0xa1,[65792,131584,263168,0]],
  [0xa2,[1,257,2,1]],[0xa9,[1,2,0]],[0xaa,[65792,2,0,0,.95]],[0x8d,[0,0,0,0]],
  [0xea,[]],[0xeb,[]],[0x26,[8,8,1]],[0xac,[.9]],[0x117,[0,0]],
  [0xe9,[4,.5,.5,1,1,0,0,1,1,0,16]],[0xec,[5,0,1,1,1]],[0xed,[5,0,1]],[0x33,[0,2]],
  [0x8c,[0,4,0]],[0xaf,[0,4,0,white,1,14]],[0xb0,[1]],
  [0x27,[.5,.5,.3,.3,0,0,white,1,1,0,0]],
  [0x3a,[]],[0x41,[1]],
  [0x3c,[0]],[0x3d,[7,7,0xffff0000,0xffffff00,0xff000000,.18,.28,18,16,0,80,6,.25,1]],
  [0x3e,[0]],[0x43,[1,1,.5,.5,1,1,0,0]],
  [0x0f,masterCamera],[0xc6,identity],[0xf0,viewport],
  [6,[1]],[8,[0,0,.5,0,1,1,1]],[0x96,[0,0]],[0xd0,material()],[0xd1,[]],[0xd3,material20],[1,[]],[2,[]],[0xcb,[]],[0xcd,[-1,1,0,3,-.1,.1,1,1]],
  [0x81,[1,1,1,1,1,1,1,0,0,0,0,0,0]], [0x82,[24,1,0,1,0]], [0x84,[32,20]],
  [0x83,[48,12,1,.15,0,1,0]], [0x9d,[0,8,8]],
  [0xc3,[1,1,1,0,0,0,0,0,0]], [0xc2,[1,1,1,0,0,0,2,0,0,4]], [0xc1,[]],
  [0xc4,[0,0,0,0,4,0,0,0,white,1,14]],
  [0x21,[7,7,white]], [0x22,[7,7,2,5,.55,10,0,1,1,0xff354458,white]],
  [0x34,[7,7,0xff252533,0xffff7631,0,.25,1,0]], [0x24,[2]], [0x23,[0,white]],
  [0x13,[0,1.7,-6,1,0]], [0xa7,[0,1,1,1,1,0]], [0x9c,[-10,10,0,10,-10,10,0,1,1,1,0,0,0,0]],
  [0x11,[0,0,0,0,0,0,3,12,3,0,40]],
  [0x09,[1,1]], [0x0a,[1,1,4,2]], [0x0b,[1,1,0,0,1]], [0x15,[0,0,0]],
  [0x28,[0xff000000,white,128,0]],[0x29,[1,.02,.02,1]],[0x2a,[0]],
  [0x2b,[0,1,1,1]],[0x2c,[0,1,1,.5,.5,0]],[0x2d,[.05,0]],[0x2e,[1,0]],
  [0x2f,[1,.5,.5,.5,0,0,white,0xff404040,.75,1,1]],
  [0x30,[1,.5,.5,.5,0,0,white,0xff404040,.75,1,1,white,8,.5]],
  [0x31,[0,0,.125,0,white,0,2,0,1]],
  [0x32,[7,7,0xff000000,white,0,32,1,4,1,0,.02]],
  [0x35,[0,0xff000000,white]],[0x36,[.25,1,1,.5,.5,0,white,16,3,white]],
  [0x37,[.5,2,.5,.5,.5,.5,0]],[0x38,[1,.02,.02,1]],
  [0x39,[.5,.5,.3,.3,0,0,white,1,1,0]],[0x3b,Array(9).fill(0)],
  [0x63,[1,0,50,2,20,0,1,0,0,0,0,0,0,1,1,1,0]],
  [0x64,[1,512,white,0xff44bbff,0xff001122,0,.1,0,.5,0,1,0]],
  [0x85,[65792,2]],[0x86,[65792,2,0,.5,0,1,.1,1]],[0x87,[0,.5,1]],
  [0x88,[0,...identity]],[0x89,[0,...identity,5,5]],[0x8a,[1,0,0]],[0x8b,[0,0,0]],[0x8e,[0,.1]],
  [0x8f,[0,.1,.1,.1]],[0x90,[0,.05,.05,0]],[0x91,[0,...identity,.2,.2,.2]],
  [0x92,[]],[0x93,[1]],[0x94,[65792,2,128,0]],[0x95,[1,1,1,0,0,0,2,0,0,4]],
  [0x9a,[1,0,2,1,0,.5,0,...identity.slice(0,6)]],[0xa3,[0]],
  [0xa4,[0,0,0,0]],[0xa5,[0,...identity,0]],[0xa6,[0,7]],[0xa8,[65792,2,0,0,0,1,1,1]],
  [0xab,[0,0,0,0,0,0,1,.25]],[0xad,[0,2,0,0,0,white,1,4,1]],
  [0xc5,[0,12,17,1,0,1,0,0,0,0,.1,0,1,0,0,0]],
  [0xe3,[5,2,1,0,4]],[0xe4,[5,3,1.5,1,.5,.5]],
  [0xe5,[5,1,0x404040,4]],[0xe6,[5,white,4,0x404040]],
  [0xe7,[5,6,128,0x404040]],[0xe8,[5]]
])
// MinMesh primitives share their edit records with Mesh. Selection modes differ.
for(const [code,source] of [[0x101,0x9d],[0x102,0x81],[0x103,0x83],[0x104,0x84],[0x105,0x82],
  [0x110,0x96],[0x111,0x92],[0x120,0x88],[0x121,0x89],[0x122,0x8e],[0x123,0x8f],
  [0x124,0x91],[0x125,0xab],[0x12f,0x95]]) defaults.set(code,[...defaults.get(source)])
for(const [code,values] of [[0x112,[7]],[0x113,[2,0,.5,0,1,.1,1]],[0x114,[]],[0x115,[]],
  [0x100,[]],[0x126,[0,1,.125,.125,.125]],[0x12a,[]],[0x131,[7]],[0x132,[0]],
  [0x181,[1]],[0x185,[0]]]) defaults.set(code,values)
export const sources = new Set([0x26,0x100,0x101,0x102,0x103,0x104,0x105,0xaf,0x3a,0x3d,0x61,0x0f,0xc6,1,0xd0,0xd3,0xcd,0x81,0x82,0x83,0x84,0x9d,0x21,0x22,0x32,0x34,0x13,0xc4,0x63,0x64])
export function isFloat(type) { return ['e','f','g'].includes(type) }

export function fromStore(doc,name) {
  const bytes=new Uint8Array(doc.buffer)
  let raw=''
  for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return {version:1,library:btoa(raw),nodes:[{name,code:1,store:name,inputs:[],values:[]}]}
}

// WerkDoc::Write, versions 13 and 14. Use the page owner field to recognize documents
// authored here. Other .k files retain their original binary records on edit.
export function writeProject(doc,classes) {
  const {words,float,string,program,events,splines}=records(doc.version)
  words.push(0x3c3c3c3c,0x01000100,doc.version,0,doc.timeline.length,doc.pages.length,doc.ops.length,0,0,0,0,0)
  for(const page of doc.pages) {
    words.push(page.ops.length,0,0,0,0,0,0,page.level)
    string(page.name)
    string('werkkzeug3-web')
    string()
  }
  const blobs=[]
  for(const page of doc.pages) for(const op of page.ops) {
    const conv=op.conv
    const strings=conv>>16&7
    const bytes=op.code===0x31?saveFont(op,doc.names):op.bytes
    words.push(op.code,0,op.x,op.y,op.width,page.id,conv,0,+!!op.bypass,strings,op.program.length,0,bytes?.length||0)
    if(bytes) blobs.push(bytes)
    string(op.name)
    for(let j=0;j<(conv>>12&15);j++) string(op.code===1?op.local:op.links[j])
    for(let j=0;j<(conv&255);j++) words.push(op.u[j]||0)
    for(let j=0;j<strings;j++) string(op.text[j])
    for(let j=0;j<(conv>>20&7);j++) string(op.curves[j])
    program(op.program)
  }
  const ids=new Map(doc.pages.flatMap(p=>p.ops).map((op,i)=>[op.name,i]))
  events(doc.timeline.map(e=>({...e,index:ids.get(e.name)??-1})))
  splines(doc.pages,doc.splineList)
  words.push(0xdeadbeef)
  for(const bytes of blobs) for(let j=0;j<bytes.length;j+=4)
    words.push(bytes[j]|bytes[j+1]<<8|bytes[j+2]<<16|bytes[j+3]<<24)
  words.push(0xdeadbeef,0,0,0,0)
  float(doc.bpm)
  words.push(0,0)
  float(1)
  words.push(0,0,0,0,0,0,0,0)
  string(doc.custom.title)
  string(doc.custom.music)
  string(doc.custom.sample)
  words[3]=words.length-4
  words.push(0x3e3e3e3e)
  return Uint32Array.from(words).buffer
}

export function openProject(buffer,classes) {
  const doc=readWerk(buffer)
  if(doc.version<13||!doc.pages.length||doc.pages.some(p=>p.owner!=='werkkzeug3-web')||
    doc.ops.some(o=>o.blob&&o.code!==0x3a&&o.code!==0x31||o.hidden||!defaults.has(o.code))) return doc
  const nodes=doc.ops.map(op=>{
    const {code,x,y,width,name,bypass,links,program}=op
    const types=(doc.version===13&&classes[code].legacy||classes[code]).types
    const values=Array.from(op.u,(word,i)=>isFloat(types[i])?op.f[i]:word)
    const node={name,code,values,x,y,width,page:op.page.id,bypass,program,inputs:[],conv:op.conv,text:op.text[0],strings:op.text,curves:op.curves}
    if(op.blob) {
      const bytes=new Uint8Array(buffer,op.blobOffset,op.blob)
      let raw=''
      for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
      node.image=btoa(raw)
    }
    if(code===1) node.local=links[0]
    else if(code===0xcd) node.sectors=links
    else node.links=links
    return node
  })
  return projectDoc({version:1,format:doc.version,bpm:doc.bpm,music:doc.music,sample:doc.sample,
    timeline:doc.timeline,splines:doc.splineList,title:doc.title,stacked:true,pages:doc.pages.map(p=>p.name),nodes},classes)
}

export function projectDoc(project,classes,library) {
  if (project.version!==1 || !Array.isArray(project.nodes) || project.nodes.length>65536)
    throw Error('Expected a Werk web project, version 1')
  migrate(project)
  const pages=(project.pages||['Composition']).map((name,id)=>({name,id,level:0,ops:[]}))
  if(!pages.length) throw Error('Missing composition page')
  if(project.library && !library)
    library=readWerk(Uint8Array.from(atob(project.library),c=>c.charCodeAt(0)).buffer)
  const names = new Map()
  const ops = project.nodes.map(({name,code,values,inputs},id)=>{
    if ((!defaults.has(code)&&!(code===3&&project.nodes[id].local)) || !Array.isArray(inputs) || inputs.length>128 ||
        !Array.isArray(values) || !values.every(Number.isFinite) || typeof name!=='string' || !name || names.has(name))
      throw Error('Invalid or duplicate operator at index '+id)
    const meta=classes[code]
    const conv=project.nodes[id].conv??(project.format===13&&meta.legacy||meta).conv
    const types=(project.format===13&&meta.legacy||meta).types
    const u = new Uint32Array(conv&255)
    const f = new Float32Array(u.buffer)
    for (let i=0;i<u.length;i++) (isFloat(types[i])?f:u)[i] = values[i]??defaults.get(code)[i]??0
    const node=project.nodes[id], page=pages[node.page??0]
    if(!page) throw Error('Unknown page for '+name)
    const {x,y,width,local,bypass}=node
    if(project.stacked&&(!width||![x,y,width].every(v=>Number.isInteger(v)&&v>=0&&v<100000)))
      throw Error('Invalid operator placement')
    const op = {x,y,width,local,bypass,id,code,u,f,name,page,inputs:[],links:[],conv,curves:node.curves||[],text:[String(node.text??(code===0x31?'Text':'')),...(node.strings?.slice(1)||[])]}
    if(node.image) op.bytes=Uint8Array.from(atob(node.image),c=>c.charCodeAt(0))
    op.links=node.links||[]
    op.program=node.program||[]
    op.animations=op.program.length
    page.ops.push(op)
    if(code===0xcd) {
      op.links=node.sectors||[]
    }
    if(code===1 && node.store) {
      op.store=library?.names.get(project.nodes[id].store)
      if(!op.store) throw Error('Unknown library store in '+name)
    }
    names.set(name,op)
    return op
  })
  if(project.stacked) {
    for(const page of pages) connect(page.ops)
    for(const op of ops) {
      project.nodes[op.id].inputs=op.local?[op.local]:op.code===1?[]:op.inputs.map(i=>i.name)
      op.inputs=[]
    }
  }
  const tails = new Set(ops)
  for(const op of ops) {
    for(const name of project.nodes[op.id].inputs) {
      const input = names.get(name)
      if (!input || input===op) throw Error('Invalid input for '+op.name)
      if(!op.bypass) tails.delete(input)
      op.inputs.push(input)
    }
  }
  const seen = new Set(), path = new Set()
  function check(op) {
    if (seen.has(op)) return
    if (path.has(op)) throw Error('Circular input at '+op.name)
    path.add(op)
    op.inputs.forEach(check)
    if(op.code!==0xcd) for(const name of op.links) {
      const target=names.get(name)
      if(target) check(target)
    }
    seen.add(op)
    path.delete(op)
  }
  ops.forEach(check)
  for(const op of ops) {
    if([2,0xd0,0xd1,0xd3].includes(op.code)||op.code===6&&!project.timeline?.some(e=>e.name===op.name)) tails.delete(op)
    if(op.code===0xcd) for(const name of op.links) {
      if(name&&names.get(name)?.code!==0xcb) throw Error('Missing sector '+name)
    }
  }
  const root = {code:0xc1,inputs:[...tails].filter(o=>!o.bypass&&classes[o.code].group!=='BITMAP')}
  const splineList=project.splines||[]
  const timeline=(project.timeline||[]).map(e=>({...e,index:names.get(e.name)?.id??-1}))
  return {custom:project,version:project.format??14,ops,pages,names,root,library,
    music:project.music||library?.music,bpm:project.bpm??60,timeline,splineList,
    splines:new Map(splineList.map(c=>[c.name,c]))}
}

// Animation rows use the same instruction bytes and positional connections as WerkAnim.
export function expression(param,rate,amplitude,source=0,wave=18) {
  const program=[]
  function emit(byte,value) {
    const op={x:param,y:program.length,width:1,byte,param:0,auto:0}
    if(value!==undefined) op.value=[value]
    program.push(op)
  }
  emit(2)
  program[0].param=source
  emit(24,rate)
  if(amplitude!==undefined) {
    emit(wave)
    emit(24,amplitude)
  }
  emit(0x91)
  program.at(-1).param=param
  return program
}

function motion([x,y,z,height,rate]) {
  const program=[]
  for(const [axis,speed] of [x,y,z].entries()) if(speed) program.push(...expression(3+axis,speed))
  if(height) program.push(...expression(7,rate,height))
  return program
}

function beacons(nodes,count) {
  const add=(name,code,values,inputs=[],links=[])=>nodes.push({name,code,values,inputs,links})
  add('Gem',0x84,[12,8])
  add('Glass',0xd0,material(0xff77ffff,1,false))
  add('Model',0x96,[0,0],['Gem'],['Glass'])
  add('Raise gem',0xc3,[1,1,1,0,0,0,0,1,0],['Model'])
  add('Beacon event',6,[1],['Raise gem'])
  add('Win',11,[1,4,0,0,1])
  let prev='Win'
  for(let i=0;i<count;i++) {
    const angle=i*Math.PI*2/count
    const x=4*(Math.sin(angle)-Math.cos(angle)),z=4*(Math.sin(angle)+Math.cos(angle))
    add('Beacon '+(i+1),0x9c,[x-.65,x+.65,0,2,z-.65,z+.65,2,1,1,1,49,0,0,16+i],[],['Beacon event'])
    const name='Collected '+(i+1)
    add(name,9,[16+i,1],[prev])
    prev=name
  }
}

function migrate(project) {
  const nodes=project.nodes
  if(!nodes.some(n=>n.gate||n.code>=512&&n.code<=517)) return
  const used=new Set(nodes.map(n=>n.name))
  function unique(name) {
    while(used.has(name)) name+='*'
    used.add(name)
    return name
  }
  const flags=[]
  let column=Math.max(0,...nodes.map(n=>(n.x||0)+(n.width||0)))+2
  for(const node of [...nodes]) {
    const {code,values:v,name,inputs}=node
    if(code===0xcd&&node.gate) {
      const delayName=unique(name+' delay')
      nodes.push({name:delayName,code:8,inputs:[name],values:[0,node.gate,.5,0,0,1,0],
        page:node.page,x:node.x,y:node.y+1,width:node.width})
      node.program=expression(7,1)
      delete node.gate
    }
    if(code===514) {
      const key=unique(name+' material')
      nodes.push({name:key,code:0xd0,values:material(v[0],v[2],!v[1]),links:inputs.slice(1,2),
        inputs:[],page:node.page,x:column,y:1,width:4})
      column+=5
      Object.assign(node,{code:0x96,values:[0,0],links:[key],inputs:inputs.slice(0,1)})
      if(project.stacked && inputs[1]) node.width=nodes.find(o=>o.name===inputs[0])?.width||node.width
    }
    if(code===513) Object.assign(node,{code:0xc3,values:[...identity],program:motion(v)})
    if(code===515) node.code=1
    if(code===517) Object.assign(node,{code:11,values:[1,4,0,...v]})
    if(code===516) {
      const inner=unique(name+' transform')
      const program=v.slice(1,4).flatMap((distance,i)=>distance?expression(6+i,distance):[])
      if(project.stacked) for(const other of nodes)
        if(other.page===node.page&&other.y>=node.y&&other!==node) other.y++
      nodes.push({...node,name:inner,code:0xc3,values:[...identity],program})
      Object.assign(node,{code:8,values:[0,v[0],.5,0,v[4],1,v[4]],inputs:[inner],y:(node.y||0)+1})
    }
    if(code===512) {
      const event=unique(name+' event'),model=unique(name+' model')
      nodes.push({name:model,code:0x84,values:[12,8],inputs:[],page:node.page,x:column,y:1,width:4},
        {name:event,code:6,values:[1],inputs:[model],page:node.page,x:column,y:2,width:4})
      column+=5
      const repeat=nodes.find(n=>n.code===0xc2&&n.inputs.length===1&&n.inputs[0]===name)
      const count=repeat?repeat.values[9]:1
      if(count<1||flags.length+count>200) throw Error('Too many collectible switches for conversion')
      const position=new Vector3().fromArray(v)
      for(let i=0;i<count;i++) {
        const flag=48+flags.length
        const {x,y,z}=position
        const zone=i?{name:unique(name+' '+(i+1)),page:node.page,x:column,y:1,width:4}:node
        Object.assign(zone,{code:0x9c,inputs:[],values:[x-.6,x+.6,y-.5,y+.5,z-.6,z+.6,2,1,1,1,49,0,0,flag],links:[event]})
        if(i) {nodes.push(zone);column+=5}
        flags.push(flag)
        if(repeat) position.applyMatrix4(srt(repeat.values))
      }
      if(repeat) Object.assign(repeat,{code:0xc1,values:[]})
    }
  }
  if(flags.length) {
    let prev=unique('Win')
    nodes.push({name:prev,code:11,values:[1,4,0,0,1],inputs:[],x:column,y:1,width:4})
    for(const [i,flag] of flags.entries()) {
      const name=unique('Collected '+flag)
      nodes.push({name,code:9,values:[flag,1],inputs:[prev],x:column,y:2+i,width:4})
      prev=name
    }
  }
}

export function template(mode) {
  const nodes = []
  const add = (name,code,inputs=[],values=defaults.get(code))=>nodes.push({name,code,inputs,values:[...values]})
  function link(name,mesh,tint,glow=0) {
    add(name+' material',0xd0,[],material(tint,1,!glow))
    add(name,0x96,[mesh])
    nodes.at(-1).links=[name+' material']
  }
  function box(name,size,pos,tint,flags=1,glow=0) {
    add(name+' block',0x81,[],[1,1,1,flags,...size,0,0,0,...pos])
    link(name,name+' block',tint,glow)
  }
  if(mode==='Passage') return passage()
  if (mode==='Game') {
    add('Start',0x13,[],[0,1.7,-8,1,0])
    add('Room',0x9c,[],[-10,10,0,12,-10,10,0,1,1,1,0,0,0,0])
    box('Floor',[20,.2,20],[0,-.1,0],0xff586781,9)
    box('Pillar',[1.4,6,1.4],[-7,3,0],0xff516184,33)
    add('Columns',0xc2,['Pillar'],[1,1,1,0,0,0,3.5,0,0,5])
    box('Edge',[20,.1,.15],[0,.1,9.9],0xff61ecff,1,2)
    add('Perimeter',0xc2,['Edge'],[1,1,1,0,.25,0,0,0,0,4])
    beacons(nodes,4)
    add('Drone',0x84)
    link('Red','Drone',0xffff3820,1)
    add('Hunter',0x11,['Red'],[0,0,0,3,1,5,2,18,2,0,40])
    add('Overhead',0xc4)
  } else if (mode==='Demo') {
    add('Grain',0x22)
    box('Fin',[.32,1.3,.145],[2.5,0,0],0xff6df0ff,1,.35)
    nodes.at(-2).links=['Grain']
    add('Crown',0xc2,['Fin'],[1,1,1,0,1/48,0,0,0,0,48])
    add('Tilt',0xc3,['Crown'],[1,1,1,-.085,0,.08,0,0,0])
    add('Revolve',0xc3,['Tilt'])
    nodes.at(-1).program=motion([0,.08,.03,.1,.4])
    add('Ring',0x83)
    link('Ember','Ring',0xffff783e,1)
    add('Spin',0xc3,['Ember'])
    nodes.at(-1).program=motion([.08,.1,0,.2,.5])
    add('Core',0x84)
    link('Pulse','Core',0xffffb76c,1)
    add('Light',0xc4)
  }
  return {version:1,title:mode,nodes}
}

// Two instances of one hall. Positions below are editor cells, dimensions
// in the parameter arrays are in local Werk coordinates.
function passage() {
  const nodes=[]
  let page=0
  function put(name,code,x,y,values=defaults.get(code),width=4) {
    const node={page,name,code,x,y,width,values:[...values],inputs:[]}
    nodes.push(node)
    return node
  }
  function block(name,x,y,size,center,color,glow=0) {
    put(name+' cube',0x81,x,y,[1,1,1,1,...size,0,0,0,...center])
    const mat=put(name+' material',0xd0,1,1,material(color,1,!glow))
    mat.page=3
    mat.x=1+5*nodes.filter(n=>n.page===3).length
    put(name,0x96,x,y+1).links=[mat.name]
  }
  function zone(name,x,y,bounds,when,value,output) {
    put(name,0x9c,x,y,[...bounds,2,1,1,1,when,0,value,output])
  }
  put('Start',0x13,1,1,[0,1.7,-4,1,0])
  put('First hall',1,6,1).local='Hall'
  put('South',0xcb,6,2)
  put('Second hall',1,11,1).local='Hall'
  put('Move north',0xc3,11,2,[1,1,1,0,0,0,0,0,12])
  put('North',0xcb,11,3)
  const portal=put('Opening',0xcd,16,1,[-1.5,1.5,0,3,5.8,6.2,1,1])
  portal.sectors=['South','North']
  portal.program=expression(7,1)
  put('Opening delay',8,16,2,[0,10,.5,0,1,1,1])
  put('Checkpoint',0x13,21,1,[0,1.7,9,2,0])
  zone('Save progress',21,3,[-4,4,0,4,8,10],27,2,0)
  block('Exit pad',26,1,[3,.06,2],[0,.03,15],0xFF33FF99,1)
  zone('Reach exit',26,4,[-1.5,1.5,0,3,14,16],17,0,11)
  put('Complete',11,26,6,[1,4,0,11,1])
  block('End wall',31,1,[8,4,.2],[0,2,18],0xFF3C5269)
  block('Start wall',31,4,[8,4,.2],[0,2,-6],0xFF3C5269)

  page=1
  put('Walkable',0x9c,1,2,[-4,4,0,4,-6,6,0,1,1,1,0,0,0,0])
  block('Deck',5,1,[8,.2,12],[0,-.1,0],0xFF546378)
  block('Side',9,0,[.2,4,12],[-4,2,0],0xFF2A435B)
  put('Walls',0xc2,9,2,[1,1,1,0,0,0,8,0,0,2])
  block('Ceiling',13,1,[8,.2,12],[0,4.1,0],0xFF233247)
  put('Lamp',0xc4,17,2,[0,0,0,0,3,0,0,0,0xFFFFDDBB,1,10])
  put('Combine',0xc1,1,3,[],20)
  put('Hall',2,1,4,[],20)

  page=2
  block('Shutter',1,1,[3,3,.3],[0,1.5,6],0xFFE97828,.25)
  put('Barrier',0xa7,1,3)
  put('Raise',0xc3,1,4).program=expression(7,3)
  put('Door delay',8,1,5,[0,10,.5,0,1,1,1])
  zone('Approach',6,1,[-2,2,0,3,2,5.8],17,0,10)
  block('Jamb',11,1,[2.5,4,.4],[-2.75,2,6],0xFF405269)
  put('Solid',0xa7,11,3)
  put('Twin',0xc2,11,4,[1,1,1,0,0,0,5.5,0,0,2])
  block('Lintel',16,1,[3,1,.4],[0,3.5,6],0xFF405269)
  return {version:1,title:'Passage',stacked:true,pages:['Level','Architecture','Door','Materials'],nodes}
}

// Arrange older explicit graphs once. A second use of an existing branch
// becomes a named reference, preserving shared inputs without copying them.
export function stackProject(project,classes,library) {
  if(project.stacked) return project
  const {ops,names}=projectDoc(project,classes,library)
  const consumed=new Set(ops.flatMap(o=>o.inputs))
  const placed=new Set(),nodes=project.nodes
  function place(op,x,y) {
    if(placed.has(op)) {
      let name='Load '+op.name
      while(names.has(name)) name+='*'
      names.set(name,true)
      nodes.push({code:1,local:op.name,name,x,y,width:4,values:[],inputs:[op.name]})
      return 4
    }
    placed.add(op)
    let width=0
    for(const input of op.inputs) width+=place(input,x+width,y-1)
    width ||= 4
    Object.assign(nodes[op.id],{x,y,width})
    return width
  }
  let x=1
  for(const op of ops) if(!consumed.has(op)) x+=place(op,x,0)+1
  const dy=1-Math.min(0,...nodes.map(n=>n.y))
  for(const n of nodes) n.y+=dy
  project.stacked=true
  return project
}
