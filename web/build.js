import {readFileSync,writeFileSync,copyFileSync,mkdirSync,cpSync,statSync,unlinkSync} from 'node:fs'
import {createServer} from 'node:http'
import {extname,resolve,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'

import {soundtrack,debrisMusic} from './music.js'

import {standalone} from './standalone.js'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
execFileSync('python3',['wasm/build.py'],{stdio:'inherit'})
const {defaultOutput}=await import('./src/werk.js')
const {projectDoc,openProject}=await import('./src/projects.js')
const {coverage}=await import('./coverage.js')
const {compile}=await import('./src/geometry.js')
const source = '../werkkzeug3_kkrieger/'
const out = resolve('dist')
mkdirSync(out,{recursive:true})
cpSync('src',out,{recursive:true})
const copy = (from,to=basename(from)) => copyFileSync(from,resolve(out,to))
copy('.cache/werk.wasm')
copy(source+'LICENSE.txt','WERKKZEUG-LICENSE.txt')
copy('node_modules/three/LICENSE','THREE-LICENSE.txt')
for (const name of ['three.core.min.js','three.module.min.js']) copy('node_modules/three/build/'+name)
copy('node_modules/three/examples/jsm/controls/OrbitControls.js')
copy('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js')

// Read class names, binary field types and editor captions from both branches.
// Strip commented-out registrations before matching adjacent C string literals.
function registry(path) {
  const cpp = readFileSync(path+'werkops.cpp','latin1').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
  const classes = {}
  const table = /"([^"\n]+)"\s*,\s*(0x[\da-f]+)\s*,\s*KC_(\w+)\s*,[^{}\n]+\n\s*((?:"[a-z-]*"\s*)+),\s*(Edit_\w+)/gi
  for(const match of cpp.matchAll(table)) {
    const [,name,code,group,types,edit]=match
    const [,init,exec]=cpp.slice(match.index+match[0].length).match(/^\s*,\s*(\w+)\s*,\s*(\w+)\s*,/) || []
    if(!init||!exec) throw Error('Missing registration for '+code)
    const labels = []
    const body = cpp.split('void '+edit+'(')[1]?.split('\n}')[0]||''
    for (const [,type,label,start,n] of body.matchAll(/->Edit(Float|Int|Cycle|Flags|RGBA|Mask|Angles|Pos2D|Bool)\s*\(\s*"([^"]*)"\s*,\s*(\d+)\s*,\s*(\d*)/g)) {
      const count = ['Float','Int','Angles','Pos2D'].includes(type)?Math.min(4,+n||1):1
      for(let i=0;i<count;i++) labels[+start+i] ??= label.replace('!','')+(count>1?' '+'XYZW'[i]:'')
    }
    classes[+code] = {name,group,init,exec,conv:Number(match[0].match(/KC_\w+,\s*\d+,\s*(?:\d+|KK_MAXINPUT),\s*(0x[\da-f]+)/i)?.[1]),types:types.replace(/["\s]/g,'').toLowerCase(),labels}
  }
  const registered=[...cpp.matchAll(/"[^"\n]+"\s*,\s*(0x[\da-f]+)\s*,\s*KC_\w+\s*,/gi)]
  if(registered.length!==Object.keys(classes).length || registered.some(m=>!classes[+m[1]]))
    throw Error('Unaccounted or duplicate registration in '+path+'werkops.cpp')
  for(let i=0;i<8;i++) for(const [offset,title] of [[32,'hits'],[40,'reload time'],[48,'flags']])
    classes[16].labels[offset+i]='Weapon '+i+' '+title
  return classes
}
const classes=registry('../werkkzeug3/')
const legacy=registry(source)
for(const [id,c] of Object.entries(classes)) {
  if(legacy[id] && JSON.stringify(c)!==JSON.stringify(legacy[id])) c.legacy=legacy[id]
  if(!legacy[id]) c.mainOnly=true
}
for(const id of Object.keys(legacy)) if(!classes[id]) throw Error('Unaccounted game command '+id)
if(!classes[0x81] || !classes[0xc4]) throw Error('Failed to read operator definitions')
writeFileSync(out+'/classes.json',JSON.stringify(classes))

const args = process.argv.slice(2)
if(args.includes('--operators')) {
  if(readFileSync('docs/operators.md','utf8')!==coverage(classes))
    throw Error('The operator inventory changed. Run npm run coverage and review the differences.')
  process.exit(0)
}
if(args.includes('--coverage')) {
  writeFileSync('docs/operators.md',coverage(classes))
  process.exit(0)
}
const project = args.find(a=>!a.startsWith('--')) || source+'data/kkrieger3383.k'
const name = basename(project)
if(!/\.(k|json)$/i.test(name)) throw Error('Expected a .k or .json file')
const root = args.find(a=>a.startsWith('--root='))?.slice(7)
const binary = /\.k$/i.test(name)
const bytes = readFileSync(project)
const file = binary?'project.k':'project.json'
let music=false
for(const old of ['project.json','project.k','music.ogg','effects.pcm','theta.ogg','debris.ogg']) {
  const path=resolve(out,old)
  if(old!==file && statSync(path,{throwIfNoEntry:false})?.isFile()) unlinkSync(path)
}
let selected = root, doc
if (binary) {
  doc = openProject(Uint8Array.from(bytes).buffer,classes)
  const op = selected?doc.names.get(selected):defaultOutput(doc)
  if(!doc.custom&&op?.name) selected??=op.name
  if (!op) throw Error('Unknown store '+selected)
  const scene = compile(doc,op)
  console.log(name,doc.pages.length,'pages,',doc.ops.length,'operators. Output',selected||'Composition',scene.items.length,'parts,',scene.spawns.length,'spawn points.')
} else {
  doc=projectDoc(JSON.parse(bytes),classes)
  compile(doc,doc.root)
}
if(doc.music==='kkrieger6.v2m' && !args.includes('--silent')) {
  try {
    const {path,effects}=soundtrack()
    copy(path,'music.ogg')
    copy(effects,'effects.pcm')
    copy('../v2/LICENSE.txt','V2-LICENSE.txt')
    music=true
  } catch(e) { console.warn('Building without music.',e.message) }
}
const tracks={}
if(!args.includes('--silent')) {
  copy('../werkkzeug3/data/theta/theta.ogg')
  tracks['theta.ogg']='theta.ogg'
  try {
    copy(debrisMusic(),'debris.ogg')
    tracks['debris.v2m']=tracks['debris_ost.v2m']='debris.ogg'
    copy('../v2/LICENSE.txt','V2-LICENSE.txt')
  } catch(e) { console.warn('Building without Debris audio.',e.message) }
  writeFileSync(out+'/DEMO-LICENSE.txt',
    'fr-038: Theta by farbrausch, music by paniq (theta.ogg)\n'+readFileSync('../werkkzeug3/data/theta/LICENSE','utf8')+
    '\nfr-041: Debris by farbrausch, music by Ronny (debris_ost.v2m rendered to Opus)\n'+readFileSync('../werkkzeug3/data/debris/LICENSE','utf8'))
}
writeFileSync(out+'/'+file,bytes)
const manifest={name,file,root:selected,music,tracks,player:args.includes('--player')}
writeFileSync(out+'/manifest.json',JSON.stringify(manifest))
standalone(out,manifest)
console.log('Built',out)
if (args.includes('--serve')) {
  const mime = {'.wasm':'application/wasm','.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ogg':'audio/ogg'}
  const server = createServer((req,res)=>{
    const path = new URL(req.url,'http://localhost').pathname
    const target = resolve(out,'.'+(path==='/'?'/index.html':path))
    if(!target.startsWith(out+'/') || !statSync(target,{throwIfNoEntry:false})?.isFile()) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type',mime[extname(target)]||'application/octet-stream')
    res.setHeader('Cache-Control','no-store')
    res.end(readFileSync(target))
  })
  server.listen(Number(process.env.PORT||5173),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
}
