import {readWerk} from './werk.js'

export function extendClasses(classes) {
  classes[512] = {name:'Pickup',group:'GAME',types:'fff',labels:['Position X','Position Y','Position Z']}
  classes[513] = {name:'Animate',group:'SCENE',types:'fffff',labels:['Turns/s X','Turns/s Y','Turns/s Z','Bounce','Cycles/s']}
  classes[514] = {name:'Surface',group:'MATERIAL',types:'cff',labels:['Tint','Glow','Tile scale']}
  classes[515] = {name:'Werk store',group:'LIBRARY',types:'',labels:[]}
}
const white = 0xffffffff
export const defaults = new Map([
  [0x81,[1,1,1,1,1,1,1,0,0,0,0,0,0]], [0x82,[24,1,0,1,0]], [0x84,[32,20]],
  [0x83,[48,12,1,.15,0,1,0]], [0x9d,[0,8,8]],
  [0xc3,[1,1,1,0,0,0,0,0,0]], [0xc2,[1,1,1,0,0,0,2,0,0,4]], [0xc1,[]],
  [0x202,[white,0,1]], [0x201,[0,.1,0,.25,.5]], [0xc4,[0,0,0,0,4,0,0,0,white,1,14]],
  [0x21,[7,7,white]], [0x22,[7,7,2,5,.55,10,0,1,1,0xff354458,white]],
  [0x34,[7,7,0xff252533,0xffff7631,0,.25,1,0]], [0x24,[2]], [0x23,[0,white]],
  [0x13,[0,1.7,-6,1,0]], [0xa7,[0,1,1,1,1,0]], [0x9c,[-10,10,0,10,-10,10,0,1,1,1,0,0,0,0]],
  [0x200,[0,1,0]], [0x11,[0,0,0,0,0,0,3,12,3,0,40]], [515,[]]
])
export const sources = new Set([0x81,0x82,0x83,0x84,0x9d,0x21,0x22,0x34,0x13,0xc4,0x200,515])
export function isFloat(type) { return ['e','f','g'].includes(type) }

export function fromStore(doc,name) {
  const bytes=new Uint8Array(doc.buffer)
  let raw=''
  for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return {version:1,library:btoa(raw),nodes:[{name,code:515,store:name,inputs:[],values:[]}]}
}

export function projectDoc(project,classes,library) {
  if (project.version!==1 || !Array.isArray(project.nodes) || project.nodes.length>2000)
    throw Error('Expected a Werk web project, version 1')
  const page = {name:'Composition',id:0,level:0}
  if(project.library && !library)
    library=readWerk(Uint8Array.from(atob(project.library),c=>c.charCodeAt(0)).buffer)
  const names = new Map()
  const ops = project.nodes.map(({name,code,values,inputs},id)=>{
    if (!defaults.has(code) || !Array.isArray(inputs) || inputs.length>128 ||
        !Array.isArray(values) || !values.every(Number.isFinite) || typeof name!=='string' || !name || names.has(name))
      throw Error('Invalid or duplicate operator at index '+id)
    const types = classes[code].types
    const u = new Uint32Array(Math.max(defaults.get(code).length,types.length))
    const f = new Float32Array(u.buffer)
    for (let i=0;i<u.length;i++) (isFloat(types[i])?f:u)[i] = values[i]??defaults.get(code)[i]??0
    const op = {id,code,u,f,name,page,inputs:[],links:[]}
    if(code===515) {
      op.store=library?.names.get(project.nodes[id].store)
      if(!op.store) throw Error('Unknown library store in '+name)
    }
    names.set(name,op)
    return op
  })
  const tails = new Set(ops)
  for(const op of ops) {
    for(const name of project.nodes[op.id].inputs) {
      const input = names.get(name)
      if (!input || input===op) throw Error('Invalid input for '+op.name)
      tails.delete(input)
      op.inputs.push(input)
    }
  }
  const seen = new Set(), path = new Set()
  function check(op) {
    if (seen.has(op)) return
    if (path.has(op)) throw Error('Circular input at '+op.name)
    path.add(op)
    op.inputs.forEach(check)
    seen.add(op)
    path.delete(op)
  }
  ops.forEach(check)
  page.ops = ops
  const root = {code:0xc1,inputs:[...tails].filter(o=>classes[o.code].group!=='BITMAP')}
  return {custom:project,ops,pages:[page],names,root,library,music:library?.music}
}

export function template(mode) {
  const nodes = []
  const add = (name,code,inputs=[],values=defaults.get(code))=>nodes.push({name,code,inputs,values:[...values]})
  function box(name,size,pos,tint,flags=1,glow=0) {
    add(name+' block',0x81,[],[1,1,1,flags,...size,0,0,0,...pos])
    add(name,514,[name+' block'],[tint,glow,1])
  }
  if (mode==='Game') {
    add('Start',0x13,[],[0,1.7,-8,1,0])
    add('Room',0x9c,[],[-10,10,0,12,-10,10,0,1,1,1,0,0,0,0])
    box('Floor',[20,.2,20],[0,-.1,0],0xff586781,9)
    box('Pillar',[1.4,6,1.4],[-7,3,0],0xff516184,33)
    add('Columns',0xc2,['Pillar'],[1,1,1,0,0,0,3.5,0,0,5])
    box('Edge',[20,.1,.15],[0,.1,9.9],0xff61ecff,1,2)
    add('Perimeter',0xc2,['Edge'],[1,1,1,0,.25,0,0,0,0,4])
    add('Beacon',0x200,[],[-4,1,4])
    add('Collectibles',0xc2,['Beacon'],[1,1,1,0,.25,0,0,0,0,4])
    add('Drone',0x84)
    add('Red',514,['Drone'],[0xffff3820,1,1])
    add('Hunter',0x11,['Red'],[0,0,0,3,1,5,2,18,2,0,40])
    add('Overhead',0xc4)
  } else if (mode==='Demo') {
    add('Grain',0x22)
    box('Fin',[.32,1.3,.145],[2.5,0,0],0xff6df0ff,1,.35)
    nodes.at(-1).inputs.push('Grain')
    add('Crown',0xc2,['Fin'],[1,1,1,0,1/48,0,0,0,0,48])
    add('Tilt',0xc3,['Crown'],[1,1,1,-.085,0,.08,0,0,0])
    add('Revolve',513,['Tilt'],[0,.08,.03,.1,.4])
    add('Ring',0x83)
    add('Ember',514,['Ring'],[0xffff783e,1.4,1])
    add('Spin',513,['Ember'],[.08,.1,0,.2,.5])
    add('Core',0x84)
    add('Pulse',514,['Core'],[0xffffb76c,2,1])
    add('Light',0xc4)
  }
  return {version:1,title:mode,nodes}
}
