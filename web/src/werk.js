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
  const words = word()
  end = pos + words*4
  if (end+4 > buffer.byteLength || view.getUint32(end,true) !== 0x3e3e3e3e)
    throw Error('Invalid document length')
  const events = word(), pageCount = word(), count = word()
  take(5)
  const pages = [], ops = [], names = new Map()
  for (let id=0; id<pageCount; id++) {
    take(6)
    const scratch = !!word(), level = word() & 0xffffff
    const name = str(), owner = str()
    str()
    pages.push({id,name,owner,level,scratch,ops:[]})
  }
  const strings = n => Array.from({length:n},str)
  for (let id=0; id<count; id++) {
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
    strings((conv>>20)&(version>=12 ? 7 : 15))
    for (let j=0;j<animations;j++) {
      take(5)
      const kind = word()
      take(2)
      if (kind === 4) str()
      else if (kind <= 6) take([0,4,1,1,0,0,2][kind])
      else throw Error('Invalid animation constant')
    }
    const op = {id,code,x,y,width,page,name,links,text,bypass,hidden,blob,animations,u,f,inputs:[]}
    ops.push(op)
    if (page.scratch === scratch) {
      page.ops.push(op)
      if (name && !hidden && !bypass) names.set(name,op)
    }
  }
  for (let i=0;i<events;i++) {
    take(12); str(); take(9); str()
    if (version>=13) take(2)
  }
  for (const page of pages) {
    for (let j=word();j>0;j--) {
      take(1)
      const channels = word()
      take(2); str()
      for (let c=0;c<channels;c++) take(1+word()*2)
    }
    page.ops.sort((a,b)=>a.y-b.y || a.x-b.x)
    let prev = [], row = [], y = -2
    for (const op of page.ops) {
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
  if (version>=12) {
    check(0xdeadbeef)
    for (const op of ops) take(Math.ceil(op.blob/4))
    check(0xdeadbeef)
  }
  take(16)
  const title = str(), music = str()
  str()
  if (pos!==end) throw Error('Unexpected .k data at byte '+pos)
  return {version,pages,ops,names,title,music,buffer,events}
}
