// Offline renderer for the supplied single-tempo V2M banks.
// Event layout follows v2/v2mplayer.cpp.
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <vector>
#include <stdexcept>

// The original types.h assumes the Windows ABI (32-bit long).
#define TYPES_H_
using sU8 = uint8_t;
using sInt = int;
using sS32 = int32_t;
using sU32 = uint32_t;
using sU64 = uint64_t;
using sF32 = float;
#define __stdcall
#define vsprintf_s(buf,fmt,args) vsnprintf(buf,sizeof(buf),fmt,args)
extern "C" void OutputDebugStringA(const char *s) { fputs(s,stderr); }
#include "../v2/synth_core.cpp"

using Bytes = std::vector<uint8_t>;
struct Event {
  uint32_t tick;
  int order;
  Bytes midi;
};

static uint32_t word(const Bytes &data, size_t offset) {
  uint32_t n;
  if (offset+4>data.size()) throw std::runtime_error("Truncated V2M");
  memcpy(&n,data.data()+offset,4);
  return n;
}

int main(int argc,char **argv) {
  const bool effects=argc==2 && !strcmp(argv[1],"effects");
  const bool debris=argc==2 && !strcmp(argv[1],"debris");
  std::ifstream file(debris?"../werkkzeug3/data/debris/debris_ost.v2m":effects?"../werkkzeug3_kkrieger/data/effekkte_optimized.vfx":
    "../werkkzeug3_kkrieger/data/kkrieger6.v2m",std::ios::binary);
  Bytes song(std::istreambuf_iterator<char>(file),{});
  if(effects) {
    if(word(song,0)!=0x30584656 || word(song,4)!=6224) return 1;
    song=Bytes(song.begin()+8,song.begin()+8+word(song,4));
  }
  const unsigned rate = 44100, division = word(song,0), end = word(song,4), tempo = word(song,15);
  if (word(song,8)!=1 || !division) return 1;
  size_t pos=22;
  auto next = [&](){ pos+=4; return word(song,pos-4); };
  std::vector<Event> events;
  auto stream = [&](unsigned n,int status,int control,int order) {
    uint32_t tick=0;
    uint8_t a=0,b=0;
    const bool pair=status<0xb0 || status>=0xe0;
    for(unsigned j=0;j<n;j++) {
      size_t i=pos+j;
      tick+=song.at(i)+(song.at(i+n)<<8)+(song.at(i+2*n)<<16);
      a+=song.at(i+3*n);
      Bytes msg{uint8_t(status)};
      if(control) msg.push_back(uint8_t(control));
      msg.push_back(a);
      if(pair) { b+=song.at(i+4*n); msg.push_back(b); }
      msg.push_back(0xfd);
      events.push_back({tick,order,msg});
    }
    pos+=n*(pair?5:4);
  };
  for(int c=0;c<16;c++) {
    const unsigned notes=next();
    if(!notes) continue;
    stream(notes,0x90+c,0,3);
    stream(next(),0xc0+c,0,0);
    stream(next(),0xe0+c,0,2);
    for(int k=1;k<=7;k++) stream(next(),0xb0+c,k,1);
  }
  // The final VFX clip continues past the last MIDI event.
  events.push_back({end+(effects?division*2:0),4,{}});
  std::stable_sort(events.begin(),events.end(),[](const Event &a,const Event &b){
    return a.tick==b.tick ? a.order<b.order : a.tick<b.tick;
  });
  const unsigned globalSize=next();
  if(globalSize!=(debris?23u:22u)) return 1;
  uint8_t globals[24]={};
  memcpy(globals,&song.at(pos),globalSize);
  pos+=globalSize;
  auto length=next();
  const int patches=debris?116:effects?25:13;
  if(pos+length>song.size() || word(song,pos)!=patches*4u) return 1;
  // V2 added four aux sends and returns at channel parameter 2.
  static_assert(offsetof(V2Sound,modnum)==89);
  constexpr int aux = sizeof(syVV2)/sizeof(float)+2;
  Bytes bank(128*4);
  for(int i=0;i<patches;i++) {
    uint32_t offset=bank.size();
    memcpy(&bank[i*4],&offset,4);
    size_t p=pos+word(song,pos+4*i);
    // The Debris bank already contains all four Aux parameters.
    if(debris) {
      size_t end=pos+(i+1<patches?word(song,pos+4*i+4):length);
      if(end>pos+length || end!=p+90+3*song.at(p+89)) return 1;
      bank.insert(bank.end(),song.begin()+p,song.begin()+end);
      continue;
    }
    for(int j=0;j<85;j++) {
      if(j==aux) bank.insert(bank.end(),4,0);
      bank.push_back(song.at(p++));
    }
    unsigned mods=song.at(p++);
    bank.push_back(mods);
    for(unsigned j=0;j<mods*3;j++) {
      uint8_t v=song.at(p++);
      if(j%3==2 && v>=aux) v+=4;
      bank.push_back(v);
    }
  }
  Bytes synth(synthGetSize());
  synthInit(synth.data(),bank.data(),rate);
  synthSetGlobals(synth.data(),globals);
  uint64_t cursor=0;
  for(const Event &event:events) {
    const uint64_t target=uint64_t(event.tick)*tempo*rate/(1000000ull*division);
    while(cursor<target) {
      float samples[4096];
      int n=std::min<uint64_t>(2048,target-cursor);
      synthRender(synth.data(),samples,n);
      if(fwrite(samples,sizeof(float)*2,n,stdout)!=size_t(n)) return 1;
      cursor+=n;
    }
    if(event.midi.empty()) break;
    synthProcessMIDI(synth.data(),event.midi.data());
  }
}
