// materials/material20_{zfill,tex,vcolor,light,envi}.psh. Opaque pixels
// can evaluate the passes together. Keep the separate samplers and clamp
// between passes as the original 8-bit render target does.
import * as T from 'three'
import {srt} from './animation.js'

const words=[8,9,10,11,16,17,18]
export function materialInputs(op,stores) {
  return words.map((word,slot)=>{
    const input=(op.u[word]>>24&3)-1
    return op.inputs[input]||stores.get(op.links[slot])
  })
}

function transform(op,word) {
  const {f,u}=op,m=new T.Matrix3()
  switch(u[word]>>12&15) {
    case 1: return m.scale(f[word+4],f[word+4])
    case 2: {
      const a=srt(f,24).elements
      return m.set(a[0],a[4],a[12],a[1],a[5],a[13],0,0,1)
    }
    case 3: {
      const c=Math.cos(f[35]),s=Math.sin(f[35])
      return m.set(f[33]*c,f[34]*s,f[36],-f[33]*s,f[34]*c,f[37],0,0,1)
    }
  }
  return m
}

export function material20(op,stores,readTexture,shadows) {
  const {u,f}=op,flags=u[0],inputs=materialInputs(op,stores)
  const maps=inputs.map((source,i)=>source&&readTexture(source,u[words[i]]))
  const mat=new T.MeshPhongMaterial({fog:false,toneMapped:false})
  const color=(col)=>new T.Color().setHex(col&0xffffff,T.LinearSRGBColorSpace)
  mat.color.copy(color(u[1]))
  mat.specular.copy(color(u[2]))
  mat.shininess=Math.max(.001,f[3])
  mat.userData.castShadow=!!(flags&16)
  mat.userData.werk20=true
  // Bitmap previews can use the same material on a single-sample target.
  if(maps[3]) mat.onBeforeRender=function(renderer) {
    const coverage=renderer.getRenderTarget()?.samples>1
    if(this.alphaToCoverage!==coverage) {
      this.alphaToCoverage=coverage
      this.needsUpdate=true
    }
  }
  mat.addEventListener('dispose',()=>{for(const map of maps) map?.dispose()})
  const mode=i=>u[8+i]>>16&15
  const key=[flags,!!shadows,maps.map(m=>+!!m).join(''),mode(1),mode(2),u[18]>>16].join('/')
  mat.customProgramCacheKey=()=>'werk20/'+key
  mat.onBeforeCompile=shader=>{
    const declarations=['varying vec2 werkUV;','uniform float burn;']
    shader.uniforms.burn={value:f[4]}
    if(shadows) {
      declarations.push('uniform sampler2D werkMask; uniform vec2 werkSize; uniform vec4 werkIndices;')
      shader.uniforms.werkMask=shadows.map
      shader.uniforms.werkSize=shadows.size
      shader.uniforms.werkIndices=shadows.indices
    }
    maps.forEach((map,i)=>{
      if(!map) return
      declarations.push('uniform sampler2D tex'+i+'; uniform mat3 uv'+i+';')
      shader.uniforms['tex'+i]={value:map}
      shader.uniforms['uv'+i]={value:transform(op,words[i])}
    })
    const sample=i=>'texture2D(tex'+i+',(uv'+i+'*vec3(werkUV,1.)).xy)'
    const layers=[]
    for(const i of [1,2]) if(maps[i]) {
      const expr=['base*detail','2.*base*detail','4.*base*detail','base+detail','base+detail-base*detail'][mode(i)]
      if(expr) layers.push('{vec3 detail='+sample(i)+'.rgb; base='+expr+';}')
    }
    shader.vertexShader='varying vec2 werkUV;\n'+shader.vertexShader.replace('#include <uv_vertex>','werkUV=uv;')
    shader.fragmentShader=declarations.join('\n')+'\n'+shader.fragmentShader.split('void main()')[0]+`
      void main() {
        float coverage=1.;
        ${maps[3]?`
          float mask=${sample(3)}.a;
          ${flags&256?'mask=8.*pow(clamp(mask-burn,0.,1.),.390625);':''}
          #ifdef ALPHA_TO_COVERAGE
            // Spread the original cutoff over one pixel at the mask edge.
            float w=max(.0001,.5*fwidth(mask));
            coverage=smoothstep(.5-w,.5+w,mask);
          #else
            if(mask<=.5) discard;
          #endif
          `:''}
        vec3 base=${maps[0]?sample(0)+'.rgb':'vec3(1.)'};
        ${layers.join('\n')}
        base=clamp(base,0.,1.);
        vec3 result=base*ambientLightColor;
        vec3 N=normalize(vNormal),eye=normalize(vViewPosition);
        vec3 surface=N;
        float strength=1.;
        ${maps[4]||maps[5]?`
          vec4 bump=${sample(maps[4]?4:5)};
          ${flags&128?'strength=bump.a;':''}
          vec3 slope=bump.rgb*2.-1.;
          ${maps[4]&&maps[5]?'slope+='+sample(5)+'.rgb*2.-1.;':''}
          ${flags&32||maps[4]&&maps[5]?'slope=normalize(slope);':''}
          vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
          vec2 sx=dFdx(werkUV),sy=dFdy(werkUV);
          vec3 axis=(dx*sy.y-dy*sx.y)*sign(sx.x*sy.y-sx.y*sy.x);
          if(dot(axis,axis)>1e-16) {
            vec3 T=normalize(axis);
            surface=N*slope.z+T*slope.x-cross(N,T)*slope.y;
          }`:''}
        #if NUM_POINT_LIGHTS > 0
          ${shadows?'vec4 shadow=texture2D(werkMask,gl_FragCoord.xy/werkSize);':''}
          for(int i=0;i<NUM_POINT_LIGHTS;i++) {
            PointLight lamp=pointLights[i];
            vec3 delta=lamp.position+vViewPosition;
            float falloff=1.-dot(delta,delta)/max(1e-10,lamp.distance*lamp.distance);
            ${shadows?`vec4 channel=1.-step(vec4(.5),abs(werkIndices-vec4(float(i))));
              falloff*=1.-dot(shadow,channel);`:''}
            if(falloff<=0.) continue;
            vec3 L=normalize(delta);
            vec3 contribution=base*diffuse*clamp(dot(surface,L),0.,1.);
            ${flags&1?`vec3 H=normalize(L+eye);
              contribution+=specular*strength*pow(clamp(dot(surface,H),0.,1.),shininess);`:''}
            contribution=clamp(contribution*lamp.color*falloff*RECIPROCAL_PI${flags&64?'*2.':''},0.,1.);
            result+=contribution${flags&4?'*(1.-result)':''};
          }
        #endif
        ${maps[6]?`
          vec3 D=normalize(${u[18]&0x20000?'surface':'N'});
          ${u[18]&0x10000?'D=inverseTransformDirection(reflect(eye,D),viewMatrix);':''}
          result+=texture2D(tex6,.5+vec2(.5,-.5)*D.xy).rgb*strength;`:''}
        gl_FragColor=vec4(clamp(result,0.,1.),coverage);
      }`
  }
  return mat
}
