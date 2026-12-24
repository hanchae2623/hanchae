/**
 * 방을 그리는 셰이더.
 *
 * 벽은 z = 0인 평면이고, 방 안쪽(보는 사람 쪽)으로 갈수록 z가 커진다. 자리는 모두 방 사진의
 * 칸(700 x 1254)으로 잰다. 화면의 점마다 눈에서 빛줄기를 하나 쏘아 문짝, 마루, 벽, 창밖 가운데
 * 무엇에 닿는지 찾고 그 자리의 빛을 셈한다.
 */

export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

const COMMON = `#version 300 es
precision highp float;

const vec4 GAP = vec4(157., 350., 547., 862.);     // 창이 난 자리 (왼쪽, 위, 오른쪽, 아래)
const vec2 PANE = vec2(168., 490.2);               // 창호지 한 장
const vec3 PANE_AT = vec3(168.2, 367.7, 361.8);    // 창호지의 왼쪽(왼 문짝, 오른 문짝), 위
const float MID = 352., FLOOR = 890.;

uniform vec2 uSize;               // 그리는 화면 (px)
uniform vec3 uEye;                // 눈의 자리: x, y, 벽에서 떨어진 거리
uniform vec3 uLens;               // 화면에서 눈이 향한 점 (px), 초점 거리 (px)
uniform vec4 uDoor;               // 왼쪽 문이 열린 각도의 cos, sin, 오른쪽 문의 cos, sin
uniform vec4 uCovered;            // 왼쪽 문이 벽을 가리는 왼쪽 끝과 오른쪽 끝, 오른쪽 문의 두 끝
uniform vec2 uLeaf;               // 문짝의 폭, 두께
uniform vec2 uSun;                // 볕의 기울기: 옆, 높이
uniform sampler2D uLattice;       // 창살 (한 칸에 3px)

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

/* 네모 안이면 1, 밖이면 0. 가장자리는 soft만큼 흐리다 */
float box(vec2 p, vec4 r, float soft) {
  vec2 a = smoothstep(r.xy - soft, r.xy + soft, p) * (1. - smoothstep(r.zw - soft, r.zw + soft, p));
  return a.x * a.y;
}
float paneLeft(vec2 at) { return at.x < MID ? PANE_AT.x : PANE_AT.y; }

/* 문을 닫았을 때의 자리 at에 살이 있으면 1. blur는 흐림 (칸) */
float lattice(vec2 at, float blur) {
  vec2 uv = (at - vec2(paneLeft(at), PANE_AT.z)) / PANE;
  return textureLod(uLattice, uv, log2(max(blur * 3., 1.))).r;
}
float pane(vec2 at, float soft) {
  float x = paneLeft(at);
  return box(at, vec4(x, PANE_AT.z, vec2(x, PANE_AT.z) + PANE), soft);
}

/* 볕이 문짝 하나를 지나며 줄어드는 정도. f에서 볕이 온 쪽으로 거슬러 올라가 문짝과 만나는 곳을 본다 */
float throughLeaf(vec3 f, float wallX, float hinge, float way, vec2 turn, float blur) {
  float u = (wallX - hinge) / (way * turn.x + uSun.x * turn.y), back = f.z - u * turn.y;
  if (u < -blur || u > uLeaf.x + blur || back < 0.) return 1.;
  vec2 at = vec2(hinge + way * u, f.y - uSun.y * back);
  float cover = box(vec2(u, at.y), vec4(0., GAP.y, uLeaf.x, GAP.w), blur);
  return 1. - cover * (1. - .5 * pane(at, blur) * (1. - lattice(at, blur)));
}

/* 방 안의 한 점 f(x, y, z)에 드는 볕 */
float sunAt(vec3 f, float blur) {
  vec2 wall = f.xy + vec2(uSun.x, -uSun.y) * f.z;
  float lit = box(wall, GAP + vec4(1, 1, -1, -1) * (blur + .5), blur + .5);
  if (lit < .004) return 0.;
  return lit * throughLeaf(f, wall.x, GAP.x, 1., uDoor.xy, blur) * throughLeaf(f, wall.x, GAP.z, -1., uDoor.zw, blur);
}

/* 화면의 점을 벽 위의 자리로 */
vec2 onWall(vec2 px) { return uEye.xy + (px - uLens.xy) * uEye.z / uLens.z; }

/* 눈에서 벽의 점 p로 가는 길이 문짝에 닿는 곳. t는 눈에서 벽까지를 0-1로 잰 거리 */
struct Hit { float t; vec2 at; int face; float way; vec2 turn; };
const int NONE = 0, INNER = 1, OUTER = 2, END = 3;

void leaf(inout Hit hit, vec2 p, float hinge, float way, vec2 turn) {
  vec2 along = vec2(way * turn.x, turn.y), out_ = vec2(way * turn.y, -turn.x);
  float dx = p.x - uEye.x;
  for (int face = INNER; face <= END; face++) {
    vec2 from = vec2(hinge, 0.), dir = along;
    if (face == OUTER) from += out_ * uLeaf.y;
    if (face == END) { from += along * uLeaf.x; dir = out_; }
    float a = (p.x - from.x - dx * from.y / uEye.z) / (dir.x + dx * dir.y / uEye.z);
    float t = 1. - (from.y + a * dir.y) / uEye.z, y = uEye.y + t * (p.y - uEye.y);
    if (a < 0. || a > (face == END ? uLeaf.y : uLeaf.x) || y < GAP.y || y > GAP.w || t <= 0. || t >= hit.t) continue;
    hit = Hit(t, vec2(hinge + way * (face == END ? uLeaf.x : a), y), face, way, turn);
  }
}
Hit doors(vec2 p) {
  Hit hit = Hit(1.0001, p, NONE, 0., vec2(1, 0));
  if (p.x > uCovered.x - .1 && p.x < uCovered.y + .1) leaf(hit, p, GAP.x, 1., uDoor.xy);
  if (p.x > uCovered.z - .1 && p.x < uCovered.w + .1) leaf(hit, p, GAP.z, -1., uDoor.zw);
  return hit;
}
/* 마루까지의 거리. 마루를 보고 있지 않으면 1 */
float toFloor(vec2 p) { return p.y > FLOOR ? (FLOOR - uEye.y) / (p.y - uEye.y) : 1.; }
vec3 pointAt(vec2 p, float t) { return vec3(mix(uEye.xy, p, t), uEye.z * (1. - t)); }
`;

/** 공기 중에 보이는 빛줄기. 작은 화면(1/4)에 따로 그린다 */
export const BEAMS = COMMON + `
out vec4 color;
const float STEPS = 28.;
void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), p = onWall(px);
  float far = min(toFloor(p), doors(p).t), near = max(0., 1. - 760. / uEye.z);
  float jitter = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))), sum = 0.;
  for (float i = 0.; i < STEPS; i++) {
    vec3 f = pointAt(p, mix(near, far, (i + jitter) / STEPS));
    sum += sunAt(f, 1.5 + f.z * .012) * (1. - .5 * f.z / 760.);
  }
  color = vec4(vec3(sum / STEPS), 1.);
}`;

/** 빛줄기의 거친 알갱이를 고르게 편다 */
export const SOFTEN = `#version 300 es
precision highp float;
uniform sampler2D uBeams;
uniform vec2 uSize;
out vec4 color;
void main() {
  float sum = 0., all = 0.;
  for (float y = -3.; y < 4.; y += 1.5) for (float x = -3.; x < 4.; x += 1.5) {
    float w = exp(-(x * x + y * y) / 6.);
    sum += w * texture(uBeams, (gl_FragCoord.xy + vec2(x, y)) / uSize).r; all += w;
  }
  color = vec4(vec3(sum / all), 1.);
}`;

export const ROOM = COMMON + `
out vec4 color;

uniform sampler2D uOn, uOff;      // 불 켠 방, 불 끈 방
uniform sampler2D uView;          // 창밖
uniform sampler2D uHaze;          // 빛줄기
uniform vec4 uPhoto;              // 방 사진이 덮는 칸: x, y, 1/폭, 1/높이
uniform vec4 uOutside;            // 풍경을 놓는 자리 (px): 왼쪽, 위, 1/폭, 1/높이
uniform vec4 uGrade;              // 방 사진의 색: 채도, rgb
uniform vec3 uDay;                // 볕의 색
uniform vec4 uFire;               // 불을 댄 자리 x, y, 번진 거리, 등불 색에서 볕 색으로 바뀐 정도
uniform vec3 uLamp;               // 등불 x, y, 세기
uniform vec4 uAir;                // 빛줄기, 눈부심, 먼지, 화면 가장자리의 어둠
uniform float uTime;

const vec3 FLAME = vec3(1., .41, .13);
const vec3 PHOTO_EYE = vec3(365., 641., 1300.);

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f *= f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 lin(vec3 c) { return c * c; }
/* 방 사진. 갈림길 안에서는 texture()가 번짐을 잘못 짐작하므로 얼마나 줄여 볼지 직접 정한다. blur는 흐림 (칸) */
vec3 photo(sampler2D map, vec2 at, float blur) {
  float fine = float(textureSize(map, 0).x) * uPhoto.z * max(uEye.z / uLens.z, blur);
  return textureLod(map, (at - uPhoto.xy) * uPhoto.zw, log2(max(fine, 1.))).rgb;
}

/* 불이 번져 온 정도. 종이에 물이 스미듯 가장자리가 고르지 않다 */
float reach(vec2 at) {
  float ahead = uFire.z - distance(at, uFire.xy), wide = 50. + max(uFire.z, 0.) * .3;
  if (ahead < -73.) return 0.;                        // 결이 흔들 수 있는 거리(73) 밖은 재지 않아도 안다
  if (ahead > wide + 73.) return 1.;
  return smoothstep(0., 1., (ahead - (noise(at * .028) - .5) * 110. - (noise(at * .1) - .5) * 36.) / wide);
}
/* 불 켠 방 사진에 오늘의 볕 색을 입힌다 */
vec3 lit(vec2 at) {
  vec3 c = photo(uOn, at, 0.);
  float grey = dot(c, vec3(.35, .5, .15));
  return lin(mix(c, max(grey + (c - grey) * uGrade.x, 0.) * uGrade.yzw, uFire.w));
}
/* 볕을 받은 나무. 달빛 아래에서는 붉은 기가 빠진다 */
vec3 wood() { return mix(vec3(.23), vec3(.42, .2, .085), mix(1., .12 + .88 * uGrade.x, uFire.w)); }
vec3 flame(float strength) { return 1. - exp(-2.1 * FLAME * strength); }

/* 벽과 나무 */
vec3 room(vec2 at) {
  float light = max(reach(at), .5 * uLamp.z * exp(-distance(at, uLamp.xy) / 210.));
  return light < 1. ? mix(lin(photo(uOff, at, 0.)), lit(at), light) : lit(at);
}

/* 뒤에서 빛이 드는 창호지. slant는 살 그림자가 눕는 쪽, unit은 화면 1px에 담기는 칸 */
vec3 paper(vec2 at, vec2 slant, float unit) {
  float fire = reach(at), edge = fire * (1. - fire) * 4.;
  vec2 pull = uLamp.xy - at;
  float far = length(pull);
  vec2 lean = mix(pull * min(.05, 12. / max(far, 1.)), slant, fire);
  float bar = lattice(at, max(.4, .6 * unit)), shade = 0.;
  for (float k = .2; k < 1.1; k += .2) shade = max(shade, lattice(at + lean * k, max(.5 + 2.4 * k, unit)) * (1. - .3 * k));

  float h = far / 92., lamp = uLamp.z * 1.8 * pow(1. + h * h, -2.1);
  vec2 off = (at - vec2(MID, 590.)) / vec2(300., 390.);
  float rim = dot(off, off);                          // 가운데는 희게, 가장자리로 갈수록 볕 색이 짙다
  vec3 day = pow(mix(vec3(1., .62, .27), uDay, uFire.w), vec3(.7 + 1.3 * rim)) * (1.08 - .3 * rim);
  vec3 light = flame(lamp) * (1. - fire) + (day + FLAME * edge * .4) * fire;
  float fibre = pow(photo(uOn, at, 0.).g / .72, 1.6);
  vec3 dark = lin(photo(uOff, at, 0.)) * (.4 - .12 * bar) * (1. - fire) * (1. - .75 * min(lamp * 3., 1.));
  return dark + light * fibre * pow(vec3((1. - bar) * (1. - .42 * shade)), vec3(1., 1.12, 1.25)) + day * bar * fire * wood() * .15;
}

vec3 leafColor(Hit hit, float x) {
  float c = hit.turn.x, s = hit.turn.y, unit = uEye.z / uLens.z / max(abs(hit.way * c + (x - uEye.x) * s / uEye.z), .08);
  if (hit.face == END) return wood() * (.1 + .3 * uDay) * (.7 + .6 * noise(vec2(hit.at.y * .06, hit.way * 9.)));
  float sheet = pane(hit.at, .6);
  if (hit.face == INNER) {
    // 문이 돌면 볕이 문짝에 비껴 들어 그림자가 길어진다
    float along = hit.way * uSun.x * c - s, toward = max(hit.way * uSun.x * s + c, .3);
    vec2 slant = vec2(hit.way * along, -uSun.y) / toward * 5.;
    vec3 p = paper(hit.at, clamp(slant, -13., 13.), unit);
    // 사진 속 문짝의 가장자리에는 틈으로 샌 빛이 찍혀 있어 조금 안쪽의 나무를 쓴다
    vec2 frame = clamp(hit.at, hit.way > 0. ? vec2(160., 353.5) : vec2(354., 353.5), hit.way > 0. ? vec2(350., 858.) : vec2(544., 858.));
    return mix(room(frame) * (1. + s), p * (1. - .22 * s), sheet);
  }
  // 바깥 면: 살이 앞에 있고 볕을 바로 받는다
  float bar = lattice(hit.at, max(.4, .6 * unit)), rim = bar - lattice(hit.at + vec2(-hit.way * 1.2, 1.2), max(.6, .6 * unit));
  vec3 front = wood() * uDay * (.75 + 1.2 * max(rim, 0.));
  vec3 back = uDay * .72 * (1. - .45 * lattice(hit.at + vec2(hit.way * 4., -4.), 1.5));
  return mix(front * .8, mix(back, front, bar), sheet);
}

vec3 floorColor(vec2 p, float t) {
  vec3 f = pointAt(p, t);
  vec2 at = PHOTO_EYE.xy + (f.xy - PHOTO_EYE.xy) * PHOTO_EYE.z / (PHOTO_EYE.z - f.z);
  float fire = reach(at);
  float soft = photo(uOn, at, 20.).g, grain = clamp(lin(photo(uOn, at, 0.)).g / (soft * soft + .004), 0., 2.4);
  float sun = sunAt(f, .7 + f.z * .016) * fire;
  // 등불은 마루에 비친 모습으로도 보인다
  vec2 m = (p - vec2(uLamp.x, 2. * FLOOR - uLamp.y)) / vec2(80., 250.);
  vec3 c = mix(lin(photo(uOff, at, 0.)), lit(at) * mix(1., .62, smoothstep(0., 70., f.z)), fire);
  return c + wood() * grain * (uDay * sun * 1.5 + vec3(1., .78, .5) * uLamp.z * .34 * exp(-dot(m, m)));
}

vec3 outside(vec2 px, vec2 p) {
  // 문틀의 두께
  vec2 q = uEye.xy + (p - uEye.xy) * (1. + 24. / uEye.z);
  if (box(q, GAP, .01) < .5) {
    float up = q.y > GAP.w ? 1.5 : q.y < GAP.y ? .35 : .8;
    return wood() * uDay * up * (.8 + .4 * noise(q.y > GAP.w || q.y < GAP.y ? vec2(p.x * .05, p.y * 1.3) : vec2(p.x * 1.3, p.y * .05)));
  }
  vec3 c = lin(textureLod(uView, (px - uOutside.xy) * uOutside.zw, log2(max(float(textureSize(uView, 0).x) * uOutside.z, 1.))).rgb);
  return mix(c * 1.04, 1. - exp(-c * 3.2) + uDay * .1, uAir.y);         // 문이 열릴 때는 눈이 부셔도 나무의 윤곽은 남는다
}

/* 볕 속을 떠다니는 먼지 */
float motes(vec2 p, float far) {
  float sum = 0.;
  for (float i = 0.; i < 3.; i++) {
    float t = 1. - (110. + 180. * i) / uEye.z;
    if (t > far) continue;
    vec2 g = mix(uEye.xy, p, t) / 70. + vec2(i * 7.3 + uTime * .02, uTime * (.03 + .012 * i));
    float h = hash(floor(g) + i * 17.);
    vec2 sway = vec2(sin(uTime * (.3 + h) + h * 40.), cos(uTime * (.22 + h) + h * 90.)) * .1;
    float r = .008 + .013 * fract(h * 91.);
    sum += step(.4, h) * smoothstep(r, 0., length(fract(g) - .5 - (vec2(h, fract(h * 57.)) - .5) * .7 - sway)) * (.6 + .4 * sin(uTime * (.7 + h) + h * 60.));
  }
  return sum;
}

vec3 wallColor(vec2 p) {
  float gap = length(max(max(GAP.xy - p, p - GAP.zw), 0.)), fire = reach(p);
  return room(p) * (1. + 1.5 * fire * exp(-gap / 46.)) + uDay * uAir.y * .12 * exp(-gap / 60.);
}

/* 화면의 점에서 보이는 것: 벽 위의 자리, 부딪힌 문짝, 마루까지의 거리 */
struct Sight { vec2 p; Hit hit; float ground; };
Sight look(vec2 px) { vec2 p = onWall(px); return Sight(p, doors(p), toFloor(p)); }

/* 문짝, 마루, 창밖, 벽 가운데 어디인지 */
int area(Sight s) {
  if (s.hit.face != NONE && s.hit.t <= s.ground) return s.hit.face + (s.hit.way > 0. ? 0 : 3);
  return s.p.y > FLOOR ? 7 : box(s.p, GAP, .01) > .5 ? 8 : 9;
}
vec3 scene(vec2 px, Sight s) {
  int here = area(s);
  return here < 7 ? leafColor(s.hit, s.p.x) : here == 7 ? floorColor(s.p, s.ground) : here == 8 ? outside(px, s.p) : wallColor(s.p);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), uv = gl_FragCoord.xy / uSize;
  Sight sight = look(px);
  vec2 p = sight.p;
  float far = min(sight.hit.t, sight.ground);

  // 문짝과 벽이 만나는 모서리에서만 네 곳을 찍어 고르게 편다. 문이 닫혀 있으면 모서리는 창이 난 자리의 둘레와 마루 끝뿐이다
  int here = area(sight), dots = 1;
  vec2 edge = min(abs(p - GAP.xy), abs(p - GAP.zw));
  if (uDoor.y + uDoor.w > 0. || min(min(edge.x, edge.y), abs(p.y - FLOOR)) < uEye.z / uLens.z) for (int i = 0; i < 4; i++) if (area(look(px + vec2(i & 1, i >> 1) - .5)) != here) { dots = 4; break; }
  vec3 c = vec3(0.);
  for (int i = 0; i < dots; i++) {
    vec2 at = px;
    if (dots > 1) { at += vec2[4](vec2(-.375, -.125), vec2(.125, -.375), vec2(.375, .125), vec2(-.125, .375))[i]; sight = look(at); }
    c += scene(at, sight);
  }
  c /= float(dots);

  if (uAir.x + uAir.z > 0.) c += pow(uDay, vec3(1.4)) * textureLod(uHaze, uv, 0.).r * (uAir.x + uAir.z * 6. * motes(p, far));
  vec2 v = uv * 2. - 1.;
  c *= 1. - uAir.w * dot(v, v);
  color = vec4(sqrt(clamp(c, 0., 1.)) + (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 110., 1.);
}`;
