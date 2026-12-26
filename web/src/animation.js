// WerkOp::ConnectAnim, KEnvironment::Execute and KSplineChannel::Eval.
import {Matrix4,Vector3,Euler} from 'three'
const tau=2*Math.PI
const four=x=>[x,x,x,x]
const zero=four(0)
const fract=x=>x-Math.floor(x)
const plan=new WeakMap()

export function srt(f,i=0) {
  const e=new Euler(f[i+3]*tau,f[i+4]*tau,f[i+5]*tau,'ZYX')
  return new Matrix4().makeRotationFromEuler(e)
    .scale(new Vector3().fromArray(f,i)).setPosition(new Vector3().fromArray(f,i+6))
}

export function spline(curve,time) {
  if(!curve) return zero
  return zero.map((_,i)=>{
    const keys=curve.keys[i]
    if(!keys?.length) return 0
    if(time<=keys[0][0]) return keys[0][1]
    const j=keys.findIndex(k=>k[0]>time)
    if(j<0) return keys.at(-1)[1]
    const [x,a]=keys[j-1],[y,b]=keys[j],t=(time-x)/(y-x),d=b-a
    if(curve.interpolation===2) return a
    if(curve.interpolation===1) return a+t*d
    const before=keys[j-2],after=keys[j+1]
    const m=before?(y-x)*(b-before[1])/(y-before[0]):d
    const n=after?(y-x)*(after[1]-a)/(after[0]-x):d
    return (((m+n-2*d)*t+3*d-2*m-n)*t+m)*t+a
  })
}

function instructions(op) {
  if(plan.has(op)) return plan.get(op)
  const rows=new Map(),nodes=[]
  for(const a of [...op.program].sort((a,b)=>a.y-b.y||a.x-b.x)) {
    if(!rows.has(a.y)) rows.set(a.y,[])
    const deps=(rows.get(a.y-1)||[]).filter(b=>b.x+b.width>a.x&&a.x+a.width>b.x)
    rows.get(a.y).push({...a,index:nodes.length})
    nodes.push({...a,inputs:deps.map(b=>b.index)})
  }
  plan.set(op,nodes)
  return nodes
}

function ease(t,[a,b]) {
  a=Math.min(.5,a); b=1-Math.min(.5,b)
  const extra=Math.max(0,.1-b+a)*.5
  a-=extra; b+=extra
  t=Math.min(1,Math.max(0,t))
  if(t<a) return (t*t/a-a)/2/(b-a)
  if(t>b) return 1+((1-b)-(1-t)**2/(1-b))/2/(b-a)
  return (t-a)/(b-a)
}

const binary=[(a,b)=>a+b,(a,b)=>a-b,(a,b)=>a*b,(a,b)=>b?a/b:0,(a,b)=>b?a%b:0]

export function animate(op,vars,curves,eventCurve) {
  if(!op.program?.length) return op.f
  const f=op.f.slice(),u=new Uint32Array(f.buffer),out=[]
  for(const {byte:c,param:p,inputs,auto,value} of instructions(op)) {
    const a=out[inputs[0]]||zero,b=out[inputs[1]]||zero
    let v=a
    if(c===2) v=vars[p]||zero
    else if(c===3) v=four(op.f[p])
    else if(c>=4 && c<=6) v=zero.map((_,i)=>i<c-2?op.f[p+i]:0)
    else if(c>=7 && c<=10) v=four(a[c-7])
    else if(c>=11 && c<=15) v=a.map((x,i)=>binary[c-11](x,b[i]))
    else if(c===16) v=a.map(x=>1-x)
    else if(c===17) v=a.map(x=>-x)
    else if(c===18) v=four(Math.sin(tau*a[0]))
    else if(c===19) v=four(Math.cos(tau*a[0]))
    else if(c===20) v=four(+(fract(a[0])<.5))
    else if(c===21) v=four(fract(a[0]))
    else if(c===22) v=value
    else if(c===23) v=zero.map((_,i)=>((value>>>(8*i))&255)/255)
    else if(c===24) v=four(value[0])
    else if(c===25||c===26) v=spline(curves?.get(c===25?value:eventCurve),a[0])
    else if(c===27) v=zero.map((_,i)=>a.reduce((sum,x,j)=>sum+x*(vars[28+j]?.[i]??+(i===j)),0))
    else if(c===28) v=four(fract(Math.sin(Math.floor(fract(a[0])*65536))*43758.5453))
    else if(c===29) v=a.map(x=>ease(x,value))
    else if(c===30) {
      const [start,end]=value.map(x=>Math.min(255,Math.max(0,Math.trunc(x)))/256)
      v=a.map(x=>x<=start?0:x>=end?1:(x-start)/(end-start))
    }
    else if(c===31) v=a.map((x,i)=>Math.pow(x,b[i]))
    // KA_LOG2 in kdoc.cpp multiplies the natural log by ln(2).
    else if(c===32) v=a.map(x=>Math.log(x)*Math.LN2)
    else if(c===33) v=a.map(x=>2**x)
    else if(c>=128) {
      const type=c>>4
      if(type===8) vars[p]=(vars[p]||zero).map((x,i)=>c&(1<<i)?a[i]:x)
      for(let i=0;i<4;i++) if(c&(1<<i)) {
        if(type===9||type===13) f[p+i]=a[i]
        if(type===10||type===14) u[p+i]=Math.trunc(a[i])
        if(type===11||type===15) {
          const shift=8*i
          u[p]=(u[p]&~(255<<shift))|(Math.min(255,Math.max(0,a[i]*255))<<shift)
        }
      }
    }
    if(inputs.length===1 && ((c>=2&&c<=6)||(c>=22&&c<=24)))
      v=v.map((x,i)=>binary[[2,0,1,3][auto]??2](a[i],x))
    out.push(v)
  }
  return f
}

// One accumulator per delay instance. The rise completes even for a brief pulse.
export function delay(state,op,switches,vars,dt) {
  const {f,u}=op,flags=u[0],src=(flags>>6)&3
  const value=src?(vars[src]?.[0]||0):switches[u[1]]
  const threshold=src?f[2]:.5, band=src?f[3]:0
  if(!state.phase && value>threshold+band) {state.phase=1;state.t=0}
  if(state.phase===2 && value<threshold-band) {state.phase=3;state.t=0}
  if(state.phase) {
    const duration=f[3+state.phase]
    if(duration>0) state.t+=dt/duration
    else if(state.phase!==2) state.t=1
    if(state.t>=1) {
      if(state.phase===2) state.t%=1
      else {state.phase=(state.phase+1)%4; state.t=0}
    }
  }
  const {phase,t}=state
  let y=[0,t,1,1-t][phase]
  if((flags&15)===1) y=[0,t,1,1+t][phase]*.5
  if((flags&15)===2) y=[0,t,1+t*2,3+t][phase]*.25
  vars[(flags>>4)&3]=four(y)
  return y
}

// werkkzeug3/kdoc.cpp, KOp::ExecEvent (sUSE_TIME_OF_YEAR).
export function eventVars(event,beat,parent=[]) {
  const {start,stop,interval:[a,b],srt,color}=event
  const progress=start<stop?Math.max(0,Math.min(1,(beat-start)/(stop-start))):0
  const select=four(event.select)
  const now=new Date(),year=now.getUTCFullYear(),jan1=Date.UTC(year,0,1)
  select[3]=(now-jan1)/(Date.UTC(year+1,0,1)-jan1)
  return [event.flags&1?parent[0]??four(beat):four(a+(b-a)*progress),four(event.velocity),four(event.modulation),
    select,
    ...[0,3,6].map(i=>[...srt.slice(i,i+3),0]),zero.map((_,i)=>((color>>>(i*8))&255)/255),...parent.slice(8)]
}
