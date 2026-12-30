// 여러 칸짜리 집을 그리는 부분. js/stage.js의 그리는 차례와 셰이더를 그대로 쓰되, 같은 부재는 한 번에 여러 벌 그린다.
//
// 그릴 내용 f에는 한칸 화면의 것에 더해 다음이 온다.
//   items  부재들 { mesh, piece, m(행렬 세 줄 12개), seat, glow, grain, near, alpha, c(가운데), r(반지름) }
//   stamp  부재의 자리나 흐림이 바뀔 때마다 커지는 수. 카메라만 움직일 때는 그림자와 바닥 그늘을 다시 만들지 않는다
//   sides  불빛이 새는 바깥 변 { x, y, turn, half, on },  leds  칸마다의 불빛 [x, y, z, 세기],  rooms  칸의 네 변
//   plots  칸을 더할 수 있는 빈자리 { x, y, hx, hy, on, hot }

import * as S from '../shaders.js';
import { Stage } from '../stage.js';
import { texture, target, bind } from '../gl.js';
import { vec, rad } from '../math.js';

const STRIDE = 17, SPAN = 310, CONTACT = 512, LIGHT = 256;
const HIGH = new Set(['roof', 'ridge', 'under', 'strut', 'purlin_f', 'beam_l', 'lintel_f', 'nose_fr']);      // 바닥에 그늘을 남기지 않는 높은 부재
const { kan } = S;

/** 위에서 내려다본 밤 빛. r: 바닥에, g: 기단 위에 떨어지는 빛, b: 벽 안쪽인지 */
const lightFS = `${S.HEAD}
uniform vec4 uSide[20]; uniform float uOn[20]; uniform vec4 uLeds[9], uRooms[9]; uniform int uSideN, uLedN; uniform float uSpan;
in vec2 vUV; out vec4 frag;
void main() {
  vec2 w = (vUV * 2. - 1.) * uSpan; float g = 0., b = 0., top = 0., inside = 0., off = 1e4;
  for (int i = 0; i < uLedN; i++) { vec4 q = uRooms[i]; vec2 e = min(w - q.xz, q.yw - w), k = smoothstep(vec2(-1.), vec2(1.), e); inside = max(inside, k.x * k.y); off = min(off, length(max(-e, 0.))); }
  for (int i = 0; i < uSideN; i++) {
    vec2 n = vec2(sin(uSide[i].z), -cos(uSide[i].z)), q = w - uSide[i].xy; float d = dot(q, n) - 1.5, t = dot(q, vec2(-n.y, n.x)), a = uSide[i].w;
    float leak = exp(-abs(d) / 3.2) * smoothstep(a + 4., a - 9., abs(t)); b += leak * 1.05 * uOn[i];
    if (d <= 0.) continue; float cut = 17. * d / max(d - 23., .1), k = uOn[i] * a / 25.;
    for (int j = 0; j < 4; j++) {
      float h = 32. + 12. * float(j), see = smoothstep(cut - 10., cut + 10., h) * step(23., d), up = h - 17.;
      for (int s = -1; s < 2; s++) { float x = t - float(s) * a * .62, r = d * d + x * x, u = r + h * h, v = r + up * up; g += k * see * d * h / (u * u); top += k * d * up / (v * v); }
    }
  }
  float near = 0., open = 0.; for (int i = 0; i < uLedN; i++) { vec2 q = w - uLeds[i].xy; float d2 = dot(q, q); near += uLeds[i].w * (1.5 * exp(-d2 / 900.) + 380. / (d2 + 900.)); open += uLeds[i].w * (1. - uLeds[i].z) * 40. / (d2 + 2600.); }
  g = (g * 62. + open) * (1. - smoothstep(34., 165., off));      // 집에서 멀어질수록 스러진다
  frag = vec4(g, mix(b + top * 46., near + b * .4, inside), inside, 1.);
}`;

/** 칸을 더할 수 있는 빈자리: 바닥에 그은 점선 네모 */
const plotVS = `${S.HEAD}
uniform mat4 uVP; uniform vec4 uAt[25]; uniform vec2 uState[25]; out vec2 vP; flat out vec2 vHalf, vOn;
void main() { vec4 q = uAt[gl_InstanceID]; vec2 s = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., h = q.zw + 3.; vP = s * h; vHalf = q.zw; vOn = uState[gl_InstanceID]; gl_Position = uVP * vec4(q.xy + vP, .12, 1.); }`;
const plotFS = `${S.HEAD}
uniform vec3 uColor; in vec2 vP; flat in vec2 vHalf, vOn; out vec4 frag;
void main() {
  vec2 q = abs(vP) - vHalf + 4.; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - 4., w = fwidth(d) + 1e-4, line = smoothstep(.45 + w, .45, abs(d));
  float along = abs(vP.x) - vHalf.x > abs(vP.y) - vHalf.y ? vP.y : vP.x, dash = smoothstep(.22, .30, abs(fract(along / 7.) - .5));
  frag = vec4(uColor, vOn.x * max(line * mix(dash, 1., vOn.y) * mix(.62, 1., vOn.y), step(d, 0.) * mix(.05, .13, vOn.y)));
}`;

export class KanStage extends Stage {
  programs() {
    return [['main', kan(S.mainVS), kan(S.mainFS)], ['depth', kan(S.depthVS), kan(S.depthFS)], ['height', kan(S.mainVS), kan(S.heightFS)], ['ground', S.groundVS, kan(S.groundFS)], ['light', S.quadVS, lightFS], ['plot', plotVS, plotFS], ...this.finish()];
  }

  vertices() {
    const gl = this.gl, { model } = this; this.fast = gl.createBuffer(); this.shelf = new Map(); this.box = {}; this.shaded = this.touched = null;
    // 기단 부재에서 조명과 전선만 따로 뽑아 차례 뒤에 붙인다. 벽돌은 js/kan/base.js가 새로 만든다
    const idx = Array.from(model.idx), base = model.parts.base, only = (mats) => { const start = idx.length; for (let i = base.start; i < base.start + base.count; i += 3) if (mats.includes(model.mat[model.idx[i]])) idx.push(model.idx[i], model.idx[i + 1], model.idx[i + 2]); return { start, count: idx.length - start }; };
    this.range = { ...model.parts, led: only([9, 11]), cable: only([10, 12]) };
    this.index = new Uint16Array(idx); this.house = this.instanced(this.mesh(this.pack(model.pos, model.nrm, model.uv, model.mat), this.index));
    this.lats = {}; model.meta.lattices.forEach((l, layer) => { const m = model.lattices[l.id]; this.lats[l.id] = { layer, count: m.count, vao: this.instanced(this.mesh(this.pack(m.pos, m.nrm, null, 13), m.idx)) }; });
  }
  /** 부재마다 따로 오는 값의 자리를 연다 */
  instanced(vao) { const gl = this.gl; gl.bindVertexArray(vao); for (let l = 5; l < 10; l++) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); return vao; }

  pictures() { const { ground, ...rest } = this.images; this.images = { ...rest, ground: document.createElement('canvas') }; super.pictures(); this.gl.deleteTexture(this.tGround); this.images = rest; }

  shades() {
    super.shades(); const gl = this.gl, half = !!this.half;
    this.tGround = texture(gl, { internal: half ? gl.RGBA16F : gl.RGBA8, format: gl.RGBA, type: half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, w: LIGHT, h: LIGHT }); this.fLight = target(gl, this.tGround);
  }
  get contactSize() { return CONTACT; }
  get span() { return SPAN; }

  /** 지붕 조각과 기단처럼 그때그때 만드는 모양. 한 번 올린 것은 다시 올리지 않고, 안 쓰게 되면 지운다 */
  shelve(piece) {
    let e = this.shelf.get(piece); if (!e) { const vao = this.instanced(this.mesh(piece.data, piece.idx)), gl = this.gl; gl.bindVertexArray(vao); e = { vao, buffers: [gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING), gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING)] }; gl.bindVertexArray(null); this.shelf.set(piece, e); }
    e.used = true; return e.vao;
  }
  sweep() { const gl = this.gl; for (const [k, e] of this.shelf) { if (!e.used) { gl.deleteVertexArray(e.vao); e.buffers.forEach((b) => gl.deleteBuffer(b)); this.shelf.delete(k); } e.used = false; } }

  // ── 묶기 ──
  render(f, still = false) { if (this.lost || this.gl.isContextLost()) return; this.gather(f); super.render(f, still); }

  /** 같은 부재끼리 묶어 한 줄로 적어 올린다. 묶음 안에서 흐린 것은 뒤로 보낸다 */
  gather(f) {
    const gl = this.gl, groups = new Map(); let n = 0;
    for (const p of f.items) { if (p.alpha <= 0.004) continue; const k = p.piece ?? p.mesh; let g = groups.get(k); if (!g) groups.set(k, (g = { mesh: p.mesh, piece: p.piece, solid: [], fade: [] })); (p.alpha >= 0.999 ? g.solid : g.fade).push(p); n++; }
    const { eye } = this.camera_(f.camera), windows = groups.get('window_f'), seen = (p) => { const e = vec.sub(eye, p.c); return -(p.m[1] * e[0] + p.m[5] * e[1]) > 0; };
    const lat = windows && { mesh: 'lattice', solid: windows.solid.filter(seen), fade: windows.fade.filter(seen) }, all = [...groups.values()]; n += lat ? lat.solid.length + lat.fade.length : 0;
    if (!this.table || this.table.length < n * STRIDE) this.table = new Float32Array(Math.ceil(n * 1.5) * STRIDE);
    const T = this.table; let i = 0; const write = (p) => { const o = i++ * STRIDE; T.set(p.m, o); T[o + 12] = p.seat; T[o + 13] = p.glow; T[o + 14] = p.grain; T[o + 15] = p.near; T[o + 16] = p.alpha; };
    for (const g of lat ? [...all, lat] : all) { g.from = i; g.n = g.solid.length; g.all = g.n + g.fade.length; g.solid.forEach(write); g.fade.forEach(write); }
    // 지붕을 앞에서부터 먼저 그려, 가려질 곳을 미리 덜어 낸다
    const far = (g) => (g.piece && g.solid[0] ? vec.len(vec.sub(g.solid[0].c, eye)) : 1e6); all.sort((a, b) => far(a) - far(b));
    this.groups = all; this.lattice = lat; this.seenItems = f.items;
    for (const g of all) g.vao = g.piece ? this.shelve(g.piece) : this.house; this.sweep();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fast); gl.bufferData(gl.ARRAY_BUFFER, T.subarray(0, i * STRIDE), gl.DYNAMIC_DRAW);
  }
  camera_(c) { const a = rad(c.az), e = rad(c.el), dir = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)]; return { eye: vec.add(c.target, vec.scale(dir, c.dist)) }; }

  reach(target_, dir) { let r = 60; for (const p of this.frame.items) if (p.alpha > 0.004) r = Math.max(r, vec.dot(vec.sub(p.c, target_), dir) + p.r); return r + 12; }
  extent(f, c) { let r = 0; for (const p of f.items) if (p.alpha > 0.02) r = Math.max(r, vec.len(vec.sub(p.c, c)) + p.r); return r; }

  /** from번째부터 n벌을 그린다. part가 solid면 지붕은 기와까지만 */
  put(g, from, n, part = 'all') {
    if (!n) return; const gl = this.gl, vao = g.mesh === 'lattice' ? this.lats[this.frame.lattice.show].vao : g.vao; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.fast);
    for (let k = 0; k < 5; k++) gl.vertexAttribPointer(5 + k, k < 4 ? 4 : 1, gl.FLOAT, false, STRIDE * 4, from * STRIDE * 4 + k * 16);
    const [start, count] = g.mesh === 'lattice' ? [0, this.lats[this.frame.lattice.show].count] : g.piece ? [0, part === 'solid' ? g.piece.solid ?? g.piece.idx.length : g.piece.idx.length] : [this.range[g.mesh].start, this.range[g.mesh].count];
    gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, start * 2, n);
  }
  plain(u, f, on = 0) { this.gl.uniform4f(u.uLat, on, 0, f.lattice.grow, 0); }

  shadow(f, i, refine) { const key = refine && i > 0 ? null : f.stamp; if (key !== null && key === this.shaded) return; super.shadow(f, i, refine); this.shaded = key; }
  casters(u, f) {
    this.gl.uniform1f(u.uFull, 0); this.plain(u, f); for (const g of this.groups) this.put(g, g.from, g.all, 'solid');
    if (f.fine && this.lattice) { this.plain(u, f, 1); this.put(this.lattice, this.lattice.from, this.lattice.all); }
  }
  touch(f) { if (f.stamp === this.touched) return; this.touched = f.stamp; super.touch(f); this.spill(f); }
  feet(u, f) { this.plain(u, f); for (const g of this.groups) if (!HIGH.has(g.mesh)) this.put(g, g.from, g.all); }

  /** 창과 기단 틈에서 새는 빛을 위에서 내려다본 그림으로 */
  spill(f) {
    const gl = this.gl, u = this.use('light'), sides = f.sides.slice(0, 20), leds = f.leds.slice(0, 9); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fLight); gl.viewport(0, 0, LIGHT, LIGHT); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    if (sides.length) { gl.uniform4fv(u.uSide, sides.flatMap((s) => [s.x, s.y, s.turn, s.half])); gl.uniform1fv(u.uOn, sides.map((s) => s.on)); } if (leds.length) { gl.uniform4fv(u.uLeds, leds.flat()); gl.uniform4fv(u.uRooms, f.rooms.slice(0, 9).flat()); }
    gl.uniform1i(u.uSideN, sides.length); gl.uniform1i(u.uLedN, leds.length); gl.uniform1f(u.uSpan, SPAN); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ── 본 그림 ──
  lit(f, cam) {
    const gl = this.gl, v = super.lit(f, cam), leds = f.leds.slice(0, 9); bind(gl, 7, this.contact[2].t); gl.uniform1i(v.uContact, 7); bind(gl, 8, this.tGround); gl.uniform1i(v.uLight, 8); gl.uniform1f(v.uSpan, SPAN); gl.uniform1f(v.uHouse, f.house);
    if (leds.length) gl.uniform3fv(v.uLeds, leds.flatMap((l) => [l[0], l[1], 19])); gl.uniform1i(v.uLedN, leds.length); return v;
  }
  /** 재질까지 그리기 */
  paint(u, f, g, from, n) {
    const gl = this.gl, L = f.lattice, layer = (id) => this.lats[id].layer; if (g.mesh === 'roof') gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
    this.plain(u, f, g.mesh === 'lattice' ? 1 : 0); if (g.mesh === 'lattice') gl.uniformMatrix3x2fv(u.uUvMap, false, this.uvMap('window_f'));
    gl.uniform4f(u.uWin, g.mesh === 'window_f' || g.mesh === 'lattice' ? 1 : 0, layer(L.from), layer(L.to), L.mix); this.put(g, from, n); gl.disable(gl.CULL_FACE);
  }
  scene(f, cam) {
    const gl = this.gl; this.floor(f, cam); if (f.plots?.length) this.mark(f, cam);
    let u = this.lit(f, cam); for (const g of this.groups) this.paint(u, f, g, g.from, g.n); if (this.lattice) this.paint(u, f, this.lattice, this.lattice.from, this.lattice.n);
    // 나타나거나 사라지는 부재는 먼 것부터 하나씩: 깊이를 먼저 채워 속이 비치지 않게 한다
    const fade = this.groups.flatMap((g) => g.fade.map((p, i) => ({ g, p, at: g.from + g.n + i }))), L = this.lattice; if (!fade.length) return this.rest();
    fade.sort((a, b) => vec.dot(vec.sub(a.p.c, b.p.c), cam.dir));
    for (const { g, p, at } of fade) {
      const d = this.use('depth'), w = g.mesh === 'window_f' && L ? L.fade.indexOf(p) : -1; gl.uniform1f(d.uScale, this.model.scale); gl.uniformMatrix4fv(d.uVP, false, cam.vp); gl.uniform1f(d.uFull, 1); this.plain(d, f); gl.colorMask(false, false, false, false); this.put(g, at, 1); if (w >= 0) { this.plain(d, f, 1); this.put(L, L.from + L.n + w, 1); } gl.colorMask(true, true, true, true);
      u = this.lit(f, cam); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, p.alpha); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); this.paint(u, f, g, at, 1); if (w >= 0) this.paint(u, f, L, L.from + L.n + w, 1); gl.disable(gl.BLEND);
    }
    this.rest();
  }
  rest() { const gl = this.gl; gl.bindSampler(0, null); gl.bindSampler(1, null); gl.bindVertexArray(null); }

  /** 화면의 한 점에서 가장 앞에 보이는 부재 */
  pick(x, y) {
    const dir = this.ray(x, y), { eye } = this.cam, { pos, scale } = this.model; let best = null, near = 1e9;
    for (const p of this.seenItems) {
      const o = vec.sub(p.c, eye), along = vec.dot(o, dir); if (p.alpha < 0.4 || along - p.r > near || vec.dot(o, o) - along * along > p.r * p.r) continue;
      const m = p.m, t = vec.sub(eye, [m[3], m[7], m[11]]), axis = [0, 1, 2].map((k) => [m[k], m[k + 4], m[k + 8]]), O = axis.map((a) => vec.dot(a, t) / vec.dot(a, a)), D = axis.map((a) => vec.dot(a, dir) / vec.dot(a, a)), q = p.piece, r = this.range[p.mesh];
      const d = q ? this.hit(O, D, new Int16Array(q.data.buffer, q.data.byteOffset, q.data.byteLength / 2), 8, 1 / 200, q.idx, 0, q.idx.length, near) : this.hit(O, D, pos, 3, scale, this.index, r.start, r.count, near); if (d < near) { near = d; best = p; }
    }
    return best;
  }
  /** 화면의 한 점이 가리키는 바닥 자리 */
  floorAt(x, y) { const d = this.ray(x, y), { eye } = this.cam; return d[2] < -1e-3 ? [eye[0] - (d[0] * eye[2]) / d[2], eye[1] - (d[1] * eye[2]) / d[2]] : null; }

  mark(f, cam) {
    const gl = this.gl, u = this.use('plot'), P = f.plots.slice(0, 25); gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform4fv(u.uAt, P.flatMap((p) => [p.x, p.y, p.hx, p.hy])); gl.uniform2fv(u.uState, P.flatMap((p) => [p.on, p.hot])); gl.uniform3f(u.uColor, ...f.pen);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, P.length); gl.depthMask(true); gl.disable(gl.BLEND);
  }
}
