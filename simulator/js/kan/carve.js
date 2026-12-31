// 한칸에 없는 치수의 부재를 깎는다. 통째로 늘이면 홈과 촉까지 늘어나 서로 어긋나므로, 홈·촉·끝은 제 크기로 두고 그 사이의 곧은 토막만 늘이거나 줄인다.
// 치수는 모두 한칸 모형의 자리(mm)로 적는다. 깎은 것은 지붕 조각과 같은 꼴이고, 치수가 같으면 한 번 깎은 것을 다시 쓴다.

import { clamp, lerp } from '../math.js';

/** 표 [[원래 자리, 새 자리], …]의 사이를 고르게 옮긴다 */
function warp(v, table) { let i = 1; while (i < table.length - 1 && v > table[i][0]) i++; const [a, b] = [table[i - 1], table[i]]; return lerp(a[1], b[1], clamp((v - a[0]) / (b[0] - a[0]))); }

/**
 * 대공이 서지 않는 보의 윗면. 구워 둔 그늘에는 대공 밑동의 자국이 있으므로, 촉과 윗면을 걷어 내고 자국을 건너뛴 앞뒤 두 장으로 덮는다.
 * at(x, y)는 윗면의 그 자리에 있는 꼭짓점의 번호
 */
const bare = {
  drop: (t) => t.every((p) => p[2] > 81.9) && t.some((p) => Math.abs(p[1]) < 5),
  cover(at) {
    const [a, b] = [at(-41.31, -22.32), at(-33.75, 22.24)], mid = (x, y) => ({ v: x < -37 ? a : b, p: [x, 0, 82], uv: [at(x, -22.32), at(x, 22.24), (y + 22.32) / 44.56] });
    return [[-22.32, -6.6], [22.24, 6.6]].flatMap(([end, y]) => { const e = [-41.31, -38.16, -36.9, -33.75].map((x) => at(x, end)), m = [mid(-41.31, y), mid(-33.75, y)], f = [[e[0], e[1], m[0]], [e[1], e[2], m[0]], [e[2], m[1], m[0]], [e[2], e[3], m[1]]]; return end < 0 ? f : f.map(([p, q, r]) => [p, r, q]); });
  },
};

/** 깎는 법: 치수를 받아 [가져올 부재, 꼭짓점을 옮기는 법, 법선을 고치는 법, 걷어 내고 새로 덮을 면] */
const FORMS = {
  /** 종장여. h: 길이의 반, s와 t: 대공이 물리는 홈의 자리(하나면 t는 없다). 끝이 대공 위에 놓이면 홈의 가운데에서 잘린다 */
  under(h, s, t = null) {
    const c = (s + h) / 2, end = t ?? s, x = [[-55.3, -h], [-55.05, s - 3.6 < -h ? -h : 0.25 - h], [-41.05, s - 3.55], [-33.95, s + 3.55], [33.95, t === null ? c : t - 3.55], [41.05, t === null ? c : t + 3.55], [55.05, end + 3.6 > h ? h : h - 0.25], [55.3, h]];
    return ['under', (p) => [clamp(warp(p[0], x), -h, h), p[1], t === null && p[0] > 30 ? Math.min(p[2], 96.5) : p[2]]];
  },
  /** 종도리. 종장여의 촉이 들어가는 자리가 s와 t다. 지붕을 꽂는 촉은 두 자리 사이가 넉넉할 때만 남긴다 */
  ridge(h, s, t = null) {
    const c = (s + h) / 2, end = t ?? s, pegs = t !== null && t - s > 28, mid = pegs ? [[-29.4, s + 8.1], [-25.8, s + 11.7], [25.8, t - 11.7], [29.4, t - 8.1]] : [];
    const x = [[-55.3, -h], [-55.2, s - 1.8 < -h ? -h : 0.1 - h], [-39.25, s - 1.75], [-35.8, s + 1.75], ...mid, [35.8, t === null ? c : t - 1.75], [39.25, t === null ? c : t + 1.75], [55.2, end + 1.8 > h ? h : h - 0.1], [55.3, h]];
    return ['ridge', (p) => [clamp(warp(p[0], x), -h, h), p[1], pegs ? p[2] : Math.min(p[2], 103.2)]];
  },
  /** 대공. up: 한칸의 것보다 높은 만큼, slim: 충량처럼 좁은 데 서서 밑동이 가는지 */
  strut(up, slim) {
    const tall = 11.48 + up, z = [[82.02, 82.02], [82.95, 82.95], [91.6, 91.6 + up], [93.5, 93.5 + up]];
    return ['strut_l', (p) => { const w = warp(p[2], z); return [p[0], slim ? p[1] * lerp(0.73, 1, (w - 82.02) / tall) : p[1], w]; }, (n) => (Math.abs(n[2]) < 70 ? [n[0], n[1], (n[2] * 11.48) / tall] : n)];
  },
  /** 보와 충량. h: 길이의 반, s: 대공을 꽂는 촉의 자리. 위에 서는 대공이 없으면 촉을 없애고 윗면을 새로 덮는다 */
  beam(h, s = null) {
    const c = s ?? 0, y = [[-23.84, -h], [-17.9, 5.94 - h], [-2.05, c - 2.01], [1.97, c + 2.01], [17.9, h - 5.86], [23.76, h]];
    return ['beam_l', (p) => [p[0], warp(p[1], y), p[2]], , s === null && bare];
  },
};

export class Carver {
  constructor(model) { this.model = model; this.made = new Map(); }
  /** form: [깎는 법, 치수…] → { data, idx, min, max, c(가운데), r(반지름) } */
  get(form) {
    const key = form.join(); if (this.made.has(key)) return this.made.get(key);
    const { pos, nrm, uv, mat, scale, idx: from, parts } = this.model, [id, move, tilt = (n) => n, skin] = FORMS[form[0]](...form.slice(1)), part = parts[id], xyz = (v) => [0, 1, 2].map((k) => pos[v * 3 + k] * scale);
    let faces = []; for (let i = part.start; i < part.start + part.count; i += 3) faces.push([from[i], from[i + 1], from[i + 2]]);
    if (skin) { const all = [...new Set(faces.flat())], at = (x, y) => all.find((v) => { const p = xyz(v); return nrm[v * 3 + 2] > 125 && Math.abs(p[0] - x) + Math.abs(p[1] - y) + Math.abs(p[2] - 82) < 0.03; }); faces = [...faces.filter((f) => !skin.drop(f.map(xyz))), ...skin.cover(at)]; }
    const ids = new Map(), idx = Uint16Array.from(faces.flat(), (v) => { const k = v.v === undefined ? v : `${v.p},${v.uv}`; if (!ids.has(k)) ids.set(k, { i: ids.size, v }); return ids.get(k).i; });
    const buf = new ArrayBuffer(ids.size * 16), i16 = new Int16Array(buf), u16 = new Uint16Array(buf), i8 = new Int8Array(buf), data = new Uint8Array(buf), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const { i, v: s } of ids.values()) {
      const v = s.v ?? s, p = move(s.p ?? xyz(v)), n = tilt([0, 1, 2].map((k) => nrm[v * 3 + k])), l = 127 / Math.hypot(...n);
      p.forEach((w, k) => { i16[i * 8 + k] = Math.round(w / scale); i8[i * 16 + 8 + k] = Math.round(n[k] * l); min[k] = Math.min(min[k], w); max[k] = Math.max(max[k], w); });
      data[i * 16 + 6] = mat[v]; for (const k of [0, 1]) u16[i * 8 + 6 + k] = s.uv ? lerp(uv[s.uv[0] * 2 + k], uv[s.uv[1] * 2 + k], s.uv[2]) : uv[v * 2 + k];
    }
    const piece = { data, idx, min, max, c: min.map((w, k) => (w + max[k]) / 2), r: Math.hypot(...min.map((w, k) => (max[k] - w) / 2)) }; this.made.set(key, piece); return piece;
  }
}
