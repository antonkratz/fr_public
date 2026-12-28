import * as T from 'three'

// Weld texture seams before finding silhouette edges. The original engine
// keeps this adjacency alongside each mesh's shadow job.
export function shadowTopology(geo) {
  const p=geo.attributes.position,index=geo.index,vertices=[],faces=[],edges=new Map(),weld=new Map()
  const vertex=i=>{
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const key=[x,y,z].map(v=>Math.round(v*100000)).join(',')
    if(!weld.has(key)) {weld.set(key,vertices.length);vertices.push(new T.Vector3(x,y,z))}
    return weld.get(key)
  }
  const count=index?index.count:p.count
  for(let i=0;i+2<count;i+=3) {
    const ids=[0,1,2].map(j=>vertex(index?index.getX(i+j):i+j))
    const [a,b,c]=ids.map(j=>vertices[j])
    const normal=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a))
    if(normal.lengthSq()<1e-16) continue
    const face=faces.length
    faces.push({ids,normal})
    for(let j=0;j<3;j++) {
      const a=ids[j],b=ids[(j+1)%3],key=a<b?`${a},${b}`:`${b},${a}`
      if(!edges.has(key)) edges.set(key,[])
      edges.get(key).push({face,a,b})
    }
  }
  const adjacent=[...edges.values()]
  return {vertices,faces,edges:adjacent,closed:adjacent.every(pair=>pair.length===2)}
}

// A closed volume is needed for the depth-fail stencil test, including when
// the camera or its near plane is inside a shadow.
export function shadowVolume(topology,light,distance=10000) {
  const {vertices,faces,edges}=topology,n=vertices.length,positions=new Float32Array(n*6),indices=[]
  for(let i=0;i<n;i++) {
    const v=vertices[i],d=v.clone().sub(light)
    if(d.lengthSq()<1e-20) d.set(0,1,0)
    d.normalize().multiplyScalar(distance).add(v)
    v.toArray(positions,i*3)
    d.toArray(positions,(i+n)*3)
  }
  const front=faces.map(({ids,normal})=>normal.dot(light)>normal.dot(vertices[ids[0]]))
  // UpdateShadowCacheJob places each triangle on one cap. Start the
  // volume behind the caster to keep its lit surface out of the stencil.
  // An open surface has no back faces to form the near cap.
  for(let i=0;i<faces.length;i++) {
    const [a,b,c]=faces[i].ids
    if(front[i]) {
      indices.push(c+n,b+n,a+n)
      if(!topology.closed) indices.push(a,b,c)
    } else if(topology.closed) indices.push(c,b,a)
  }
  for(const adjacent of edges) for(const edge of adjacent) {
    if(!front[edge.face]) continue
    if(adjacent.some(other=>other!==edge && front[other.face] && other.a===edge.b && other.b===edge.a)) continue
    const {a,b}=edge
    indices.push(a,a+n,b+n,a,b+n,b)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setIndex(indices)
  return geo
}

// Build one volume buffer per batch. Each placement has its own silhouette
// because its local light position differs. The mesh and the light are
// usually stationary throughout a shot, so cache the combined buffer.
function instanceVolumes(mesh,topology,light) {
  const stride=topology.vertices.length*2
  const positions=new Float32Array(mesh.count*stride*3),indices=[]
  const m=new T.Matrix4(),inverse=new T.Matrix4(),p=new T.Vector3()
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,m)
    p.copy(light).applyMatrix4(inverse.copy(m).invert())
    const volume=shadowVolume(topology,p)
    volume.attributes.position.applyMatrix4(m)
    positions.set(volume.attributes.position.array,i*stride*3)
    for(const index of volume.index.array) indices.push(index+i*stride)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  geo.setIndex(indices)
  return geo
}

// The four channels hold one stencil mask each, matching the original game's
// maximum of four active shadow lights. Point-light indices refer to the pool
// in the same order that it was added to the scene.
export function shadowRenderer(renderer,{scale=1}={}) {
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true,stencilBuffer:true})
  target.texture.minFilter=target.texture.magFilter=T.NearestFilter
  const uniforms={map:{value:target.texture},size:{value:new T.Vector2(1,1)},indices:{value:new T.Vector4(-1,-1,-1,-1)}}
  const depth=new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false})
  const stencil=side=>new T.MeshBasicMaterial({side,colorWrite:false,depthWrite:false,depthTest:true,
    stencilWrite:true,stencilFunc:T.AlwaysStencilFunc,stencilRef:0,
    stencilFail:T.KeepStencilOp,stencilZPass:T.KeepStencilOp,
    stencilZFail:side===T.FrontSide?T.DecrementWrapStencilOp:T.IncrementWrapStencilOp})
  const front=stencil(T.FrontSide),back=stencil(T.BackSide)
  const overlay=new T.ShaderMaterial({depthTest:false,depthWrite:false,transparent:true,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneFactor,
    stencilWrite:true,stencilFunc:T.NotEqualStencilFunc,stencilRef:0,stencilFuncMask:255,
    stencilFail:T.KeepStencilOp,stencilZFail:T.KeepStencilOp,stencilZPass:T.KeepStencilOp,
    uniforms:{channel:{value:new T.Vector4()}},
    vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform vec4 channel; void main(){gl_FragColor=channel;}'})
  const screen=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2),overlay)
  quad.frustumCulled=false
  screen.add(quad)
  const screenCamera=new T.Camera(),volumes=new T.Scene(),topologies=new WeakMap(),cache=new Map(),assets=new Set()
  const inverse=new T.Matrix4(),local=new T.Vector3(),sphere=new T.Sphere(),size=new T.Vector2()
  const clearColor=new T.Color()
  let frame=0
  function volume(mesh,light,slot) {
    if(!topologies.has(mesh.geometry)) topologies.set(mesh.geometry,shadowTopology(mesh.geometry))
    let entries=cache.get(mesh)
    if(!entries) {entries=new Map();cache.set(mesh,entries)}
    inverse.copy(mesh.matrixWorld).invert()
    local.copy(light.position).applyMatrix4(inverse)
    let entry=entries.get(slot)
    if(!entry) {
      entry={mesh:new T.Mesh(new T.BufferGeometry(),front),light:new T.Vector3(Infinity,Infinity,Infinity)}
      entry.mesh.frustumCulled=false
      entry.mesh.matrixAutoUpdate=false
      entries.set(slot,entry)
    }
    if(!entry.light.equals(local)||entry.version!==mesh.instanceMatrix?.version) {
      if(entry.mesh.geometry) {assets.delete(entry.mesh.geometry);entry.mesh.geometry.dispose()}
      const topology=topologies.get(mesh.geometry)
      entry.mesh.geometry=mesh.isInstancedMesh?instanceVolumes(mesh,topology,local):shadowVolume(topology,local)
      entry.version=mesh.instanceMatrix?.version
      assets.add(entry.mesh.geometry)
      entry.light.copy(local)
    }
    entry.mesh.matrix.copy(mesh.matrixWorld)
    entry.used=frame
    return entry.mesh
  }
  // RenderPaintJobs clears the stencil after each light. End the
  // lifetime of its mask at the same pass boundary, even if the next
  // pass uses the very same material and light.
  function drawPasses(scene,camera,pool,lights,output,flags) {
    uniforms.indices.value.setScalar(-1)
    const objects=[],passes=new Set(),casters=new Map()
    if(!(flags&48)&&lights.some(p=>p.lightFlags&2)) scene.traverseVisible(obj=>{
      if(!obj.isMesh&&!obj.isLine&&!obj.isPoints) return
      objects.push(obj)
      passes.add(obj.renderOrder>>1)
      if(!obj.castShadow) return
      const pass=obj.userData.shadowPass??(obj.renderOrder>>1)
      if(!casters.has(pass)) casters.set(pass,[])
      casters.get(pass).push(obj)
    })
    if(!casters.size) {
      renderer.render(scene,camera)
      return renderer.info.render.triangles
    }
    let triangles=0
    try {
      for(const pass of [...passes].sort((a,b)=>a-b)) {
        for(const obj of objects) obj.visible=(obj.renderOrder>>1)===pass
        if(casters.has(pass)) draw(scene,camera,pool,lights,output,casters.get(pass))
        else uniforms.indices.value.setScalar(-1)
        renderer.render(scene,camera)
        triangles+=renderer.info.render.triangles
      }
    } finally {
      for(const obj of objects) obj.visible=true
    }
    return triangles
  }
  function draw(scene,camera,pool,lights,output,passCasters) {
    frame++
    if(frame%120===0) for(const [mesh,entries] of cache) {
      for(const [slot,entry] of entries) if(frame-entry.used>300) {
        assets.delete(entry.mesh.geometry)
        entry.mesh.geometry.dispose()
        entries.delete(slot)
      }
      if(!entries.size) cache.delete(mesh)
    }
    const selected=[]
    for(let i=0;i<pool.length&&selected.length<4;i++)
      if(lights[i]?.lightFlags&2 && pool[i].intensity>0 && pool[i].distance>0 &&
        pool[i].position.distanceTo(camera.position)<camera.far+pool[i].distance) selected.push(i)
    uniforms.indices.value.set(-1,-1,-1,-1)
    if(!selected.length) return
    if(output) size.set(output.width,output.height)
    else renderer.getDrawingBufferSize(size)
    target.setSize(Math.max(1,Math.floor(size.x*scale)),Math.max(1,Math.floor(size.y*scale)))
    uniforms.size.value.copy(size)
    const oldTarget=renderer.getRenderTarget(),oldAuto=renderer.autoClear,oldBackground=scene.background,oldOverride=scene.overrideMaterial
    const oldAlpha=renderer.getClearAlpha()
    renderer.getClearColor(clearColor)
    renderer.autoClear=false
    scene.updateMatrixWorld(true)
    const casters=passCasters||[],hidden=[]
    scene.traverseVisible(obj=>{
      if(!obj.isMesh) return
      if(!passCasters&&obj.castShadow&&obj.geometry?.attributes.position) casters.push(obj)
      if(!output) {
        if(!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere()
        sphere.copy(obj.geometry.boundingSphere).applyMatrix4(obj.matrixWorld)
      }
      if(obj.material?.depthWrite===false||(!output&&(obj.isInstancedMesh||sphere.distanceToPoint(camera.position)>camera.far))) hidden.push(obj)
    })
    try {
      renderer.setRenderTarget(target)
      renderer.setClearColor(0,0)
      renderer.clear(true,true,true)
      scene.background=null
      scene.overrideMaterial=depth
      for(const obj of hidden) obj.visible=false
      renderer.render(scene,camera)
      for(const obj of hidden) obj.visible=true
      scene.overrideMaterial=oldOverride
      for(let channel=0;channel<selected.length;channel++) {
        const i=selected[channel],light=pool[i]
        uniforms.indices.value.setComponent(channel,i)
        renderer.clear(false,false,true)
        volumes.clear()
        for(const mesh of casters) {
          const bounds=mesh.isInstancedMesh?mesh:mesh.geometry
          if(!bounds.boundingSphere) bounds.computeBoundingSphere()
          sphere.copy(bounds.boundingSphere).applyMatrix4(mesh.matrixWorld)
          if(sphere.distanceToPoint(light.position)>light.distance) continue
          volumes.add(volume(mesh,light,i))
        }
        volumes.overrideMaterial=front
        renderer.render(volumes,camera)
        volumes.overrideMaterial=back
        renderer.render(volumes,camera)
        overlay.uniforms.channel.value.set(channel===0?1:0,channel===1?1:0,channel===2?1:0,channel===3?1:0)
        renderer.render(screen,screenCamera)
      }
    } finally {
      volumes.clear()
      for(const obj of hidden) obj.visible=true
      scene.overrideMaterial=oldOverride
      scene.background=oldBackground
      renderer.setRenderTarget(oldTarget)
      renderer.setClearColor(clearColor,oldAlpha)
      renderer.autoClear=oldAuto
    }
  }
  function dispose() {
    for(const geo of assets) geo.dispose()
    target.dispose();depth.dispose();front.dispose();back.dispose();quad.geometry.dispose();overlay.dispose()
  }
  function release(mesh) {
    for(const entry of cache.get(mesh)?.values()||[]) {
      assets.delete(entry.mesh.geometry)
      entry.mesh.geometry.dispose()
    }
    cache.delete(mesh)
  }
  return {uniforms,draw,drawPasses,release,dispose}
}
