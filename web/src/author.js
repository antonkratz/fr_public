import {spline} from './animation.js'

// WinAnimPage, WinTime and WinSpline edit independent sections of a WerkDoc.
// Work on a copy so that Cancel and Escape never touch the current document.
function el(parent,tag,text='',click) {
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  if(click) node.onclick=click
  return node
}
const button=(parent,title,click)=>el(parent,'button',title,click)
function field(parent,title,obj,key,options,change) {
  const label=el(parent,'label',title),value=obj[key]
  const input=el(label,options?'select':'input')
  if(options) {
    for(const [id,name] of Object.entries(options)) input.add(new Option(name,id))
    if(!Object.hasOwn(options,value)) input.add(new Option(String(value),value))
  } else if(typeof value==='number') {
    input.type='number'
    input.step='any'
    input.required=true
  }
  input.value=value
  input.onchange=()=>{
    if(!input.checkValidity()) {input.value=obj[key];return}
    obj[key]=typeof value==='number'?Number(input.value):input.value
    change?.()
  }
  return input
}
function panel(title,save) {
  const dialog=el(document.body,'dialog')
  dialog.className='author'
  const head=el(dialog,'h2',title),tools=el(dialog,'nav')
  const center=el(dialog,'div')
  center.className='workspace'
  const scroll=el(center,'div'),board=el(scroll,'div'),props=el(center,'div')
  scroll.className='pan'
  board.className='board'
  props.className='fields'
  const foot=el(dialog,'footer'),status=el(foot,'span')
  button(foot,'Cancel',()=>dialog.close())
  button(foot,'Apply',()=>{
    try {if(save()!==false) dialog.close()}
    catch(e) {status.textContent=e.message}
  }).className='primary'
  dialog.onclose=()=>dialog.remove()
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.showModal()
  return {head,board,props,tools,status}
}
function block(board,text,active,x,y,w,h,move) {
  const b=button(board,text)
  b.title=text
  if(active) b.className='chosen'
  Object.assign(b.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
  b.onpointerdown=e=>{
    if(e.button) return
    b.setPointerCapture(e.pointerId)
    let dx=0,dy=0
    const startX=e.clientX,startY=e.clientY
    b.onpointermove=e=>{
      dx=e.clientX-startX
      dy=e.clientY-startY
      b.style.transform='translate('+dx+'px,'+dy+'px)'
    }
    b.onpointerup=()=>move(dx,dy)
    b.onpointercancel=()=>{b.style.transform=''}
  }
  b.onclick=e=>{if(!e.detail) move(0,0)}
}
const variables='Time Velocity Modulation Select event_s event_r event_t event_c cam_s cam_r cam_t Fraction player_s player_r player_t _0f leg_l0 leg_r0 leg_l1 leg_r1 leg_l2 leg_r2 leg_l3 leg_r3 _18 _19 _1a leg_times matrix_i matrix_j matrix_k matrix_l'.split(' ')
const names='nop end loadvar loadpara1 loadpara2 loadpara3 loadpara4 swizzle.x swizzle.y swizzle.z swizzle.w add sub mul div frac invert neg sin cos pulse ramp vector color scalar spline eventspline matrix noise ease timeshift pow log2 pow2'.split(' ')
Object.assign(names,{128:'storevar',144:'storeparaf',160:'storeparai',176:'storeparab',208:'changeparaf',224:'changeparai',240:'changeparab'})
const curves=doc=>Object.fromEntries(['',...doc.splines.keys()].map(n=>[n,n||'—']))
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
export function stackEditor(doc,op,meta,apply) {
  const program=structuredClone(op.program)
  const {board,tools,props,status}=panel('Animation · '+(op.name||meta.name),()=>{
    const used=new Set()
    for(const a of program) {
      if(a.width<1||a.width>32) throw Error('Width must be between 1 and 32.')
      for(let x=a.x;x<a.x+a.width;x++) {
        const key=x+','+a.y
        if(used.has(key)) throw Error('Two instructions occupy the same cell at '+key+'.')
        used.add(key)
      }
    }
    return apply({op,program})
  })
  const params=Array.from(op.u,(_,i)=>i+' · '+(meta.labels[i]?.replace(/^\*\d*/,'')||meta.types[i]||'word'))
  let current=program.at(-1)
  const type=el(tools,'select')
  type.setAttribute('aria-label','Animation operator')
  for(const [id,name] of Object.entries(names)) if(id>=2) type.add(new Option(name,id))
  const step=94,height=27
  button(tools,'+ Add below',()=>{
    const c=+type.value
    const value=({22:[1,1,1,1],23:0xffffffff,24:[1],25:'',29:[.25,.25],30:[0,255]})[c]
    const x=current?.x??0
    let y=current?current.y+1:0
    while(program.some(a=>a.y===y&&a.x<=x&&x<a.x+a.width)) y++
    current={x,y,width:1,byte:c>=128?c+1:c,param:0,auto:0,value}
    program.push(current)
    draw()
    board.querySelector('.chosen').scrollIntoView({block:'nearest',inline:'nearest'})
  })
  button(tools,'Remove',()=>{
    if(current) program.splice(program.indexOf(current),1)
    current=program.at(-1)
    draw()
  })
  el(tools,'span','Stack touching rows. Widen a block to combine two inputs.')
  board.style.backgroundSize=step+'px '+height+'px'
  function draw() {
    board.replaceChildren()
    props.replaceChildren()
    const animated=[5,6,7,9,10,11,12,14,15,22,0xc0,0xc2,0xc3,0xc4,0xc5,0xc6,0xc7,0xc9,0xcd,0xf0].includes(op.code)||meta.group==='IPP'
    status.textContent=animated?program.length+' instructions':'The editor saves these instructions. This operator has no per-frame evaluation.'
    for(const a of program) {
      const c=a.byte>=128?a.byte&240:a.byte
      const variable=c===2||c===128
      const parameter=c>=3&&c<=6||c>=144
      const caption=variable?variables[a.param]:parameter?params[a.param]:a.value
      const name=(names[c]||c)+(caption!==undefined&&String(caption)?' '+caption:'')
      block(board,name,a===current,a.x*step,a.y*height,a.width*step,height,(dx,dy)=>{
        current=a
        a.x=clamp(a.x+Math.round(dx/step),0,Math.max(0,32-a.width))
        a.y=Math.max(0,a.y+Math.round(dy/height))
        draw()
      })
      if(a!==current) continue
      el(props,'h3',names[c])
      for(const key of ['x','y','width']) field(props,key,a,key,null,()=>{
        a[key]=clamp(Math.round(a[key]),key==='width'?1:0,key==='y'?1023:32)
        draw()
      })
      if(variable) field(props,'Variable',a,'param',variables,draw)
      if(parameter) field(props,'Parameter',a,'param',params,draw)
      if(c>=128) {
        const mask=el(props,'fieldset')
        el(mask,'legend','Write components')
        for(let i=0;i<4;i++) {
          const check=el(el(mask,'label','xyzw'[i]),'input')
          check.type='checkbox'
          check.checked=!!(a.byte&(1<<i))
          check.onchange=()=>{if((a.byte^1<<i)&15) a.byte^=1<<i;draw()}
        }
      }
      if(c===30) el(props,'p','Start and end are in 1/256 units, from 0 to 255.')
      if(c===25) field(props,'Curve',a,'value',curves(doc),draw)
      if(c===23) field(props,'ARGB (integer)',a,'value',null,draw)
      if(Array.isArray(a.value)) a.value.forEach((_,i)=>field(props,c===24?'Value':'xyzw'[i],a.value,i,null,draw))
      if(c>=2&&c<=6||c>=22&&c<=24) field(props,'With input',a,'auto',['Multiply','Add','Subtract','Divide'],draw)
    }
  }
  draw()
  board.querySelector('.chosen')?.scrollIntoView({block:'nearest',inline:'nearest'})
}

export function timelineEditor(doc,apply) {
  const timeline=structuredClone(doc.timeline),settings={bpm:doc.bpm||60,zoom:32}
  const targets=doc.ops.filter(o=>[5,6,22].includes(o.code)&&o.name)
  const labels=Object.fromEntries(targets.map(o=>[o.name,o.page.name+' / '+o.name]))
  const {board,tools,props,status}=panel('Timeline · beats',()=>{
    if(settings.bpm<=0||timeline.some(e=>e.start<0||e.stop<=e.start||e.stop>=32768||e.line<0||!Number.isInteger(e.line)))
      throw Error('Use positive BPM and an end beat after the start, below 32768.')
    return apply({timeline,bpm:settings.bpm})
  })
  let event=timeline[0]
  field(tools,'BPM',settings,'bpm')
  field(tools,'Pixels / beat',settings,'zoom',{8:8,16:16,32:32,64:64},draw)
  button(tools,'+ Event',()=>{
    const op=targets[0],start=event?.stop||0
    event={name:op.name,index:op.id,start,stop:start+4,line:event?.line||0,select:0,velocity:1,modulation:1,
      color:0xffffffff,srt:[1,1,1,0,0,0,0,0,0],curve:'',interval:[0,1],disabled:0,flags:0}
    timeline.push(event)
    draw()
    board.querySelector('.chosen').scrollIntoView({block:'nearest',inline:'nearest'})
  }).disabled=!targets.length
  button(tools,'Remove',()=>{
    if(event) timeline.splice(timeline.indexOf(event),1)
    event=timeline[0]
    draw()
  })
  function draw() {
    board.replaceChildren()
    props.replaceChildren()
    const z=settings.zoom
    board.style.backgroundSize=z+'px 24px'
    status.textContent=targets.length?timeline.length+' events · Drag to move. Times snap to ¼ beat.':'Add a named Time, Event or EventTime operator first.'
    const end=timeline.reduce((m,e)=>Math.max(m,e.stop),32)
    for(let i=0;i<=Math.min(end+4,32768);i+=Math.max(1,64/z)) {
      const t=el(board,'small',i)
      t.style.left=i*z+'px'
    }
    for(const e of timeline) {
      block(board,(e.disabled?'× ':'')+e.name,e===event,e.start*z,(e.line+1)*24,Math.max(8,(e.stop-e.start)*z),24,(dx,dy)=>{
        event=e
        const delta=Math.max(-e.start,Math.round(dx*4/z)/4)
        e.start+=delta
        e.stop+=delta
        e.line=Math.max(0,e.line+Math.round(dy/24))
        draw()
      })
    }
    if(!event) return
    const e=event
    field(props,'Operator',e,'name',labels,()=>{e.index=doc.names.get(e.name)?.id??-1;draw()})
    for(const key of ['start','stop','line','velocity','modulation','select','color']) field(props,key,e,key,null,draw)
    field(props,'Disabled',e,'disabled',['No','Yes'],draw)
    if(doc.version>=14) field(props,'Time',e,'flags',['Event interval','Keep parent time'],draw)
    if(doc.version>=13) for(const i of [0,1]) field(props,'Interval '+i,e.interval,i)
    field(props,'Event spline',e,'curve',curves(doc))
    e.srt.forEach((_,i)=>field(props,['Scale','Rotate','Translate'][Math.floor(i/3)]+' '+'XYZ'[i%3],e.srt,i))
  }
  draw()
}

export function splineEditor(doc,page,apply) {
  const splines=structuredClone(doc.splineList)
  const originals=new Map(splines.map(c=>[c,c.name]))
  const {board,props,tools,status}=panel('Splines',()=>{
    if(splines.some(c=>!c.name.trim()||c.keys.some(keys=>keys.some(([t],i)=>i&&t<=keys[i-1][0]))))
      throw Error('Give each curve a name and use distinct times in each channel.')
    if(new Set(splines.map(c=>c.name)).size!==splines.length) throw Error('Duplicate spline name')
    const renames=new Map()
    for(const [c,name] of originals) {
      if(splines.includes(c)&&name!==c.name) renames.set(name,c.name)
      if(!splines.includes(c)&&name&&(doc.timeline.some(e=>e.curve===name)||
          doc.ops.some(op=>op.curves.includes(name)||op.program.some(a=>a.byte===25&&a.value===name))))
        throw Error('Remove the references to '+name+' before deleting it.')
    }
    return apply({splines,renames})
  })
  let curve=splines.find(c=>c.page===page)||splines[0],channel=0
  const picker=el(tools,'select')
  picker.setAttribute('aria-label','Spline')
  picker.onchange=()=>{curve=splines[picker.selectedIndex];channel=0;draw()}
  button(tools,'+ Spline',()=>{
    let n=1
    while(splines.some(c=>c.name==='Curve '+n)) n++
    curve={name:'Curve '+n,page,kind:0,interpolation:0,keys:[[[0,0],[1,1]]]}
    channel=0
    splines.push(curve)
    draw()
  })
  button(tools,'Remove',()=>{
    if(curve) splines.splice(splines.indexOf(curve),1)
    curve=splines[0]
    channel=0
    draw()
  })
  function draw() {
    board.replaceChildren()
    props.replaceChildren()
    picker.replaceChildren()
    for(const c of splines) picker.add(new Option(doc.pages[c.page].name+' / '+c.name))
    picker.selectedIndex=splines.indexOf(curve)
    status.textContent='Double-click to insert a key. Drag a key to move it.'
    if(!curve) return
    field(props,'Name',curve,'name',null,draw)
    field(props,'Kind',curve,'kind')
    field(props,'Interpolation',curve,'interpolation',['Cubic','Linear','Step'],draw)
    const state={channel}
    field(props,'Channel',state,'channel',curve.keys.map((_,i)=>'XYZW'[i]),()=>{channel=state.channel;draw()})
    button(props,'+ Channel',()=>{channel=curve.keys.push([[0,0],[1,1]])-1;draw()}).disabled=curve.keys.length>=4
    button(props,'− Channel',()=>{curve.keys.splice(channel,1);channel=0;draw()}).disabled=curve.keys.length<=1
    const keys=curve.keys[channel]
    const sort=()=>{keys.sort((a,b)=>a[0]-b[0]);draw()}
    el(props,'h3','Time / Value')
    for(const k of keys) {
      const line=el(props,'div')
      line.className='row'
      field(line,'',k,0,null,sort)
      field(line,'',k,1,null,draw)
      button(line,'×',()=>{keys.splice(keys.indexOf(k),1);draw()}).disabled=keys.length<=1
    }
    button(props,'+ Key',()=>{
      const i=keys.findIndex((k,i)=>i&&k[0]>keys[i-1][0])
      const t=i<1?(keys[0]?.[0]||0)+1:(keys[i][0]+keys[i-1][0])/2
      keys.push([t,spline(curve,t)[channel]])
      sort()
    })
    const canvas=el(board,'canvas'),ctx=canvas.getContext('2d')
    const w=canvas.width=860,h=canvas.height=520
    const all=curve.keys.flat()
    const range=i=>all.reduce(([a,b],p)=>[Math.min(a,p[i]),Math.max(b,p[i])],[0,1])
    const [left,right]=range(0),[low,high]=range(1)
    const X=t=>20+(t-left)*(w-40)/(right-left),Y=v=>h-20-(v-low)*(h-40)/(high-low)
    function paint(){
      ctx.clearRect(0,0,w,h)
      curve.keys.forEach((keys,j)=>{
        ctx.lineWidth=j===channel?4:2
        ctx.fillStyle=ctx.strokeStyle=['#fc9d66','#b8ed97','#9cd7ff','#f6bafb'][j]
        ctx.beginPath()
        for(let i=0;i<=w;i++) {
          const t=left+i*(right-left)/w
          ctx.lineTo(X(t),Y(spline(curve,t)[j]))
        }
        ctx.stroke()
        for(const [t,v] of keys) ctx.fillRect(X(t)-6,Y(v)-6,12,12)
      })
    }
    const point=e=>[e.offsetX*w/canvas.clientWidth,e.offsetY*h/canvas.clientHeight]
    const value=([x,y])=>[left+clamp((x-20)/(w-40),0,1)*(right-left),low+(h-y-20)/(h-40)*(high-low)]
    canvas.ondblclick=e=>{keys.push(value(point(e)));sort()}
    canvas.onpointerdown=e=>{
      const [x,y]=point(e)
      const key=keys.find(([t,v])=>Math.hypot(X(t)-x,Y(v)-y)<15)
      if(!key) return
      canvas.setPointerCapture(e.pointerId)
      canvas.onpointermove=e=>{[key[0],key[1]]=value(point(e));keys.sort((a,b)=>a[0]-b[0]);paint()}
      canvas.onpointerup=sort
      canvas.onpointercancel=sort
    }
    paint()
  }
  draw()
}
