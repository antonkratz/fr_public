// BlobSpline::Calc and GenSplineShaker::Eval (genblobspline.cpp).
import {Vector3 as V,Matrix4 as M,Euler} from 'three'
import {pipeSegments} from './pipe.js'
import {noise} from './bitmap.js'

const tau=2*Math.PI
function path(doc,op,scale) {
  if(!op.blob||op.blob<64) throw Error('Missing Spline data at #'+op.id)
  const u=new Uint32Array(doc.buffer,op.blobOffset,16)
  const f=new Float32Array(doc.buffer,op.blobOffset,op.blob>>>2)
  const [count,version,,mode]=u
  if(!count||count*36+64>op.blob) throw Error('Invalid Spline keys at #'+op.id)
  const keys=Array.from({length:count},(_,i)=>{
    const key=f.slice(17+i*9,25+i*9)
    if(scale) for(let j=0;j<3;j++) {
      key[j+1]*=scale.f[j]
      if(scale.u[3]&(1<<j)) key[j+4]=0
    }
    return key
  })
  const continuity=version>=3?f[8]:0,tension=version>=3?f[9]:0,uniform=version>=3&&u[10]
  const low=(1-tension)*(1-continuity),high=(1-tension)*(1+continuity)
  return time=>{
    let i=1
    while(i<count-1&&keys[i][0]<=time) i++
    const a=keys[i-1],b=keys[i]||a,prev=keys[i-2],next=keys[i+1]
    const span=b[0]-a[0],t=span?Math.max(0,Math.min(1,(time-a[0])/span)):0
    const left=uniform||!prev||!span?0.5:span/(b[0]-prev[0])
    const right=uniform||!next||!span?0.5:span/(next[0]-a[0])
    const k=[],derivative=[]
    for(let j=1;j<=7;j++) {
      const d=b[j]-a[j]
      const m=left*(low*(prev?a[j]-prev[j]:d)+high*d)
      const n=right*(high*d+low*(next?next[j]-b[j]:d))
      k.push(a[j]+t*(m+t*(3*d-2*m-n+t*(m+n-2*d))))
      derivative.push(m+t*(6*d-4*m-2*n+3*t*(m+n-2*d)))
    }
    const pos=new V().fromArray(k),matrix=new M()
    if(mode>=1&&mode<=3) {
      const dir=mode===3?new V().fromArray(derivative):new V().fromArray(mode===1?f:k,mode===1?4:3).sub(pos)
      matrix.lookAt(dir,new V(),new V(0,1,0))
    } else matrix.makeRotationFromEuler(new Euler(k[3]*tau,k[4]*tau,k[5]*tau,mode===5?'YXZ':'ZYX'))
    return {matrix:matrix.setPosition(pos),zoom:k[6]}
  }
}

export function cameraPath(doc,op,used,depth=0,scale) {
  if(!op) return
  if(depth>128) throw Error('Invalid camera spline link')
  used.add(op)
  const child=(input,scale)=>cameraPath(doc,input,used,depth+1,scale)
  if(op.code===1) return child(op.store||doc.names.get(op.links[0]),scale)
  if([2,3,5,6,22].includes(op.code)) return child(op.inputs[0],scale)
  if(op.code===0x1c) return child(op.inputs[0],op)
  if(op.code===0x18) return path(doc,op,scale)
  if(op.code===0x1a) {
    const segments=pipeSegments(doc,op)
    if(!segments.length) return
    const length=segments.reduce((s,x)=>s+x.length,0)
    return time=>{
      let d=Math.max(0,Math.min(1,time))*length
      for(const segment of segments) {
        if(d<=segment.length||segment===segments.at(-1))
          return {matrix:segment.at(d/(segment.length||1)),zoom:1}
        d-=segment.length
      }
    }
  }
  if(op.code!==0x19) return
  const parent=child(op.inputs[0]),amp=child(op.inputs[1])
  const events=doc.timeline.filter(e=>!e.disabled&&(e.name?e.name===op.name:e.index===op.id))
  const {u,f}=op,mode=u[0]
  return (time,beat)=>{
    const result=parent?.(time,beat)||{matrix:new M(),zoom:1}
    const active=events.filter(e=>beat>=e.start&&beat<e.stop)
    for(const e of active.length?active:[null]) {
      let t=e?(e.stop-beat)/(e.stop-e.start):time
      if(!(t>0&&t<1)) continue
      const ramp=[1-t,t,Math.sin(t*Math.PI),1][mode&3]*(amp?.(time,beat).zoom??1)
      if((mode&15)===1) t=1-t
      const values=Array.from({length:6},(_,i)=>{
        const a=f[i+1]*ramp,phase=t*f[i+7]
        return a*(mode&32?noise(phase/256,i/256,256,i):Math.sin(phase*tau)*a)
      })
      const shake=new M().makeRotationFromEuler(new Euler(...values.slice(3),'ZYX')).setPosition(new V().fromArray(values))
      if(mode&16) {
        const center=new V().fromArray(f,14)
        shake.setPosition(new V().fromArray(values).add(center).sub(center.clone().applyMatrix4(new M().extractRotation(shake))))
        result.matrix.premultiply(shake)
      } else result.matrix.multiply(shake)
    }
    return result
  }
}
