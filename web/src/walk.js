// Exec_Scene_Walk (genscene.cpp). The input transform is the destination.
// The body follows the mean of the planted feet. Limb reads their world
// positions through KV_LEG_L0..R3, and the body animation reads KV_LEG_TIMES.
import {Vector3 as V,Matrix4 as M} from 'three'
import {animate,eventVars,spline,srt} from './animation.js'

function init(target,f,count) {
  const feet=[],center=new V(),origin=new V().setFromMatrixPosition(target)
  for(let i=0;i<count;i++) {
    const delta=new V().fromArray(f,13+3*i),to=delta.clone().add(origin)
    center.add(delta)
    feet.push({delta,to,from:to.clone(),elapsed:Infinity})
  }
  center.multiplyScalar(1/count).setY(0)
  for(const foot of feet) foot.delta.sub(center)
  return {feet,last:0,running:0,initial:2*count}
}

function step(mem,target,f,u,curve,vars,dt) {
  const {feet,last,running}=mem,count=feet.length
  const groups=state=>Math.max(1,Math.min(count,u[5+state]))
  const speed=state=>Math.max(1,Math.trunc(f[9+state]*1000))
  const period=state=>Math.min(speed(state),Math.trunc(f[11+state]*1000))
  const center=new V(),body=new M(),x=new V(),y=new V(),z=new V()
  const goal=new V().setFromMatrixPosition(target)
  const dir=target.clone().setPosition(0,0,0)
  z.setFromMatrixColumn(dir,2).setY(0).normalize()
  y.set(0,1,0)
  x.crossVectors(y,z)
  dir.makeBasis(x,y,z)
  x.setScalar(0)
  z.setScalar(0)
  let phase=last,distance=0,best=0,busy=false
  for(const [i,foot] of feet.entries()) {
    const t=Math.min(1,foot.elapsed/speed(running))
    if(i<groups(running)) phase+=t
    const [dx,dy,dz,w]=curve?spline(curve,(t+running)/2):[0,Math.sin(Math.PI*t)*.25,0,t+running]
    const p=foot.pos=foot.from.clone().lerp(foot.to,w-running)
    center.add(p)
    x.addScaledVector(p,foot.delta.x)
    z.addScaledVector(p,foot.delta.z)
    const v=new V(foot.delta.x<0?-dx:dx,dy,foot.delta.z<0?-dz:dz).applyMatrix4(dir).add(p)
    vars[16+i]=[v.x,v.y,v.z,w-running]
    foot.elapsed=Math.min(foot.elapsed,speed(running))+dt
    if(foot.elapsed<speed(running)) busy=true
    else {
      const d=foot.delta.clone().applyMatrix4(dir).add(goal).sub(p).setY(0).length()
      if(d>distance) {distance=d;best=i}
    }
  }
  center.multiplyScalar(1/count)
  const mode=u[0]>>2&3
  if(!mode||!x.lengthSq()) body.copy(target)
  else {
    if(mode===2) {
      x.normalize()
      z.crossVectors(x,y).normalize()
      y.crossVectors(z,x).normalize()
    } else {
      if(mode===1) z.setFromMatrixColumn(target,2)
      z.normalize()
      y.crossVectors(z,x).normalize()
      x.crossVectors(y,z).normalize()
    }
    body.makeBasis(x,y,z)
  }
  body.setPosition(center)
  vars[27]=[((phase/groups(running))%1+running)/2,0,0,0]
  const change=running?distance<f[3]:distance>f[4]
  if(change&&busy) return body
  let next=(last+1)%groups(running)
  if(change) {
    mem.running=1-running
    for(const foot of feet) foot.elapsed=speed(mem.running)
    next=best%groups(mem.running)
  } else if(mem.idle&&!busy) next=best%groups(running)
  const state=mem.running,elapsed=feet[last].elapsed-period(state)
  mem.idle=false
  if(elapsed>=0&&feet[next].elapsed>=speed(state)) {
    if(mem.initial) mem.initial--
    else if(distance<=f[2]) {mem.idle=true;return body}
    if((u[0]&1)&&!mem.initial) next=best%groups(state)
    goal.sub(center).clampLength(0,f[7+state]).add(center)
    for(let i=next;i<count;i+=groups(state)) {
      const foot=feet[i]
      foot.from=foot.pos
      foot.to=foot.delta.clone().setY(0).applyMatrix4(dir).add(goal)
      foot.elapsed=elapsed
    }
    mem.last=next
  }
  return body
}

// Replay just the animated transforms between the event and Walk when
// seeking. A fixed 10 ms tick keeps the gait independent of display speed.
export function poseWalker(node,scene,game,f,u) {
  const count=Math.min(8,u[1])
  if(!count||f.length<13+3*count) return
  const chain=[]
  let parent=node.parent
  while(parent&&!parent.item.event) {chain.unshift(parent);parent=parent.parent}
  const event=parent?.item.event,bps=(scene.bpm||60)/60
  const start=event?event.start/bps:game.time
  const tick=Math.max(0,Math.round((game.time-start)*100))
  const curve=scene.splines?.get(node.item.control.curves?.[0])
  if(!event) {
    if(!node.walk||game.time<node.walk.time||u[0]&256) node.walk=init(node.m,f,count)
    const dt=(game.time-(node.walk.time??game.time))*1000
    node.walk.time=game.time
    node.m.copy(step(node.walk,node.m,f,u,curve,node.vars,dt))
    return
  }
  if(!node.walk||node.walk.tick>tick||u[0]&256) node.walk={tick:-1}
  const state=node.walk,target=new M()
  for(let i=Math.max(state.tick+1,tick-6000);i<=tick;i++) {
    const beat=(start+i*.01)*bps
    const vars=eventVars(event,beat,parent.vars)
    target.copy(parent.m)
    for(const part of chain) {
      const op=part.item.control
      target.multiply(part.item.m)
      const data=animate(op,vars,scene.splines,event.curve)
      if(op.code===0xc0||op.code===0xc3) target.multiply(srt(data))
    }
    target.multiply(node.item.m)
    if(!state.feet) Object.assign(state,init(target,f,count))
    state.vars=[]
    state.body=step(state,target,f,u,curve,state.vars,i?10:0)
    state.tick=i
  }
  node.m.copy(state.body)
  Object.assign(node.vars,state.vars)
}
