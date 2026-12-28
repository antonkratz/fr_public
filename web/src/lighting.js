import * as T from 'three'

export function colorBytes(value) {
  return [(value>>16&255)/255,(value>>8&255)/255,(value&255)/255]
}

// Long floor triangles can span several lamps with no vertex near any
// of them. Estimate the missing local spill from the luminous mesh bounds.
export function lampPositions(items,stores) {
  const lamps=[]
  for(const {geo,material:key,m} of items) {
    const op=stores.get(key)
    // Opaque environment pass with no diffuse response.
    if(!geo||op?.code!==0xd0||(op.u[48]&0x8010)!==0x8010||op.u[52]) continue
    if(!geo.boundingSphere) geo.computeBoundingSphere()
    const {center,radius}=geo.boundingSphere.clone().applyMatrix4(m)
    center.z*=-1
    lamps.push({center,radius:Math.min(1,radius)})
  }
  if(!lamps.length) return null
  const positions=Array.from({length:Math.min(lamps.length,12)},()=>new T.Vector4())
  return {positions,update(camera) {
    for(const l of lamps) l.distance=l.center.distanceToSquared(camera.position)
    lamps.sort((a,b)=>a.distance-b.distance)
    for(let i=0;i<positions.length;i++) {
      const {center,radius}=lamps[i]
      positions[i].copy(center).setW(1).applyMatrix4(camera.matrixWorldInverse).setW(radius*radius)
    }
  }}
}

// Engine_::AddLightJob ranks visible light spheres by apparent size.
// Keep the pool order identical for shading and stencil mask generation.
export function updateLights(lights,pool,camera) {
  camera.updateMatrixWorld()
  const frustum=new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  const sphere=new T.Sphere()
  for(const l of lights) {
    const d=l.pos.distanceTo(camera.position)
    l.fade=T.MathUtils.clamp((45-d)/10,0,1)
    l.rank=l.fade && l.power>=1/255 && frustum.intersectsSphere(sphere.set(l.pos,l.range))
      ? l.range/Math.max(d,.1) : 0
  }
  lights.sort((a,b)=>b.rank-a.rank)
  pool.forEach((light,i)=>{
    const l=lights[i]
    light.position.copy(l.pos)
    light.color.setHex(l.light,T.LinearSRGBColorSpace)
    light.intensity=l.rank?Math.PI*l.power*l.fade:0
    light.distance=l.range
    light.decay=0
  })
}

// genmaterial.cpp draws ambient + vertex color, adds the visible point
// lights, then multiplies by the texture at 2x. All passes use byte RGB.
// Convert once at the end so three.js can still handle the output target.
export function legacyMaterial(mat,ambient,lit,diffuse=[1,1,1],dynamic=true,shadows=null,lamps=null,byteColor=false,textured=true) {
  mat.userData.legacyLighting={ambient,lit,diffuse,dynamic}
  mat.toneMapped=false
  const count=lamps?.length||0
  mat.customProgramCacheKey=()=>`werk-${lit}-${dynamic}-${!!shadows}-${count}-${byteColor}-${textured}`
  mat.onBeforeCompile=shader=>{
    shader.uniforms.werkAmbient={value:new T.Color(...ambient)}
    shader.uniforms.werkDiffuse={value:new T.Color(...diffuse)}
    if(lamps) shader.uniforms.werkLamps={value:lamps}
    if(shadows) {
      shader.uniforms.werkMask=shadows.map
      shader.uniforms.werkSize=shadows.size
      shader.uniforms.werkIndices=shadows.indices
    }
    // material11.cpp uses ModelSpace.TransR for light and eye positions.
    // Its transpose preserves authored scale, unlike a matrix inverse.
    if(byteColor) shader.vertexShader='varying vec3 werkPosition;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      #ifdef USE_INSTANCING
        werkPosition=(instanceMatrix*vec4(transformed,1.)).xyz;
      #else
        werkPosition=transformed;
      #endif
    `)
    shader.fragmentShader=`
      ${byteColor?'varying vec3 werkPosition; uniform mat4 modelViewMatrix;':''}
      uniform vec3 werkAmbient, werkDiffuse;
      uniform sampler2D werkMask;
      uniform vec2 werkSize;
      uniform vec4 werkIndices;
      #define WERK_LAMPS ${count}
      #define WERK_SHADOWS ${shadows?1:0}
      #if WERK_LAMPS > 0
        uniform vec4 werkLamps[WERK_LAMPS];
      #endif
      ${shader.fragmentShader.split('#include <lights_phong_fragment>')[0].replace('#include <color_fragment>','')}
      vec3 result=diffuseColor.rgb;
      #if ${lit?1:0}
        vec3 light=werkAmbient;
        #ifdef USE_COLOR
          light+=clamp(vColor.rgb,0.,1.);
        #endif
        #if ${dynamic?1:0} && NUM_POINT_LIGHTS > 0
          #if WERK_SHADOWS
            vec4 mask=texture2D(werkMask,gl_FragCoord.xy/werkSize);
          #endif
          ${byteColor?`
            mat3 basis=mat3(modelViewMatrix);
            vec3 surface=normalize(normal*basis);
            vec3 eye=-modelViewMatrix[3].xyz*basis-werkPosition;
          `:'vec3 surface=normal,eye=vViewPosition;'}
          for(int i=0;i<NUM_POINT_LIGHTS;i++) {
            PointLight source=pointLights[i];
            vec3 delta=${byteColor?'source.position*basis+eye':'source.position+eye'};
            float range2=source.distance*source.distance;
            float d2=dot(delta,delta);
            if(d2>=range2) continue;
            // MakeAttenuationVolume in _start.cpp spans 32 texels with
            // one border texel at either end of the light diameter.
            float amount=max(0.,1.-d2/range2*${byteColor?'(32.*32.)/(30.*30.)':'1.'});
            #if WERK_SHADOWS
              vec4 channel=1.-step(vec4(.5),abs(werkIndices-vec4(float(i))));
              amount*=1.-dot(mask,channel);
            #endif
            vec3 dir=normalize(delta);
            float lambert=max(dot(surface,dir),0.);
            vec3 halfDir=normalize(dir+normalize(eye));
            float highlight=pow(max(dot(surface,halfDir),0.),shininess);
            // material11.psh multiplies its ps.1.1 colour constant by
            // attenuation before applying the diffuse dot product.
            vec3 diffuseLight=source.color*RECIPROCAL_PI*werkDiffuse;
            ${byteColor?'diffuseLight=clamp(diffuseLight,0.,1.);':''}
            light+=amount*(diffuseLight*lambert+source.color*RECIPROCAL_PI*specular*specularStrength*highlight);
          }
        #endif
        result*=${textured?'2.':'1.'}*clamp(light,0.,1.);
        #if WERK_LAMPS > 0
          float spill=0.;
          for(int i=0;i<WERK_LAMPS;i++) {
            vec3 offset=werkLamps[i].xyz+vViewPosition;
            float r2=werkLamps[i].w;
            spill=max(spill,r2/(.001+dot(offset,offset)+r2));
          }
          result+=vec3(1.,.67,.29)*spill*spill*(.4+diffuseColor.rgb);
        #endif
      #endif
      vec3 outgoingLight=${byteColor?'clamp(result,0.,1.)':'sRGBTransferEOTF(vec4(clamp(result,0.,1.),1.)).rgb'};
      #include <opaque_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`
  }
  return mat
}
