import {readFileSync,writeFileSync,copyFileSync,mkdirSync,cpSync,statSync,unlinkSync} from 'node:fs'
import {createServer} from 'node:http'
import {extname,resolve,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {compile} from './src/geometry.js'
import {projectDoc,openProject} from './src/projects.js'
import {soundtrack} from './music.js'
import {standalone} from './standalone.js'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const source = '../werkkzeug3_kkrieger/'
const out = resolve('dist')
mkdirSync(out,{recursive:true})
cpSync('src',out,{recursive:true})
const copy = (from,to=basename(from)) => copyFileSync(from,resolve(out,to))
copy(source+'LICENSE.txt','WERKKZEUG-LICENSE.txt')
copy('node_modules/three/LICENSE','THREE-LICENSE.txt')
for (const name of ['three.core.min.js','three.module.min.js']) copy('node_modules/three/build/'+name)
copy('node_modules/three/examples/jsm/controls/OrbitControls.js')
copy('node_modules/three/examples/jsm/utils/BufferGeometryUtils.js')

// Read class names, binary field types and editor captions from this branch.
// Strip commented-out registrations before matching adjacent C string literals.
const cpp = readFileSync(source+'werkops.cpp','latin1').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,'')
const classes = {}
const table = /"([^"\n]+)"\s*,\s*(0x[\da-f]+)\s*,\s*KC_(\w+)\s*,[^{}\n]+\n\s*((?:"[a-z-]*"\s*)+),\s*(Edit_\w+)/gi
for(const match of cpp.matchAll(table)) {
  const [,name,code,group,types,edit]=match
  const labels = []
  const body = cpp.split('void '+edit+'(')[1]?.split('\n}')[0]||''
  for (const [,type,label,start,n] of body.matchAll(/->Edit(Float|Int|Cycle|Flags|RGBA|Mask)\s*\(\s*"([^"]*)"\s*,\s*(\d+)\s*,\s*(\d*)/g)) {
    const count = ['Float','Int'].includes(type)?Math.min(4,+n||1):1
    for(let i=0;i<count;i++) labels[+start+i] ??= label.replace('!','')+(count>1?' '+'XYZW'[i]:'')
  }
  classes[+code] = {name,group,conv:Number(match[0].match(/KC_\w+,\s*\d+,\s*(?:\d+|KK_MAXINPUT),\s*(0x[\da-f]+)/i)?.[1]),types:types.replace(/["\s]/g,'').toLowerCase(),labels}
}
if(!classes[0x81] || !classes[0xc4]) throw Error('Failed to read operator definitions')
writeFileSync(out+'/classes.json',JSON.stringify(classes))

const args = process.argv.slice(2)
const project = args.find(a=>!a.startsWith('--')) || source+'data/kkrieger3383.k'
const name = basename(project)
if(!/\.(k|json)$/i.test(name)) throw Error('Expected a .k or .json file')
const root = args.find(a=>a.startsWith('--root='))?.slice(7)
const binary = /\.k$/i.test(name)
const bytes = readFileSync(project)
const file = binary?'project.k':'project.json'
let music=false
for(const old of ['project.json','project.k','music.ogg','effects.pcm']) {
  const path=resolve(out,old)
  if(old!==file && statSync(path,{throwIfNoEntry:false})?.isFile()) unlinkSync(path)
}
let selected = root, doc
if (binary) {
  doc = openProject(Uint8Array.from(bytes).buffer,classes)
  if(!doc.custom) selected ??= doc.names.has('101')?'101':doc.names.keys().next().value
  const op = selected?doc.names.get(selected):doc.root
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
writeFileSync(out+'/'+file,bytes)
const manifest={name,file,root:selected,music,player:args.includes('--player')}
writeFileSync(out+'/manifest.json',JSON.stringify(manifest))
standalone(out,manifest)
console.log('Built',out)
if (args.includes('--serve')) {
  const mime = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.ogg':'audio/ogg'}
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
