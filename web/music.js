import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,renameSync} from 'node:fs'

// Only this specific trusted bank is supported by the vintage synth.
export function soundtrack() {
  const song='../werkkzeug3_kkrieger/data/kkrieger6.v2m'
  const hash=createHash('sha256').update(readFileSync(song)).digest('hex')
  if(hash!=='a497ccb3c4626d5befc344fce41951ca0ea9b3d1672cde81fa3d25e39c6f0ef4')
    throw Error('Unsupported V2M revision')
  mkdirSync('.cache',{recursive:true})
  const revision=createHash('sha256').update(readFileSync('music.cpp'))
    .update(readFileSync('../v2/synth_core.cpp')).digest('hex').slice(0,12)
  const path='.cache/'+revision+'.ogg'
  if(!existsSync(path)) {
    console.log('Rendering kkrieger6.v2m with the V2 synthesizer…')
    execFileSync('g++',['-O2','-std=c++17','-fno-strict-aliasing','-fwrapv','music.cpp','-o','.cache/music'])
    const pcm=execFileSync('.cache/music',[],{maxBuffer:64*1024*1024})
    if(pcm.length<49000000) throw Error('Incomplete V2 output')
    execFileSync('ffmpeg',['-v','error','-f','f32le','-ar','44100','-ac','2','-i','pipe:0',
      '-c:a','libopus','-b:a','112k','-y',path+'.tmp.ogg'],{input:pcm})
    renameSync(path+'.tmp.ogg',path)
  }
  return path
}
