import * as T from 'three'
import {animate} from './animation.js'

// Store 101 supplies just the scene. Approximate the game's threshold,
// blur and warm screen blend in one pass over linear-light mip levels.
export function lampGlow(renderer) {
  const target=new T.WebGLRenderTarget(1,1,{colorSpace:T.SRGBColorSpace,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const camera=new T.Camera(),size=new T.Vector2()
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{frame:{value:target.texture},level:{value:0}},
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D frame;
      uniform float level;
      varying vec2 v;
      float glow(float lod) {
        vec3 rgb=textureLod(frame,v,lod).rgb;
        return max(0.,dot(rgb,vec3(.25,.5,.25))-.075);
      }
      void main() {
        vec3 rgb=sRGBTransferOETF(textureLod(frame,v,0.)).rgb;
        float halo=glow(level)+glow(level+1.)+.5*glow(level+2.);
        // Keep the shadows cool and the lamps warm.
        float luma=dot(rgb,vec3(.25,.5,.25));
        rgb*=mix(vec3(.91,1.,1.07),vec3(1.35,1.3,1.05),smoothstep(.18,.74,luma));
        vec3 warm=vec3(1.2,.76,.28)*halo;
        gl_FragColor=vec4(rgb+warm*(1.-rgb),1.);
      }`
  })
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),mat)
  mesh.frustumCulled=false
  return {draw(scene,view) {
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x,size.y)
    mat.uniforms.level.value=Math.max(1,Math.log2(size.y/64))
    renderer.setRenderTarget(target)
    try {renderer.render(scene,view)} finally {renderer.setRenderTarget(null)}
    const triangles=renderer.info.render.triangles
    renderer.render(mesh,camera)
    return triangles
  },dispose(){target.dispose();mesh.geometry.dispose();mat.dispose()}}
}

// One input texture per connected IPP branch. Keep render targets between
// frames and release them when the editor switches to another graph.
export function compositor(renderer,level) {
  const targets=[],quad=new T.PlaneGeometry(2,2),camera=new T.Camera()
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:!!level.post,
    uniforms:Object.fromEntries(['a','b','c','pixel','kind','mode','tint','gain','center','radius','amount','steps'].map(k=>[k,{value:null}])),
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D a,b,c;
      uniform vec2 pixel,center;
      uniform vec3 tint,gain;
      uniform int kind,mode,steps;
      uniform float radius,amount;
      varying vec2 v;
      vec3 combine(vec3 x,vec3 y) {
        if(mode==0) return x+y;
        if(mode==1) return x+y-x*y;
        if(mode==2) return x-y;
        if(mode==3) return y-x;
        if(mode==4) return x*y;
        if(mode==5) return 2.*x*y;
        if(mode==7) return vec3(dot(x*2.-1.,y*2.-1.));
        return mix(x,y,amount);
      }
      void main() {
        vec3 x=texture2D(a,v).rgb,y=x;
        if(kind==-1) y=vec3(x.r,texture2D(b,v).gb);
        if(kind==227 || kind==229) {
          vec3 blur=vec3(0.);
          for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++)
            blur+=texture2D(a,v+vec2(float(i),float(j))*radius*pixel).rgb/9.;
          y=kind==227?blur*amount:x+(x-blur)*gain;
        }
        if(kind==228) {
          y=vec3(0.);
          for(int i=0;i<32;i++) {
            if(i>=steps) break;
            float z=pow(max(.001,radius),float(i)/float(steps));
            y+=texture2D(a,center+(v-center)/z).rgb;
          }
          y*=amount/float(steps);
        }
        if(kind==230) y=combine(x,tint)*gain;
        if(kind==231) y=combine(x,texture2D(b,v).rgb)*gain;
        if(kind==232) y=mix(texture2D(b,v).rgb,texture2D(c,v).rgb,x);
        gl_FragColor=vec4(y,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(quad,mat)
  mesh.frustumCulled=false
  const rgb=u=>new T.Vector3(u>>16&255,u>>8&255,u&255).divideScalar(255)
  function draw(scene,view,time,frame) {
    const size=renderer.getDrawingBufferSize(new T.Vector2()),cache=new Map()
    const [left,top,right,bottom]=frame?.window||[0,0,1,1]
    const flags=frame?.flags??3
    if(!level.post&&frame?.size===4&&!frame.stereo&&(flags&3)===3&&
      !left&&!top&&right===1&&bottom===1) {
      renderer.render(scene,view)
      return renderer.info.render.triangles
    }
    let count=0
    function target(scale=1,dimensions) {
      if(count>=32) throw Error('Too many simultaneous image passes')
      const t=targets[count]??=new T.WebGLRenderTarget(1,1,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
      count++
      if(dimensions) t.setSize(...dimensions)
      else t.setSize(Math.max(1,Math.floor(size.x*scale)),Math.max(1,Math.floor(size.y*scale)))
      return t
    }
    const sizes=[[1024,512],[512,256],[256,128],[Math.min(size.x,1024),Math.min(size.y,512)]]
    let triangles=0
    function renderEye(sign) {
      const t=target(1,sizes[frame?.size])
      const x=Math.floor(t.width*left),y=Math.floor(t.height*(1-bottom))
      const w=Math.max(1,Math.round(t.width*(right-left))),h=Math.max(1,Math.round(t.height*(bottom-top)))
      const moved=t.scissorTest&&!t.viewport.equals(new T.Vector4(x,y,w,h))
      t.viewport.set(x,y,w,h)
      t.scissor.copy(t.viewport)
      t.scissorTest=true
      const eye=sign?view.clone():view
      if(sign) {
        const {distance,focal}=frame.stereo
        eye.translateX(sign*distance*.5)
        eye.projectionMatrix.elements[8]+=sign*distance/focal
        eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
      }
      const bg=scene.background,auto=renderer.autoClear
      const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
      renderer.setRenderTarget(t)
      try {
        scene.background=null
        renderer.autoClear=false
        if(moved) {
          renderer.setScissorTest(false)
          renderer.setClearColor(0,1)
          renderer.clear()
          renderer.setScissorTest(true)
        }
        renderer.setClearColor(bg,1)
        renderer.clear(!!(flags&1)||!!sign,!!(flags&2)||!!sign,false)
        renderer.render(scene,eye)
        triangles+=renderer.info.render.triangles
      } finally {
        if(moved) renderer.setScissorTest(false)
        renderer.autoClear=auto
        renderer.setClearColor(clear,alpha)
        scene.background=bg
        renderer.setRenderTarget(null)
      }
      return t
    }
    function copy(a,b,output) {
      mat.uniforms.pixel.value=new T.Vector2()
      mat.uniforms.center.value=new T.Vector2()
      mat.uniforms.tint.value=new T.Vector3()
      mat.uniforms.gain.value=new T.Vector3()
      mat.uniforms.kind.value=b?-1:0
      mat.uniforms.a.value=a.texture
      mat.uniforms.b.value=(b||a).texture
      mat.uniforms.c.value=a.texture
      renderer.setRenderTarget(output)
      renderer.render(mesh,camera)
      return output
    }
    const src=frame?.stereo?copy(renderEye(-1),renderEye(1),target()):renderEye(0)
    function run(node) {
      if(!node) return src
      if(cache.has(node)) return cache.get(node)
      const {op}=node,code=op.code
      const inputs=node.inputs.map(run)
      const f=animate(op,[Array(4).fill(time)],level.splines),u=new Uint32Array(f.buffer,f.byteOffset,f.length)
      const a=inputs[0]||src
      const output=node===level.post?null:target([1,.5,.25][u[0]]||1)
      const params={
        a:a.texture,b:(inputs[1]||src).texture,c:(inputs[2]||src).texture,
        kind:code,mode:u[code===230?2:1],pixel:new T.Vector2(1/a.width,1/a.height),
        center:new T.Vector2(f[4]||0,f[5]||0),steps:Math.min(32,2**u[1]),
        tint:rgb(u[1]),gain:rgb(u[code===229?2:3]).multiplyScalar(4),
        radius:f[code===228?2:1],amount:code===227?f[2]:code===228?f[3]:code===231?u[2]/255:(u[1]>>>24)/255
      }
      for(const key in params) mat.uniforms[key].value=params[key]
      renderer.setRenderTarget(output)
      renderer.render(mesh,camera)
      cache.set(node,output)
      return output
    }
    try {
      if(level.post) run(level.post)
      else copy(src,null,null)
    } finally {renderer.setRenderTarget(null)}
    return triangles
  }
  return {draw,dispose(){for(const t of targets)t.dispose();quad.dispose();mat.dispose()}}
}
