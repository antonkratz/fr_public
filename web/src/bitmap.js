import {bitmapText,fontPages} from './font.js'
import {srt} from './animation.js'

// CPU previews of Werk bitmap graphs. Calculations use 8-bit RGBA and wrap at
// tile edges. A shared resolution keeps intermediate graph nodes inexpensive.
const sat = x => Math.max(0,Math.min(1,x))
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
// sInitPerlin sorts 256 random keys and draws gradients inside the unit disk.
const perlin=(()=>{
  const draw=werkRandom(1),perm=Array.from({length:256},(_,i)=>i)
  const keys=perm.map(()=>draw()&65535)
  for(let i=0;i<255;i++) for(let j=i+1;j<256;j++) if(keys[perm[i]]>keys[perm[j]])
    [perm[i],perm[j]]=[perm[j],perm[i]]
  const gradient=perm.map(()=>{
    let x,y
    do {x=(draw()&65535)/32768-1;y=(draw()&65535)/32768-1} while(x*x+y*y>=1)
    return [x,y]
  })
  return {perm:perm.concat(perm),gradient}
})()
const smooth=t=>t*t*t*(10+t*(6*t-15))
function perlin2(x,y,size,seed) {
  const {perm,gradient}=perlin,mask=(size-1)&255
  x*=size
  y*=size
  const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j
  const top=perm[(j&mask)^seed],bottom=perm[((j+1)&mask)^seed]
  const l=i&mask,r=(i+1)&mask
  const p=gradient[perm[top+l]],q=gradient[perm[top+r]]
  const s=gradient[perm[bottom+l]],t=gradient[perm[bottom+r]]
  const u=smooth(a)
  return mix(mix(p[0]*a+p[1]*b,q[0]*(a-1)+q[1]*b,u),
    mix(s[0]*a+s[1]*(b-1),t[0]*(a-1)+t[1]*(b-1),u),smooth(b))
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
function mergeChannel(x,pixels,i,c,mode) {
  // Merge / Alpha replaces the alpha of the first image with the
  // brightness of the second. Over instead uses the second image's alpha.
  if(mode===4) return c===3?(pixels[i]+2*pixels[i+1]+pixels[i+2])/4:x
  if(mode===7) return mix(x,pixels[i+c],pixels[i+3]/255)
  return combine(x,pixels[i+c],mode)
}
function combine(x,y,mode) {
  switch(mode) {
    case 0: return x+y
    case 1: return x-y
    case 2: return x*y/255
    case 3: return (x-y+255)*.5
    case 4: return x
    case 5:
    case 6: return y<128?x*y/128:255-(255-x)*(255-y)/128
    case 8: return x+y-x*y/255
    case 9: return Math.min(x,y)
    case 10: return Math.max(x,y)
    default: return (x+y)/2
  }
}
// Bitmap_Import stores the source file verbatim. Encode uncompressed BMP
// so that the original Windows loader and the standalone player can both read it.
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

function wavelet(src,n,decode,steps) {
  let a=Float32Array.from(src),b=new Float32Array(a.length)
  for(let i=0;i<Math.min(steps,16)&&n>=2;i++) for(const stride of [4,4*n]) {
    for(let j=0;j<a.length;j++) {
      const k=Math.floor(j/stride)%n
      if(k>=n/2) continue
      const x=j+k*stride,y=x+stride,z=j+n/2*stride
      if(decode) {
        b[x]=a[z]-a[j]+128
        b[y]=a[z]+a[j]-128
      } else {
        b[j]=128+(a[y]-a[x])/2
        b[z]=(a[x]+a[y])/2
      }
    }
    const swap=a
    a=b
    b=swap
  }
  return new Uint8ClampedArray(a)
}

function bricks(n,u,f,out) {
  const repeat=1<<((u[11]>>4)&7)
  const tx=Math.max(1,Math.min(255,u[7])),ty=Math.max(1,Math.min(255,u[8]))
  const w=tx*repeat,h=ty*repeat
  const heads=new Uint8Array(tx*ty)
  for(let row=0;row<ty;row++) {
    let lastSingle=false
    for(let col=0;col<tx;) {
      heads[row*tx+col]=1
      lastSingle=(!(u[11]&4)||!lastSingle)&&hash(col,row,u[9])*255<u[10]
      col+=lastSingle?1:2
    }
  }
  const fade=(d,r,pixel)=>r<=0?1:sat(u[11]&8?1+(d-r)/pixel:d/r)
  for(let y=0;y<n;y++) {
    const row=Math.floor(y*h/n),dy=y*h/n-row
    const joint=fade(Math.min(dy,1-dy),f[6]*.5,h/n)
    for(let x=0;x<n;x++) {
      const fx=x*w/n+(row*f[12])%2,col=Math.floor(fx),dx=fx-col
      const j=(row%ty)*tx,first=heads[j+col%tx],next=heads[j+(col+1)%tx]
      const coverage=Math.min(joint,fade(first?dx:1,f[5]*.5,w/n),fade(next?1-dx:1,f[5]*.5,w/n))
      const t=hash((col+first-1+w)%w,row,u[9]+1)**f[13]
      for(let c=0;c<4;c++) out[4*(y*n+x)+c]=mix(channel(u[4],c),mix(channel(u[2],c),channel(u[3],c),t),coverage)
    }
  }
  return out
}

function remap(n,code,u,f,a,b,out,index) {
  const paste=code===0x43,src=paste?b:a,flags=code===0x3c?u[0]>>4:0
  const cs=Math.cos(tau*f[6]),sn=Math.sin(tau*f[6])
  if(paste) out.set(a)
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const X=x/n,Y=y/n,dx=X-.5,dy=.5-Y
    let U=X,V=Y
    if(paste) {
      const h=X+.5/n-f[2],k=Y+.5/n-f[3]
      U=(h*cs-k*sn)/f[4]+.5
      V=(h*sn+k*cs)/f[5]+.5
      if(!(U>=0&&U<1&&V>=0&&V<1)) continue
      U=U*f[0]-.5/n
      V=V*f[1]-.5/n
    } else if(code===0x3e) {
      const t=1+f[0]*Math.sqrt(Math.max(0,1-4*(dx*dx+dy*dy)))
      U=.5+dx/t
      V=.5-dy/t
    } else switch(u[0]&3) {
      case 0: U=.5+.5*Y*Math.cos(X*tau); V=.5-.5*Y*Math.sin(X*tau); break
      case 1: U=Math.atan2(dy,dx)/tau; if(U<0) U++; V=2*Math.hypot(dx,dy); break
      case 2:
        V=2*Math.max(Math.abs(dx),Math.abs(dy))
        if(!V) U=0
        else if(Math.abs(dx)>=Math.abs(dy)) {
          U=.25-Y/(2*V)
          if(dx<0) U=.75-U
        } else {
          U=.5-X/(2*V)
          if(dy<0) U=1-U
        }
    }
    const sx=flags&1?Math.min(n-1,n*sat(U)):n*U,sy=flags&2?Math.min(n-1,n*sat(V)):n*V
    const tx=sx-Math.floor(sx),ty=sy-Math.floor(sy)
    const sample=c=>paste&&u[7]&128?src[index(sx+.5,sy+.5)+c]:
      mix(mix(src[index(sx,sy)+c],src[index(sx+1,sy)+c],tx),
          mix(src[index(sx,sy+1)+c],src[index(sx+1,sy+1)+c],tx),ty)
    const i=4*(y*n+x),alpha=paste&&u[7]&1?sample(3)/255:1
    for(let c=0;c<4;c++) out[i+c]=mix(a[i+c],sample(c),alpha)
  }
  return out
}

// Bitmap_Blur uses repeated box filters with fractional edge weights. Apply
// the gain on each pass, including the vertical passes (e.g. font outlines).
function blur(a,n,u,f,sharpen) {
  let src=a
  const order=u[0]&15,odd=sharpen||!!(u[0]&16)
  for(const axis of [0,1]) {
    const size=Math.min(n*64,Math.trunc(Math.abs(f[axis+1])*128*n))
    const count=(size>>7)*2+Number(odd),edge=(size>>1&63)/64
    const amp=(sharpen?1:f[3])/(count+2*edge||1)
    for(let pass=0;pass<order;pass++) {
      const dst=new Uint8ClampedArray(a.length),step=axis?n*4:4
      for(let row=0;row<n;row++) for(let c=0;c<4;c++) {
        const base=row*(axis?4:n*4)+c
        const at=x=>src[base+step*(x&(n-1))]
        let first=-(count+1>>1)+1,sum=0
        for(let k=0;k<count;k++) sum+=at(first+k)
        for(let x=0;x<n;x++,first++) {
          dst[base+x*step]=(sum+edge*(at(first-1)+at(first+count)))*amp
          sum+=at(first+count)-at(first)
        }
      }
      src=dst
    }
  }
  if(sharpen&&src!==a) for(let i=0;i<a.length;i++) src[i]=a[i]+(a[i]-src[i])*f[3]
  return src
}

export function bitmapReader(doc,n,skipped=new Set(),renderViewport) {
  const pages=fontPages(),stores=doc.library?new Map([...doc.library.names,...doc.names]):doc.names
  const cache = new Map(), active = new Set()
  const zero = new Uint8ClampedArray(n*n*4)
  const index = (x,y) => ((Math.floor(y)&(n-1))*n+(Math.floor(x)&(n-1)))*4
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
    const others = inputs.slice(1).map(read)
    const b = others[0]||zero
    let out = new Uint8ClampedArray(zero.length)
    if(code===0x33) return wavelet(a,n,u[0],u[1])
    if(code===0x3d) return bricks(n,u,f,out)
    if([0x3c,0x3e,0x43].includes(code)) return remap(n,code,u,f,a,b,out,index)
    if(code===0x28) {
      out.set(a)
      const draw=werkRandom(u[3])
      const count=Math.max(1,Math.min(n*n*4,Math.floor(n*n*u[2]/4096)))
      for(let j=0;j<count;j++) {
        const f=(draw()&65535)/65536,i=4*(draw()%(n*n))
        for(let c=0;c<4;c++) out[i+c]=mix(channel(u[0],c),channel(u[1],c),f)
      }
      return out
    }
    if(code===0x31) {
      const saved=importBytes(doc,op)
      return bitmapText(op,saved,stores,pages,n,a,skipped)
    }
    if(code===0x36) {
      const count=Math.min(u[8],16),double=!!(u[7]&16),steps=(double?2**count-1:count)||1
      let src=a.slice()
      for(let i=0;i<src.length;i+=4) for(let c=0;c<4;c++) src[i+c]*=channel(u[6],c)/255
      for(let k=0;k<count;k++) {
        const t=(double?2**k:1)/steps,angle=f[0]*tau*t
        const cs=Math.cos(angle),sn=Math.sin(angle)
        const sx=Math.sign(f[1])*Math.abs(f[1])**t||1,sy=Math.sign(f[2])*Math.abs(f[2])**t||1
        out=new Uint8ClampedArray(zero.length)
        for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
          const X=x-n/2,Y=y-n/2,i=index(x,y)
          const j=index(n*(.5+t*(f[3]-.5))+(X*cs+Y*sn)/sx,n*(.5+t*(f[4]-.5))+(Y*cs-X*sn)/sy)
          for(let c=0;c<4;c++) {
            const base=(double?src:a)[i+c]
            out[i+c]=(u[7]&15)===4?mergeChannel(base,src,j,c,4):
              combine(base,src[j+c]*(channel(u[9],c)/255)**(t*steps),u[7]&15)
          }
        }
        src=out
      }
      return src
    }
    if(code===0x29||code===0x38) return blur(a,n,u,f,code===0x38)
    // Bitmap_ColorBalance remaps the black and white points first.
    // Each channel has its own gamma from the three color controls.
    if(code===0x3b) {
      out.set(a)
      for(let c=0;c<3;c++) {
        const lo=-Math.min(f[c],0)*100/255,hi=1-Math.max(f[c+6],0)*100/255
        const power=.5**(.5*f[c]+f[c+3]+.5*f[c+6])
        const table=Uint8ClampedArray.from({length:256},(_,i)=>255*sat((i/255-lo)/(hi-lo))**power)
        for(let i=c;i<a.length;i+=4) out[i]=table[a[i]]
      }
      return out
    }
    const cells = []
    if (code===0x32) for (let i=0;i<Math.min(u[5],255);i++) {
      const x = hash(i,0,u[6]), y = hash(i,1,u[6])
      if (!cells.some(([cx,cy])=>(cx-x)**2+(cy-y)**2<f[10]**2)) cells.push([x,y])
    }
    // Bitmap_HSCB adjusts the transfer curve before converting to HSV.
    if(code===0x2b) {
      const lut=Array.from({length:256},(_,i)=>255*f[3]*(i/255)**(f[2]*f[2]))
      for(let i=0;i<a.length;i+=4) {
        const r=lut[a[i]],g=lut[a[i+1]],b=lut[a[i+2]]
        const max=Math.max(r,g,b),d=max-Math.min(r,g,b)
        const h=!d?0:r===max?(g-b)/d:g===max?2+(b-r)/d:4+(r-g)/d
        for(let c=0;c<3;c++) {
          const k=(h+6*(f[0]%1+2)-2*c)%6
          out[i+c]=max-d*f[1]*sat(Math.min(k,6-k)-1)
        }
        out[i+3]=a[i+3]
      }
      return out
    }
    // Werk stores the height derivative in the first two words of a BGRA
    // pixel. Keep XYZ in RGB here for three.js. Mode 0 has no Z component.
    if(code===0x2e) {
      const slope=(x,y,dx,dy)=>a[index(x-2*dx,y-2*dy)+2]+3*a[index(x-dx,y-dy)+2]
        -3*a[index(x,y)+2]-a[index(x+dx,y+dy)+2]
      const scale=f[0]*n/256
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        const i=index(x,y)
        let dx=Math.max(-128,Math.min(127,scale*slope(x,y,1,0)))
        let dy=Math.max(-128,Math.min(127,scale*slope(x,y,0,1)))
        const len=Math.hypot(dx,dy)
        if((u[1]&1)&&len>127) {dx*=127/len;dy*=127/len}
        if(u[1]&2) [dx,dy]=[dy,-dx]
        out[i]=128+dx
        out[i+1]=128+dy
        out[i+2]=128+(u[1]&1?Math.sqrt(Math.max(0,127**2-len**2)):0)
        out[i+3]=a[i+3]
      }
      return out
    }
    const angle = tau*(code===0x34?f[5]:f[0])
    const cs = Math.cos(angle), sn = Math.sin(angle)
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      const i = index(x,y), X = x/n, Y = y/n
      let t = 0, s = i, left = u[2], right = u[3],spec=0
      switch(code) {
        case 0x22: {
          let amp = 1
          for (let j=0;j<Math.min(12,u[3]);j++) {
            const size = 2**Math.min(16,u[2]+j)
            let v=perlin2(X,Y,size,u[5]&255)
            if((u[6]&3)===1) v=Math.abs(v)
            if(u[6]&2) v=.5*Math.sin(tau*(u[6]&1?v-.5*Math.floor(v*2):v))
            t += v*amp
            amp *= f[4]
          }
          t = sat((u[6]&1)?t*f[7]:.5+.5*t*f[7])**f[8]
          left = u[9]; right = u[10]
          break
        }
        case 0x27: case 0x39: {
          let dx = Math.abs(X-f[0]), dy = Math.abs(Y-f[1])
          if (u[9]) { dx = Math.abs(dx-Math.round(dx)); dy = Math.abs(dy-Math.round(dy)) }
          dx = Math.max(0,dx-f[4])/(f[2]||.00001)
          dy = Math.max(0,dy-f[5])/(f[3]||.00001)
          // Bitmap_GlowRect uses the original or corrected gamma table
          // and either an elliptical or rectangular distance field.
          const d=sat(u[10]&2?Math.max(dx,dy):dx*dx+dy*dy)
          const power=.25/(f[8]||1/65536)
          t = sat((u[10]&1?(1-d)**power:1-d**(2*power))*f[7])
          break
        }
        case 0x2c: {
          // Bitmap_Rotate scales before rotating the sampling coordinates.
          const dx=(x-n/2)/(f[1]||1),dy=(y-n/2)/(f[2]||1)
          let px=n*f[3]+cs*dx-sn*dy,py=n*f[4]+sn*dx+cs*dy
          if(u[5]&1) px=Math.max(0,Math.min(n-1,px))
          if(u[5]&2) py=Math.max(0,Math.min(n-1,py))
          s=index(px,py)
          if(u[5]&4) break
          const right=index(px+1,py),below=index(px,py+1),corner=index(px+1,py+1)
          const tx=px-Math.floor(px),ty=py-Math.floor(py)
          for(let c=0;c<4;c++)
            out[i+c]=mix(mix(a[s+c],a[right+c],tx),mix(a[below+c],a[corner+c],tx),ty)
          continue
        }
        case 0x2d: s = index(x+n*f[0]*(b[i]/127.5-1),y+n*f[0]*(b[i+1]/127.5-1)); break
        case 0x2f: case 0x30: {
          const ax=Math.sin(f[4]*tau)*Math.cos(f[5]*Math.PI),ay=Math.cos(f[4]*tau)*Math.cos(f[5]*Math.PI),az=Math.sin(f[5]*Math.PI)
          const shift=u[0]===0&&az?f[3]/az:0
          const x=u[0]===2?ax:X+.5-2*f[1]+ax*shift,y=u[0]===2?ay:Y+.5-2*f[2]+ay*shift,z=u[0]===2?az:f[3]
          const len=Math.hypot(x,y,z)||1
          const nx=inputs[1]?(b[i]-128)/127:0,ny=inputs[1]?(b[i+1]-128)/127:0,nz=inputs[1]?(b[i+2]-128)/127:1
          const fall=u[0]?1:sat(((ax*x+ay*y+az*z)/len-f[8])/(1-f[8]||1))**f[9]
          t=(x*nx+y*ny+z*nz)/len*fall*f[10]
          if(code===0x30) spec=sat((x*nx+y*ny+(z+len)*nz)/(Math.hypot(x,y,z+len)||1))**f[12]*fall*f[13]
          break
        }
        case 0x37: {
          const dx=X-f[4],dy=Y-f[5]
          const angle=tau*f[0]*sat(1-Math.hypot(dx/(f[2]||1),dy/(f[3]||1)))**f[1]
          s=index(n*(f[4]+dx*Math.cos(angle)-dy*Math.sin(angle)),n*(f[5]+dx*Math.sin(angle)+dy*Math.cos(angle)))
          break
        }
        case 0x32: {
          let min = Infinity, next = Infinity
          for (const [cx,cy] of cells) {
            const dx = Math.abs(X-cx), dy = Math.abs(Y-cy)
            const d = Math.min(dx,1-dx)**2+Math.min(dy,1-dy)**2
            if (d<min) { next=min; min=d } else next = Math.min(next,d)
          }
          t = u[9]&1 ? 1-Math.sqrt(min/next) : Math.sqrt(min)
          t = sat(t*f[7])**f[8]
          if (u[9]&4) t = 1-t
          break
        }
        case 0x34:
          t=sat((X*cs+Y*sn-.5*(cs+sn)*(f[4]+1))/(f[6]||1)+.5)
          if(u[7]===1) t=.5+.5*Math.cos(t*tau)
          if(u[7]===2) t=Math.sin(t*Math.PI)
          break
      }
      const gray = (a[i]+a[i+1]*2+a[i+2])/4
      for(let c=0;c<4;c++) {
        let v = a[s+c]
        switch(code) {
          case 0x21: v = channel(u[2],c); break
          case 0x22: case 0x32: case 0x34: v = mix(channel(left,c),channel(right,c),t); break
          case 0x23:
            if(c===3&&u[0]===3) break
            v = u[0]===3?gray:u[0]===4?255-v:u[0]===5?v*channel(u[1],c)/16:combine(v,channel(u[1],c),[2,0,1][u[0]])
            break
          case 0x24: for(const other of others) v = mergeChannel(v,other,i,c,u[0]); break
          case 0x27: case 0x39: v = mix(v,channel(u[6],c),t); break
          case 0x2a: {
            const base=(others[1]||zero)[i+c],layer=b[i+c],w=gray/255
            v=u[0]===1?base+w*layer:u[0]===2?base-w*layer:mix(base,u[0]===3?base*layer/255:layer,w)
            break
          }
          case 0x2f: case 0x30:
            if(c===3) break
            v=v*(channel(u[7],c)+t*channel(u[6],c))/255+spec*channel(u[11],c)
            break
          case 0x35:
            if(u[0]&1) v=gray
            v = mix(channel(u[1],c),channel(u[2],c),(u[0]&2?255-v:v)/255)
            break
        }
        out[i+c] = v
      }
    }
    return out
  }
  return Object.assign(read,{pages})
}
