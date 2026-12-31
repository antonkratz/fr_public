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
export function compositor(renderer,level,material) {
  // Multisample only the 3D scene. Image filters consume resolved textures.
  const sceneSamples=material.byteColor?Math.min(4,renderer.capabilities.maxSamples):0
  const identity=new T.Matrix3()
  const saved=new Map(),targets=[],quad=new T.PlaneGeometry(2,2),camera=new T.Camera()
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:!!level.post&&!material.byteColor,
    uniforms:Object.fromEntries(['a','b','c','pixel','kind','mode','tint','gain','dark','light','offset','bias','center','radius','amount','steps','rect','uvRect','firstUV','secondUV','detailMode'].map(k=>[k,{value:k==='firstUV'||k==='secondUV'?identity:null}])),
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`
      uniform sampler2D a,b,c;
      uniform vec2 pixel,center;
      uniform vec4 rect,uvRect;
      uniform mat3 firstUV,secondUV;
      uniform int detailMode;
      uniform vec3 tint,gain,dark,light,offset,bias;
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
        if(mode==7) return vec3(dot(x,y));
        return mix(x,y,amount);
      }
      void main() {
        vec3 x=texture2D(a,v).rgb,y=x;
        if(kind==115) {
          y=vec3(0.);
          for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) {
            float weight=(6.-abs(float(i)))*(6.-abs(float(j)))/256.;
            y+=texture2D(a,v+vec2(float(i),float(j))*pixel*1.2).rgb*weight;
          }
        }
        if(kind==116) {
          vec3 d=x-tint;
          y=max(vec3(0.),mix(vec3(dot(d,vec3(1.))/max(.001,3.-dot(tint,vec3(1.)))),d,amount));
        }
        if(kind==117) {
          float gray=dot(x,vec3(1./3.));
          float t=clamp((gray-center.x)/max(.00001,center.y-center.x),0.,1.);
          y=mode==1?vec3(t):clamp(mix(x*light+gray*bias,x*dark+gray*offset,t)-tint,0.,1.)*gain;
        }
        if(kind==118) {
          y=vec3(0.);
          for(int i=-4;i<=4;i++) y+=texture2D(a,v+float(i)*center).rgb*(5.-abs(float(i)))*amount/25.;
        }
        if(kind==119) {
          vec3 bloom=x*tint,base=texture2D(b,v).rgb*gain;
          y=base+bloom-amount*base*bloom;
        }
        if(kind==-1) y=vec3(x.r,texture2D(b,v).gb);
        if(kind==227) {
          vec2 d=pixel*vec2(radius,radius*.5);
          vec2 p=mode==0?d:vec2(d.x,0.);
          vec2 q=mode==0?vec2(-d.x,d.y):vec2(0.,d.y);
          y=(texture2D(a,v+p).rgb+texture2D(a,v-p).rgb+
             texture2D(a,v+q).rgb+texture2D(a,v-q).rgb)*amount;
        }
        if(kind==229) {
          vec3 blur=vec3(0.);
          for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++)
            blur+=texture2D(a,v+vec2(float(i),float(j))*radius*pixel).rgb/9.;
          y=x+(x-blur)*gain;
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
        if(kind==231) {
          vec4 other=texture2D(b,v);
          y=(mode==8?mix(x,other.rgb,other.a):combine(x,other.rgb))*gain;
        }
        if(kind==232) {
          // Exec_IPP_Mask uses input 2's luminance for both material passes.
          float mask=clamp(dot(texture2D(c,v).rgb,vec3(64.,128.,64.)/255.),0.,1.);
          y=mix(x,texture2D(b,v).rgb,mask);
        }
        if(kind==233) {
          if(mode>=16) y=vec3(0.);
          vec2 q=(vec2(v.x,1.-v.y)-rect.xy)/rect.zw;
          if(all(greaterThanEqual(q,vec2(0.))) && all(lessThanEqual(q,vec2(1.)))) {
            vec3 uv=vec3(uvRect.xy+q*uvRect.zw,1.);
            vec4 layer=texture2D(b,(firstUV*uv).xy);
            vec3 s=layer.rgb*tint;
            if(detailMode!=0) {
              vec3 detail=texture2D(c,(secondUV*uv).xy).rgb;
              s=clamp(detailMode==4?s*detail:detailMode==3?s-detail:s+detail,0.,1.);
            }
            int blend=mode&15;
            if(blend==0) y=s;
            if(blend==1) y=mix(y,s,layer.a*amount);
            if(blend==2) y+=s;
            if(blend==3) y*=s;
            if(blend==4) y*=2.*s;
            if(blend==5) y+=s*(1.-y);
            if(blend==6) y-=s;
            if(blend==7) y+=s*(1.-2.*y);
          }
        }
        if(kind==236) {
          // Exec_IPP_HSCB uses squared contrast. Apply the same HSV
          // adjustment as Bitmap_HSCB after the brightness transfer.
          vec3 rgb=pow(max(x,vec3(0.)),vec3(center.x*center.x))*center.y;
          float hi=max(max(rgb.r,rgb.g),rgb.b),lo=min(min(rgb.r,rgb.g),rgb.b);
          float d=hi-lo,h=0.;
          if(d>0.) h=hi==rgb.r?(rgb.g-rgb.b)/d:hi==rgb.g?2.+(rgb.b-rgb.r)/d:4.+(rgb.r-rgb.g)/d;
          vec3 k=mod(vec3(h+6.*radius)-vec3(0.,2.,4.),6.);
          y=vec3(hi)-d*amount*clamp(min(k,6.-k)-1.,0.,1.);
        }
        if(kind==237) {
          // updateJPEGFilterKernel (geneffectipp.cpp) and effect_jpeg.psh.
          // Each phase has four nonzero taps within the seven-pixel window.
          vec2 axis=mode==0?vec2(1.,0.):vec2(0.,-1.);
          float phase=mod(floor(dot(vec2(v.x,1.-v.y)/pixel,abs(axis))),4.);
          vec4 weights=phase==0.?vec4(1.125,-.125,.125,-.125)
            :phase==1.?vec4(.25,1.25,-.25,-.25)
            :phase==2.?vec4(-.25,-.25,1.25,.25)
            :vec4(-.125,.125,-.125,1.125);
          y=vec3(0.);
          for(int j=0;j<4;j++) {
            float w=mix(float(float(j)==phase),weights[j],amount);
            y+=clamp(w,-2.,2.)*texture2D(a,v+(float(j)-phase)*pixel*axis).rgb;
          }
        }
        gl_FragColor=vec4(y,1.);
        #include <tonemapping_fragment>
        ${material.byteColor?'':'#include <colorspace_fragment>'}
      }`
  })
  const mesh=new T.Mesh(quad,mat)
  mesh.frustumCulled=false
  const rgb=u=>new T.Vector3(u>>16&255,u>>8&255,u&255).divideScalar(255)
  for(const k of ['dark','light','offset','bias','tint','gain']) mat.uniforms[k].value=new T.Vector3()
  for(const k of ['rect','uvRect']) mat.uniforms[k].value=new T.Vector4()
  for(const k of ['pixel','center']) mat.uniforms[k].value=new T.Vector2()
  function draw(scene,view,time,frame,program) {
    const size=renderer.getDrawingBufferSize(new T.Vector2()),cache=new Map()
    const [left,top,right,bottom]=frame?.window||[0,0,1,1]
    const flags=frame?.flags??3
    if(!program&&!level.post&&frame?.size===4&&!frame.stereo&&(flags&3)===3&&
      !left&&!top&&right===1&&bottom===1) {
      renderer.render(scene,view)
      return renderer.info.render.triangles
    }
    let count=0
    function target(scale=1,dimensions,viewport=false,samples=0) {
      if(count>=32) throw Error('Too many simultaneous image passes')
      const t=targets[count]??=new T.WebGLRenderTarget(1,1,{type:!material.byteColor&&renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType})
      count++
      // A different graph may reuse this slot for a filter instead of a scene.
      if(t.samples!==samples) {
        t.dispose()
        t.samples=samples
      }
      if(dimensions) t.setSize(...dimensions)
      else t.setSize(Math.max(1,Math.floor(size.x*scale)),Math.max(1,Math.floor(size.y*scale)))
      if(!viewport) {
        t.scissorTest=false
        t.viewport.set(0,0,t.width,t.height)
      }
      return t
    }
    const sizes=[[1024,512],[512,256],[256,128],[Math.min(size.x,1024),Math.min(size.y,512)]]
    let triangles=0
    function renderEye(sign,scene,view,frame,previous,drawPasses) {
      const [left,top,right,bottom]=frame?.window||[0,0,1,1]
      const flags=frame?.flags??3
      const t=target(1,sizes[frame?.size],!previous,sceneSamples)
      if(previous&&!(flags&1)) copy(previous,null,t)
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
        renderer.setClearColor(material.byteColor?bg.clone().convertLinearToSRGB():bg,1)
        if(flags&3||sign) renderer.clear(!!(flags&1)||!!sign,!!(flags&2)||!!sign,false)
        if(drawPasses) triangles+=drawPasses(eye,t,flags)
        else {
          renderer.render(scene,eye)
          triangles+=renderer.info.render.triangles
        }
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
      mat.uniforms.kind.value=b?-1:0
      mat.uniforms.a.value=a.texture
      mat.uniforms.b.value=(b||a).texture
      mat.uniforms.c.value=a.texture
      renderer.setRenderTarget(output)
      renderer.render(mesh,camera)
      return output
    }
    function render(scene,view,frame,previous,drawPasses) {
      const eye=sign=>renderEye(sign,scene,view,frame,previous,drawPasses)
      return frame?.stereo?copy(eye(-1),eye(1),target()):eye(0)
    }
    function filter(a,{op,f,u}) {
      const pass=(input,kind,params,dimensions)=>{
        const output=target(1,dimensions)
        for(const [k,v] of Object.entries({kind,a:input.texture,b:input.texture,c:input.texture,...params}))
          mat.uniforms[k].value=v
        renderer.setRenderTarget(output)
        renderer.render(mesh,camera)
        return output
      }
      if(op.code===0x75) return pass(a,117,{center:new T.Vector2(f[1],f[2]),dark:rgb(u[3]),light:rgb(u[4]),
        gain:rgb(u[5]).multiplyScalar(f[10]),tint:rgb(u[6]),mode:u[7]&1,offset:rgb(u[8]),bias:rgb(u[9])})
      // Exec_Effect_Glare and effect_glare2/3.psh.
      // GenOverlayManager reserves 512x256 and 256x128. Mode 2
      // filters through both targets before the threshold pass.
      const down=u[1]&3,dimensions=sizes[down===1||down===2?2:1]
      const reduce=(input,dims)=>pass(input,u[1]&4?0:115,
        {pixel:new T.Vector2(1/input.width,1/input.height)},dims)
      let t=reduce(down===2?reduce(a,sizes[1]):a,dimensions)
      t=pass(t,116,{tint:rgb(u[2]),amount:f[9]},dimensions)
      for(let i=0;i<2;i++) if(f[5+i]>0) {
        const step=f[5+i]
        t=pass(t,118,{center:new T.Vector2(step,0),amount:1},dimensions)
        t=pass(t,118,{center:new T.Vector2(0,step*t.width/t.height),amount:f[7+i]},dimensions)
      }
      return pass(t,119,{b:a.texture,tint:rgb(u[3]),gain:rgb(u[4]),amount:f[10]})
    }
    let src
    function run(node) {
      if(!node) return src
      if(cache.has(node)) return cache.get(node)
      const {op}=node,code=op.code
      if(code===0xea||code===6) {
        const previous=src
        for(const input of node.inputs) src=run(input)
        cache.set(node,src)
        src=previous
        return cache.get(node)
      }
      const inputs=node.inputs.map(run)
      if(code===0xf0) {
        const {scene,eye,frame,filters}=node.stage
        let out=render(scene,eye,frame,src,node.stage.drawPasses)
        for(const fx of filters) out=filter(out,fx)
        cache.set(node,out)
        return out
      }
      if(code===0xeb) {
        const name=op.links[0],input=inputs.at(-1)
        if(input) {
          if(!saved.has(name)) saved.set(name,new T.WebGLRenderTarget(input.width,input.height))
          const rt=saved.get(name)
          copy(input,null,rt)
          material.capture(name,rt.texture)
        }
        return input||src
      }
      const f=animate(op,node.vars||[Array(4).fill(time*(level.bpm||60)/60)],level.splines,node.curve),u=new Uint32Array(f.buffer,f.byteOffset,f.length)
      const a=inputs[0]||src
      // GenOverlayManager::BlurOp halves the kernel until it reaches
      // half a pixel, then doubles it on each successive Blend4x pass.
      const dimensions=u[0]===5?[a.width,a.height]:sizes[u[0]]
      if(code===0xe3) {
        let radius=f[1],passes=0,input=a
        do {radius*=.5;passes++} while(passes<Math.min(12,u[4])&&radius>.5)
        const uniforms=mat.uniforms
        uniforms.kind.value=code
        uniforms.mode.value=u[3]&1
        uniforms.b.value=uniforms.c.value=a.texture
        while(passes--) {
          const output=!passes&&node===level.post?null:target(1,dimensions)
          uniforms.a.value=input.texture
          uniforms.pixel.value.set(1/input.width,1/input.height)
          uniforms.radius.value=radius
          uniforms.amount.value=passes&&!(u[3]&2)?64/255:Math.max(0,Math.min(255,Math.trunc(f[2]*64)))/255
          renderer.setRenderTarget(output)
          renderer.render(mesh,camera)
          input=output
          radius*=2
        }
        cache.set(node,input)
        return input
      }
      const output=node===level.post?null:target(1,dimensions)
      const params={
        a:a.texture,b:(inputs[1]||src).texture,c:(inputs[2]||src).texture,
        rect:new T.Vector4(),uvRect:new T.Vector4(),
        kind:code,mode:u[code===230?2:1],pixel:new T.Vector2(1/a.width,1/a.height),
        center:new T.Vector2(f[4]||0,f[5]||0),steps:Math.min(32,2**u[1]),
        tint:rgb(u[1]),gain:rgb(u[code===229?2:3]).multiplyScalar(4),
        radius:f[code===228?2:1],amount:code===228?f[3]:code===231?u[2]/255:(u[1]>>>24)/255
      }
      if(code===233) {
        const layer=material.layer(op.links[0],node)
        function rectangle(offset,flag) {
          const [x,y,w,h]=f.slice(offset,offset+4)
          return u[10]&flag?new T.Vector4(x-w/2,y-h/2,w,h):new T.Vector4(x,y,w-x,h-y)
        }
        params.rect=rectangle(1,16)
        params.uvRect=rectangle(5,32)
        params.b=layer.map||a.texture
        params.c=layer.userData.detail||a.texture
        params.firstUV=layer.map?.matrix||identity
        params.secondUV=layer.userData.detail?.matrix||identity
        params.detailMode=layer.userData.combine||0
        params.tint.set(layer.color.r,layer.color.g,layer.color.b)
        params.amount=layer.map?layer.opacity:0
        params.mode=(layer.userData.blend??1)|((u[10]&1)<<4)
      }
      if(code===236) params.center.set(f[3],f[4])
      if(code===236||code===237) params.amount=f[2]
      for(const key in params) mat.uniforms[key].value=params[key]
      renderer.setRenderTarget(output)
      renderer.render(mesh,camera)
      cache.set(node,output)
      return output
    }
    try {
      if(program) {
        src=target()
        renderer.setRenderTarget(src)
        renderer.clear()
        for(const output of program.outputs) src=run(output)
        copy(src,null,null)
      } else {
        src=render(scene,view,frame)
        if(level.post) run(level.post)
        else copy(src,null,null)
      }
    } finally {renderer.setRenderTarget(null)}
    return triangles
  }
  return {draw,dispose(){for(const t of [...targets,...saved.values()])t.dispose();quad.dispose();mat.dispose()}}
}
