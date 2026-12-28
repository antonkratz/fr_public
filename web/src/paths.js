// BlobSpline::Calc and GenSplineShaker::Eval (genblobspline.cpp).
import {Vector3 as V,Matrix4 as M,Euler} from 'three'
import {pipeSegments} from './pipe.js'
import {blobPath} from './core.js'
import {noise} from './bitmap.js'

const tau=2*Math.PI
export function cameraPath(doc,op,used,depth=0,scale) {
  if(!op) return
  if(depth>128) throw Error('Invalid camera spline link')
  used.add(op)
  const child=(input,scale)=>cameraPath(doc,input,used,depth+1,scale)
  if(op.code===1) return child(op.store||doc.names.get(op.links[0]),scale)
  if([2,3,5,6,22].includes(op.code)) return child(op.inputs[0],scale)
  if(op.code===0x1c) return child(op.inputs[0],op)
  if(op.code===0x18) return blobPath(doc,op,scale)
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
