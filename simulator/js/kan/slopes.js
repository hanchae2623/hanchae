// 지붕의 면을 나눈다. 모든 지붕면은 처마에서 안쪽으로 같은 기울기로 올라간다.
//
// 처마 하나마다 [t, d] 자리를 쓴다. t는 처마를 따라 간 거리, d는 처마에서 안쪽으로 들어간 거리(mm)이고 높이는 d로만 정해진다.
// 한 점에서 가장 가까운 처마가 그 점의 지붕면을 갖는다. 그래서 면마다 낮은 끝 low(t)와 높은 끝 high(t)만 구하면 된다.
//   high가 평평하면 용마루, 기울면 추녀마루(바깥 모서리에서 두 면이 만나는 등성이)
//   low가 기울면 회첨(안쪽 모서리에서 두 면이 만나는 골)

import { has, cells, rect } from './plan.js';

export const EAVE = 23.61, GABLE = 24.99, HALF = 27.54 + EAVE;      // 기둥 가운데에서 처마 끝까지, 박공 끝까지, 처마 끝에서 용마루까지(한 칸 폭의 집채)
export const PALJAK = 27, LIP = 5.5;                                 // 팔작지붕의 합각벽이 옆 처마에서 들어간 거리, 합각벽 밖으로 나온 지붕
const FAR = 1e4, EPS = 1e-3;
const uniq = (a) => [...a].sort((p, q) => p - q).filter((v, i, s) => !i || v - s[i - 1] > EPS);

/** 축에 나란한 네모들을 합친 모양. 바깥(빈 곳)도 네모로 나누어 준다 */
export function region(rects) {
  const xs = uniq([-FAR, FAR, ...rects.flatMap((r) => [r[0], r[1]])]), ys = uniq([-FAR, FAR, ...rects.flatMap((r) => [r[2], r[3]])]);
  const nx = xs.length - 1, ny = ys.length - 1, full = new Uint8Array(nx * ny), at = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && full[j * nx + i] === 1, out = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (rects.some((r) => x > r[0] && x < r[1] && y > r[2] && y < r[3])) full[j * nx + i] = 1; else out.push([xs[i], xs[i + 1], ys[j], ys[j + 1]]);
  }
  return { xs, ys, nx, ny, at, out };
}

/** 합친 모양의 둘레를 곧은 변으로. 변마다 안쪽 방향 I, 진행 방향 T, 시작점 p, 길이 len, 양 끝이 바깥 모서리인지 */
export function outline(rects) {
  const g = region(rects), edges = [];
  for (const I of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const T = [I[1], -I[0]], along = T[0] ? 0 : 1, sign = T[0] || T[1], A = along ? g.ys : g.xs, B = along ? g.xs : g.ys, side = along ? I[0] : I[1];
    const at = (a, b) => (along ? g.at(b, a) : g.at(a, b));
    for (let b = 0; b < B.length; b++) {                  // b번째 눈금선이 변의 자리
      const inn = side > 0 ? b : b - 1, off = side > 0 ? b - 1 : b;
      for (let a = 0; a < A.length - 1; a++) {
        if (!at(a, inn) || at(a, off)) continue; let e = a; while (e + 1 < A.length - 1 && at(e + 1, inn) && !at(e + 1, off)) e++;
        const lo = !at(a - 1, inn), hi = !at(e + 1, inn), ends = sign > 0 ? [A[a], A[e + 1], lo, hi] : [A[e + 1], A[a], hi, lo];      // 모서리 너머 안쪽이 비었으면 바깥 모서리
        const p = along ? [B[b], ends[0]] : [ends[0], B[b]];
        edges.push({ I, T, p, len: Math.abs(ends[1] - ends[0]), out: [ends[2], ends[3]] }); a = e;
      }
    }
  }
  return edges;
}

/** t 자리에서 이 처마가 갖는 지붕면이 어디까지 올라가는지: 처마에 댄 정사각형이 바깥에 닿을 때까지 키운다 */
function reach(e, holes) {
  const { p, T, I } = e, list = [], ts = [], ds = [];
  for (const h of holes) {
    const a = [(h[0] - p[0]) * T[0] + (h[2] - p[1]) * T[1], (h[1] - p[0]) * T[0] + (h[3] - p[1]) * T[1]], b = [(h[0] - p[0]) * I[0] + (h[2] - p[1]) * I[1], (h[1] - p[0]) * I[0] + (h[3] - p[1]) * I[1]];
    const x1 = Math.min(...a), x2 = Math.max(...a), y1 = Math.min(...b), y2 = Math.max(...b); if (y2 <= EPS) continue;
    list.push([x1, x2, Math.max(0, y1 / 2)]); ts.push(x1, x2); ds.push(Math.max(0, y1 / 2));
  }
  return { ts: uniq(ts.filter((v) => Math.abs(v) < FAR / 2)), ds: uniq(ds.filter((v) => v < FAR / 4)), at: (t) => { let m = FAR; for (const [x1, x2, y] of list) { const v = Math.max(x1 - t, t - x2, y); if (v < m) m = v; } return m; } };
}

/** 이 처마가 맡는 t의 범위. 같은 줄에 놓인 다른 처마가 있으면 그 사이를 반씩 나눈다 */
function shared(e, edges) {
  let lo = -HALF * 3, hi = e.len + HALF * 3;
  for (const n of edges) {
    if (n === e || n.I[0] !== e.I[0] || n.I[1] !== e.I[1] || Math.abs((n.p[0] - e.p[0]) * e.I[0] + (n.p[1] - e.p[1]) * e.I[1]) > 0.01) continue;
    const s = (n.p[0] - e.p[0]) * e.T[0] + (n.p[1] - e.p[1]) * e.T[1]; if (s > 0) hi = Math.min(hi, (e.len + s) / 2); else lo = Math.max(lo, (s + n.len) / 2);
  }
  return [lo, hi];
}

/** 꺾이는 자리마다 나눈 토막들 [t0, t1, low0, low1, high0, high1] */
function pieces(e, high, from, to, { cuts = [], open = [false, false] } = {}) {
  const { ts, ds } = high, mark = new Set([from, to, 0, e.len, ...cuts, ...ts]);
  for (const a of ts) { for (const d of ds) { mark.add(a - d); mark.add(a + d); } for (const b of ts) mark.add((a + b) / 2); }
  const low = (t) => Math.max(0, open[0] ? 0 : -t, open[1] ? 0 : t - e.len), at = uniq([...mark].filter((t) => t >= from - EPS && t <= to + EPS)), out = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const [a, b] = [at[i], at[i + 1]], m = (a + b) / 2, k = (b - a) / 8, hm = high.at(m), hs = (high.at(m + k) - high.at(m - k)) / (2 * k), lm = low(m), ls = (low(m + k) - low(m - k)) / (2 * k);
    let h0 = hm + hs * (a - m), h1 = hm + hs * (b - m), l0 = lm + ls * (a - m), l1 = lm + ls * (b - m), t0 = a, t1 = b;
    if (h0 - l0 < EPS && h1 - l1 < EPS) continue;
    if (h0 < l0) { const u = (l0 - h0) / (h1 - l1 + l0 - h0); t0 = a + (b - a) * u; h0 = l0 = h0 + (h1 - h0) * u; } else if (h1 < l1) { const u = (h0 - l0) / (h0 - l0 + l1 - h1); t1 = a + (b - a) * u; h1 = l1 = h0 + (h1 - h0) * u; }
    const z = out.at(-1), hs2 = Math.round(hs), ls2 = Math.round(ls);
    if (z && z.hs === hs2 && z.ls === ls2 && Math.abs(z.t1 - t0) < EPS && Math.abs(z.h1 - h0) < EPS && Math.abs(z.l1 - l0) < EPS && !cuts.some((c) => Math.abs(c - t0) < EPS)) Object.assign(z, { t1, h1, l1 });
    else out.push({ t0, t1, l0, l1, h0, h1, hs: hs2, ls: ls2 });
  }
  return out;
}

/** 두 점이 한 줄 위에 이어지면 합친다 */
function chain(list) {
  const out = []; for (const s of list) { const hit = out.find((o) => o.x === s.x && Math.abs(o.at - s.at) < 0.01 && Math.abs(o.h - s.h) < 0.01 && s.a <= o.b + 0.01 && s.b >= o.a - 0.01); if (hit) { hit.a = Math.min(hit.a, s.a); hit.b = Math.max(hit.b, s.b); } else out.push({ ...s }); } return out;
}

/**
 * @param {number} bits 칸 배치
 * @param {{X:number[], Y:number[]}} at 기둥 줄의 자리
 * @param {'gable'|'paljak'|'hip'} style 집채 끝의 지붕 모양: 맞배, 팔작, 우진각
 */
export function slopes(bits, at, style) {
  const all = cells(bits), grow = (r, e) => [r[0] - e, r[1] + e, r[2] - e, r[3] + e], rects = all.map(([c, r]) => grow(rect(at, c, r), EAVE)), base = region(rects);
  const point = (e, t, d) => [e.p[0] + e.T[0] * t + e.I[0] * d, e.p[1] + e.T[1] * t + e.I[1] * d];
  const edges = outline(rects); for (const e of edges) { e.high = reach(e, base.out); e.share = shared(e, edges); }
  // 집채의 끝: 양쪽에서 올라온 등성이가 한 점에서 만나는 세모난 면
  for (const e of edges) e.end = e.out[0] && e.out[1] && Math.abs(e.high.at(e.len / 2) - e.len / 2) < 0.01;
  const ends = edges.filter((e) => e.end), touch = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;
  const faces = [];
  for (const e of edges) {
    if (e.end && style === 'gable') continue;
    const [p0, p1] = [point(e, 0, 0), point(e, e.len, 0)], near = e.end || style === 'hip' ? [null, null] : [ends.find((n) => touch(point(n, n.len, 0), p0)), ends.find((n) => touch(point(n, 0, 0), p1))];      // 이 처마의 두 끝에 맞닿은 집채 끝
    let parts;
    if (near[0] || near[1]) {                             // 박공 쪽으로는 지붕면이 곧게 뻗는다
      const strip = near.filter(Boolean).map((n) => { const a = point(n, 0, EPS), b = point(n, n.len, -HALF * 3); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; });
      const straight = reach(e, region([...rects, ...strip]).out);
      if (style === 'gable') parts = pieces(e, straight, near[0] ? EAVE - GABLE : e.share[0], near[1] ? e.len + GABLE - EAVE : e.share[1], { open: near.map(Boolean) });
      else {
        const a = near[0] ? PALJAK - LIP : -FAR, b = near[1] ? e.len - PALJAK + LIP : FAR, mix = { ts: uniq([...e.high.ts, ...straight.ts]), ds: uniq([...e.high.ds, ...straight.ds]), at: (t) => (t < a || t > b ? e.high : straight).at(t) };
        parts = pieces(e, mix, near[0] ? 0 : e.share[0], near[1] ? e.len : e.share[1], { cuts: [a, b].filter((v) => Math.abs(v) < FAR / 2) });
      }
    } else parts = pieces(e, e.high, ...e.share);
    if (e.end && style === 'paljak') parts = parts.flatMap((q) => cap(q, PALJAK));
    faces.push({ ...e, parts, near, high: undefined, deep: Math.max(...parts.flatMap((q) => [q.h0, q.h1])) });
  }
  // 용마루, 추녀마루, 회첨: 좌우로 난 처마 쪽에서 한 번씩만 모은다
  const ridge = [], hips = [], valleys = [];
  for (const f of faces) for (const q of f.parts) {
    const a = point(f, q.t0, q.h0), b = point(f, q.t1, q.h1);
    if (q.hs === 0 && !(f.end && style === 'paljak')) { const x = f.T[0] !== 0, s = x ? [a[0], b[0]] : [a[1], b[1]]; ridge.push({ x, at: x ? a[1] : a[0], h: q.h0, a: Math.min(...s), b: Math.max(...s) }); }
    if (!f.T[0]) continue;
    if (q.hs !== 0) hips.push(q.h0 < q.h1 ? { a, b, h0: q.h0, h1: q.h1 } : { a: b, b: a, h0: q.h1, h1: q.h0 });
    if (q.ls !== 0) { const c = point(f, q.t0, q.l0), d = point(f, q.t1, q.l1); valleys.push(q.l0 < q.l1 ? { a: c, b: d, h0: q.l0, h1: q.l1 } : { a: d, b: c, h0: q.l1, h1: q.l0 }); }
  }
  let ridges = ridge; for (let n = -1; n !== ridges.length; ) { n = ridges.length; ridges = chain(ridges); }
  // 용마루의 양 끝: 박공이면 끝이 드러나고, 아니면 다른 용마루나 등성이에 닿는다
  for (const g of ridges) g.free = [g.a, g.b].map((v, i) => { const p = g.x ? [v, g.at] : [g.at, v]; return style !== 'hip' && ends.some((n) => { const q = point(n, n.len / 2, 0), w = i ? 1 : -1; return (g.x ? n.I[0] : n.I[1]) === -w && Math.hypot(p[0] - q[0], p[1] - q[1]) < (style === 'gable' ? 2 : PALJAK + 1); }); });
  /** 한 점이 처마에서 들어간 깊이 d와, 거기서 지붕면이 좌우로 흐르는지(앞뒤로 흐르면 거짓). 끝을 박공으로 바꾸기 전, 네 면이 모두 기운 지붕으로 잰다 */
  const depth = (x, y) => { let d = FAR, side = false; for (const [x0, x1, y0, y1] of base.out) { const a = Math.max(x0 - x, x - x1), b = Math.max(y0 - y, y - y1), m = Math.max(a, b); if (m < d) { d = m; side = a > b; } } return { d, side }; };
  return { faces, ridges: ridges.filter((g) => g.b - g.a > 0.5 || g.free.some(Boolean)), hips, valleys, depth, ends: ends.map((e) => ({ ...e, high: undefined, mid: point(e, e.len / 2, 0) })) };
}
/** 지붕면을 높이 d에서 자른다 */
function cap(q, d) {
  if (q.h0 <= d && q.h1 <= d) return [q]; if (q.h0 >= d && q.h1 >= d) return [{ ...q, h0: d, h1: d, hs: 0 }];
  const u = (d - q.h0) / (q.h1 - q.h0), t = q.t0 + (q.t1 - q.t0) * u, l = q.l0 + (q.l1 - q.l0) * u, a = { ...q, t1: t, l1: l, h1: d }, b = { ...q, t0: t, l0: l, h0: d };
  return q.h0 < q.h1 ? [a, { ...b, h1: d, hs: 0 }] : [{ ...a, h0: d, hs: 0, h1: d }, b];
}

/** 처마 안쪽에 늘어선 칸들과 그 사이 기둥 줄의 자리(t). 기와 줄을 칸마다 같은 수로 나누는 데 쓴다 */
export function modules(bits, at, f) {
  const x = f.T[0] !== 0, s = x ? f.T[0] : f.T[1], mid = [f.p[0] + f.T[0] * f.len / 2 + f.I[0] * (EAVE + 3), f.p[1] + f.T[1] * f.len / 2 + f.I[1] * (EAVE + 3)];
  const line = x ? at.X : at.Y, other = x ? at.Y : at.X, v = x ? mid[1] : mid[0], u = x ? mid[0] : mid[1], within = (a, b, w) => w > Math.min(a, b) && w < Math.max(a, b);
  let row = -1, k = -1; for (let i = 0; i + 1 < other.length; i++) if (within(other[i], other[i + 1], v)) row = i;
  const on = (i) => (x ? has(bits, i, row) : has(bits, row, i));
  let near = 1e9; for (let i = 0; i + 1 < line.length; i++) if (on(i)) { const g = within(line[i], line[i + 1], u) ? 0 : Math.min(Math.abs(line[i] - u), Math.abs(line[i + 1] - u)); if (g < near) { near = g; k = i; } }
  let a = k, b = k; while (on(a - 1)) a--; while (on(b + 1)) b++;
  const out = []; for (let i = a; i <= b; i++) { const t = [line[i], line[i + 1]].map((w) => (w - (x ? f.p[0] : f.p[1])) * s).sort((p, q) => p - q); out.push({ cell: x ? [i, row] : [row, i], t0: t[0], t1: t[1], first: false, last: false }); }
  out.sort((p, q) => p.t0 - q.t0); out[0].first = true; out.at(-1).last = true; return out;
}

