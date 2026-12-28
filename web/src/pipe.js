// Init_Misc_PipeSpline and MinMesh_Pipe. Transport the cross section
// along each segment, leaving room for a circular elbow at each joint.
import {Matrix4 as M,Quaternion as Q,Vector3 as V} from 'three'

export function pipeSegments(doc,op) {
  if(!op?.blob||op.blob<64) return []
  const count=new DataView(doc.buffer).getUint32(op.blobOffset,true)
  if(count*32+64>op.blob) throw Error('Invalid PipeSpline at #'+op.id)
  const f=new Float32Array(doc.buffer,op.blobOffset,op.blob>>>2)
  let p=new V().fromArray(f,4),radius=0,forward=new V(0,0,1)
  const q=new Q().setFromAxisAngle(forward,f[7]*2*Math.PI),segments=[]
  for(let i=0;i<count;i++) {
    const k=16+i*8,end=new V().fromArray(f,k),d=end.clone().sub(p).normalize()
    q.premultiply(new Q().setFromUnitVectors(forward,d))
    const a=p.clone().addScaledVector(d,radius)
    if(radius>0&&segments.length) {
      const last=segments.at(-1),axis=forward.clone().cross(d).normalize()
      const angle=forward.angleTo(d)
      if(axis.lengthSq()&&angle<Math.PI) {
        const center=p.clone().addScaledVector(d.clone().sub(forward),radius/(1+forward.dot(d)))
        const arm=last.end.clone().sub(center),rotation=last.rotation
        segments.push({bend:true,length:radius*angle,at(t){
          const spin=new Q().setFromAxisAngle(axis,t*angle)
          return new M().makeRotationFromQuaternion(spin.clone().multiply(rotation))
            .setPosition(arm.clone().applyQuaternion(spin).add(center))
        }})
      }
    }
    radius=f[k+3]
    const b=end.clone().addScaledVector(d,-radius),rotation=q.clone()
    segments.push({end:b,rotation,length:a.distanceTo(b),at(t){
      return new M().makeRotationFromQuaternion(rotation).setPosition(new V().lerpVectors(a,b,t))
    }})
    p=end
    forward=d
  }
  return segments
}

export function makePipe(segments,meshes,boxes,{f,u}) {
  const result=[],v=new V(),flags=u[0]
  let offset=0,vertices=0
  for(const segment of segments) {
    const {bend,length,at}=segment,slot=bend&&meshes[1]?.length?1:0
    const box=boxes[slot],depth=box.max.z-box.min.z
    const copies=!bend&&(flags&4)?Math.min(64,Math.max(1,Math.round(length/f[3]))):1
    for(let j=0;j<copies;j++) for(const item of meshes[slot]) if(item.geo) {
      vertices+=item.geo.attributes.position.count
      if(vertices>2000000) throw Error('Pipe vertex limit')
      const geo=item.geo.clone().applyMatrix4(item.m),{position:p,uv}=geo.attributes
      const transforms=new Map()
      for(let i=0;i<p.count;i++) {
        v.fromBufferAttribute(p,i)
        const t=((v.z-box.min.z)/(depth||1)+j)/copies
        if(!transforms.has(t)) transforms.set(t,at(t))
        v.setZ(0).applyMatrix4(transforms.get(t)).toArray(p.array,3*i)
        if((flags&1)&&(!bend||flags&16)) uv.setY(i,offset+t*length*f[1])
      }
      geo.computeVertexNormals()
      geo.boundingBox=geo.boundingSphere=null
      result.push({...item,geo,m:new M()})
    }
    if(flags&8&&(!bend||flags&16)) offset+=length*f[1]
    if(!bend&&meshes[2]) for(const t of [0,1]) for(const item of meshes[2])
      result.push({...item,m:at(t).multiply(item.m)})
  }
  return result
}
