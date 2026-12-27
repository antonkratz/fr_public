import {Euler,Matrix4,Vector3} from 'three'
import {animate} from './animation.js'

const tau=2*Math.PI
const flipZ=new Matrix4().makeScale(1,1,-1)
const defaults=[0,0,0,0,0,0,4096,.125,0,0,1,1]
const clamp=x=>Math.min(1,Math.max(0,x))

function pose(f) {
  const rotation=new Euler(f[0]*tau,f[1]*tau,f[2]*tau,'ZYX')
  return new Matrix4().makeRotationFromEuler(rotation).setPosition(f[3],f[4],f[5])
}

// Master Camera sets GameCam, including its lens. Scene Camera writes only
// CameraSpace and inherits the execution stack (genscene.cpp).
export function demoCamera(level,game,context) {
  const vp=level.viewport?.code===0xf0?level.viewport:null
  const beat=game.time*(level.bpm||60)/60
  const vars=context?.vars||[Array(4).fill(beat)]
  const f=vp&&animate(vp,vars,level.splines,context?.curve)
  const u=f&&new Uint32Array(f.buffer,f.byteOffset,f.length)
  const flags=u?u[1]:7
  const local=f?f.subarray(3,15):defaults
  let lens=local,matrix
  if(flags&4) {
    const master=game.nodes.findLast(node=>node.visible&&node.item.masterCamera)
    const scene=game.nodes.findLast(node=>node.visible&&node.item.camera)
    if(master||scene) {
      lens=master?.lens||defaults
      matrix=scene?scene.m.clone():pose(lens)
    }
  }
  matrix??=pose(local)
  // A billboard viewport keeps the viewing direction but removes camera
  // travel. The 2D mode also removes pitch and roll.
  const billboard=flags&0x300
  if(billboard) {
    lens=local
    const forward=new Vector3().setFromMatrixColumn(matrix,2).normalize()
    if(billboard===0x100) {
      forward.y=0
      if(forward.lengthSq()<1e-10) forward.set(0,0,1)
      forward.normalize()
      const up=new Vector3(0,1,0)
      matrix.makeBasis(up.clone().cross(forward),up,forward)
    }
    matrix.setPosition(forward.multiplyScalar(local[5]))
  }
  const path=level.path&&level.path(vars[0][0],beat)
  if(path) matrix=path.matrix
  const near=Math.max(.0001,lens[7])
  const rect=f?Array.from(f.subarray(20,24),clamp):[]
  return {
    matrix,flags,near,far:Math.max(near+.001,lens[6]),
    centerX:lens[8],centerY:lens[9],zoomX:lens[10]*(path?.zoom??1),zoomY:lens[11]*(path?.zoom??1),
    window:rect[2]>rect[0]&&rect[3]>rect[1]?rect:[0,0,1,1],
    stereo:flags&64?{distance:f[18],focal:Math.max(.01,f[19])}:null,
    size:u?u[0]:4,color:u?u[2]&0xffffff:0x111720,
    fog:f&&{color:u[15]&0xffffff,near:f[17],far:f[16]}
  }
}

// Werk looks along +Z, three.js along -Z. Reflect both bases so that
// animated transforms and camera roll survive the conversion.
export function applyCamera(camera,view,free=false) {
  if(!free) {
    const world=flipZ.clone().multiply(view.matrix).multiply(flipZ)
    // TransR transposes Werk's scaled axes instead of inverting their lengths.
    if(Math.abs(world.determinant())<1e-12) {
      camera.position.setFromMatrixPosition(world)
      camera.quaternion.identity()
      camera.scale.setScalar(1)
    } else {
      world.decompose(camera.position,camera.quaternion,camera.scale)
      camera.quaternion.normalize()
      camera.scale.set(1/camera.scale.x,1/camera.scale.y,1/camera.scale.z)
    }
  }
  camera.near=view.near
  camera.far=view.far
  const y=Math.max(.0001,view.zoomY)*((view.flags&4096)?1:camera.aspect)
  camera.fov=360/Math.PI*Math.atan(1/y)
  camera.updateProjectionMatrix()
  const p=camera.projectionMatrix.elements
  // sMaterialEnv uses q=1 in perspective, with no far clipping plane.
  // Convert the D3D depth interval [0,1] to WebGL's [-1,1].
  p[10]=-1
  p[14]=-2*view.near
  p[0]=Math.max(.0001,view.zoomX)
  p[8]=-view.centerX
  p[9]=-view.centerY
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.updateMatrixWorld()
}

// Convert a free editor view back to the six rotation/translation words.
export function cameraPose(camera,parent) {
  camera.updateMatrixWorld()
  const m=flipZ.clone().multiply(camera.matrixWorld).multiply(flipZ)
  if(parent) m.premultiply(parent.clone().invert())
  const e=new Euler().setFromRotationMatrix(new Matrix4().extractRotation(m),'ZYX')
  return [e.x/tau,e.y/tau,e.z/tau,...new Vector3().setFromMatrixPosition(m).toArray()]
}
