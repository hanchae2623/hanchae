// 시간표: 시각 t(초)를 넣으면 모든 부재의 자리·기울기·투명도가 정해진다.
// 상태를 쌓지 않으므로 앞으로도 뒤로도, 어디로 건너뛰어도 같은 그림이 나온다.

import { clamp, lerp, ease, vec, quat, mat, smooth } from './math.js';

const mix = (a, b, t) => {
  if (typeof a === 'number') return lerp(a, b, t);
  if (a.length === 3) return vec.lerp(a, b, t);
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d));
  const h = Math.acos(d), k = Math.sin(h), w = k < 1e-4 ? [1 - t, t] : [Math.sin((1 - t) * h) / k, Math.sin(t * h) / k];
  const q = [0, 1, 2, 3].map((i) => a[i] * w[0] + b[i] * w[1] * s), l = Math.hypot(...q);
  return q.map((v) => v / l);
};

export const eases = {
  ...ease,
  // 내려와 맞물리는 움직임: 끝에 닿은 뒤 아주 조금 튀었다가 앉는다
  drop: (t) => (t < 0.8 ? ease.inOut(t / 0.8) : 1 - 0.012 * Math.sin((Math.PI * (t - 0.8)) / 0.2)),
};

export class Track {
  constructor(v) { this.keys = [{ t: -1e9, v }]; }
  /** t0까지 그대로 있다가 t1까지 v로 간다. arc: 도중에 떠오르는 높이, 또는 비켜 가는 방향 [x, y, z] */
  to(t0, t1, v, e = 'inOut', arc = 0) {
    const last = this.keys[this.keys.length - 1];
    if (t0 > last.t) this.keys.push({ t: t0, v: last.v });
    this.keys.push({ t: t1, v, e, arc: arc && (arc.length ? arc : [0, 0, arc]) });
    return this;
  }
  set(t, v) { this.keys.push({ t: t - 1e-6, v: this.keys[this.keys.length - 1].v }, { t, v }); return this; }
  at(t) {
    const k = this.keys; let i = k.length - 1;
    while (i > 0 && k[i].t > t) i--;
    const a = k[i], b = k[i + 1];
    if (!b || !b.e) return a.v;
    const u = clamp((t - a.t) / (b.t - a.t)), v = mix(a.v, b.v, eases[b.e](u));
    return b.arc ? vec.add(v, vec.scale(b.arc, 4 * u * (1 - u))) : v;
  }
}

/** kit(조립 정보)과 모델을 받아 매 순간의 부재 배치를 계산한다 */
export class Director {
  constructor(kit, model) {
    this.kit = kit; this.model = model; this.tracks = {}; this.groups = {}; this.attached = {}; this.parts = [];
    for (const id of model.order) {
      const p = model.parts[id];
      this.tracks[id] = { pos: new Track([0, 0, 0]), rot: new Track(quat.id), alpha: new Track(1), member: [] };
      this.parts.push({ id, m: new Float32Array(16), alpha: 1, center: p.center, world: p.center, seat: 1, near: 1, glow: 0, lift: 0 });
    }
    this.byId = Object.fromEntries(this.parts.map((p) => [p.id, p]));
    kit.choreography(this);
    this.weights();
  }

  // ── 안무를 적을 때 쓰는 말 ──
  part(id) { return this.tracks[id]; }
  group(name) { return (this.groups[name] ??= new Track([0, 0, 0])); }
  join(id, name, t0 = -1e9, t1 = 1e9) { this.tracks[id].member.push({ name, t0, t1 }); }
  attach(id, parent, t0, t1) { this.attached[id] = { parent, t0, t1 }; }

  /** 부재끼리 얼마나 가까이 맞물리는지: 그늘을 섞을 때 쓴다 */
  weights() {
    const P = this.model.parts, ids = this.model.order; this.w = ids.map(() => []);
    ids.forEach((a, i) => ids.forEach((b, j) => {
      if (i === j) return;
      let g = 0, s = 1;
      for (let k = 0; k < 3; k++) { g = Math.max(g, P[a].min[k] - P[b].max[k], P[b].min[k] - P[a].max[k]); s *= Math.max(P[b].max[k] - P[b].min[k], 2); }
      this.w[i][j] = Math.cbrt(s) / (Math.max(g, 0) + 4) ** 2;
    }));
  }

  /**
   * @param {number} t 시각(초)
   * @param {{explode:number, open:number, press:number, reveal:(id:string)=>number}} o 분해 정도, 지붕을 연 정도, 스위치
   */
  evaluate(t, o) {
    const { kit, model } = this;
    for (const p of this.parts) {
      const k = this.tracks[p.id], at = this.attached[p.id];
      p.alpha = clamp(k.alpha.at(t));
      if (at && t >= at.t0 && t < at.t1) continue;
      let pos = k.pos.at(t);
      for (const g of k.member) if (t >= g.t0 && t < g.t1) pos = vec.add(pos, this.groups[g.name].at(t));
      const ex = kit.explode[p.id];
      if (ex && o.explode > 0) pos = vec.add(pos, vec.scale(ex, o.explode));
      let rot = k.rot.at(t);
      if (o.open > 0 && kit.open.parts.includes(p.id)) { const w = kit.open.at(o.open); pos = vec.add(pos, w.pos); rot = w.rot; p.pivot = w.pivot; } else p.pivot = p.center;
      mat.rigid(rot, pos, p.pivot, p.m);
    }
    for (const p of this.parts) {                       // 지붕에 끼워 함께 움직이는 부재
      const at = this.attached[p.id];
      if (!at || t < at.t0 || t >= at.t1) continue;
      let l = this.tracks[p.id].pos.at(t); const ex = kit.explode[p.id], pe = kit.explode[at.parent];
      if (ex && o.explode > 0) l = vec.add(l, vec.scale(vec.sub(ex, pe), o.explode));
      const M = this.byId[at.parent].m; p.m.set(M);
      for (let r = 0; r < 3; r++) p.m[12 + r] = M[r] * l[0] + M[4 + r] * l[1] + M[8 + r] * l[2] + M[12 + r];
    }
    if (kit.press && o.press > 0) { const p = this.byId[kit.press.part]; if (p) p.m[14] -= kit.press.depth * o.press; }
    const n = this.parts.length, base = this.byId[kit.anchor];
    for (let i = 0; i < n; i++) {
      const p = this.parts[i]; p.world = mat.point(p.m, p.center);
      let s = 0, w = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const q = this.parts[j], g = this.w[i][j]; w += g;
        if (q.alpha <= 0.01) continue;
        const c = mat.point(q.m, p.center), d = Math.hypot(c[0] - p.world[0], c[1] - p.world[1], c[2] - p.world[2]);
        if (d < 22) s += g * q.alpha * (1 - smooth((d - 0.6) / 21));
      }
      p.near = s / w;
      const c = mat.point(base.m, p.center), d = Math.hypot(c[0] - p.world[0], c[1] - p.world[1], c[2] - p.world[2]);
      p.seat = p === base ? 1 : base.alpha * (1 - smooth((d - 0.6) / 30));
    }
    return this.parts;
  }
}
