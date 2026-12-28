import {bitmapCodes,bitmap} from './core.js'
import {bitmapText,fontPages} from './font.js'
import {srt} from './animation.js'

// The renderer consumes RGBA8. core.js preserves the original 16-bit lanes
// between adjacent C++ operators at the requested preview resolution.
const mix = (x,y,t) => x+(y-x)*t
const channel = (u,c) => (u>>>(c===3?24:16-8*c))&255
const tau = Math.PI*2

// Bake the legacy material combiner in its original byte color space.
// Extend the tile period when a detail layer repeats less often than the base.
export function materialMap(op,stores,read,n,animateUV=false) {
  const {u,f,links}=op
  const layers=[],textures=new Map()
  const multi=!!(u[48]&0x1e)
  const alpha=multi?(u[48]&0x400?(op.alphaSource??4):0):u[23]
  let period=1
  function input(slot) {
    if(textures.has(slot)) return textures.get(slot)
    const source=op.bitmaps?.[slot]||stores.get(links[slot])
    if(!source) return
    const flags=u[4+slot],transform=flags>>12&3
    const scale=transform===1?f[24+slot]:1
    while(period<8 && !Number.isInteger(scale*period)) period*=2
    const tex={pixels:read(source),slot,scale,flags,index:0}
    if(transform===2&&!(animateUV&&op.program?.length)) {
      const m=srt(f,34).elements
      tex.matrix=[m[0],m[4],m[12],m[1],m[5],m[13]]
    } else if(transform===3) {
      const cs=Math.cos(f[45]*tau),sn=Math.sin(f[45]*tau)
      tex.matrix=[cs*f[43],sn*f[44],f[46],-sn*f[43],cs*f[44],f[47]]
    }
    textures.set(slot,tex)
    return tex
  }
  function useAlpha(id) {
    if(id>=4&&id<=7) input(id-4)
  }
  if(!multi||(u[48]&8)) {
    for(const [word,slot] of [[9,-1],[10,-2],[11,0],[12,1],[15,-3],[16,-4],[17,2],[18,3]]) {
      const mode=u[word]>>4&15,fade=u[word]&15
      if(!mode) continue
      const tex=slot>=0&&input(slot)
      if(slot>=0&&!tex) continue
      useAlpha(fade)
      layers.push({mode,fade,tex,color:u[27-slot]})
    }
  }
  useAlpha(alpha&15)
  useAlpha(alpha>>4&15)
  const values=[1,1,1,1,1,1,1,1,...Array.from(u.slice(28,32),x=>(x>>>24)/255),.5,0,2,1]
  const maps=[...textures.values()],first=maps[0]
  // Keep a single texture at its native scale and let the renderer sample it.
  const direct=maps.length===1&&!first.matrix
  if(direct) period=1
  const width=direct?n:Math.min(512,n*period),data=new Uint8ClampedArray(width*width*4)
  const step=n*period/width
  for(let y=0;y<width;y++) for(let x=0;x<width;x++) {
    const j=4*(y*width+x)
    for(const tex of maps) {
      if(direct) tex.index=j
      else {
        const m=tex.matrix
        let a=Math.floor(m?(m[0]*x+m[1]*y)*step+n*m[2]:x*step*tex.scale)
        let b=Math.floor(m?(m[3]*x+m[4]*y)*step+n*m[5]:y*step*tex.scale)
        if(tex.flags&256) {
          a=Math.min(n-1,Math.max(0,a))
          b=Math.min(n-1,Math.max(0,b))
        }
        tex.index=4*((b&(n-1))*n+(a&(n-1)))
      }
      values[4+tex.slot]=tex.pixels[tex.index+3]/255
    }
    if(!layers.length) data[j]=data[j+1]=data[j+2]=255
    for(const {mode,fade,tex,color} of layers) {
      const factor=values[fade]
      for(let c=0;c<3;c++) {
        const a=data[j+c],src=tex?tex.pixels[tex.index+c]:channel(color,c),b=src*factor
        data[j+c]=mode===1?b:mode===2?a+b:mode===3?a-b:
          mode<=7?a*b*2**(mode-4)/255:mode===8?a+b-a*b/255:mix(src,a,factor)
      }
    }
    const a=values[alpha&15],b=values[alpha>>4&15]
    data[j+3]=255*(alpha&256?1-a:a)*((alpha&512)&&(alpha&240)?1-b:b)
  }
  return {data,width,repeat:direct?first.scale:1/period,flags:first?.flags??2,
    envi:!multi&&textures.has(2)?u[1]>>4&3:0}
}
// _types.cpp uses two steps per draw. Integer consumers use the full
// word, while sFGetRnd keeps only the low 30 bits.
export function werkRandom(seed) {
  const mix=Math.imul(seed,139)+Math.trunc(Math.imul(seed,121)/17)
  let state=0
  function draw() {
    const first=Math.imul(state,0x343fd)+0x269ec3
    state=Math.imul(first,0x343fd)+0x269ec3
    return (((first<<6)&0xffff0000)|((state>>>10)&65535))>>>0
  }
  for(let i=0;i<4;i++) {state^=mix;draw()}
  return draw
}

export function hash(x,y,seed) {
  let n = Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,1013904223)
  n = Math.imul(n^(n>>>13),1274126177)
  return ((n^(n>>>16))>>>0)/4294967296
}
export function noise(x,y,size,seed) {
  x *= size; y *= size
  const i = Math.floor(x), j = Math.floor(y), a = x-i, b = y-j
  function grad(dx,dy) {
    const phase = tau*hash((i+dx)%size,(j+dy)%size,seed)
    return (a-dx)*Math.cos(phase)+(b-dy)*Math.sin(phase)
  }
  const t = a*a*(3-2*a)
  return mix(mix(grad(0,0),grad(1,0),t),mix(grad(0,1),grad(1,1),t),b*b*(3-2*b))
}
export function bitmapFile({data,width,height}) {
  const bytes=new Uint8Array(54+width*height*4),v=new DataView(bytes.buffer)
  bytes.set([66,77])
  for(const [i,x] of [[2,bytes.length],[10,54],[14,40],[18,width],[22,height],[26,1|(32<<16)],[34,bytes.length-54]])
    v.setUint32(i,x,true)
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=(y*width+x)*4,j=54+((height-1-y)*width+x)*4
    bytes[j]=data[i+2]
    bytes[j+1]=data[i+1]
    bytes[j+2]=data[i]
    bytes[j+3]=data[i+3]
  }
  return bytes
}
function importBytes(doc,op) {
  return op.bytes||(op.blob&&new Uint8Array((doc.library||doc).buffer,op.blobOffset,op.blob))
}

// Keep the original Import blob for saving. Binary edits rebuild the
// operator records, so reuse decoded images whose source bytes still match.
export function reuseImports(doc,previous) {
  const cached=previous.ops.filter(op=>op.decoded)
  if(!cached.length) return
  for(const op of doc.ops) {
    if(op.code!==0x3a) continue
    const bytes=importBytes(doc,op)
    if(!bytes||bytes[0]!==255||bytes[1]!==216) continue
    const match=cached.find(old=>{
      const source=importBytes(previous,old)
      return source.length===bytes.length&&bytes.every((b,i)=>source[i]===b)
    })
    if(match) op.decoded=match.decoded
  }
}
export async function decodeImports(doc) {
  for(const op of doc.ops) {
    if(op.code!==0x3a) continue
    const bytes=importBytes(doc,op)
    if(!bytes||bytes[0]!==255||bytes[1]!==216) continue
    let image
    try {
      image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
      // Bitmap_Import crops to the next smaller powers of two.
      const size=x=>2**Math.min(11,Math.floor(Math.log2(x)))
      const w=size(image.width),h=size(image.height)
      const ctx=new OffscreenCanvas(w,h).getContext('2d')
      ctx.drawImage(image,0,0)
      op.decoded=bitmapFile(ctx.getImageData(0,0,w,h))
    } catch {
      // Report unreadable blobs only when the bitmap is actually used.
    } finally {image?.close()}
  }
}

function imported(bytes,n,out) {
  if(!bytes||bytes.length<54||bytes[0]!==66||bytes[1]!==77) return false
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const w=v.getInt32(18,true),h=v.getInt32(22,true),stride=v.getUint16(28,true)/8
  const pitch=Math.ceil(w*stride/4)*4,start=v.getUint32(10,true)
  if(w<=0||!h||![3,4].includes(stride)||v.getUint32(30,true)||start+pitch*Math.abs(h)>bytes.length) return false
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const row=Math.floor(y*Math.abs(h)/n),i=4*(y*n+x)
    const j=start+(h<0?row:h-1-row)*pitch+Math.floor(x*w/n)*stride
    out[i]=bytes[j+2]
    out[i+1]=bytes[j+1]
    out[i+2]=bytes[j]
    out[i+3]=stride===4?bytes[j+3]:255
  }
  return true
}

export function bitmapReader(doc,n,skipped=new Set(),renderViewport) {
  const pages=fontPages(),stores=doc.library?new Map([...doc.library.names,...doc.names]):doc.names
  const cache = new Map(), active = new Set()
  const zero = new Uint8ClampedArray(n*n*4)
  let work = 0
  function read(op) {
    if (!op) return zero
    if (cache.has(op)) return cache.get(op)
    if (active.has(op) || active.size>256 || ++work>6000) throw Error('Invalid or excessive bitmap graph')
    active.add(op)
    const data = render(op)
    active.delete(op)
    if (op.name || doc.custom || op.code===0x3f) cache.set(op,data)
    return data
  }
  function render(op) {
    const {code,u,f,links,inputs,store}=op
    if(code===0x3a) {
      const out=zero.slice()
      if(!imported(op.decoded||importBytes(doc,op),n,out))
        skipped.add('Import needs a readable embedded BMP or JPEG')
      return out
    }
    if (code===1) return read(store||inputs[0]||(doc.library||doc).names.get(links[0]))
    if(code===0x3f) {
      const data=renderViewport?.(inputs[0],n)
      if(!data) skipped.add(code)
      return data||zero
    }
    const a = read(inputs[0])
    if ([2,3,0x25,0x26,0x41].includes(code)) return a
    if (code<0x21 || code>0x43 || [0x40,0x42].includes(code)) {
      skipped.add(code)
      return a
    }
    if(code===0x31) return bitmapText(op,importBytes(doc,op),stores,pages,n,a,skipped)
    if(code===0x24) return inputs.slice(1).reduce((base,input)=>bitmap(op,n,base,read(input)),a)
    if(bitmapCodes.has(code)) return bitmap(op,n,a,read(inputs[1]),read(inputs[2]))
    skipped.add(code)
    return a
  }
  return Object.assign(read,{pages})
}
