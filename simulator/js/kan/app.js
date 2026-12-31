// 칸 더하기. 볕채 한칸의 부재로 여러 칸짜리 집을 짓고, 펼쳐 보고, 차례대로 분해하고 다시 짓는다.
// 상태(S)를 들고 시간을 보내며, 움직이는 동안에만 다시 그린다. 집의 모양과 부재의 자리는 house.js가 맡는다.

import { loadModel, loadImage } from '../model.js';
import { Orbit } from '../orbit.js';
import { Labels } from '../labels.js';
import { Rig, Spring, fit, blend, basis } from '../view.js';
import { clamp, lerp, ease, rad, smooth, vec } from '../math.js';
import { TONE, mix, tone } from '../tone.js';
import { MAX, align, alike, bit, canAdd, canRemove, cells, count, decode, encode, has, nudge, rect, shapes, shift, spots } from './plan.js';
import { House, DONE, LAMP } from './house.js';
import { KanStage } from './stage.js';
import { KanUI } from './ui.js';
import kit from './kit.js';

const $ = (id) => document.getElementById(id), motion = matchMedia('(prefers-reduced-motion: reduce)');
let plain = false;                                       // 3D를 열 수 없는 기기: 그림 한 장만 보여 준다
const calm = { get matches() { return plain || motion.matches; } };
const END = kit.steps.at(-1).at[1], BARE = 2.9;            // 다 지은 시각, 차례로 분해할 때 멈추는 시각(기둥만 남는다)
const BACK = 1.7, PIN = 27, UNDO = 80;                     // 분해할 때의 빠르기, +를 눌렀다고 볼 거리(px), 되돌릴 수 있는 횟수
const FIRST = shapes.find((s) => s.id === 'giyeok').bits, GROW = [[2, 1], [1, 1], [3, 1], [3, 2], [3, 3]];      // 처음 보여 줄 집과, 칸이 늘어나는 차례

const S = {
  bits: FIRST, style: 'gable', look: 'edit', mode: 'house', t: END, play: 0, until: 0, glide: null, scrub: null, held: false, apart: false, lampBy: null, cell: null, sel: null, spot: null, hover: null, spread: 1,
  touched: false, added: false, picked: false, note: null, past: [], opening: null, lat: { id: 'wanja', from: 'wanja', to: 'wanja', show: 'wanja', mix: 1, grow: 1, u: 1 },
};
const V = { ex: new Spring(0, 0.5), open: new Spring(0, 0.62), lamp: new Spring(0, 0.5), plots: new Spring(0, 0.26), cell: new Spring(0, 0.2) };
const glow = new Map(), pins = new Map();                  // 종류마다 밝힌 정도, 칸을 더할 자리마다의 + 표시
let model, stage, house, orbit, labels, ui, rig, W = 0, H = 0, free = [0, 0, 1, 1], names = [0, 0, 1, 1], wide = true, dirty = true, raf = 0, last = 0, scale = 1, cost = 16, eased = 0, hoverAt = null, hot = null, lit = null, noted = 0;

// ── 지금 ──────────────────────────────────────────────────────
const aim = () => S.glide?.to ?? S.scrub ?? S.t;
const stepAt = (t) => { const i = kit.steps.findIndex((s) => t < s.at[1]); return i < 0 ? kit.steps.length - 1 : i; };
const lampOn = () => S.lampBy ?? (S.mode === 'build' && Math.min(S.t, S.glide?.to ?? END) >= LAMP);      // 처음으로 되감는 동안에는 켜지 않는다
const shot = () => ({
  bits: S.bits, style: S.style, many: count(S.bits), corner: (house?.plan.slopes.valleys.length ?? 1) > 0, closed: house ? house.plan.slopes.ends.length === 0 : false, kinds: house?.kinds, look: S.look, mode: S.mode, step: stepAt(aim()), ended: aim() >= END - 0.02, apart: S.apart, bare: S.apart && !S.play && !S.glide && S.t <= BARE + 0.05,
  playing: S.play !== 0 || !!S.glide?.then, lamp: lampOn(), moved: orbit?.moved ?? false, sel: S.sel, hover: S.hover, lattice: S.lat.id, spread: S.spread, touched: S.touched, added: S.added, picked: S.picked, opening: !!S.opening, note: S.note, undo: S.past.length > 0, t: S.t, dragging: S.scrub !== null,
});

// ── 할 수 있는 일 ─────────────────────────────────────────────────
function glideTo(to, then = null) {
  if (calm.matches) { S.t = to; S.glide = null; then?.(); return; } S.glide = { from: S.t, to, u: 0, then, time: clamp(0.3 + Math.abs(to - S.t) * 0.04, 0.35, 1.2) };
}
/** 다 지은 집으로 돌아온다 */
function whole(look) { if (S.mode === 'build') S.lampBy = lampOn(); S.opening = null; S.mode = 'house'; S.look = look; S.play = 0; S.scrub = null; S.apart = false; S.sel = null; S.cell = null; S.glide = null; if (S.t < END) glideTo(END); orbit?.home(); changed(); }
function build() { S.opening = null; S.mode = 'build'; S.look = null; S.sel = null; S.cell = null; S.scrub = null; S.play = 0; S.glide = null; orbit?.home(); }
function note(text) { S.note = text; clearTimeout(noted); ui.say(text); noted = setTimeout(() => { S.note = null; ui.update(shot()); }, 4200); }

/** 집의 모양을 바꾼다. by: 새 모양이 판 위에서 옮겨 그려진 만큼, keep: 되돌릴 수 있게 적어 둘지 */
function change(bits, style, by = align(S.bits, bits), keep = true) {
  if (keep) { S.past.push([S.bits, S.style, by]); if (S.past.length > UNDO) S.past.shift(); }
  S.bits = bits; S.style = style; S.cell = null; S.opening = null; hot = null; if (house) { house.set(bits, style, { by, snap: calm.matches }); pinned(by); if (S.sel && !house.kinds.split(',').includes(S.sel)) S.sel = null; } keepAddress(); changed();
}
/** 할 수 없는 까닭을 알린다 */
function refuse(text) { note(text); changed(); }
const act = {
  add(c, r) {
    if (has(S.bits, c, r)) return; if (count(S.bits) >= MAX) return refuse(`최대 ${MAX}칸까지 지을 수 있어요. 한 칸을 빼면 다른 자리에 더할 수 있어요.`); if (!canAdd(S.bits, c, r)) return refuse('집에 맞닿은 자리에만 더할 수 있어요.');
    const next = S.bits | bit(c, r), by = nudge(next), n = count(next); S.added = true; change(shift(next, ...by), S.style, by); if (n === MAX) refuse(`${MAX}칸을 다 채웠어요.`); else ui.say(`칸을 더했어요. 모두 ${n}칸이에요.`); buzz(8);
  },
  remove(c, r) {
    if (count(S.bits) === 1) return refuse('한 칸은 남겨 두어야 해요.'); if (!canRemove(S.bits, c, r)) return refuse('이 칸을 빼면 집이 둘로 나뉘어요. 끝에 있는 칸부터 빼 주세요.');
    const next = S.bits & ~bit(c, r), by = nudge(next); S.picked = true; change(shift(next, ...by), S.style, by); ui.say(`칸을 뺐어요. 모두 ${count(next)}칸이에요.`); buzz(8);
  },
  cell(c, r) { if (has(S.bits, c, r)) act.remove(c, r); else act.add(c, r); },
  /** 고른 칸을 뺀다 */
  drop() { if (S.cell) act.remove(...S.cell); },
  shape(id) { const { bits, name } = shapes.find((s) => s.id === id); if (!alike(bits, S.bits) || S.opening) change(bits, S.style, undefined, !S.opening); ui.say(`${name}, ${count(bits)}칸`); },
  style(id) { if (id !== S.style) change(S.bits, id, [0, 0]); ui.say(kit.roofs.find((r) => r.id === id).name); },
  undo() { const p = S.past.pop(); if (!p) return; change(p[0], p[1], [-p[2][0], -p[2][1]], false); ui.say(`되돌렸어요. ${count(p[0])}칸이에요.`); },

  edit() { whole(S.look === 'edit' && S.mode === 'house' ? null : 'edit'); },
  explode() { whole(S.look === 'explode' ? 'edit' : 'explode'); },
  roof() { whole(S.look === 'open' ? 'edit' : 'open'); },
  spread(v) { S.spread = v; changed(); },
  lamp() { S.lampBy = !lampOn(); S.opening = null; changed(); ui.say(S.lampBy ? '불을 켰어요' : '불을 껐어요'); },
  home() { orbit?.home(); changed(); },
  select(kind) { S.sel = S.sel === kind ? null : kind; S.spot = null; changed(); },
  lattice(id) {
    if (id === S.lat.id) return; const L = S.lat; Object.assign(L, { id, from: L.mix < 0.5 ? L.from : L.to, to: id, mix: 0, u: 0 }); if (calm.matches || !stage) Object.assign(L, { from: id, show: id, mix: 1, grow: 1, u: 1 });
    keepAddress(); changed(); const l = kit.lattices.find((x) => x.id === id); ui.say(`${l.name}, ${l.theme}`);
  },

  /** n번째 단계를 처음부터 보여 주고 끝에서 멈춘다 */
  step(n) {
    if (n < 0 || n >= kit.steps.length) return; const [a, b] = kit.steps[n].at, stop = n === kit.steps.length - 1 ? b : b - 0.01; build(); S.apart = false; S.lampBy = null;
    if (calm.matches) S.t = stop; else glideTo(a + 0.001, () => { S.play = 1; S.until = stop; }); changed();
  },
  move(d) { act.step(clamp(stepAt(aim()) + d, 0, kit.steps.length - 1)); },
  prev() { act.move(-1); },
  next() { act.move(1); },
  /** 처음부터 짓는다. 기둥만 남은 집이면 거기서부터 */
  start() { act.play(S.mode === 'build' && S.t <= BARE + 0.05 ? S.t : 0); },
  /** from부터 끝까지 짓는다 */
  play(from) { build(); S.apart = false; S.lampBy = null; const go = () => { S.play = 1; S.until = END; if (calm.matches) { S.t = END; S.play = 0; } }; if (Math.abs(from - S.t) > 0.01) glideTo(from, go); else go(); changed(); },
  /** 차례대로 분해한다 */
  apart() { const lit = lampOn(); build(); S.apart = true; S.lampBy = lit ? null : false; if (S.t <= BARE + 0.05) S.t = END; S.play = -BACK; S.until = BARE; if (calm.matches) { S.t = BARE; S.play = 0; } changed(); },
  toggle() {
    if (S.glide?.then) { S.glide.then = null; return changed(); } if (S.play) { S.play = 0; return changed(); }
    if (S.apart && S.mode === 'build' && S.t > BARE + 0.05) { S.play = -BACK; S.until = BARE; return changed(); }
    act.play(S.mode === 'house' || S.look || S.t >= END - 0.02 ? 0 : S.t);
  },
  scrub(t) { if (S.mode !== 'build') { const lamp = lampOn(); build(); S.lampBy = lamp; } S.opening = null; S.apart = false; S.glide = null; S.play = 0; S.held = true; S.scrub = clamp(t, 0, END); changed(); },
  release() { S.held = false; wake(); },
};
function changed() { ui.update(shot()); wake(); }
const buzz = (ms) => { if (!calm.matches) navigator.vibrate?.(ms); };

/** 주소 끝에 지금 집을 적어 둔다. #house=…&roof=…&lattice=… */
function keepAddress() {
  const q = new URLSearchParams({ house: encode(S.bits), roof: S.style, lattice: S.lat.id }); try { history.replaceState(null, '', `#${q}`); } catch { /* 주소를 바꿀 수 없는 곳(미리보기 틀)에서는 건너뛴다 */ }
}
/** 주소에 적힌 집을 짓는다. look=explode|open, step=1~8, lamp=1도 받는다 */
function fromHash() {
  const q = new URLSearchParams(location.hash.slice(1)), bits = decode(q.get('house')), roof = q.get('roof'), l = q.get('lattice'), look = q.get('look'), n = +q.get('step');
  if (bits) S.bits = bits; if (kit.roofs.some((r) => r.id === roof)) S.style = roof; if (kit.lattices.some((x) => x.id === l)) Object.assign(S.lat, { id: l, from: l, to: l, show: l });
  if (look === 'explode') S.look = 'explode'; else if (look === 'open') S.look = 'open'; else if (n >= 1 && n <= kit.steps.length) { S.mode = 'build'; S.look = null; S.t = kit.steps[n - 1].at[1] - (n < kit.steps.length ? 0.01 : 0); } if (q.get('lamp') === '1') S.lampBy = true;
  return !!bits || !!look || n > 0 || q.has('lamp') || q.has('still');
}

// ── 화면 크기와 빈 자리 ─────────────────────────────────────────────
function layout() {
  const r = $('stage').getBoundingClientRect(), at = (id) => $(id).getBoundingClientRect(); W = Math.round(r.width); H = Math.round(r.height); wide = getComputedStyle($('stage')).position === 'absolute'; const tools = at('tools'), tell = getComputedStyle($('tell'));
  free = wide ? [at('panel').right - r.left + 8, 26, tools.left - r.left - 8, H - parseFloat(tell.bottom) - parseFloat(tell.minHeight) - 10] : [14, 48, W - 14, tools.top - r.top - 8]; labels.measure(); shelf();
}
/** 이름표가 설 수 있는 자리. 안내 글이 여러 줄이면 그만큼 비켜 선다 */
function shelf() { const r = $('stage').getBoundingClientRect(), t = $('tell').getBoundingClientRect(); names = [free[0] + 4, wide ? free[1] - 6 : Math.max(free[1] - 6, t.bottom - r.top), free[2] - 4, wide ? Math.min(free[3] + 6, t.top - r.top - 4) : free[3] + 6]; }
const roomy = () => free[2] - free[0] > 520;
/** 이름표가 설 자리를 뺀, 집이 들어갈 자리 */
function room(look) { const side = look === 'explode' ? (roomy() ? 118 : 62) : look === 'open' ? (roomy() ? 96 : 60) : S.mode === 'build' && roomy() ? 90 : roomy() ? 24 : 4, pad = look === 'explode' ? 10 : 14; return [free[0] + side, free[1] + pad, free[2] - side, free[3] - pad]; }

// ── 카메라 ─────────────────────────────────────────────────────
let turn = [0, 0], seen = basis(0, 0);                    // 손을 뗀 때까지 돌려 놓은 만큼, 그때 카메라의 방향
/** 지금 집에 이어 붙일 자리들. 다 지은 모습의 기둥 줄로 잰 가운데와 너비의 반 */
const sites = (at) => spots(S.bits).map(([c, r]) => { const q = rect(at, c, r); return { key: `${c},${r}`, c, r, x: (q[0] + q[1]) / 2, y: (q[2] + q[3]) / 2, hx: (q[1] - q[0]) / 2, hy: (q[3] - q[2]) / 2 }; });
function goal() {
  const G = kit.view, put = (v, points, look) => ({ ...fit(points, v.az + turn[0], clamp(v.el + turn[1], 2, 87), W, H, room(look)), az: v.az, el: v.el });
  if (S.look === 'explode') return blend(put(G.explode, house.points(0), 'explode'), put(G.explode, house.points(1), 'explode'), S.spread);
  if (S.look === 'open') return put(G.open, house.points(0, 1), 'open');
  if (S.mode === 'build') return put(kit.steps[stepAt(aim())].view, house.points());
  if (S.look !== 'edit') return put(G.house, house.points());
  return put(G.edit, [...house.points(), ...sites(house.at).flatMap((s) => [[s.x - 15, s.y, 0], [s.x + 15, s.y, 0], [s.x, s.y - 15, 0], [s.x, s.y + 15, 0], [s.x, s.y, 112]])]);
}

// ── 칸을 더할 자리 ────────────────────────────────────────────────
/** 집 모양이 바뀌면 + 표시를 다시 맞춘다. 그대로 있는 자리의 것은 남긴다 */
function pinned(by = [0, 0]) {
  const old = new Map([...pins.values()].map((p) => [`${p.c + by[0]},${p.r + by[1]}`, p])); pins.clear();
  for (const s of sites(house.at)) { const p = old.get(s.key); old.delete(s.key); pins.set(s.key, p ? Object.assign(p, { c: s.c, r: s.r }) : { c: s.c, r: s.r, v: -0.5, z: null, el: $('pins').appendChild(document.createElement('i')) }); }
  for (const p of old.values()) p.el.remove();
}
/** 집에 가리지 않고 보이는 가장 낮은 높이. walls: 집을 어림잡은 상자들 [왼, 오른, 앞, 뒤, 아래, 위] */
function clear(x, y, eye, walls) {
  const hits = (b, z) => { let lo = 0, hi = 1; [x, y, z].forEach((p, k) => { const d = eye[k] - p || 1e-9, u = (b[k * 2] - p) / d, v = (b[k * 2 + 1] - p) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }); return lo < hi; };
  let z = 0; while (z < 168 && walls.some((b) => hits(b, z))) z += 8; return z;
}
/** + 표시를 화면에 놓는다. 아직 움직이고 있으면 true */
function pin(dt) {
  const show = V.plots.v, at = house.lines; let on = false; $('pins').style.visibility = show > 0.01 ? '' : 'hidden'; if (show <= 0.01) return false;
  const box = ([a, b, c, d], e, z0, z1) => [a - e, b + e, c - e, d + e, z0, z1], walls = house.yards(at).flatMap((q) => [box(q, 21, 0, 89), box(q, 4, 89, 112)]), size = clamp(0.86 / orbit.mm, 0.72, 1);      // 기단과 처마까지, 지붕 위쪽. 집이 작게 보이면 표시도 줄인다
  for (const [key, p] of pins) {
    const q = rect(at, p.c, p.r), x = (q[0] + q[1]) / 2, y = (q[2] + q[3]) / 2, to = clear(x, y, stage.cam.eye, walls);
    if (p.z === null || calm.matches) p.z = to; else if (Math.abs(to - p.z) > 0.4) { p.z += (to - p.z) * (1 - Math.exp(-dt * 12)); on = true; } else p.z = to;
    [p.x, p.y] = stage.project([x, y, p.z]); const a = show * smooth(p.v); p.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${((0.6 + 0.4 * a) * size).toFixed(3)})`; p.el.style.opacity = a.toFixed(3); p.el.classList.toggle('hot', hot === key);
  }
  return on;
}
/** 화면의 이 자리에서 칸을 더할 곳: + 표시 가까이, 아니면 바닥의 네모 */
function siteAt(x, y, item) {
  if (S.look !== 'edit' || S.opening || S.glide) return null; let best = null, near = PIN; for (const [key, p] of pins) { const d = p.v > 0 ? Math.hypot(p.x - x, p.y - y) : 1e9; if (d < near) { near = d; best = key; } } if (best || item) return best;
  const g = stage.floorAt(x, y), at = house.lines; if (g) for (const [key, p] of pins) { const q = rect(at, p.c, p.r); if (g[0] > q[0] && g[0] < q[1] && g[1] > q[2] && g[1] < q[3]) return key; } return null;
}

// ── 이름표 ─────────────────────────────────────────────────────
let listed = '', posed = { key: '', stamp: 0 };
/** 한 종류를 대신해 짚어 줄 부재. 카메라 쪽으로 난 것 가운데 side(-1 왼쪽, 1 오른쪽)로 가장 치우친 것 */
function stand(kind, side) {
  let best = null, most = -1e9; for (const i of posed.items) {
    if (i.kind !== kind || i.alpha < 0.6 || i.mesh === 'cable' || i.mesh === 'switch') continue;
    const away = i.out && i.out[0] * seen.z[0] + i.out[1] * seen.z[1] < 0, v = vec.dot(i.c, seen.x) * side + vec.dot(i.c, seen.z) * 0.5 - (away ? 400 : 0); if (v > most) { most = v; best = i; }
  } return best;
}
function name() {
  const out = [], add = (id, side) => {
    if (out.some((o) => o.kind === id)) return; const i = (id === S.sel && posed.by.get(S.spot)) || stand(id, side); if (!i) return;
    out.push({ key: `s.${id}.${i.key}`, type: 'side', text: ui.kind[id].name, kind: id, at: () => (id === 'base' ? corner() : posed.by.get(i.key)?.c ?? i.c) });
  }, all = (ids) => ids.forEach((id, n) => add(id, n % 2 ? 1 : -1));
  if (S.glide || S.opening || posed.busy) { /* 바뀌는 동안은 비운다 */ } else if (S.look === 'explode') { if (V.ex.v > 0.3) all(kit.kinds.map((k) => k.id)); } else if (S.look === 'open') { if (V.open.v > 0.7) all(kit.open); } else if (S.mode === 'build' && roomy() && !S.play) all(kit.steps[stepAt(S.t)].uses);
  if (S.sel && !S.glide && S.look !== 'edit') add(S.sel, 1);
  const key = out.map((o) => o.key).join() + S.style; if (key !== listed) { listed = key; labels.show(out); } labels.mark(S.sel ?? S.hover);
}
/** 기단에서 카메라 쪽 모서리의 한 점 */
function corner() { let best = [0, 0, 9], far = -1e9; for (const q of posed.rooms) for (const [x, y] of [[q[0] - 25, q[2] - 23], [q[1] + 25, q[2] - 23], [q[0] - 25, q[3] + 23], [q[1] + 25, q[3] + 23]]) { const d = x * seen.z[0] + y * seen.z[1]; if (d > far) { far = d; best = [x, y, 9]; } } return best; }
function bounds() { const b = [1e9, 1e9, -1e9, -1e9]; for (const p of house.points(V.ex.v, V.open.v)) { const [x, y] = stage.project(p); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; }
/** 고른 칸 위에 놓는 '이 칸 빼기' */
function tag() {
  const el = $('drop'), c = S.look === 'edit' && S.cell; el.hidden = !c; if (!c) return; const q = rect(house.lines, ...c), [x, y] = stage.project([(q[0] + q[1]) / 2, (q[2] + q[3]) / 2, 128]), w = el.offsetWidth / 2;
  el.style.transform = `translate(${clamp(x, free[0] + w, free[2] - w).toFixed(1)}px, ${Math.max(y, free[1] + 30).toFixed(1)}px) translate(-50%, -100%)`;
}

// ── 시간 ───────────────────────────────────────────────────────
function advance(dt) {
  let on = false; const before = shotKey(), L = S.lat;
  if (S.opening) {                                       // 처음 한 번: 한 칸에서 시작해 칸이 하나씩 늘어난다
    const o = S.opening; o.u += dt; on = true; const n = Math.min(GROW.length, 1 + Math.floor(Math.max(0, o.u - 0.55) / 0.42)); if (n > o.n) { o.n = n; o.bits |= bit(...GROW[n - 1]); house.set(o.bits, S.style, { by: [0, 0] }); }
    if (o.u > 0.55 + 0.42 * GROW.length + 0.35) { S.opening = null; pinned(); ui.update(shot()); }
  } else if (house.bits !== S.bits) { house.set(S.bits, S.style); pinned(); on = true; }      // 처음 장면을 보다가 손을 댔을 때
  if (S.glide) { const g = S.glide; g.u = Math.min(1, g.u + dt / g.time); S.t = lerp(g.from, g.to, ease.inOut(g.u)); on = true; if (g.u >= 1) { S.t = g.to; S.glide = null; g.then?.(); dirty = true; ui.update(shot()); } }
  else if (S.scrub !== null) { const d = S.scrub - S.t; if (Math.abs(d) > 0.004) { S.t += d * (1 - Math.exp(-dt * 18)); on = true; } else { S.t = S.scrub; if (!S.held) S.scrub = null; } }
  else if (S.play) { S.t += dt * S.play; on = true; if (S.play > 0 ? S.t >= S.until : S.t <= S.until) { S.t = S.until; S.play = 0; ui.update(shot()); } }

  V.ex.to = S.look === 'explode' ? S.spread : 0; V.open.to = S.look === 'open' ? 1 : 0; V.lamp.to = lampOn() ? 1 : 0; V.plots.to = S.look === 'edit' && !S.glide && !S.opening && S.t >= DONE ? 1 : 0; V.cell.to = S.cell ? 1 : 0; if (S.cell) lit = String(S.cell);
  for (const s of Object.values(V)) { if (calm.matches && s.v !== s.to) { s.snap(); on = true; } if (s.step(dt)) on = true; }
  if (L.u < 1) { L.u = Math.min(1, L.u + dt / 0.95); L.mix = smooth(clamp((L.u - 0.12) / 0.6)); if (L.u < 0.4) L.grow = Math.min(L.grow, 1 - ease.inOut(L.u / 0.4)); else { L.show = L.to; L.grow = ease.out((L.u - 0.4) / 0.6); } if (L.u >= 1) Object.assign(L, { from: L.id, to: L.id, show: L.id, mix: 1, grow: 1 }); on = true; }
  for (const k of kit.kinds) { const to = S.sel === k.id ? 1 : S.hover === k.id ? 0.55 : 0, v = glow.get(k.id) ?? 0; if (v !== to) { const n = Math.abs(to - v) < 0.01 ? to : v + (to - v) * (1 - Math.exp(-dt * 13)); glow.set(k.id, n); on = true; } }
  if (V.plots.to) for (const p of pins.values()) if (p.v < 1) { p.v = calm.matches ? 1 : Math.min(1, p.v + dt / 0.24); on = true; }
  house.calm = calm.matches; if (house.step(dt)) on = true; if (orbit.step(dt, calm.matches)) on = true;
  if (!orbit.held) turn = [orbit.az, orbit.el]; const g = goal(); seen = basis(g.az + turn[0], clamp(g.el + turn[1], 2, 87)); rig.goal(g, calm.matches); if (rig.step(dt)) on = true; if (shotKey() !== before) ui.update(shot()); return on;
}
const shotKey = () => { const s = shot(); return `${s.step}.${s.ended}.${s.lamp}.${s.playing}.${s.moved}.${s.bare}`; };
let toned = -1;
function frame() {
  const n = V.lamp.v, L = S.lat, ex = V.ex.v, open = V.open.v, t = S.t, edit = S.look === 'edit'; if (toned !== n) { toned = n; tone(n); }
  const bright = (p) => (V.cell.v > 0 && String(p.home) === lit ? V.cell.v * 0.7 : edit ? 0 : glow.get(p.kind) ?? 0), key = [house.stamp, ex, open, t, V.cell.v, lit, edit, ...glow.values()].join();
  if (key !== posed.key) posed = { key, stamp: posed.stamp + 1, busy: !house.still, ...house.show({ ex, open, t, glow: bright }) };
  const at = house.lines, plots = V.plots.v > 0.01 ? [...pins].map(([k, p]) => { const q = rect(at, p.c, p.r); return { x: (q[0] + q[1]) / 2, y: (q[2] + q[3]) / 2, hx: (q[1] - q[0]) / 2 - 3, hy: (q[3] - q[2]) / 2 - 3, on: V.plots.v * smooth(p.v), hot: hot === k ? 1 : 0 }; }) : [];
  return {
    camera: rig.camera(orbit), ...posed, plots, lamp: n, ink: 0, page: mix(...TONE.paper, n).map((v) => v / 255), wash: mix([0.965, 0.953, 0.925], [0.16, 0.155, 0.145], n), pen: mix([0.18, 0.165, 0.145], [0.80, 0.75, 0.66], n),
    led: kit.one.led, lattice: { from: L.from, to: L.to, mix: L.mix, show: L.show, grow: L.grow }, air: ex, fine: count(S.bits) <= 3,
  };
}

// ── 그리기 ─────────────────────────────────────────────────────
let busy = false;
function tick(now) {
  raf = 0; if (!stage || stage.lost) return; const gap = now - last, dt = clamp(gap / 1000, 0.001, 0.05); last = now;
  const moving = advance(dt), live = moving || dirty; dirty = false;
  if (moving && gap < 300) { cost += (gap - cost) * 0.08; if (cost > 27 && scale > 0.5 && now - eased > 500) { scale = Math.max(0.5, scale * 0.84); eased = now; } }      // 느린 기기는 움직이는 동안만 덜 촘촘하게
  if (live || !stage.settled) {
    stage.resize(W, H, Math.min(window.devicePixelRatio || 1, 2) * (moving ? scale : 1)); stage.refine = cost > 60 ? 8 : cost > 30 ? 20 : 40; const f = frame(); orbit.mm = (2 * Math.tan(rad(f.camera.fov) / 2) * f.camera.dist) / H; stage.render(f, !live);
  }
  if (live) { ui.time(shot()); name(); tag(); }
  if (live || busy) { busy = labels.place({ project: (p) => stage.project(p), box: bounds(), area: names, dt, home: !orbit.moved }); if (pin(dt)) busy = true; }
  if (hoverAt && !moving) {
    const [x, y] = hoverAt, item = x === null ? null : stage.pick(x, y), site = x === null ? null : siteAt(x, y, item), k = !item || S.look === 'edit' ? null : item.kind; hoverAt = null; $('view').style.cursor = site || (item && S.mode !== 'build') ? 'pointer' : '';
    if (k !== S.hover || site !== hot) { S.hover = k; hot = site; ui.update(shot()); dirty = true; }
  }
  if (moving || dirty || busy || !stage.settled) raf = requestAnimationFrame(tick);
}
function wake() { dirty = true; if (!raf && stage) { if (performance.now() - last > 100) last = performance.now() - 16; raf = requestAnimationFrame(tick); } }

// ── 손과 자판 ────────────────────────────────────────────────────
/** 누른 부재가 딸린 칸. 기단처럼 한 덩어리인 것은 누른 자리의 칸을 찾는다 */
function bayAt(item, x, y) {
  if (item?.home) return has(S.bits, ...item.home) ? item.home : null; const g = item && stage.floorAt(x, y); if (!g) return null;
  let best = null, near = 30; for (const c of cells(S.bits)) { const q = rect(house.lines, ...c), d = Math.hypot(Math.max(q[0] - g[0], g[0] - q[1], 0), Math.max(q[2] - g[1], g[1] - q[3], 0)); if (d < near) { near = d; best = c; } } return best;
}
function tap(x, y) {
  const item = stage.pick(x, y), site = siteAt(x, y, item);
  if (site) { const p = pins.get(site); return act.add(p.c, p.r); }
  if (S.look === 'edit') { const c = bayAt(item, x, y); S.cell = c && String(c) !== String(S.cell) ? c : null; S.picked ||= !!S.cell; return changed(); }
  const k = item?.kind ?? null; S.sel = k === S.sel ? null : k; S.spot = item?.key ?? null; if (matchMedia('(hover: none)').matches) S.hover = null; changed();
}
function hands() {
  orbit = new Orbit($('view'), {
    change: wake, grab: () => { S.touched = true; ui.update(shot()); wake(); }, tap: (x, y) => { if (!S.opening && !S.glide) tap(x, y); }, take: () => false, pull() {}, drop() {},
    hover: (x, y) => { hoverAt = [x, y]; if (!raf) raf = requestAnimationFrame(tick); },
  });
  $('view').addEventListener('keydown', (e) => { const d = { ArrowLeft: [9, 0], ArrowRight: [-9, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); orbit.nudge(...d); } });
  window.addEventListener('keydown', (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, code = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : key, slide = ['radio', 'range'].includes(e.target.type), on = e.target.closest?.('button, a, input');
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && code === 'z') { e.preventDefault(); return act.undo(); } if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (key === 'ArrowRight' && !slide) act.move(1); else if (key === 'ArrowLeft' && !slide) act.move(-1); else if (key === ' ' && !on) act.toggle(); else if (key === 'Escape') { if (S.sel || S.cell) { S.sel = S.cell = null; changed(); } else if (S.look !== 'edit' || S.mode === 'build') { S.look = null; act.edit(); } else return; } else if ((key === 'Delete' || key === 'Backspace') && S.cell) act.drop();
    else if (code === 'a') act.edit(); else if (code === 'e') act.explode(); else if (code === 'r') act.roof(); else if (code === 'l') act.lamp(); else if (code === 'z') act.undo(); else if (key === '0') act.home(); else if (key === '+' || key === '=') orbit.zoomBy(0.18); else if (key === '-') orbit.zoomBy(-0.18); else if (/^[1-5]$/.test(key)) act.lattice(kit.lattices[key - 1].id); else return;
    e.preventDefault();
  });
}

// ── 시작 ───────────────────────────────────────────────────────
async function boot() {
  const asked = fromHash(); let wanted = [];
  const queue = new Proxy(act, { get: (o, k) => (...a) => { if (stage) return o[k](...a); if (!plain) wanted.push(() => o[k](...a)); } });      // 모형이 오기 전에 누른 것은 기억해 두었다가 한다
  ui = new KanUI(kit, queue); ui.update(shot()); const dir = 'models/hankan/', names = ['ao', 'led0', 'led1', 'lattice', 'grain']; let done = 0; const step = (v) => { ui.loading(++done, names.length + 1); return v; };
  const [m, ...im] = await Promise.all([loadModel(dir + kit.one.files.model).then(step), ...names.map((n) => loadImage(dir + kit.one.files[n]).then(step))]), images = Object.fromEntries(names.map((n, i) => [n, im[i]])); model = m; ui.thumbs(images.lattice);
  const s = new KanStage($('view'), model, images, kit.one); house = new House(model); rig = new Rig(0.62); labels = new Labels($('labels'), (k) => act.select(k)); s.onrestore = wake; hands();
  if (!asked && !calm.matches && !wanted.length) { S.opening = { u: 0, n: 1, bits: bit(...GROW[0]) }; house.set(S.opening.bits, S.style, { snap: true }); } else { house.set(S.bits, S.style, { snap: true }); }
  stage = s; pinned(); layout(); for (const run of wanted) run(); wanted = [];
  new ResizeObserver(() => { const w = W, h = H; layout(); if (w !== W || h !== H) rig.goal(goal(), true); wake(); }).observe($('stage')); new ResizeObserver(() => { layout(); wake(); }).observe($('dock')); new ResizeObserver(() => { shelf(); wake(); }).observe($('tell')); document.fonts?.ready.then(() => { labels.measure(); wake(); });
  window.addEventListener('hashchange', () => { if (fromHash()) { house.set(S.bits, S.style, { snap: true }); pinned(); changed(); } });
  ui.ready(); changed();
}
window.hanchaeKan = {
  act, state: S, values: V, shot, wake, pins, get stage() { return stage; }, get house() { return house; }, get orbit() { return orbit; }, get posed() { return posed; },
  /** 시험용: 시간을 sec초 직접 보내고, 멈춘 그림을 n장 겹쳐 그린다 */
  sim(sec, n = 1, each = 1 / 30) { cancelAnimationFrame(raf); raf = 0; for (let u = 0; u < sec; u += each) advance(each); for (const p of pins.values()) p.z = null; dirty = true; cost = 16; last = performance.now() - 16; tick(performance.now()); for (let i = 0; i < n && !stage.settled; i++) tick(performance.now()); },
};
boot().catch((e) => { console.error(e); document.body.classList.add('plain', 'ready'); if (!ui) return; plain = true; stage = null; ui.fail(); ui.update(shot()); });
