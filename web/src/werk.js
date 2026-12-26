// Port of WerkDoc::Read and WerkPage::Connect1/2. See WERKKZEUG-LICENSE.txt.
// Keep the backing bytes so that parameter edits preserve unknown operators,
// animation expressions, splines, blobs, and the optional Nova document.
export function readWerk(buffer) {
  const view = new DataView(buffer)
  const decoder = new TextDecoder('windows-1252')
  let pos = 0
  let end = buffer.byteLength
  function take(n) {
    const start = pos
    pos += n * 4
    if (pos > end) throw Error('Truncated werkkzeug document')
    return start
  }
  const word = () => view.getUint32(take(1), true)
  function check(expected) {
    if (word() !== expected) throw Error('Invalid werkkzeug data at byte ' + (pos-4))
  }
  function str() {
    const size = word()
    return decoder.decode(new Uint8Array(buffer, take(Math.ceil(size/4)), size))
  }
  if (view.getUint32(0,true) === 0x61766f6e) { take(1); check(1) }
  check(0x3c3c3c3c)
  check(0x01000100)
  const version = word()
  if (version < 11 || version > 14) throw Error('Unsupported .k version ' + version)
  const lengthOffset=pos
  const words = word()
  end = pos + words*4
  if (end+4 > buffer.byteLength || view.getUint32(end,true) !== 0x3e3e3e3e)
    throw Error('Invalid document length')
  const events = word(), pageCount = word(), count = word()
  take(5)
  const pages = [], ops = [], names = new Map()
  for (let id=0; id<pageCount; id++) {
    const start=take(6)
    const scratch = !!word(), level = word() & 0xffffff
    const name = str(), owner = str()
    str()
    pages.push({start,id,name,owner,level,scratch,ops:[]})
  }
  const records=pos
  const strings = n => Array.from({length:n},str)
  for (let id=0; id<count; id++) {
    const start=pos
    const code = word()
    take(1)
    const x = word(), y = word(), width = word(), page = pages[word()]
    if (!page) throw Error('Invalid operator page')
    const conv = word(), scratch = !!word(), bypass = !!word()
    const nStrings = word(), animations = word(), hidden = !!word()
    const blob = version>=12 ? word() : 0
    const name = str(), links = strings((conv>>12)&15)
    const size = conv&255, offset = take(size)
    const u = new Uint32Array(buffer,offset,size)
    const f = new Float32Array(buffer,offset,size)
    if (nStrings>1024) throw Error('Invalid operator string count')
    const text = strings(nStrings)
    const curves = strings((conv>>20)&(version>=12 ? 7 : 15))
    const programOffset=pos,program = []
    for (let j=0;j<animations;j++) {
      const x=word(),y=word(),width=word(),byte=word(),param=word(),kind=word(),auto=word()
      take(1)
      if(kind>7) throw Error('Invalid animation constant')
      const count=[0,4,1,1,0,0,2,2][kind]
      const nameOffset=kind===4?pos:undefined
      const value=kind===4?str():kind===2?word():Array.from(new Float32Array(buffer,take(count),count))
      program.push({x,y,width,byte,param,kind,auto,value,nameOffset})
    }
    const op = {start,end:pos,id,code,x,y,width,page,name,links,text,bypass,hidden,blob,conv,animations,programOffset,program,curves,u,f,inputs:[]}
    ops.push(op)
    if (page.scratch === scratch) {
      page.ops.push(op)
      if (name && !hidden && !bypass) names.set(name,op)
    }
  }
  const eventsOffset=pos
  const timeline=[],splineList=[],splines=new Map()
  const floats=n=>Array.from(new Float32Array(buffer,take(n),n))
  for (let i=0;i<events;i++) {
    const startOffset=pos,index=word(),start=word()/65536,stop=word()/65536,select=word()
    const [velocity,modulation]=floats(2)
    const line=word(),selected=word(),mark=word(),color=word(),disabled=word()
    take(1)
    const name=str(),srt=floats(9),curveOffset=pos,curve=str()
    const interval=version>=13?floats(2):[0,1]
    const flags=version>=14?word():0
    timeline.push({line,selected,mark,disabled,flags,startOffset,index,start,stop,select,velocity,modulation,color,name,srt,curve,curveOffset,interval})
  }
  const splinesOffset=pos
  for (const page of pages) {
    for (let j=word();j>0;j--) {
      const kind=word(),channels=word(),interpolation=word(),keys=[]
      take(1)
      const name=str()
      for(let c=0;c<channels;c++) {
        const count=word()
        take(1)
        const data=floats(count*2)
        keys.push(Array.from({length:count},(_,j)=>data.slice(j*2,j*2+2)).sort((a,b)=>a[0]-b[0]))
      }
      const curve={name,page:page.id,kind,interpolation,keys}
      splineList.push(curve)
      splines.set(name,curve)
    }
    page.ops.sort((a,b)=>a.y-b.y || a.x-b.x)
    connect(page.ops)
  }
  const splineEnd=pos
  let blobs=pos
  if (version>=12) {
    check(0xdeadbeef)
    blobs=pos
    for (const op of ops) op.blobOffset=take(Math.ceil(op.blob/4))
    check(0xdeadbeef)
  }
  take(4)
  const bpmOffset=pos,[bpm]=floats(1)
  take(11)
  const title = str(), music = str()
  const sample=str()
  if (pos!==end) throw Error('Unexpected .k data at byte '+pos)
  return {layout:{lengthOffset,records,eventsOffset,splinesOffset,splineEnd,bpmOffset,blobs},sample,version,pages,ops,names,title,music,buffer,events,timeline,splineList,splines,bpm}
}

// Ordinary demo and bitmap documents need not have a named output.
export function defaultOutput(doc) {
  // Keep the bundled game's entry point. WinPage::CMD_PAGE_SHOWROOT
  // checks these names in order for imported demo documents.
  if(doc.root||doc.names.has('101')) return doc.root||doc.names.get('101')
  for(const name of ['root','root_2','root_02','root_0','root_00']) {
    if(doc.names.has(name)) return doc.names.get(name)
  }
  return doc.names.values().next().value||doc.ops.at(-1)
}

export function connect(ops) {
  const ordered=[...ops].sort((a,b)=>a.y-b.y || a.x-b.x)
  let prev = [], row = [], y = -2
  for (const op of ordered) {
    op.inputs=[]
    if (op.hidden) continue
    if (op.y !== y) {
      prev = op.y===y+1 ? row : []
      row = []
      y = op.y
    }
    for (let other of prev) {
      if (other.x >= op.x+op.width || other.x+other.width <= op.x) continue
      if (other.bypass) other = other.inputs[0]
      if (other) op.inputs.push(other)
    }
    row.push(op)
  }
}

// Reuse untouched record bytes, including unknown commands and animation programs.
// Return a new document so that undo can restore the exact previous binary.
export function changeWerk(doc,placements=[],remove=new Set(),add=[]) {
  const {layout,buffer,ops,version}=doc
  const {lengthOffset,records,eventsOffset,blobs}=layout
  const bytes=new Uint8Array(buffer)
  const kept=ops.filter(op=>!remove.has(op))
  const ids=new Map(kept.map((op,i)=>[op.id,i]))
  const extra=add.map(({code,conv,u,page,x,y,width,copy})=>{
    if(copy) {
      const data=bytes.slice(copy.start,copy.end)
      const words=new Uint32Array(data.buffer)
      words.set([x,y,width,page.id],2)
      words[7]=+page.scratch
      const header=version>=12?13:12
      const skip=Math.ceil(words[header]/4)
      const out=new Uint32Array(words.length-skip)
      out.set(words.subarray(0,header))
      out.set(words.subarray(header+1+skip),header+1)
      return new Uint8Array(out.buffer)
    }
    const strings=conv>>16&7,links=conv>>12&15,curves=conv>>20&(version>=12?7:15)
    const offset=(version>=12?14:13)+links
    const words=new Uint32Array(offset+(conv&255)+strings+curves)
    words.set([code,0,x,y,width,page.id,conv,+page.scratch,0,strings])
    words.set(u.subarray(0,conv&255),offset)
    return new Uint8Array(words.buffer)
  })
  const delta=extra.reduce((n,b)=>n+b.length,0)-[...remove].reduce((n,o)=>n+o.end-o.start,0)
  const blobSize=o=>4*Math.ceil((o?.blob||0)/4)
  const blobDelta=add.reduce((n,o)=>n+blobSize(o.copy),0)-[...remove].reduce((n,o)=>n+blobSize(o),0)
  const data=new Uint8Array(buffer.byteLength+delta+blobDelta),view=new DataView(data.buffer)
  const put=(offset,value)=>view.setUint32(offset,value,true)
  let pos=0
  function append(chunk){data.set(chunk,pos);pos+=chunk.length}
  append(bytes.subarray(0,records))
  const moved=new Map(placements.map(p=>[p.op,p]))
  for(const op of kept) {
    const start=pos
    append(bytes.subarray(op.start,op.end))
    const p=moved.get(op)
    if(p) {
      put(start+8,p.x)
      put(start+12,p.y)
      put(start+16,p.width)
      if(p.bypass!==undefined) put(start+32,+p.bypass)
    }
  }
  extra.forEach(append)
  append(bytes.subarray(eventsOffset,blobs))
  for(const e of doc.timeline) if(e.index<ops.length) put(e.startOffset+delta,ids.get(e.index)??-1)
  for(const o of [...kept,...add.map(a=>a.copy)]) if(o?.blob)
    append(bytes.subarray(o.blobOffset,o.blobOffset+blobSize(o)))
  const oldEnd=blobs+ops.reduce((n,o)=>n+blobSize(o),0)
  append(bytes.subarray(oldEnd))
  put(lengthOffset,view.getUint32(lengthOffset,true)+(delta+blobDelta)/4)
  put(lengthOffset+12,kept.length+extra.length)
  for(const {page} of add) put(page.start,view.getUint32(page.start,true)+1)
  for(const {page} of remove) put(page.start,view.getUint32(page.start,true)-1)
  return readWerk(data.buffer)
}

// WerkDoc::Write. Shared by new documents and edits of original binary sections.
export function records(version) {
  const words=[]
  const data=new Float32Array(1),bits=new Uint32Array(data.buffer)
  function float(x) {data[0]=x;words.push(bits[0])}
  const decoder=new TextDecoder('windows-1252')
  const codes=new Map(Array.from({length:256},(_,i)=>[decoder.decode(Uint8Array.of(i)),i]))
  function string(s='') {
    words.push(s.length)
    for(let i=0;i<s.length;i++) {
      if(!codes.has(s[i])) throw new RangeError('Unsupported .k character in '+s)
      if(i%4===0) words.push(0)
      words[words.length-1]|=codes.get(s[i])<<(8*(i%4))
    }
  }
  function program(list) {
    for(const a of list) {
      const kind=a.kind??({22:1,23:2,24:3,25:4,29:6,30:7}[a.byte]??(a.byte>=128?5:0))
      words.push(a.x,a.y,a.width,a.byte,a.param,kind,a.auto,0)
      if(kind===4) string(a.value)
      else if(kind===2) words.push(a.value)
      else if([1,3,6,7].includes(kind)) a.value.forEach(float)
    }
  }
  function events(list) {
    for(const e of list) {
      words.push(e.index,Math.round(e.start*65536),Math.round(e.stop*65536),e.select)
      float(e.velocity)
      float(e.modulation)
      words.push(e.line,e.selected,e.mark,e.color,e.disabled,0)
      string(e.name)
      e.srt.forEach(float)
      string(e.curve)
      if(version>=13) e.interval.forEach(float)
      if(version>=14) words.push(e.flags)
    }
  }
  function splines(pages,list) {
    for(const page of pages) {
      const local=list.filter(c=>c.page===page.id)
      words.push(local.length)
      for(const c of local) {
        words.push(c.kind,c.keys.length,c.interpolation,0)
        string(c.name)
        for(const channel of c.keys) {
          words.push(channel.length,0)
          for(const key of channel) key.forEach(float)
        }
      }
    }
  }
  return {words,float,string,program,events,splines}
}

// Replace only the chosen length-prefixed string and references to a
// renamed active store. Offsets refer to the old buffer until the final read.
export function editString(doc,op,field,index,value) {
  const view=new DataView(doc.buffer)
  const header=doc.version>=12?52:48
  const changes=[]
  const w=records(doc.version)
  w.string(value)
  const replacement=new Uint8Array(Uint32Array.from(w.words).buffer)
  const after=offset=>offset+4+4*Math.ceil(view.getUint32(offset,true)/4)
  function replace(offset,count=0) {
    while(count-->0) offset=after(offset)
    changes.push([offset,after(offset),replacement])
  }
  if(field==='name') {
    if(value&&doc.names.has(value)&&doc.names.get(value)!==op) throw Error('Duplicate operator name')
    if(!value&&op.name) throw Error('Enter a name so that links remain valid.')
    replace(op.start+header)
    if(doc.names.get(op.name)===op) {
      for(const other of doc.ops) other.links.forEach((link,i)=>{
        if(link===op.name) replace(other.start+header,i+1)
      })
      for(const e of doc.timeline) if(e.name===op.name) replace(e.startOffset+48)
    }
  } else if(field==='links') replace(op.start+header,index+1)
  else if(field==='curves'||field==='text') replace(op.u.byteOffset+op.u.byteLength,index+(field==='curves'?op.text.length:0))
  else throw Error('Unknown string field')
  return spliceRecords(doc,changes)
}

function spliceRecords(doc,changes,update) {
  const bytes=new Uint8Array(doc.buffer),view=new DataView(doc.buffer)
  const delta=changes.reduce((sum,[a,b,replacement])=>sum+replacement.length-(b-a),0)
  const data=new Uint8Array(bytes.length+delta)
  let pos=0,src=0
  for(const [a,b,replacement] of changes.sort((x,y)=>x[0]-y[0])) {
    data.set(bytes.subarray(src,a),pos)
    pos+=a-src
    data.set(replacement,pos)
    pos+=replacement.length
    src=b
  }
  data.set(bytes.subarray(src),pos)
  const offset=doc.layout.lengthOffset
  new DataView(data.buffer).setUint32(offset,view.getUint32(offset,true)+delta/4,true)
  update?.(new DataView(data.buffer),delta)
  return readWerk(data.buffer)
}

export function reviseWerk(doc,{op,program,timeline,bpm,splines,renames}) {
  const {layout:l,buffer}=doc
  const w=records(doc.version)
  let start,end
  if(program) {
    start=op.programOffset
    end=op.end
    w.program(program)
  } else if(timeline) {
    start=l.eventsOffset
    end=l.splinesOffset
    w.events(timeline)
  } else {
    start=l.splinesOffset
    end=l.splineEnd
    w.splines(doc.pages,splines)
    if(renames?.size) {
      const changes=[[start,end,new Uint8Array(Uint32Array.from(w.words).buffer)]]
      const view=new DataView(buffer)
      function reference(name,offset) {
        const next=offset+4+4*Math.ceil(view.getUint32(offset,true)/4)
        if(renames.has(name)) {
          const w=records(doc.version)
          w.string(renames.get(name))
          changes.push([offset,next,new Uint8Array(Uint32Array.from(w.words).buffer)])
        }
        return next
      }
      for(const o of doc.ops) {
        let pos=o.u.byteOffset+o.u.byteLength
        for(const text of o.text) pos=reference(null,pos)
        for(const name of o.curves) pos=reference(name,pos)
        for(const a of o.program) if(a.kind===4) reference(a.value,a.nameOffset)
      }
      for(const e of doc.timeline) reference(e.curve,e.curveOffset)
      return spliceRecords(doc,changes)
    }
  }
  return spliceRecords(doc,[[start,end,new Uint8Array(Uint32Array.from(w.words).buffer)]],(view,delta)=>{
    if(program) view.setUint32(op.start+40,program.length,true)
    if(timeline) view.setUint32(l.lengthOffset+4,timeline.length,true)
    if(bpm!==undefined) view.setFloat32(l.bpmOffset+delta,bpm,true)
  })
}
