import {createServer} from 'node:http'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawn} from 'node:child_process'

const dist=resolve('dist')
const server=createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)
  try {
    const file=name==='test'?resolve('test/shadows.html'):resolve(dist,name)
    if(file!==resolve('test/shadows.html')&&!file.startsWith(dist+'/')) throw Error('Invalid path')
    res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.wasm')?'application/wasm':'text/javascript')
    res.end(readFileSync(file))
  } catch {res.writeHead(404).end()}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const profile=mkdtempSync(join(tmpdir(),'werk-shadow-test-'))
try {
  const args=['--headless','--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader',
    '--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run','--virtual-time-budget=10000','--dump-dom',`--user-data-dir=${profile}`,
    `http://127.0.0.1:${server.address().port}/test`]
  const child=spawn(process.env.CHROMIUM||'chromium',args,{stdio:['ignore','pipe','pipe']})
  let output='',errors=''
  child.stdout.on('data',data=>{output+=data})
  child.stderr.on('data',data=>{errors+=data})
  const timer=setTimeout(()=>child.kill('SIGTERM'),90000)
  let code
  try {code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve)})}
  finally {clearTimeout(timer)}
  const result=output.match(/<body data-result="([^"]+)">/),values=output.match(/<pre>(.*?)<\/pre>/s)
  if(code!==0||result?.[1]!=='pass') throw Error(`WebGL shadow test failed: ${values?.[1]||errors.slice(-1500)||output.slice(0,300)}`)
  console.log('WebGL shadow test passed:',values[1])
} finally {
  server.close()
  rmSync(profile,{recursive:true,force:true})
}
