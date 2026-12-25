import {operatorPage} from './page.js'
import {readWerk,changeWerk} from './werk.js'
import {compile} from './geometry.js'
import {viewport} from './view.js'
import {projectDoc,openProject,writeProject,expression,template,defaults,isFloat,stackProject,fromStore} from './projects.js'

const $ = id=>document.getElementById(id)
function element(tag,text,parent,click) {
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  if(click) el.onclick=click
  parent.append(el)
  return el
}
const row = parent=>{const r=element('div',undefined,parent);r.className='row';return r}
const option = (select,label,value)=>select.add(new Option(label,value))
let classes,view,doc,output,selected,root,result,fileName,paused=false,changed=false
const history=[]
let music,context,soundData
const clips=new Map()
function enableAudio() {
  if(!soundData||!window.AudioContext) return
  if(!context) {
    context=new AudioContext()
    const data=new DataView(soundData)
    for(let offset=0;offset<data.byteLength;) {
      const id=data.getUint32(offset,true),n=data.getUint32(offset+4,true)
      const clip=context.createBuffer(1,n,44100),channel=clip.getChannelData(0)
      offset+=8
      for(let i=0;i<n;i++,offset+=2) channel[i]=data.getInt16(offset,true)/32768
      clips.set(id,clip)
    }
  }
  if(context.state==='suspended') context.resume()
}
window.addEventListener('keydown',enableAudio)
window.addEventListener('pointerdown',enableAudio)
$('music').onclick=async()=>{
  if(music.paused) {
    if(music.error) music.load()
    try {await music.play()} catch(e) {error(e)}
  } else music.pause()
  $('music').classList.toggle('active',!music.paused)
}
const info = op=>classes[op.code]||{group:'OTHER',name:'0x'+op.code.toString(16),types:'',labels:[]}
function operatorMenu(select) {
  option(select,'＋ Add operator','')
  const groups=new Map(['ANY','SCENE','MESH','MATERIAL','BITMAP','EFFECT','IPP'].map(name=>[name,[]]))
  for(const code of defaults.keys()) {
    const {group}=classes[code]
    if(!groups.has(group)) groups.set(group,[])
    groups.get(group).push(code)
  }
  for(const [label,codes] of groups) {
    if(!codes.length) continue
    const section=element('optgroup',undefined,select)
    section.label=label
    codes.sort((a,b)=>classes[a].name.localeCompare(classes[b].name))
    for(const code of codes) section.append(new Option(classes[code].name,code))
  }
}
const label = op=>op.name||op.links?.[0]||info(op).name
const inputs = op=>[...op.inputs,...(op.links||[]).map(n=>doc.names.get(n)).filter(Boolean)]
const isBitmap = op=>bitmapSource(op.store||op)
function bitmapSource(op) {
  for(let i=0;i<32 && op && [1,2,3].includes(op.code);i++) op=inputs(op)[0]
  return op && info(op).group==='BITMAP'
}
function error(e) {
  $('message').textContent=e.message
  $('message').hidden=false
  $('loading').hidden=true
  console.error(e)
}
function frame({game,playing,clock,triangles,cpu,intro}) {
  for(const {id,volume} of game.sounds.splice(0)) if(playing&&clips.has(id)) {
    const source=context.createBufferSource(),gain=context.createGain()
    source.buffer=clips.get(id)
    gain.gain.value=volume*.45
    source.connect(gain).connect(context.destination)
    source.start()
  }
  document.body.classList.toggle('playing',playing)
  document.body.classList.toggle('hurt',playing && game.hurt>0)
  $('play').textContent=playing?'■ Stop':'▶ Play'
  $('credits').textContent=intro?.text||''
  $('credits').style.opacity=intro?.opacity||0
  $('overlay').hidden=!!intro
  $('stats').textContent=triangles.toLocaleString('en-US')+' triangles'+(cpu?' · CPU':'')
  $('stats').title=cpu?'Canvas 2D fallback. Enable WebGL 2 for full rendering.':'WebGL 2'
  $('hint').textContent=intro?'Press Enter or click to play':
    playing?'WASD move · Mouse or arrows look · Click or F fire · E use · Space jump · Esc stop':'Drag to orbit · Scroll to zoom · Right drag to pan'
  $('hud').hidden=!playing
  if(playing) $('hud').textContent=game.ended?game.ended+' · R to restart':
    'HP '+game.health+'   /   Kills '+game.score+
    (result.campaign&&result.settings?'   /   Checkpoint '+game.checkpoint.zone+'   /   Slot '+(game.selected+1)+'   /   Ammo '+(game.selected?game.values[4+(game.selected>>1)]:'∞'):'')+
    (game.noticeTime?'   /   '+game.notice:'')
  $('timebar').hidden=!result.previewTime||playing||!!intro
  if(!$('timebar').hidden) {
    $('time').value=clock%60
    $('seconds').textContent=(clock%60).toFixed(2)+' s'
  }
}
function render(op=output) {
  try {
    const preview=op!==doc.root && isBitmap(op)
    const next=compile(doc,preview?null:op)
    view.stop()
    view.show(doc,next,preview?op:null)
    result=next
    root=op
    grid.show(op)
    $('message').hidden=true
    $('loading').hidden=true
    $('wire').classList.remove('active')
    $('viewName').textContent=op===doc.root?'Composition':label(op)+'  /  #'+op.id
    $('spawn').hidden=!next.spawns.length
    $('spawn').replaceChildren()
    next.spawns.forEach((s,i)=>option($('spawn'),'Spawn '+String(s.zone).padStart(2,'0'),i))
    if(!next.previewTime&&paused) pausePreview(false)
    $('play').disabled=!!preview
    $('intro').hidden=!view.hasIntro
    $('report').textContent='Compatibility · '+next.skipped.size+' skipped'
    if(!preview && !next.rooms.length && !next.solids.length && !next.portals.length && !next.items.some(i=>i.geo||i.enemy||i.control||i.visual||i.emitter)) {
      $('message').textContent=doc.ops.length?'No visible geometry in this output':'Use Add operator to start'
      $('message').hidden=false
    }
  } catch(e) { error(e) }
}
const grid=operatorPage({info,label,select,preview:render,change,add,jump(op){
  const target=inputs(op)[0]
  if(target&&doc.ops.includes(target)) select(target,true)
}})
function list() {
  const q=$('search').value.trim().toLowerCase()
  const box=$('list')
  box.replaceChildren()
  box.hidden=!q
  $('page').hidden=!!q
  if(!q) return
  for(const page of doc.pages) for(const op of page.ops) {
    if(![op.name,...op.links,info(op).name,'#'+op.id].some(s=>s.toLowerCase().includes(q))) continue
    const b=element('button',label(op)+' · '+page.name,box,()=>select(op,true))
    b.title=info(op).name+' #'+op.id
    if(box.childElementCount>=1000) return
  }
  if(!box.childElementCount) element('p','No matches',box)
}
function animationPanel(panel,op) {
  element('h4','Animation',panel)
  const sources=['Time','Velocity','Modulation','Select']
  const waves=['Linear','Sin','Cos','Pulse','Ramp']
  const parameters=info(op).labels.map(s=>s.replace(/^\*\d*/,''))
  const outputs=op.program.filter(a=>a.byte===0x91)
  function choose(title,labels,value,parent) {
    const select=element('select',undefined,element('label',title,parent))
    select.setAttribute('aria-label',title)
    labels.forEach((s,i)=>{if(s) option(select,s,i)})
    select.value=value
    return select
  }
  function number(title,value,parent) {
    const input=element('input',undefined,element('label',title,parent))
    input.type='number'
    input.step='any'
    input.value=value
    return input
  }
  for(const output of outputs) {
    const column=op.program.filter(a=>a.x===output.x)
    const constants=column.filter(a=>a.byte===24)
    const wave=column.find(a=>a.byte>=18&&a.byte<=21)
    const box=element('fieldset',undefined,panel)
    element('legend',parameters[output.param],box)
    const source=choose('Variable',sources,column[0].param,box)
    const rate=number('Multiply by',constants[0].value[0],box)
    const func=choose('Function',waves,wave?wave.byte-17:0,box)
    const amplitude=number('Amplitude',constants[1]?.value[0]??1,box)
    amplitude.parentElement.hidden=!wave
    func.onchange=()=>{amplitude.parentElement.hidden=func.value==='0'}
    function update(remove) {
      if(!remove&&(!Number.isFinite(rate.valueAsNumber)||!Number.isFinite(amplitude.valueAsNumber))) return
      edit(p=>{
        const node=p.nodes[op.id]
        node.program=node.program.filter(a=>a.x!==output.x)
        if(!remove) node.program.push(...expression(output.param,rate.valueAsNumber,
          +func.value?amplitude.valueAsNumber:undefined,+source.value,17+(+func.value)))
      })
    }
    const buttons=row(box)
    element('button','Apply',buttons,()=>update(false))
    element('button','Remove',buttons,()=>update(true))
  }
  const free=parameters.map((name,i)=>{
    if(op.code===0xcd&&i!==7 || outputs.some(a=>a.param===i)) return ''
    return name
  })
  if(free.some(Boolean)) {
    const target=choose('Parameter',free,free.findIndex(Boolean),panel)
    element('button','Add expression',row(panel),()=>edit(p=>{
      const node=p.nodes[op.id]
      node.program??=[]
      node.program.push(...expression(+target.value,1))
    }))
  }
}

function select(op,navigate=false) {
  selected=op
  if(op) $('page').value=op.page.id
  $('search').value=''
  list()
  const panel=$('params'),page=doc.pages[+$('page').value]
  grid.draw(page,op,navigate)
  panel.replaceChildren()
  $('index').textContent=op?'#'+op.id:''
  $('source').textContent=page.name
  if(!op) return
  const meta=info(op)
  element('h3',label(op),panel)
  element('p',meta.group+'  /  '+meta.name+(op.animations?'  /  '+op.animations+' animation ops':''),panel)
  const actions=row(panel)
  element('button','Preview',actions,()=>render(op))
  const model=doc.custom
  if(model) {
    const field=element('input',undefined,row(panel))
    field.value=op.name
    field.setAttribute('aria-label','Operator name')
    field.onchange=()=>edit(p=>{
      const value=field.value.trim()
      p.nodes[op.id].name=value
      for(const n of p.nodes) {
        if(n.local===op.name) n.local=value
        if(n.links) n.links=n.links.map(s=>s===op.name?value:s)
        if(n.sectors) n.sectors=n.sectors.map(s=>s===op.name?value:s)
      }
    })
    function reference(title,targets,current,assign) {
      const picker=element('select',undefined,element('label',title,panel))
      picker.setAttribute('aria-label',title)
      option(picker,'—','')
      for(const target of targets) option(picker,target.page.name+' / '+target.name,target.name)
      picker.value=current||''
      picker.onchange=()=>edit(p=>assign(p.nodes[op.id],picker.value))
    }
    if(op.code===1) {
      reference('Store',doc.ops.filter(o=>o!==op),op.local,(n,value)=>{n.local=value;delete n.store})
      if(doc.library) reference('Library',Array.from(doc.library.names.values()),op.store?.name,
        (n,value)=>{n.store=value;delete n.local})
    }
    if(op.code===0xcd) {
      const sectors=doc.ops.filter(o=>o.code===0xcb)
      for(const [i,title] of ['Sector A','Sector B'].entries()) {
        reference(title,sectors,op.links[i],(n,value)=>{
          n.sectors??=['','']
          n.sectors[i]=value
        })
      }
    }
    function link(title,index,targets) {
      reference(title,targets,op.links[index],(node,value)=>{
        node.links??=[]
        node.links[index]=value
      })
    }
    if(op.code===0x96) link('Material',0,doc.ops.filter(o=>o.code===0xd0))
    if(op.code===0xd0) {
      const textures=doc.ops.filter(isBitmap)
      for(const [i,title] of ['Texture 1','Texture 2','Texture 3','Texture 4','Bump Texture'].entries())
        link(title,i,textures)
    }
    if(op.code===0x9c && (op.u[6]&3)===2) {
      const events=doc.ops.filter(o=>o.code===6)
      link('Item Event',0,events)
      link('Collect Event',1,events)
    }
    if(op.code===0xc3||op.code===0xcd) animationPanel(panel,op)
    if(op.code===0x31) {
      const field=element('input',undefined,row(panel))
      field.value=op.text[0]
      field.setAttribute('aria-label','Text')
      field.onchange=()=>edit(p=>{p.nodes[op.id].text=field.value})
    }
    for(const input of inputs(op)) element('button',label(input),row(panel),()=>select(input,true))
  } else {
    if(doc.names.get(op.name)===op) {
      const button=element('button','Use in new project',row(panel),()=>{
        load('Composition.json',fromStore(doc,op.name))
      })
      button.title='Embed the current .k file as a library in an editable JSON composition'
    }
    const links=inputs(op)
    if(links.length) element('h4','Inputs and links',panel)
    for(const input of links) element('button',label(input)+' · #'+input.id,row(panel),()=>select(input,true))
    if(op.text.length) element('p',op.text.join(' '),panel)
  }
  if(op.u.length) element('h4','Parameters',panel)
  for(let i=0;i<op.u.length;i++) {
    const type=op.code===0xd0&&[52,53].includes(i)?'c':meta.types[i]
    if(type==='-') continue
    if(model&&op.code===0x9c&&i===10&&(op.u[6]&3)===2) {
      const triggers=['Never','Enter','Leave','Collect once','Collect 10s','Collect 30s','Collect 60s','Collect 300s','Use','Hit','Always','Inside','Hit or enter']
      const actions=['None','Enable switch','Disable switch','Toggle switch','Set switch','Set value','Max value','Min value','Add value','Subtract value','Jump pad','Checkpoint']
      for(const [title,choices,shift] of [['When',triggers,4],['Action',actions,0]]) {
        const picker=element('select',undefined,element('label',title,panel))
        choices.forEach((label,j)=>option(picker,label,j))
        picker.value=(op.u[i]>>shift)&15
        picker.onchange=()=>edit(p=>{
          p.nodes[op.id].values[i]=(op.u[i]&~(15<<shift))|(+picker.value<<shift)
        })
      }
      continue
    }
    const boundsLabel=(op.code===0x9c||op.code===0xcd)&&i<6?['Min X','Max X','Min Y','Max Y','Min Z','Max Z'][i]:null
    const materialLabel=op.code===0xd0&&i>=28&&i<=31?'Color '+(i-27)+' RGB':null
    const caption=(boundsLabel||materialLabel||meta.labels[i]||'Word '+i).replace(/^\*\d*/,'').replace('Posision','Position')
    const line=element('label',caption,panel)
    const field=element('input',undefined,line)
    const float=isFloat(type)
    field.type=type==='c'?'color':'number'
    field.step=float?'any':'1'
    field.value=type==='c'?'#'+(op.u[i]&0xffffff).toString(16).padStart(6,'0'):float?Number(op.f[i].toPrecision(7)):op.u[i]
    field.onchange=()=>{
      const v=type==='c'?((op.u[i]&0xff000000)|parseInt(field.value.slice(1),16))>>>0:field.valueAsNumber
      if(!Number.isFinite(v)) return
      if(model) edit(p=>{p.nodes[op.id].values=Array.from(op.u,(x,j)=>i===j?v:isFloat(meta.types[j])?op.f[j]:x)})
      else {
        remember({id:op.id,i,value:op.u[i]})
        ;(float?op.f:op.u)[i]=v
        render(root)
      }
    }
  }
}
function remember(entry) {
  history.push(entry)
  if(history.length>80) history.shift()
  $('undo').disabled=false
  changed=true
  $('filename').textContent=fileName+' *'
}
function edit(fn,id=selected?.id) {
  const model=structuredClone(doc.custom)
  fn(model)
  try {
    const next=projectDoc(model,classes,doc.library)
    remember({doc,id:selected?.id})
    install(next,id,undefined,true)
  } catch(e) {select(selected);error(e)}
}
function install(next,id,store,keep=false) {
  const page=keep?Math.min(+$('page').value,next.pages.length-1):0
  $('newPage').hidden=!next.custom
  const preview=keep&&root!==output&&next.ops.length>=doc.ops.length?root?.id:null
  doc=next
  output=doc.names.get(store)||doc.root||doc.names.get('101')||doc.names.values().next().value||doc.ops.at(-1)
  if(!output) throw Error('Empty .k document')
  $('page').replaceChildren()
  for(const p of doc.pages) option($('page'),'  '.repeat(Math.min(12,p.level))+p.name,p.id)
  $('page').value=page
  for(const opt of [...$('add').options].slice(1)) {
    const code=+opt.value
    opt.hidden=opt.disabled=!doc.custom&&([1,2,203,205].includes(code)||!classes[code].conv)
  }
  $('music').hidden=!music || doc.music!=='kkrieger6.v2m'
  if($('music').hidden) {music?.pause();$('music').classList.remove('active')}
  $('search').value=''
  $('summary').textContent=doc.pages.length+(doc.pages.length===1?' page':' pages')+'  /  '+doc.ops.length.toLocaleString('en-US')+' operators  /  '+(doc.custom?'Web project':'Werk v'+doc.version)
  $('total').textContent=doc.pages.length.toLocaleString('en-US')
  select(doc.ops[id]||(keep?doc.pages[page].ops[0]:doc.custom?doc.ops[0]:output),!keep)
  render(doc.ops[preview]||output)
}
function load(name,data,store) {
  const next=/\.k$/i.test(name)?openProject(data,classes):projectDoc(stackProject(data instanceof ArrayBuffer?JSON.parse(new TextDecoder().decode(data)):data,classes),classes)
  fileName=next.custom&&!next.library?name.replace(/\.json$/i,'.k'):name
  $('filename').textContent=fileName
  history.length=0
  changed=false
  $('undo').disabled=true
  install(next,undefined,store)
}
function play() {view.play(result.spawns[+$('spawn').value])}
function intro() {view.startIntro(result.spawns[+$('spawn').value])}
$('intro').onclick=intro
$('play').onclick=()=>view.playing?view.stop():play()
$('spawn').onchange=()=>view.playing?play():view.reset(result.spawns[+$('spawn').value])
$('volumes').onclick=()=>view.volumes($('volumes').classList.toggle('active'))
$('wire').onclick=()=>view.wire($('wire').classList.toggle('active'))
$('expand').onclick=()=>document.body.classList.toggle('full')
$('home').onclick=()=>{render();if(!doc.custom) select(output,true)}
function pausePreview(value) {
  paused=value
  view.pause(value)
  $('pause').textContent=value?'▶':'Ⅱ'
}
$('pause').onclick=()=>pausePreview(!paused)
$('time').oninput=()=>view.seek(+$('time').value)
$('search').oninput=list
$('newPage').onclick=()=>{
  const name=prompt('Page name')?.trim()
  if(!name||doc.pages.some(page=>page.name===name)) return
  const count=doc.pages.length
  edit(p=>{
    p.pages??=['Composition']
    p.pages.push(name)
  })
  $('page').value=count
  $('page').onchange()
}
$('page').onchange=()=>{$('search').value='';select(doc.pages[+$('page').value].ops[0],true);$('sheet').focus()}
function unique(nodes,name) {
  let value=name
  for(let i=2;nodes.some(n=>n.name===value);i++) value=name+' '+i
  return value
}
function binary(ps,remove,add,id) {
  try {
    const next=changeWerk(doc,ps,remove,add)
    remember({buffer:doc.buffer,id:selected?.id,store:output.name})
    install(next,id,output.name,true)
    return true
  } catch(e) {error(e);return false}
}
function change(ps,copy,remove=new Set()) {
  const ids=ps.map(({op},i)=>copy?doc.ops.length+i:op.id)
  const id=ids[0]??doc.ops.filter(o=>!remove.has(o)).findIndex(o=>o.page===selected?.page&&o.page.ops.includes(o))
  if(doc.custom) edit(p=>{
    for(const {op,x,y,width,bypass=op.bypass} of ps) {
      const n=p.nodes[op.id]
      if(copy) p.nodes.push({...structuredClone(n),name:unique(p.nodes,n.name),x,y,width})
      else Object.assign(n,{x,y,width,bypass})
    }
    p.nodes=p.nodes.filter((n,i)=>!remove.has(doc.ops[i])&&!remove.has(doc.names.get(n.local)))
    for(const n of p.nodes) if(n.links) n.links=n.links.map(s=>remove.has(doc.names.get(s))?'':s)
    for(const n of p.nodes) if(n.sectors) n.sectors=n.sectors.map(s=>remove.has(doc.names.get(s))?'':s)
  },id)
  else {
    const extra=copy?ps.map(({op,x,y,width})=>({copy:op,page:op.page,x,y,width})):[]
    if(!binary(copy?[]:ps,remove,extra,id)) return
  }
  return ids
}
function add(code,placement) {
  const id=doc.ops.length
  const node={...placement,page:+$('page').value,name:unique(doc.ops,classes[code].name),code,inputs:[],values:[...defaults.get(code)]}
  if(doc.custom) edit(p=>p.nodes.push(node),id)
  else {
    const {u}=projectDoc({version:1,nodes:[{...node,page:0}]},classes).ops[0]
    binary([],new Set(),[{...placement,page:doc.pages[+$('page').value],code,conv:classes[code].conv,u}],id)
  }
  if(selected?.id===id) grid.draw(selected.page,selected,true)
}
$('undo').onclick=()=>{
  const last=history.pop()
  if(!last) return
  if(last.buffer) install(readWerk(last.buffer),last.id,last.store,true)
  else if(last.doc) install(last.doc,last.id,undefined,true)
  else {const op=doc.ops[last.id];op.u[last.i]=last.value;select(op,true);render(root)}
  $('undo').disabled=!history.length
}
$('report').onclick=()=>{
  const missing=[...result.skipped].map(c=>typeof c==='number'?info({code:c}).name+' (0x'+c.toString(16)+')':c)
  $('details').textContent='This view uses three.js approximations for mesh refinement, textures, lighting, effects, motion and physics. The count covers skipped operations encountered during evaluation. It does not measure visual fidelity or full support for each parameter.\n\nSkipped in this view\n'+(missing.join(', ')||'None reported')
  document.querySelector('dialog').showModal()
}
const discard=()=>!changed||confirm('Discard unsaved changes?')
$('new').onchange=()=>{
  const mode=$('new').value
  $('new').value=''
  if(mode && discard()) load(mode+'.json',template(mode))
}
$('open').onclick=()=>$('file').click()
$('file').onchange=async()=>{
  const file=$('file').files[0]
  $('file').value=''
  if(file && discard()) {
    try {load(file.name,await file.arrayBuffer())} catch(e) {error(e)}
  }
}
$('save').onclick=()=>{
  const a=document.createElement('a')
  let bytes=doc.buffer
  try {
    if(doc.custom) bytes=doc.library?JSON.stringify(doc.custom,null,2):writeProject(doc,classes)
  } catch(e) {
    if(!(e instanceof RangeError)) {error(e);return}
    bytes=JSON.stringify(doc.custom,null,2)
    error(Error('Saved JSON to preserve characters outside the .k character set.'))
  }
  a.href=URL.createObjectURL(new Blob([bytes]))
  a.download=typeof bytes==='string'?fileName.replace(/\.k$/i,'.json'):fileName
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  changed=false
  $('filename').textContent=fileName
}
window.addEventListener('beforeunload',e=>{if(changed){e.preventDefault();e.returnValue=true}})
window.addEventListener('keydown',e=>{
  if(e.target.matches('input,select')) return
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ') {e.preventDefault();$('undo').click()}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyS') {e.preventDefault();$('save').click()}
  if(e.code==='KeyR' && view.playing) play()
})
const files=JSON.parse($('files')?.textContent||'{}')
async function fetchData(path,type='json') {
  const response=await fetch(files[path]||path)
  if(!response.ok) throw Error('Could not read '+path)
  return response[type]()
}
try {
  const manifest=await fetchData('manifest.json')
  if(manifest.music) {
    soundData=await fetchData('effects.pcm','arrayBuffer')
    music=new Audio(files['music.ogg']||'music.ogg')
    music.loop=true
    music.volume=.6
    music.onerror=()=>{
      $('music').classList.remove('active')
      $('music').title='Audio output failed. Check the browser audio device.'
    }
  }
  classes=await fetchData('classes.json')

  operatorMenu($('add'))
  view=viewport(document.querySelector('canvas'),frame)
  load(manifest.name,await fetchData(manifest.file,'arrayBuffer'),manifest.root)
  const mode=document.body.dataset.mode
  const direct=new URLSearchParams(location.search).has('play')
  if(mode==='player'||(!mode&&manifest.player)||direct) {
    document.body.classList.add('full')
    if(result.spawns.length) direct?play():intro()
  }
} catch(e) {error(e)}
