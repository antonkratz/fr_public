import {readWerk} from './werk.js'
import {compile} from './geometry.js'
import {viewport} from './view.js'
import {projectDoc,template,defaults,extendClasses,isFloat,sources,fromStore} from './projects.js'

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
const colors={MESH:'#65c4e6',SCENE:'#a998ff',MATERIAL:'#ffb278',BITMAP:'#79d8a5',GAME:'#ff856b'}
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
const label = op=>op.name||op.links?.[0]||info(op).name
const inputs = op=>[...op.inputs,...(op.links||[]).map(n=>(doc.library||doc).names.get(n)).filter(Boolean)]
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
    'HP '+game.health+'   /   Kills '+game.score+(game.pickups.length?'   /   Beacons '+game.taken+' of '+game.pickups.length:'')+
    (result.campaign&&result.settings?'   /   Checkpoint '+game.checkpoint.zone+'   /   Slot '+(game.selected+1)+'   /   Ammo '+(game.selected?game.values[4+(game.selected>>1)]:'∞'):'')+
    (game.noticeTime?'   /   '+game.notice:'')
  $('time').value=clock%60
  $('seconds').textContent=(clock%60).toFixed(2)+' s'
}
function render(op=output) {
  try {
    const preview=op!==doc.root && isBitmap(op)
    const next=compile(doc,preview?null:op)
    view.stop()
    view.show(doc,next,preview?op:null)
    result=next
    root=op
    $('message').hidden=true
    $('loading').hidden=true
    $('wire').classList.remove('active')
    $('viewName').textContent=op===doc.root?'Composition':label(op)+'  /  #'+op.id
    $('spawn').hidden=!next.spawns.length
    $('spawn').replaceChildren()
    next.spawns.forEach((s,i)=>option($('spawn'),'Spawn '+String(s.zone).padStart(2,'0'),i))
    $('timebar').hidden=!next.items.some(i=>i.motion)
    $('play').disabled=!!preview
    $('intro').hidden=!view.hasIntro
    $('report').textContent='Compatibility · '+next.skipped.size+' skipped'
    if(!preview && !next.items.some(i=>i.geo||i.enemy||i.motion||i.pickup||i.control||i.visual||i.emitter)) {
      $('message').textContent=doc.ops.length?'No visible geometry in this output':'Use Add operator to start'
      $('message').hidden=false
    }
  } catch(e) { error(e) }
}
function list() {
  const q=$('search').value.trim().toLowerCase()
  const all=q?doc.ops.filter(op=>[op.name,...op.links,info(op).name,'#'+op.id].some(s=>s.toLowerCase().includes(q))):doc.pages[+$('page').value].ops
  const box=$('list')
  box.replaceChildren()
  const matches=all.slice(0,1000)
  if(!matches.includes(selected) && all.includes(selected)) matches.push(selected)
  for(const op of matches) {
    const b=element('button',undefined,box,()=>select(op))
    b.title=op.page.name+' · '+info(op).name+' #'+op.id
    b.ondblclick=()=>render(op)
    element('i',undefined,b).style.setProperty('--tag',colors[info(op).group]||'#9da6b6')
    element('span',label(op),b)
    element('em',op.name?info(op).name:'#'+op.id,b)
    if(op===selected) b.className='selected'
  }
  if(all.length>matches.length) element('p','Showing the first 1,000 matches. Refine the search.',box)
  if(!all.length) element('p','No operators',box)
  box.querySelector('.selected')?.scrollIntoView({block:'nearest'})
}
function select(op,navigate=false) {
  selected=op
  if(op && (navigate||!$('search').value)) {
    $('search').value=''
    $('page').value=op.page.id
  }
  list()
  const flow=$('flow'), panel=$('params')
  flow.replaceChildren()
  panel.replaceChildren()
  $('index').textContent=op?'#'+op.id:''
  $('source').textContent=op?op.page.name:''
  if(!op) return
  const meta=info(op)
  const card=item=>{
    const button=element('button',undefined,flow,()=>select(item,true))
    button.style.setProperty('--tag',colors[info(item).group]||'#c3c9d9')
    element('b',info(item).name,button)
    element('span',item.name||'#'+item.id,button)
    if(item===op) button.className='selected'
  }
  inputs(op).forEach(card)
  if(inputs(op).length) element('span','→',flow)
  card(op)
  const consumers=doc.ops.filter(i=>i.inputs.includes(op)||(op.name && i.links.includes(op.name)))
  if(consumers.length) element('span','→',flow)
  consumers.slice(0,30).forEach(card)
  flow.querySelector('.selected').scrollIntoView({block:'nearest',inline:'center'})
  element('h3',label(op),panel)
  element('p',meta.group+'  /  '+meta.name+(op.animations?'  /  '+op.animations+' animation ops':''),panel)
  const actions=row(panel)
  element('button','Preview',actions,()=>render(op))
  const model=doc.custom
  if(model) {
    element('button','Delete',actions,()=>edit(p=>{
      p.nodes.splice(op.id,1)
      for(const n of p.nodes) n.inputs=n.inputs.filter(v=>v!==op.name)
    },Math.max(0,op.id-1)))
    const field=element('input',undefined,row(panel))
    field.value=op.name
    field.setAttribute('aria-label','Operator name')
    field.onchange=()=>edit(p=>{
      const value=field.value.trim()
      p.nodes[op.id].name=value
      for(const n of p.nodes) n.inputs=n.inputs.map(v=>v===op.name?value:v)
    })
    if(op.store) {
      element('h4','Imported store',panel)
      const picker=element('select',undefined,row(panel))
      for(const name of [...doc.library.names.keys()].sort()) option(picker,name,name)
      picker.value=op.store.name
      picker.onchange=()=>edit(p=>{p.nodes[op.id].store=picker.value})
    }
    if(op.code===0x31) {
      const field=element('input',undefined,row(panel))
      field.value=op.text[0]
      field.setAttribute('aria-label','Text')
      field.onchange=()=>edit(p=>{p.nodes[op.id].text=field.value})
    }
    if(!sources.has(op.code)) {
      element('h4',op.code===514?'Inputs · mesh, then bitmap':'Inputs',panel)
      const makeInput=(value,i)=>{
        const r=row(panel)
        const picker=element('select',undefined,r)
        option(picker,'＋ Input','')
        for(const other of doc.ops) if(other!==op) option(picker,other.name,other.name)
        picker.value=value
        picker.onchange=()=>edit(p=>{
          const arr=p.nodes[op.id].inputs
          if(picker.value) arr[i]=picker.value
          else arr.splice(i,1)
        })
      }
      op.inputs.forEach((v,i)=>makeInput(v.name,i))
      const max=[0xc1,0x24,0x92].includes(op.code)?64:[0x2a,0xe8].includes(op.code)?3:
        [514,9,0x2d,0x30,0x8f,0xe7].includes(op.code)?2:1
      if(op.inputs.length<max) makeInput('',op.inputs.length)
    }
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
    const type=meta.types[i]
    if(type==='-') continue
    const caption=(meta.labels[i]||'Word '+i).replace(/^\*\d*/,'').replace('Posision','Position')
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
        remember({op,i,value:op.u[i]})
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
    install(next,id)
  } catch(e) {select(selected);error(e)}
}
function install(next,id,store) {
  doc=next
  output=doc.root||doc.names.get(store)||doc.names.get('101')||doc.names.values().next().value||doc.ops.at(-1)
  if(!output) throw Error('Empty .k document')
  $('page').replaceChildren()
  for(const p of doc.pages) option($('page'),p.id+'   '+p.name,p.id)
  $('page').hidden=!!doc.custom
  $('add').hidden=!doc.custom
  $('add').lastElementChild.disabled=!doc.library
  $('music').hidden=!music || doc.music!=='kkrieger6.v2m'
  if($('music').hidden) {music?.pause();$('music').classList.remove('active')}
  $('search').value=''
  $('summary').textContent=doc.pages.length+(doc.pages.length===1?' page':' pages')+'  /  '+doc.ops.length.toLocaleString('en-US')+' operators  /  '+(doc.custom?'Web project':'Werk v'+doc.version)
  $('total').textContent=doc.ops.length.toLocaleString('en-US')
  select(doc.ops[id]||(doc.custom?doc.ops[0]:output),true)
  render()
}
function load(name,data,store) {
  const next=/\.k$/i.test(name)?readWerk(data):projectDoc(data instanceof ArrayBuffer?JSON.parse(new TextDecoder().decode(data)):data,classes)
  fileName=name
  $('filename').textContent=name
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
$('wire').onclick=()=>view.wire($('wire').classList.toggle('active'))
$('expand').onclick=()=>document.body.classList.toggle('full')
$('home').onclick=()=>{render();if(!doc.custom) select(output,true)}
$('pause').onclick=()=>{paused=!paused;view.pause(paused);$('pause').textContent=paused?'▶':'Ⅱ'}
$('time').oninput=()=>view.seek(+$('time').value)
$('search').oninput=list
$('page').onchange=()=>{$('search').value='';select(doc.pages[+$('page').value].ops[0])}
$('add').onchange=()=>{
  const code=+$('add').value
  $('add').value=''
  let name=classes[code].name
  for(let i=2;doc.names.has(name);i++) name=classes[code].name+' '+i
  const accepts=selected && !(classes[code].group==='IPP' && isBitmap(selected))
  const inputs=accepts&&!sources.has(code)?[selected.name]:[]
  const store=code===515?doc.library.names.keys().next().value:undefined
  edit(p=>p.nodes.push({name,code,inputs,store,values:[...defaults.get(code)]}),doc.ops.length)
}
$('undo').onclick=()=>{
  const last=history.pop()
  if(!last) return
  if(last.doc) install(last.doc,last.id)
  else {last.op.u[last.i]=last.value;select(last.op,true);render(root)}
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
  a.href=URL.createObjectURL(new Blob([doc.custom?JSON.stringify(doc.custom,null,2):doc.buffer]))
  a.download=fileName
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  changed=false
  $('filename').textContent=fileName
}
window.addEventListener('beforeunload',e=>{if(changed){e.preventDefault();e.returnValue=true}})
window.addEventListener('keydown',e=>{
  if(e.target.matches('input,select')) return
  if(e.ctrlKey && e.code==='KeyZ') $('undo').click()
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
  extendClasses(classes)
  option($('add'),'＋ Add operator','')
  for(const code of defaults.keys()) option($('add'),classes[code].name+' · '+classes[code].group,code)
  view=viewport(document.querySelector('canvas'),frame)
  load(manifest.name,await fetchData(manifest.file,'arrayBuffer'),manifest.root)
  const mode=document.body.dataset.mode
  const direct=new URLSearchParams(location.search).has('play')
  if(mode==='player'||(!mode&&manifest.player)||direct) {
    document.body.classList.add('full')
    if(result.spawns.length) direct?play():intro()
  }
} catch(e) {error(e)}
