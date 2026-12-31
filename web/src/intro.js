import {compile} from './geometry.js'
import {animate,eventVars} from './animation.js'

// The logo and the credits run on separate timelines that both start at beat 0.
function creditText(doc,event) {
  const seen=new Set(),lines=[]
  function visit(op) {
    if(!op||seen.has(op)) return
    seen.add(op)
    if(op.code===0x31) lines.push(op.text[0])
    op.inputs.forEach(visit)
    op.links.forEach(key=>visit(doc.names.get(key)))
  }
  visit(doc.names.get(event.name))
  return lines.reverse().join('\n')
}

export function introSequence(doc) {
  const {timeline,names,bpm}=doc
  const logo=timeline?.find(e=>e.name==='event.logo')
  if(!logo||!names.has(logo.name)||!bpm) return
  const offset=logo.stop-logo.start
  // Execute the event itself. Its input contains the viewport and the
  // connected image operators, including shared branches.
  const shots=[{event:logo,root:names.get(logo.name),start:0,stop:offset}]
  const end=timeline.find(e=>e.name==='dco.rest')?.start
  const credits=timeline.filter(e=>e.start<end&&e.name.startsWith('event.credits.'))
    .map(e=>({...e,text:creditText(doc,e)}))
  // Other camera tests on the project timeline are outside the demo.
  let beat=0
  while(beat<end) {
    const event=timeline.find(e=>e.start===beat&&e.stop>beat&&/^cam\d+$/.test(e.name))
    const root=event&&names.get(event.name)?.inputs[0]
    if(!root) break
    shots.push({event,root,start:offset+beat,stop:offset+event.stop})
    beat=event.stop
  }
  return {doc,shots,credits,bpm}
}

export function loadShot(sequence,shot) {
  const {doc}=sequence
  const level=compile(doc,shot.root)
  if(level.sequence) return level
  const {items}=level
  const camera=items.find(i=>i.camera)?.control
  if(!camera) return
  return {items,frame(beat) {
    const time=beat-shot.start+shot.event.start
    const vars=eventVars(shot.event,time)
    const pose=animate(camera,vars,doc.splines)
    const credit=sequence.credits.find(e=>time>=e.start&&time<e.stop)
    const opacity=credit?Math.min(1,time-credit.start,credit.stop-time):0
    return {pose,text:credit?credit.text:'',opacity}
  }}
}
