// Native fixtures call original entry points directly. No opcodes, parameter
// packing, cached graph evaluation or WebAssembly bindings from api.cpp.
#include <stdio.h>
#include <initializer_list>

static void emit(const void *p,size_t bytes) {
  if(fwrite(p,1,bytes,stdout)!=bytes) abort();
}
template<class T> static void emit(const T &value) { emit(&value,sizeof(value)); }
static void pixels(GenBitmap *b) {
  sVERIFY(b && b->Size==1024);
  emit(b->Data,b->Size*8);
}
static void textures() {
  const unsigned a=0xff203245,b=0xffe2ba88,c=0xff789ace;
  auto base=[=](){auto *p=Bitmap_Gradient(5,5,a,b,.25f,.125f,1,0); p->AddRef(); return p;};
  auto layer=[=](){auto *p=Bitmap_Flat(5,5,c); p->AddRef(); return p;};
  pixels(layer());
  pixels(base());
  for(int mode=0;mode<4;mode++)
    pixels(Bitmap_Perlin(5,5,1,4,.625f,77,mode,1.25f,1,a,b));
  pixels(Bitmap_Cell(5,5,a,b,c,19,43,2,1,3,.05f,42,.5f));
  pixels(Bitmap_Bricks(5,5,a,b,c,.15f,.1f,6,3,77,23,8,.5f,1));
  for(int mode=0;mode<=5;mode++) pixels(Bitmap_Color(base(),mode,c));
  for(int mode=0;mode<=10;mode++) pixels(Bitmap_Merge(mode,2,base(),layer()));
  for(int mode=0;mode<4;mode++) pixels(Bitmap_Mask(base(),layer(),base(),mode));
  for(int mode=0;mode<=1;mode++)
    pixels(Bitmap_GlowRect(base(),.2f,.5f,.3f,.4f,.1f,.15f,c,.9f,1,1,mode));
  pixels(Bitmap_Dots(base(),a,c,1000,13));
  pixels(Bitmap_Blur(base(),18,.08f,.12f,1));
  pixels(Bitmap_HSCB(base(),.125f,.75f,1,1));
  pixels(Bitmap_Rotate(base(),.25f,1,1,.5f,.5f,0,0,0));
  pixels(Bitmap_Distort(base(),layer(),.25f,3));
  pixels(Bitmap_Normals(base(),1,3));
  pixels(Bitmap_Normals(layer(),1,1));
  pixels(Bitmap_Light(base(),2,.5f,.5f,1,0,.5f,a,b,.125f,1,1));
  pixels(Bitmap_Bump(base(),layer(),2,.5f,.5f,1,0,.5f,a,b,.125f,1,1,c,4,.25f));
  pixels(Bitmap_Wavelet(base(),0,2));
  pixels(Bitmap_Range(base(),3,a,b));
  pixels(Bitmap_RotateMul(base(),.125f,1,1,.5f,.5f,0,c,2,3,~0u));
  pixels(Bitmap_RotateMul(base(),0,0,1,.5f,.5f,0,~0u,0,2,~0u));
  pixels(Bitmap_RotateMul(base(),.125f,1,0,.5f,.5f,0,c,0,3,~0u));
  pixels(Bitmap_Twirl(base(),.125f,1,.75f,.75f,.5f,.5f,0));
  pixels(Bitmap_Sharpen(base(),2,.08f,.12f,1));
  pixels(Bitmap_ColorBalance(base(),{.2f,0,0},{0,.1f,0},{0,0,-.2f}));
  pixels(Bitmap_Unwrap(base(),1));
  pixels(Bitmap_Bulge(base(),.5f));
  pixels(Bitmap_Paste(base(),layer(),{1,1},{.5f,.5f},{.5f,.25f},0,0));
  pixels(Bitmap_HSCB(Bitmap_Perlin(5,5,2,3,.5f,42,0,1,1,a,b),0,1,1,1));
  GenBitmap::clearUntil(nullptr);
}
static void geometry(GenMinMesh *m) {
  m->CalcNormals();
  emit(m->Vertices.Count);
  for(int i=0;i<m->Vertices.Count;i++) {
    const auto &v=m->Vertices[i];
    emit(v.Pos); emit(v.Normal); emit(v.UV); emit(v.Select);
  }
  int indices=0;
  for(int i=0;i<m->Faces.Count;i++) {
    const auto &f=m->Faces[i];
    if(f.Cluster && f.Count>2) indices+=3*(f.Count-2);
  }
  emit(indices);
  for(int i=0;i<m->Faces.Count;i++) {
    const auto &f=m->Faces[i];
    if(f.Cluster) for(int j=2;j<f.Count;j++) {
      emit(f.Vertices[0]); emit(f.Vertices[j-1]); emit(f.Vertices[j]); emit(f.Select);
    }
  }
}
static void legacy(GenMesh *m,bool colors=false) {
  m->CalcNormals(0,7);
  // Compare corners in original face-loop order, independently of the
  // renderer adapter's compacted indices and treatment of attribute seams.
  for(int i=0;i<m->Face.Count;i++) {
    auto &face=m->Face[i];
    if(!face.Material) continue;
    int e=face.Edge;
    int ids[256],n=0;
    do {
      ids[n++]=m->GetVertId(e);
      e=m->NextFaceEdge(e);
    } while(e!=face.Edge);
    for(int k=2;k<n;k++) {
      emit(face.Mask);
      for(int id:{ids[0],ids[k-1],ids[k]}) {
        emit(m->Vert[id].Mask);
        emit(&m->VertPos(m->Vert[id].First),12);
        emit(&m->VertNorm(id),12);
        emit(&m->VertBuf[id*m->VertSize()+m->VertMap(sGMI_UV0)],8);
        if(colors) emit(&m->VertBuf[id*m->VertSize()+m->VertMap(sGMI_COLOR0)],12);
      }
    }
  }
  emit(sU32(0xdeadbeef));
  delete m;
}
static void classic(const sFSRT &t) {
  const sFSRT id={{{1,1,1},{0,0,0},{0,0,0}}};
  auto cube=[&](){ return Mesh_Cube(1,1,1,1,id); };
  auto grid=[](){ return Mesh_Grid(0,4,3); };
  legacy(Mesh_Cube(2,3,1,11,t));
  legacy(Mesh_Cylinder(16,4,2,1,0));
  legacy(Mesh_Torus(9,7,1,.25f,.5f,1,0));
  legacy(Mesh_Sphere(12,8));
  legacy(grid());
  legacy(Mesh_SelectAll(cube(),65792,2));
  legacy(Mesh_SelectCube(cube(),65792,2,{0,.5f,0},{1.1f,.1f,1.1f}));
  legacy(Mesh_Transform(nullptr,grid(),0,t));
  legacy(Mesh_TransformEx(nullptr,grid(),0,t,5,5));
  legacy(Mesh_TransformEx(nullptr,grid(),0,t,0,3),true);
  legacy(Mesh_ExtrudeNormal(nullptr,grid(),0,.25f));
  legacy(Mesh_Displace(nullptr,grid(),Bitmap_Flat(5,5,0xff789ace),0,{1,2,3}));
  legacy(Mesh_Perlin(nullptr,grid(),0,t,{.1f,.2f,.3f}));
  legacy(Mesh_DeleteFaces(cube(),1));
  legacy(Mesh_SelectRandom(cube(),65792,2,137,19));
  legacy(Mesh_Bend(nullptr,cube(),0,id,t,{0,0},{-.5f,.5f},1));
  legacy(Mesh_SelectLogic(Mesh_SelectFace(cube(),1,2,0),65792,131584,263168,0));
  legacy(Mesh_SelectGrow(Mesh_SelectFace(cube(),1,2,0),1,257,2,1));
  legacy(Mesh_Invert(grid()));
  legacy(Mesh_Subdivide(nullptr,cube(),0,.75f,2));
  legacy(Mesh_Triangulate(cube(),0,4,0));
  legacy(Mesh_Triangulate(grid(),0,4,1));
  legacy(Mesh_Transform(nullptr,Mesh_SetPivot(grid(),0,{.5f,.25f,1}),0,t));
  for(int i=0;i<4;i++) legacy(Mesh_UVProjection(cube(),0,t,i));
  legacy(Mesh_Center(Mesh_Transform(nullptr,cube(),0,t),0,135));
  legacy(Mesh_SelectSphere(grid(),65792,2,{0,0,0},{.8f,1,.8f}));
  legacy(Mesh_SelectAngle(cube(),1,2,{0,0},.95f));
  legacy(Mesh_Bend2(cube(),{0,0,0},{0,0,0},1,.25f));
}
static void meshes() {
  const sFSRT t={{ {2,3,1},{.125f,.25f,0},{-1,2,4} }};
  classic(t);
  for(auto *m:{MinMesh_SingleVert(),MinMesh_Grid(1,3,2),MinMesh_Cube(2,3,4,14,t),
               MinMesh_Torus(7,5,1,.25f,.5f,.75f,0),MinMesh_Sphere(13,7),
               MinMesh_Cylinder(9,3,2,2,0)}) {
    geometry(m);
    delete m;
  }
  auto *m=MinMesh_Grid(0,6,5);
  MinMesh_SelectAll(m,6); geometry(m);
  MinMesh_SelectCube(m,2,{0,0,0},{.6f,1,.7f}); geometry(m);
  MinMesh_TransformEx(m,1,t); geometry(m);
  MinMesh_TransformEx(m,4+32,t); geometry(m);
  MinMesh_Invert(m); geometry(m);
  MinMesh_ExtrudeNormal(m,0,.125f); geometry(m);
  MinMesh_Displace(m,Bitmap_Flat(5,5,0xff789ace),0,{1,2,3}); geometry(m);
  MinMesh_Perlin(m,0,t,{.1f,.2f,.3f}); geometry(m);
  MinMesh_Bend2(m,{0,0,0},{0,.1f,0},2,.25f); geometry(m);
  MinMesh_SelectCube(m,10,{0,0,0},{2,2,2});
  MinMesh_DeleteFaces(m); geometry(m);
  delete m;
  for(int mode=0;mode<3;mode++) {
    auto *grid=MinMesh_Grid(0,3,4);
    MinMesh_SelectAll(grid,6);
    MinMesh_SelectLogic(grid,0);
    MinMesh_SelectLogic(grid,2);
    MinMesh_SelectLogic(grid,1);
    geometry(grid);
    MinMesh_Extrude(grid,mode,2,{.125f,.25f,.5f}); geometry(grid);
    MinMesh_Triangulate(grid); geometry(grid);
    MinMesh_Center(grid,7); geometry(grid);
    delete grid;
  }
}
static void paths() {
  auto *b=(BlobSpline *)new sU8[sizeof(BlobSpline)+4*sizeof(BlobSplineKey)]{};
  b->Count=4;
  b->Target={1,2,-1,1};
  b->Tension=.25f;
  b->Continuity=-.5f;
  b->Keys[0]={0,0,0,0,1,0,0,0,1};
  b->Keys[1]={0,.25f,1,0,2,0,.5f,0,.875f};
  b->Keys[2]={0,.75f,1,2,4,.125f,0,.25f,.75f};
  b->Keys[3]={0,1,1,3,6,0,0,.25f,1};
  KOp source{};
  source.Cache=b;
  KEnvironment env{};
  env.ExecStack.PushIdentity();
  sMatrix matrix;
  KOp scene{};
  scene.count=3;
  for(float value:{0.f,.5f,1.5f,2.75f,7.f}) {
    env.output=&matrix;
    scene.DataAnim[0]=readPacked<sU32>(&value);
    Exec_Scene_Select(&scene,&env);
    emit(env.selected);
  }
  scene.count=1;
  for(int mode=0;mode<6;mode++) {
    b->Mode=mode;
    b->Version=mode?3:2;
    b->Uniform=mode&1;
    KObject *path=Init_Misc_Spline(&source);
    if(mode&1) path=Init_Misc_SplineScale(&source,path,1.5f,2,.5f,2);
    for(int i=-1;i<=9;i++) {
      sMatrix m{};
      float zoom;
      ((GenSpline *)path)->Eval(i/8.f,0,m,zoom);
      emit(m); emit(zoom);
    }
    scene.Cache=path;
    env.output=&matrix;
    Exec_Scene_ApplySpline(&scene,&env,.375f);
    emit(matrix);
    path->Release();
  }
  delete[] (sU8 *)b;
}
static void motion() {
  paths();
  KSplineKey keys[]={{0,-1},{.25f,1},{.75f,.5f},{1,2}};
  KSplineChannel channel={4,keys};
  for(int kind=0;kind<3;kind++) for(int i=-1;i<=17;i++)
    emit(channel.Eval(i/16.f,kind));

  KEnvironment e{};
  KOp node{};
  // Hand-authored VM bytecode checks the browser's stack compiler as well.
  sU8 program[]={KA_LOADVAR,0,KA_NOISE,KA_CONSTS,0,0,0,64,KA_MUL,
                KA_STOREPARAFLOAT|15,1,KA_END};
  for(int i=-2;i<=9;i++) {
    e.Var[0].x=i/8.f;
    e.ExecuteAnim(&node,program);
    emit(node.DataAnim+1,16);
  }
  // Cover each VM instruction separately. Construct these programs without
  // ConnectAnim so mistakes in the stacked expression compiler are visible.
  KSpline curve{{channel},4,KSI_LINEAR};
  KSpline *curves=&curve;
  e.Splines=&curves;
  e.EventSpline=curves;
  e.Var[0]={.375f,.5f,.75f,1.25f};
  e.Var[1]={.125f,2,3,4};
  e.Var[28]={1,2,3,0};
  e.Var[29]={0,1,0,0};
  e.Var[30]={0,0,1,0};
  e.Var[31]={0,0,0,1};
  memcpy(node.DataEdit,&e.Var[1],16);
  for(int command=KA_LOADVAR;command<=KA_POW2;command++) {
    sU8 code[32]={};
    int n=0;
    auto put=[&](int c){code[n++]=sU8(c);};
    auto number=[&](float x){memcpy(code+n,&x,4); n+=4;};
    if(command>=KA_SWIZZLEX && (command<KA_CONSTV || command>KA_CONSTS)) {
      put(KA_LOADVAR); put(0);
      if((command>=KA_ADD && command<=KA_MOD) || command==KA_POW) {
        put(KA_LOADVAR); put(1);
      }
    }
    put(command);
    if(command<=KA_LOADPARA4) put(0);
    switch(command) {
      case KA_CONSTV: number(-.25f); number(1); number(2); number(3); break;
      case KA_CONSTC: put(15); put(18); put(200); put(240); break;
      case KA_CONSTS: number(-2.5f); break;
      case KA_SPLINE: put(0); put(0); break;
      case KA_EASE: number(.25f); number(.5f); break;
      case KA_TIMESHIFT: put(16); put(196); break;
    }
    put(KA_STOREPARAFLOAT|15); put(0); put(KA_END);
    e.ExecuteAnim(&node,code);
    emit(node.DataAnim,16);
  }
  for(int store:{KA_STOREVAR,KA_STOREPARAFLOAT,KA_STOREPARAINT,KA_STOREPARABYTE,
                 KA_CHANGEPARAFLOAT,KA_CHANGEPARAINT,KA_CHANGEPARABYTE}) {
    memcpy(node.DataAnim,&e.Var[1],16);
    e.Var[2]=e.Var[1];
    sU8 code[]={KA_LOADVAR,0,sU8(store|5),sU8(store==KA_STOREVAR?2:0),KA_END};
    e.ExecuteAnim(&node,code);
    if(store==KA_STOREVAR) emit(e.Var[2]);
    else emit(node.DataAnim,16);
  }
  sMatrix mats[16];
  e.ExecStack.PushIdentity();
  e.output=mats;
  sF323 scale={1,1,1},turn={0,.25f,0},pos={0,0,-6};
  Exec_Scene_Scene(&node,&e,scale,turn,pos,0);
  Exec_Scene_Transform(&node,&e,scale,turn,pos);
  Exec_Scene_Multiply(&node,&e,scale,turn,pos,12);
  emit(mats,14*sizeof(sMatrix));
  Exec_Scene_Camera(&node,&e,scale,turn,pos);
  emit(e.GameCam.CameraSpace);
  e.output=mats;
  Exec_Scene_Light(&node,&e,turn,pos,0,1,0xffffff,2,0);
  emit(mats[0]); emit(e.light.Range);
  Exec_Scene_Rotate(&node,&e,{1,2,3},1);
  node.count=2;
  Exec_Scene_Limb(&node,&e,{0,-1,0},{1,0,0},1,1,0);
  emit(mats,3*sizeof(sMatrix));
  node.count=1;
  e.output=mats;
  float fractions[16];
  e.fractions=fractions;
  Exec_Scene_Particles(&node,&e,24,16,31,{1,2,3},{1,2,1},{1,1,0},.25f,
                       pos,scale,{0,-1,0},.25f,.3f,turn,{1,1,.3f},nullptr);
  emit(mats); emit(fractions);
  delete[] e.particles.Pos;
}
int main() {
  sInitPerlin();
  textures();
  meshes();
  GenBitmap::clearUntil(nullptr);
  motion();
}
