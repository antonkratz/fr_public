// Scalar equivalents of genbitmap.cpp's MMX-only kernels. An arithmetic
// high-word multiply rounds down, including for negative differences.
static void Bitmap_Inner(sU64 *dest,sU64 *source,int count,int mode,sU64 *base) {
  auto sat=[](int x){return sRange(x,32767,-32768);};
  auto hi=[](int x,int y){return (sS16(x)*sS16(y))>>16;};
  auto gray=[](sU16 *p){return (((p[0]+p[1])>>1)+((p[1]+p[2])>>1))>>1;};
  auto *col=(sU16*)source;
  for(int i=0;i<count;i++) {
    auto *d=(sU16*)(dest+i), *a=(sU16*)(base+i);
    auto *b=col+((mode>=5 && mode<=10)||mode==15||mode==21?0:i*4);
    int g=mode==BI_GRAY?gray(a):mode==BI_ALPHA?gray(b):0;
    for(int c=0;c<4;c++) {
      int x=a[c],y=mode==BI_GRAY?0:b[c],v=0;
      switch(mode) {
        case BI_ADD: case BI_ADDCOL: v=sat(sS16(x)+sS16(y)); break;
        case BI_SUB: case BI_SUBCOL: v=sMax(0,x-y); break;
        case BI_MUL: case BI_MULCOL: v=hi(x,y)*2; break;
        case BI_DIFF: v=sU16(x-y+32767)>>1; break;
        case BI_ALPHA: v=c==3?g:x&32767; break;
        case BI_GRAY: v=c==3?32767:g; break;
        case BI_INVERT: v=x^32767; break;
        case BI_SCALECOL: v=sMin(32767u,sU32(sS16(x)*sS16(y))>>11); break;
        case BI_MULMERGE: y=hi(x,y)*2; [[fallthrough]];
        case BI_MERGE: v=sat(hi(d[c],y)+hi(sat(32767-sS16(d[c])),x))*2; break;
        case BI_BRIGHTNESS: {
          int mask=sS16(y)>16383?32767:0;
          v=(hi(x^mask,y^mask)*4)^mask;
          break;
        }
        case BI_SUBR: v=sMax(0,y-x); break;
        case BI_SHARPEN: v=sRange(sS16(x)+sat((sS16(sMax(0,x-d[c]))*sS16(y))>>11),32767,0); break;
        case BI_HARDLIGHT: {
          int value=(2*y)&32767, mask=(y&16384)?-1:0;
          v=((2*hi(x,value))^mask)+((value+x)&mask);
          break;
        }
        case BI_OVER: v=sRange(sS16(x)+sS16(2*hi(sat(sS16(y)-sS16(x)),b[3])),32767,0); break;
        case BI_ADDSMOOTH: v=(2*hi(x^32767,y^32767))^32767; break;
        case BI_MIN: v=sMin(sS16(x),sS16(y)); break;
        case BI_MAX: v=sMax(sS16(x),sS16(y)); break;
        case BI_RANGE: v=sRange(2*hi(x,col[c+4]-y)+y,32767,0); break;
      }
      d[c]=v;
    }
  }
}

// One sliding sum per channel. Preserve the two six-bit edge coefficients,
// the shift before multiplying and the precomputed overflow threshold.
static void BlurCore(sU16 *p,sU16 *q,int size,int width,int f0,int f1,int amp,int clip) {
  for(int c=0;c<4;c++) {
    auto at=[&](int i){return int(sS16(p[4*(i&(width-1))+c]));};
    int left=-((size+1)>>1), right=left;
    int sum=(f1-f0)*at(left);
    for(int i=0;i<size;i++,right++) sum+=at(right)*f0+at(right+1)*f1;
    for(int i=0;i<width;i++,right++,left++) {
      sum+=at(right)*f0+at(right+1)*f1;
      unsigned value=sum>>6;
      unsigned product=sU16((value>>16)*amp)+sU16(value*(amp>>16))
                       +((unsigned(sU16(value))*sU16(amp))>>16);
      q[4*i+c]=sum>clip?32767:sMin(product,32767u);
      sum-=at(left+1)*f0+at(left)*f1;
    }
  }
}
