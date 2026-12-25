import {srt} from './animation.js'

// CPU previews of Werk bitmap graphs. Calculations use 8-bit RGBA and wrap at
// tile edges. A shared resolution keeps intermediate graph nodes inexpensive.
const sat = x => Math.max(0,Math.min(1,x))
const mix = (x,y,t) => x+(y-x)*t
const channel = (u,c) => (u>>>(c===3?24:16-8*c))&255
const tau = Math.PI*2

// Bake the legacy material combiner in its original byte color space.
// Extend the tile period when a detail layer repeats less often than the base.
export function materialMap(op,stores,read,n) {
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
    if(transform===2) {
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
    default: return (x+y)/2
  }
}
export function bitmapReader(doc,n,skipped=new Set()) {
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
    if (op.name || doc.custom) cache.set(op,data)
    return data
  }
  function render({code,u,f,links,inputs,store,text}) {
    if (code===1) return read(store||inputs[0]||(doc.library||doc).names.get(links[0]))
    const a = read(inputs[0])
    if ([2,3,0x25].includes(code)) return a
    if (code<0x21 || code>0x3b || [0x26,0x33,0x3a].includes(code)) {
      skipped.add(code)
      return a
    }
    const others = inputs.slice(1).map(read)
    const b = others[0]||zero
    let out = new Uint8ClampedArray(zero.length)
    if(code===0x28) {
      out.set(a)
      for(let j=0;j<Math.min(n*n*4,Math.ceil(n*n*u[2]/4096));j++) {
        const i=index(n*hash(j,0,u[3]),n*hash(j,1,u[3]))
        for(let c=0;c<4;c++) out[i+c]=mix(channel(u[0],c),channel(u[1],c),hash(j,2,u[3]))
      }
      return out
    }
    if(code===0x31) {
      if(typeof OffscreenCanvas==='undefined') {skipped.add(code);return a}
      const ctx=new OffscreenCanvas(n,n).getContext('2d')
      ctx.putImageData(new ImageData(a,n,n),0,0)
      ctx.fillStyle='#'+(u[4]&0xffffff).toString(16).padStart(6,'0')
      ctx.globalAlpha=(u[4]>>>24)/255
      ctx.font=(u[5]&2?'bold ':'')+Math.max(1,n*f[2])+'px '+(text[1]||'sans-serif')
      ctx.textAlign=u[5]&1?'center':'left'
      ctx.textBaseline='top'
      text[0].split(/\r?\n/).forEach((line,i)=>ctx.fillText(line,f[0]*n,(f[1]+i*f[2])*n))
      return ctx.getImageData(0,0,n,n).data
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
    if (code===0x29||code===0x38) {
      let src = a
      for (let axis=0;axis<2;axis++) {
        const r = Math.min(n/2,Math.ceil(n*Math.abs(f[1+axis])))
        for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
          const i = index(x,y)
          for(let c=0;c<4;c++) {
            let sum = 0
            for(let k=-r;k<=r;k++) sum += src[index(axis?x:x+k,axis?y+k:y)+c]
            const avg=sum/(2*r+1)
            out[i+c] = !axis?avg:code===0x29?avg*f[3]:a[i+c]+(a[i+c]-avg)*f[3]
          }
        }
        if (!axis) { src = out; out = new Uint8ClampedArray(zero.length) }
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
            let v = noise(X,Y,size,u[5])
            if (u[6]&1) v = Math.abs(v)
            if (u[6]&2) v = .5*Math.sin(tau*v)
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
          t = sat(1-dx*dx-dy*dy)**(1/(f[8]||.001))*f[7]
          break
        }
        case 0x2c:
          s = index(n*(f[3]+((X-.5)*cs+(Y-.5)*sn)/(f[1]||1)), n*(f[4]+((Y-.5)*cs-(X-.5)*sn)/(f[2]||1)))
          break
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
          t = sat(((X-.5)*cs+(Y-.5)*sn)/(f[6]||1)+.5+f[4])
          if (u[7]) t = Math.sin(t*Math.PI)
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
          case 0x3b: {
            if(c===3) break
            const x=v/255
            v+=255*((1-x)**2*f[c]+2*x*(1-x)*f[3+c]+x*x*f[6+c])
            break
          }
        }
        out[i+c] = v
      }
    }
    return out
  }
  return read
}
