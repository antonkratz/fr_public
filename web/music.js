import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'

// Use only the bundled banks. Never send an opened document to the native synth.
function renderer() {
  mkdirSync('.cache',{recursive:true})
  const revision=createHash('sha256').update(readFileSync('music.cpp'))
    .update(readFileSync('../v2/synth_core.cpp')).digest('hex').slice(0,12)
  const binary='.cache/music-'+revision
  if(!existsSync(binary))
    execFileSync('g++',['-O2','-std=c++17','-fno-strict-aliasing','-fwrapv','music.cpp','-o',binary])
  return {revision,binary}
}

export function debrisMusic() {
  const hash=createHash('sha256').update(readFileSync('../werkkzeug3/data/debris/debris_ost.v2m')).digest('hex')
  if(hash!=='33cc9ef1ad413365634a093f473bf10504be05627fd9e9358b3ffc965df550e0')
    throw Error('Unsupported V2M revision')
  const {revision,binary}=renderer(),path='.cache/debris-'+revision+'.ogg'
  if(!existsSync(path)) {
    console.log('Rendering debris_ost.v2m with the V2 synthesizer…')
    const pcm=execFileSync(binary,['debris'],{maxBuffer:160*1024*1024})
    if(pcm.length!==151687048) throw Error('Incomplete Debris output')
    execFileSync('ffmpeg',['-v','error','-f','f32le','-ar','44100','-ac','2','-i','pipe:0',
      '-c:a','libopus','-b:a','112k','-y',path+'.tmp.ogg'],{input:pcm})
    renameSync(path+'.tmp.ogg',path)
  }
  return path
}

export function soundtrack() {
  const song='../werkkzeug3_kkrieger/data/kkrieger6.v2m'
  const hash=createHash('sha256').update(readFileSync(song)).digest('hex')
  if(hash!=='a497ccb3c4626d5befc344fce41951ca0ea9b3d1672cde81fa3d25e39c6f0ef4')
    throw Error('Unsupported V2M revision')
  const {revision,binary}=renderer()
  const path='.cache/'+revision+'.ogg'
  const effects='.cache/'+revision+'.pcm'
  if(!existsSync(path)||!existsSync(effects)) {
    console.log('Rendering kkrieger6.v2m with the V2 synthesizer…')
  }
  if(!existsSync(path)) {
    const pcm=execFileSync(binary,[],{maxBuffer:64*1024*1024})
    if(pcm.length<49000000) throw Error('Incomplete V2 output')
    execFileSync('ffmpeg',['-v','error','-f','f32le','-ar','44100','-ac','2','-i','pipe:0',
      '-c:a','libopus','-b:a','112k','-y',path+'.tmp.ogg'],{input:pcm})
    renameSync(path+'.tmp.ogg',path)
  }
  if(!existsSync(effects)) {
    const file=readFileSync('../werkkzeug3_kkrieger/data/effekkte_optimized.vfx')
    if(createHash('sha256').update(file).digest('hex')!=='515092ca03f1d0f246be296d6cd1613b5b90739cde9d7eb8388b6f3d7bd4be3d')
      throw Error('Unsupported VFX revision')
    const pcm=execFileSync(binary,['effects'],{maxBuffer:48*1024*1024})
    // mainplayer.cpp RenderSoundEffects. Store short mono clips for Web Audio.
    const entries=file.readUInt32LE(4)+12,clips=[]
    for(let i=0;i<file.readUInt32LE(entries);i++) {
      const j=entries+4+i*16,start=file.readUInt32LE(j+4)
      const n=Math.min(65536,file.readUInt32LE(j+8)-start),gain=10**(file.readInt8(j+2)/100)
      const clip=Buffer.alloc(8+2*n)
      clip.writeUInt32LE(file[j+1],0)
      clip.writeUInt32LE(n,4)
      for(let k=0;k<n;k++) {
        const p=(start+k)*8,mono=(pcm.readFloatLE(p)+pcm.readFloatLE(p+4))*.5
        const s=mono*gain*Math.min(1,k/1000,(n-k)/1000)
        clip.writeInt16LE(Math.max(-32767,Math.min(32767,Math.round(s*32767))),8+2*k)
      }
      clips.push(clip)
    }
    writeFileSync(effects+'.tmp',Buffer.concat(clips))
    renameSync(effects+'.tmp',effects)
  }
  return {path,effects}
}
