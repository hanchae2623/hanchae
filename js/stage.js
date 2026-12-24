/* ============================================================
   볕채 무대
   집을 조금씩 돌려 가며 뽑은 장면(js가 아니라 그림)과 그 깊이를 이어 붙여,
   사이 각도와 불빛을 화면에서 바로 그립니다. 제품 도면은 싣지 않습니다.

   - WebGL2가 없거나, 데이터 절약·동작 줄이기를 켠 기기에서는 아무것도 받지 않고
     밑에 깔린 사진(poster) 두 장을 겹쳐 켜고 끕니다. 그래서 어디서나 그림은 보입니다.
   - 화면 배치(집의 크기와 자리)는 전부 CSS의 --s, --cx, --cy가 정합니다.
     여기서는 사진이 놓인 자리를 재어 그대로 따라 그릴 뿐입니다.
   ============================================================ */
(() => {
  'use strict';

  const SCENES = {
    hero: {
      yaws: [-45, -40, -35, -30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30], rest: -30,
      crop: [-1, 1, -.97, .745], frame: [1120, 960], wide: [-4.4, 2.3, -2.35, 1.6],
      dist: 7.6, el: 9.5, tz: .58, dim: .5, big: 560,
      plate: [-4.4, 2.3, -1.45, 1.45], plateM: [-2.2, 2.2, -2.35, 1.6]
    },
    light: {
      yaws: [14, 18, 22, 26, 30], rest: 22,
      crop: [-1, 1, -1, .7], frame: [1560, 1326], wide: [-2.1, 1.7, -1.35, 1.3],
      dist: 5.2, el: 6.5, tz: .60, dim: .5, big: 780,
      plate: [-2.1, 1.7, -1.35, 1.3], plateM: [-1.02, 1.02, -1.35, 1.16],
      // 각도마다 창살이 놓인 자리(at)와, 무늬 그림에서 그 각도의 칸(in): x, y, 폭, 높이
      windows: [
        { at: [.39744, .31674, .27179, .34087], in: [.00093, .00214, .19813, .48291] },
        { at: [.41026, .31674, .26667, .34389], in: [.20093, .00214, .19439, .48718] },
        { at: [.42308, .31373, .25897, .34691], in: [.40093, .00214, .18879, .49145] },
        { at: [.43590, .31373, .25128, .34691], in: [.60093, .00214, .18318, .49145] },
        { at: [.44872, .31373, .24359, .34992], in: [.80093, .00214, .17757, .49573] }
      ]
    }
  };
  const DEPTH = .95, LAMP = 2.4, TABLE_BACK = 3.6, WALL = 12;

  const VS = `#version 300 es
in vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }`;

  const FS = `#version 300 es
precision highp float; precision highp sampler2D;
#define read(s,u) textureLod(s,u,0.)
out vec4 o;
uniform vec2 R;                 // 캔버스 화소
uniform vec3 V;                 // 집 가운데의 x, y(위에서부터), 단위(100mm)당 화소
uniform vec4 C, W;              // 장면 칸, 바탕 그림이 덮는 범위 (x0,x1,y0,y1)
uniform vec4 G;                 // 넓은 등불 층의 범위
uniform vec4 K;                 // 거리, sin, cos, 카메라 높이
uniform vec4 T;                 // 두 장면을 돌릴 각도의 cos, sin
uniform vec3 M;                 // 두 장면 섞기, 카메라 옆·위 이동
uniform vec2 L;                 // 등불 세기, 켰을 때 방이 어두워지는 정도
uniform vec4 U; uniform vec2 H; // 넓은 등불 층의 자리, 가장자리 물림
uniform vec2 X;                 // 책상 뒤끝, 벽까지
uniform sampler2D tA, tB, tP, dA, dB;   // 두 장면, 바탕, 두 장면의 깊이와 자리
uniform sampler2D rgA, rgB;     // 둘레에서 가장 앞과 가장 뒤의 깊이
#ifdef PATCH
uniform sampler2D q0, q1;       // 창살 무늬 조각(지금, 다음)
uniform vec4 rA, rB;            // 조각이 놓일 자리
uniform vec4 cA, cB;            // 조각 그림 안의 자리(방빛)
uniform vec3 Q;                 // 지금 무늬, 다음 무늬의 정도, 등불 줄까지의 거리
#endif
vec3 dec(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
vec3 lam(vec3 c){ return c*c*c; }       // 등불 층은 어두운 쪽을 촘촘히 담으려고 세제곱근으로 저장
vec3 enc(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92, 1.055*pow(c,vec3(1./2.4))-.055, step(.0031308,c)); }
vec2 nc(vec2 p){ return vec2((p.x-C.x)/(C.y-C.x), (C.w-p.y)/(C.w-C.z)); }
vec2 uR(vec2 n){ n=clamp(n,H,1.-H); return vec2(n.x*.5, n.y*2./3.); }
vec2 uL(vec2 n){ n=clamp(n,H,1.-H); return vec2(.5+n.x*.5, n.y*2./3.); }
vec2 uW(vec2 p){ vec2 n=clamp(vec2((p.x-G.x)/(G.y-G.x),(G.w-p.y)/(G.w-G.z)),.004,.996); return U.xy+n*U.zw; }
// 화면 p, 깊이 z에 놓인 점이 집과 함께 돌고 난 뒤의 화면 자리와 깊이
vec3 turn(vec2 p, float z, vec2 cs){
  vec3 v=vec3(p/K.x*z, z-K.x);
  float b=v.y*K.y+v.z*K.z, c=v.y*K.z-v.z*K.y, x=v.x*cs.x-b*cs.y; b=v.x*cs.y+b*cs.x;
  vec3 r=vec3(x, b*K.y+c*K.z, b*K.z-c*K.y+K.x);
  return vec3((r.xy-M.yz)/r.z*K.x+M.yz, r.z);
}
// turn의 반대: 화면 q를 지나는 시선이 깊이 z에서 닿는 점이, 돌기 전 장면에서는 어디였는지
vec3 back(vec2 q, float z, vec2 cs){
  vec3 v=vec3((q-M.yz)/K.x*z+M.yz, z-K.x);
  float b=v.y*K.y+v.z*K.z, c=v.y*K.z-v.z*K.y, x=v.x*cs.x+b*cs.y; b=b*cs.x-v.x*cs.y;
  float s=b*K.z-c*K.y+K.x; return vec3(vec2(x,b*K.y+c*K.z)/s*K.x, s);
}
#define DEEP(d) (K.x+((d)-.5)*${(2 * DEPTH).toFixed(2)})
struct Hit { vec2 p; float z, o, c; };   // 장면 속 자리, 깊이, 집인 정도, 믿을 만한 정도
/* 시선을 앞에서 뒤로 조금씩 밀며 처음 닿는 면을 찾는다. 한 걸음은 장면 그림의 두 화소 반을 넘지 않아
   기둥이나 처마처럼 앞에 선 얇은 것을 건너뛰지 않는다. 앞에 선 것에 가려 이 장면에서는
   보이지 않는 곳이면, 가려지기 직전의 자리를 돌려주되 거의 믿지 않는다. */
Hit hunt(sampler2D S, sampler2D N, vec2 q, vec2 cs){
  Hit h=Hit(q,1e3,0.,1.); vec2 r=read(N,nc(q)).rg; if(r.x>r.y) return h;
  vec2 F=vec2(textureSize(S,0)), last=q; bool lost=false;
  float z=turn(q,DEEP(r.x),cs).z-.02, end=turn(q,DEEP(r.y),cs).z+.02, was=9., go=clamp(2.5/(min(V.z,F.x/(C.y-C.x))*abs(cs.y)+1e-4),.05,2.);
  for(int i=0;i<28&&z<end;i++){
    vec3 s=back(q,z,cs); vec4 d=texelFetch(S,ivec2(clamp(nc(s.xy),0.,.9999)*F),0); float g=DEEP(d.r)-s.z;
    if(d.g>.5){
      if(abs(g)<.008||(abs(g)<.04&&abs(was)<.04&&g*was<0.)) return Hit(s.xy,z,1.,1.);
      was=g; if(g>0.){ if(!lost) last=s.xy; z+=min(g,go); } else if(g>-.04) z+=g; else { lost=true; z+=go; }
    } else {
      if(abs(g)<.02&&d.g>.02&&h.o==0.) h=Hit(s.xy,z,1.,1.);      // 가장자리의 반투명한 자리
      was=9.; if(!lost) last=s.xy; z+=g>.008?min(g,go):go;
    }
  }
  // 보이는 면은 다 지났지만 그 뒤로 집에 가려지는 길이면, 비어 있는 것이 아니라 모르는 것이다
  for(int i=0;i<10&&h.o==0.&&!lost;i++){ z+=(K.x+.9-z)*.1+.02; lost=texelFetch(S,ivec2(clamp(nc(back(q,z,cs).xy),0.,.9999)*F),0).g>.5; }
  if(h.o==0.&&lost) h=Hit(last,1e3,1.,.003); return h;
}
vec3 show(vec3 a, vec3 l){
  vec3 x=a*(1.-L.y*min(L.x,1.))+l*L.x; float m=max(x.r,max(x.g,x.b)), s=m<=.62?m:.62+.38*(1.-exp(-(m-.62)/.38));
  float w=clamp((m-1.)/3.,0.,1.)*.3; return mix(x*s/max(m,1e-6), vec3(s), w);
}
#ifdef PATCH
vec3 pat(vec3 base, vec2 n, vec4 r, vec4 c, float row){
  vec2 t=(n-r.xy)/r.zw; if(Q.x+Q.y<=0.||any(lessThan(t,vec2(.004)))||any(greaterThan(t,vec2(.996)))) return base;
  vec2 u=c.xy+t*c.zw+vec2(0.,row*Q.z);
  vec3 a=read(q0,u).rgb, b=read(q1,u).rgb; if(row>.5){ a=lam(a); b=lam(b); } else { a=dec(a); b=dec(b); }
  return base*(1.-Q.x-Q.y)+a*Q.x+b*Q.y;
}
#endif
void main(){
  vec2 q=vec2(gl_FragCoord.x-V.x, V.y-(R.y-gl_FragCoord.y))/V.z;
  // 1. 움직이지 않는 것(책상과 방): 카메라가 살짝 옮겨 가면 멀수록 더 밀린다
  float dz=q.y/K.x*K.z-K.y, dy=q.y/K.x*K.y+K.z, t=dz<-1e-4?K.w/-dz:1e4;
  if(-K.x*K.z+t*dy>X.x) t=(X.y+K.x*K.z)/dy;
  vec2 p=q+M.yz*(K.x/t-1.);
  vec3 a=dec(read(tP,vec2((p.x-W.x)/(W.y-W.x),(W.w-p.y)/(W.w-W.z))).rgb);
  vec3 l=mix(lam(read(tA,uW(p)).rgb),lam(read(tB,uW(p)).rgb),M.x);
  vec2 e=min(q-C.xz,C.yw-q);
  if(min(e.x,e.y)>0.){
    // 2. 집 둘레의 책상: 그 각도에서 찍은 그림자와 비친 빛
    vec2 n=nc(p); float mA=read(dA,n).g, mB=read(dB,n).g;
    float near=min(min(p.x-C.x,C.y-p.x),p.y-C.z), f=smoothstep(0.,.16,near)*smoothstep(0.,.14,X.x>0.?${'BACK'}-.06-p.y:0.);
    vec2 g=vec2(1.-M.x,M.x)*f*vec2(1.-smoothstep(.02,.35,mA),1.-smoothstep(.02,.35,mB)); float s=g.x+g.y;
    if(s>0.){
      a=a*(1.-s)+dec(read(tA,uR(n)).rgb)*g.x+dec(read(tB,uR(n)).rgb)*g.y;
      l=l*(1.-s)+lam(read(tA,uL(n)).rgb)*g.x+lam(read(tB,uL(n)).rgb)*g.y;
    }
    // 3. 집: 이웃한 두 각도를 깊이로 돌려 맞춘 뒤 섞는다. 둘이 다른 면을 가리키면 앞에 있는 면이 이긴다
    Hit A=hunt(dA,rgA,q,T.xy), B=hunt(dB,rgB,q,T.zw); vec2 nA=nc(A.p), nB=nc(B.p), k=vec2(1.-M.x,M.x)*vec2(A.c,B.c);
    vec3 sA=read(dA,nA).rgb, sB=read(dB,nB).rgb; vec2 on=smoothstep(0.,.5,vec2(sA.g,sB.g))*vec2(A.o,B.o), z=vec2(A.z,B.z);
    // 가장자리는 둘 가운데 하나라도 분명히 보면 채운다. 섞는 비율이 0에 가까운 쪽은 서서히 빠진다
    vec2 seen=on*vec2(A.c,B.c)*smoothstep(0.,.2,vec2(1.-M.x,M.x)); float h=max(max(seen.x,seen.y),dot(k,on)/(k.x+k.y));
    vec2 w=k*on*(.02+.98*vec2(sA.b,sB.b))*(exp((min(z.x,z.y)-z)/.04)+.002)+1e-9; w/=w.x+w.y;
    if(h>0.){
      vec3 xA=dec(read(tA,uR(nA)).rgb), xB=dec(read(tB,uR(nB)).rgb), yA=lam(read(tA,uL(nA)).rgb), yB=lam(read(tB,uL(nB)).rgb);
#ifdef PATCH
      xA=pat(xA,nA,rA,cA,0.); yA=pat(yA,nA,rA,cA,1.); xB=pat(xB,nB,rB,cB,0.); yB=pat(yB,nB,rB,cB,1.);
#endif
      a=mix(a,xA*w.x+xB*w.y,h); l=mix(l,yA*w.x+yB*w.y,h);
    }
  }
  vec3 c=enc(show(a,l*${LAMP.toFixed(1)}));
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  o=vec4(c,1.);
}`;

  /* 장면 그림 속 깊이는 반 크기라 기둥 가장자리에서 앞뒤가 번져 있다. 색이 바뀌는 선에 맞춰
     제 크기로 또렷하게 다시 만든다. 장면마다 받을 때 한 번만 한다.
     r=깊이, g=집이 있는 자리, b=믿을 만한 색인지(앞에 선 기둥의 색이 묻은 뒷면은 0) */
  const PRE = `#version 300 es
precision highp float; precision highp sampler2D;
#define read(s,u) textureLod(s,u,0.)
out vec4 o; uniform sampler2D s; uniform vec2 F;
vec2 lim(vec2 n){ return clamp(n,2./F,1.-2./F); }
vec3 room(vec2 n){ return read(s,vec2(n.x*.5,n.y*2./3.)).rgb; }
vec3 lamp(vec2 n){ return read(s,vec2(.5+n.x*.5,n.y*2./3.)).rgb; }
// 모아 둔 합(무게, 자리, 자리의 제곱, 깊이)으로 평면을 맞춰 가운데(0,0)의 깊이를 읽는다
float flat3(mat3 a){
  a/=a[0].x; vec2 m=a[0].yz, t=a[2].yz-m*a[2].x; float xx=(a[1].x+a[1].y)*.5-m.x*m.x+.12, yy=(a[1].x-a[1].y)*.5-m.y*m.y+.12, xy=a[1].z-m.x*m.y;
  return a[2].x-dot(m,vec2(yy*t.x-xy*t.y,xx*t.y-xy*t.x))/(xx*yy-xy*xy);
}
void main(){
  vec2 n=lim(gl_FragCoord.xy/F), at[25]; float z[25], d=read(s,vec2(.25+n.x*.25,2./3.+n.y/3.)).r, lo=d, hi=d, sure=1.;
  for(int i=0;i<25;i++){ at[i]=lim(n+vec2(i%5-2,i/5-2)*2./F); z[i]=read(s,vec2(.25+at[i].x*.25,2./3.+at[i].y/3.)).r; lo=min(lo,z[i]); hi=max(hi,z[i]); }
  if(hi-lo>.06){
    // 앞면과 뒷면을 나눠 평균 색을 모으고, 깊이는 저마다 평면을 맞춰 이 화소까지 늘여 읽는다. 앞뒤 사이로 번진 값은 뺀다
    vec3 c=room(n), k=lamp(n), Fc=vec3(0.), Fk=Fc, Bc=Fc, Bk=Fc; float mid=(lo+hi)*.5, q=0., qw=0.; mat3 f=mat3(0.), b=f;
    for(int i=0;i<25;i++){
      vec2 g=vec2(i%5-2,i/5-2); float near=step(z[i],mid), w=(smoothstep(.2,.5,abs(z[i]-mid)/(hi-lo))+1e-4)*exp(-dot(g,g)*.35), m=exp(-dot(g,g)*1.2); q+=near*m; qw+=m;
      vec3 x=room(at[i]), y=lamp(at[i]), e=vec3(1.,g), v=vec3(e.xy*z[i],g.y*z[i]); mat3 s=mat3(e,vec3(dot(g,g),g.x*g.x-g.y*g.y,g.x*g.y),v)*w; Fc+=x*w*near; Fk+=y*w*near; f+=s*near; near=1.-near; Bc+=x*w*near; Bk+=y*w*near; b+=s*near;
    }
    Fc/=f[0].x; Fk/=f[0].x; Bc/=b[0].x; Bk/=b[0].x; q/=qw; vec3 u=Fc-Bc, v=Fk-Bk; float r=dot(u,u)+dot(v,v), front=(dot(c-Bc,u)+dot(k-Bk,v))/max(r,1e-6);
    // 경계에서 두 화소 안쪽만 색으로 정하고, 그보다 멀면 깊이를 그대로 믿는다
    front=mix(q,front,smoothstep(.0008,.006,r)*smoothstep(.04,.14,q)*smoothstep(.04,.14,1.-q));
    if(front>.15) d=min(flat3(f),mid); else { d=max(flat3(b),mid); sure=1.-smoothstep(.03,.12,front); }   // 반쯤 섞인 가장자리는 앞면과 함께 움직이게 앞면에 붙인다
  }
  o=vec4(d,read(s,vec2(n.x*.25,2./3.+n.y/3.)).r,sure,1.);
}`;

  /* 화면의 한 점이 돌면서 지나갈 수 있는 둘레(E)에서 집의 가장 앞과 가장 뒤 깊이. 집이 없으면 앞뒤를 뒤집어 둔다 */
  const RNG = `#version 300 es
precision highp float; precision highp sampler2D;
out vec4 o; uniform sampler2D s; uniform vec2 E;
void main(){
  ivec2 F=textureSize(s,0), c=ivec2(gl_FragCoord.xy*8.), e=ivec2(ceil(E))+4; float lo=2., hi=-1.;
  for(int y=-e.y;y<=e.y;y+=3) for(int x=-e.x;x<=e.x;x+=3){ vec4 d=texelFetch(s,clamp(c+ivec2(x,y),ivec2(0),F-1),0); if(d.g>.01){ lo=min(lo,d.r); hi=max(hi,d.r); } }
  o=hi<0.?vec4(1.,0.,0.,1.):vec4(lo-1./255.,hi+1./255.,0.,1.);
}`;

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const rad = Math.PI / 180;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const slowNet = navigator.connection && (navigator.connection.saveData || /(^|-)2g$/.test(navigator.connection.effectiveType || ''));
  const weak = (navigator.deviceMemory || 8) <= 2;                                   // 메모리가 아주 작은 기기는 사진만
  const portrait = matchMedia('(max-width: 820px), (max-aspect-ratio: 1/1)');        // CSS가 세로 사진으로 바꾸는 조건과 같다
  const few = Math.min(screen.width, screen.height) <= 560 && (navigator.deviceMemory || 8) <= 4;   // 보급형 휴대폰은 각도를 반만

  /* 마우스(펜)의 자리는 한 곳에서만 듣는다. 손가락은 여기 넣지 않는다 */
  const mouse = { x: 0, y: 0, on: false };
  const stages = [];
  const wakeAll = () => stages.forEach(s => s.wake());
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; wakeAll(); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mouse.on = false; wakeAll(); });
  addEventListener('blur', () => { mouse.on = false; wakeAll(); });
  addEventListener('scroll', wakeAll, { passive: true });

  async function bitmap(url) {
    try {
      const r = await fetch(url); if (!r.ok) throw new Error(r.status);
      return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      const im = new Image(); im.decoding = 'async'; im.src = url; await im.decode(); return im;
    }
  }

  class Stage {
    constructor(root) {
      this.root = root; this.name = root.dataset.stage; this.cfg = SCENES[this.name]; this.dir = root.dataset.src;
      this.poster = root.querySelector('img'); this.yaw = this.goal = this.cfg.rest; this.lit = +(root.dataset.lit || 0); this.litGoal = this.lit;
      this.mx = this.my = 0; this.visible = false; this.raf = 0; this.slow = this.calm = 0; this.cut = 1; this.fine = false;
      this.pat = { now: '', next: '', k: 0, tex: {} };
      // keys는 쓰는 각도의 원래 번호, frames와 lo·hi는 그 안에서의 순서
      const Y = this.cfg.yaws, mid = Y.indexOf(this.cfg.rest); this.keys = Y.map((_, i) => i).filter(i => !few || !((i - mid) % 2) || !i || i === Y.length - 1);
      this.frames = []; this.lo = this.hi = this.keys.indexOf(mid); this.far = this.filling = this.again = false;
      stages.push(this);
      new ResizeObserver(() => { this.box = null; this.size(); this.wake(); }).observe(root);
      new IntersectionObserver(es => { this.visible = es[es.length - 1].isIntersecting; if (this.visible) this.wake(); }).observe(root);
      if (!still.matches && !slowNet && !weak) {
        const near = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { near.disconnect(); this.load(); } }, { rootMargin: root.dataset.margin || '900px 0px' });
        const range = new IntersectionObserver(es => { this.far = !es[es.length - 1].isIntersecting; if (this.far) this.trim(); else this.fill(); }, { rootMargin: '200% 0px' });
        const go = () => { near.observe(root); range.observe(root); };
        if (document.readyState === 'complete') go(); else addEventListener('load', () => setTimeout(go, 60));
        if (portrait.addEventListener) portrait.addEventListener('change', () => { if (this.plate) this.setPlate().then(() => this.wake(), () => {}); });
      }
      this.wake();
    }

    /* 사진이 놓인 자리에서 집의 가운데와 배율을 읽는다 */
    view() {
      if (this.box) return this.box;
      const cs = getComputedStyle(this.root), n = k => parseFloat(cs.getPropertyValue(k)), a = this.root.getBoundingClientRect(), b = this.poster.getBoundingClientRect();
      const x0 = n('--x0'), y1 = n('--y1'), s = b.width / n('--w');
      return this.box = { w: a.width, h: a.height, s, x: b.left - a.left - x0 * s, y: b.top - a.top + y1 * s };
    }

    size() {
      const { gl, cv } = this; if (!gl) return; const v = this.view();
      const d = Math.min(this.fine ? 2 : devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (v.w * v.h))) * this.cut;   // 420만 화소는 넘기지 않는다
      const w = Math.max(1, Math.round(v.w * d)), h = Math.max(1, Math.round(v.h * d)); this.d = w / v.w; this.dirty = true;
      // 캔버스는 크기를 바꾸는 순간 비워지므로 바로 다시 그린다. 다음 차례로 미루면 한 번 까맣게 번쩍인다
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; this.draw(); }
    }

    /* 마우스가 집에서 얼마나 떨어져 있는지: 0이면 집 위, 1이면 집 반 채쯤 떨어진 곳 */
    away() {
      if (!mouse.on) return 9;
      const r = this.root.getBoundingClientRect(), v = this.view(); if (mouse.y < r.top || mouse.y > r.bottom) return 9;
      const x = (mouse.x - r.left - v.x) / v.s, y = -(mouse.y - r.top - v.y) / v.s;
      return Math.max(0, Math.hypot(x / .85, (y + .08) / .78) - 1);
    }

    async load() {
      if (this.gl) return;
      const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
      const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl || gl.isContextLost() || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return;
      this.cv = cv; this.gl = gl; const c = this.cfg, v = this.view();
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.fail(); });
      // 화면 화소에 맞는 크기만 받는다
      const need = v.s * Math.min(devicePixelRatio || 1, 2); this.set = need > c.big * .8 && (navigator.deviceMemory || 8) >= 4 ? 'l' : 'm';
      try {
        const k = this.lo, [f] = await Promise.all([this.get(k), this.setPlate(), this.build()]); if (!this.gl) return;
        this.frames[k] = this.scene(f);
      } catch (err) { if (this.gl) { console.warn('무대', err); this.fail(); } return; }
      this.root.append(cv); this.size(); if (this.dirty) this.draw(); requestAnimationFrame(() => { this.root.classList.add('is-live'); this.wake(); });
      this.root.dispatchEvent(new CustomEvent('stage:live'));
      this.fill();
    }

    get(k) { return bitmap(this.dir + this.set + '/f' + String(this.keys[k]).padStart(2, '0') + '.webp'); }

    /* 움직이지 않는 방 그림. 가로 화면과 세로 화면이 다르다 */
    async setPlate() {
      const small = portrait.matches, im = await bitmap(this.dir + (small ? 'plate-m.webp' : 'plate.webp')); if (!this.gl || small !== portrait.matches) return;
      const old = this.plate; this.plate = this.tex(im); this.span = small ? this.cfg.plateM : this.cfg.plate; this.dirty = true; if (old) this.gl.deleteTexture(old);
    }

    /* 나머지 각도를 지금 각도에서 가까운 순서로 받는다 */
    async fill() {
      if (this.filling) { this.again = true; return; }
      if (this.far || !this.gl || !this.frames[this.lo]) return; this.filling = true;
      const Y = this.cfg.yaws, y = this.yaw, d = i => Math.abs(Y[this.keys[i]] - y), order = this.keys.map((_, i) => i).filter(i => !this.frames[i]).sort((a, b) => d(a) - d(b)); let at = 0;
      const next = async () => {
        while (at < order.length && this.gl && !this.far) {
          const i = order[at++]; let im;
          try { im = await this.get(i); await new Promise(r => requestAnimationFrame(r)); } catch { continue; }
          if (!this.gl || this.far) return;
          this.frames[i] = this.scene(im); while (this.frames[this.lo - 1]) this.lo--; while (this.frames[this.hi + 1]) this.hi++; this.wake();
        }
      };
      await Promise.all([next(), next(), next()]); this.filling = false; if (this.again) { this.again = false; this.fill(); }
    }

    /* 화면에서 두 쪽 넘게 멀어지면 지금 각도 앞뒤 두 장만 남기고 비운다. 돌아오면 다시 받는다 */
    trim() {
      if (!this.gl) return; const [i, j] = this.pair();
      this.frames.forEach((f, k) => { if (f && k !== i && k !== j) { this.gl.deleteTexture(f.t); this.gl.deleteTexture(f.z); this.gl.deleteTexture(f.r); delete this.frames[k]; } }); this.lo = i; this.hi = j;
    }

    /* 지금 각도를 사이에 둔 두 장 */
    pair() {
      const Y = i => this.cfg.yaws[this.keys[i]], y = clamp(this.yaw, Y(this.lo), Y(this.hi)); let i = this.lo; while (i < this.hi - 1 && Y(i + 1) <= y) i++;
      const j = Math.min(i + 1, this.hi); return [i, j, y, j === i ? 0 : clamp((y - Y(i)) / (Y(j) - Y(i)), 0, 1)];
    }

    fail() { this.gl = null; this.root.classList.remove('is-live'); if (this.cv) this.cv.remove(); this.root.dispatchEvent(new CustomEvent('stage:fail')); this.wake(); }

    /* 셰이더 셋을 함께 맡겨 두고 다 됐는지만 가끔 묻는다. 결과를 바로 물으면 그동안 화면이 멈춘다 */
    async build() {
      const { gl, cfg: c } = this, ext = gl.getExtension('KHR_parallel_shader_compile');
      const e = c.el * rad, D = c.dist, S = Math.sin(e), O = Math.cos(e), cz = c.tz + D * S, z = (TABLE_BACK + D * O) * O + cz * S, back = ((TABLE_BACK + D * O) * S - cz * O) / z * D;
      const fs = FS.replace('BACK', '(' + back.toFixed(4) + ')');
      const make = f => {
        const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); }
        gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); return p;
      };
      const pre = make(PRE), rng = make(RNG), p = make(this.name === 'light' ? fs.replace('es\n', 'es\n#define PATCH\n') : fs), all = [pre, rng, p];
      while (ext && !all.every(p => gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))) { await new Promise(r => setTimeout(r, 30)); if (!this.gl) return; }
      for (const p of all) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(o => gl.getShaderInfoLog(o)).join(''));
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.useProgram(this.pre = pre); pre.F = gl.getUniformLocation(pre, 'F'); gl.uniform1i(gl.getUniformLocation(pre, 's'), 7); this.fbo = gl.createFramebuffer();
      gl.useProgram(this.rng = rng); rng.E = gl.getUniformLocation(rng, 'E'); gl.uniform1i(gl.getUniformLocation(rng, 's'), 6);
      gl.useProgram(this.main = p);
      const u = this.u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; u[k] = gl.getUniformLocation(p, k); }
      const [cw, ch] = c.frame, hh = ch / 2, ww = Math.round((c.wide[1] - c.wide[0]) / (c.wide[3] - c.wide[2]) * hh);
      gl.uniform4f(u.C, ...c.crop); gl.uniform4f(u.G, ...c.wide); gl.uniform4f(u.K, D, S, O, cz); gl.uniform4f(u.U, .5, 2 / 3, ww / (2 * cw), 1 / 3); gl.uniform2f(u.H, 1 / cw, 1 / ch); gl.uniform2f(u.X, TABLE_BACK, WALL);
      ['tA', 'tB', 'tP', 'dA', 'dB', 'q0', 'q1', '', 'rgA', 'rgB'].forEach((k, i) => u[k] && gl.uniform1i(u[k], i)); this.blank = this.tex(null);
    }

    tex(im) {
      const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (im) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, im); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      if (im && im.close) im.close(); return t;
    }

    /* 장면 한 장: 그림과, 거기서 다시 만든 깊이 */
    scene(im) {
      const { gl, pre, rng } = this, w = (im.width || im.naturalWidth) / 2, h = (im.height || im.naturalHeight) * 2 / 3, t = this.tex(im), z = gl.createTexture();
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, z); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, z, 0); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.useProgram(pre); gl.uniform2f(pre.F, w, h); gl.viewport(0, 0, w, h); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.drawArrays(gl.TRIANGLES, 0, 3);
      // 두 각도 사이에서 한 점이 옮겨 갈 수 있는 가장 먼 거리만큼 둘러본다
      const Y = this.keys.map(i => this.cfg.yaws[i]), gap = Math.sin(Math.max(...Y.slice(1).map((y, i) => y - Y[i])) * rad) * DEPTH + .015, px = w / (this.cfg.crop[1] - this.cfg.crop[0]);
      const r = gl.createTexture(), rw = Math.ceil(w / 8), rh = Math.ceil(h / 8); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, r); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rw, rh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r, 0); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.useProgram(rng); gl.uniform2f(rng.E, gap * px, gap * px * Math.sin(this.cfg.el * rad) + 2); gl.viewport(0, 0, rw, rh); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, z); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(this.main); return { t, z, r };
    }

    draw() {
      const { gl, u, cfg: c, cv, d, keys } = this, v = this.view(); if (!gl || !this.frames[this.lo]) return;   // 첫 장면이 오기 전
      const [i, j, y, m] = this.pair();
      gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(u.R, cv.width, cv.height); gl.uniform3f(u.V, v.x * d, v.y * d, v.s * d); gl.uniform4f(u.W, ...this.span);
      const a = (y - c.yaws[keys[i]]) * rad, b = (y - c.yaws[keys[j]]) * rad; gl.uniform4f(u.T, Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)); gl.uniform3f(u.M, m, this.mx, this.my); gl.uniform2f(u.L, this.lit, c.dim);
      const put = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t || this.blank); }; const A0 = this.frames[i], B0 = this.frames[j]; put(0, A0.t); put(1, B0.t); put(2, this.plate); put(3, A0.z); put(4, B0.z); put(8, A0.r); put(9, B0.r);
      if (u.Q) {
        const P = this.pat, R = c.windows, A = P.tex[P.now], B = P.tex[P.next]; put(5, A); put(6, B);
        gl.uniform3f(u.Q, A ? 1 - P.k : 0, B ? P.k : 0, .5);
        const a = R[keys[i]], b = R[keys[j]]; gl.uniform4f(u.rA, ...a.at); gl.uniform4f(u.cA, ...a.in); gl.uniform4f(u.rB, ...b.at); gl.uniform4f(u.cB, ...b.in);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3); this.dirty = false;
    }

    wake() { if (!this.raf && this.visible !== false && !document.hidden) { this.t = 0; this.raf = requestAnimationFrame(t => this.tick(t)); } }

    tick(t) {
      this.raf = 0; if (!this.visible) return; const dt = this.t ? Math.min(.1, (t - this.t) / 1000) : .016, raw = this.t ? t - this.t : 16; this.t = t;
      if (this.aim) this.aim(this, t);
      const go = (k, g, s) => { const x = this[k], n = x + (g - x) * (1 - Math.exp(-dt / s)); this[k] = Math.abs(g - n) < 1e-4 ? g : n; return this[k] !== x; };
      let move = false;
      if (!still.matches) { move = go('yaw', this.goal, .24) || move; move = go('mx', this.gx || 0, .3) || move; move = go('my', this.gy || 0, .3) || move; }
      const lit = go('lit', this.litGoal, this.litGoal > this.lit ? .16 : .34); if (lit) this.root.style.setProperty('--lit', clamp(this.lit, 0, 1).toFixed(3));
      const P = this.pat; if (P.next !== P.now) { P.k = Math.min(1, P.k + dt / .5); move = true; if (P.k >= 1) { P.now = P.next; P.k = 0; } }
      if (this.gl && (move || lit || this.dirty)) this.draw();
      if (this.gl && move && !this.filling) this.pace(raw); else if (this.slow) this.slow--;
      if (move || lit || this.busy) this.raf = requestAnimationFrame(n => this.tick(n)); else this.t = 0;
    }

    /* 기기가 얼마나 잘 따라오는지 보고 그리는 화소 수를 고른다.
       화소가 굵은 화면에서는, 부드럽게 따라오는 기기일 때만 두 배로 그린 뒤 줄여 보여 윤곽을 고르게 한다(fine).
       버거워지면 되돌리고 다시 올리지 않는다. 그래도 느리면 화소를 줄이는데, 절전 모드의 초당 30장(33ms)까지는 봐준다 */
    pace(raw) {
      const own = Math.min(devicePixelRatio || 1, 2);
      if (raw <= (this.fine ? 25 : 45)) {
        if (this.slow) this.slow--;
        if (!this.fine && own < 2 && raw < 21 && ++this.calm > 20) { this.fine = true; this.size(); }
        return;
      }
      this.slow += Math.min(8, raw / 24 | 0); if (this.slow < 24) return;   // 많이 느릴수록 빨리 알아챈다
      this.slow = 0; this.calm = -Infinity;
      if (this.fine) this.fine = false; else if (this.d > own * .5) this.cut *= .75; else return;
      this.size();
    }

    /* 창살 무늬 바꾸기. 조각 그림은 고를 때 받는다 */
    async pattern(name) {
      if (!this.gl || !this.cfg.windows) return false;
      const P = this.pat; if (name && !P.tex[name]) { try { P.tex[name] = this.tex(await bitmap(this.dir + this.set + '/' + name + '.webp')); } catch { return false; } }
      if (P.next !== P.now && P.k > .5) P.now = P.next; P.next = name; P.k = 0; if (P.next === P.now) this.dirty = true; this.wake(); return true;
    }
  }

  document.addEventListener('visibilitychange', wakeAll);
  window.Hanchae = Object.assign(window.Hanchae || {}, { Stage, stages, mouse, still, clamp, smooth });
})();
