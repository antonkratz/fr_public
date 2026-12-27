// Exec_Misc_Demo, Exec_Misc_Event and Exec_IPP_Select. Resolve image inputs
// before building geometry. Only active event instances own a viewport.
import {eventVars,animate} from './animation.js'

export function demoSequence(doc,root,stores,used,makeScene) {
  const scheduled=new Map(),visited=new Set()
  const resolve=o=>o.store||stores.get(o.links[0])||o.inputs[0]
  let timed=false,views=0,select=false,processing=false
  function scan(o) {
    if(!o||visited.has(o)) return
    visited.add(o)
    if(o.code===1) return scan(resolve(o))
    if(o.code===0xf0) { views++;return }
    if([5,6,22].includes(o.code)) {
      timed=true
      scheduled.set(o,doc.timeline.filter(e=>!e.disabled&&(e.name?e.name===o.name:e.index===o.id)))
    } else if(o.code===0xea||o.code===0xeb) select=true
    else if(![2,3,13].includes(o.code)&&(o.code<0xe2||o.code>0xed)) return
    if(o.code>=0xe2&&o.code<=0xed) processing=true
    o.inputs.forEach(scan)
  }
  scan(root)
  // A plain sequence of static viewport layers has no image graph to
  // schedule. Keep its existing layer representation for HUD previews.
  if(!select&&!(processing&&views>1)&&!(timed&&(views||processing))) return
  for(const op of visited) used.add(op)
  // Some events consist solely of captures for a longer, enclosing
  // event. Recover them on a seek without compiling unrelated shots.
  const captureCache=new Map()
  function captureOnly(op) {
    if(!op) return false
    if(captureCache.has(op)) return captureCache.get(op)
    captureCache.set(op,false)
    const result=op.code===0xeb||op.code===1&&captureOnly(resolve(op))||
      (op.code===2||op.code===3)&&captureOnly(op.inputs[0])||
      op.code===0xea&&op.inputs.length>0&&op.inputs.every(captureOnly)
    captureCache.set(op,result)
    return result
  }
  const captures=new Set([...scheduled.keys()].filter(o=>captureOnly(o.inputs[0])))
  let scenes=new Map()
  const duration=doc.timeline.reduce((n,e)=>e.disabled?n:Math.max(n,e.stop),0)*60/(doc.bpm||60)
  function frame(seconds,previous=seconds) {
    // Multiply before dividing so exact beat boundaries stay on the
    // correct side of the half-open event interval.
    const bpm=doc.bpm||60,beat=seconds*bpm/60
    const vars=[Array(4).fill(beat)]
    vars[4]=[1,1,1,0]
    const outputs=[],instances=[],next=new Map(),path=new Set()
    let count=0
    function walk(op,context) {
      if(!op) return null
      if(context.cache.has(op)) return context.cache.get(op)
      if(path.has(op)||path.size>512||++count>65536) throw Error('Invalid demo graph at #'+op.id)
      path.add(op)
      const result=execute(op,context)
      path.delete(op)
      context.cache.set(op,result)
      return result
    }
    function execute(op,context) {
      const {code,inputs}=op
      // KOp runs the animation program before its inputs. Variable
      // assignments on a Nop, for example, apply to the entire subtree.
      if(op.program?.some(a=>a.byte>=128&&a.byte<144)) {
        const vars=context.vars.slice()
        animate(op,vars,doc.splines,context.curve)
        context={...context,vars,cache:new Map()}
      }
      if(code===1) return walk(resolve(op),context)
      if(code===2||code===3) return walk(inputs[0],context)
      if(scheduled.has(op)) {
        const events=scheduled.get(op)
        const active=events.filter(e=>e.start<=beat&&beat<e.stop)
        if(!active.length&&context.event&&captures.has(op)) {
          const missed=events.filter(e=>e.start>=context.event.start&&e.stop<=beat&&e.start>previous*bpm/60)
            .sort((a,b)=>b.stop-a.stop)[0]
          if(missed) {
            const tick=missed.stop-.00001
            const vars=eventVars(missed,tick,context.vars)
            return walk(inputs[0],{vars,curve:missed.curve,event:missed,time:tick*60/bpm,cache:new Map()})
          }
        }
        if(!active.length&&code===22) {
          const vars=context.vars.slice()
          vars[0]=Array(4).fill(+events.some(e=>e.stop<=beat))
          return walk(inputs[0],{...context,vars,cache:new Map()})
        }
        const passes=[]
        for(const e of active) {
          const vars=eventVars(e,beat,context.vars)
          const result=walk(inputs[0],{vars,curve:e.curve,event:e,cache:new Map()})
          if(result) passes.push(result)
          if(code===5||code===22) break
        }
        return passes.length>1?{op,inputs:passes}:passes[0]||null
      }
      if(code===13) {
        for(const child of inputs) {
          const output=walk(child,{...context,cache:new Map()})
          if(output) outputs.push(output)
        }
        return null
      }
      const node={op,time:context.time??seconds,vars:context.vars,curve:context.curve,event:context.event}
      if(code===0xf0) {
        const scene=next.get(op)||scenes.get(op)||makeScene(op)
        next.set(op,scene)
        Object.assign(node,{scene,inputs:[]})
        instances.push(node)
        return node
      }
      if(code>=0xe2&&code<=0xed) {
        node.inputs=inputs.map(input=>walk(input,context)).filter(Boolean)
        if(!node.inputs.length&&code!==0xe9) return null
        if(code===0xea&&node.inputs.length===1) return node.inputs[0]
        return node
      }
      return null
    }
    const output=walk(root,{vars,cache:new Map()})
    if(output) outputs.push(output)
    scenes=next
    return {outputs,instances}
  }
  return {frame,duration}
}
