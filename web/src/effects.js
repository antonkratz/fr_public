import * as T from 'three'
import {eventVars} from './animation.js'
import {hash} from './bitmap.js'
import {rig,pose} from './runtime.js'

// Effects are attached to event instances. Reuse each model while the
// project runs. Evaluate particles at an absolute age for repeatable seeking.
export function effects(world,level,instance,makeGroups,sync,material) {
  // A soft camera-facing sprite avoids the solid silhouettes of polygon sparks.
  const pixels=new Uint8Array(32*32*4).fill(255)
  for(let y=0;y<32;y++) for(let x=0;x<32;x++) {
    const r2=((x-15.5)**2+(y-15.5)**2)/256
    pixels[4*(y*32+x)+3]=255*Math.max(0,1-r2)**3
  }
  const map=new T.DataTexture(pixels,32,32)
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  const buffer=new T.InstancedMesh(new T.PlaneGeometry(Math.SQRT2,Math.SQRT2),new T.MeshBasicMaterial({
    map,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false}),4096)
  buffer.count=0
  buffer.frustumCulled=false
  world.add(buffer)
  // PartSystem draws its linked material on each quad.
  // Vertex tint is used only when selected by the material combiner.
  const systems=new Map()
  if(material) for(const [slot,op] of level.systems) {
    if(!op.links[0]) continue
    const mat=material(op.links[0])
    // The containing world reflects Z. Face the camera in Werk space.
    const plane=buffer.geometry.clone().rotateY(Math.PI)
    const batch=new T.InstancedMesh(plane,mat,Math.min(8192,op.u[1]))
    const item=level.items.find(i=>i.system===op)
    if(item&&op.u[11]&1) {
      const basis=new T.Matrix4().extractRotation(item.m).transpose()
      batch.userData.orientation=new T.Quaternion().setFromRotationMatrix(basis)
    }
    batch.frustumCulled=false
    batch.count=0
    world.add(batch)
    systems.set(slot,batch)
  }
  const pool=new Map(),v=new T.Vector3(),speed=new T.Vector3(),m=new T.Matrix4()
  const color=new T.Color(),end=new T.Color()
  const jitter=new T.Vector3(),origin=new T.Vector3(),scale=new T.Vector3(),facing=new T.Quaternion()
  function sample(out,i,id,k,normalize) {
    do {
      out.set(hash(i,k++,id)*2-1,hash(i,k++,id)*2-1,hash(i,k++,id)*2-1)
    } while(out.lengthSq()>1)
    if(normalize) out.normalize()
  }
  function particles(items,base,age) {
    for(const item of items) {
      if(!item.emitter) continue
      const {u,f,id}=item.emitter,style=level.systems.get(u[0])
      const life=f[3],rate=f[4],burst=u[2]
      if(rate<=0||age<=0) continue
      // Exec_Effect_PartEmitter consumes the burst budget at the emission rate.
      const batch=systems.get(u[0])||buffer
      const total=Math.min(burst||Infinity,Math.floor(age*rate)),max=Math.min(style?.u[1]||512,batch.instanceMatrix.count)
      const frame=new T.Matrix4().multiplyMatrices(base,item.m)
      origin.setFromMatrixPosition(frame)
      for(let i=total-1;i>=Math.max(0,total-max)&&batch.count<batch.instanceMatrix.count;i--) {
        const t=age-(i+1)/rate
        if(t>=life || life<=0) break
        sample(v,i,id,0,u[1]&1)
        sample(jitter,i,id,128,u[1]&2)
        speed.fromArray(f,5).applyMatrix4(frame).sub(origin)
        if(u[1]&8) speed.multiply(v)
        speed.add(jitter.multiply(scale.fromArray(f,13)))
        v.multiply(scale.fromArray(f,9)).add(origin).addScaledVector(speed,t)
        // PartSystem integrates gravity in millisecond steps.
        const ms=t*1000
        v.y-=(style?.f[10]||0)*ms*(ms+1)/(2*31623)
        let size=.035
        color.setHex(0xff9c3c)
        if(style) {
          const mid=(1022*style.f[8]+1)/1024,x=t/life,j=x<mid?0:1,w=j?(x-mid)/(1-mid):x/mid
          size=T.MathUtils.lerp(style.f[5+j],style.f[6+j],w)
          const space=material?.byteColor?T.LinearSRGBColorSpace:T.SRGBColorSpace
          color.setHex(style.u[2+j]&0xffffff,space).lerp(end.setHex(style.u[3+j]&0xffffff,space),w)
          const fade=(1022*style.f[9]+1)/1024
          color.multiplyScalar(Math.min(1,x/fade,(1-x)/fade))
        }
        if(batch===buffer||batch.material.userData.vertexMode===4) batch.setColorAt(batch.count,color)
        batch.setMatrixAt(batch.count++,m.compose(v,batch.userData.orientation||facing,scale.setScalar(size)))
      }
    }
  }
  function show(items,age,duration,position,rotation,dt,velocity=1,modulation=0) {
    if(!items) return
    if(!pool.has(items)) pool.set(items,{models:[],count:0})
    const batch=pool.get(items)
    const i=batch.count++
    if(!batch.models[i]) {
      const model=instance(items),nodes=rig(items),groups=makeGroups(nodes,model)
      batch.models.push({model,nodes,groups})
      world.add(model)
    }
    const {model,nodes,groups}=batch.models[i]
    model.visible=true
    model.position.copy(position)
    if(rotation) {
      model.rotation.copy(rotation)
      // Frame the first-person model in camera space, including its attached effects.
      model.translateZ(-.085)
      model.translateY(-.012)
    }
    model.updateMatrix()
    const vars=eventVars({start:0,stop:duration,interval:[0,1],velocity,modulation,select:0,
      srt:[1,1,1,0,0,0,0,0,0],color:0xffffffff},age)
    pose(nodes,level,current,dt,null,vars)
    sync(nodes,groups)
    particles(items,model.matrix,age)
    for(const node of nodes) if(node.visible&&node.item.children)
      particles(node.item.children,new T.Matrix4().multiplyMatrices(model.matrix,node.m),age)
  }
  let current
  const identity=new T.Matrix4()
  return (game,playing,dt,camera)=>{
    // The parent world mirrors Z.
    const {x,y,z,w}=camera.quaternion
    facing.set(-x,-y,z,w)
    current=game
    for(const batch of pool.values()) {
      for(const {model} of batch.models) model.visible=false
      batch.count=0
    }
    buffer.count=0
    for(const batch of systems.values()) batch.count=0
    particles(level.items,identity,game.time)
    for(const node of game.nodes) if(node.visible&&node.item.children)
      particles(node.item.children,node.m,game.time)
    if(playing) {
      const item=level.events[1]?.[game.displaySlot]
      if(item) {
        const rot=new T.Euler(-game.pitch,game.yaw,0,'YXZ')
        const duration=level.settings?.f[40+game.displaySlot]||.25
        const recoil=game.reload?Math.max(0,1-game.reload/duration):0
        show(item.items,duration-game.reload,duration,game.player,rot,dt,game.modelTime,recoil)
      }
      for(const shot of game.shots) {
        const event=level.events[0]?.[shot.id]
        if(event) show(event.items,shot.age*.01,event.duration,shot.position,null,dt)
      }
      for(const event of game.effects) show(event.items,event.age,event.duration,event.position,null,dt)
    }
    for(const batch of systems.values()) {
      batch.instanceMatrix.needsUpdate=true
      if(batch.instanceColor) batch.instanceColor.needsUpdate=true
    }
    buffer.instanceMatrix.needsUpdate=true
    if(buffer.instanceColor) buffer.instanceColor.needsUpdate=true
  }
}
