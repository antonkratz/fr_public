// Bitmap_Text (genbitmap.cpp). The page holds metrics, not pixels. Its
// bitmap continues through the ordinary bitmap and material operators.
export function fontPages() {
  const grid=[]
  for(let i=0;i<64;i++) {
    const x=(i&7)/8,y=(i>>3)/8
    grid[i+64]={x,y,x1:x+.125,y1:y+.125,pre:0,advance:0}
  }
  return [grid]
}

export function bitmapSize(op,stores,fallback) {
  for(let i=0;op&&i<256;i++) {
    if([0x21,0x22,0x32,0x34,0x3d].includes(op.code))
      return [op.u[0]&127,op.u[1]].map(v=>1<<Math.min(11,v))
    op=op.store||op.inputs[0]||stores.get(op.links[0])
  }
  return [fallback,fallback]
}

function characters(text) {
  const codes=[]
  for(let i=0;i<text.length&&codes.length<65536;i++) {
    const c=text.charCodeAt(i)&255
    if(c===45&&text[i+1]==='-') i++
    else if(c===45&&i+1<text.length&&codes.length) {
      const last=text.charCodeAt(++i)&255
      for(let k=codes.at(-1)+1;k<=last;k++) codes.push(k)
      continue
    }
    codes.push(c)
  }
  return codes
}

// Version 3 stores 4x metrics followed by a three-bit coverage value per pixel.
function unpack(bytes,w,h,page,metrics) {
  const start=page?2568:8
  if(!bytes||bytes.length<start+w*h||bytes[0]!==3||bytes[1]!==+!!page) return
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  if(v.getUint16(2,true)!==w||v.getUint16(4,true)!==h) return
  if(page) for(let i=0,j=8;i<256;i++,j+=10)
    metrics[i]=[v.getUint16(j,true),v.getUint16(j+2,true),v.getInt16(j+4,true),v.getInt16(j+6,true),v.getInt16(j+8,true)]
  const mask=new Uint8Array(w*h)
  for(let i=0;i<mask.length;i++) {
    const a=bytes[start+i]
    mask[i]=a<<5|a<<2|a>>1
  }
  return {mask,height:v.getUint16(6,true)}
}

function raster(op,w,h,page,metrics,padding) {
  const {u,f,text}=op,xs=w*4,ys=h*4
  const ctx=new OffscreenCanvas(xs,ys).getContext('2d',{willReadFrequently:true})
  // Old font pages can lack both a name and a saved coverage mask.
  const fallback=page&&u.length===8?'Times New Roman':'Arial'
  const font=(text[1]||fallback).replace(/["\\\n\r]/g,'')
  const size=Math.min(8192,Math.max(1,Math.trunc(ys*Math.abs(f[2]))))
  ctx.font=size+'px "'+font+'", '+(/times|serif/i.test(font)?'serif':'sans-serif')
  ctx.fillStyle='white'
  const sample=ctx.measureText('Mg')
  const ascent=sample.fontBoundingBoxAscent??Math.ceil(sample.actualBoundingBoxAscent)
  const height=Math.round(ascent+(sample.fontBoundingBoxDescent??sample.actualBoundingBoxDescent))
  // CreateFont's optional width describes the average character width.
  const scale=f[3]?Math.abs(f[3])*xs*26/ctx.measureText('abcdefghijklmnopqrstuvwxyz').width:1
  ctx.scale(scale,1)
  const gap=(u[6]+2)*4,start=Math.trunc(f[0]*xs)+gap
  let x=start,y=Math.trunc(f[1]*ys)+gap
  if(page) {
    const align=v=>Math.ceil(v/4)*4
    for(const code of characters(text[0])) {
      const ch=String.fromCharCode(code),m=ctx.measureText(ch)
      const a=Math.floor(-m.actualBoundingBoxLeft*scale),b=Math.ceil(m.actualBoundingBoxRight*scale)-a
      if(x+b+gap+2*padding>=xs) {
        y=align(y+height+2*padding)+gap
        x=start
        if(y+height+gap+2*padding>=ys) break
      }
      metrics[code]=[x,y,a,b,Math.round(m.width*scale)-a-b]
      ctx.fillText(ch,(x+padding-a)/scale,y+padding+ascent)
      x=align(x+b+2*padding)+gap
    }
  } else {
    const lines=text[0].split(/\r?\n/)
    if(u[5]&2) y-=Math.trunc(height*lines.length/2)
    if(u[5]&1) ctx.textAlign='center'
    for(const line of lines) {
      ctx.fillText(line,x/scale,y+ascent)
      y+=Math.trunc(f[8]*height)
    }
  }
  const mask=new Uint8Array(w*h)
  // Read several rows at a time to avoid another full supersampled image.
  for(let y=0;y<h;y+=32) {
    const rows=Math.min(32,h-y),pixels=ctx.getImageData(0,y*4,xs,rows*4).data
    for(let i=0;i<w*rows;i++) {
      let total=0
      const start=16*(i+3*w*Math.floor(i/w))
      for(let j=start+3;j<start+16;j+=4)
        total+=pixels[j]+pixels[j+4*xs]+pixels[j+8*xs]+pixels[j+12*xs]
      mask[y*w+i]=total>>4
    }
  }
  return {mask,height}
}

// Store the same version-3 blob that Bitmap_Text reads on machines without
// the original typeface. Only the coverage is stored, so color stays editable.
export function saveFont(op,stores) {
  if(!(op.u[5]&128)) return
  const [w,h]=bitmapSize(op,stores,128),page=op.u[5]>>4&7
  if(op.bytes&&unpack(op.bytes,w,h,page,[])) return op.bytes
  const metrics=[],{mask,height}=raster(op,w,h,page,metrics,Math.trunc(op.f[7]*w*4))
  const start=page?2568:8,bytes=new Uint8Array(start+w*h),v=new DataView(bytes.buffer)
  bytes.set([3,+!!page])
  v.setUint16(2,w,true)
  v.setUint16(4,h,true)
  v.setUint16(6,height,true)
  if(page) metrics.forEach((chars,i)=>chars.forEach((value,j)=>v.setInt16(8+i*10+j*2,value,true)))
  for(let i=0;i<mask.length;i++) bytes[start+i]=mask[i]>>5
  return bytes
}

export function bitmapText(op,bytes,stores,pages,n,source,skipped) {
  const {u,f}=op,page=u[5]>>4&7
  const [w,h]=bitmapSize(op,stores,n),padding=Math.trunc(f[7]*w*4)
  const metrics=[]
  let data=u[5]&128&&unpack(bytes,w,h,page,metrics)
  if(!data) {
    if(typeof OffscreenCanvas==='undefined') {skipped.add(op.code);return source}
    data=raster(op,w,h,page,metrics,padding)
  }
  if(page) pages[page]=metrics.map(([x,y,a,b,c])=>({
    x:x/(4*w),y:y/(4*h),x1:(x+b+2*padding)/(4*w),y1:(y+data.height+2*padding)/(4*h),
    pre:(a-padding)/(4*w),advance:(a+b+c+2*padding)/(4*w)
  }))
  const out=source.slice(),color=[u[4]>>16&255,u[4]>>8&255,u[4]&255,u[4]>>>24]
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const i=4*(y*n+x),alpha=data.mask[Math.floor((y+.5)*h/n)*w+Math.floor((x+.5)*w/n)]/255
    if(alpha) for(let c=0;c<4;c++) out[i+c]+=(color[c]-out[i+c])*alpha
  }
  return out
}
