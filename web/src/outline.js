// MinMesh_Font3D uses GetGlyphOutlineA on Windows. Canvas exposes coverage
// instead of outlines, so trace the glyph boundary at the same 128 px/unit.
import {ShapePath,ExtrudeGeometry} from 'three'

function simplify(points,tolerance) {
  const result=[]
  function segment(i,j) {
    const [x,y]=points[i],dx=points[j][0]-x,dy=points[j][1]-y
    let max=tolerance,index
    for(let k=i+1;k<j;k++) {
      const a=points[k][0]-x,b=points[k][1]-y
      const t=Math.max(0,Math.min(1,(a*dx+b*dy)/(dx*dx+dy*dy||1)))
      const distance=Math.hypot(a-dx*t,b-dy*t)
      if(distance>max) {max=distance;index=k}
    }
    if(index) {segment(i,index);segment(index,j)}
    else result.push(points[i])
  }
  segment(0,points.length-1)
  return result
}

export function fontMesh({text,f}) {
  if(typeof OffscreenCanvas==='undefined'||!text[0]) return
  const size=Math.min(256,Math.max(8,Math.round(f[0]*128))),width=2*size
  const ctx=new OffscreenCanvas(width,width).getContext('2d',{willReadFrequently:true})
  const font=text[1].replace(/["\\\n\r]/g,'')
  ctx.font='500 '+size+'px "'+font+'", '+(/georgia|times/i.test(font)?'serif':'sans-serif')
  const cache=new Map(),shapes=[]
  function glyph(ch) {
    ctx.clearRect(0,0,width,width)
    ctx.fillText(ch,size/4,size)
    const alpha=ctx.getImageData(0,0,width,width).data
    const edges=new Map(),stride=width+1
    function edge(a,b) {
      if(!edges.has(a)) edges.set(a,[])
      edges.get(a).push(b)
    }
    const filled=i=>alpha[4*i+3]>=128
    for(let i=0;i<width*width;i++) if(filled(i)) {
      const a=i+Math.floor(i/width),b=a+1,c=b+stride,d=a+stride
      if(!filled(i-width)) edge(a,b)
      if(!filled(i+1)) edge(b,c)
      if(!filled(i+width)) edge(c,d)
      if(!filled(i-1)) edge(d,a)
    }
    const loops=[]
    while(edges.size) {
      const start=edges.keys().next().value,points=[]
      let p=start
      do {
        points.push([p%stride-size/4,size-Math.floor(p/stride)])
        const outgoing=edges.get(p)
        if(!outgoing) break
        if(outgoing.length===1) edges.delete(p)
        p=outgoing.pop()
      } while(p!==start)
      const loop=simplify([...points,points[0]],Math.max(.8,size*.1*f[2]))
      if(loop.length>=3) loops.push(loop)
    }
    return {loops,advance:ctx.measureText(ch).width}
  }
  let x=0
  for(const ch of text[0].slice(0,512)) {
    if(!cache.has(ch)) cache.set(ch,glyph(ch))
    const {loops,advance}=cache.get(ch),path=new ShapePath()
    for(const loop of loops) loop.forEach(([a,b],i)=>{
      if(i) path.lineTo((x+a)/128,b/128)
      else path.moveTo((x+a)/128,b/128)
    })
    shapes.push(...path.toShapes(false))
    x+=advance
  }
  if(!shapes.length) return
  const geo=new ExtrudeGeometry(shapes,{depth:f[1],bevelEnabled:false})
  const count=geo.attributes.position.count
  geo.setIndex(Array.from({length:count},(_,i)=>i))
  return geo
}
