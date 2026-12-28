// Exec_Effect_Print and EffectPrintInfo in geneffect.cpp.
import {BufferGeometry,Float32BufferAttribute} from 'three'

export function formatPrint(text,game) {
  const lines=[]
  let line='',center=-1,i=0
  function number() {
    let n=0
    while(text[i]>='0'&&text[i]<='9') n=10*n+Number(text[i++])
    return n
  }
  while(i<text.length) {
    const ch=text[i++],mode=text[i]
    if(ch==='\n') {
      lines.push({line,center})
      line=''
      center=-1
    } else if(ch!=='%') line+=ch
    else if(mode==='|') {
      center=line.length
      i++
    } else if(mode>='0'&&mode<='9'&&i+1<text.length) {
      const width=Number(text[i++]),key=text[i++],index=number()
      if(text[i]===';') i++
      const slot=game.displaySlot??game.selected
      if(key==='W'&&!slot) {line+='inf';continue}
      let value=0
      switch(key) {
        case 'l': value=game.health;break
        case 'a': value=game.values[1];break
        case 'w': value=game.values[4+(index&3)];break
        case 'W': value=game.values[4+((slot>>1)&3)];break
        case 's': value=game.switches[index&255];break
        case 'f': value=game.fps*100;break
      }
      if(width) line+=String(Math.trunc(value)||0).padStart(width,'0').slice(-width)
    } else if(mode==='i'||mode==='s') {
      i++
      let choice=game.switches[number()&255]
      if(mode==='i') {
        let invert=text[i]==='!'
        if(invert) i++
        if(text[i]==='=') i++
        else invert=true
        choice=Number((choice===number())===invert)
      }
      let part=0
      while(i<text.length&&text[i]!==';') {
        if(text[i]==='|') part++
        else {
          if(text[i]==='\\'&&i+1<text.length) i++
          if(part===choice) line+=text[i]
        }
        i++
      }
      if(text[i]===';') i++
    } else line+='%'
  }
  if(line) lines.push({line,center})
  return lines
}

export function printGeometry(lines,letters,flags,f) {
  const [,sx,sy,space,leading,radius]=f
  // The older five-word Print record (Theta) predates the radius
  // parameter and uses a single horizontal centering flag.
  const align=f.length===5?flags&1:(flags>>8)&3
  const pos=[],uv=[],indices=[]
  let y=flags&2?sy/2:0
  for(const {line,center} of lines) {
    const glyphs=Array.from(line,ch=>letters[ch.charCodeAt(0)&255])
    const advance=g=>space+(g&&g.y1>g.y?sx*g.advance/(g.y1-g.y):0)
    const width=list=>list.reduce((sum,g)=>sum+advance(g),-space)
    let x=0
    switch(align) {
      case 1: x=center<0?-width(glyphs)/2:-width(glyphs.slice(0,center));break
      case 2: x=-width(glyphs);break
    }
    for(const g of glyphs) {
      if(g&&g.y1>g.y&&indices.length<4096*6) {
        const scale=sx/(g.y1-g.y),left=x+g.pre*scale,right=left+(g.x1-g.x)*scale
        const i=pos.length/3
        for(const v of [y,y-sy]) {
          const py=radius?radius*Math.sin(v/radius):v,pz=radius?-radius*Math.cos(v/radius):0
          pos.push(left,py,pz,right,py,pz)
        }
        uv.push(g.x,g.y,g.x1,g.y,g.x,g.y1,g.x1,g.y1)
        indices.push(i,i+1,i+3,i,i+3,i+2)
      }
      x+=advance(g)
    }
    y-=sy+leading
  }
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
