import {Vector3} from 'three'

const up = new Vector3(0,1,0)
const radius = .31, eye = 1.7
const insideXZ = (b,p,r=0) => p.x>=b.min.x-r && p.x<=b.max.x+r && p.z>=b.min.z-r && p.z<=b.max.z+r

// Additive volumes describe navigable space. Subtractive volumes block it.
// Resolve each horizontal axis separately to allow sliding along walls.
export function floorAt(scene,p) {
  let floor = scene.rooms.length ? -Infinity : 0
  for (const room of scene.rooms) {
    if (insideXZ(room,p,.01) && p.y<=room.max.y && p.y>=room.min.y+eye-.6)
      floor = Math.max(floor,room.min.y)
  }
  if (!Number.isFinite(floor)) return null
  for (const box of scene.solids) {
    if (!insideXZ(box,p,radius) || box.min.y>p.y+.1) continue
    if (box.max.y>p.y-eye+.55) return null
    floor = Math.max(floor,box.max.y)
  }
  return floor+eye
}

export function createGame(scene,spawn) {
  const player = spawn.position.clone()
  const enemies = [], pickups = []
  for(const item of scene.items) {
    const position = new Vector3().setFromMatrixPosition(item.m)
    if(item.enemy) enemies.push({item,position,life:item.life||30})
    if(item.pickup) pickups.push({item,position,taken:false})
  }
  return {player,enemies,pickups,yaw:spawn.yaw*Math.PI*2,pitch:0,vy:0,
    health:100,score:0,taken:0,reload:0,hurt:0,flash:0,ended:''}
}
export function direction(game) {
  const h = Math.cos(game.pitch)
  return new Vector3(Math.sin(game.yaw)*h,Math.sin(game.pitch),Math.cos(game.yaw)*h)
}
export function fire(game,scene) {
  if(game.reload>0 || game.ended) return
  game.reload=.18
  game.flash=.09
  const dir = direction(game)
  let target, distance=48
  for(const enemy of game.enemies) {
    if (enemy.life<=0) continue
    const d = enemy.position.clone().sub(game.player)
    d.y += enemy.item.enemy.length>1 ? .65 : 0
    const t = d.dot(dir)
    if(t>0 && t<distance && d.addScaledVector(dir,-t).length()<.92) {
      distance = t
      target = enemy
    }
  }
  if (!target) return
  const p = game.player.clone()
  for(let t=.25;t<distance;t+=.25) {
    p.addScaledVector(dir,.25)
    if(scene.solids.some(b=>b.containsPoint(p))) return
  }
  target.life -= 25
  if(target.life<=0) game.score++
}

export function tick(game,scene,keys,dt) {
  if(game.ended) return
  const p = game.player
  const axis = (a,b)=>Number(keys.has(a))-Number(keys.has(b))
  game.yaw += axis('ArrowRight','ArrowLeft')*dt*2
  game.pitch = Math.max(-1.52,Math.min(1.52,game.pitch+axis('ArrowUp','ArrowDown')*dt))
  const delta = new Vector3(axis('KeyD','KeyA'),0,axis('KeyW','KeyS')).normalize()
    .applyAxisAngle(up,game.yaw).multiplyScalar(dt*(keys.has('ShiftLeft')?11:6))
  for(const k of ['x','z']) {
    const before = p[k]
    p[k] += delta[k]
    if (floorAt(scene,p)===null) p[k]=before
  }
  const ground = floorAt(scene,p) ?? p.y
  if(keys.has('Space') && p.y<=ground+.01) game.vy = 7
  game.vy -= dt*19
  p.y += dt*game.vy
  if(p.y<=ground) { p.y=ground; game.vy=0 }
  for(const k of ['reload','hurt','flash']) game[k] = Math.max(0,game[k]-dt)
  for(const e of game.enemies) {
    if(e.life<=0) continue
    const v = p.clone().sub(e.position)
    if(Math.abs(v.y)>4 || v.length()>Math.min(25,e.item.notice)) continue
    v.y=0
    if(v.length()>1.25) {
      const q = e.position.clone().addScaledVector(v.normalize(),dt*Math.min(3.5,e.item.speed))
      const h = floorAt(scene,q.clone().setY(p.y))
      if (h!==null) { q.y=h-eye+(e.item.enemy.length>1?0:1); e.position.copy(q) }
    } else if(!game.hurt) {
      game.health = Math.max(0,game.health-10)
      game.hurt=.65
    }
  }
  for(const gem of game.pickups) {
    if(!gem.taken && p.distanceTo(gem.position)<1.65) { gem.taken=true; game.taken++ }
  }
  if(keys.has('KeyF')) fire(game,scene)
  if(!game.health) game.ended='Game over'
  else if(game.pickups.length && game.taken===game.pickups.length) game.ended='All beacons collected'
  else if(!game.pickups.length && game.enemies.length && game.score===game.enemies.length) game.ended='Sector clear'
}
