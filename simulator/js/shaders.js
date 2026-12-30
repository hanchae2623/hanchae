// 셰이더 모음.
// 재질 번호: 0 긴 결(좌우) 1 긴 결(앞뒤) 2 물결(기둥·문얼굴) 3 창틀 4 종이 5 기와 6 서까래 7 기단 8 초석 9 LED 10 전선 11 검은 틈 12 금속 13 창살
// 칸 더하기 화면(kan.html)은 같은 셰이더에 KAN을 켜서 쓴다(kan 함수). 부재마다 자리와 딸린 값이 정점과 함께 오고, 재질이 셋 는다: 14 벽돌을 그려 넣는 기단 15 새로 깎은 나무 16 옆으로 흐르는 서까래

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
precision highp sampler2DArray;
`;

/** 부재 꼭짓점을 화면 자리로 옮기는 공통 부분 */
const VERT_COMMON = `
layout(location=0) in vec3 aPos;
layout(location=1) in float aMat;
layout(location=2) in vec3 aNrm;
layout(location=3) in vec2 aUV;
layout(location=4) in vec4 aBake;
uniform float uScale;
uniform mat4 uVP;
#ifdef KAN
layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; layout(location=7) in vec4 iC;    // 부재의 자리: 행렬의 세 줄
layout(location=8) in vec4 iPart; layout(location=9) in float iAlpha;
#define uM mat4(iA.x, iB.x, iC.x, 0., iA.y, iB.y, iC.y, 0., iA.z, iB.z, iC.z, 0., iA.w, iB.w, iC.w, 1.)
#else
uniform mat4 uM;
#endif
uniform vec4 uLat;          // x: 창살이면 1, y: 뒤쪽 창이면 1, z: 자란 정도, w: 안 씀
uniform mat3x2 uUvMap;      // 창살이 빌려 쓰는 종이의 빛 지도 자리
const float PAPER_Y = -27.46;
void part(out vec3 p, out vec3 n) {
  p = aPos * uScale; n = aNrm;
  if (uLat.x > .5) {
    float d = length((p.xz - vec2(sign(p.x) * 11.2, 51.)) / vec2(11., 24.));
    float g = clamp(uLat.z * 1.7 - d * .5, 0., 1.); g = g * g * (3. - 2. * g);
    p.y = PAPER_Y + .02 + (p.y - PAPER_Y) * g - .02 * step(.001, g);
    if (uLat.y > .5) { p.xy = -p.xy - vec2(.05, .06); n.xy = -n.xy; }
  }
}`;

export const depthVS = `${HEAD}${VERT_COMMON}
#ifdef KAN
uniform float uFull; flat out float uAlpha;           // uFull이 1이면 흐린 부재도 빈틈없이 찍는다
#endif
void main() { vec3 p, n; part(p, n); gl_Position = uVP * (uM * vec4(p, 1.));
#ifdef KAN
  uAlpha = max(iAlpha, uFull);
#endif
}`;

export const depthFS = `${HEAD}
#ifdef KAN
flat in float uAlpha;
#else
uniform float uAlpha;
#endif
void main() {
  if (uAlpha < .999) { vec2 q = floor(gl_FragCoord.xy); if (fract(52.9829189 * fract(dot(q, vec2(.06711056, .00583715)))) >= uAlpha) discard; }
}`;

export const SHADOW = `
uniform sampler2DShadow uShadow;
uniform sampler2D uShadowRaw;
uniform mat4 uSunVP;
uniform vec4 uSoft;         // x: 막는 물체를 찾는 반경, y: 깊이 차 → 번짐, z·w: 번짐의 최소·최대
uniform float uSeed;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec2 spiral(float i, float n, float a) { a += i * 2.399963; return sqrt(i / n) * vec2(cos(a), sin(a)); }
float shadow(vec3 w, vec3 n) {
  vec4 s = uSunVP * vec4(w + n * .28, 1.); vec3 c = s.xyz * .5 + .5;
  if (c.x < .001 || c.y < .001 || c.x > .999 || c.y > .999 || c.z > 1.) return 1.;
  float j = ign(gl_FragCoord.xy + uSeed * 5.588), a = 6.2832 * j, sum = 0., cnt = 0.;
  for (int i = 0; i < 7; i++) { float z = textureLod(uShadowRaw, c.xy + spiral(float(i) + .5 + j * .4, 7., a) * uSoft.x, 0.).r; if (z < c.z - .0006) { sum += z; cnt += 1.; } }
  float pen = cnt > 0. ? clamp((c.z - sum / cnt) * uSoft.y, uSoft.z, uSoft.w) : uSoft.z;
  float l = 0.;
  for (int i = 0; i < 16; i++) l += textureLod(uShadow, vec3(c.xy + spiral(float(i) + .5, 16., a) * pen, c.z - .0003), 0.);
  return l / 16.;
}`;

export const TONE = `
const vec3 LUM = vec3(.2126, .7152, .0722);
vec3 tone(vec3 c) {                                   // Khronos PBR Neutral: 제품색을 되도록 그대로 둔다
  float x = min(c.r, min(c.g, c.b)), o = x < .024 ? x - 20.83 * x * x : .012; c -= o;
  float p = max(c.r, max(c.g, c.b)); if (p < .76) return c;
  float n = 1. - .0576 / (p + .24 - .76); c *= n / p;
  return mix(c, vec3(n), 1. - 1. / (.15 * (p - n) + 1.));
}
vec3 enc(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 dec(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }`;

export const mainVS = `${HEAD}${VERT_COMMON}
out vec3 vO, vN, vW, vWN; out vec2 vUV; out vec4 vB; flat out int vMat;
#ifdef KAN
flat out mat3 vR; flat out vec4 vPart; flat out float vAlpha;
#endif
void main() {
  vec3 p, n; part(p, n); vec4 w = uM * vec4(p, 1.);
#ifdef KAN
  mat3 M = mat3(uM); vR = mat3(M[0] / dot(M[0], M[0]), M[1] / dot(M[1], M[1]), M[2] / dot(M[2], M[2])); vPart = iPart; vAlpha = iAlpha; vWN = vR * n;      // 늘인 부재의 법선까지 맞는 행렬
#else
  vWN = mat3(uM) * n;
#endif
  vO = p; vN = n; vW = w.xyz; vUV = uLat.x > .5 ? uUvMap * vec3(p.x, p.z, 1.) : aUV; vB = aBake; vMat = int(aMat + .5);
  gl_Position = uVP * w;
}`;

export const mainFS = `${HEAD}${SHADOW}${TONE}
in vec3 vO, vN, vW, vWN; in vec2 vUV; in vec4 vB; flat in int vMat;
out vec4 frag;                                        // rgb: 화면색, a: 번질 빛
#ifdef KAN
flat in mat3 vR; flat in vec4 vPart; flat in float vAlpha;
#define uPart vPart
uniform vec3 uLeds[9]; uniform int uLedN;             // 칸마다 하나씩 있는 불빛
uniform sampler2D uContact, uLight; uniform float uSpan, uHouse;      // 위에서 내려다본 그늘(r 바닥, g 기단 위)과 밤 빛(r 바닥, g 기단 위, b 벽 안쪽인지), 벽이 둘러진 정도
#else
uniform mat4 uM; uniform vec4 uPart;                  // x: 기단에 대해 제자리에 있는 정도, y: 강조, z: 결 어긋남, w: 이웃이 갖춰진 정도
#endif
uniform sampler2D uAO, uLed0, uLed1;
uniform sampler2DArray uGrain, uSdf;
uniform vec3 uEye, uSun, uSunCol, uSky, uBounce, uWash;
uniform vec4 uLat;
uniform vec4 uWin;                                    // x: 앞창 1 뒤창 -1, y: 이전 무늬, z: 새 무늬, w: 바뀐 정도
uniform vec4 uBox;                                    // 창살 거리 지도가 덮는 범위
uniform vec3 uLedPos;
uniform float uLamp, uRoofOn, uInk, uLedMax, uDay;
const vec3 WARM = vec3(1., .565, .235);

float grain(int layer, vec2 uv, float k, vec3 T, vec3 B, inout vec3 n) {
  vec4 g = texture(uGrain, vec3(uv / (layer == 0 ? 46. : 35.) + uPart.z * vec2(.37, .71), float(layer)));
  n = normalize(n - k * ((g.r * 2. - 1.) * T + (g.g * 2. - 1.) * B)); return g.b;
}
vec3 led(vec3 e) { return pow(e, vec3(2.4)) * uLedMax; }
float sdf(vec2 q, float layer) { return texture(uSdf, vec3((q - uBox.xy) / (uBox.zw - uBox.xy), layer)).r * 5. - 1.; }
#ifdef KAN
/** 기단 옆면에 벽돌을 쌓는다. q: 변을 따라 간 거리와 높이, l: 변의 길이. 줄눈에 가까운 정도를 돌려주고 법선을 줄눈 쪽으로 눕힌다 */
float brick(vec2 q, float l, vec3 T, inout vec3 n) {
  float row = q.y < 5.55 ? 0. : q.y < 11.15 ? 1. : 2., w = l / max(round(l / 18.), 1.), x = q.x / w + (row == 1. ? .5 : 0.), k = fwidth(q.x) + fwidth(q.y);
  vec2 d = vec2((fract(x + .5) - .5) * w, abs(q.y - 5.55) < abs(q.y - 11.15) ? q.y - 5.55 : q.y - 11.15); if (row == 1. ? false : min(q.x, l - q.x) < .5) d.x = 9.;      // 모서리에는 줄눈이 없다
  vec2 g = smoothstep(.52, .16, abs(d)) * smoothstep(1.6, .4, k); n = normalize(n - .8 * (T * sign(d.x) * g.x * (1. - g.x) * 4. + vec3(0, 0, sign(d.y) * g.y * (1. - g.y) * 4.)) * .55); return max(g.x, g.y);
}
#endif
vec3 glowRamp(float z) { float t = clamp((z - 27.) / 48., 0., 1.); return mix(vec3(.93, .495, .090), vec3(.78, .335, .054), smoothstep(0., 1., t)); }

void main() {
  int m = vMat; bool back = !gl_FrontFacing; vec3 p = vO, N = normalize(back ? -vN : vN), n = N, a = abs(N), alb; float rough = .58, sheen = 1., k; vec3 emit = vec3(0.);
  float seat = uPart.x;
  // ── 재질 ─────────────────────────────────────────────
  if (m <= 1) {
    bool side = m == 0 ? a.x > .75 : a.y > .75; alb = vec3(.418, .296, .190); float h;
    if (side) h = grain(1, m == 0 ? p.yz : p.xz, .16, m == 0 ? vec3(0,1,0) : vec3(1,0,0), vec3(0,0,1), n);
    else {
      vec3 T = m == 0 ? vec3(1,0,0) : vec3(0,1,0), B = a.z > .7 ? (m == 0 ? vec3(0,1,0) : vec3(1,0,0)) : vec3(0,0,1);
      h = grain(0, vec2(dot(p, T), dot(p, B)), .20, T, B, n);
    }
    alb *= .87 + .25 * h; 
  } else if (m == 2) {
    alb = vec3(.446, .322, .212); vec3 T = a.x > .7 ? vec3(0,1,0) : vec3(1,0,0), B = a.z > .7 ? vec3(0,1,0) : vec3(0,0,1);
    alb *= .88 + .23 * grain(1, vec2(dot(p, T), dot(p, B)), .125, T, B, n);
  } else if (m == 3 || m == 13) {
    alb = vec3(.446, .322, .212); alb *= .93 + .12 * grain(1, a.x > .7 ? p.yz : p.xz, .05, vec3(1,0,0), vec3(0,0,1), n);
    if (m == 3 && max(a.x, a.y) > .9) {                // 틀에 찍힌 잔 점
      vec2 q = (a.x > a.y ? p.yz : p.xz) / .62, f = fract(q) - .5; float w = fwidth(q.x) + fwidth(q.y), v = smoothstep(.9, .25, w), r = length(f);
      n = normalize(n + v * .55 * smoothstep(.36, .1, r) * smoothstep(.0, .12, r) * (a.x > a.y ? vec3(0, f) : vec3(f.x, 0, f.y)) / max(r, .05)); alb *= 1. - .10 * v * smoothstep(.34, .12, r);
    }
  } else if (m == 4) { alb = vec3(.86, .85, .815); rough = .8; sheen = .5; }
  else if (m == 5) { alb = vec3(.0118, .0142, .0178); rough = .52; sheen = .85; grain(1, p.xy * .9, .018, vec3(1,0,0), vec3(0,1,0), n); }
  else if (m == 6) { alb = vec3(.468, .340, .222); alb *= .92 + .14 * grain(0, vec2(p.y * 1.2, p.x), .07, vec3(0,.848,.53), vec3(1,0,0), n); }
  else if (m == 7) {
    alb = vec3(.525, .496, .450); rough = .64; float g = texture(uGrain, vec3(p.xy / 61., 1.)).b; alb *= .965 + .07 * g;
    if (a.z > .9) { float q = (p.x + p.y) / .52, w = fwidth(q), v = smoothstep(.8, .2, w); n = normalize(n + v * .055 * cos(6.2832 * q) * vec3(.707, .707, 0)); }
    else { float l = p.z / .4, v = smoothstep(.8, .2, fwidth(l)); n = normalize(n + vec3(0, 0, v * .05 * cos(6.2832 * l))); }
  } else if (m == 8) { alb = vec3(.186, .205, .228); rough = .52; vec2 c = p.xy - sign(p.xy) * vec2(37.53, 27.54); alb *= .90 + .18 * grain(1, vec2(atan(c.y, c.x) * 8., p.z * 1.6), .10, vec3(-normalize(c + 1e-4).y, normalize(c + 1e-4).x, 0), vec3(0,0,1), n); }
#ifdef KAN
  else if (m == 14) {
    alb = vec3(.525, .496, .450); rough = .64; vec3 T = normalize(vec3(-N.y, N.x, 0.)); float g = texture(uGrain, vec3(a.z > .5 ? vW.xy / 61. : vec2(vUV.x * 655.35, vW.z) / 61., 1.)).b; alb *= .965 + .07 * g;
    if (a.z > .9) { float q = (vW.x + vW.y) / .52, w = fwidth(q), v = smoothstep(.8, .2, w); n = normalize(n + v * .055 * cos(6.2832 * q) * vec3(.707, .707, 0)); }
    else { float l = vW.z / .4, v = smoothstep(.8, .2, fwidth(l)); n = normalize(n + vec3(0, 0, v * .05 * cos(6.2832 * l))); alb *= 1. - .46 * brick(vec2(vUV.x * 655.35, p.z * 2.), vUV.y * 655.35, T, n); }
  } else if (m == 15) { alb = vec3(.418, .296, .190); vec3 T = a.z > .7 ? vec3(1,0,0) : normalize(vec3(-N.y, N.x, 0.)), B = a.z > .7 ? vec3(0,1,0) : vec3(0,0,1); alb *= .87 + .25 * grain(0, vec2(dot(p, T), dot(p, B)), .20, T, B, n); }
  else if (m == 16) { alb = vec3(.468, .340, .222); alb *= .92 + .14 * grain(0, vec2(p.x * 1.2, p.y), .07, vec3(.848,0,.53), vec3(0,1,0), n); }
#endif
  else if (m == 9) { alb = vec3(.80, .81, .82); rough = .16; sheen = 1.2; }
  else if (m == 10) { alb = vec3(.80, .80, .79); rough = .34; }
  else if (m == 11) { alb = vec3(.012); rough = .4; }
  else { alb = vec3(.42, .42, .43); rough = .3; sheen = 6.; }
#ifdef KAN
  mat3 R = vR;
#else
  mat3 R = mat3(uM);
#endif
  vec3 nW = normalize(R * n), gW = normalize(back ? -vWN : vWN);
  // ── 구워 둔 그늘과 밤 빛 ──────────────────────────────
  bool perVertex = m == 5 || (m >= 8 && m <= 12)
#ifdef KAN
    || m == 15
#endif
  ; vec3 ao3, l3; float aoSelf, aoAsm;
#ifdef KAN
  vec2 above = vW.xy / uSpan * .5 + .5;
  if (m == 14) { aoSelf = aoAsm = a.z > .9 ? 1. - .62 * texture(uContact, above).g : 1.; l3 = vec3(1., .56, .22) * (a.z > .9 ? texture(uLight, above).g : 0.); }
  else
#endif
  if (perVertex) { aoSelf = vB.r; aoAsm = vB.g; l3 = mix(vec3(1., .54, .17), WARM, .35) * 1.35 * mix(led(vB.bbb), led(vB.aaa), uRoofOn); }
  else { ao3 = texture(uAO, vUV).rgb; aoSelf = ao3.r; aoAsm = mix(ao3.g, ao3.b, uRoofOn); l3 = mix(led(texture(uLed0, vUV).rgb), led(texture(uLed1, vUV).rgb), uRoofOn) * vec3(1., 1.12, .74); }
  float ao = mix(aoSelf, aoAsm, uPart.w);
  if (back) ao *= .55;
  if (m >= 9 && m <= 12) ao = m == 11 ? .5 : 1.;
  if (m == 13) ao *= mix(.74, 1., clamp((abs(p.y) - 27.44) / .6, 0., 1.));
  ao *= 1. - .42 * exp(-max(vW.z, 0.) / 2.6) * clamp(.75 - nW.z, 0., 1.);     // 바닥에 가까운 옆면·밑면
  // 창 종이: 살 가장자리 그늘
  float outer = 0.;
  if (m == 4) {
    outer = uWin.x != 0. ? step(.5, -uWin.x * N.y) : step(.5, sign(p.x) * N.x);
    if (uWin.x != 0. && outer > .5) { vec2 q = vec2(p.x * uWin.x + min(uWin.x, 0.) * .05, p.z); float d = mix(sdf(q, uWin.y), sdf(q, uWin.z), uWin.w); ao *= 1. - .36 * exp(-max(d, 0.) / .62) * uLat.z; }
  }
  // ── 낮: 해와 하늘 ─────────────────────────────────────
  vec3 V = normalize(uEye - vW); float nl = dot(nW, uSun), sh = nl > 0. && dot(gW, uSun) > -.05 ? shadow(vW, gW) : 0.; nl = max(nl, 0.);
  vec3 hemi = mix(uBounce, uSky, nW.z * .5 + .5) * ao, day = uSunCol * nl * sh + hemi;
  float nv = max(dot(nW, V), .001), a2 = rough * rough; a2 *= a2; vec3 H = normalize(V + uSun); float nh = max(dot(nW, H), 0.), vh = max(dot(V, H), 0.);
  float D = a2 / (3.1416 * pow(nh * nh * (a2 - 1.) + 1., 2.)), F = .04 + .96 * pow(1. - vh, 5.); vec3 spec = uSunCol * sh * nl * D * F * .25 / max(mix(nl, 1., .4) * mix(nv, 1., .4), .05);
  vec3 r = reflect(-V, nW); spec += mix(uBounce * .6, uSky * 1.25, smoothstep(-.25, .6, r.z)) * (.035 + (1. - rough) * .30 * pow(1. - nv, 5.)) * ao * ao; spec *= sheen;
  if (m == 5) { float up = max(dot(nW, vec3(.44, .10, .89)), 0.); spec += vec3(.0245, .0250, .0261) * (1. - uDay) * up * up * ao; }      // 밤에도 기왓골이 보이게, 위에서 내리는 옅은 빛
  // ── 밤: 기단의 3500K 불빛 ─────────────────────────────
#ifdef KAN
  vec3 far_ = vec3(0.); float facing = 0.;
  if (uLamp > 0.) for (int i = 0; i < uLedN; i++) { vec3 L = uLeds[i] - vW; float d2 = dot(L, L), c = dot(nW, L / sqrt(d2)); far_ += WARM * 2.1 * 1600. / (d2 + 900.) * max(c * .86 + .14, 0.); facing += 2100. / (d2 + 700.) * max(-c * .8 + .2, 0.); }
  far_ *= smoothstep(-4., 10., vW.z - 14.) * mix(1., mix(texture(uLight, (vW.xy + nW.xy * 2.) / uSpan * .5 + .5).b, 1., .5 * smoothstep(76., 84., vW.z)), uHouse);      // 벽에 막혀 밖으로는 새지 않는다
#else
  vec3 L = uLedPos - vW; float d2 = dot(L, L); vec3 far_ = WARM * 2.1 * 1600. / (d2 + 900.) * max(dot(nW, L / sqrt(d2)) * .86 + .14, 0.) * smoothstep(-4., 10., vW.z - 14.);
#endif
  vec3 lamp = mix(far_, l3, seat) * uLamp;
  if (m == 4) {
    vec3 g = glowRamp(p.z) * (.88 + .15 * exp(-pow((p.z - 30.) / 30., 2.)));
#ifdef KAN
    float back = facing;
#else
    float back = 2100. / (d2 + 700.) * max(dot(-nW, L / sqrt(d2)) * .8 + .2, 0.);
#endif
    emit = g * uLamp * mix(clamp(back, 0., 1.), 1., seat) * outer; if (outer < .5) lamp *= .9;
  } else if (m == 13) {
    float t = clamp((abs(p.y) - 27.44) / .62, 0., 1.), side = 1. - a.y; emit = glowRamp(p.z) * uLamp * mix(.35, 1., seat) * (vec3(.40, .335, .30) + side * vec3(.42, .37, .30) * (1. - .7 * t)) * uLat.z;
  } else if (m == 9) emit = uLamp * vec3(2.6, 1.95, 1.2) * (.72 + .28 * nv);
  else if (m == 3) emit = glowRamp(p.z) * uLamp * seat * (vec3(.030, .022, .015) + (1. - max(a.x, a.y)) * .22 * (1. - a.z * .3));
  vec3 c = alb * (day + lamp * (m == 7 || m == 14 ? .78 : .56)) + spec + emit;
  vec3 col = enc(tone(c));
  // ── 도면 보기: 종이에 먹선 ────────────────────────────
  if (uInk > 0.) { float w = .955 + .045 * dot(nW, normalize(vec3(-.35, -.5, .8))); vec3 wash = uWash * w * (m == 5 ? .93 : 1.); wash = mix(wash, wash * vec3(1.02, .80, .50), uLamp * .9 * (m == 4 && outer > .5 ? 1. : m == 9 ? 1. : 0.)); col = mix(col, wash, uInk); }
  if (uPart.y > 0.) col = mix(col, vec3(.86, .60, .24), uPart.y * (.16 + .5 * pow(1. - nv, 2.5)));
  col += (ign(gl_FragCoord.xy + 17.3 + uSeed) - .5) / 255.;
  frag = vec4(col, clamp(dot(emit, LUM) * .72, 0., 1.) * (1. - .6 * uInk));
}`;

/** 칸 더하기 화면에서 쓰는 셰이더로 바꾼다 */
export const kan = (source) => source.replace('#version 300 es\n', '#version 300 es\n#define KAN\n');

export const groundVS = `${HEAD}
uniform mat4 uVP; out vec3 vW;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vW = vec3(q * 1500., 0.); gl_Position = uVP * vec4(vW, 1.); }`;

export const groundFS = `${HEAD}${SHADOW}${TONE}
in vec3 vW; out vec4 frag;
uniform sampler2D uContact, uGroundLed;
uniform vec3 uBg, uShade, uEye, uLedPos;              // uBg는 화면색 그대로
uniform float uDay, uLamp, uRoofOn, uHouse, uInk, uSpan, uLift, uAir;   // uAir: 부재가 떠 있는 정도. 바닥 그림자를 옅게 한다
void main() {
  vec2 q = vW.xy / uSpan * .5 + .5; float in_ = step(0., min(min(q.x, q.y), min(1. - q.x, 1. - q.y)));
  float ct = in_ > .5 ? texture(uContact, q).r : 0.;
  float sh = shadow(vW, vec3(0, 0, 1)); vec3 c = uBg * mix(uShade, vec3(1.), mix(sh, 1., max(uInk * .55, uAir * .62))); c *= 1. - ct * mix(.40, .22, uInk) * vec3(.92, .97, 1.);
  // 밤에 창과 기단 틈에서 바닥으로 떨어지는 빛
#ifdef KAN
  vec3 l = vec3(1., .56, .22) * (in_ > .5 ? texture(uGroundLed, q).r : 0.);      // 칸마다 새는 빛을 그때그때 그린 그림 (js/kan/stage.js)
#else
  vec2 g = vW.xy / 400. + .5, b = abs(vW.xy) - vec2(63., 51.5); vec3 l = vec3(0.);
  if (min(min(g.x, g.y), min(1. - g.x, 1. - g.y)) > 0.) { float x = clamp(g.x, .002, .998) * .5; l = pow(mix(texture(uGroundLed, vec2(x, g.y)).rgb, texture(uGroundLed, vec2(x + .5, g.y)).rgb, uRoofOn), vec3(2.4)) * .56 * (1. - smoothstep(12., 136., length(max(b, 0.)))); }   // 집에서 멀어질수록 스러진다
  l *= step(0., max(b.x, b.y));
  float d2 = dot(vW - uLedPos, vW - uLedPos); l = mix(vec3(1., .56, .22) * 40. / (d2 + 2600.) * step(0., max(b.x, b.y)), l, uHouse);
#endif
  vec3 lin = dec(clamp(c, 0., 1.)) + l * uLamp * uLift * mix(.55, 1.25, 1. - uDay);
  c = enc(min(lin, vec3(1.))); c += (ign(gl_FragCoord.xy + uSeed) - .5) / 255.; frag = vec4(c, 0.);
}`;

/** 바닥에 닿은 자리의 그늘: 위에서 내려다본 모양을 높이에 따라 옅게 찍는다 */
export const heightFS = `${HEAD}
in vec3 vO, vN, vW, vWN; in vec2 vUV; in vec4 vB; flat in int vMat; out vec4 frag;
#ifdef KAN
flat in mat3 vR; flat in vec4 vPart; flat in float vAlpha;
void main() { float v = exp(-max(vW.z, 0.) / 7.) * vAlpha, up = vMat == 14 ? 0. : exp(-abs(vW.z - 17.) / 5.) * vAlpha; frag = vec4(v, up, 0., v); }
#else
uniform float uAlpha;
void main() { float v = exp(-max(vW.z, 0.) / 7.) * uAlpha; frag = vec4(v, 0., 0., v); }
#endif
`;

/** 특징선: 두 점을 잇는 굵기 있는 선 */
export const lineVS = `${HEAD}
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB;
uniform mat4 uVP, uM; uniform vec4 uLat; uniform float uScale, uPx; uniform vec2 uRes; out float vD;
const float PAPER_Y = -27.46;
vec3 fix(vec3 p) { p *= uScale; if (uLat.x > .5) { p.y = PAPER_Y + (p.y - PAPER_Y) * uLat.z; if (uLat.y > .5) p.xy = -p.xy - vec2(.05, .06); } return p; }
void main() {
  vec4 a = uVP * (uM * vec4(fix(aA), 1.)), b = uVP * (uM * vec4(fix(aB), 1.)); vec2 u = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uRes; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.); vec2 n = vec2(-d.y, d.x);
  vec4 c = mix(a, b, u.x); c.xy += (n * (u.y * 2. - 1.) + d * (u.x * 2. - 1.) * .5) * uPx / uRes * c.w; c.z -= .00055 * c.w; vD = u.y * 2. - 1.; gl_Position = c;
}`;
export const lineFS = `${HEAD}
uniform vec4 uColor; in float vD; out vec4 frag;
void main() { frag = vec4(uColor.rgb, uColor.a * smoothstep(1., .55, abs(vD))); }`;

/** 바깥 윤곽: 뒷면을 조금 부풀려 그린다 */
export const hullVS = `${HEAD}${VERT_COMMON}
uniform vec2 uRes; uniform float uPx;
void main() { vec3 p, n; part(p, n); vec4 c = uVP * (uM * vec4(p, 1.)); vec2 d = (uVP * vec4(mat3(uM) * n, 0.)).xy * uRes; float l = length(d); c.xy += (l > 1e-5 ? d / l : vec2(0.)) * uPx * 2. / uRes * c.w; c.z += .00002 * c.w; gl_Position = c; }`;
export const hullFS = `${HEAD}
uniform vec4 uColor; out vec4 frag; void main() { frag = uColor; }`;

export const quadVS = `${HEAD}
out vec2 vUV; void main() { vUV = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUV * 2. - 1., 0., 1.); }`;

export const brightFS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uStep; in vec2 vUV; out vec4 frag;
void main() { vec3 s = vec3(0.); for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec4 c = texture(uTex, vUV + (vec2(x, y) * 2. - 1.) * uStep); s += c.rgb * c.rgb * c.a; } frag = vec4(s * .25, 1.); }`;
export const copyFS = `${HEAD}
uniform sampler2D uTex; in vec2 vUV; out vec4 frag; void main() { frag = texture(uTex, vUV); }`;
export const blurFS = `${HEAD}
uniform sampler2D uTex; uniform vec2 uStep; in vec2 vUV; out vec4 frag;
void main() { vec3 c = texture(uTex, vUV).rgb * .2270270; c += (texture(uTex, vUV + uStep * 1.3846154).rgb + texture(uTex, vUV - uStep * 1.3846154).rgb) * .3162162; c += (texture(uTex, vUV + uStep * 3.2307692).rgb + texture(uTex, vUV - uStep * 3.2307692).rgb) * .0702703; frag = vec4(c, 1.); }`;
export const mixFS = `${HEAD}
uniform sampler2D uTex, uG0, uG1, uG2; uniform float uBloom; in vec2 vUV; out vec4 frag;
void main() { vec3 c = texture(uTex, vUV).rgb; if (uBloom > 0.) { vec3 b = (texture(uG0, vUV).rgb * .30 + texture(uG1, vUV).rgb * .42 + texture(uG2, vUV).rgb * .62) * uBloom; c = 1. - (1. - c) * (1. - min(b, vec3(.95))); } frag = vec4(c, 1.); }`;
export const showFS = `${HEAD}
uniform sampler2D uTex; in vec2 vUV; out vec4 frag;
void main() { vec3 c = texture(uTex, vUV).rgb; c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.; frag = vec4(c, 1.); }`;
