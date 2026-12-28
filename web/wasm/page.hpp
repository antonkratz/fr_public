namespace page {
struct WerkPage;
struct WerkOp {
  WerkPage *Page;
  int PosX,PosY,Width,Hide,Bypass,Error;
  int id;
  ArrayBuffer<int> *links;
  int offset,count;
  WerkOp *GetInput(int i) { return i<count?this-id+(*links)[offset+i]:nullptr; }
  void save(WerkOp **inputs,int n) {
    offset=links->Count;
    count=n;
    for(int i=0;i<n;i++) *links->Add()=inputs[i]->id;
  }
};
struct List {
  ArrayBuffer<WerkOp *> sorted;
  int GetCount() { return sorted.Count; }
  WerkOp *Get(int i) { return sorted[i]; }
  void Swap(int i,int j) { sSwap(sorted[i],sorted[j]); }
};
struct WerkPage {
  List *Ops;
  void Connect1();
};
} // namespace page
