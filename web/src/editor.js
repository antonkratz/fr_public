import {operatorPage} from './page.js'
import {stackEditor,timelineEditor,splineEditor} from './author.js'
import {readWerk,changeWerk,reviseWerk,defaultOutput,editString} from './werk.js'
import {bitmapFile,bitmapReader,decodeImports,reuseImports} from './bitmap.js'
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
let music,context,soundData,trackFile,trackUrl
const tracks=new Map()
function selectMusic() {
  music?.pause()
  $('music').classList.remove('active')
  if(trackUrl) URL.revokeObjectURL(trackUrl)
  trackUrl=null
  trackFile=tracks.get(doc.music?.split(/[\\/]/).pop())
  music=trackFile?new Audio():null
  $('music').hidden=!music
  if(!music) return
  music.loop=doc.music==='kkrieger6.v2m'
  music.volume=.6
  music.onerror=()=>{
    $('music').classList.remove('active')
    $('music').title='Audio output failed. Check the browser audio device.'
  }
  music.onended=()=>$('music').classList.remove('active')
}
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
  const audio=music
  if(!audio) return
  try {
    if($('music').classList.contains('active')) audio.pause()
    else {
      // The local server need not support byte ranges. A Blob also makes
      // the first seek reliable for a self-contained HTML document.
      if(!trackUrl) {
        const blob=await fetchData(trackFile,'blob')
        if(music!==audio) return
        audio.src=trackUrl=URL.createObjectURL(blob)
      }
      if(result.sequence) {
        audio.currentTime=view.clock
        if(paused) pausePreview(false)
      }
      await audio.play()
    }
    if(music===audio) $('music').classList.toggle('active',!audio.paused)
  } catch(e) {if(music===audio) error(e)}
}
const info = op=>(doc?.version<=13&&classes[op.code]?.legacy)||classes[op.code]||{group:'OTHER',name:'0x'+op.code.toString(16),types:'',labels:[]}
function operatorMenu(select) {
  option(select,'＋ Add operator','')
  const groups=new Map(['ANY','DEMO','SCENE','MESH','MINMESH','MATERIAL','BITMAP','EFFECT','IPP'].map(name=>[name,[]]))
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
function frame({game,playing,clock,triangles,cpu,intro,freeCamera}) {
  for(const {id,volume} of game.sounds.splice(0)) if(playing&&clips.has(id)) {
    const source=context.createBufferSource(),gain=context.createGain()
    source.buffer=clips.get(id)
    gain.gain.value=volume*.45
    source.connect(gain).connect(context.destination)
    source.start()
  }
  document.body.classList.toggle('playing',playing)
  document.body.classList.toggle('hurt',playing && game.hurt>0)
  if(result.sequence) $('report').textContent='Compatibility · '+result.skipped.size+' skipped'
  const demo=result.authoredView&&!result.spawns.length
  $('play').textContent=playing?'■ Stop':demo?'↻ Restart':'▶ Play'
  $('freeCamera').hidden=!result.authoredView||playing||!!intro
  $('freeCamera').classList.toggle('active',!!freeCamera)
  $('credits').textContent=intro?.text||''
  $('credits').style.opacity=intro?.opacity||0
  $('overlay').hidden=!!intro||playing
  document.body.classList.toggle('campaign',!!result.campaign)
  $('hint').hidden=playing&&(!game.ended||!!result.campaign)
  $('stats').textContent=triangles.toLocaleString('en-US')+' triangles'+(cpu?' · CPU':'')
  $('stats').title=cpu?'Canvas 2D fallback. Enable WebGL 2 for full rendering.':'WebGL 2'
  $('hint').textContent=intro?'Press Enter or click to play':
    result.authoredView&&!freeCamera&&!playing?'Demo camera · Z for Free Camera':
    playing?game.ended+' · R to restart':'Drag to orbit · Scroll to zoom · Right drag to pan'
  $('timebar').hidden=!result.previewTime||playing||!!intro
  if(!$('timebar').hidden) {
    $('time').value=clock%Number($('time').max)
    $('seconds').textContent=(clock%Number($('time').max)).toFixed(2)+' s'
  }
}
function render(op=output) {
  try {
    if(doc.custom&&(op.code===0xc6||op.code===0x0f)) op=output
    const preview=info(op).group==='MATERIAL' || (op!==doc.root && isBitmap(op))
    const next=compile(doc,preview?null:op)
    view.stop()
    if(result?.sequence) {music?.pause();$('music').classList.remove('active')}
    view.show(doc,next,preview?op:null)
    $('time').max=next.sequence?.duration||(next.timeline||[]).reduce((t,e)=>Math.max(t,Math.ceil(e.stop*60/(next.bpm||60))),60)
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
    if(!preview && !next.authoredView && !next.rooms.length && !next.solids.length && !next.portals.length && !next.items.some(i=>i.geo||i.enemy||i.control||i.visual||i.emitter)) {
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
  const parameters=info(op).labels.map(s=>s.replace(/^:?\*\d*\s*/,''))
  const outputs=op.program.filter(a=>a.byte===0x91)
  if(outputs.some(out=>{
    const col=op.program.filter(a=>a.x===out.x)
    return !/^(2,24,)(1[89],24,|2[01],24,)?145$/.test(col.map(a=>a.byte).join())||
      col.some((a,i)=>a.width!==1||a.y!==i||a.auto||a.x!==out.param)||col[0].param>3
  })||op.program.some(a=>!outputs.some(o=>o.x===a.x))) return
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
    if(!isFloat(info(op).types[i])||op.code===0xcd&&i!==7 || outputs.some(a=>a.param===i)) return ''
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

function viewportPanel(panel,op,change,field) {
  function choice(title,word,shift,mask,options) {
    const picker=element('select',undefined,element('label',title,panel))
    picker.setAttribute('aria-label',title)
    options.forEach((name,i)=>option(picker,name,i))
    picker.value=op.u[word]>>shift&mask
    picker.onchange=()=>change(word,((op.u[word]&~(mask<<shift))|(+picker.value<<shift))>>>0)
  }
  const toggle=(title,shift)=>choice(title,1,shift,1,['Off','On'])
  const flags=op.u[1]
  choice('Size',0,0,7,['Large','Medium','Small','Full','Screen'])
  toggle('Clear color',0)
  toggle('Clear Z-buffer',1)
  field(2)
  choice('Lighting',1,4,3,['Shadows','Simple','No specular'])
  element('h4','Camera',panel)
  toggle('Master cam',2)
  choice('View',1,8,3,['Normal','2D billboard','3D billboard'])
  choice('Aspect',1,12,1,['Screen','Render target'])
  if(!(flags&4)&&!(flags&0x300)) for(let i=3;i<6;i++) field(i)
  if(flags&0x300) field(8)
  else if(!(flags&4)) for(let i=6;i<=8;i++) field(i)
  if(!(flags&4)||(flags&0x300)) for(let i=9;i<=14;i++) field(i)
  else element('p','Uses the shared camera. Master Camera sets the lens. Scene Camera sets the pose.',panel)
  element('h4','Fog',panel)
  for(let i=15;i<=17;i++) field(i)
  element('h4','Window',panel)
  for(let i=20;i<=23;i++) field(i)
  toggle('Stereo 3D',6)
  if(flags&64) {field(18);field(19)}
}

const material20Slots=['Main','Detail 1','Detail 2','Alpha Map','Bump','Detail Bump','Envi']
// Each control edits only its own bits in the original Material record.
function materialPanel(panel,op,change,field) {
  const {u}=op,multi=!!(u[48]&0x1e)
  function choice(title,i,shift,mask,options,value=u[i]>>shift&mask) {
    const picker=element('select',undefined,element('label',title,panel))
    picker.setAttribute('aria-label',title)
    options.forEach((name,j)=>{if(name) option(picker,name,j)})
    picker.value=value
    picker.onchange=()=>change(i,((u[i]&~(mask<<shift))|(+picker.value<<shift))>>>0)
    return picker
  }
  const toggle=(title,i,bit)=>choice(title,i,bit,1,['Off','On'])
  function rawParameters() {
    const raw=element('details',undefined,panel)
    element('summary','Raw parameters',raw)
    for(let i=0;i<u.length;i++) field(i,raw)
  }
  if(op.code===0xd3) {
    field(1)
    toggle('Specular highlights',0,0)
    if(u[0]&1) {
      field(2)
      field(3)
      toggle('Specular map',0,7)
    }
    toggle('Shadows',0,4)
    toggle('Double intensity',0,6)
    const transforms=new Set()
    material20Slots.forEach((title,slot)=>{
      const i=slot<4?8+slot:12+slot
      if(op.inputs.length) choice(title+' source',i,24,3,['Link','Input 1','Input 2','Input 3'])
      if(!op.links[slot]&&!(u[i]&0x3000000)) return
      element('h4',title,panel)
      if(slot===1||slot===2) choice(title+' op',i,16,15,['Mul','Mul2','Mul4','Add','Smooth'])
      if(slot===6) choice('Envi mapping',i,16,1,['Sphere','Reflection'])
      choice(title+' address',i,8,1,['Tile','Clamp'])
      choice(title+' filter',i,0,7,['Nearest','Linear','Mipmap','Trilinear','Aniso'])
      if(slot===6) return
      choice(title+' UV',i,12,3,slot<4?['Untransformed','Scaled','Trans1','Trans2']:['Untransformed','Scaled'])
      const transform=u[i]>>12&3
      if(transform===1) field(i+4)
      if(transform>1) transforms.add(transform)
    })
    if(transforms.has(2)) for(let i=24;i<=32;i++) field(i)
    if(transforms.has(3)) for(let i=33;i<=37;i++) field(i)
    rawParameters()
    return
  }
  const shading=choice('Shading',48,1,15,['Unlit','Multipass'],+multi)
  shading.onchange=()=>change(48,((u[48]&~0x1e)|(+shading.value?0x0a:0))>>>0)
  const sources=['Unused',null,null,null,'Texture 1','Texture 2','Texture 3','Texture 4',
    'Color 1','Color 2','Color 3','Color 4','0.5','0','2']
  if(!multi) {
    choice('Blend',0,12,15,['Opaque','Alpha','Add','Mul','Mul2','Smooth','Sub','InvDestMul2'])
    choice('Depth',0,8,3,['Off','Write','Read','Read + write'])
    choice('Alpha A',23,0,15,sources)
    choice('Alpha B',23,4,15,sources.slice(0,8))
    toggle('Invert A',23,8)
    toggle('Invert B',23,9)
    toggle('Alpha test',0,0)
    toggle('Invert cull',0,2)
    toggle('Fog',0,6)
    choice('Tex 3 mapping',1,4,3,['UV','Sphere','Reflection'])
  } else {
    toggle('Light',48,1)
    toggle('Cast shadow',48,2)
    toggle('Texture',48,3)
    toggle('Envi',48,4)
    toggle('Alpha test (Tex 1)',48,10)
    if(u[48]&2) {
      toggle('Specular',48,9)
      if(u[48]&512) {
        toggle('Specular map',48,13)
        field(51)
      }
      field(52)
      field(53)
    }
    if(u[48]&16) {
      choice('Envi mapping',48,8,1,['Reflection','Sphere'])
      toggle('Env alpha mask',48,14)
      toggle('Env opaque',48,15)
    }
  }
  toggle('Double sided',0,1)
  field(49)
  field(48)
  if(!multi||(u[48]&8)) {
    element('h4','Combiner',panel)
    for(const [i,title,color] of [[9,'Color 1',28],[10,'Color 2',29],[11,'Tex 1'],[12,'Tex 2'],
      [15,'Color 3',30],[16,'Color 4',31],[17,'Tex 3'],[18,'Tex 4']]) {
      choice(title,i,4,15,['Nop','Set','Add','Sub','Mul','Mul2','Mul4','Mul8','Smooth','Lerp'])
      if(u[i]&240) choice(title+' fade',i,0,15,['None',...sources.slice(1)])
      if(color) field(color)
    }
  }
  const transforms=new Set()
  for(const [i,slot,title,scale] of [[4,0,'Tex 1',24],[5,1,'Tex 2',25],[6,2,'Tex 3',26],[7,3,'Tex 4',27],
    [56,4,'Bump',60],[58,6,'Envi',62]]) {
    if(!op.links[slot]&&slot!==0) continue
    element('h4',title,panel)
    choice(title+' address',i,8,1,['Tile','Clamp'])
    choice(title+' filter',i,0,7,['Nearest','Linear','Mipmap','Aniso','Mip nearest','Bilinear'])
    choice(title+' UV',i,12,3,slot<4?['Untransformed','Scaled','Trans1','Trans2']:['Untransformed','Scaled'])
    const transform=u[i]>>12&3
    if(transform===1) field(scale)
    if(transform>1) transforms.add(transform)
  }
  if(transforms.has(2)) for(let i=34;i<=42;i++) field(i)
  if(transforms.has(3)) for(let i=43;i<=47;i++) field(i)
  rawParameters()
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
  element('button','Animation stack',actions,()=>stackEditor(doc,op,meta,applyRecords))
  if(op.code===0x41) element('button','Export PNG',actions,()=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=512
    const data=bitmapReader(doc,512)(op)
    if(!op.u[0]) for(let i=3;i<data.length;i+=4) data[i]=255
    canvas.getContext('2d').putImageData(new ImageData(data,512,512),0,0)
    const a=document.createElement('a')
    a.href=canvas.toDataURL()
    a.download=(op.name||'bitmap')+'.png'
    a.click()
  })
  const model=doc.custom
  const cameraOp=[0x0f,0xc6,0xf0].includes(op.code)
  if(model) {
    if(cameraOp&&!(op.code===0xf0&&op.u[1]&0x304)) {
      element('button','Use current view',actions,()=>{
        const values=view.captureCamera(op)
        edit(p=>{
          const node=p.nodes[op.id]
          node.values=Array.from(op.u,(x,i)=>isFloat(meta.types[i])?op.f[i]:x)
          node.values.splice(op.code===0x0f?0:3,6,...values)
        })
      }).title='Copy the current rotation and position. Animated fields still follow their expressions.'
    }
    const field=element('input',undefined,row(panel))
    field.value=op.name
    field.setAttribute('aria-label','Operator name')
    field.onchange=()=>edit(p=>{
      const value=field.value.trim()
      p.nodes[op.id].name=value
      for(const e of p.timeline||[]) if(e.name===op.name) e.name=value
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
    if(op.code===0x3a) {
      const input=element('input',undefined,row(panel))
      input.type='file'
      input.accept='image/png,image/jpeg,image/webp,image/bmp'
      input.setAttribute('aria-label','Import bitmap')
      input.onchange=async()=>{
        const file=input.files[0],before=doc
        if(!file) return
        try {
          const image=await createImageBitmap(file)
          const canvas=document.createElement('canvas')
          canvas.width=Math.min(1024,image.width)
          canvas.height=Math.min(1024,image.height)
          const ctx=canvas.getContext('2d')
          ctx.drawImage(image,0,0,canvas.width,canvas.height)
          image.close()
          const bytes=bitmapFile(ctx.getImageData(0,0,canvas.width,canvas.height))
          let data=''
          for(let i=0;i<bytes.length;i+=16384) data+=String.fromCharCode(...bytes.subarray(i,i+16384))
          if(doc===before) edit(p=>Object.assign(p.nodes[op.id],{image:btoa(data),text:file.name}))
        } catch(e) {error(e)}
      }
    }
    if(op.code===7||op.code===18) {
      const events=doc.ops.filter(o=>o.code===6)
      if(op.code===7) link('Event',0,events)
      else for(let i=0;i<8;i++) link('Weapon '+i,i,events)
    }
    for(let i=0;i<(op.conv>>20&7);i++) {
      const picker=element('select',undefined,element('label','Spline '+i,panel))
      option(picker,'—','')
      for(const name of doc.splines.keys()) option(picker,name,name)
      picker.value=op.curves[i]||''
      picker.onchange=()=>edit(p=>{const node=p.nodes[op.id];node.curves??=[];node.curves[i]=picker.value})
    }
    if(op.code===0x96||op.code===0x110||op.code===0xe9||op.code===0x61) link('Material',0,doc.ops.filter(o=>info(o).group==='MATERIAL'))
    if(op.code===0xeb) link('Render Target',0,doc.ops.filter(o=>o.code===0x26))
    if(op.code===0xd3) {
      const textures=doc.ops.filter(isBitmap)
      material20Slots.forEach((name,i)=>link(name,i,textures))
    }
    if(op.code===0xd0) {
      const textures=doc.ops.filter(isBitmap)
      for(const [i,title] of ['Texture 1','Texture 2','Texture 3','Texture 4','Bump Texture'].entries())
        link(title,i,textures)
      link('Envi',6,textures)
    }
    if(op.code===0x9c && (op.u[6]&3)===2) {
      const events=doc.ops.filter(o=>o.code===6)
      link('Item Event',0,events)
      link('Collect Event',1,events)
    }
    if(op.code===0xc3||op.code===0xcd) animationPanel(panel,op)
    if(op.code===0x31||op.code===0x61||op.code===0x41) {
      if(op.code===0x31) {
        const font=element('input',undefined,element('label','Font',panel))
        font.value=op.text[1]||''
        font.onchange=()=>edit(p=>{
          const node=p.nodes[op.id]
          node.strings=[op.text[0],font.value]
          delete node.image
        })
      }
      const field=element(op.code===0x41?'input':'textarea',undefined,row(panel))
      field.value=op.text[0]
      field.setAttribute('aria-label','Text')
      field.onchange=()=>edit(p=>{
        const node=p.nodes[op.id]
        node.text=field.value
        if(op.code===0x31) delete node.image
      })
    }
    for(const input of inputs(op)) element('button',label(input),row(panel),()=>select(input,true))
  } else {
    if(doc.names.get(op.name)===op) {
      const button=element('button','Use in new project',row(panel),()=>{
        load('Composition.json',fromStore(doc,op.name)).catch(error)
      })
      button.title='Embed the current .k file as a library in an editable JSON composition'
    }
    const links=inputs(op)
    if(links.length) element('h4','Inputs and links',panel)
    for(const input of links) element('button',label(input)+' · #'+input.id,row(panel),()=>select(input,true))
    function stringField(title,field,i,current) {
      const multiline=field==='text'&&!i&&(op.code===0x61||op.code===0x31)
      const input=element(multiline?'textarea':'input',undefined,element('label',title,panel))
      input.value=current
      input.onchange=()=>{
        try {
          const next=editString(doc,op,field,i,input.value)
          remember({buffer:doc.buffer,id:op.id,store:output.name})
          install(next,op.id,next.ops[output.id]?.name,true)
        } catch(e) {input.value=current;error(e)}
      }
    }
    stringField('Operator name','name',0,op.name)
    for(const [key,label] of [['links','Link'],['text','Text'],['curves','Spline']])
      op[key].forEach((s,i)=>stringField(op.code===0x31&&key==='text'&&i===1?'Font':label+' '+i,key,i,s))
  }
  if(op.u.length) element('h4','Parameters',panel)
  function change(i,v) {
    if(!Number.isFinite(v)) return
    const scroll=panel.scrollTop,expanded=panel.querySelector('details')?.open
    if(model) edit(p=>{
      const node=p.nodes[op.id]
      node.values=Array.from(op.u,(x,j)=>i===j?v:isFloat(meta.types[j])?op.f[j]:x)
      if(op.code===0x31&&i!==4) delete node.image
    })
    else {
      remember({id:op.id,i,value:op.u[i]})
      ;(isFloat(meta.types[i])?op.f:op.u)[i]=v
      select(op)
      render(root)
    }
    if(expanded) panel.querySelector('details').open=true
    panel.scrollTop=scroll
  }
  if(op.code===0xf0) viewportPanel(panel,op,change,parameter)
  else if(op.code===0xd0||op.code===0xd3) materialPanel(panel,op,change,parameter)
  else for(let i=0;i<op.u.length;i++) parameter(i)
  if(model&&cameraOp) animationPanel(panel,op)
  function parameter(i,parent=panel) {
    const type=op.code===0xd0&&[52,53].includes(i)?'c':meta.types[i]
    if(type==='-') return
    function maskField(title,shift) {
      const field=element('input',undefined,element('label',title,parent))
      field.type='number'
      field.min=0
      field.max=255
      field.value=(op.u[i]>>shift)&255
      field.onchange=()=>{
        if(field.value&&field.validity.valid) change(i,(op.u[i]&~(255<<shift))|(+field.value<<shift))
      }
    }
    function cycle(title,choices,mask=255) {
      const picker=element('select',undefined,element('label',title,parent))
      choices.forEach((label,j)=>option(picker,label,j))
      picker.value=op.u[i]&mask
      picker.onchange=()=>change(i,(op.u[i]&~mask)|+picker.value)
    }
    if(op.code===0x31&&i===5||op.code===0x61&&i===0) {
      const bits=(title,shift,mask,choices)=>{
        const picker=element('select',undefined,element('label',title,parent))
        choices.forEach((label,j)=>option(picker,label,j))
        picker.value=op.u[i]>>shift&mask
        picker.onchange=()=>change(i,(op.u[i]&~(mask<<shift))|(+picker.value<<shift))
      }
      bits('Font mode',4,7,['Off',...Array.from({length:7},(_,k)=>'Page '+(k+1))])
      if(op.code===0x61) {
        bits('Alignment',8,3,['Left','Center','Right'])
        bits('Debug',2,1,['Off','On'])
      } else {
        bits('Center X',0,1,['Off','On'])
        if(model) bits('Store font in demo',7,1,['Off','On'])
      }
      bits('Center Y',1,1,['Off','On'])
      return
    }
    if(op.code===18&&i===0) return cycle('What',['Weapon shots','Weapon optic','Weapon miss','Weapon hit'])
    if(op.code===0x33&&i===0) return cycle('Mode',['Encode','Decode'])
    if(op.code===0x3c) return cycle('Mode',['Polar to normal','Normal to polar','Rect to normal'],3)
    if(op.code===0xa1&&i<3) {
      const title=['Source 1','Source 2','Destination'][i]
      for(const [k,kind] of ['edges','faces','vertices'].entries()) maskField(title+' '+kind,8*k)
      return
    }
    if(op.code===0x8a||op.code===0x8b) {
      if(i===0) maskField('Select (0 = all)',0)
      else if(i===1) cycle('What',['Normal','Tangent','Color 0','Color 1','UV 0','UV 1','UV 2','UV 3'])
      else cycle('Type',['Border','Edge','Face'])
      return
    }
    if(i<2&&[0x85,0x86,0x94,0xa8,0xaa].includes(op.code)) {
      if(i===0) {
        maskField('Edge mask',0)
        maskField('Face mask',8)
        maskField('Vertex mask',16)
      } else {
        cycle('Mode',['Add','Subtract','Set','Set not'],3)
        if(op.code===0x86||op.code===0xa8||op.code===0xaa) {
          const box=element('input',undefined,element('label','Face → vertex',parent))
          box.type='checkbox'
          box.checked=!!(op.u[i]&4)
          box.onchange=()=>change(i,op.u[i]^4)
        }
      }
      return
    }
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
      return
    }
    const boundsLabel=(op.code===0x9c||op.code===0xcd)&&i<6?['Min X','Max X','Min Y','Max Y','Min Z','Max Z'][i]:null
    const materialLabel=op.code===0xd0&&i>=28&&i<=31?'Color '+(i-27)+' RGB':null
    const caption=(boundsLabel||materialLabel||meta.labels[i]||'Word '+i).replace(/^\*\d*/,'').replace('Posision','Position')
    const line=element('label',caption,parent)
    const field=element('input',undefined,line)
    const float=isFloat(type)
    field.type=type==='c'?'color':'number'
    field.step=float?'any':'1'
    field.value=type==='c'?'#'+(op.u[i]&0xffffff).toString(16).padStart(6,'0'):float?Number(op.f[i].toPrecision(7)):op.u[i]
    field.onchange=()=>{
      const v=type==='c'?((op.u[i]&0xff000000)|parseInt(field.value.slice(1),16))>>>0:field.valueAsNumber
      change(i,v)
    }
    if(type==='c') {
      const title=op.code===0xd0&&i===52?'Specular alpha':caption.replace(/ RGB$/,'')+' alpha'
      const alpha=element('input',undefined,element('label',title,parent))
      Object.assign(alpha,{type:'number',min:0,max:255,step:1,value:op.u[i]>>>24})
      alpha.onchange=()=>{
        if(alpha.value!==''&&alpha.checkValidity()) change(i,((op.u[i]&0xffffff)|(alpha.valueAsNumber<<24))>>>0)
        else alpha.value=op.u[i]>>>24
      }
    }
  }
}
function applyRecords(changes) {
  if(doc.custom) {
    const before=doc
    edit(p=>{
      if(changes.program) p.nodes[changes.op.id].program=changes.program
      else if(changes.splines) {
        const rename=s=>changes.renames.get(s)??s
        p.splines=changes.splines
        for(const n of p.nodes) {
          if(n.curves) n.curves=n.curves.map(rename)
          for(const a of n.program||[]) if(a.byte===25) a.value=rename(a.value)
        }
        for(const e of p.timeline||[]) e.curve=rename(e.curve)
      } else Object.assign(p,changes)
    })
    return before!==doc
  }
  const next=reviseWerk(doc,changes)
  remember({buffer:doc.buffer,id:selected?.id,store:output.name})
  install(next,selected?.id,output.name,true)
}
$('timeline').onclick=()=>timelineEditor(doc,applyRecords)
$('splines').onclick=()=>splineEditor(doc,+$('page').value,applyRecords)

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
  if(keep) reuseImports(next,doc)
  const page=keep?Math.min(+$('page').value,next.pages.length-1):0
  $('newPage').hidden=!next.custom
  const preview=keep&&root!==output&&next.ops.length>=doc.ops.length?root?.id:null
  doc=next
  output=doc.names.get(store)||defaultOutput(doc)
  if(!output) throw Error('Empty .k document')
  $('page').replaceChildren()
  for(const p of doc.pages) option($('page'),'  '.repeat(Math.min(12,p.level))+p.name,p.id)
  $('page').value=page
  for(const opt of [...$('add').options].slice(1)) {
    const code=+opt.value
    opt.hidden=opt.disabled=!doc.custom&&([0x3a,203,205].includes(code)||!classes[code].conv)
  }
  if(!keep) {selectMusic();pausePreview(false)}
  $('search').value=''
  $('summary').textContent=doc.pages.length+(doc.pages.length===1?' page':' pages')+'  /  '+doc.ops.length.toLocaleString('en-US')+' operators  /  '+(doc.custom?'Web project':'Werk v'+doc.version)
  $('total').textContent=doc.pages.length.toLocaleString('en-US')
  select(doc.ops[id]||(keep?doc.pages[page].ops[0]:doc.custom?doc.ops[0]:output),!keep)
  render(doc.ops[preview]||output)
}
async function load(name,data,store) {
  const next=/\.k$/i.test(name)?openProject(data,classes):projectDoc(stackProject(data instanceof ArrayBuffer?JSON.parse(new TextDecoder().decode(data)):data,classes),classes)
  await decodeImports(next)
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
$('freeCamera').onclick=()=>view.setFreeCamera(!view.freeCamera)
$('play').onclick=()=>{
  if(result.authoredView&&!result.spawns.length) {
    view.setFreeCamera(false)
    if(result.sequence&&music) music.currentTime=0
    view.seek(0)
    pausePreview(false)
  } else if(view.playing) view.stop()
  else play()
}
$('spawn').onchange=()=>view.playing?play():view.reset(result.spawns[+$('spawn').value])
$('volumes').onclick=()=>view.volumes($('volumes').classList.toggle('active'))
$('wire').onclick=()=>view.wire($('wire').classList.toggle('active'))
$('expand').onclick=()=>document.body.classList.toggle('full')
$('home').onclick=()=>{render();if(!doc.custom) select(output,true)}
function pausePreview(value) {
  paused=value
  view.pause(value)
  if(result?.sequence&&music&&$('music').classList.contains('active')) {
    if(value) music.pause()
    else music.play().catch(error)
  }
  $('pause').textContent=value?'▶':'Ⅱ'
}
$('pause').onclick=()=>pausePreview(!paused)
$('time').oninput=()=>{
  const t=+$('time').value
  if(result.sequence&&music) music.currentTime=t
  view.seek(t)
}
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
    if(p.timeline) p.timeline=p.timeline.filter(e=>!remove.has(doc.names.get(e.name)))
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
    const {u,conv}=projectDoc({version:1,format:doc.version<14?13:14,nodes:[{...node,page:0}]},classes).ops[0]
    binary([],new Set(),[{...placement,page:doc.pages[+$('page').value],code,conv,u}],id)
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
  if(mode && discard()) load(mode+'.json',template(mode)).catch(error)
}
$('open').onclick=()=>$('file').click()
$('file').onchange=async()=>{
  const file=$('file').files[0]
  $('file').value=''
  if(file && discard()) {
    try {await load(file.name,await file.arrayBuffer())} catch(e) {error(e)}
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
  if(e.target.matches('input,textarea,select')) return
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ') {e.preventDefault();$('undo').click()}
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyS') {e.preventDefault();$('save').click()}
  if(e.code==='KeyR' && view.playing) play()
  if(e.code==='KeyZ'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat&&!$('freeCamera').hidden)
    $('freeCamera').click()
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
    tracks.set('kkrieger6.v2m','music.ogg')
  }
  for(const [name,file] of Object.entries(manifest.tracks||{})) tracks.set(name,file)
  classes=await fetchData('classes.json')

  operatorMenu($('add'))
  view=viewport(document.querySelector('canvas'),frame,()=>music&&!music.paused?music.currentTime:null,error)
  await load(manifest.name,await fetchData(manifest.file,'arrayBuffer'),manifest.root)
  const mode=document.body.dataset.mode
  const direct=new URLSearchParams(location.search).has('play')
  if(mode==='player'||(!mode&&manifest.player)||direct) {
    document.body.classList.add('full')
    if(result.spawns.length) direct?play():intro()
  }
} catch(e) {error(e)}
