import {sources} from './projects.js'
const $=id=>document.getElementById(id)
const colors={MESH:'#c1dcf4',MINMESH:'#bddfe8',SCENE:'#fbefae',MATERIAL:'#f3cea0',BITMAP:'#b4e4d4',GAME:'#f4b8ad',IPP:'#d1bfea'}

export function fits(ops,placements,cols,rows,copy=false) {
  const moving=new Set(placements.map(p=>p.op))
  const intersects=(o,p)=>o.y===p.y&&o.x<p.x+p.width&&p.x<o.x+o.width
  return placements.every((p,i)=>!placements.slice(0,i).some(o=>intersects(o,p))&&p.x>=0&&p.y>=0&&p.width>0&&p.x+p.width<=cols&&p.y<rows&&
    !ops.some(o=>(copy||!moving.has(o))&&intersects(o,p)))
}

export function operatorPage({info,label,select,preview,change,add,jump}) {
  const sheet=$('sheet'),flow=$('flow'),palette=$('palette')
  let w=28,h=19,cols,rows,page,active,shown,drag,cursor,marker
  const picked=new Set(),blocks=new Map()
  function rect(el,p) {
    Object.assign(el.style,{left:p.x*w+'px',top:p.y*h+'px',width:p.width*w+'px',height:(p.height||1)*h+'px'})
  }
  function paint() {
    for(const [op,b] of blocks) {
      b.classList.toggle('selected',picked.has(op))
      b.classList.toggle('preview',shown===op)
    }
    $('bypass').disabled=$('delete').disabled=$('duplicate').disabled=!picked.size
    const p=cursor||active
    $('position').textContent=p?'X '+p.x+'  Y '+p.y+'  W '+p.width:''
    marker.hidden=!cursor
    if(cursor) rect(marker,cursor)
  }
  function draw(next,op,center=false) {
    if(!next) return
    if(page!==next) {
      page=next
      flow.replaceChildren()
      blocks.clear()
      cols=Math.max(192,...page.ops.map(o=>o.x+o.width+1))
      rows=Math.max(96,...page.ops.map(o=>o.y+1))
      flow.style.setProperty('--w',w+'px')
      flow.style.setProperty('--h',h+'px')
      rect(flow,{x:0,y:0,width:cols,height:rows})
      for(const o of page.ops) {
        const b=document.createElement('button')
        const meta=info(o)
        b.textContent=label(o)
        b.title=meta.name+' #'+o.id+'  '+label(o)
        b.dataset.id=o.id
        b.tabIndex=-1
        b.classList.toggle('bypass',!!o.bypass)
        b.classList.toggle('hiddenOp',!!o.hidden)
        b.style.setProperty('--tag',colors[meta.group]||'#ddd')
        b.append(document.createElement('i'))
        rect(b,o)
        flow.append(b)
        blocks.set(o,b)
      }
      marker=document.createElement('div')
      flow.append(marker)
      if(!op) sheet.scrollTo(0,0)
    }
    active=op
    if(!picked.has(op)||center) {
      picked.clear()
      if(op) picked.add(op)
    }
    cursor=null
    paint()
    if(center&&op) sheet.scrollTo((op.x+Math.min(4,op.width)/2)*w-sheet.clientWidth/2,op.y*h-sheet.clientHeight*.65)
  }
  function cell(e) {
    const r=flow.getBoundingClientRect()
    return {x:Math.floor((e.clientX-r.left)/w),y:Math.floor((e.clientY-r.top)/h),width:3}
  }
  function choose(op) {
    select(op)
    sheet.focus({preventScroll:true})
  }
  function proposals(dx,dy,dw=0) {
    return [...picked].map(op=>({op,x:op.x+dx,y:op.y+dy,width:op.width+dw}))
  }
  function commit(ps,copy=false) {
    if(!fits(page.ops,ps,cols,rows,copy)) return
    const ids=change(ps,copy)
    if(ids?.length) {
      picked.clear()
      for(const o of page.ops) if(ids.includes(o.id)) picked.add(o)
      paint()
    }
  }
  function reset() {
    if(!drag) return
    drag=null
    for(const [op,b] of blocks) {rect(b,op);b.classList.remove('invalid')}
    paint()
  }
  flow.onpointerdown=e=>{
    if(drag||!page) return
    e.preventDefault()
    sheet.focus()
    const b=e.target.closest('button'),op=b&&page.ops.find(o=>o.id===+b.dataset.id)
    const start=cell(e)
    if(e.button===2&&!op) {cursor=start;paint();popup(e.clientX,e.clientY);return}
    const mode=e.button===1?'pan':!op?'rect':e.button===2||e.target.tagName==='I'?'width':e.shiftKey?'copy':'move'
    if(op&&mode!=='pan') {
      if(e.ctrlKey||e.metaKey) {
        if(picked.has(op)) picked.delete(op)
        else picked.add(op)
        choose(picked.has(op)?op:[...picked].at(-1))
        return
      }
      if(!picked.has(op)) picked.clear()
      choose(op)

    }
    if(mode==='rect') {
      if(!e.ctrlKey) choose(undefined)
      cursor=start
      paint()
    }
    drag={mode,start,x:e.clientX,y:e.clientY,left:sheet.scrollLeft,top:sheet.scrollTop,op}
    flow.setPointerCapture(e.pointerId)
  }
  flow.oncontextmenu=e=>e.preventDefault()
  flow.onpointermove=e=>{
    if(!drag) return
    const {mode,start}=drag,dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(mode==='pan') {sheet.scrollTo(drag.left-dx,drag.top-dy);return}
    if(mode==='rect') {
      const end=cell(e)
      drag.box={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(start.x-end.x)+1,height:Math.abs(start.y-end.y)+1}
      rect(marker,drag.box)
      return
    }
    const x=Math.round(dx/w),y=Math.round(dy/h)
    const ps=mode==='width'?proposals(0,0,x):proposals(x,y)
    const ok=fits(page.ops,ps,cols,rows,mode==='copy')
    drag.ps=ok&&(x||mode!=='width'&&y)?ps:null
    for(const p of ps) {
      const b=blocks.get(p.op)
      rect(b,p)
      b.classList.toggle('invalid',!ok)
    }
  }
  flow.onpointercancel=reset
  flow.onpointerup=()=>{
    if(!drag) return
    const {mode,box,ps,op}=drag
    reset()
    if(ps) commit(ps,mode==='copy')
    else if(mode==='rect'&&box) {
      for(const o of page.ops) if(o.y>=box.y&&o.y<box.y+box.height&&o.x<box.x+box.width&&o.x+o.width>box.x) picked.add(o)
      if(picked.size) choose([...picked].at(-1))
    } else if(mode==='move'&&op) {picked.clear();choose(op)}
    paint()
  }
  // Double clicks target the capture element, so resolve the block by position.
  flow.ondblclick=e=>{
    const p=cell(e)
    const op=page.ops.find(o=>o.y===p.y&&o.x<=p.x&&p.x<o.x+o.width)
    if(op) preview(op)
    else popup(e.clientX,e.clientY)
  }
  function popup(x,y,group) {
    palette.replaceChildren()
    for(const section of $('add').querySelectorAll('optgroup')) {
      if(group&&section.label!==group) continue
      const options=section.querySelectorAll('option:enabled')
      if(!options.length) continue
      const heading=document.createElement('b')
      heading.textContent=section.label
      palette.append(heading)
      for(const opt of options) {
        const b=document.createElement('button')
        b.textContent=opt.text
        b.style.background=colors[section.label]||'#ddd'
        b.onclick=()=>{palette.hidden=true;insert(+opt.value)}
        palette.append(b)
      }
    }
    palette.hidden=false
    palette.style.left=Math.max(0,Math.min(x,innerWidth-palette.offsetWidth))+'px'
    palette.style.top=Math.max(0,Math.min(y,innerHeight-palette.offsetHeight))+'px'
    palette.scrollTop=0
  }
  document.addEventListener('pointerdown',e=>{if(!palette.contains(e.target)) palette.hidden=true})
  function insert(code) {
    if(!page) return
    const p=cursor?{...cursor}:active?sources.has(code)?{x:active.x+active.width,y:active.y,width:3}:{x:active.x,y:active.y+1,width:active.width}:{x:1,y:1,width:3}
    while(!fits(page.ops,[p],cols,rows,true)) {
      if(++p.x+p.width>cols){p.x=0;p.y++}
      if(p.y>=rows) return
    }
    add(code,p)
    sheet.focus()
  }
  $('add').onchange=e=>{const code=+e.target.value;e.target.value='';if(code) insert(code)}
  $('duplicate').onclick=()=>{
    for(let i=1;i<rows;i++) {
      const ps=proposals(0,i)
      if(fits(page.ops,ps,cols,rows,true)) return commit(ps,true)
    }
  }
  $('bypass').onclick=()=>commit(proposals(0,0).map(p=>({...p,bypass:!p.op.bypass})))
  $('delete').onclick=()=>change([],false,picked)
  $('zoom').onclick=()=>{
    w=w===28?18:28;h=w===28?19:15
    $('zoom').classList.toggle('active',w===18)
    const old=page
    page=null
    draw(old,active,true)
  }
  sheet.onkeydown=e=>{
    if(e.key==='Escape') {palette.hidden=true;reset();return}
    if(e.ctrlKey||e.metaKey) return
    const group={2:'BITMAP',3:'MESH',4:'SCENE',5:'IPP'}[e.key]
    if(e.key==='a'||group) {
      const r=(marker.hidden?blocks.get(active)||sheet:marker).getBoundingClientRect()
      popup(r.left,r.bottom,group)
    } else if(e.key==='Delete') $('delete').click()
    else if(e.key==='b') $('bypass').click()
    else if(e.key==='s'||e.key==='Enter') {if(active) preview(active)}
    else if(e.key==='S') $('home').click()
    else if(e.key==='g'&&active) jump(active)
    else if(e.key.startsWith('Arrow')) {
      const x=+(e.key==='ArrowRight')-(e.key==='ArrowLeft'),y=+(e.key==='ArrowDown')-(e.key==='ArrowUp')
      const p=cursor||active||{x:0,y:0,width:3}
      cursor={x:Math.max(0,Math.min(cols-p.width,p.x+x)),y:Math.max(0,Math.min(rows-1,p.y+y)),width:p.width}
      paint()
      marker.scrollIntoView({block:'nearest',inline:'nearest'})
    } else return
    e.preventDefault()
  }
  return {draw,show(op){shown=op;if(page) paint()}}
}
