export {matrix as srt,animate,spline} from './core.js'

const four=x=>[x,x,x,x]
const zero=four(0)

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
