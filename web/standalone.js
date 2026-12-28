import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Data modules have no relative URL base. Map their static imports to bare
// specifiers and include each dependency once, including the three.js core.
export function standalone(dir,manifest) {
  const read = file=>readFileSync(join(dir,file))
  const data = (file,type)=>'data:'+type+';base64,'+read(file).toString('base64')
  const imports={}
  for (const file of ['three.core.min.js','three.module.min.js','OrbitControls.js',
    'BufferGeometryUtils.js','core.js','editor.js','page.js','game.js','werk.js','projects.js','geometry.js','bitmap.js','font.js','print.js','view.js',
    'animation.js','demo.js','deform.js','pipe.js','outline.js','chains.js','paths.js','author.js','camera.js','runtime.js','walk.js','mesh.js','crease.js','effects.js','post.js','software.js','intro.js','lighting.js','material20.js','shadows.js']) {
    const src=read(file).toString().replace(/(\bfrom\s*['"])\.\/([-\w.]+\.js['"])/g,'$1werk/$2')
    imports[file==='three.module.min.js'?'three':'werk/'+file]='data:text/javascript;base64,'+Buffer.from(src).toString('base64')
  }
  const files={
    'werk.wasm':data('werk.wasm','application/wasm'),
    'classes.json':data('classes.json','application/json'),
    'manifest.json':data('manifest.json','application/json'),
    [manifest.file]:data(manifest.file,'application/octet-stream')
  }
  if(manifest.music) files['music.ogg']=data('music.ogg','audio/ogg')
  if(manifest.music) files['effects.pcm']=data('effects.pcm','application/octet-stream')
  const notices=['WERKKZEUG-LICENSE.txt','THREE-LICENSE.txt']
  for(const file of new Set(Object.values(manifest.tracks||{}))) files[file]=data(file,'audio/ogg')
  if(manifest.music||manifest.tracks?.['debris.v2m']) notices.push('V2-LICENSE.txt')
  if(manifest.tracks?.['theta.ogg']) notices.push('DEMO-LICENSE.txt')
  const html=read('index.html').toString()
    .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
    .replace(/<script type="importmap">.*?<\/script>/,()=>'<script type="importmap">'+JSON.stringify({imports})+'</script>')
    .replace('<script type="module" src="editor.js"></script>',()=>[
      '<script id="files" type="application/json">'+JSON.stringify(files)+'</script>',
      '<script type="module">import "werk/editor.js"</script>',
      ...notices.map(file=>'<!--\n'+read(file)+'\n-->')
    ].join('\n'))
  for(const mode of ['editor','player']) {
    writeFileSync(join(dir,mode+'.html'),html.replace('<body>','<body data-mode="'+mode+'">'))
  }
}
