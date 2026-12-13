import * as T from 'three'
import {hash} from './bitmap.js'
import {rig,pose} from './runtime.js'

// Effects are attached to event instances. Reuse each model while the
// project runs. Evaluate particles at an absolute age for repeatable seeking.
export function effects(world,level,instance,makeGroups,sync) {
  const buffer=new T.InstancedMesh(new T.IcosahedronGeometry(1),new T.MeshBasicMaterial({
    blending:T.AdditiveBlending,transparent:true,depthWrite:false}),4096)
  buffer.count=0
  buffer.frustumCulled=false
  world.add(buffer)
  const pool=new Map(),v=new T.Vector3(),speed=new T.Vector3(),m=new T.Matrix4()
  const color=new T.Color(),end=new T.Color()
  function particles(items,base,age) {
    for(const item of items) {
      if(!item.emitter) continue
      const {u,f,id}=item.emitter,style=level.systems.get(u[0])
      const life=f[3],rate=f[4],burst=u[2]
      const total=burst+Math.floor(age*rate),max=Math.min(style?.u[1]||512,512)
      const frame=new T.Matrix4().multiplyMatrices(base,item.m)
      for(let i=total-1;i>=Math.max(0,total-max)&&buffer.count<4096;i--) {
        const t=i<burst?age:age-(i-burst+1)/rate
        if(t>=life || life<=0) break
        const rand=k=>hash(i,k,id)*2-1
        v.set(rand(0),rand(1),rand(2))
        if(u[1]&1) v.normalize()
        speed.set(rand(3),rand(4),rand(5))
        if(u[1]&8) speed.copy(v)
        if(u[1]&2) speed.normalize()
        speed.set(f[5]+speed.x*f[13],f[6]+speed.y*f[14],f[7]+speed.z*f[15])
        v.set(v.x*f[9],v.y*f[10],v.z*f[11]).addScaledVector(speed,t)
        v.y-=(style?.f[10]||0)*t*t
        v.applyMatrix4(frame)
        let size=.035
        color.setHex(0xff9c3c)
        if(style) {
          const mid=style.f[8],x=t/life,j=x<mid?0:1,w=j?(x-mid)/(1-mid):x/mid
          size=T.MathUtils.lerp(style.f[5+j],style.f[6+j],w)
          color.setHex(style.u[2+j]&0xffffff).lerp(end.setHex(style.u[3+j]&0xffffff),w)
        }
        buffer.setColorAt(buffer.count,color)
        buffer.setMatrixAt(buffer.count++,m.makeScale(size,size,size).setPosition(v))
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
    if(rotation) model.rotation.copy(rotation)
    model.updateMatrix()
    const vars=[Array(4).fill(age/(duration||1)),Array(4).fill(velocity),Array(4).fill(modulation),
      [0,0,0,0],[1,1,1,0],[0,0,0,0],[0,0,0,0]]
    pose(nodes,level,current,dt,null,vars)
    sync(nodes,groups)
    particles(items,model.matrix,age)
    for(const node of nodes) if(node.visible&&node.item.children)
      particles(node.item.children,new T.Matrix4().multiplyMatrices(model.matrix,node.m),age)
  }
  let current
  const identity=new T.Matrix4()
  return (game,playing,dt)=>{
    current=game
    for(const batch of pool.values()) {
      for(const {model} of batch.models) model.visible=false
      batch.count=0
    }
    buffer.count=0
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
    buffer.instanceMatrix.needsUpdate=true
    if(buffer.instanceColor) buffer.instanceColor.needsUpdate=true
  }
}
