#include <stdarg.h>
#include <stdint.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>

using sU8=uint8_t;
using sU16=uint16_t;
using sU32=uint32_t;
using sU64=uint64_t;
using sS8=int8_t;
using sS16=int16_t;
using sS32=int32_t;
using sS64=int64_t;
using sInt=int32_t;
using sBool=int32_t;
using sF32=float;
using sF64=double;
using sChar=char;
#define sFatal(x) __builtin_trap()
template<class T> T readPacked(void *p) { T t; memcpy(&t,p,sizeof(t)); return t; }
template<class T> struct sArray {
  T a[4];
  int Count;
  void AtLeast(int n) { if(n>4) __builtin_trap(); }
  T &operator[](int i) { return a[i]; }
  const T &operator[](int i) const { return a[i]; }
};
struct sMatrix;
struct sQuaternion;
#define __stdcall
#define __forceinline inline
#define __declspec(x)
#define __assume(x) ((void)0)
#define sVERIFY(x) do { if(!(x)) __builtin_trap(); } while(0)
#define SCRIPTVERIFY(x) if(!(x)) return nullptr
#define sSetMem memset
#define sCopyMem memcpy
#define sPLAYER 1
#define PLAYER 1
#define sTF_A8R8G8B8 0

#ifdef __wasm__
#define API(name) extern "C" __attribute__((export_name(#name)))
void *operator new(size_t n) { void *p=malloc(n?n:1); sVERIFY(p); return p; }
void *operator new[](size_t n) { return ::operator new(n); }
void operator delete(void *p) noexcept { free(p); }
void operator delete[](void *p) noexcept { free(p); }
#else
#define API(name) extern "C"
#endif

inline bool sNormalFloat(float f) { return isfinite(f); }
inline void sCopyMem4(sU32 *p,const sU32 *v,int n) { memcpy(p,v,4*n); }
inline void sSetMem4(sU32 *p,sU32 v,int n) { while(n-->0) *p++=v; }
inline void sSetMem8(sU64 *p,sU64 v,int n) { while(n--) *p++=v; }
inline int sDivShift(int a,int b) { return int((int64_t(a)*65536)/b); }
inline int sMulDiv(int a,int b,int d) { return int((int64_t(a)*b)/d); }
inline int sFtol(float f) { return (int)nearbyintf(f); }
inline int sGetPower2(int n) { return 31-__builtin_clz(n); }
inline int sAbs(int n) { return abs(n); }
inline int sMulShift(int a,int b) { return (int)(((int64_t)a*b)>>16); }
inline void sFSinCos(float a,float &s,float &c) { s=sinf(a); c=cosf(a); }

// Scalar lanes of _types.cpp SSE_SinCos4, including its range reduction.
void SSE_SinCos4(float *a,float *s,float *c) {
  constexpr float pi=3.14159265358979323846f;
  auto eval=[](float x) {
    float z=x*x;
    return (((-1.854219680e-4f*z+8.314273770e-3f)*z-1.666585317e-1f)*z+1)*x;
  };
  for(int i=0;i<4;i++) {
    float q=truncf(a[i]*(1.f/(2*pi)))-(a[i]<0);
    float d=pi-(a[i]-q*(2*pi)), t=fabsf(d);
    float x=fminf(t,pi-t);
    s[i]=eval(signbit(d)?-x:x);
    c[i]=eval(t<pi*.5f?x-pi*.5f:pi*.5f-x);
  }
}
