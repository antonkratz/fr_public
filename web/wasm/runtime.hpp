// An indexed table replaces the GUI's named spline list. The browser has
// already resolved names against the current document and its library.
struct WerkSpline { int Index; };
struct WerkDoc {
  WerkSpline entry;
  WerkSpline *FindSpline(char *name) {
    entry.Index=readPacked<int>(name);
    return &entry;
  }
};
struct AnimationList {
  int count;
  WerkOpAnim *items[256];
  int GetCount() { return count; }
  WerkOpAnim *Get(int n) { return items[n]; }
  void Swap(int i,int j) { sSwap(items[i],items[j]); }
};
struct WerkOp {
  AnimationList *AnimOps;
  int CodeCount;
  sU8 CodeBuffer[4096];
  sBool ConnectAnim(WerkDoc *);
  sBool GenCodeAnim(WerkOpAnim *,WerkDoc *,sU8 *);
};
struct GenScene {};
enum { KC_SPLINE=1 };
struct KObject {
  int ClassId;
  virtual ~KObject()=default;
  void Release() { delete this; }
};
enum {sLT_POINT,sLT_DIRECTIONAL};
struct EngLight {
  int Type,Flags,Id,Event;
  sVector Position,Direction;
  sU32 Color;
  float Amplify,Range;
};
#define sZONE(x)
struct KOp {
  sU32 DataEdit[260],DataAnim[260];
  int WheelSpeed,SkipCalc;
  void *Cache;
  float *GetAnimPtrF(int index) { return (float *)(DataAnim+index); }
  void *GetBlobData() { return Cache; }
  int GetDataWords() { return 260; }
  void UpdateVar(int,int) {} // dependency tracking belongs to the host graph
  int count=1;
  KOp *GetInput(int) { return this; }
  int GetInputCount() { return count; } // one output transform per subtree
};
struct KEnvironment {
  sVector Var[KK_MAXVAR],Stack[KK_MAXVARSAVE];
  int StackAdr[KK_MAXVARSAVE],Index;
  KSpline **Splines,*EventSpline;
  sMatrixStack ExecStack;
  struct { sMatrix CameraSpace; } GameCam,CurrentCam;
  void SetMatrix(sMatrix &,sMatrix &);
  void RestoreMatrix(sMatrix &);
  int CurrentEvent;
  EngLight light;
  ScenePartMem particles;
  template<class T> T *GetInst(KOp *) { return &particles; }
  float *fractions;
  int ExecuteAnim(KOp *,sU8 *);
  int selected;
  sMatrix *output;
};
void ExecSceneInput(KOp *,KEnvironment *env,int index) {
  env->selected=index;
  if(env->fractions) {
    int i=env->Var[KV_SELECT].x;
    env->fractions[i]=env->Var[KV_FRACTION].x;
    env->output[i]=env->ExecStack.Top();
  } else *env->output++=env->ExecStack.Top();
}
