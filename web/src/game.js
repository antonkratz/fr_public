// Port of the game tick, zone and monster rules from kkriegergame.cpp.
import {Vector3,Box3,Ray} from 'three'
import {initScripts,updateScripts,runZones,rig} from './runtime.js'
const V=Vector3, up=new V(0,1,0), radius=.28
const inside=(b,p,r=0)=>p.x>=b.min.x-r && p.x<=b.max.x+r && p.z>=b.min.z-r && p.z<=b.max.z+r
const key=(x,z)=>Math.floor(x/8)*65536+Math.floor(z/8)
const grids=new WeakMap()
function nearby(list,p) {
  let grid=grids.get(list)
  if(grid===false) return list
  if(!grid) {
    grid=new Map()
    grids.set(list,grid)
    for(const b of list) {
      const x=Math.floor((b.min.x-1)/8),z=Math.floor((b.min.z-1)/8)
      const w=Math.floor((b.max.x+1)/8)-x,h=Math.floor((b.max.z+1)/8)-z
      if((w+1)*(h+1)>4096) {grids.set(list,false);return list}
      for(let i=0;i<=w;i++) for(let j=0;j<=h;j++) {
        const id=(x+i)*65536+z+j
        if(!grid.has(id)) grid.set(id,[])
        grid.get(id).push(b)
      }
    }
  }
  return grid.get(key(p.x,p.z))||[]
}

function slice(b,p,pad) {
  let lo=b.min.y,hi=b.max.y
  if(b.planes) for(const {normal:n,constant:c} of b.planes) {
    const d=n.x*p.x+n.z*p.z+c
    if(Math.abs(n.y)<.00001) {
      if(d < -pad) return null
    } else if(n.y>0) lo=Math.max(lo,-d/n.y)
    else hi=Math.min(hi,-d/n.y)
  }
  return hi+.001>=lo?[lo,hi]:null
}
export function floorAt(scene,p,game,height=game?.eye??1.7) {
  let floor=scene.rooms.length?-Infinity:0
  const step=scene.settings?.f[21]??.55
  // A bent corridor can be split vertically. Join touching slices before
  // checking headroom so an internal cell face cannot block the player.
  if(scene.rooms.length) {
    const ranges=[]
    for(const room of nearby(scene.rooms,p)) {
      if(!inside(room,p,.05)) continue
      const range=slice(room,p,.05)
      if(range) ranges.push(range)
    }
    ranges.sort((a,b)=>a[0]-b[0])
    let bottom=Infinity,top=-Infinity
    for(const [lo,hi] of ranges) {
      if(lo>top+.08) bottom=lo
      top=Math.max(top,hi)
      if(p.y<=top+.05&&p.y-height+step+.01>=bottom) {floor=bottom;break}
    }
  }
  if(!Number.isFinite(floor)) return null
  for(const box of nearby(scene.solids,p)) {
    if(!inside(box,p,radius)||box.min.y>=p.y+.05) continue
    const range=slice(box,p,radius)
    if(!range || range[0]>=p.y+.05) continue
    if(range[1]>p.y-height+step+.01) return null
    floor=Math.max(floor,range[1])
  }
  if(game) for(const {box,disabled} of game.moving) {
    if(disabled||!inside(box,p,radius)||box.min.y>=p.y+.05) continue
    if(box.max.y>p.y-height+step+.01) return null
    floor=Math.max(floor,box.max.y)
  }
  return floor+height
}

function makeEnemy(item) {
  const {u,f}=item.monster
  const size=new V().fromArray(f,20)
  if(!size.lengthSq()) size.set(1,1,1)
  const offset=new V().fromArray(f,23)
  return {item,size,offset,position:new V().setFromMatrixPosition(item.m),velocity:new V(),
    body:rig(item.enemy),life:item.life||30,armor:u[11],yaw:0,stride:0,melee:0,ranged:0,
    state:item.spawnSwitch||item.flags&3?'idle':'spawned',push:new V()}
}
export function createGame(scene,spawn,{projectSpeeds=false}={}) {
  const player=spawn.position.clone()
  const enemies=scene.items.filter(i=>i.enemy).map(makeEnemy)
  // The two monster.collection entries in 3383 are at the editor maximum.
  // Use the corresponding kkrieger.k values without changing saved words.
  for(const e of enemies) {
    const op=e.item.monster,model=op.inputs[0]?.links?.[0]
    const fast=scene.campaign && op.page?.name==='monster.collection' && e.item.speed===16 &&
      (model==='g.robospider'||model==='g.hellbug')
    e.speed=fast&&!projectSpeeds?1:e.item.speed
  }
  // Preserve the calibrated movement of the bundled campaign. Other
  // KKriegerPara graphs supply acceleration and damping per 10 ms tick.
  const movement=scene.campaign?null:scene.settings?.f
  const game={player,enemies,movement,velocity:new V(),yaw:spawn.yaw*Math.PI*2,pitch:0,vy:0,eye:scene.settings?.f[22]||1.7,
    health:100,score:0,reload:0,hurt:0,flash:0,ended:'',checkpoint:spawn,shots:[],effects:[],sounds:[],
    notice:'',noticeTime:0,selected:0,displaySlot:0,modelTime:0,press:'',held:new Set(),time:0,remainder:0,foot:0,stepTime:0}
  initScripts(scene,game)
  game.health=game.values[0]
  if(movement) game.selected=game.displaySlot=Math.max(0,game.values.subarray(8).findIndex(Boolean))
  return game
}
export function direction(game) {
  const h=Math.cos(game.pitch)
  return new V(Math.sin(game.yaw)*h,Math.sin(game.pitch),Math.cos(game.yaw)*h)
}

const point=new V()
function distance(ray,box) {
  if(!ray.intersectBox(box,point)) return Infinity
  if(!box.planes) return point.distanceTo(ray.origin)
  let near=0,far=Infinity
  for(const plane of box.planes) {
    const d=plane.distanceToPoint(ray.origin),s=plane.normal.dot(ray.direction)
    if(Math.abs(s)<1e-8) {if(d<0) return Infinity}
    else if(s>0) near=Math.max(near,-d/s)
    else far=Math.min(far,-d/s)
  }
  return far>=near?near:Infinity
}
function wall(game,scene,ray,limit) {
  // Only scan bins touched by this segment.
  const p=ray.origin.clone()
  for(let t=0;t<limit;t+=.9) {
    ray.at(t,p)
    for(const box of nearby(scene.solids,p)) limit=Math.min(limit,distance(ray,box))
    for(const box of nearby(scene.shotOnly,p)) limit=Math.min(limit,distance(ray,box))
    if(scene.rooms.length && !nearby(scene.rooms,p).some(b=>b.containsPoint(p)) &&
        !nearby(scene.extraRooms,p).some(b=>b.containsPoint(p))) return t
  }
  for(const body of game.moving) if(!body.disabled) limit=Math.min(limit,distance(ray,body.box))
  return limit
}
function sees(game,scene,e) {
  const from=e.position.clone()
  from.y+=1.5
  const dir=game.player.clone().sub(from)
  const d=dir.length()
  return wall(game,scene,new Ray(from,dir.normalize()),d)>=d-.01
}
const damage=(hit,armor)=>hit>armor?hit-armor+Math.floor(armor/4):Math.floor(hit/4)
function hurt(game,hit) {
  game.health=Math.max(0,game.health-damage(hit,game.values[1]))
  game.hurt=.28
  if(hit>4&&game.sounds.length<32) game.sounds.push({id:10,volume:.8})
}

export function fire(game,scene) {
  if(game.reload>0||game.ended) return
  const id=game.selected
  const settings=scene.settings
  const ammo=4+(id>>1)
  if(settings && id!==0) {
    if(!game.values[ammo]) {
      game.reload=.25
      game.notice='Empty · Press 1 for the starting slot'
      game.noticeTime=1.5
      if(game.sounds.length<32) game.sounds.push({id:15,volume:.8})
      return
    }
    game.values[ammo]--
  }
  game.reload=settings?.f[40+id]||.18
  game.flash=.09
  const aim=direction(game)
  const speed=[.25,.2,.1177,0,.1,.25,.1,.25][id]
  samples(game,scene.events[0]?.[id]?.items,game.player)
  if(scene.campaign||speed&&scene.events[0]?.[id]) {
    const velocity=aim.multiplyScalar(speed)
    game.shots.push({position:game.player.clone(),velocity,id,age:0,player:true})
  } else trace(game,scene,new Ray(game.player,aim),id,90)
}

function samples(game,items,position) {
  if(!items) return
  for(const item of items) {
    if(item.children) samples(game,item.children,position)
    if(!item.sample||game.sounds.length>=32) continue
    const {u,f}=item.sample
    if(game.switches[u[0]]!==u[1]||f[2]<=0) continue
    const attenuation=f[6]?1+game.player.distanceTo(position)/f[6]:1
    game.sounds.push({id:u[3],volume:10**(-f[4]/20)/attenuation})
  }
}

function effect(game,items,position,duration) {
  samples(game,items,position)
  if(items?.length) game.effects.push({items,position:position.clone(),duration,age:0})
}

function hitEnemy(game,target,hit) {
  if(!target.life) return
  target.state='active'
  target.life=Math.max(0,target.life-damage(hit,target.armor))
  if(!target.life) {
    target.state='dead'
    game.score++
    if(target.item.kill) game.switches[target.item.kill]++
    effect(game,target.item.death,target.position,1.5)
  }
}

function trace(game,scene,ray,id,limit) {
  let nearest=wall(game,scene,ray,limit),target
  const box=new Box3()
  for(const enemy of game.enemies) {
    if(!enemy.life||enemy.state==='idle'||enemy.position.distanceToSquared(ray.origin)>(limit+6)**2) continue
    const center=enemy.offset.clone().applyAxisAngle(up,enemy.yaw).add(enemy.position)
    const d=distance(ray,box.setFromCenterAndSize(center,enemy.size))
    if(d<nearest) {nearest=d;target=enemy}
  }
  for(const zone of game.zones) {
    if(!zone.disabled && [9,12].includes(zone.item.zone.u[10]>>4) && distance(ray,zone.box)<=nearest+.01)
      zone.hit=true
  }
  if(target) hitEnemy(game,target,scene.settings?.u[32+id]||25)
  if(nearest>=limit) return false
  const event=scene.events[target?3:2]?.[id]
  if(event) {
    const pos=ray.at(nearest,new V())
    effect(game,event.items,pos,event.duration)
    for(const item of event.items.flatMap(i=>i.children||[i])) if(item.splash) {
      const {u,f}=item.splash
      if(f[2]<0) continue
      for(const e of game.enemies) {
        const dist=pos.distanceTo(e.position)
        if(e.state!=='idle'&&dist<f[1]) hitEnemy(game,e,Math.ceil(u[0]*(1-dist/f[1])))
      }
    }
  }
  return true
}

function monsterTick(game,scene) {
  const active=[]
  for(const e of game.enemies) {
    e.push.setScalar(0)
    if(e.state!=='active') continue
    for(const other of active) {
      const d=e.position.distanceToSquared(other.position)
      if(d>=1) continue
      const push=d?e.position.clone().sub(other.position).normalize():new V(1,0,0)
      push.multiplyScalar((1-Math.sqrt(d))*.001)
      e.push.add(push);other.push.sub(push)
    }
    active.push(e)
  }
  let previous=false,machine=false
  for(const e of game.enemies) {
    const {item,position:p}=e,{flags,monster:{f,u}}=item
    if(e.state==='idle' && e.life && game.switches[item.spawnSwitch] &&
        (!(flags&1)||!previous) && (!(flags&2)||machine)) e.state='spawned'
    previous=e.life>0
    if(flags&4) {machine=previous;previous=false}
    if(!e.life || e.state==='idle') continue
    const dx=game.player.x-p.x,dz=game.player.z-p.z,dist=Math.hypot(dx,dz)
    if(dist<item.notice && e.state==='spawned') e.state='inRange'
    if(dist>item.notice*1.5) e.state='spawned'
    if(e.state==='inRange' && sees(game,scene,e)) e.state='active'
    if(e.state!=='active') continue
    e.melee=Math.min(1,e.melee+.01/(f[13]||.65))
    e.ranged=Math.min(1,e.ranged+.01/(f[15]||.65))
    if(e.melee===1 && e.ranged===1) {
      const y=game.player.y-game.eye-p.y
      if(dist*dist+y*y<2.25) {
        if(u[12]||!scene.campaign) {e.melee=0;hurt(game,u[12]||10)}
      } else if(u[14] && (u[27]|0)>=0) {
        e.ranged=0
        if(sees(game,scene,e)) {
          const position=p.clone().add(new V(0,.75,0))
          const velocity=game.player.clone().sub(position).normalize().multiplyScalar(.25)
          samples(game,scene.events[0]?.[u[27]]?.items,position)
          game.shots.push({position,velocity,id:u[27],hit:scene.settings?.u[32+u[27]]||u[14],age:0})
        }
      }
    }
    if(flags&8) continue
    e.yaw=Math.atan2(dx,dz)
    const radius=dist<f[8]?f[19]:f[18]
    const speed=e.speed/1000
    const step=Math.max(-speed,Math.min(speed,dist-radius))/(dist||1)
    e.velocity.multiplyScalar(.9).add(e.push)
    e.velocity.x+=dx*step
    e.velocity.z+=dz*step
    const offset=scene.campaign?0:1
    const q=p.clone()
    q.y+=1.7-offset
    let ground
    for(const axis of ['x','z']) {
      q[axis]+=e.velocity[axis]
      const h=floorAt(scene,q,game,1.2)
      if(h===null) {q[axis]=p[axis];e.velocity[axis]=0}
      else ground=h-1.2
    }
    if(ground!==undefined) {
      e.stride+=Math.hypot(p.x-q.x,p.z-q.z)/([.87,1.255,1.13,.505][u[26]]||1)
      q.y=Math.max(p.y-.08,ground+offset)
      p.copy(q)
    }
  }
  game.effects=game.effects.filter(e=>(e.age+=.01)<e.duration)
  game.shots=game.shots.filter(s=>{
    if(++s.age>400) return false
    const ray=new Ray(s.position,s.velocity.clone().normalize())
    const step=s.velocity.length()
    if(s.player?trace(game,scene,ray,s.id,step):wall(game,scene,ray,step)<step) return false
    s.position.add(s.velocity)
    if(!s.player && s.position.distanceToSquared(game.player)<.55) {hurt(game,s.hit);return false}
    return true
  })
}

function resume(game,scene) {
  game.player.copy(game.checkpoint.position)
  game.yaw=game.checkpoint.yaw*Math.PI*2
  game.pitch=game.vy=0
  game.velocity.set(0,0,0)
  game.health=game.values[0]=game.movement?scene.settings.u[0]:100
  game.values[4]=Math.max(game.movement?scene.settings.u[8]:200,game.values[4])
  game.shots.length=0
  game.effects.length=0
  for(const e of game.enemies) if(e.life>0) Object.assign(e,makeEnemy(e.item))
  game.notice='Resumed at checkpoint '+game.checkpoint.zone
  game.noticeTime=2
}

function step(game,scene,keys) {
  const dt=.01
  game.time+=dt
  for(const k of ['reload','hurt','flash','noticeTime']) game[k]=Math.max(0,game[k]-dt)
  updateScripts(scene,game,dt)
  const p=game.player
  const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
  game.yaw+=axis('ArrowRight','ArrowLeft')*dt*2
  game.pitch=Math.max(-1.52,Math.min(1.52,game.pitch+axis('ArrowUp','ArrowDown')*dt))
  const delta=new V(axis('KeyD','KeyA'),0,axis('KeyW','KeyS'))
  const f=game.movement
  if(f) {
    const grounded=p.y<=(floorAt(scene,p,game)??p.y)+.01
    const friction=1-f[grounded?18:19]
    delta.x*=f[25]
    delta.z*=f[delta.z>=0?26:27]
    delta.applyAxisAngle(up,game.yaw)
    delta.copy(game.velocity.multiplyScalar(friction).add(delta))
    game.vy*=friction
  } else delta.normalize().applyAxisAngle(up,game.yaw).multiplyScalar(dt*(keys.has('ShiftLeft')?11:6))
  for(const k of ['x','z']) {
    const before=p[k]
    p[k]+=delta[k]
    if(floorAt(scene,p,game)===null) {p[k]=before;game.velocity[k]=0}
  }
  const ground=floorAt(scene,p,game)??p.y
  if(keys.has('Space')&&p.y<=ground+.01) game.vy=f?f[28]/dt:7
  game.vy-=f?f[17]/dt:dt*19
  p.y+=dt*game.vy
  if(p.y<=ground) {p.y=ground;game.vy=0}
  if(scene.campaign && delta.lengthSq() && !game.vy && (game.stepTime+=dt)>=.5) {
    game.stepTime-=.5
    game.foot=1-game.foot
    if(game.sounds.length<32) game.sounds.push({id:game.foot,volume:.8})
  }
  if(game.press.startsWith('Digit')) {
    const n=Number(game.press.slice(-1))-1
    if(game.values[8+n]) game.selected=n
  }
  const automatic=!scene.settings || (scene.settings.u[48+game.selected]&1)
  if(game.press==='KeyF'||game.press==='Mouse0'||(automatic&&(keys.has('KeyF')||keys.has('Mouse0')))) fire(game,scene)
  runZones(game,scene,dt)
  // WeaponEvent.Velocity drives the project's draw, walking and holster curves.
  if(game.displaySlot!==game.selected) {
    game.modelTime+=dt*(game.modelTime<.75?6:1)
    if(game.modelTime>=1) {game.displaySlot=game.selected;game.modelTime=0}
  } else if(game.modelTime<.25) game.modelTime=Math.min(.25,game.modelTime+dt)
  else if(game.modelTime>.251||axis('KeyW','KeyS')>0) {
    game.modelTime+=dt*.3
    if(game.modelTime>.75) game.modelTime=axis('KeyW','KeyS')>0?game.modelTime-.5:.25
  }
  monsterTick(game,scene)
  game.press=''
  if(!game.health) {
    if(scene.campaign||scene.spawns.length>1) resume(game,scene)
    else game.ended='Game over'
  }
}

export function tick(game,scene,keys,dt) {
  for(const key of keys) if(!game.held.has(key)) game.press=key
  game.held=new Set(keys)
  game.remainder+=Math.max(0,Math.min(1,dt))
  while(game.remainder>=.01-1e-9 && !game.ended) {
    step(game,scene,keys)
    game.remainder-=.01
  }
}
