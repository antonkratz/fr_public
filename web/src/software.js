// Canvas fallback for browsers that cannot allocate a WebGL 2 context.
// Use the same three.js scene, camera, transforms and texture bytes. Lighting
// is per vertex and the depth buffer stores reciprocal camera distance.
import * as T from 'three'

const stride=10 // camera x, y, distance, u, v, red, green, blue, mask u, v
function blend(mode,s,d,a) {
  switch(mode) {
    case 1: return d+(s-d)*a
    case 2: return s+d
    case 3: return s*d/255
    case 4: return 2*s*d/255
    case 5: return s+d-s*d/255
    case 6: return d-s
    case 7: return s+d-2*s*d/255
    default: return s
  }
}
function coord(x,size,clamp) {
  return clamp?Math.min(size-1,Math.max(0,Math.floor(x))):Math.floor(x)&(size-1)
}
const srgb=x=>Math.round(255*new T.Color(x,x,x).convertLinearToSRGB().r)
const linear=Float32Array.from({length:256},(_,i)=>new T.Color(i*0x010101).r)
const display=Uint8ClampedArray.from({length:4096},(_,i)=>{
  const x=i/512
  return srgb(Math.min(1,x*(2.51*x+.03)/(x*(2.43*x+.59)+.14)))
})
const encode=x=>display[Math.min(4095,Math.max(0,x*512|0))]

// Downsample once per texture. Select a level using the projected area of
// each triangle to keep distant repeating tiles from flickering in motion.
const pyramids=new WeakMap()
function mip(map,level) {
  if(!level) return map.image
  if(!pyramids.has(map)) pyramids.set(map,[map.image])
  const levels=pyramids.get(map)
  while(levels.length<=level && levels.at(-1).width>1) {
    const source=levels.at(-1),width=source.width/2
    const data=new Uint8Array(width*width*4),src=source.data
    for(let y=0;y<width;y++) for(let x=0;x<width;x++) {
      const j=(y*width+x)*4,i=8*(y*source.width+x),below=i+4*source.width
      for(let c=0;c<4;c++)
        data[j+c]=(src[i+c]+src[i+c+4]+src[below+c]+src[below+c+4]+2)>>2
    }
    levels.push({data,width})
  }
  return levels[Math.min(level,levels.length-1)]
}

export function softwareRenderer(canvas) {
  const context=canvas.getContext('2d',{alpha:false})
  if(!context) throw Error('Could not start WebGL 2 or Canvas 2D. Close other graphics tabs and reload.')
  const info={render:{triangles:0}}
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),normal=new T.Matrix3()
  const pos=new T.Vector3(),dir=new T.Vector3(),eye=new T.Vector3(),lights=[]
  let width,height,buffer,depth,ratio=1,near,far,fx,fy,cx,cy,fog,fogRGB
  let left,top,right,bottom
  let mirrored=false
  let vertices=new Float32Array(0)
  const clip=new Float32Array(4*stride)

  function resize(w,h) {
    width=canvas.width=Math.max(1,Math.floor(w*ratio))
    height=canvas.height=Math.max(1,Math.floor(h*ratio))
    buffer=context.createImageData(width,height)
    depth=new Float32Array(width*height)
  }

  // Project after clipping. Store attributes divided by distance so that
  // interpolation stays perspective correct across large wall triangles.
  function project(a,i) {
    const q=1/a[i+2]
    a[i]=cx+a[i]*fx*q
    a[i+1]=cy-a[i+1]*fy*q
    a[i+2]=q
    for(let k=3;k<stride;k++) a[i+k]*=q
  }
  function triangle(a,i,j,k,mat) {
    const x=a[i],y=a[i+1],bx=a[j],by=a[j+1],cx=a[k],cy=a[k+1]
    const x0=Math.max(left,Math.ceil(Math.min(x,bx,cx)-.5)),x1=Math.min(right-1,Math.floor(Math.max(x,bx,cx)-.5))
    const y0=Math.max(top,Math.ceil(Math.min(y,by,cy)-.5)),y1=Math.min(bottom-1,Math.floor(Math.max(y,by,cy)-.5))
    if(x0>x1||y0>y1) return
    const area=(bx-x)*(cy-y)-(by-y)*(cx-x)
    if(Math.abs(area)<1e-6) return
    const front=(area<0)!==mirrored
    if(mat.side!==T.DoubleSide&&front!==(mat.side===T.FrontSide)) return
    info.render.triangles++
    const dx=(by-cy)/area,dy=(cx-bx)/area,ex=(cy-y)/area,ey=(x-cx)/area
    const map=mat.map,out=buffer.data
    let img=map?.image
    if(map?.generateMipmaps) {
      const s=a[i+3]/a[i+2],t=a[i+4]/a[i+2]
      const uvArea=(a[j+3]/a[j+2]-s)*(a[k+4]/a[k+2]-t)-(a[k+3]/a[k+2]-s)*(a[j+4]/a[j+2]-t)
      const footprint=Math.abs(uvArea/area)*(map.repeat.x*img.width)**2
      if(footprint>2) img=mip(map,Math.round(.5*Math.log2(footprint)))
    }
    const tex=img?.data,mode=mat.userData.blend
    const mask=mat.alphaMap?.image,maskScale=mask&&mask.width*mat.alphaMap.repeat.x
    const clamp=map?.wrapS===T.ClampToEdgeWrapping
    // A shared edge belongs to exactly one of the two triangles.
    const edge=(x,y)=>y>0||(!y&&x>0)
    const eu=edge(dx,dy),ev=edge(ex,ey),ew=edge(-dx-ex,-dy-ey)
    const size=img?.width||1,scale=size*(map?.repeat.x??1)
    for(let py=y0;py<=y1;py++) {
      let u=dx*(x0+.5-cx)+dy*(py+.5-cy),v=ex*(x0+.5-cx)+ey*(py+.5-cy)
      for(let px=x0;px<=x1;px++,u+=dx,v+=ex) {
        const w=1-u-v
        if(u< -1e-9||v< -1e-9||w< -1e-9) continue
        if((u<1e-9&&!eu)||(v<1e-9&&!ev)||(w<1e-9&&!ew)) continue
        if(mat.wireframe&&Math.min(u,v,w)>.025) continue
        const q=u*a[i+2]+v*a[j+2]+w*a[k+2],p=py*width+px
        if(q<1/far) continue
        if(mat.depthTest&&mat.depthFunc!==T.AlwaysDepth) {
          if(mat.depthFunc===T.EqualDepth?Math.fround(q)!==depth[p]:Math.fround(q)<depth[p]) continue
        }
        const z=1/q
        let t=0
        if(tex) {
          const tx=coord((u*a[i+3]+v*a[j+3]+w*a[k+3])*scale*z,size,clamp)
          const ty=coord((u*a[i+4]+v*a[j+4]+w*a[k+4])*scale*z,size,clamp)
          t=(ty*size+tx)*4
          if(tex[t+3]<mat.alphaTest*255) continue
        }
        if(mat.depthWrite) depth[p]=q
        const alpha=mat.opacity*(tex?tex[t+3]/255:1)
        let weight=1
        if(mask) {
          const limit=mat.alphaMap.wrapS===T.ClampToEdgeWrapping
          const x=coord((u*a[i+8]+v*a[j+8]+w*a[k+8])*maskScale*z,mask.width,limit)
          const y=coord((u*a[i+9]+v*a[j+9]+w*a[k+9])*maskScale*z,mask.width,limit)
          weight=mask.data[4*(y*mask.width+x)+3]/255
        }
        const fade=!mat.fog||!fog?1:fog.isFog?1-T.MathUtils.smoothstep(z,fog.near,fog.far):
          Math.exp(-fog.density*fog.density*z*z)
        for(let c=0;c<3;c++) {
          const light=(u*a[i+5+c]+v*a[j+5+c]+w*a[k+5+c])*z
          const value=tex?tex[t+c]:255
          const lit=mat.userData.legacyLighting?value*light:mat.toneMapped?encode(linear[value]*light):value
          const src=Math.min(255,lit*weight*fade+fogRGB[c]*(1-fade))
          out[4*p+c]=mode?blend(mode,src,out[4*p+c],alpha):src
        }
      }
    }
  }

  function clipped(a,i,j,k,mat) {
    let count=0,prev=k
    for(const curr of [i,j,k]) {
      const z=a[curr+2],old=a[prev+2]
      if((z<near)!==(old<near)) {
        const t=(near-old)/(z-old)
        for(let h=0;h<stride;h++) clip[count+h]=a[prev+h]+t*(a[curr+h]-a[prev+h])
        count+=stride
      }
      if(z>=near) {
        clip.set(a.subarray(curr,curr+stride),count)
        count+=stride
      }
      prev=curr
    }
    for(let h=0;h<count;h+=stride) project(clip,h)
    if(count>=3*stride) triangle(clip,0,stride,2*stride,mat)
    if(count===4*stride) triangle(clip,0,2*stride,3*stride,mat)
  }

  function render(scene,camera,view,layer=false) {
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    near=camera.near
    far=camera.far
    const rect=view?.window||[0,0,1,1],p=camera.projectionMatrix.elements
    left=Math.floor(rect[0]*width)
    top=Math.floor(rect[1]*height)
    right=Math.ceil(rect[2]*width)
    bottom=Math.ceil(rect[3]*height)
    fx=(right-left)*.5*p[0]
    fy=(bottom-top)*.5*p[5]
    cx=left+(right-left)*.5*(1-p[8])
    cy=top+(bottom-top)*.5*(1+p[9])
    fog=scene.fog
    const color=fog?.color.getHex()||0
    fogRGB=[color>>16,color>>8&255,color&255]
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const flags=view?.flags??3
    if(flags&2&&!layer) depth.fill(0)
    info.render.triangles=0
    const bg=scene.background?.getHex()??0,out=buffer.data
    for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
      const i=4*(y*width+x),inside=x>=left&&x<right&&y>=top&&y<bottom
      if(layer&&!inside) continue
      if(layer&&flags&2) depth[y*width+x]=0
      if(inside&&!(flags&1)) continue
      const rgb=inside?bg:0
      out[i]=rgb>>16;out[i+1]=rgb>>8&255;out[i+2]=rgb&255;out[i+3]=255
    }
    lights.length=0
    scene.traverseVisible(obj=>{
      if(obj.isPointLight) lights.push({pos:obj.position.clone().applyMatrix4(camera.matrixWorldInverse),light:obj})
    })
    const queue=[]
    scene.traverseVisible(obj=>{
      if(!obj.isMesh||!frustum.intersectsObject(obj)) return
      if(obj.isInstancedMesh) {
        const {geometry,material,renderOrder}=obj
        if(!geometry.boundingSphere) geometry.computeBoundingSphere()
        const sphere=new T.Sphere(),m=new T.Matrix4()
        for(let i=0;i<obj.count;i++) {
          obj.getMatrixAt(i,m)
          m.premultiply(obj.matrixWorld)
          sphere.copy(geometry.boundingSphere).applyMatrix4(m)
          if(frustum.intersectsSphere(sphere)) queue.push({
            obj:{geometry,material,renderOrder,matrixWorld:m.clone()},
            transparent:!!material.transparent,z:sphere.center.applyMatrix4(camera.matrixWorldInverse).z})
        }
        return
      }
      const transparent=!!obj.material.transparent
      const z=transparent?pos.copy(obj.geometry.boundingSphere.center).applyMatrix4(obj.matrixWorld)
        .applyMatrix4(camera.matrixWorldInverse).z:0
      queue.push({obj,transparent,z})
    })
    queue.sort((a,b)=>a.transparent-b.transparent||a.obj.renderOrder-b.obj.renderOrder||a.z-b.z)
    for(const {obj} of queue) {
      mirrored=obj.matrixWorld.determinant()<0
      const geo=obj.geometry,mat=obj.material,{position,uv,normal:n,color}=geo.attributes
      const werk=mat.userData.legacyLighting
      const length=position.count*stride
      if(vertices.length<length*2) vertices=new Float32Array(length*2)
      const a=vertices
      matrix.multiplyMatrices(camera.matrixWorldInverse,obj.matrixWorld)
      normal.getNormalMatrix(matrix)
      // Keep the unprojected copy only for triangles crossing the near plane.
      const raw=vertices.subarray(length,length*2)
      let crosses=false
      for(let v=0,i=0;v<position.count;v++,i+=stride) {
        pos.fromBufferAttribute(position,v).applyMatrix4(matrix)
        a[i]=pos.x;a[i+1]=pos.y;a[i+2]=-pos.z
        if(-pos.z<near) crosses=true
        a[i+3]=uv?.getX(v)||0;a[i+4]=uv?.getY(v)||0
        if(mat.userData.envi) {
          a[i+8]=a[i+3];a[i+9]=a[i+4]
          dir.fromBufferAttribute(n,v).applyNormalMatrix(normal)
          if(mat.userData.envi===2) dir.copy(eye.copy(pos).normalize().reflect(dir))
          a[i+3]=.5+.5*dir.x;a[i+4]=.5-.5*dir.y
        }
        if(mat.isMeshBasicMaterial) {
          mat.color.toArray(a,i+5)
          continue
        }
        dir.fromBufferAttribute(n,v).applyNormalMatrix(normal)
        let r=werk?0:.16,g=werk?0:.16,b=werk?0:.17
        for(const {pos:l,light} of lights) {
          if(!light.intensity) continue
          const x=l.x-pos.x,y=l.y-pos.y,z=l.z-pos.z,d=Math.hypot(x,y,z)
          if(d>=light.distance) continue
          const falloff=werk?1-(d/light.distance)**2:(1-(d/light.distance)**4)**2/Math.max(.25,d**light.decay)
          const amount=Math.abs(x*dir.x+y*dir.y+z*dir.z)/Math.max(.01,d)*light.intensity*falloff/Math.PI
          r+=amount*light.color.r;g+=amount*light.color.g;b+=amount*light.color.b
        }
        if(werk) {
          for(let c=0;c<3;c++) {
            const direct=werk.dynamic?werk.diffuse[c]*(c===0?r:c===1?g:b):0
            const sum=werk.ambient[c]+(color?.getComponent(v,c)??0)+direct
            a[i+5+c]=werk.lit?2*Math.max(0,Math.min(1,sum)):1
          }
          continue
        }
        const glow=mat.emissiveIntensity||0
        a[i+5]=(mat.emissive?.r??0)*glow+mat.color.r*r*(color?.getX(v)??1)
        a[i+6]=(mat.emissive?.g??0)*glow+mat.color.g*g*(color?.getY(v)??1)
        a[i+7]=(mat.emissive?.b??0)*glow+mat.color.b*b*(color?.getZ(v)??1)
      }
      if(crosses) raw.set(a.subarray(0,length))
      for(let i=0;i<length;i+=stride) if(a[i+2]>=near) project(a,i)
      const idx=geo.index?.array
      for(let t=0;t<(idx?.length??position.count);t+=3) {
        const i=(idx?idx[t]:t)*stride,j=(idx?idx[t+1]:t+1)*stride,k=(idx?idx[t+2]:t+2)*stride
        if(crosses&&(raw[i+2]<near||raw[j+2]<near||raw[k+2]<near)) {
          if(raw[i+2]>=near||raw[j+2]>=near||raw[k+2]>=near) clipped(raw,i,j,k,mat)
        } else triangle(a,i,j,k,mat)
      }
    }
    context.putImageData(buffer,0,0)
  }
  return {info,render,setPixelRatio(r){ratio=r},setSize:resize,
    setAnimationLoop(draw){function loop(t){draw(t);requestAnimationFrame(loop)}requestAnimationFrame(loop)}}
}
