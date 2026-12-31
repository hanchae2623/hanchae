// 지금 지어 놓은 집. 칸을 더하거나 빼면 기둥 줄이 미끄러지고, 새 부재는 내려앉고, 없어진 부재는 떠올라 사라진다.
// 펼침(분해도), 지붕 열기, 짓는 순서도 모두 여기서 부재의 자리로 바꾼다.

import { clamp, lerp, ease, smooth } from '../math.js';
import { Spring } from '../view.js';
import { BOARD, cells, lines, rect, align, SIDES } from './plan.js';
import { frame, matrix, side, MESH, STONES } from './frame.js';
import { plinth, OUT, TOP } from './base.js';
import { EAVE, HALF } from './slopes.js';
import { Roofer } from './roof.js';
import { Carver } from './carve.js';

const WAIT = { stone: 0.08, post: 0.08, sill: 0.16, jamb: 0.16, wall: 0.24, window: 0.24, lintel: 0.32, nose: 0.36, beam: 0.36, spur: 0.38, purlin: 0.4, strut: 0.42, tie: 0.43, under: 0.44, ridge: 0.46, roof: 0.46 };      // 칸을 더할 때 부재가 들어오는 차례(초)
const COME = 0.5, GO = 0.3;                               // 새 부재가 앉는 시간, 없어지는 시간
const SPREAD = 0.3;                                       // 다 펼쳤을 때 집 가운데에서 벌어지는 비율

/**
 * 짓는 순서. at: [시작, 끝](초). 이름과 차례는 볕채 한칸의 조립 설명서와 같다.
 * moves: 부재 종류마다 [시작, 끝(마지막 부재가 앉는 때), 하나가 움직이는 시간, 출발하는 높이, 바깥으로 비켜선 거리]
 */
export const STEPS = [
  { id: 'frame', label: '골조', title: '골조 세우기', at: [0, 6], moves: { post: [0.1, 2.8, 0.7, 64, 0], sill: [3.3, 5.4, 0.7, -46, 0], jamb: [3.3, 5.4, 0.7, -46, 0] } },
  { id: 'stone', label: '초석', title: '초석 끼우기', at: [6, 9], moves: { stone: [6.4, 8.6, 0.6, -30, 0] } },
  { id: 'base', label: '기단', title: '기단에 올리기', at: [9, 12.4], moves: {} },
  { id: 'wall', label: '벽체·창살', title: '벽체와 창살 끼우기', at: [12.4, 16.6], moves: { wall: [12.7, 16.2, 0.8, 62, 0], window: [12.7, 16.2, 0.8, 62, 0] } },
  { id: 'lintel', label: '창방', title: '창방 두르기', at: [16.6, 20.4], moves: { lintel: [16.8, 18.9, 0.7, 40, 0], nose: [18.8, 20.1, 0.6, 0, 26] } },
  { id: 'beam', label: '보·도리', title: '보와 도리 걸기', at: [20.4, 24], moves: { beam: [20.6, 22.1, 0.7, 44, 0], spur: [21, 22.2, 0.7, 44, 0], purlin: [22, 23.7, 0.7, 44, 0] } },
  { id: 'roof', label: '지붕', title: '지붕 얹기', at: [24, 31], moves: { strut: [24.2, 25.4, 0.6, 40, 0], tie: [24.9, 25.9, 0.6, 40, 0], under: [25.2, 26.4, 0.7, 44, 0], ridge: [26.2, 27.4, 0.7, 50, 0], roof: [27.2, 30.6, 1.1, 96, 0] } },
  { id: 'lamp', label: '점등', title: '불 켜기', at: [31, 33], moves: {} },
];
export const DONE = 31, LAMP = 31.5;
const MOVES = Object.assign({}, ...STEPS.map((s) => s.moves));
/** 골조 묶음을 들어 두는 높이: 땅에 세웠다가, 밑에서 끼울 자리를 비우려 들고, 기단 위로 내려놓는다 */
const HOIST = [[0, -22], [2.9, -22], [3.4, 30], [5.5, 30], [6.0, -17], [6.3, 16], [8.7, 16], [9.2, 40], [11.2, 40], [12.2, 0]];
function hoist(t) { for (let i = 1; i < HOIST.length; i++) if (t < HOIST[i][0]) { const [a, b] = [HOIST[i - 1], HOIST[i]]; return lerp(a[1], b[1], ease.inOut(clamp((t - a[0]) / (b[0] - a[0])))); } return 0; }
const BASE = [9.3, 10.7];                                 // 기단이 골조 밑으로 들어오는 때

const SLICE = 6;                                          // 지붕을 짜는 데 한 장면에서 쓸 시간(ms)

const equal = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const same = (a, b) => equal(a.idx, b.idx) && equal(a.data, b.data);
const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return (h * 0.618) % 1; };

export class House {
  constructor(model) {
    this.model = model; this.roofer = new Roofer(model); this.carver = new Carver(model); this.parts = new Map(); this.roofs = new Map(); this.rooms = new Map(); this.leaving = []; this.stamp = 0; this.calm = false;
    this.X = Array.from({ length: BOARD + 1 }, () => new Spring(0, 0.34)); this.Y = Array.from({ length: BOARD + 1 }, () => new Spring(0, 0.34)); this.tail = [new Spring(0, 0.42), new Spring(0, 0.42)];
    this.size = Object.fromEntries([...Object.keys(MESH), 'switch'].map((id) => { const p = model.parts[id]; return [id, { c: p.center, r: Math.hypot(...[0, 1, 2].map((k) => (p.max[k] - p.min[k]) / 2)) }]; })); this.size.led = { c: [0, 0, 17], r: 26 }; this.size.cable = { c: [60, 18, 5], r: 112 };
  }

  /**
   * 집의 모양을 바꾼다. snap이면 움직임 없이 바로.
   * by: 새 모양이 판 위에서 옮겨 그려진 만큼. 모르면 가장 많이 겹치는 자리를 찾는다
   */
  set(bits, style, { snap = false, by = null } = {}) {
    if (this.parts.size && !snap) this.move(...(by ?? align(this.bits, bits)));
    const at = lines(bits), F = frame(bits, at, style), fresh = !this.parts.size; snap ||= fresh; this.bits = bits; this.style = style; this.at = at; this.plan = F; this.kinds = [...new Set([...F.parts.map((p) => p.kind), 'base', 'roof'])].sort().join(); this.lift = 170 + Math.max(HALF, ...F.slopes.ridges.map((g) => g.h)) - HALF;      // 펼칠 때 지붕을 띄우는 높이. 집이 깊으면 처마가 종도리를 가리므로 그만큼 더 띄운다
    at.X.forEach((v, i) => { this.X[i].to = v; if (snap) this.X[i].snap(v); }); at.Y.forEach((v, i) => { this.Y[i].to = v; if (snap) this.Y[i].snap(v); });
    const keep = new Set(F.parts.map((p) => p.key)); for (const [k, p] of this.parts) if (!keep.has(k)) { this.parts.delete(k); if (!snap) this.leaving.push({ ...p, go: 0 }); }
    for (const p of F.parts) {
      const old = this.parts.get(p.key), grain = old?.grain ?? hash(p.key), pick = (grain * 16) | 0, look = p.kind === 'stone' && { mesh: STONES[pick & 3], at: (l) => ({ ...p.at(l), turn: pick >> 2 }) };
      this.parts.set(p.key, { ...p, ...look, ...(p.form && { piece: this.carver.get(p.form) }), grain, v: old ? old.v : snap ? 1 : -WAIT[p.kind] / COME });
    }
    // 칸: 새 칸의 기단은 옆 칸 쪽에서 자라 나온다
    const now = new Set(cells(bits).map(String)); for (const [k, r] of this.rooms) if (!now.has(k)) { if (snap) this.rooms.delete(k); else { r.to = 0; r.from = this.next(r.cell, now); } }
    for (const cell of cells(bits)) { const k = String(cell), r = this.rooms.get(k); if (r) r.to = 1; else this.rooms.set(k, { cell, v: snap ? 1 : 0, to: 1, from: this.next(cell, new Set([...this.rooms.keys()])) }); }
    this.order(); this.lead(snap); this.job = this.roofer.build(bits, at, style); if (snap) this.cover(true); this.stamp++;
  }
  /** 판 위에서 집을 옮긴다. 눈에 보이는 집은 그대로 두고, 부재와 칸과 기둥 줄의 번호만 고쳐 적는다 */
  move(dc, dr) {
    if (!dc && !dr) return; const name = (k) => { const [kind, at] = k.includes('@') ? k.split('@') : ['', k], [c, r, ...rest] = at.split(','); return `${kind && `${kind}@`}${[+c + dc, +r + dr, ...rest]}`; }, to = ([c, r]) => [c + dc, r + dr];
    const far = (v, i) => v[Math.max(0, Math.min(BOARD, i))], back = (at) => ({ X: at.X.map((_, i) => far(at.X, i + dc)), Y: at.Y.map((_, i) => far(at.Y, i + dr)) }), part = (p) => ({ ...p, key: name(p.key), home: to(p.home), ...(p.at && { at: (l) => p.at(back(l)) }) });
    this.parts = new Map([...this.parts.values()].map(part).map((p) => [p.key, p])); this.leaving = this.leaving.map(part); this.roofs = new Map([...this.roofs].map(([k, r]) => [name(k), part(r)])); this.rooms = new Map([...this.rooms].map(([k, r]) => [name(k), { ...r, cell: to(r.cell) }]));
    const line = (list, d) => list.map((_, i) => { const o = far(list, i - d), s = new Spring(o.v, o.time); s.to = o.to; s.s = o.s; return s; }); this.X = line(this.X, dc); this.Y = line(this.Y, dr);
  }
  /** 이 칸과 맞닿은 칸이 있는 쪽 */
  next(cell, set) { const i = SIDES.findIndex(([x, y]) => set.has(String([cell[0] + x, cell[1] - y]))); return i < 0 ? 0 : i; }

  /** 전선은 맨 오른쪽 칸 가운데 가장 뒤쪽 칸에서 나온다 */
  lead(snap) {
    const all = cells(this.bits), c = Math.max(...all.map((a) => a[0])), r = Math.min(...all.filter((a) => a[0] === c).map((a) => a[1])), q = rect(this.at, c, r);
    [q[1] - 37.53, q[3] - 27.54].forEach((v, i) => { this.tail[i].to = v; if (snap) this.tail[i].snap(v); });
  }

  /** 지붕을 새로 짜서 달라진 조각만 바꾼다. 짜는 일이 길어 여러 장면에 나누어 하고, all이면 한 번에 마친다 */
  cover(all = false) {
    const end = performance.now() + SLICE; let r; do r = this.job.next(); while (!r.done && (all || performance.now() < end)); if (!r.done) return;
    const pieces = r.value, snap = all; this.job = null;
    for (const [k, r] of this.roofs) if (!pieces.has(k)) { this.roofs.delete(k); if (!snap) this.leaving.push({ ...r, go: 0 }); }
    for (const [k, piece] of pieces) {
      const old = this.roofs.get(k); if (old && same(old.piece, piece)) continue; if (old && !snap) this.leaving.push({ ...old, go: 0 });
      this.roofs.set(k, { key: `roof@${k}`, kind: 'roof', home: k.split(',').map(Number), piece, grain: 0, v: snap ? 1 : old || this.rooms.get(k)?.v > 0.5 ? -0.12 : -WAIT.roof / COME });
    }
    this.order(); this.stamp++;
  }

  /** 짓는 차례: 종류마다 뒤에서 앞으로, 왼쪽에서 오른쪽으로 번호를 매긴다 */
  order() {
    const kinds = new Map(); for (const p of [...this.parts.values(), ...this.roofs.values()]) { const q = p.at ? p.at(this.at) : (() => { const r = rect(this.at, ...p.home); return { x: (r[0] + r[1]) / 2, y: (r[2] + r[3]) / 2 }; })(); (kinds.get(p.kind) ?? kinds.set(p.kind, []).get(p.kind)).push([q.x - q.y * 1.4, p]); }
    for (const list of kinds.values()) { list.sort((a, b) => a[0] - b[0]); list.forEach(([, p], i) => { p.turn = list.length > 1 ? i / (list.length - 1) : 0; }); }
  }

  get lines() { return { X: this.X.map((s) => s.v), Y: this.Y.map((s) => s.v) }; }
  /** 움직임을 dt초 보낸다. 아직 움직이고 있으면 참 */
  step(dt) {
    let on = false; if (this.calm) return this.finish();
    if (this.job) { this.cover(); on = true; }
    for (const s of [...this.X, ...this.Y, ...this.tail]) if (s.step(dt, 0.02)) on = true;
    for (const p of [...this.parts.values(), ...this.roofs.values()]) if (p.v < 1) { p.v = Math.min(1, p.v + dt / COME); on = true; }
    for (const p of this.leaving) { p.go += dt / GO; on = true; } this.leaving = this.leaving.filter((p) => p.go < 1);
    for (const [k, r] of this.rooms) if (r.v !== r.to) { r.v = clamp(r.v + ((r.to - 0.5) * 2 * dt) / 0.42); on = true; if (!r.v && !r.to) this.rooms.delete(k); }
    if (on) this.stamp++; return on;
  }
  finish() {
    let on = !!this.job || this.leaving.length > 0; if (this.job) this.cover(true); for (const s of [...this.X, ...this.Y, ...this.tail]) if (s.v !== s.to) { s.snap(); on = true; }
    for (const p of [...this.parts.values(), ...this.roofs.values()]) if (p.v < 1) { p.v = 1; on = true; } this.leaving = []; for (const [k, r] of this.rooms) if (r.v !== r.to) { r.v = r.to; on = true; if (!r.to) this.rooms.delete(k); }
    if (on) this.stamp++; return on;
  }
  get still() { return !this.job && !this.leaving.length && [...this.X, ...this.Y, ...this.tail].every((s) => s.v === s.to) && [...this.parts.values(), ...this.roofs.values()].every((p) => p.v === 1) && [...this.rooms.values()].every((r) => r.v === r.to); }

  /** 칸마다 네 변. 자라거나 줄어드는 칸은 옆 칸에 붙은 변만 남기고 좁힌다 */
  yards(at) {
    return [...this.rooms.values()].map((r) => { const q = rect(at, ...r.cell), e = ease.inOut(r.v); if (e >= 1) return q; const [x, y] = SIDES[r.from], w = (q[1] - q[0]) * (1 - e), d = (q[3] - q[2]) * (1 - e); return x ? (x > 0 ? [q[0] + w, q[1], q[2], q[3]] : [q[0], q[1] - w, q[2], q[3]]) : y > 0 ? [q[0], q[1], q[2] + d, q[3]] : [q[0], q[1], q[2], q[3] - d]; });
  }

  /**
   * 지금 그릴 부재들.
   * @param {{ ex: number, open: number, t: number, glow?: (p: object) => number }} pose 펼친 정도, 지붕을 연 정도, 짓는 시각
   */
  show({ ex = 0, open = 0, t = 99, glow = null }) {
    const at = this.lines, items = [], done = t >= DONE, gz = done ? 0 : hoist(t), lifted = done ? 0 : clamp(Math.abs(gz) / 12), up = smooth(open / 0.75), gone = 1 - smooth((open - 0.3) / 0.7), apart = 1 - clamp(ex * 3);
    const place = (p, go) => {
      const roof = p.kind === 'roof', q = roof ? (() => { const r = rect(at, ...p.home); return { x: (r[0] + r[1]) / 2, y: (r[2] + r[3]) / 2 }; })() : p.at(at), d = [0, 0, 0]; let alpha = 1, seat = 1;
      if (go !== undefined) { const e = ease.out(go); d[2] += 34 * e; alpha *= 1 - smooth(go); seat *= 1 - go; } else if (p.v < 1) { if (p.v <= 0) return; const e = ease.seat(p.v); d[2] += (1 - e) * (roof ? 60 : 38); alpha *= clamp(p.v * 2.6); seat *= smooth((p.v - 0.6) / 0.4); }
      if (!done) { const m = MOVES[p.kind], s = m[0] + (m[1] - m[2] - m[0]) * p.turn, u = clamp((t - s) / m[2]); if (u <= 0) return; const e = ease.seat(u); d[2] += (1 - e) * m[3] + (p.step < 3 ? gz : 0); if (m[4]) { d[0] += p.out[0] * (1 - e) * m[4]; d[1] += p.out[1] * (1 - e) * m[4]; } alpha *= clamp(u * 3.2); seat *= smooth((u - 0.7) / 0.3) * (p.step < 3 ? 1 - lifted : 1); }
      if (roof || p.withRoof) { d[2] += 92 * up; alpha *= gone; seat *= 1 - up; }
      if (ex) { const o = p.out ?? [0, 0]; d[0] += (q.x * SPREAD + o[0] * (p.away ?? 0)) * ex; d[1] += (q.y * SPREAD + o[1] * (p.away ?? 0)) * ex; d[2] += (roof ? this.lift : p.up) * ex; seat *= apart; }
      if (alpha <= 0.004) return; const m = new Float32Array(12), item = { key: p.key, kind: p.kind, home: p.home, out: p.out, mesh: roof ? 'roof' : p.mesh, piece: p.piece, m, seat: (p.seat ?? 1) * seat, near: roof ? 1 - 0.6 * clamp(ex * 2) : p.near * (0.35 + 0.65 * seat), grain: p.grain, alpha, glow: glow?.(p) ?? 0 };
      if (roof) { m[0] = m[5] = m[10] = 1; m[3] = q.x + d[0]; m[7] = q.y + d[1]; m[11] = d[2]; const { min, max } = p.piece; item.c = [m[3] + (min[0] + max[0]) / 2, m[7] + (min[1] + max[1]) / 2, m[11] + (min[2] + max[2]) / 2]; item.r = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2; } else { matrix(p.mesh, q, d, m, 0); const { c, r } = p.piece ?? this.size[p.mesh]; item.c = [0, 4, 8].map((k) => m[k] * c[0] + m[k + 1] * c[1] + m[k + 2] * c[2] + m[k + 3]); item.r = r * Math.max(1, q.sx ?? 1, q.sy ?? 1, q.sz ?? 1); }
      items.push(item); return item;
    };
    for (const p of this.parts.values()) place(p); for (const p of this.roofs.values()) place(p); for (const p of this.leaving) place(p, p.go);
    // 기단과 그 안의 조명, 전선
    const yards = this.yards(at), key = yards.flat().map((v) => v.toFixed(2)).join(); if (key !== this.laid) { this.laid = key; this.floor = plinth(yards); }
    const b = done ? 1 : smooth((t - BASE[0]) / 0.5), slide = done ? 0 : (1 - ease.inOut(clamp((t - BASE[0]) / (BASE[1] - BASE[0])))) * -70, base = (mesh, x, y, z, extra) => { if (b <= 0.004) return; const m = new Float32Array([1, 0, 0, x, 0, 1, 0, y + slide, 0, 0, 1, z]), { c, r } = this.size[mesh] ?? { c: [0, 0, 0], r: 0 }; items.push({ key: mesh, kind: 'base', mesh, m, seat: 1, near: 1, grain: 0, glow: 0, alpha: b, c: [x + c[0], y + slide + c[1], z + c[2]], r, ...extra }); };
    const half = [0, 2].map((k) => Math.max(...yards.map((q) => q[k + 1])) + 26); base('base', 0, 0, 0, { piece: this.floor, m: new Float32Array([2, 0, 0, 0, 0, 2, 0, slide, 0, 0, 2, 0]), c: [0, slide, 8], r: Math.hypot(...half) + 9 });
    const leds = [...this.rooms.values()].map((r) => { const q = rect(at, ...r.cell), x = (q[0] + q[1]) / 2, y = (q[2] + q[3]) / 2, s = Math.max(0.01, smooth((r.v - 0.4) / 0.6)); if (s > 0.02) { base('led', x, y, 0, { key: `led@${r.cell}`, home: r.cell }); const m = items.at(-1); if (m?.mesh === 'led') m.m[0] = m.m[5] = s; } return [x, y + slide, 0, s * b]; });
    base('cable', this.tail[0].v, this.tail[1].v, 0); base('switch', this.tail[0].v, this.tail[1].v, 0);
    // 불빛이 새는 변: 창과 벽이 제자리에 있는 만큼
    const by = new Map(items.map((i) => [i.key, i])); let shut = 0; const sides = this.plan.sides.map((s) => { const q = side(at, s.c, s.r, s.dir), i = by.get(`${s.window ? 'window' : 'wall'}@${s.c},${s.r},${s.dir}`), on = (i ? i.alpha * i.seat : 0) * apart; shut += on; return { x: q.x, y: q.y, turn: (s.dir * Math.PI) / 2, half: (q.l / (s.window ? 75.06 : 55.08)) * 23.7, on }; });
    const whole = sides.length ? shut / sides.length : 0; leds.forEach((l) => { l[2] = whole; });
    let roofs = 0; for (const r of this.roofs.values()) { const i = by.get(r.key); roofs += i ? i.alpha * i.seat : 0; }
    return { items, by, sides, leds, rooms: yards, base: b, house: whole, roof: this.roofs.size ? roofs / this.roofs.size : 0 };
  }

  /** 화면에 담을 점들: 다 지은 집의 기단과 처마, 용마루. ex만큼 펼친 때와 지붕을 연 때(open)의 것 */
  points(ex = 0, open = 0) {
    const out = [], k = 1 + SPREAD * ex, up = this.lift * ex, shut = open < 0.5, box = (q, e, x, y, z) => { for (const a of [q[0] - e, q[1] + e]) for (const b of [q[2] - e, q[3] + e]) out.push([a + x, b + y, z]); };
    for (const c of cells(this.bits)) {
      const q = rect(this.at, ...c), x = ((q[0] + q[1]) / 2) * (k - 1), y = ((q[2] + q[3]) / 2) * (k - 1); box(q, OUT[0], 0, 0, 0); box(q, OUT[0], 0, 0, TOP); if (shut) { box(q, EAVE, x, y, 80 + up); box(q, EAVE, x, y, 89 + up); } else box(q, 14, 0, 0, 100);
      if (ex) for (const s of this.plan.sides) if (s.c === c[0] && s.r === c[1]) { const w = side(this.at, ...c, s.dir), o = SIDES[s.dir]; for (const z of [70, 124]) out.push([w.x * k + o[0] * 54 * ex, w.y * k + o[1] * 54 * ex, z]); }
    }
    if (shut) for (const g of this.plan.slopes.ridges) for (const v of [g.a, g.b]) out.push([...(g.x ? [v * k, g.at * k] : [g.at * k, v * k]), 121 + 0.63 * (g.h - HALF) + up]);
    return out;
  }
}
