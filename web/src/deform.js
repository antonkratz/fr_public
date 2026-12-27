// GenMinMesh uses a base pose per bone and evaluates the pose at KV_TIME.
// Keep source positions immutable so that seeking works in both directions.
import * as T from 'three'
import {werkRandom} from './bitmap.js'
const V=T.Vector3,M=T.Matrix4,tau=2*Math.PI
const point=(a,i)=>new V().fromBufferAttribute(a,i)

export function boneChain(items,op,box) {
  const {u,f}=op
  const a=u[7]&1?new V(0,0,box.min.z):new V().fromArray(f)
  const b=u[7]&1?new V(0,0,box.max.z):new V().fromArray(f,3)
  const count=Math.min(4096,Math.max(2,u[6]))
  const axis=b.clone().sub(a)
  axis.multiplyScalar((count-1)/(axis.lengthSq()||1))
  const base=Array.from({length:count},(_,i)=>new V().lerpVectors(a,b,i/(count-1)))
  return items.map(item=>{
    if(!item.geo) return item
    const geo=item.geo.clone().applyMatrix4(item.m),p=geo.attributes.position
    const joints=new Uint16Array(p.count*4),weights=new Float32Array(p.count*4)
    for(let i=0;i<p.count;i++) {
      const s=Math.min(count-1,Math.max(0,Math.floor(point(p,i).sub(a).dot(axis)*1024)/1024))
      const j=Math.floor(s),t=s-j,t2=t*t,t3=t*t2
      joints.set([Math.max(0,j-1),j,Math.min(count-1,j+1),Math.min(count-1,j+2)],4*i)
      weights.set([-.5*t3+t2-.5*t,1.5*t3-2.5*t2+1,-1.5*t3+2*t2+.5*t,.5*t3-.5*t2],4*i)
    }
    return {...item,m:new M(),geo,bones:{joints,weights,base}}
  })
}

export function boneTrain(item,path,{f,u}) {
  if(!item.bones||!path) return item
  const {base,joints,weights}=item.bones,p=item.geo.attributes.position
  const v=new V(),sum=new V()
  return {...item,deform(time,out) {
    const matrices=base.map((pos,i)=>{
      const fraction=i/(base.length-1),t=f[0]*fraction+f[2]
      const {matrix}=path([time+t,time*t,fraction][u[1]&3]??time,time)
      return matrix.multiply(new M().makeTranslation(-pos.x,-pos.y,-pos.z))
    })
    for(let i=0;i<p.count;i++) {
      sum.setScalar(0)
      for(let k=i*4;k<i*4+4;k++) if(weights[k])
        sum.addScaledVector(v.fromBufferAttribute(p,i).applyMatrix4(matrices[joints[k]]),weights[k])
      sum.toArray(out.array,3*i)
    }
  }}
}

// MinMesh_Explode. Extrude the source triangles and store each fragment
// relative to its centre. Kinetic splines translate and spin independently.
export function explode(items,{f,u},map) {
  const draw=werkRandom(1),random=()=>(draw()&0x3fffffff)/0x40000000
  const center=new V().fromArray(f)
  const towards=new V().fromArray(f,16).sub(center),axis=u[15]&4
  const jitter=()=>new V(random()*2-1,random()*2-1,random()*2-1)
  return items.map(item=>{
    if(!item.geo) return item
    const source=item.geo.clone().applyMatrix4(item.m),idx=source.index.array
    if(idx.length>65535*3) throw Error('Explode face limit')
    const {position:p,normal,uv}=source.attributes
    // Each triangle has two caps and three independent side quads.
    // Welding their normals makes even a flat letter face look rounded.
    const geo=new T.BufferGeometry(),pos=new Float32Array(idx.length*18),tex=new Float32Array(idx.length*12)
    const faces=[],parts=[]
    for(let i=0;i<idx.length;i+=3) {
      const vertices=[0,1,2].map(j=>point(p,idx[i+j]))
      const origin=vertices.reduce((v,x)=>v.add(x),new V()).divideScalar(3)
      const n=T.Triangle.getNormal(...vertices,new V()),delta=origin.clone().sub(center)
      const velocity=delta.clone().multiplyScalar(f[5]).addScaledVector(n,f[4]).addScaledVector(jitter(),f[7])
      const k=i*6
      let x=0,y=0
      for(let j=0;j<3;j++) {
        const v=vertices[j].sub(origin)
        v.toArray(pos,(k+j)*3)
        v.multiplyScalar(1-f[19]).addScaledVector(point(normal,idx[i+j]),-f[3]).toArray(pos,(k+j+3)*3)
        x+=tex[(k+j)*2]=tex[(k+j+3)*2]=uv.getX(idx[i+j])
        y+=tex[(k+j)*2+1]=tex[(k+j+3)*2+1]=uv.getY(idx[i+j])
      }
      faces.push(k,k+1,k+2,k+5,k+4,k+3)
      for(let j=0;j<3;j++) {
        const a=k+j,b=k+(j+1)%3,side=k+6+j*4
        let dest=side
        for(const src of [a,b,a+3,b+3]) {
          pos.copyWithin(3*dest,3*src,3*src+3)
          tex.copyWithin(2*dest,2*src,2*src+2)
          dest++
        }
        faces.push(side+2,side+3,side+1,side+2,side+1,side)
      }
      let delay=f[11]*delta.lengthSq()**f[12]
      if(map) {
        const value=map[((Math.floor(y*64/3)&63)*64+(Math.floor(x*64/3)&63))*4+2]/255
        delay=value?f[11]*(1-value)**f[12]:9999
      } else if(u[15]&1&&towards.lengthSq()) {
        const dist=delta.dot(towards)/towards.lengthSq()
        const r=delta.addScaledVector(towards,-dist).length()
        delay=dist+f[11]*Math.max(0,r-f[12])-Math.sqrt(Math.max(0,f[12]**2-r*r))/towards.length()
      }
      delay+=f[14]+random()*f[13]
      const rotation=jitter()
      if(axis) rotation.normalize()
      else rotation.multiply(new V().fromArray(f,8))
      parts.push({origin,velocity,delay,rotation,spinRate:axis?(random()*2-1)*f[20]:0})
    }
    geo.setIndex(faces)
    geo.setAttribute('uv',new T.BufferAttribute(tex,2))
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(pos.length),3))
    const spin=new M(),euler=new T.Euler(),v=new V(),offset=new V()
    function deform(time,out) {
      let index=0
      for(const {origin,velocity,rotation:r,delay,spinRate} of parts) {
        const t=Math.max(0,time-delay),angle=t*tau
        if(axis) spin.makeRotationAxis(r,spinRate*angle)
        else spin.makeRotationFromEuler(euler.set(r.x*angle,r.y*angle,r.z*angle,'ZYX'))
        offset.copy(origin).addScaledVector(velocity,t)
        offset.y+=f[6]*t*t
        spin.setPosition(offset)
        for(let j=0;j<18;j++,index+=3) v.fromArray(pos,index).applyMatrix4(spin).toArray(out.array,index)
      }
    }
    deform(0,geo.attributes.position)
    geo.computeVertexNormals()
    return {geo,m:new M(),deform,material:item.material,pass:item.pass,shadow:item.shadow}
  })
}

// Exec_Effect_Water uses the spline keys as timed impulses, indexed by
// squared grid distance into a 1024-sample wave table.
export function water(doc,op,source) {
  if(!source?.blob||source.blob<64) return []
  const {f,u}=op,n=1<<Math.min(8,u[5]),size=n-1
  const keys=new Float32Array(doc.buffer,source.blobOffset,source.blob>>>2)
  const geo=new T.PlaneGeometry(f[0],f[0],size,size).rotateX(-Math.PI/2)
  const uv=geo.attributes.uv
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*f[2],(1-uv.getY(i))*f[2])
  const wave=new Float32Array(1024)
  return [{geo,m:new M(),material:op.links[0],deform(time,out) {
    for(let i=0;i<n*n;i++) out.setY(i,0)
    for(let k=17;k+7<keys.length;k+=9) {
      const age=time-keys[k]
      if(age<0||keys[k+6]**-age<=.0001) continue
      for(let j=0;j<1024;j++) {
        const g=j/64*keys[k+5],a=age*f[3]*32-g*keys[k+4]
        wave[j]=a<0?0:Math.sin(a*3.14)*f[4]*keys[k+7]/(keys[k+6]**a*20**g)
      }
      const x=size*(.5+keys[k+1]*f[1]),z=size*(.5+keys[k+3]*f[1])
      for(let i=0;i<n*n;i++) {
        const d=Math.min(1022,((i%n-x)**2+(Math.floor(i/n)-z)**2)*512/(n*n)),j=Math.floor(d)
        out.setY(i,out.getY(i)-f[0]*T.MathUtils.lerp(wave[j],wave[j+1],d-j))
      }
    }
  }}]
}
