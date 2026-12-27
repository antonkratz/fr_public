// Exec_Effect_ChainLine (geneffectdebris.cpp), one Verlet chain per
// instance. Marker coordinates and the billboard strip are in world space.
import * as T from 'three'
import {noise} from './bitmap.js'
const V=T.Vector3,last=31
export function chainLine(material) {
  const geometry=new T.BufferGeometry(),indices=[],uv=[]
  const position=new T.BufferAttribute(new Float32Array(6*(last+1)),3)
  geometry.setAttribute('position',position)
  for(let i=0;i<=last;i++) uv.push(i,0,i,1)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  const vector=()=>new V(),points=()=>Array.from({length:last+1},vector)
  let old=points(),p=points(),next=points(),time,broken,step,axis
  const a=vector(),b=vector(),oldA=vector(),oldB=vector(),d=vector(),wind=vector(),dir=vector(),cross=vector()
  function update({f,u},markers,eye,seconds) {
    const start=new V().fromArray(f),end=new V().fromArray(f,3)
    if(markers[u[6]]) start.applyMatrix4(markers[u[6]])
    if(markers[u[7]]) end.applyMatrix4(markers[u[7]])
    const flags=u[16],dist=f[8]/last
    if(time===undefined||seconds<time||seconds-time>.5||flags&8) {
      const height=.4*Math.sqrt(Math.max(0,f[8]**2-start.distanceToSquared(end)))
      for(let i=0;i<=last;i++) {
        const t=i/last
        p[i].lerpVectors(start,end,t)
        p[i].y=Math.max(0,p[i].y-4*height*t*(1-t))
        if(flags&4) {p[i].copy(start);p[i].y-=i*dist}
        old[i].copy(p[i])
      }
      const span=d.subVectors(start,end).toArray().map(Math.abs)
      axis=span.indexOf(Math.max(...span))
      oldA.copy(start);oldB.copy(end)
      broken=flags&4?last:-1
      step=0
      time=seconds
    }
    const steps=flags&8?0:Math.floor((seconds-time)*1000)
    for(let j=0;j<steps;j++,step++) {
      a.lerpVectors(oldA,start,(j+1)/steps)
      b.lerpVectors(oldB,end,(j+1)/steps)
      const min=Math.min(a.getComponent(axis),b.getComponent(axis)),max=Math.max(a.getComponent(axis),b.getComponent(axis))
      const t=step*f[14]
      for(let k=0;k<3;k++) wind.setComponent(k,noise(t/256,t*1.1/256,256,k)*f[15]*(k===1 ? .5 : 1)+f[17+k])
      dir.copy(wind).normalize()
      for(let i=0;i<=last;i++) {
        next[i].copy(p[i]).addScaledVector(d.subVectors(p[i],old[i]),step<250 ? .975 : f[11])
        next[i].y-=f[10]**2
      }
      for(let i=0;i<last;i++) {
        d.subVectors(p[i+1],p[i])
        next[i].addScaledVector(wind,cross.crossVectors(d,dir).length()*.0001)
        const len=d.length()
        if(i!==broken&&len>dist&&len>0) {
          d.multiplyScalar((len-dist)*f[12]/len)
          next[i].add(d)
          next[i+1].sub(d)
        }
      }
      for(let i=0;i<=last;i++) {
        next[i].y=Math.max(0,next[i].y)
        if(flags&3) {
          const x=next[i].getComponent(axis),limit=T.MathUtils.clamp(x,min,max)
          if((flags&3)===1) p[i].setComponent(axis,p[i].getComponent(axis)+limit-x)
          next[i].setComponent(axis,limit)
        }
      }
      next[0].copy(a)
      if(!(flags&4)) next[last].copy(b)
      if(broken<0&&a.distanceTo(b)>f[13]) broken=u[20]
      const spare=old;old=p;p=next;next=spare
    }
    time+=steps/1000
    oldA.copy(start);oldB.copy(end)
    indices.length=0
    eye.getWorldDirection(dir)
    dir.z*=-1
    for(let i=0;i<=last;i++) {
      const k=2*i
      d.subVectors(p[Math.max(0,i-1)],p[Math.min(last,i+1)]).normalize().cross(dir).multiplyScalar(f[9]/2)
      a.copy(p[i]).add(d).toArray(position.array,k*3)
      b.copy(p[i]).sub(d).toArray(position.array,k*3+3)
      if(i<last&&i!==broken) indices.push(k+3,k+2,k,k+3,k,k+1)
    }
    if(!geometry.index||geometry.index.count!==indices.length) geometry.setIndex(indices)
    position.needsUpdate=true
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
  }
  return {mesh,update}
}
