// Runtime instances are separate from the shared Werk graph. A repeated
// scene can have independent switch timers, transforms and collection state.
import {Matrix4,Vector3,Quaternion} from 'three'
import {animate,srt,delay,eventVars,spline} from './animation.js'
import {hash} from './bitmap.js'

const V=Vector3,M=Matrix4

// KKriegerGame positions zone events at the bottom center of the world box.
export function zoneOrigin(box,target) {
  return box.getCenter(target).setY(box.min.y)
}

const feet=[
  [[-.5,.125,0],[.5,.125,0],[0,.205,.75]],
  [[-1.125,0,0],[1.125,0,0],[-.625,0,0],[.625,0,0],[-1,0,-.125],[1,0,-.125]],
  [[-.6,.25,.5],[.6,.25,.5],[-.45,.03,-.86],[.45,.03,-.875]],
  [[-.8,.125,0],[.8,.125,0]]
]

// Solve both links in the bend plane (Exec_Scene_Limb).
function limb(m,f,index) {
  const hip=new V().setFromMatrixPosition(m)
  const foot=new V().fromArray(f)
  const dir=new V().fromArray(f,3)
  if(new Uint32Array(f.buffer,f.byteOffset)[8]&2) foot.applyMatrix4(m)
  const axis=hip.clone().sub(foot)
  const length=Math.max(.0001,axis.length()),a=f[6],b=f[7]
  axis.normalize()
  const normal=dir.cross(axis).normalize()
  const t=(length*length+a*a-b*b)/(2*length)
  const lift=Math.sqrt(Math.max(0,a*a-t*t))
  const bend=new V().crossVectors(axis,normal).multiplyScalar(lift)
  const y=axis.multiplyScalar(index?length-t:t).addScaledVector(bend,index?-1:1).normalize()
  return m.makeBasis(new V().crossVectors(y,normal),y,normal).setPosition(index?foot:hip)
}

function walk(enemy,scene) {
  const op=enemy.item.monster,style=op.u[26]
  const vars=[]
  const t=enemy.stride%1
  vars[27]=[t,0,0,0]
  vars[4]=[(enemy.melee+.5)%1,(enemy.ranged+.5)%1,enemy.life/Math.max(1,op.u[10]),0]
  const curve=scene.splines?.get(op.curves?.[0])
  const legs=feet[style]||feet[0]
  for(let i=0;i<legs.length;i++) {
    const phase=(t+i/legs.length)%1
    const step=curve?spline(curve,phase):null
    const v=new V(...legs[i])
    v.y+=Math.max(0,step?.[1]??Math.sin(phase*Math.PI*2)*.22)
    v.z+=step?.[2]??Math.cos(phase*Math.PI*2)*.18
    vars[16+i]=[...v.toArray(),1]
  }
  return vars
}

export function rig(items) {
  const nodes=[]
  function add(items,parent) {
    for(const item of items) if(item.control||item.portal) {
      const node={item,parent,m:new M(),visible:true,phase:0,t:0}
      nodes.push(node)
      if(item.children) add(item.children,node)
    }
  }
  add(items,null)
  return nodes
}

function applyState(game,op) {
  const [sw,val,cond,key,value]=op.u
  const keys=['','Space','Enter','Escape','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
  if(sw && game.switches[key]===value && (!cond||game.press===keys[cond])) {
    game.switches[sw]=val
    if(cond) game.press=''
  }
}

export function pose(nodes,scene,game,dt,enemy=null,event=null) {
  const vars=event|| (enemy?walk(enemy,scene):[[game.time,game.time,game.time,game.time]])
  const beat=game.time*(scene.bpm||60)/60
  for(const node of nodes) {
    const {item,parent,m}=node,op=item.control||item.portal
    node.visible=!parent||parent.visible
    if(!node.visible) continue
    m.copy(item.m)
    if(parent) m.premultiply(parent.m)
    const v=(parent?.vars||vars).slice()
    node.vars=v
    if(item.delay) node.amount=delay(node,item.delay,game.switches,v,dt)
    const u=op.u, f=animate(op,v,scene.splines,parent?.curve)
    switch(op.code) {
      case 5: case 6: {
        const event=scene.timeline?.find(e=>(e.name===op.name||e.index===op.id)&&beat>=e.start&&beat<e.stop)
        node.visible=!!event
        if(event) { node.vars=eventVars(event,beat); node.curve=event.curve }
        break
      }
      case 7: {
        const high=(f[0]>f[1])!==!!(u[4]&1)
        if(high && (!node.high || ((u[4]&2) && beat>=node.start+f[2]))) node.start=beat
        node.high=high
        node.visible=beat<node.start+f[3]
        if(node.visible) {
          const e={start:node.start,stop:node.start+f[3],interval:[0,1],velocity:f[5],
            modulation:f[6],select:u[7],srt:f.slice(8,17),color:u[17]}
          node.vars=eventVars(e,beat)
          if(u[4]&4) node.vars[6]=[...new V().setFromMatrixPosition(m).toArray(),1]
        }
        break
      }
      case 9: node.visible=(game.switches[u[0]]===u[1])===(item.index===0); break
      case 10: {
        let match=(u[2]&32)?game.switches[u[0]]>=u[1]:game.switches[u[0]]===u[1]
        if(u[2]&16) match=!match
        const dest=u[2]&15
        if(dest<4) v[dest]=Array(4).fill(+match)
        else if(dest===4) game.switches[u[3]]=+match
        else if(match) game.switches[u[3]]=6-dest
        break
      }
      case 11: applyState(game,op);break
      case 14:
        if(game.press==='ArrowUp' && u[2]&1) game.switches[u[0]]--
        if(game.press==='ArrowDown' && u[2]&1) game.switches[u[0]]++
        game.switches[u[0]]=(game.switches[u[0]]+u[1])%(u[1]||1)
        break
      case 0xc0: case 0xc3: case 0xc6: m.multiply(srt(f));break
      case 0xc5: {
        const a=[1,1,1,0,0,0,0,0,0],r=k=>hash(item.index,k,u[2])*2-1
        for(let k=0;k<3;k++) {
          a[3+k]=r(k)*f[6+k]+game.time*f[9+k]*f[12]
          a[6+k]=r(k+3)*f[3+k]+item.index*f[13+k]
        }
        m.multiply(srt(a))
        break
      }
      case 0xc7: limb(m,f,item.index);break
      case 0xc9: {
        const dir=new V().fromArray(f).normalize()
        if(dir.lengthSq() && u[3]<3) {
          const axis=new V().setFromMatrixColumn(m,u[3]).normalize()
          const p=new V().setFromMatrixPosition(m)
          m.premultiply(new M().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(axis,dir))).setPosition(p)
        }
        break
      }
      case 516: {
        const target=game.switches[u[0]]?1:0
        const step=f[4]>0?dt/f[4]:1
        node.phase+=Math.max(-step,Math.min(step,target-node.phase))
        const offset=new V().fromArray(f,1).multiplyScalar(node.phase)
        m.multiply(new M().makeTranslation(offset.x,offset.y,offset.z))
        break
      }
      case 0xcd: node.aperture=f[7]; break
    }
  }
}

export function initScripts(scene,game) {
  game.nodes=rig(scene.items)
  game.zones=[]
  game.moving=[]
  game.switches=new Int32Array(256)
  game.switches[0]=1
  game.switches[32+game.checkpoint.zone]=1
  game.values=new Int32Array(16)
  game.limits=new Int32Array(16).fill(1)
  game.values[0]=100
  game.limits.set([100,100,100,8,500,200,100,1000])
  if(scene.settings) {
    const {u}=scene.settings
    for(let i=0;i<8;i++) {game.values[i]=u[2*i]; game.limits[i]=u[2*i+1]}
    for(let i=0;i<8;i++) game.values[8+i]=(u[16]>>i)&1
  }
  function inspect(items,parent) {
    for(const item of items) {
      if(!item.zone && !(parent && item.box && item.mode&1)) continue
      const record={item,parent,box:item.box.clone().applyMatrix4(item.m),inside:false,cooldown:0}
      if(item.zone) {
        record.nodes=rig(item.visual||[])
        game.zones.push(record)
      } else game.moving.push(record)
    }
  }
  inspect(scene.items,null)
  for(const node of game.nodes) inspect(node.item.children||[],node)
  updateScripts(scene,game,0)
}

export function updateScripts(scene,game,dt) {
  pose(game.nodes,scene,game,dt)
  for(const list of [game.moving,game.zones]) for(const rec of list) {
    if(!rec.parent) continue
    const {item,box,parent}=rec
    rec.disabled=!parent.visible
    const previous=box.max.y
    box.copy(item.box).applyMatrix4(new M().multiplyMatrices(parent.m,item.m))
    if(rec.ready && (item.physics||parent.item.control?.code===516) && Math.abs(game.player.y-game.eye-previous)<.04 &&
      game.player.x>=box.min.x && game.player.x<=box.max.x &&
      game.player.z>=box.min.z && game.player.z<=box.max.z)
      game.player.y+=box.max.y-previous
    rec.ready=true
  }
}

export function runZones(game,scene,dt) {
  const sw=game.switches,values=game.values,p=game.player
  values[0]=game.health
  for(const z of game.zones) {
    const {box:b,item}=z, [code,condition,value,output]=item.zone.u.subarray(10)
    const when=code>>4, action=code&15, slot=output&15
    z.cooldown=Math.max(0,z.cooldown-dt)
    const inside=!z.disabled && p.x>=b.min.x-.25 && p.x<=b.max.x+.25 &&
      p.z>=b.min.z-.25&&p.z<=b.max.z+.25 && p.y>=b.min.y && p.y-game.eye<=b.max.y
    const enter=inside&&!z.inside, leave=!inside&&z.inside
    const hit=z.hit&&!z.disabled
    z.inside=inside; z.hit=false
    if(!sw[condition] || z.disabled) continue
    let active=false
    if(when>=3&&when<=7) {
      active=inside&&!z.cooldown
      if(active) z.cooldown=[Infinity,10,30,60,300][when-3]
    } else {
      active=[false,enter,leave,false,false,false,false,false,inside&&game.press==='KeyE',
        hit,true,inside,hit||enter][when]
    }
    if(action===4) sw[output]=+active
    if(!active) continue
    switch(action) {
      case 1: sw[output]=1; break
      case 2: sw[output]=0; break
      case 3: sw[output]=+!sw[output]; break
      case 5: values[slot]=value; break
      case 6: values[slot]=Math.max(values[slot],value);break
      case 7: values[slot]=Math.min(values[slot],value);break
      case 8:
        values[slot]=Math.min(game.limits[slot],values[slot]+value)
        if(slot>=8) game.selected=slot-8
        game.notice=['Health','Armor','Alpha','Beta'][slot]|| (slot>=8?'New equipment':'Ammo')
        game.noticeTime=1.4
        break
      case 9: values[slot]=Math.max(0,values[slot]-value);break
      case 10: game.vy+=value*.1;break
      case 11: sw[32+(value&15)]=1;break
    }
  }
  game.health=values[0]
  for(const s of scene.spawns) if(s.zone>game.checkpoint.zone && sw[32+s.zone]) {
    game.checkpoint=s
    game.notice='Checkpoint '+s.zone
    game.noticeTime=2
  }
  if(scene.win && sw[scene.win.u[0]]===scene.win.u[1]) {
    for(let op=scene.win.inputs[0];op?.code===11;op=op.inputs[0]) applyState(game,op)
  }
  if(sw[1]===4) game.ended='Level complete'
}
