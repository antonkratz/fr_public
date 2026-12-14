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
  if (version < 11 || version > 13) throw Error('Unsupported .k version ' + version)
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
    const program = []
    for (let j=0;j<animations;j++) {
      const x=word(),y=word(),width=word(),byte=word(),param=word(),kind=word(),auto=word()
      take(1)
      if(kind>6) throw Error('Invalid animation constant')
      const count=[0,4,1,1,0,0,2][kind]
      const value=kind===4?str():kind===2?word():Array.from(new Float32Array(buffer,take(count),count))
      program.push({x,y,width,byte,param,auto,value})
    }
    const op = {start,end:pos,id,code,x,y,width,page,name,links,text,bypass,hidden,blob,animations,program,curves,u,f,inputs:[]}
    ops.push(op)
    if (page.scratch === scratch) {
      page.ops.push(op)
      if (name && !hidden && !bypass) names.set(name,op)
    }
  }
  const eventsOffset=pos
  const timeline=[],splines=new Map()
  const floats=n=>Array.from(new Float32Array(buffer,take(n),n))
  for (let i=0;i<events;i++) {
    const startOffset=pos,index=word(),start=word()/65536,stop=word()/65536,select=word()
    const [velocity,modulation]=floats(2)
    take(3)
    const color=word()
    take(2)
    const name=str(),srt=floats(9),curve=str()
    const interval=version>=13?floats(2):[0,1]
    timeline.push({startOffset,index,start,stop,select,velocity,modulation,color,name,srt,curve,interval})
  }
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
      splines.set(name,{kind,interpolation,keys})
    }
    page.ops.sort((a,b)=>a.y-b.y || a.x-b.x)
    connect(page.ops)
  }
  let blobs=pos
  if (version>=12) {
    check(0xdeadbeef)
    blobs=pos
    for (const op of ops) op.blobOffset=take(Math.ceil(op.blob/4))
    check(0xdeadbeef)
  }
  take(4)
  const [bpm]=floats(1)
  take(11)
  const title = str(), music = str()
  str()
  if (pos!==end) throw Error('Unexpected .k data at byte '+pos)
  return {layout:{lengthOffset,records,eventsOffset,blobs},version,pages,ops,names,title,music,buffer,events,timeline,splines,bpm}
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
