// Synchronous calls. The host copies results before the next call. Never pass
// JS object addresses, graph links or pointers to editor structures across.
API(init) void init() { sInitPerlin(); }
static sU32 words[260];
static float *f=(float *)words;
static int *u=(int *)words;
static sF323 vec(int i) { return readPacked<sF323>(f+i); }
static sFSRT srt(int i) { return readPacked<sFSRT>(f+i); }
API(params) sU32 *params() { return words; }

static ArrayBuffer<int> layout,links;
API(pageLayout) int *pageLayout(int n) {
  layout.Resize(n*5);
  return layout.Array;
}
API(connectPage) int *connectPage() {
  page::List list;
  page::WerkPage sheet{&list};
  ArrayBuffer<page::WerkOp> ops;
  ops.Resize(layout.Count/5);
  links.Resize(2*ops.Count);
  for(int i=0;i<ops.Count;i++) {
    auto *a=layout.Array+i*5;
    ops[i]={&sheet,a[0],a[1],a[2],a[3],a[4],0,i,&links,0,0};
    *list.sorted.Add()=&ops[i];
  }
  sheet.Connect1();
  for(int i=0;i<ops.Count;i++) {
    links[2*i]=ops[i].offset;
    links[2*i+1]=ops[i].count;
  }
  return links.Array;
}

static KEnvironment env;
static KOp op;
static sMatrix matrices[4096];
API(scene) sMatrix *scene(int code,int count) {
  if(count<0 || count>4096) return nullptr;
  auto v=srt(0);
  env.ExecStack.PopAll();
  env.ExecStack.Top().Init();
  env.output=matrices;
  switch(code) {
    case 0xc0: Exec_Scene_Scene(&op,&env,v.s,v.r,v.t,0); break;
    case 0xc2: Exec_Scene_Multiply(&op,&env,v.s,v.r,v.t,count); break;
    case 0xc3: Exec_Scene_Transform(&op,&env,v.s,v.r,v.t); break;
    case 0xc4:
      Exec_Scene_Light(&op,&env,vec(0),vec(3),u[6],f[7],u[8],f[9],f[10]);
      matrices->l=env.light.Position;
      matrices->l.w=1;
      f[10]=env.light.Range;
      break;
    case 0xc6: Exec_Scene_Camera(&op,&env,v.s,v.r,v.t); return &env.GameCam.CameraSpace;
    default: matrices->InitSRT(v.v);
  }
  return matrices;
}

API(relative) sMatrix *relative(int code,int index) {
  env.ExecStack.PopAll();
  env.ExecStack.Top()=readPacked<sMatrix>(f+16);
  env.output=matrices;
  if(code==0xc7) {
    op.count=2;
    Exec_Scene_Limb(&op,&env,vec(0),vec(3),f[6],f[7],u[8]);
    op.count=1;
  } else {
    env.CurrentCam.CameraSpace=env.ExecStack.Top();
    Exec_Scene_Rotate(&op,&env,vec(0),u[3]);
  }
  return matrices+index;
}
static KSpline curves[258], *table=curves;
static_assert(sizeof(BlobSpline)==64 && sizeof(BlobSplineKey)==36);
static GenSpline *pathSpline;
static ArrayBuffer<sU8> pathBytes;
API(pathBuffer) sU8 *pathBuffer(int n) {
  pathBytes.Resize(n);
  return pathBytes.Array;
}
API(bindPath) void bindPath(int scaled) {
  delete pathSpline;
  KOp source{};
  source.Cache=pathBytes.Array;
  pathSpline=(GenSpline *)Init_Misc_Spline(&source);
  if(scaled) pathSpline=(GenSpline *)Init_Misc_SplineScale(&source,pathSpline,f[0],f[1],f[2],u[3]);
}
API(evalPath) sMatrix *evalPath(float time) {
  pathSpline->Eval(time,0,*matrices,*f);
  return matrices;
}
API(selectScene) int selectScene(int count) {
  env.ExecStack.PopAll();
  env.ExecStack.Top().Init();
  op.count=count;
  op.DataAnim[0]=words[0];
  env.selected=-1;
  env.output=matrices;
  Exec_Scene_Select(&op,&env);
  op.count=1;
  return env.selected;
}
API(applyPath) sMatrix *applyPath(float time) {
  env.ExecStack.PopAll();
  env.ExecStack.Top().Init();
  env.output=matrices;
  op.Cache=pathSpline;
  Exec_Scene_ApplySpline(&op,&env,time);
  op.Cache=nullptr;
  return matrices;
}
// PipeSpline and Shaker are still evaluated by the browser.
struct ParticleBasis : GenSpline {
  void Eval(float,float,sMatrix &m,float &zoom) override { m.Init(); zoom=1; }
};
static float fractions[4096];
API(phase) float *phase() { return fractions; }
API(particles) sMatrix *particles(int count,int useCurve,int path) {
  if(count>4096 || count<0) return nullptr;
  ParticleBasis basis;
  op.Cache=path==2?pathSpline:path?&basis:nullptr;
  op.count=path?2:1;
  env.ExecStack.PopAll();
  env.ExecStack.Top().Init();
  env.output=matrices;
  env.fractions=fractions;
  for(int i=0;i<count;i++) fractions[i]=NAN;
  Exec_Scene_Particles(&op,&env,u[0],count,u[2],vec(3),vec(6),vec(9),f[12],vec(13),
                       vec(16),vec(19),f[22],f[23],vec(24),vec(27),useCurve?curves:nullptr);
  env.particles.Reset=false;
  env.fractions=nullptr;
  op.Cache=nullptr;
  op.count=1;
  return matrices;
}
static KSplineKey *keys;
API(reserveKeys) KSplineKey *reserveKeys(int count) {
  static int capacity;
  if(count>capacity) {
    delete[] keys;
    keys=new KSplineKey[count];
    capacity=count;
  }
  return keys;
}
API(channel) void channel(int curve,int kind,int c,int start,int count) {
  auto &s=curves[curve];
  s.Interpolation=kind;
  s.Count=c+1;
  s.Channel[c]={count,count?keys+start:nullptr};
}
API(sample) float *sample(float time) {
  sVector result{};
  curves[0].Eval(time,result);
  memcpy(f,&result,sizeof(result));
  return f;
}

static WerkOp compiler;
static AnimationList nodes;
static WerkOpAnim anim[256];
API(instruction) int instruction(int i,int x,int y,int width,int byte,int param,int mode) {
  if(i<0 || i>=256 || byte==KA_END || param<0 || param>255 || mode<0 || mode>3) return 0;
  for(auto &info: AnimOpCmds) if(info.Name && info.Code==(byte>=128?(byte&240):byte)) {
    if((info.Flags&(AOIF_STOREVAR|AOIF_LOADVAR)) && param>=KK_MAXVAR) return 0;
    if((info.Flags&AOIF_STOREPARA) && param>=64) return 0;
    auto &a=anim[i];
    nodes.items[i]=&a;
    a.PosX=x; a.PosY=y; a.Width=width;
    a.Bytecode=byte; a.Parameter=param; a.AutoOp=mode;
    a.Info=&info; a.UnionKind=info.UnionKind;
    memcpy(&a.ConstVector,words,16);
    return 1;
  }
  return 0;
}
API(connect) int connect(int n) {
  WerkDoc doc;
  nodes.count=n;
  compiler.AnimOps=&nodes;
  compiler.ConnectAnim(&doc);
  return compiler.CodeCount;
}
API(program) sU8 *program() { return compiler.CodeBuffer; }
API(variables) sVector *variables() { return env.Var; }
API(execute) sU32 *execute(int event) {
  env.Index=0;
  env.Splines=&table;
  env.EventSpline=event>=0?curves+event:nullptr;
  memcpy(op.DataEdit,words,sizeof(words));
  memcpy(op.DataAnim,words,sizeof(words));
  env.ExecuteAnim(&op,program());
  return op.DataAnim;
}

static GenBitmap inputs[3];
API(pixels) sU64 *pixels(int index,int w,int h) {
  auto &b=inputs[index];
  if(b.XSize!=w || b.YSize!=h) { delete[] b.Data; b.Init(w,h); }
  b.RefCount=2;
  return b.Data;
}
API(bitmap) sU64 *bitmap(int code,int x,int y) {
  GenBitmap::clearUntil(inputs+2);
  auto *a=inputs, *b=a+1;
  GenBitmap *out=nullptr;
  switch(code) {
    case 0x21: out=Bitmap_Flat(x,y,u[2]); break;
    case 0x22:
      if(unsigned(u[2])>16 || unsigned(u[3])>16 || u[2]+u[3]>17) return nullptr;
      out=Bitmap_Perlin(x,y,u[2],u[3],f[4],u[5],u[6],f[7],f[8],u[9],u[10]); break;
    case 0x23: out=Bitmap_Color(a,u[0],u[1]); break;
    case 0x24: out=Bitmap_Merge(u[0],2,a,b); break;
    case 0x27: case 0x39:
      out=Bitmap_GlowRect(a,f[0],f[1],f[2],f[3],f[4],f[5],u[6],f[7],f[8],u[9],u[10]); break;
    case 0x28:
      if(unsigned(u[2])>65536) return nullptr;
      out=Bitmap_Dots(a,u[0],u[1],u[2],u[3]); break;
    case 0x29: case 0x38:
      if(x<3 || y<3 || !(f[1]>=0 && f[1]<=64 && f[2]>=0 && f[2]<=64)) return nullptr;
      out=code==0x29?Bitmap_Blur(a,u[0],f[1],f[2],f[3]):Bitmap_Sharpen(a,u[0],f[1],f[2],f[3]); break;
    case 0x2a: out=Bitmap_Mask(a,b,a+2,u[0]); break;
    case 0x2b: out=Bitmap_HSCB(a,f[0],f[1],f[2],f[3]); break;
    case 0x2c: out=Bitmap_Rotate(a,f[0],f[1],f[2],f[3],f[4],u[5],0,0); break;
    case 0x2d: out=Bitmap_Distort(a,b,f[0],u[1]); break;
    case 0x2e: out=Bitmap_Normals(a,f[0],u[1]); break;
    case 0x2f: out=Bitmap_Light(a,u[0],f[1],f[2],f[3],f[4],f[5],u[6],u[7],f[8],f[9],f[10]); break;
    case 0x30: out=Bitmap_Bump(a,b,u[0],f[1],f[2],f[3],f[4],f[5],u[6],u[7],f[8],f[9],f[10],u[11],f[12],f[13]); break;
    case 0x32: out=Bitmap_Cell(x,y,u[2],u[3],u[4],u[5],u[6],f[7],f[8],u[9],f[10],u[11],f[12]); break;
    case 0x33: if(x && y && unsigned(u[1])<=16) out=Bitmap_Wavelet(a,u[0],u[1]); break;
    case 0x34:
      if(!f[6] || unsigned(u[7])>2) return nullptr;
      out=Bitmap_Gradient(x,y,u[2],u[3],f[4],f[5],f[6],u[7]); break;
    case 0x35: out=Bitmap_Range(a,u[0],u[1],u[2]); break;
    case 0x36:
      if(unsigned(u[8])>16 || (u[7]&15)>10) return nullptr;
      // Linear RotateMul skips a singular copy and continues with the next
      // scale. Only the recursive mode needs each rotation as its next input.
      if((u[7]&16) && (!f[1] || !f[2])) return nullptr;
      out=Bitmap_RotateMul(a,f[0],f[1],f[2],f[3],f[4],u[5],u[6],u[7],u[8],u[9]); break;
    case 0x37: out=Bitmap_Twirl(a,f[0],f[1],f[2],f[3],f[4],f[5],u[6]); break;
    case 0x3b: out=Bitmap_ColorBalance(a,vec(0),vec(3),vec(6)); break;
    case 0x3c: out=Bitmap_Unwrap(a,u[0]); break;
    case 0x3d:
      if(u[7]<1 || u[8]<1 || u[7]>255 || u[8]>255 ||
         (u[7]*u[8] << (2*((u[11]>>4)&7)))>1048576) return nullptr;
      out=Bitmap_Bricks(x,y,u[2],u[3],u[4],f[5],f[6],u[7],u[8],u[9],u[10],u[11],f[12],f[13]); break;
    case 0x43: out=Bitmap_Paste(a,b,{f[0],f[1]},{f[2],f[3]},{f[4],f[5]},f[6],u[7]); break;
    case 0x3e: out=Bitmap_Bulge(a,f[0]); break;
  }

  return out?out->Data:nullptr;
}

// GenMesh stores an oriented edge loop on each face. Keep this separate
// from MinMesh, which uses explicit vertex lists and different masks.
static GenMesh *legacy;
API(legacyPrimitive) int legacyPrimitive(int code) {
  delete legacy;
  legacy=nullptr;
  if(unsigned(u[0])>255 || u[1]<1 || u[1]>255) return 0;
  switch(code) {
    case 0x81: if(u[0] && u[2]>0 && u[2]<=255) legacy=Mesh_Cube(u[0],u[1],u[2],u[3],srt(4)); break;
    case 0x82: if(u[0]>=3 && u[3]>0 && u[3]<=255) legacy=Mesh_Cylinder(u[0],u[1],u[2],u[3],u[4]); break;
    case 0x83: if(u[0]>=3 && u[1]>=3) legacy=Mesh_Torus(u[0],u[1],f[2],f[3],f[4],f[5],u[6]); break;
    case 0x84: if(u[0]>=3) legacy=Mesh_Sphere(u[0],u[1]); break;
    case 0x9d: if(u[2]>0 && u[2]<=255) legacy=Mesh_Grid(u[0],u[1],u[2]); break;
  }
  if(!legacy) return 0;
  return legacy->Vert.Count;
}
API(legacyModify) int legacyModify(int code) {
  auto *m=legacy;
  switch(code) {
    case 0x85: Mesh_SelectAll(m,u[0],u[1]); break;
    case 0x86: Mesh_SelectCube(m,u[0],u[1],vec(2),vec(5)); break;
    case 0x87:
      if(unsigned(u[2])>8) return 0;
      for(int i=0;i<u[2];i++) {
        if(m->Edge.Count>500000) return 0;
        Mesh_Subdivide(nullptr,m,u[0],f[1],1);
      }
      break;
    case 0x88: Mesh_Transform(nullptr,m,u[0],srt(1)); break;
    case 0x89:
      if(unsigned(u[10])>8 || unsigned(u[11])>24) return 0;
      Mesh_TransformEx(nullptr,m,u[0],srt(1),u[10],u[11]); break;
    case 0x8c:
      if(u[1]<4 || unsigned(u[2])>2) return 0;
      Mesh_Triangulate(m,u[0],u[1],u[2]); break;
    case 0x8e: Mesh_ExtrudeNormal(nullptr,m,u[0],f[1]); break;
    case 0x8f: Mesh_Displace(nullptr,m,inputs,u[0],vec(1)); break;
    case 0x91: Mesh_Perlin(nullptr,m,u[0],srt(1),vec(10)); break;
    case 0x93: Mesh_DeleteFaces(m,u[0]); break;
    case 0x94: Mesh_SelectRandom(m,u[0],u[1],u[2],u[3]); break;
    case 0xa0: Mesh_Bend(nullptr,m,u[0],srt(1),srt(10),{f[19],f[20]},{f[21],f[22]},u[23]); break;
    case 0xa1: Mesh_SelectLogic(m,u[0],u[1],u[2],u[3]); break;
    case 0xa2:
      if(unsigned(u[3])>255) return 0;
      Mesh_SelectGrow(m,u[0],u[1],u[2],u[3]); break;
    case 0xa3: Mesh_Invert(m); break;
    case 0xa4:
      if(unsigned(u[0])>8) return 0;
      Mesh_SetPivot(m,u[0],vec(1)); break;
    case 0xa5: Mesh_UVProjection(m,u[0],srt(1),u[10]); break;
    case 0xa6: Mesh_Center(m,u[0],u[1]); break;
    case 0xa8: Mesh_SelectSphere(m,u[0],u[1],vec(2),vec(5)); break;
    case 0xa9: if(u[2]<0) return 0; Mesh_SelectFace(m,u[0],u[1],u[2]); break;
    case 0xaa: Mesh_SelectAngle(m,u[0],u[1],{f[2],f[3]},f[4]); break;
    case 0xab: if(!f[6]) return 0; Mesh_Bend2(m,vec(0),vec(3),f[6],f[7]); break;
    default: return 0;
  }
  return m->Vert.Count;
}
static_assert(sizeof(GenMeshVert)==32 && sizeof(GenMeshFace)==24 && sizeof(GenMeshEdge)==48);
API(vertexBuffer) sVector *vertexBuffer() { legacy->CalcNormals(0,7); return legacy->VertBuf; }
API(meshVertices) GenMeshVert *meshVertices() { return legacy->Vert.Array; }
API(meshFaces) GenMeshFace *meshFaces() { return legacy->Face.Array; }
API(meshEdges) GenMeshEdge *meshEdges() { return legacy->Edge.Array; }
API(meshFaceCount) int meshFaceCount() { return legacy->Face.Count; }
API(meshEdgeCount) int meshEdgeCount() { return legacy->Edge.Count; }

static GenMinMesh *mesh;
API(primitive) int primitive(int code) {
  delete mesh;
  mesh=nullptr;
  for(int i=0;i<2;i++) if(unsigned(u[i])>255) return 0;
  switch(code) {
    case 0x100: mesh=MinMesh_SingleVert(); break;
    case 0x101: if(u[1] && u[2]>0 && u[2]<=255) mesh=MinMesh_Grid(u[0],u[1],u[2]); break;
    case 0x102: if(u[0] && u[1] && u[2]>0 && u[2]<=255) mesh=MinMesh_Cube(u[0],u[1],u[2],u[3],srt(4)); break;
    case 0x103: if(u[0] && u[1]) mesh=MinMesh_Torus(u[0],u[1],f[2],f[3],f[4],f[5],u[6]); break;
    case 0x104: if(u[0] && u[1]) mesh=MinMesh_Sphere(u[0],u[1]); break;
    case 0x105: if(unsigned(u[3])<=255) mesh=MinMesh_Cylinder(u[0],u[1],u[2],u[3],u[4]); break;
  }
  return mesh!=nullptr;
}
API(modify) int modify(int code) {
  switch(code) {
    case 0x112: MinMesh_SelectAll(mesh,u[0]); break;
    case 0x113: MinMesh_SelectCube(mesh,u[0],vec(1),vec(4)); break;
    case 0x114: MinMesh_DeleteFaces(mesh); break;
    case 0x115: MinMesh_Invert(mesh); break;
    case 0x120: case 0x121:
      if(((u[0]>>2)&7)>2 || ((u[0]>>5)&7)>2) return 0;
      MinMesh_TransformEx(mesh,u[0],srt(1)); break;
    case 0x122: MinMesh_ExtrudeNormal(mesh,u[0],f[1]); break;
    case 0x123: MinMesh_Displace(mesh,inputs,u[0],vec(1)); break;
    case 0x124: MinMesh_Perlin(mesh,u[0],srt(1),vec(10)); break;
    case 0x125: if(!f[6]) return 0; MinMesh_Bend2(mesh,vec(0),vec(3),f[6],f[7]); break;
    case 0x126:
      if(unsigned(u[1])>255 || int64_t(mesh->Faces.Count)*(1+8*u[1])>2000000) return 0;
      MinMesh_Extrude(mesh,u[0],u[1],vec(2)); break;
    case 0x12a:
      if(mesh->Faces.Count>1000000) return 0;
      MinMesh_Triangulate(mesh); break;
    case 0x131: MinMesh_Center(mesh,u[0]); break;
    case 0x132: MinMesh_SelectLogic(mesh,u[0]); break;
    default: return 0;
  }
  return 1;
}
static_assert(sizeof(GenMinVert)==84 && sizeof(GenMinFace)==84);
API(vertexCount) int vertexCount() { return mesh->Vertices.Count; }
API(faceCount) int faceCount() { return mesh->Faces.Count; }
API(vertices) GenMinVert *vertices() { mesh->CalcNormals(); return mesh->Vertices.Array; }
API(faces) GenMinFace *faces() { return mesh->Faces.Array; }
