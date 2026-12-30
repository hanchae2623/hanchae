// 화면에 그리는 부분. 라이브러리 없이 WebGL2만 쓴다.
//
// 한 장을 그리는 순서
//   1) 해가 보는 깊이(그림자)  2) 바닥에 닿은 자리의 그늘  3) 본 그림(4배 표본)  4) 불빛 번짐  5) 합치기
// 움직임이 멈추면 해의 방향과 화면 자리를 조금씩 흔들어 여러 장을 겹쳐, 그림자와 가장자리를 사진처럼 다듬는다.

import * as S from './shaders.js';
import { context, program, texture, target, bind } from './gl.js';
import { mat, vec, clamp, lerp, halton, rad } from './math.js';
import { pixels } from './model.js';

const SHADOW = 2048, CONTACT = 384, SPAN = 230, REFINE = 40;
const lin = (hex) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** 낮과 밤의 빛. 밤에는 해 대신 희미하고 차가운 빛만 남긴다. */
export const LIGHT = {
  dir: vec.norm([-0.60, -0.62, 0.98]),
  sun: [[1.02, 0.985, 0.935], [0.115, 0.115, 0.118]],
  sky: [[0.56, 0.57, 0.58], [0.100, 0.099, 0.097]],
  bounce: [[0.47, 0.452, 0.425], [0.070, 0.065, 0.058]],
  shade: [[0.80, 0.785, 0.765], [0.72, 0.72, 0.74]],
};

export class Stage {
  constructor(canvas, model, images, kit) {
    Object.assign(this, { canvas, model, images, kit });
    this.w = this.h = 0; this.scale = 1; this.sample = 0; this.lost = false; this.refine = REFINE;
    this.gl = context(canvas);
    if (!this.gl) throw new Error('webgl2');
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.build(); this.w = this.h = 0; this.lost = false; this.onrestore?.(); });
    this.build();
  }

  build() {
    const gl = this.gl;
    this.half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.prog = Object.fromEntries(this.programs().map(([n, v, f]) => [n, program(gl, v, f, n)]));
    this.vertices(); this.pictures(); this.shades();
    this.empty = gl.createVertexArray(); this.buffers = null; this.dirty = true;
  }

  programs() {
    return [['main', S.mainVS, S.mainFS], ['depth', S.depthVS, S.depthFS], ['height', S.mainVS, S.heightFS], ['ground', S.groundVS, S.groundFS], ['line', S.lineVS, S.lineFS], ['hull', S.hullVS, S.hullFS], ...this.finish()];
  }
  /** 본 그림을 다 그린 뒤 화면을 마무리하는 것들 */
  finish() { return [['bright', S.quadVS, S.brightFS], ['blur', S.quadVS, S.blurFS], ['mix', S.quadVS, S.mixFS], ['copy', S.quadVS, S.copyFS], ['show', S.quadVS, S.showFS]]; }

  /** 한 점에 16바이트씩 묶는다: 자리(i16×3), 재질(u8), 법선(i8×3), 그림 자리(u16×2)나 구운 그늘(u8×4) */
  pack(pos, nrm, uv, m) {
    const n = pos.length / 3, buf = new ArrayBuffer(n * 16), i16 = new Int16Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf), u16 = new Uint16Array(buf);
    for (let i = 0; i < n; i++) {
      i16[i * 8] = pos[i * 3]; i16[i * 8 + 1] = pos[i * 3 + 1]; i16[i * 8 + 2] = pos[i * 3 + 2]; u8[i * 16 + 6] = typeof m === 'number' ? m : m[i];
      i8[i * 16 + 8] = nrm[i * 3]; i8[i * 16 + 9] = nrm[i * 3 + 1]; i8[i * 16 + 10] = nrm[i * 3 + 2];
      if (uv) { u16[i * 8 + 6] = uv[i * 2]; u16[i * 8 + 7] = uv[i * 2 + 1]; }
    }
    return buf;
  }
  /** 묶은 정점과 차례를 올리고 VAO를 돌려준다 */
  mesh(buf, idx) {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    [[0, 3, gl.SHORT, false, 0], [1, 1, gl.UNSIGNED_BYTE, false, 6], [2, 3, gl.BYTE, true, 8], [3, 2, gl.UNSIGNED_SHORT, true, 12], [4, 4, gl.UNSIGNED_BYTE, true, 12]].forEach(([l, s, t, z, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, t, z, 16, o); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null); return vao;
  }

  vertices() {
    const gl = this.gl, { model } = this, upload = (pos, nrm, uv, m, idx) => this.mesh(this.pack(pos, nrm, uv, m), idx);
    const segments = (a) => {
      const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
      for (const l of [0, 1]) { gl.enableVertexAttribArray(l); gl.vertexAttribDivisor(l, 1); }
      gl.bindVertexArray(null); return { vao, b, n: a.length / 6 };
    };
    this.house = upload(model.pos, model.nrm, model.uv, model.mat, model.idx); this.houseLines = segments(model.lines);
    this.lats = {}; model.meta.lattices.forEach((l, layer) => { const m = model.lattices[l.id]; this.lats[l.id] = { layer, count: m.count, vao: upload(m.pos, m.nrm, null, 13, m.idx), lines: segments(m.lines) }; });
  }

  pictures() {
    const gl = this.gl, { model, images: im } = this, aniso = gl.getExtension('EXT_texture_filter_anisotropic'), tex = (o) => texture(gl, o);
    const gray = (img, layers, mips, conv) => {           // 세로로 이은 회색 그림을 층으로 나눈다
      const { w, h, data } = pixels(img), lh = h / layers; return conv(w, lh, data, layers);
    };
    this.tAO = gray(im.ao, 3, true, (w, h, d) => {         // 그늘 세 장(혼자·지붕 없음·지붕 있음)을 한 텍스처의 세 색에
      const o = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) { o[i * 4] = d[i]; o[i * 4 + 1] = d[i + w * h]; o[i * 4 + 2] = d[i + 2 * w * h]; o[i * 4 + 3] = 255; }
      return tex({ internal: gl.RGBA8, format: gl.RGBA, w, h, data: o, mips: true, min: gl.LINEAR_MIPMAP_LINEAR });
    });
    const color = (img) => { const t = tex({ internal: gl.RGBA8, format: gl.RGBA, w: 1, h: 1, data: new Uint8Array(4) }); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); return t; };
    this.tLed0 = color(im.led0); this.tLed1 = color(im.led1); this.tGround = color(im.ground);
    this.tSdf = gray(im.lattice, model.meta.lattices.length, false, (w, h, d, n) => tex({ target: gl.TEXTURE_2D_ARRAY, internal: gl.R8, format: gl.RED, w, h, d: n, data: d }));
    this.tGrain = gray(im.grain, 2, true, (w, h, d) => {   // 결 높이 → 기울기 두 성분과 높이
      const o = new Uint8Array(w * h * 2 * 4), k = 3.1;
      for (let l = 0; l < 2; l++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const b = l * w * h, at = (i, j) => d[b + ((j + h) % h) * w + ((i + w) % w)], q = (b + y * w + x) * 4;
        o[q] = clamp(127.5 + (at(x + 1, y) - at(x - 1, y)) * k, 0, 255); o[q + 1] = clamp(127.5 + (at(x, y + 1) - at(x, y - 1)) * k, 0, 255); o[q + 2] = at(x, y); o[q + 3] = 255;
      }
      const t = tex({ target: gl.TEXTURE_2D_ARRAY, internal: gl.RGBA8, format: gl.RGBA, w, h, d: 2, data: o, wrap: gl.REPEAT, mips: true, min: gl.LINEAR_MIPMAP_LINEAR });
      if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t;
    });
  }

  /** 그림자와 바닥 그늘을 담을 그릇 */
  shades() {
    const gl = this.gl, tex = (o) => texture(gl, o), n = this.contactSize;
    this.tShadow = tex({ internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, w: SHADOW, h: SHADOW, min: gl.NEAREST, mag: gl.NEAREST });
    this.fShadow = target(gl, null, this.tShadow);
    const sampler = (cmp) => { const s = gl.createSampler(), f = cmp ? gl.LINEAR : gl.NEAREST; gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, f); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, f); gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (cmp) { gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); } return s; };
    this.sCmp = sampler(true); this.sRaw = sampler(false);
    this.contact = [0, 1, 2].map(() => { const t = tex({ internal: gl.RGBA8, format: gl.RGBA, w: n, h: n }); return { t, f: target(gl, t) }; });
  }
  /** 바닥 그늘 그림의 크기(px)와 그것이 덮는 범위(집 가운데에서 mm) */
  get contactSize() { return CONTACT; }
  get span() { return SPAN; }

  // ── 크기 ──
  resize(cssW, cssH, dpr) {
    const w = Math.max(2, Math.round(cssW * dpr)), h = Math.max(2, Math.round(cssH * dpr));
    this.cssW = cssW; this.cssH = cssH;
    if (w === this.w && h === this.h) return false;
    const gl = this.gl; this.w = w; this.h = h; this.dpr = dpr; this.canvas.width = w; this.canvas.height = h;
    if (this.buffers) { const b = this.buffers; [b.color, b.accum, ...b.glow.flatMap((g) => [g.a, g.b])].forEach((x) => { if (x) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); } }); gl.deleteFramebuffer(b.ms); gl.deleteRenderbuffer(b.rc); gl.deleteRenderbuffer(b.rd); }
    const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, w, h); return r; };
    const rc = rb(gl.RGBA8), rd = rb(gl.DEPTH_COMPONENT24), ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rd);
    const surf = (W, H, internal = gl.RGBA8, type = gl.UNSIGNED_BYTE) => { const t = texture(gl, { internal, format: gl.RGBA, type, w: W, h: H }); return { t, f: target(gl, t), w: W, h: H }; };
    let accum = null;
    if (this.half) { accum = surf(w, h, gl.RGBA16F, gl.HALF_FLOAT); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteTexture(accum.t); gl.deleteFramebuffer(accum.f); accum = null; this.half = null; } }
    const glow = [2, 5, 12].map((d) => { const W = Math.max(2, Math.round(cssW / d)), H = Math.max(2, Math.round(cssH / d)); return { a: surf(W, H), b: surf(W, H) }; });
    this.buffers = { ms, rc, rd, color: surf(w, h), accum, glow }; this.sample = 0; return true;
  }

  // ── 한 장 그리기 ──
  /**
   * @param {object} f 그릴 내용: camera, parts, lamp, ink, lattice, roof, house, page(바탕색), highlight
   * @param {boolean} still 멈춰 있으면 true. 겹쳐 그리며 다듬는다.
   */
  render(f, still = false) {
    const gl = this.gl; if (this.lost || gl.isContextLost()) return;
    const refine = still && this.buffers.accum && !f.ink;
    if (!refine) this.sample = 0;
    const i = this.sample, jit = refine && i > 0 ? [halton(i, 2) - 0.5, halton(i, 3) - 0.5] : [0, 0];
    this.frame = f; this.seed = i;
    const cam = this.camera(f.camera, jit); this.cam = cam;
    if (!refine || i > 0) this.shadow(f, refine ? i : 0, refine); else this.shadow(f, 0, true);
    if (i === 0) this.touch(f);
    this.scene(f, cam);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.buffers.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.buffers.color.f);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    const glow = f.lamp > 0.003 ? this.glow() : 0;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    const put = (fb, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); };
    const mixIt = () => { const p = this.use('mix'); bind(gl, 0, this.buffers.color.t); gl.uniform1i(p.uTex, 0); this.buffers.glow.forEach((g, k) => { bind(gl, 1 + k, g.a.t); gl.uniform1i(p[`uG${k}`], 1 + k); }); gl.uniform1f(p.uBloom, glow * 1.0); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    if (refine) {
      put(this.buffers.accum.f, this.w, this.h); if (i > 0) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (i + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
      mixIt(); gl.disable(gl.BLEND); put(null, this.w, this.h); const p = this.use('show'); bind(gl, 0, this.buffers.accum.t); gl.uniform1i(p.uTex, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); this.sample++;
    } else { put(null, this.w, this.h); mixIt(); }
    gl.bindVertexArray(null);
  }
  /** 겹쳐 그리기가 끝났는지 */
  get settled() { return !this.buffers?.accum || this.sample >= this.refine; }

  use(name) { const p = this.prog[name]; this.gl.useProgram(p.p); return p.u; }

  camera(c, jit = [0, 0]) {
    const fov = rad(c.fov), a = rad(c.az), e = rad(c.el), dir = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)];
    const eye = vec.add(c.target, vec.scale(dir, c.dist)), aspect = this.w / this.h;
    const floor = eye[2] / (Math.sin(e) + Math.cos(e) * (1 + (c.shift?.[1] ?? 0)) * Math.tan(fov / 2));      // 화면 맨 아래에 보이는 바닥까지의 거리
    const P = mat.perspective(fov, aspect, Math.max(4, Math.min(c.dist - this.reach(c.target, dir), floor * 0.97)), c.dist + 2600, (c.shift?.[0] ?? 0) + (jit[0] * 2) / this.w, (c.shift?.[1] ?? 0) + (jit[1] * 2) / this.h);
    const view = mat.lookAt(eye, c.target, [0, 0, 1]);
    return { eye, vp: mat.mul(P, view), dir, fov };
  }

  /** 보이는 부재가 카메라 쪽으로 가장 멀리 나온 거리. 앞 경계를 바짝 붙여 깊이를 촘촘하게 쓴다. */
  reach(target, dir) {
    let r = 60;
    for (const p of this.frame.parts) if (p.alpha > 0.004) { const m = this.model.parts[p.id]; r = Math.max(r, vec.dot(vec.sub(p.world, target), dir) + vec.len(vec.sub(m.max, m.min)) / 2); }
    return r + 12;
  }

  /** 부재 하나를 그린다. full이면 재질까지, 아니면 자리만 */
  drawPart(u, p, f, full) {
    const gl = this.gl, m = this.model.parts[p.id]; gl.uniformMatrix4fv(u.uM, false, p.m); gl.uniform4f(u.uLat, 0, 0, f.lattice.grow, 0);
    const win = p.id === 'window_f' ? 1 : p.id === 'window_b' ? -1 : 0, L = f.lattice;
    if (full) {                                           // 지붕은 기와 뒷면이 보이므로 양쪽을, 나머지는 겉면만 그린다
      if (p.id === this.kit.twoSided) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
      gl.uniform4f(u.uPart, p.seat, p.glow, (p.index * 0.618) % 1, p.near);
      gl.uniform4f(u.uWin, win, this.lats[L.from].layer, this.lats[L.to].layer, L.mix);
    }
    gl.bindVertexArray(this.house); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, m.start * 2);
    if (win && !(full && this.behind(p, win))) {
      const l = this.lats[L.show]; gl.uniform4f(u.uLat, 1, win < 0 ? 1 : 0, L.grow, 0);
      if (u.uUvMap) gl.uniformMatrix3x2fv(u.uUvMap, false, this.uvMap(p.id));
      gl.bindVertexArray(l.vao); gl.drawElements(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0); gl.uniform4f(u.uLat, 0, 0, L.grow, 0);
    }
    if (full) gl.disable(gl.CULL_FACE);
  }
  /** 창을 안쪽에서 보고 있으면 참. 종이에 가려 보이지 않는 창살은 그리지 않는다. */
  behind(p, win) { const e = vec.sub(this.cam.eye, p.world); return -win * (p.m[4] * e[0] + p.m[5] * e[1] + p.m[6] * e[2]) <= 0; }
  uvMap(id) { const m = this.model.meta.paperUV[id]; return new Float32Array([m[0][0], m[1][0], m[0][1], m[1][1], m[0][2], m[1][2]]); }

  /** 해가 보는 깊이. 겹쳐 그릴 때는 해를 넓은 창처럼 조금씩 옮긴다. */
  shadow(f, i, refine) {
    const gl = this.gl, c = [0, 0, 40], r = this.extent(f, c), R = [112, 140, 170, 205, 250, 310].find((x) => x >= r) ?? (r > 400 ? Math.ceil(r / 60) * 60 : 400);
    let dir = LIGHT.dir; const spread = 0.062;
    if (refine && i > 0) { const t = vec.norm(vec.cross(dir, [0, 0, 1])), b = vec.cross(dir, t), q = Math.sqrt(halton(i, 5)) * spread, a = halton(i, 7) * 6.2832; dir = vec.norm(vec.add(dir, vec.add(vec.scale(t, Math.cos(a) * q), vec.scale(b, Math.sin(a) * q)))); }
    const deep = R * 4.4; this.sun = dir;
    this.sunVP = mat.mul(mat.ortho(-R, R, -R, R, 1, deep), mat.lookAt(vec.add(c, vec.scale(dir, R * 1.6)), c, [0, 0, 1]));
    const uv = 1 / (2 * R);
    this.soft = refine && i > 0 ? [2.5 * uv, deep * 0.02 * uv, 0.30 * uv, 1.2 * uv] : [5.5 * uv, deep * spread * uv, 0.42 * uv, 8 * uv];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fShadow); gl.viewport(0, 0, SHADOW, SHADOW); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    const u = this.use('depth'); gl.uniform1f(u.uScale, this.model.scale); gl.uniformMatrix4fv(u.uVP, false, this.sunVP); this.casters(u, f);
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  /** 그림자를 드리우는 부재가 c에서 가장 멀리 나온 거리 */
  extent(f, c) { let r = 0; for (const p of f.parts) if (p.alpha > 0.02) { const m = this.model.parts[p.id]; r = Math.max(r, vec.len(vec.sub(p.world, c)) + vec.len(vec.sub(m.max, m.min)) / 2); } return r; }
  casters(u, f) { for (const p of f.parts) if (p.alpha > 0.02) { this.gl.uniform1f(u.uAlpha, p.alpha); this.drawPart(u, p, f, false); } }

  /** 바닥에 가까운 부재의 모양을 위에서 찍어 흐리게 만든다 */
  touch(f) {
    const gl = this.gl, [a, b, c] = this.contact, n = this.contactSize, k = 1 / this.span; gl.viewport(0, 0, n, n); gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    const u = this.use('height'); gl.uniform1f(u.uScale, this.model.scale); gl.uniformMatrix4fv(u.uVP, false, new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])); this.feet(u, f);
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    const q = this.use('blur'), pass = (src, dst, x, y) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); bind(gl, 0, src.t); gl.uniform1i(q.uTex, 0); gl.uniform2f(q.uStep, x / n, y / n); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    pass(a, b, 1, 0); pass(b, c, 0, 1); pass(c, b, 2, 0); pass(b, c, 0, 2);
  }
  /** 바닥에 닿을 만큼 낮은 부재 */
  feet(u, f) { for (const p of f.parts) if (p.alpha > 0.02 && p.world[2] < 90) { this.gl.uniform1f(u.uAlpha, p.alpha); this.drawPart(u, p, f, false); } }

  shadowUniforms(u) {
    const gl = this.gl; bind(gl, 0, this.tShadow); gl.bindSampler(0, this.sCmp); bind(gl, 1, this.tShadow); gl.bindSampler(1, this.sRaw);
    gl.uniform1i(u.uShadow, 0); gl.uniform1i(u.uShadowRaw, 1); gl.uniformMatrix4fv(u.uSunVP, false, this.sunVP); gl.uniform4f(u.uSoft, ...this.soft); gl.uniform1f(u.uSeed, this.seed);
  }

  scene(f, cam) {
    const gl = this.gl; this.floor(f, cam);
    // 부재
    const solid = f.parts.filter((p) => p.alpha >= 0.999), fade = f.parts.filter((p) => p.alpha > 0.004 && p.alpha < 0.999);
    let u = this.lit(f, cam); for (const p of solid) this.drawPart(u, p, f, true);
    this.overlay(f, cam, solid);
    if (fade.length) {                                    // 나타나거나 사라지는 부재: 깊이를 먼저 채워 속이 비치지 않게 한다
      fade.sort((a, b) => vec.dot(vec.sub(a.world, b.world), cam.dir));
      for (const p of fade) {
        const d = this.use('depth'); gl.uniform1f(d.uScale, this.model.scale); gl.uniformMatrix4fv(d.uVP, false, cam.vp); gl.uniform1f(d.uAlpha, 1); gl.colorMask(false, false, false, false); this.drawPart(d, p, f, false); gl.colorMask(true, true, true, true);
        u = this.lit(f, cam); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, p.alpha); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); this.drawPart(u, p, f, true); gl.disable(gl.BLEND);
      }
      this.overlay(f, cam, fade);
    }
    gl.bindSampler(0, null); gl.bindSampler(1, null); gl.bindVertexArray(null);
  }

  /** 화면을 비우고 바닥을 그린다 */
  floor(f, cam) {
    const gl = this.gl, n = f.lamp; gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffers.ms); gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(f.page[0], f.page[1], f.page[2], 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    const u = this.use('ground'); this.shadowUniforms(u); gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform3f(u.uBg, ...f.page); gl.uniform3f(u.uShade, ...mix3(LIGHT.shade[0], LIGHT.shade[1], n)); gl.uniform3f(u.uLedPos, ...this.kit.led);
    bind(gl, 2, this.contact[2].t); gl.uniform1i(u.uContact, 2); bind(gl, 3, this.tGround); gl.uniform1i(u.uGroundLed, 3);
    gl.uniform1f(u.uDay, 1 - n); gl.uniform1f(u.uLamp, n * f.base); gl.uniform1f(u.uRoofOn, f.roof); gl.uniform1f(u.uHouse, f.house); gl.uniform1f(u.uInk, f.ink); gl.uniform1f(u.uSpan, this.span); gl.uniform1f(u.uLift, 1); gl.uniform1f(u.uAir, f.air ?? 0);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** 부재를 그릴 준비: 빛과 그림들을 셰이더에 건넨다 */
  lit(f, cam) {
    const gl = this.gl, n = f.lamp, v = this.use('main'); this.shadowUniforms(v); gl.uniform1f(v.uScale, this.model.scale); gl.uniformMatrix4fv(v.uVP, false, cam.vp); gl.uniform3f(v.uEye, ...cam.eye); gl.uniform3f(v.uSun, ...this.sun);
    const dim = n * (1 - 0.09 * (f.air ?? 0));            // 밤에 펼쳐 놓으면 불빛이 닿지 않는 위쪽 부재도 보이도록 조금 밝힌다
    [['uSunCol', 'sun'], ['uSky', 'sky'], ['uBounce', 'bounce']].forEach(([k, l]) => gl.uniform3f(v[k], ...mix3(LIGHT[l][0], LIGHT[l][1], dim)));
    gl.uniform3f(v.uWash, ...f.wash); gl.uniform3f(v.uLedPos, ...f.led); gl.uniform1f(v.uLamp, n * f.base); gl.uniform1f(v.uRoofOn, f.roof); gl.uniform1f(v.uInk, f.ink); gl.uniform1f(v.uLedMax, this.model.meta.ledMax); gl.uniform1f(v.uDay, 1 - n); gl.uniform4f(v.uBox, ...this.model.meta.latticeBox);
    [['uAO', this.tAO], ['uLed0', this.tLed0], ['uLed1', this.tLed1]].forEach(([k, t], i) => { bind(gl, 2 + i, t); gl.uniform1i(v[k], 2 + i); });
    bind(gl, 5, this.tGrain, gl.TEXTURE_2D_ARRAY); gl.uniform1i(v.uGrain, 5); bind(gl, 6, this.tSdf, gl.TEXTURE_2D_ARRAY); gl.uniform1i(v.uSdf, 6); return v;
  }

  /** 도면 보기의 먹선과, 고른 부재의 테두리 */
  overlay(f, cam, parts) {
    const gl = this.gl, ink = f.ink, k = this.w / this.cssW;
    const edge = (p, color, px) => {
      const h = this.use('hull'); gl.uniform1f(h.uScale, this.model.scale); gl.uniformMatrix4fv(h.uVP, false, cam.vp); gl.uniform2f(h.uRes, this.w, this.h); gl.uniform1f(h.uPx, px * k); gl.uniform4f(h.uColor, ...color);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); this.drawPart(h, p, f, false); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    };
    if (ink > 0.01) for (const p of parts) edge(p, [...f.pen, ink * p.alpha], 0.9);
    for (const p of parts) if (p.glow > 0.02) edge(p, [0.78, 0.50, 0.16, p.glow * p.alpha], 1.6);
    if (ink <= 0.01) return;
    const u = this.use('line'); gl.uniform1f(u.uScale, this.model.scale); gl.uniformMatrix4fv(u.uVP, false, cam.vp); gl.uniform2f(u.uRes, this.w / 2, this.h / 2); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    const seg = (s, start, n) => { gl.bindVertexArray(s.vao); gl.bindBuffer(gl.ARRAY_BUFFER, s.b); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, start * 12); gl.vertexAttribPointer(1, 3, gl.SHORT, false, 12, start * 12 + 6); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
    for (const p of parts) {
      const m = this.model.parts[p.id], tile = p.id === 'roof'; gl.uniformMatrix4fv(u.uM, false, p.m); gl.uniform4f(u.uLat, 0, 0, 1, 0); gl.uniform1f(u.uPx, (tile ? 0.55 : 0.75) * k); gl.uniform4f(u.uColor, ...f.pen, ink * p.alpha * (tile ? 0.55 : 0.92)); if (m.lines) seg(this.houseLines, m.line, m.lines);
      if (p.id === 'window_f' || p.id === 'window_b') { const l = this.lats[f.lattice.show]; gl.uniform4f(u.uLat, 1, p.id === 'window_b' ? 1 : 0, f.lattice.grow, 0); gl.uniform1f(u.uPx, 0.5 * k); gl.uniform4f(u.uColor, ...f.pen, ink * p.alpha * 0.85 * f.lattice.grow); seg(l.lines, 0, l.lines.n); }
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(null);
  }

  /** 불빛 번짐: 작은 그림 세 장으로 좁은·중간·넓은 번짐을 만든다 */
  glow() {
    const gl = this.gl, g = this.buffers.glow; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.empty);
    const draw = (dst) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    let u = this.use('bright'); bind(gl, 0, this.buffers.color.t); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uStep, 0.5 / g[0].a.w, 0.5 / g[0].a.h); draw(g[0].a);
    g.forEach((l, i) => {
      if (i) { u = this.use('copy'); bind(gl, 0, g[i - 1].a.t); gl.uniform1i(u.uTex, 0); draw(l.a); }
      u = this.use('blur'); gl.uniform1i(u.uTex, 0);
      for (let k = 0; k < (i === 2 ? 2 : 1); k++) { bind(gl, 0, l.a.t); gl.uniform2f(u.uStep, (1 + k) / l.a.w, 0); draw(l.b); bind(gl, 0, l.b.t); gl.uniform2f(u.uStep, 0, (1 + k) / l.a.h); draw(l.a); }
    });
    return 1;
  }

  // ── 화면 좌표 ──
  /** 화면(css px)으로 옮긴 자리와 카메라에서의 거리 */
  project(p) { const q = mat.point(this.cam.vp, p); return [(q[0] * 0.5 + 0.5) * this.cssW, (0.5 - q[1] * 0.5) * this.cssH, q[3]]; }

  /** 화면의 한 점에서 나가는 빛줄기의 방향 */
  ray(x, y) {
    const c = this.frame.camera, cam = this.cam, a = (x / this.cssW) * 2 - 1 - (c.shift?.[0] ?? 0), b = 1 - (y / this.cssH) * 2 - (c.shift?.[1] ?? 0), t = Math.tan(cam.fov / 2);
    const z = cam.dir, r = vec.norm(vec.cross([0, 0, 1], z)), u = vec.cross(z, r); return vec.norm(vec.add(vec.add(vec.scale(r, a * t * (this.w / this.h)), vec.scale(u, b * t)), vec.scale(z, -1)));
  }
  /** O에서 D로 나간 빛줄기가 삼각형들과 만나는 가장 가까운 거리. near보다 가까운 것이 없으면 near. step: 정점 하나의 칸 수 */
  hit(O, D, pos, step, s, idx, from, n, near) {
    for (let i = from; i < from + n; i += 3) {
      const A = idx[i] * step, B = idx[i + 1] * step, C = idx[i + 2] * step, ax = pos[A] * s, ay = pos[A + 1] * s, az = pos[A + 2] * s, e1x = pos[B] * s - ax, e1y = pos[B + 1] * s - ay, e1z = pos[B + 2] * s - az, e2x = pos[C] * s - ax, e2y = pos[C + 1] * s - ay, e2z = pos[C + 2] * s - az;
      const px = D[1] * e2z - D[2] * e2y, py = D[2] * e2x - D[0] * e2z, pz = D[0] * e2y - D[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-9) continue;
      const inv = 1 / det, tx = O[0] - ax, ty = O[1] - ay, tz = O[2] - az, U = (tx * px + ty * py + tz * pz) * inv; if (U < 0 || U > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, W = (D[0] * qx + D[1] * qy + D[2] * qz) * inv; if (W < 0 || U + W > 1) continue;
      const d = (e2x * qx + e2y * qy + e2z * qz) * inv; if (d > 0 && d < near) near = d;
    }
    return near;
  }

  /** 화면의 한 점이 가리키는 부재 */
  pick(x, y, parts) {
    const dir = this.ray(x, y), cam = this.cam; let best = null, near = 1e9; const { pos, idx, scale } = this.model;
    for (const p of parts) {
      if (p.alpha < 0.4) continue;
      const M = p.m, o = vec.sub(cam.eye, [M[12], M[13], M[14]]), O = [0, 1, 2].map((k) => M[k * 4] * o[0] + M[k * 4 + 1] * o[1] + M[k * 4 + 2] * o[2]), D = [0, 1, 2].map((k) => M[k * 4] * dir[0] + M[k * 4 + 1] * dir[1] + M[k * 4 + 2] * dir[2]), m = this.model.parts[p.id];
      let lo = 0, hi = near; for (let k = 0; k < 3; k++) { const i = 1 / (D[k] || 1e-9), q = (m.min[k] - 0.4 - O[k]) * i, w = (m.max[k] + 0.4 - O[k]) * i; lo = Math.max(lo, Math.min(q, w)); hi = Math.min(hi, Math.max(q, w)); }
      if (lo > hi) continue; const d = this.hit(O, D, pos, 3, scale, idx, m.start, m.count, near); if (d < near) { near = d; best = p.id; }
    }
    return best;
  }
}
export { lin };
