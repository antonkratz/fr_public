// CPU previews of Werk bitmap graphs. Calculations use 8-bit RGB and wrap at
// tile edges. A shared resolution keeps intermediate graph nodes inexpensive.
const sat = x => Math.max(0,Math.min(1,x))
const mix = (x,y,t) => x+(y-x)*t
const channel = (u,c) => (u>>(16-8*c))&255
const tau = Math.PI*2
function hash(x,y,seed) {
  let n = Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(seed,1013904223)
  n = Math.imul(n^(n>>>13),1274126177)
  return ((n^(n>>>16))>>>0)/4294967296
}
function noise(x,y,size,seed) {
  x *= size; y *= size
  const i = Math.floor(x), j = Math.floor(y), a = x-i, b = y-j
  function grad(dx,dy) {
    const phase = tau*hash((i+dx)%size,(j+dy)%size,seed)
    return (a-dx)*Math.cos(phase)+(b-dy)*Math.sin(phase)
  }
  const t = a*a*(3-2*a)
  return mix(mix(grad(0,0),grad(1,0),t),mix(grad(0,1),grad(1,1),t),b*b*(3-2*b))
}
function combine(x,y,mode) {
  switch(mode) {
    case 0: return x+y
    case 1: return x-y
    case 2: return x*y/255
    case 3: return (x-y+255)*.5
    case 5: return x*y/128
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
  function render({code,u,f,links,inputs,store}) {
    if (code===1) return read((doc.library||doc).names.get(links[0]))
    if (code===515) return read(store)
    const a = read(inputs[0])
    if ([2,3,0x25].includes(code)) return a
    if (![0x21,0x22,0x23,0x24,0x27,0x29,0x2a,0x2b,0x2c,0x2d,0x2e,0x32,0x34,0x35,0x39].includes(code)) {
      skipped.add(code)
      return a
    }
    const others = inputs.slice(1).map(read)
    const b = others[0]||zero
    let out = new Uint8ClampedArray(zero.length)
    if (code===0x29) {
      let src = a
      for (let axis=0;axis<2;axis++) {
        const r = Math.min(n/2,Math.round(n*f[1+axis]))
        for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
          const i = index(x,y)
          out[i+3] = 255
          for(let c=0;c<3;c++) {
            let sum = 0
            for(let k=-r;k<=r;k++) sum += src[index(axis?x:x+k,axis?y+k:y)+c]
            out[i+c] = sum/(2*r+1)*(axis?f[3]:1)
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
    const angle = tau*(code===0x34?f[5]:f[0])
    const cs = Math.cos(angle), sn = Math.sin(angle)
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
      const i = index(x,y), X = x/n, Y = y/n
      let t = 0, s = i, left = u[2], right = u[3]
      switch(code) {
        case 0x22: {
          let amp = 1
          for (let j=0;j<Math.min(12,u[3]);j++) {
            const size = 2**Math.min(16,u[2]+j)
            let v = noise(X,Y,size,u[5])
            if (u[6]&1) v = Math.abs(v)
            if (u[6]&2) v = Math.sin(tau*v)
            t += v*amp
            amp *= f[4]
          }
          t = sat(t*f[7]+((u[6]&1)?0:.5))**f[8]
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
      for(let c=0;c<3;c++) {
        let v = a[s+c]
        switch(code) {
          case 0x21: v = channel(u[2],c); break
          case 0x22: case 0x32: case 0x34: v = mix(channel(left,c),channel(right,c),t); break
          case 0x23:
            v = u[0]===3?gray:u[0]===4?255-v:combine(v,channel(u[1],c),[2,0,1,0,0,5][u[0]])
            break
          case 0x24: for(const other of others) v = combine(v,other[i+c],u[0]); break
          case 0x27: case 0x39: v = mix(v,channel(u[6],c),t); break
          case 0x2a: v = mix(b[i+c],(others[1]||zero)[i+c],gray/255); break
          case 0x2b: v = 255*f[3]*sat(mix(gray,v,f[1])/255)**f[2]; break
          case 0x2e:
            v = c===2?255:128+f[0]*(a[index(x+(c?0:1),y+c)]-a[index(x-(c?0:1),y-c)])
            break
          case 0x35: v = mix(channel(u[1],c),channel(u[2],c),(u[0]&2?255-v:v)/255); break
        }
        out[i+c] = v
      }
      out[i+3] = 255
    }
    return out
  }
  return read
}
