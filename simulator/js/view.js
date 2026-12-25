// 카메라. 보여 줄 부재들이 화면의 빈 자리에 꼭 차도록 거리와 방향을 스스로 정하고, 부드럽게 옮겨 간다.

import { clamp, lerp, rad, vec, mat } from './math.js';

export const FOV = 24;

/** 튀지 않고 목표에 다가가는 값 (임계 감쇠 용수철) */
export class Spring {
  constructor(v, time) { this.v = this.to = v; this.s = 0; this.time = time; }
  snap(v = this.to) { this.v = this.to = v; this.s = 0; }
  step(dt, eps = 1e-3) {
    if (this.v === this.to && this.s === 0) return false;
    const w = 2 / this.time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), c = this.v - this.to, m = (this.s + w * c) * dt;
    this.s = (this.s - w * m) * e; this.v = this.to + (c + m) * e;
    if (Math.abs(this.v - this.to) < eps && Math.abs(this.s) < eps * 8) { this.v = this.to; this.s = 0; }
    return true;
  }
}

/** 카메라의 오른쪽·위·뒤 방향 */
export function basis(az, el) {
  const a = rad(az), e = rad(el), z = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)], x = [Math.cos(a), Math.sin(a), 0];
  return { x, y: vec.cross(z, x), z };
}

/** 부재를 감싸는 꼭짓점들 (상자, 또는 kit에 적어 둔 점들). m은 부재의 지금 자리 */
export function corners(box, m, out = []) {
  if (box.points) { for (const p of box.points) out.push(mat.point(m, p)); return out; }
  for (let i = 0; i < 8; i++) out.push(mat.point(m, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]));
  return out;
}

/**
 * 점들이 모두 빈 자리(free: [왼, 위, 오른, 아래] px) 안에 꼭 차게 들어오는 카메라
 * 시야각의 네 면에 점들이 닿는 자리를 구해, 그 면들이 만나는 곳에 카메라를 둔다.
 */
export function fit(points, az, el, W, H, free) {
  const { x, y, z } = basis(az, el), t = Math.tan(rad(FOV) / 2), tx = (t * Math.max(40, free[2] - free[0])) / H, ty = (t * Math.max(40, free[3] - free[1])) / H;
  let r = -1e9, l = -1e9, u = -1e9, d = -1e9, lo = 1e9, hi = -1e9;
  for (const p of points) {
    const a = vec.dot(p, x), b = vec.dot(p, y), c = vec.dot(p, z);
    r = Math.max(r, a + tx * c); l = Math.max(l, -a + tx * c); u = Math.max(u, b + ty * c); d = Math.max(d, -b + ty * c); lo = Math.min(lo, c); hi = Math.max(hi, c);
  }
  const eye = Math.max((r + l) / (2 * tx), (u + d) / (2 * ty)), mid = (lo + hi) / 2, cx = (r - l) / 2, cy = (u - d) / 2;
  return {
    az, el, dist: eye - mid, shift: [(free[0] + free[2]) / W - 1, 1 - (free[1] + free[3]) / H],
    target: vec.add(vec.add(vec.scale(x, cx), vec.scale(y, cy)), vec.scale(z, mid)),
  };
}

/** 본체를 꽉 차게 맞춘 뒤, 옆으로 나온 전선 끝이 화면에서 잘리면 반대쪽에 남은 자리만큼만 비켜 세운다 (집 크기는 그대로) */
export function tuck(cam, body, tail, W, H, free) {
  const { x, z } = basis(cam.az, cam.el), k = H / (2 * Math.tan(rad(FOV) / 2)), mid = ((cam.shift[0] + 1) * W) / 2;
  const span = (points) => { const u = points.map((p) => { const q = vec.sub(p, cam.target); return mid + (vec.dot(q, x) * k) / (cam.dist - vec.dot(q, z)); }); return [Math.min(...u), Math.max(...u)]; };
  if (!tail.length) return cam; const [l, r] = span(body), [a, b] = span(tail), edge = 8;
  const move = b > W - edge ? -Math.min(b - W + edge, Math.max(0, l - free[0])) : a < edge ? Math.min(edge - a, Math.max(0, free[2] - r)) : 0;
  return move ? { ...cam, shift: [cam.shift[0] + (2 * move) / W, cam.shift[1]] } : cam;
}

export const blend = (a, b, t) => ({ az: lerp(a.az, b.az, t), el: lerp(a.el, b.el, t), dist: lerp(a.dist, b.dist, t), shift: [0, 1].map((i) => lerp(a.shift[i], b.shift[i], t)), target: vec.lerp(a.target, b.target, t) });

/** 정해진 시점으로 부드럽게 옮겨 가는 카메라. 사용자가 돌린 만큼은 orbit에서 받아 얹는다. */
export class Rig {
  constructor(time = 0.55) { this.k = Array.from({ length: 8 }, () => new Spring(0, time)); this.fresh = true; }
  goal(g, snap = false) {
    [g.az, g.el, Math.log(g.dist), ...g.target, ...g.shift].forEach((v, i) => { this.k[i].to = v; if (snap || this.fresh) this.k[i].snap(v); });
    this.fresh = false;
  }
  step(dt) { let on = false; this.k.forEach((k, i) => { if (k.step(dt, i === 2 || i > 5 ? 2e-4 : 0.01)) on = true; }); return on; }
  camera(orbit) {
    const [az, el, dist, x, y, z, sx, sy] = this.k.map((k) => k.v), a = az + orbit.az, e = clamp(el + orbit.el, 2, 87);
    if (e !== el + orbit.el) orbit.el = e - el;           // 끝까지 돌린 뒤 되돌릴 때 헛돌지 않게
    const b = basis(a, e), d = Math.exp(dist - orbit.zoom);
    return { az: a, el: e, dist: d, fov: FOV, shift: [sx, sy], target: vec.add([x, y, z], vec.add(vec.scale(b.x, orbit.pan[0]), vec.scale(b.y, orbit.pan[1]))) };
  }
}
