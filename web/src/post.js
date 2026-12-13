import * as T from 'three'
import {animate} from './animation.js'

// One input texture per connected IPP branch. Keep render targets between
// frames and release them when the editor switches to another graph.
export function compositor(renderer,level) {
  const targets=[],quad=new T.PlaneGeometry(2,2),camera=new T.Camera()
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,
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
  function draw(scene,view,time) {
    const size=renderer.getDrawingBufferSize(new T.Vector2()),cache=new Map()
    let count=0
    function target(scale=1) {
      if(count>=32) throw Error('Too many simultaneous image passes')
      const t=targets[count]??=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
      count++
      t.setSize(Math.max(1,Math.floor(size.x*scale)),Math.max(1,Math.floor(size.y*scale)))
      return t
    }
    const src=target()
    renderer.setRenderTarget(src)
    renderer.render(scene,view)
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
    try {run(level.post)} finally {renderer.setRenderTarget(null)}
  }
  return {draw,dispose(){for(const t of targets)t.dispose();quad.dispose();mat.dispose()}}
}
