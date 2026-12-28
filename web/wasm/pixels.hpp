#define KC_BITMAP 1
struct GenBitmap {
  int ClassId=KC_BITMAP;
  int RefCount=1;
  void AddRef() { RefCount++; }
  void Release() { RefCount--; }
  // CheckBitmap may allocate several intermediate results, especially for
  // RotateMul. Keep them valid through the call, then free them together.
  inline static GenBitmap *first=nullptr;
  GenBitmap *next=nullptr;
  GenBitmap() { next=first; first=this; }
  static void clearUntil(GenBitmap *stop) {
    while(first!=stop) { auto *b=first; first=b->next; delete b; }
  }
  GenBitmap *Copy() { auto *b=new GenBitmap; b->Init(XSize,YSize); b->Copy(this); return b; }
  void Copy(GenBitmap *b) { memcpy(Data,b->Data,Size*sizeof(sU64)); }
  int XSize,YSize,Size;
  sU64 *Data=nullptr;
  void Init(int x,int y) { XSize=x; YSize=y; Size=x*y; Data=new sU64[Size]; }
  ~GenBitmap() { delete[] Data; }
};

// BilinearFilter in genbitmap.cpp, MMX integer arithmetic per channel.
void BilinearFilter(BilinearContext *c,sU64 *result,int u,int v) {
  u=sRange(int(u&c->XAm),c->XMax1,0);
  v=sRange(int(v&c->YAm),c->YMax1,0);
  int w=1<<(c->XShift-3),x=u>>16,y=v>>16;
  auto sample=[&](int i,int j,int k) {
    return int(sU16(c->Src[(j&c->YSize1)*w+(i&(w-1))]>>k));
  };
  auto mix=[](int a,int b,int f) {
    return a+2*((sS16(b-a)*((f&65535)>>1))>>16);
  };
  sU64 out=0;
  for(int k=0;k<64;k+=16) {
    int a=mix(sample(x,y,k),sample(x+1,y,k),u);
    int b=mix(sample(x,y+1,k),sample(x+1,y+1,k),u);
    out|=sU64(sMax(0,int(sS16(mix(a,b,v)))))<<k;
  }
  *result=out;
}

void AddScale64(sU64 &r,sU64 &a,sU64 &b,int fade) {
  int y=sRange(fade>>1,32767,-32768);
  sU64 out=0;
  for(int i=0;i<64;i+=16) {
    int v=sS16(a>>i)+2*((sS16(b>>i)*y)>>16);
    out|=sU64(sU16(sRange(v,32767,-32768)))<<i;
  }
  r=out;
}

GenBitmap *Bitmap_Bump(GenBitmap *,GenBitmap *,int,float,float,float,float,float,
                       sU32,sU32,float,float,float,sU32,float,float);

// MMX packssdw, pmulhw and paddw. Truncate each product separately.
void Fade64(sU64 &r,sU64 &a,sU64 &b,int fade) {
  int y=sRange(fade>>1,32767,-32768), x=sRange(32768-(fade>>1),32767,-32768);
  sU64 out=0;
  for(int i=0;i<64;i+=16) {
    int v=((sS16(a>>i)*x)>>16)+((sS16(b>>i)*y)>>16);
    out|=sU64(sU16(v*2))<<i;
  }
  r=out;
}
