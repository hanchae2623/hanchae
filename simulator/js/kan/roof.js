// 지붕을 짠다. 볕채 한칸 지붕에서 기와 한 줄, 서까래 한 줄, 박공 끝을 떼어 두었다가 지붕면마다 줄지어 놓고,
// 두 면이 만나는 추녀마루와 회첨에서 잘라 낸 뒤 마루와 추녀를 새로 얹는다.
//
// 지붕은 칸마다 한 조각이다. 조각의 원점은 그 칸의 한가운데이고, 기와 줄은 쪼개지 않고 한 칸에 통째로 넣는다(분해했을 때 이음매가 줄 사이에 놓인다).

import { cells, rect } from './plan.js';
import { slopes, modules, EAVE, HALF, PALJAK, LIP } from './slopes.js';

// 처마 끝에서 d만큼 들어간 자리의 높이 = 처마 높이 + 기울기 × d
const TILE = [80.7, 0.6285], COVER = 2.7, WOOD = [77.055, 0.601];                          // 암키와 골과, 거기서 수키와 등까지의 두께. 서까래 위 널판의 밑면
const ROW = 13.25, RAFTER = 11.11, ENDS = { tile: [13.54, 15.99], wood: [14.75, 14.75] };   // 기와 줄과 서까래의 사이, 박공 끝에 비워 둘 너비
const RUN = 34.91, CUT = 43.9;                            // 깊은 지붕: CUT부터는 같은 줄을 RUN만큼 올려 되풀이한다. 암키와 열 장의 길이만큼, 기와의 앞턱 바로 밑에서 잘라야 이음매가 보이지 않는다
const EDGE = { cut: 38.5, run: 28.35, thin: 0.795 };      // 박공 끝을 따라 오르는 굵은 수키와와 그 옆을 덮은 기와는 옆 기와 세 장마다 잇는다. 굵은 수키와는 위로 갈수록 가늘므로, 이을 때마다 thin만큼 줄여 매끈하게 잇는다
const LAP = 0.3;                                          // 이은 자리에서 속이 비치지 않게 아래위를 겹치는 길이
const LIFT = 5, BEND = 46;                                // 추녀가 들리는 높이와, 그 때문에 처마가 휘는 길이
const SIDEWOOD = 16, CARVED = 15;                         // 재질 번호: 옆으로 흐르는 지붕면의 서까래, 새로 깎은 나무

/** 꼭짓점을 모으는 그릇. 한 점은 16바이트로 js/stage.js의 정점과 같은 꼴이다 */
class Sheet {
  constructor() { this.n = 0; this.k = 0; this.size(1024, 4096); this.min = [1e9, 1e9, 1e9]; this.max = [-1e9, -1e9, -1e9]; }
  size(n, k) {
    const buf = new ArrayBuffer(n * 16), idx = new Uint16Array(k); if (this.buf) { new Uint8Array(buf).set(new Uint8Array(this.buf)); idx.set(this.idx); }
    this.buf = buf; this.idx = idx; this.i16 = new Int16Array(buf); this.u16 = new Uint16Array(buf); this.i8 = new Int8Array(buf); this.u8 = new Uint8Array(buf);
  }
  /** wide가 참이면 e의 앞 두 값을 그림 자리(0~65535)로, 아니면 네 값을 구운 그늘(0~255)로 적는다 */
  point(x, y, z, nx, ny, nz, mat, e, wide) {
    const i = this.n++; if (i * 16 >= this.buf.byteLength) this.size(i * 2, this.idx.length);
    const s = i * 8, b = i * 16, l = 127 / (Math.hypot(nx, ny, nz) || 1); this.i16[s] = Math.round(x * 200); this.i16[s + 1] = Math.round(y * 200); this.i16[s + 2] = Math.round(z * 200); this.u8[b + 6] = mat;
    this.i8[b + 8] = Math.round(nx * l); this.i8[b + 9] = Math.round(ny * l); this.i8[b + 10] = Math.round(nz * l);
    if (wide) { this.u16[s + 6] = e[0]; this.u16[s + 7] = e[1]; } else for (let k = 0; k < 4; k++) this.u8[b + 12 + k] = e[k];
    const p = [x, y, z]; for (let k = 0; k < 3; k++) { if (p[k] < this.min[k]) this.min[k] = p[k]; if (p[k] > this.max[k]) this.max[k] = p[k]; } return i;
  }
  tri(a, b, c) { if (this.k + 3 > this.idx.length) this.size(this.buf.byteLength / 16, this.idx.length * 2); this.idx[this.k++] = a; this.idx[this.k++] = b; this.idx[this.k++] = c; }
  done() { return { data: new Uint8Array(this.buf, 0, this.n * 16), idx: this.idx.subarray(0, this.k), solid: this.solid ?? this.k, min: this.min, max: this.max }; }
}

const WIDTH = 10;                                         // 떼어 낸 조각의 한 꼭짓점: [가로 u, 깊이 d, 높이 z, 법선 셋, 딸린 값 넷]
/** 다각형(꼭짓점 배열)을 a·u + b·d + c ≥ 0 쪽만 남긴다 */
function clip(poly, a, b, c) {
  const out = []; for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], x = a * p[0] + b * p[1] + c, y = a * q[0] + b * q[1] + c; if (x >= 0) out.push(p);
    if (x >= 0 !== y >= 0) { const t = x / (x - y); out.push(p.map((v, k) => v + (q[k] - v) * t)); }
  }
  return out;
}

/** 한칸 지붕의 앞면에서 x0~x1 사이의 한 재질만 떼어 낸다. mirror면 좌우를 뒤집는다 */
function take(model, mat, x0, x1, mirror = false) {
  const part = model.parts.roof, s = model.scale, bytes = new Uint8Array(model.uv.buffer, model.uv.byteOffset), wide = mat !== 5, mid = (x0 + x1) / 2, m = mirror ? -1 : 1, v = [], idx = [], seen = new Map();
  const read = (i) => [(model.pos[i * 3] * s - mid) * m, model.pos[i * 3 + 1] * s + HALF, model.pos[i * 3 + 2] * s, model.nrm[i * 3] / 127 * m, model.nrm[i * 3 + 1] / 127, model.nrm[i * 3 + 2] / 127, ...(wide ? [model.uv[i * 2], model.uv[i * 2 + 1], 0, 0] : bytes.subarray(i * 4, i * 4 + 4))];
  const put = (p, key) => { if (key !== undefined && seen.has(key)) return seen.get(key); const n = v.length / WIDTH; v.push(...p); if (key !== undefined) seen.set(key, n); return n; };
  for (let k = part.start; k < part.start + part.count; k += 3) {
    const id = [model.idx[k], model.idx[k + 1], model.idx[k + 2]]; if (model.mat[id[0]] !== mat) continue; if (mirror) id.reverse();
    const t = id.map(read), h = HALF - 3; if (t.some((p) => p[1] > h) || t.every((p) => p[1] > h - 0.3 && mat === 5)) continue;      // 뒷면과 용마루는 뺀다
    const e = (x1 - x0) / 2; let poly = t; const inside = t.every((p) => Math.abs(p[0]) <= e); if (!inside) { poly = clip(clip(t, 1, 0, e), -1, 0, e); if (poly.length < 3) continue; }
    const n = poly.map((p) => put(p, t.includes(p) ? id[t.indexOf(p)] : undefined)); for (let i = 2; i < n.length; i++) idx.push(n[0], n[i - 1], n[i]);
  }
  const w = new Float32Array(v), box = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < w.length; i += WIDTH) { box[0] = Math.min(box[0], w[i]); box[1] = Math.max(box[1], w[i]); box[2] = Math.min(box[2], w[i + 1]); box[3] = Math.max(box[3], w[i + 1]); }
  return { mat, wide, v: w, idx: new Uint16Array(idx), box, width: x1 - x0, rise: mat === 5 ? TILE[1] : WOOD[1] };
}

const bow = (s) => (s < BEND ? (1 - s / BEND) ** 2 : 0), slope = (s) => (s < BEND ? (-2 / BEND) * (1 - s / BEND) : 0);

export class Roofer {
  constructor(model) {
    this.unit = { row: take(model, 5, 5.4, 18.65), rafter: take(model, 6, -13.06, -1.95) };
    // 박공의 왼쪽 끝과 오른쪽 끝. out과 inn은 집 가운데에서 잰 바깥쪽과 안쪽의 자리, reach는 지붕면의 끝에서 떨어진 만큼
    const end = (left, mat, out, inn, more) => ({ ...take(model, mat, left || mat === 6 ? -out : inn, left || mat === 6 ? -inn : out, !left && mat === 6), mat, reach: EAVE + 37.53 - out, ...more });
    this.ends = [[50.65, 47.6], [50.52, 45.15]].map(([edge, inn], i) => [end(!i, 5, 62.6, edge, EDGE), end(!i, 5, edge + LAP, inn), end(!i, 6, 55.32, 46.39)]);
  }

  /**
   * 지붕을 짠다. 한 면을 마칠 때마다 쉬어 가므로, 부르는 쪽이 화면이 끊기지 않게 나누어 돌릴 수 있다.
   * @returns {Generator<void, Map<string, object>>} 'c,r' → 그 칸의 지붕 조각 { data, idx, solid(기와까지의 개수), min, max, at(칸의 가운데) }
   */
  *build(bits, at, style) {
    const S = slopes(bits, at, style), out = new Map(), sheet = (cell) => { const key = cell.join(); let s = out.get(key); if (!s) { const r = rect(at, ...cell); s = { at: [(r[0] + r[1]) / 2, (r[2] + r[3]) / 2], tile: new Sheet(), wood: new Sheet() }; out.set(key, s); } return s; };
    for (const f of S.faces) { this.sheet = sheet; this.face(f, modules(bits, at, f), style); yield; }
    this.sheet = sheet; this.ridges(S, bits, at, style); yield;
    const done = new Map(); for (const [k, s] of out) done.set(k, { ...join(s.tile, s.wood), at: s.at }); return done;
  }

  // ── 지붕면 하나 ──
  face(f, mods, style) {
    const lift = f.out.map((o, i) => o && !(style === 'gable' && f.near[i])), gable = f.near.map((n) => !!n && style === 'gable'), side = f.I[0] !== 0;
    const F = {
      ...f, mods,
      /** 추녀 쪽에서 처마가 들리는 높이와 두 방향의 기울기. 두 면이 만나는 등성이에서 값이 같다 */
      lift: (t, d) => { let z = 0, a = 0, b = 0; if (d < BEND) for (const i of [0, 1]) if (lift[i]) { const u = i ? f.len - t : t; if (u < BEND) { z += LIFT * bow(u) * bow(d); a += LIFT * slope(u) * bow(d) * (i ? -1 : 1); b += LIFT * bow(u) * slope(d); } } return [z, a, b]; },
      point: (t, d, z) => [f.p[0] + f.T[0] * t + f.I[0] * d, f.p[1] + f.T[1] * t + f.I[1] * d, z],
      cell: (t) => (mods.find((m) => (m.first || t >= m.t0) && (m.last || t < m.t1)) ?? mods.at(-1)).cell,
    };
    const U = this.unit, wall = f.end && style === 'paljak';
    this.rows(F, U.row, 5, ROW, gable.map((g, i) => (g ? ENDS.tile[i] : 0)), { valley: 3.4, ridge: 2.6, wall });
    this.rows(F, U.rafter, side ? SIDEWOOD : 6, RAFTER, gable.map((g, i) => (g ? ENDS.wood[i] : 0)), { valley: 1.4, ridge: 3, wall });
    // 박공 끝: 한칸의 끝 조각을 그 끝의 용마루까지 붙인다. 같은 면이라도 뒤에 칸이 겹친 자리는 더 높으므로 면에서 가장 깊은 곳(deep)을 쓰면 용마루를 넘어간다
    gable.forEach((g, i) => {
      if (!g) return; const top = f.near[i].len / 2 - 2.6;
      for (const u of this.ends[i]) { const t = u.reach + u.width / 2; this.climb(F, u, side && u.mat === 6 ? SIDEWOOD : u.mat, i ? f.len - t : t, 1, F.cell(i ? f.len : 0), top, [[0, -1, top]]); }
    });
    if (wall) this.gableWall(F);
    for (const q of f.parts) if (q.ls !== 0) this.valley(F, q);
    f.near.forEach((n, i) => { if (n && style === 'paljak') this.verge(F, i); });
  }

  /** 한 재질을 줄마다 늘어놓는다. from: 양 끝에서 비워 둘 너비 */
  rows(F, unit, mat, pitch, from, { valley, ridge, wall }) {
    const a = from[0], b = F.len - from[1], n = Math.max(1, Math.round((b - a) / pitch)), w = (b - a) / n, lo = Math.min(...F.parts.map((q) => q.t0)), hi = Math.max(...F.parts.map((q) => q.t1)); if (mat === 5) F.grid = { a, w };
    for (let i = from[0] ? 0 : Math.floor((lo - a) / w + 1e-6); i < (from[1] ? n : Math.ceil((hi - a) / w - 1e-6)); i++) {
      const t0 = a + i * w, t1 = t0 + w, mid = (t0 + t1) / 2, cell = F.cell(mid);
      for (const q of F.parts) {
        if (q.t1 < t0 + 0.02 || q.t0 > t1 - 0.02) continue; const cuts = [], s0 = Math.max(t0, q.t0), s1 = Math.min(t1, q.t1), at = (k, l, h) => l + (h - l) * ((k - q.t0) / (q.t1 - q.t0));
        if (q.t0 > t0) cuts.push([1, 0, -q.t0]); if (q.t1 < t1) cuts.push([-1, 0, q.t1]);
        if (q.ls !== 0) cuts.push([-q.ls, 1, q.ls * q.t0 - q.l0 - valley]);
        cuts.push([q.hs, -1, q.h0 - q.hs * q.t0 - (q.hs === 0 && !wall ? ridge : 0)]);
        this.climb(F, unit, mat, mid, w / unit.width, cell, Math.max(at(s0, q.h0, q.h1), at(s1, q.h0, q.h1)), cuts, Math.min(at(s0, q.l0, q.l1), at(s1, q.l0, q.l1)));
      }
    }
  }

  /** 줄 하나를 처마에서 꼭대기까지. 한칸보다 깊은 지붕은 같은 줄을 이어 올린다 */
  climb(F, unit, mat, t, k, cell, top, cuts, low = 0) {
    if (top <= HALF + 0.2) return this.lay(F, unit, mat, t, k, 0, cell, cuts); const { cut = CUT, run = RUN } = unit;
    for (let j = 0; cut + (j - 1) * run < top; j++) { const a = j ? cut + (j - 1) * run - LAP : -9, b = cut + j * run + LAP; if (b < low) continue; this.lay(F, unit, mat, t, k, j * run, cell, [...cuts, ...(j ? [[0, 1, -a]] : []), [0, -1, b]]); }
  }

  /** 떼어 둔 조각을 (t, shift)에 놓고 cuts 안쪽만 남긴다 */
  lay(F, unit, mat, t, k, shift, cell, cuts) {
    const S = this.sheet(cell), sheet = mat === 5 ? S.tile : S.wood, [ox, oy] = S.at, { v, idx, box } = unit, live = [];
    for (const c of cuts) {
      let lo = 1e9, hi = -1e9; for (const x of [box[0], box[1]]) for (const y of [box[2], box[3]]) { const e = c[0] * (t + x * k) + c[1] * (y + shift) + c[2]; if (e < lo) lo = e; if (e > hi) hi = e; }
      if (hi <= 1e-3) return; if (lo < -1e-3) live.push(c);
    }
    const n = v.length / WIDTH, map = new Int32Array(n).fill(-1), up = shift * unit.rise, thin = shift && unit.thin ? unit.thin ** (shift / unit.run) : 1, fat = TILE[0] + 1.5;
    const put = (p, o) => {
      const s = t + p[o] * k, d = p[o + 1] + shift, [z, a, b] = F.lift(s, d), h = p[o + 2] - fat - unit.rise * p[o + 1], g = h > 0 ? thin : 1, nz = p[o + 5] / g, nt = p[o + 3] - a * nz, nd = p[o + 4] - b * nz - (1 - g) * unit.rise * nz;      // h: 수키와에서 가늘게 할 윗부분의 높이
      return sheet.point(F.p[0] + F.T[0] * s + F.I[0] * d - ox, F.p[1] + F.T[1] * s + F.I[1] * d - oy, p[o + 2] + up + z - h * (1 - g), F.T[0] * nt + F.I[0] * nd, F.T[1] * nt + F.I[1] * nd, nz, mat, [p[o + 6], p[o + 7], p[o + 8], p[o + 9]], unit.wide);
    };
    const at = (i) => (map[i] >= 0 ? map[i] : (map[i] = put(v, i * WIDTH)));
    if (!live.length) { for (let i = 0; i < idx.length; i += 3) sheet.tri(at(idx[i]), at(idx[i + 1]), at(idx[i + 2])); return; }
    const own = live.map(([a, b, c]) => [a * k, b, c + a * t + b * shift]), ok = new Uint8Array(n);      // 조각의 좌표로 옮긴 자름선, 꼭짓점마다 모두 안쪽인지
    for (let i = 0; i < n; i++) { const x = v[i * WIDTH], y = v[i * WIDTH + 1]; ok[i] = own.every(([a, b, c]) => a * x + b * y + c >= 0) ? 1 : 0; }
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]]; if (ok[a] && ok[b] && ok[c]) { sheet.tri(at(a), at(b), at(c)); continue; }
      let poly = [a, b, c].map((j) => Array.from(v.subarray(j * WIDTH, j * WIDTH + WIDTH))); for (const o of own) { poly = clip(poly, ...o); if (poly.length < 3) break; }
      if (poly.length < 3) continue; const id = poly.map((p) => put(p, 0)); for (let j = 2; j < id.length; j++) sheet.tri(id[0], id[j - 1], id[j]);
    }
  }

  // ── 새로 만드는 것들 ──
  /** 단면을 길을 따라 밀어 만든 막대. path: 점들, across: 단면의 가로 방향, shape: [가로, 높이, 그늘] 점들(바깥이 왼쪽에 오는 차례) */
  beam(sheet, [ox, oy], path, across, shape, mat, caps = [true, true]) {
    const P = path.map((p) => shape.map(([a, h, g]) => [p[0] + across[0] * a - ox, p[1] + across[1] * a - oy, p[2] + h, g])), m = shape.length, bake = (g) => [g, g, g * 0.3, g * 0.3];
    const cross = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
    for (let j = 0; j < m; j++) {
      const l = (j + 1) % m; let was = null;
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], n = cross(a[j], b[j], a[l]), id = [j, l].map((q) => sheet.point(P[i][q][0], P[i][q][1], P[i][q][2], ...n, mat, bake(P[i][q][3]), false));
        if (was) { sheet.tri(was[0], id[0], was[1]); sheet.tri(was[1], id[0], id[1]); } was = id;
      }
    }
    [0, P.length - 1].forEach((i, e) => {
      if (!caps[e]) return; const n = cross(P[i][0], P[i][1], P[i][2]), s = e ? -1 : 1, id = P[i].map((p) => sheet.point(p[0], p[1], p[2], n[0] * s, n[1] * s, n[2] * s, mat, bake(p[3]), false));
      for (let j = 2; j < m; j++) if (e) sheet.tri(id[0], id[j], id[j - 1]); else sheet.tri(id[0], id[j - 1], id[j]);
    });
  }
  /** 네모 기둥의 단면. w: 너비의 반, lo·hi: 밑과 위, r: 위 모서리를 깎은 만큼 */
  box(w, lo, hi, r = 0, dark = 0.6) { const g = 235 * dark; return r ? [[-w, lo, g], [w, lo, g], [w, hi - r, 235], [w - r, hi, 245], [r - w, hi, 245], [-w, hi - r, 235]] : [[-w, lo, g], [w, lo, g], [w, hi, 235], [-w, hi, 235]]; }

  ridges(S, bits, at, style) {
    const all = cells(bits), home = (x, y) => all.reduce((m, c) => { const r = rect(at, ...c), d = Math.max(r[0] - x, x - r[1], 0) + Math.max(r[2] - y, y - r[3], 0); return d < m[0] - 1e-6 ? [d, c] : m; }, [1e9, null])[1];
    // 용마루: 칸마다 토막 낸다. 홀로 끝나는 쪽은 끝이 살짝 들린다
    for (const g of S.ridges) {
      const P = (v) => (g.x ? [v, g.at] : [g.at, v]), meet = [g.a, g.b].map((v) => S.ridges.some((o) => { if (o === g) return false; const [x, y] = P(v), [along, off] = o.x ? [x, y] : [y, x]; return Math.abs(off - o.at) < 1 && along > o.a - 1 && along < o.b + 1; }));
      const a = g.a - (g.free[0] ? 0 : 2.9), b = g.b + (g.free[1] ? 0 : 2.9), up = TILE[1] * (g.h - HALF), line = g.x ? at.X : at.Y, marks = [a, ...line.filter((v) => v > a + 26 && v < b - 26), b].sort((p, q) => p - q);
      const rise = (v) => { let z = 0; [v - a, b - v].forEach((s, i) => { if (!meet[i] && s < 62) z += 1.85 * ((62 - s) / 55) ** 2; }); return z; };
      for (let i = 0; i + 1 < marks.length; i++) {
        const [p, q] = [marks[i], marks[i + 1]], s = this.sheet(home(...P((p + q) / 2))), n = Math.max(1, Math.ceil((q - p) / 9)), path = [];
        for (let k = 0; k <= n; k++) { const v = p + ((q - p) * k) / n; path.push([...P(v), up + rise(v)]); }
        this.beam(s.tile, s.at, path, g.x ? [0, -1] : [1, 0], this.box(3, 103.4, 118.45, 0.25, 0.5), 5);
      }
    }
    // 추녀마루와 추녀
    for (const h of S.hips) {
      const D = [Math.sign(h.b[0] - h.a[0]), Math.sign(h.b[1] - h.a[1])], n = 9, s = this.sheet(home(h.a[0] + D[0] * (EAVE + 4), h.a[1] + D[1] * (EAVE + 4))), side = [-D[1] / Math.SQRT2, D[0] / Math.SQRT2], corner = h.h0 < 1, L = (d) => LIFT * bow(d) ** 2;
      const go = (from, to, z) => Array.from({ length: n + 1 }, (_, i) => { const d = from + ((to - from) * i) / n, e = d - h.h0; return [h.a[0] + D[0] * e, h.a[1] + D[1] * e, z(d)]; });
      this.beam(s.tile, s.at, go(corner ? -0.6 : h.h0, h.h1, (d) => TILE[0] + TILE[1] * d + L(Math.max(d, 0)) + (corner ? 1.1 * Math.max(0, 1 - d / 9) ** 2 : 0)), side.map((v) => -v), this.box(2.5, -1, COVER + 1.9, 0.5), 5, [corner, true]);
      this.beam(s.wood, s.at, go(corner ? 2.2 : h.h0, h.h1, (d) => WOOD[0] + WOOD[1] * d + L(d)), side.map((v) => -v), this.box(2.5, -5.2, 1.6), CARVED, [corner, false]);
    }
  }

  /** 회첨: 골에 까는 기와 물길의 한쪽과, 그 밑을 받치는 추녀 */
  valley(F, q) {
    const w = 3.6, z = (d) => TILE[0] + TILE[1] * d, ends = [[q.t0, q.l0], [q.t1, q.l1]], n = [0, -TILE[1], 1], wide = F.grid, joints = F.mods.slice(1).map((m) => wide.a + Math.round((m.t0 - wide.a) / wide.w) * wide.w);
    // 골바닥 한 겹과, 잘린 수키와 밑으로 속이 들여다보이지 않게 기와 아래에 까는 한 겹. 기와 줄과 같은 자리에서 칸마다 나눈다.
    // 골이 끝나는 꼭대기에서는 면이 뾰족해지므로, 면의 윗선(top)을 넘어 뒤쪽 지붕으로 비어져 나오지 않게 폭을 줄인다
    const low = (t) => q.l0 + q.ls * (t - q.t0), top = (t) => Math.max(low(t), q.h0 + q.hs * (t - q.t0) - 1);
    for (const [to, up, a, b] of [[w, 0.25, 150, 190], [w + 15, -0.4, 70, 40]]) {
      const marks = [q.t0, ...[...joints, q.t0 + (to + 1 + q.l0 - q.h0) / (q.hs - q.ls)].filter((t) => t > q.t0 + 0.1 && t < q.t1 - 0.1).sort((x, y) => x - y), q.t1];
      for (let i = 0; i + 1 < marks.length; i++) {
        const [t0, t1] = [marks[i], marks[i + 1]], S = this.sheet(F.cell((t0 + t1) / 2)), [ox, oy] = S.at;
        const id = [t0, t1].flatMap((t) => [[low(t), a], [Math.min(low(t) + to, top(t)), b]].map(([d, g]) => { const p = F.point(t, d, z(d) + up); return S.tile.point(p[0] - ox, p[1] - oy, p[2], F.I[0] * n[1], F.I[1] * n[1], n[2], 5, [g, g, 0, 0], false); }));
        if (F.T[0] * F.I[1] - F.T[1] * F.I[0] > 0) { S.tile.tri(id[0], id[2], id[1]); S.tile.tri(id[1], id[2], id[3]); } else { S.tile.tri(id[0], id[1], id[2]); S.tile.tri(id[1], id[3], id[2]); }
      }
    }
    const S = this.sheet(F.cell((q.t0 + q.t1) / 2));
    if (!F.T[0]) return; const [lo, hi] = q.l0 < q.l1 ? ends : [ends[1], ends[0]], a = F.point(...lo, 0), b = F.point(...hi, 0), D = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
    this.beam(S.wood, S.at, [[a[0] + D[0] * 2.4, a[1] + D[1] * 2.4, WOOD[0] + WOOD[1] * (lo[1] + 2.4)], [b[0], b[1], WOOD[0] + WOOD[1] * hi[1]]], [D[1] / Math.SQRT2, -D[0] / Math.SQRT2], this.box(2.3, -4.4, 1), CARVED, [true, false]);
  }

  /** 팔작지붕: 합각벽 (옆 처마에서 PALJAK만큼 들어간 자리의 세모난 널벽) */
  gableWall(F) {
    const S = this.sheet(F.cell(F.len / 2)), [ox, oy] = S.at, base = TILE[0] + TILE[1] * PALJAK - 1.5, top = (t) => WOOD[0] + WOOD[1] * Math.min(t, F.len - t) + 2, foot = (base - WOOD[0] - 2) / WOOD[1], N = 12;
    const put = (t, z, g) => { const p = F.point(t, PALJAK, z); return S.wood.point(p[0] - ox, p[1] - oy, z, -F.I[0], -F.I[1], 0, CARVED, [g, g, g * 0.3, g * 0.3], false); };
    let was = null; for (let i = 0; i <= N; i++) { const t = foot + ((F.len - 2 * foot) * i) / N, id = [put(t, base, 170), put(t, Math.max(base, top(t)), 95)]; if (was) { S.wood.tri(was[0], id[0], was[1]); S.wood.tri(was[1], id[0], id[1]); } was = id; }
  }

  /** 팔작지붕: 합각의 가장자리를 따라 그 끝의 용마루에서 내려오는 내림마루와 그 바깥의 박공널. i는 이 면의 어느 끝인지 */
  verge(F, i) {
    const t = i ? F.len - (PALJAK - LIP) : PALJAK - LIP, top = F.near[i].len / 2, s = i ? -1 : 1, S = this.sheet(F.cell(t)), low = PALJAK - LIP, n = 6, across = [F.T[0] * s, F.T[1] * s], L = (d) => F.lift(t, d)[0];
    const go = (o, from, to, z) => Array.from({ length: n + 1 }, (_, k) => { const d = from + ((to - from) * k) / n; return F.point(t + o * s, d, z(d) + L(d)); });
    const dir = i ? across.map((v) => -v) : across;
    this.beam(S.tile, S.at, go(2.5, low + 1, top - 1, (d) => TILE[0] + TILE[1] * d), dir, this.box(2.5, -1, COVER + 1.9, 0.5), 5, [true, false]);
    this.beam(S.tile, S.at, go(0.4, low - 0.5, top, (d) => TILE[0] + TILE[1] * d), dir, this.box(0.7, -1.6, COVER), 5, [true, false]);
    this.beam(S.wood, S.at, go(0.9, low - 0.5, top, (d) => WOOD[0] + WOOD[1] * d), dir, this.box(0.6, -3.4, 2.6), CARVED, [true, false]);
  }
}

/** 기와와 나무를 한 벌로 잇는다. 기와를 앞에 두어, 그림자를 찍을 때는 앞부분만 그릴 수 있게 한다 */
function join(tile, wood) {
  const a = tile.done(), b = wood.done(), data = new Uint8Array(a.data.length + b.data.length), idx = new Uint16Array(a.idx.length + b.idx.length); data.set(a.data); data.set(b.data, a.data.length);
  idx.set(a.idx); for (let i = 0; i < b.idx.length; i++) idx[a.idx.length + i] = b.idx[i] + tile.n;
  if (tile.n + wood.n > 65535) throw new Error(`지붕 조각이 너무 큽니다: ${tile.n + wood.n}`);
  return { data, idx, solid: a.idx.length, min: a.min.map((v, k) => Math.min(v, b.min[k])), max: a.max.map((v, k) => Math.max(v, b.max[k])) };
}
