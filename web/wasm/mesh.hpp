template<class T> struct ArrayBuffer {
  T *Array=nullptr;
  int Count=0,capacity=0;
  void AtLeast(int n) { if(n>capacity) SetMax(sMax(n,capacity*2)); }
  void Resize(int n) { AtLeast(n); Count=n; }
  const T &operator[](int i) const { return Array[i]; }
  T &operator[](int i) { return Array[i]; }
  T *Add() { AtLeast(Count+1); return Array+Count++; }
  void SetMax(int n) {
    capacity=n;
    Array=(T*)realloc(Array,n*sizeof(T));
    sVERIFY(Array || !n);
  }
  ~ArrayBuffer() { free(Array); }
};
struct GenMinMesh {
  ArrayBuffer<GenMinVert> Vertices;
  ArrayBuffer<GenMinFace> Faces;
  bool NormalsOK=false;
  void ChangeGeo() { NormalsOK=false; }
  void ChangeTopo() { ChangeGeo(); }
  GenMinVert *MakeGrid(int,int,int);
  void Transform(int,const sMatrix &,int=0,int=0,int=0);
  void SelectAll(int,int);
  void Invert();
  void CalcNormals();
  void CalcBBox(sAABox &) const;
  static sU32 HashVector(const GenMinVector &);
  int *CalcMergeVerts() const;
  sBool CalcAdjacencyCore(const int *);
  sBool CalcAdjacency();
};
bool CheckMinMesh(GenMinMesh *&m) { return m==nullptr; }
GenMinMesh *MinMesh_SelectAll(GenMinMesh *,sU32);
