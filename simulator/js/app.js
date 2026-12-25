// 볕채 조립 시뮬레이터. 상태를 들고 시간을 보내며, 움직이는 동안에만 다시 그린다.

import { kits } from '../models/index.js';
import { loadModel, loadImage } from './model.js';
import { Stage } from './stage.js';
import { Director } from './timeline.js';
import { Orbit } from './orbit.js';
import { Labels } from './labels.js';
import { Rig, Spring, fit, tuck, blend, corners, basis } from './view.js';
import { UI } from './ui.js';
import { clamp, lerp, ease, mat, rad, smooth, vec } from './math.js';

const $ = (id) => document.getElementById(id), root = document.documentElement;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let plain = false;                                       // 3D를 열 수 없는 기기: 미리 찍어 둔 그림으로 단계를 넘긴다
const calm = { get matches() { return plain || motion.matches; } };
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const CODES = ['e', 'r', 'l', 'd'];
/** 지붕 자석: 붙은 채 버티는 거리(px)와 그동안 들리는 만큼, 툭 떨어진 직후의 높이, 이보다 가까우면 스스로 끌려가 붙는 높이 */
const MAGNET = { hold: 20, strain: 0.05, off: 0.16, pull: 0.2 };

/** 낮(불 끔)과 밤(불 켬)의 바탕과 글자색 */
const TONE = {
  paper: [[240, 237, 230], [29, 27, 24]], ink: [[20, 20, 18], [240, 237, 230]], soft: [[102, 98, 90], [184, 177, 164]], line: [[214, 208, 195], [60, 56, 49]], tint: [[229, 224, 213], [43, 40, 35]],
};

const S = {
  tab: kits[0].id, mode: 'intro', look: null, back: null, t: 0, play: false, until: 0, glide: null, scrub: null, lampBy: null, ink: false, sel: null, hover: null, spread: 1, touched: false, lift: null, pulled: false, clack: 1,
  lat: { id: 'wanja', from: 'wanja', to: 'wanja', show: 'wanja', mix: 1, grow: 1, u: 1 }, pulse: 1, opening: null,
};
const V = { ex: new Spring(0, 0.5), open: new Spring(0, 0.62), lamp: new Spring(0, 0.5), ink: new Spring(0, 0.4), ghost: new Spring(1, 0.3) };
const glow = new Map();
let kit, model, stage, director, orbit, labels, ui, rig, points = new Map(), tails = new Map(), kindOf = {}, W = 0, H = 0, free = [0, 0, 1, 1], wide = true, dirty = true, raf = 0, last = 0, scale = 1, cost = 16, eased = 0, hoverAt = null;

// ── 지금 ──────────────────────────────────────────────────────
const end = () => kit.steps.at(-1).at[1];
/** 화면이 설명할 시각. 미끄러지는 중이면 도착할 곳을 본다 */
const aim = () => S.glide?.to ?? S.scrub ?? S.t;
const stepAt = (t) => { const i = kit.steps.findIndex((s) => t < s.at[1]); return i < 0 ? kit.steps.length - 1 : i; };
const partAt = (s, t) => { if (!s.parts) return 0; const i = s.parts.findIndex((p) => t < p.at[1]); return i < 0 ? s.parts.length - 1 : i; };
const lampOn = () => S.lampBy ?? (S.mode === 'build' && S.t >= kit.lampAt);
const shot = () => { const t = aim(), n = stepAt(t); return { tab: S.tab, soon: S.tab === kit.id ? null : kits.find((k) => k.id === S.tab), mode: S.mode, look: S.look, step: n, part: partAt(kit.steps[n], t), ended: t >= end() - 0.02, playing: S.play || !!S.glide?.then, lamp: lampOn(), ink: S.ink, moved: !S.opening && (orbit?.moved ?? false), sel: S.sel, hover: S.hover, lattice: S.lat.id, spread: S.spread, touched: S.touched, pulled: S.pulled, lifting: !!S.lift, t: S.t, dragging: S.scrub !== null }; };

// ── 할 수 있는 일 ─────────────────────────────────────────────────
function glideTo(to, then = null, time = null) {
  const from = S.t; if (calm.matches) { S.t = to; S.glide = null; then?.(); return; }
  S.glide = { from, to, u: 0, then, time: time ?? clamp(0.3 + Math.abs(to - from) * 0.02, 0.35, 1.15) };
}
function leave() { S.look = null; S.back = null; S.sel = null; S.scrub = null; S.opening = null; S.lift = null; orbit?.home(); }
const act = {
  /** n단계를 처음부터 보여 주고 끝에서 멈춘다 */
  step(n) {
    if (n < 0 || n >= kit.steps.length) return; if (S.tab !== kit.id) act.tab(kit.id);
    const [a, b] = kit.steps[n].at, stop = n === kit.steps.length - 1 ? b : b - 0.01; S.mode = 'build'; leave(); S.lampBy = null; S.play = false;
    if (calm.matches) { S.t = stop; S.glide = null; } else glideTo(a + 0.001, () => { S.play = true; S.until = stop; });
    changed();
  },
  move(d) { act.step(S.mode === 'intro' ? 0 : clamp(stepAt(S.look && S.back ? S.back.t : aim()) + d, 0, kit.steps.length - 1)); },
  start() { act.step(0); },
  prev() { act.move(-1); },
  next() { act.move(1); },
  toggle() {
    if (S.glide?.then) { S.glide.then = null; return changed(); }                                     // 옮겨 가는 중이면 그 단계 첫머리에 닿아서 멈춘다
    if (S.play) { S.play = false; return changed(); }
    const at = S.look && S.back ? S.back.t : aim(), from = S.mode === 'intro' || at >= end() - 0.02 ? 0 : at; S.mode = 'build'; leave(); S.lampBy = null;
    const go = () => { S.play = true; S.until = end(); }; if (Math.abs(from - S.t) > 0.01) glideTo(from, go); else go(); changed();
  },
  scrub(t) { if (plain) return act.step(stepAt(t)); S.mode = 'build'; if (S.look) leave(); S.glide = null; S.play = false; S.lampBy = null; S.opening = null; S.free = false; S.scrub = Math.min(t, end()); changed(); },
  release() { S.free = true; wake(); },
  look(name) {
    if (S.tab !== kit.id) act.tab(kit.id); S.opening = null; S.play = false; S.scrub = null; S.lift = null;
    if (S.look === name || !name) { const b = S.back; S.look = null; S.back = null; S.sel = null; S.glide = null; if (b && b.t < kit.done) glideTo(b.t); } else { if (!S.look) { S.back = { t: aim() }; } S.glide = null; S.look = name; S.sel = null; if (S.t < kit.done) glideTo(kit.done); }
    orbit?.home(); changed();
  },
  explode() { act.look('explode'); },
  roof() { act.look('open'); },
  spread(v) { S.spread = v; changed(); },
  lamp() {
    if (S.mode === 'build' && !S.look && stepAt(aim()) < kit.kinds.find((k) => k.ids.includes(kit.anchor)).step) return act.step(kit.steps.length - 1);   // 아직 기단이 없으면 점등 단계로
    S.lampBy = !lampOn(); S.pulse = 0; S.opening = null; changed(); $('say').textContent = S.lampBy ? '불을 켰어요' : '불을 껐어요';
  },
  ink() { S.ink = !S.ink; S.opening = null; changed(); },
  home() { orbit?.home(); changed(); },
  lattice(id) {
    if (id === S.lat.id) return; const L = S.lat; Object.assign(L, { id, from: L.mix < 0.5 ? L.from : L.to, to: id, mix: 0, u: 0 });
    if (calm.matches || !stage || !['window_f', 'window_b'].some((w) => director.byId[w].alpha > 0.02)) Object.assign(L, { from: id, show: id, mix: 1, grow: 1, u: 1 });
    changed(); const l = kit.lattices.find((x) => x.id === id); $('say').textContent = `${l.name}, ${l.theme}`;
  },
  select(kind) { S.sel = S.sel === kind ? null : kind; changed(); },
  tab(id) {
    if (id !== kit.id && kits.find((k) => k.id === id).load) { location.hash = `kit=${id}`; return location.reload(); }      // 다른 집은 새로 불러온다
    S.tab = id; if (id !== kit.id) { S.play = false; S.glide = null; S.sel = null; S.lift = null; } changed();
  },
};
function changed() { ui.update(shot()); if (plain) picture(); wake(); }
function picture() {
  const s = shot(), lit = s.lamp && !s.look, src = `${kit.pictures}${s.look ?? (s.mode === 'intro' ? 'still' : lit ? 'lit' : s.step)}.webp`, img = $('still');
  if (img.getAttribute('src') !== src) { img.src = src; img.alt = s.look || s.mode === 'intro' ? kit.title : `${kit.steps[s.step].title}까지 마친 모습`; } tone(lit ? 1 : 0); ui.time(s);
}

// ── 화면 크기와 빈 자리 ─────────────────────────────────────────────
function layout() {
  const r = $('stage').getBoundingClientRect(), at = (id) => $(id).getBoundingClientRect(); W = Math.round(r.width); H = Math.round(r.height);
  wide = getComputedStyle($('stage')).position === 'absolute'; const tools = at('tools');
  free = wide ? [at('panel').right - r.left + 8, 26, tools.left - r.left - 8, at('tell').top - r.top - 10] : [14, 48, W - 14, tools.top - r.top - 8];
  labels.measure();
}
const roomy = () => free[2] - free[0] > 520;
/** 이름표가 설 자리를 뺀, 모형이 들어갈 자리 */
function room(look) {
  const side = look === 'explode' ? (roomy() ? 118 : 66) : look === 'open' ? (roomy() ? 96 : 60) : S.mode === 'build' && roomy() && stepAt(aim()) > 0 ? 84 : roomy() ? 26 : 4;
  const pad = look ? 12 : S.mode === 'build' && stepAt(aim()) === 0 && roomy() ? 24 : 14; return [free[0] + side, free[1] + pad, free[2] - side, free[3] - pad];
}

// ── 카메라 ─────────────────────────────────────────────────────
const viewAt = (t) => { const s = kit.steps[stepAt(t)]; return s.parts ? s.parts[partAt(s, t)].view : s.then && t >= s.then[0] ? s.then[1] : s.view; };
function pointsOf(view, ex = view.explode ?? 0) {
  const seen = points.get(view) ?? points.set(view, {}).get(view); if (seen[ex]) return seen[ex]; const out = (seen[ex] = []);
  for (const t of view.at) for (const p of director.evaluate(t, { explode: ex, open: view.open ?? 0, press: 0 })) {
    if (p.alpha < 0.5 || (view.ids && !view.ids.includes(p.id))) continue;
    const box = view.cable || !(p.id in kit.body) ? model.parts[p.id] : kit.body[p.id]; if (box) corners(box, p.m, out);
  }
  return out;
}
/** 전선 끝이 놓이는 자리들 (기단이 보이는 때만) */
function tailOf(view) {
  if (!tails.has(view)) tails.set(view, !kit.cable ? [] : view.at.flatMap((t) => { const p = director.evaluate(t, { explode: 0, open: 0, press: 0 }).find((q) => q.id === kit.cable.part); return p.alpha > 0.5 ? kit.cable.end.map((c) => mat.point(p.m, c)) : []; }));
  return tails.get(view);
}
function goal() {
  const put = (v, ex, look = S.look) => { const r = room(look), body = pointsOf(v, ex), c = fit(body, v.az, v.el, W, H, r); return wide || look || v.cable ? c : tuck(c, body, tailOf(v), W, H, r); };
  if (S.opening) return blend(put(kit.hero), { ...put(kit.exploded, 1), az: kit.hero.az, el: kit.hero.el }, V.ex.v);
  if (S.look === 'explode') return blend(put(kit.exploded, 0), put(kit.exploded, 1), S.spread);
  if (S.lift) return blend(put(S.look || S.mode === 'intro' ? kit.hero : viewAt(aim()), undefined, null), put(kit.open.view, undefined, 'open'), smooth(V.open.v));   // 지붕을 드는 만큼 위로 올라가 안을 들여다본다
  return put(S.look === 'open' ? kit.open.view : S.mode === 'intro' ? kit.hero : viewAt(aim()));
}

// ── 이름표 ─────────────────────────────────────────────────────
const spot = (id, a) => () => { const p = director.byId[id]; return mat.point(p.m, a ?? p.center); };
/** 부재 위의 한 점이 화면에서 놓이는 자리 (너비 없는 상자) */
const dotBox = (id, a) => () => { const [x, y] = stage.project(spot(id, a)()); return [x, y, x, y]; };
/** 부재들이 화면에서 차지하는 상자 */
function screenBox(ids, cable = false) {
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const id of ids) { const p = director.byId[id], box = id in kit.body && !cable ? kit.body[id] : model.parts[id]; if (!box || p.alpha < 0.3) continue; for (const c of corners(box, p.m)) { const [x, y] = stage.project(c); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } }
  return b;
}
function nearest(k) { if (k.ids.length === 1 || k.anchor) return k.ids[0]; const z = basis(goalNow.az, goalNow.el).z; return [...k.ids].sort((a, b) => vec.dot(director.byId[b].world, z) - vec.dot(director.byId[a].world, z))[0]; }
let goalNow = { az: 0, el: 0 }, listed = '';
function name() {
  const out = [], side = (k, n = k.count) => { if (!out.some((o) => o.kind === k.id)) out.push({ key: `s.${k.id}`, type: 'side', text: k.name, count: n > 1 ? `${n}개` : '', kind: k.id, at: spot(nearest(k), k.anchor) }); };
  const by = director.byId, K = Object.fromEntries(kit.kinds.map((k) => [k.id, k])), shown = (k) => k.ids.some((id) => by[id].alpha > 0.6), near = roomy();
  if (S.tab !== kit.id || S.glide || S.opening) { /* 옮겨 가는 동안은 비운다 */ } else if (S.look === 'explode') { if (V.ex.v > 0.3) kit.kinds.forEach((k) => side(k)); } else if (S.look === 'open') { if (V.open.v > 0.6) for (const [text, id, a, s] of kit.open.labels) out.push({ key: `o.${text}`, type: 'side', text, kind: kindOf[id], side: s, at: spot(id, a) }); } else if (S.mode === 'build' && near) {
    const n = stepAt(S.t), s = kit.steps[n], cut = s.parts?.[partAt(s, S.t)];
    if (n === 0) { if (S.t > 0.02) for (const k of kit.kinds) if (shown(k)) out.push({ key: `u.${k.id}`, type: 'under', text: k.name, count: `${k.count}개`, kind: k.id, box: k.named ? dotBox(k.ids[0], k.named) : () => screenBox(k.ids) }); } else if (n === kit.steps.length - 1) { if (S.t < s.then[0]) for (const [text, id, a] of kit.plugLabels) out.push({ key: `p.${text}`, type: 'side', text, at: spot(id, a) }); } else {
      if (n === kit.marks.step && S.t > kit.marks.from) K[kit.marks.kind].ids.forEach((id, i) => out.push({ key: `n.${id}`, type: 'top', text: kit.marks.text[i], box: dotBox(id, [by[id].center[0], by[id].center[1], model.parts[id].max[2]]) }));
      for (const [id, c] of s.uses) if (shown(K[id]) && (!cut || cut.uses.includes(id))) side(K[id], c);
    }
  }
  if (S.sel && S.tab === kit.id && !S.glide && !out.some((o) => o.kind === S.sel) && shown(K[S.sel])) side(K[S.sel]);
  const key = out.map((o) => o.key).join(); if (key !== listed) { listed = key; labels.show(out); } labels.mark(S.sel ?? S.hover);
}

// ── 시간 ───────────────────────────────────────────────────────
function advance(dt) {
  let on = false; const before = shotKey();
  if (S.glide) { const g = S.glide; g.u = Math.min(1, g.u + dt / g.time); S.t = lerp(g.from, g.to, g.u < 0.5 ? 2 * g.u * g.u : 1 - 2 * (1 - g.u) ** 2); on = true; if (g.u >= 1) { S.t = g.to; S.glide = null; g.then?.(); dirty = true; ui.update(shot()); } }
  else if (S.scrub !== null) { const d = S.scrub - S.t; if (Math.abs(d) > 0.004) { S.t += d * (1 - Math.exp(-dt * 18)); on = true; } else { S.t = S.scrub; if (S.free) S.scrub = null; } }
  else if (S.play) { const n = stepAt(S.t); S.t += dt; on = true; if (S.t >= S.until) { S.t = S.until; S.play = false; ui.update(shot()); } else if (stepAt(S.t) !== n && !orbit.held) orbit.home(); }

  if (S.opening) {                                       // 처음 한 번: 펼친 도면이 모여 집이 된다
    const o = S.opening; o.u += dt; const a = clamp((o.u - 0.35) / 2.1), b = clamp((o.u - 1.75) / 1.25);
    V.ex.snap(0.72 * (1 - ease.inOut(a))); V.ink.snap(1 - smooth(b)); if (!orbit.held) orbit.az = -46 * (1 - ease.out(clamp(o.u / 3))); on = true;
    if (o.u > 3.05) { S.opening = null; orbit.az = 0; dirty = true; }
  } else { V.ex.to = S.look === 'explode' ? S.spread : 0; V.ink.to = S.ink ? 1 : 0; }
  V.open.to = S.lift ? S.lift.o : S.look === 'open' ? 1 : 0; V.open.time = S.lift ? 0.1 : 0.62; V.lamp.to = lampOn() && S.tab === kit.id ? 1 : 0; V.ghost.to = S.tab === kit.id ? 1 : 0;
  if (S.clack < 1) { S.clack = Math.min(1, S.clack + dt / 0.2); on = true; }
  for (const s of Object.values(V)) { if (calm.matches && s.v !== s.to) { s.snap(); on = true; } if ((s === V.open && tug(dt)) || s.step(dt)) on = true; }

  const L = S.lat;
  if (L.u < 1) { L.u = Math.min(1, L.u + dt / 0.95); L.mix = smooth(clamp((L.u - 0.12) / 0.6)); if (L.u < 0.4) L.grow = Math.min(L.grow, 1 - ease.inOut(L.u / 0.4)); else { L.show = L.to; L.grow = ease.out((L.u - 0.4) / 0.6); } if (L.u >= 1) Object.assign(L, { from: L.id, to: L.id, show: L.id, mix: 1, grow: 1 }); on = true; }
  if (S.pulse < 1) { S.pulse = Math.min(1, S.pulse + dt / 0.34); on = true; }
  for (const k of kit.kinds) { const to = S.sel === k.id ? 1 : S.hover === k.id ? 0.55 : 0, v = glow.get(k.id) ?? 0; if (v !== to) { const n = Math.abs(to - v) < 0.01 ? to : v + (to - v) * (1 - Math.exp(-dt * 13)); glow.set(k.id, n); on = true; } }
  if (orbit.step(dt, calm.matches)) on = true;
  goalNow = goal(); rig.goal(goalNow, calm.matches || (S.opening && S.opening.u < 0.4)); if (rig.step(dt)) on = true;
  if (shotKey() !== before) ui.update(shot());
  return on;
}
/** 글이 바뀌어야 하는 때를 알아내는 열쇠 */
const shotKey = () => { const s = shot(); return `${s.step}.${s.part}.${s.ended}.${s.lamp}.${s.playing}.${s.moved}`; };

function tone(n) {
  const k = smooth((n - 0.45) / 0.1); for (const [name, [a, b]] of Object.entries(TONE)) root.style.setProperty(`--${name}`, `rgb(${mix(a, b, name === 'paper' || name === 'tint' || name === 'line' ? n : k).map((v) => v.toFixed(1)).join(' ')})`);
  root.style.colorScheme = n > 0.5 ? 'dark' : 'light'; root.dataset.lamp = n > 0.5 ? 'on' : 'off'; root.classList.toggle('turning', n > 0 && n < 1);
}
let toned = -1;
function frame() {
  const n = V.lamp.v, auto = S.mode === 'build' && !S.look ? clamp(1 - Math.abs(S.t - kit.lampAt + 0.05) / 0.28) : 0, L = S.lat;
  const parts = director.evaluate(S.t, { explode: V.ex.v, open: V.open.v + (S.clack < 1 ? 0.06 * Math.sin(Math.PI * S.clack) * (1 - S.clack) : 0), press: Math.max(smooth(auto), Math.sin(Math.PI * S.pulse)) }), by = director.byId;
  for (const p of parts) { p.glow = glow.get(kindOf[p.id]) ?? 0; p.alpha *= V.ghost.v; }
  if (toned !== n) { toned = n; tone(n); }
  return {
    camera: rig.camera(orbit), parts, lamp: n, ink: V.ink.v, page: mix(...TONE.paper, n).map((v) => v / 255), wash: mix([0.965, 0.953, 0.925], [0.16, 0.155, 0.145], n), pen: mix([0.18, 0.165, 0.145], [0.80, 0.75, 0.66], n),
    base: by.base.alpha, led: kit.led, roof: by.roof.seat * by.roof.alpha, house: by.window_f.seat * by.window_f.alpha, lattice: { from: L.from, to: L.to, mix: L.mix, show: L.show, grow: L.grow }, air: V.ex.v,
  };
}

// ── 그리기 ─────────────────────────────────────────────────────
function tick(now) {
  raf = 0; if (!stage || stage.lost) return; const gap = now - last, dt = clamp(gap / 1000, 0.001, 0.05); last = now;
  const moving = advance(dt), live = moving || dirty, rest = () => stage.settled || V.ink.v > 0; dirty = false;
  if (moving && gap < 300) { cost += (gap - cost) * 0.08; if (cost > 27 && scale > 0.5 && now - eased > 500) { scale = Math.max(0.5, scale * 0.84); eased = now; } }   // 느린 기기는 움직이는 동안만 덜 촘촘하게
  if (live || !rest()) {
    stage.resize(W, H, Math.min(window.devicePixelRatio || 1, 2) * (moving ? scale : 1)); stage.refine = cost > 60 ? 8 : cost > 30 ? 20 : 40;
    drawn = frame(); orbit.mm = (2 * Math.tan(rad(drawn.camera.fov) / 2) * drawn.camera.dist) / H; stage.render(drawn, !live);
  }
  if (live) { ui.time(shot()); name(); }
  if (live || busy) busy = labels.place({ project: (p) => stage.project(p), box: screenBox(model.order, S.mode === 'build' && !S.look && S.t >= kit.done), area: [free[0] + 4, free[1] - 6, free[2] - 4, free[3] + 6], dt, home: !orbit.moved });
  if (hoverAt && !moving) {
    const id = hoverAt[0] === null ? null : stage.pick(...hoverAt, drawn.parts), k = id ? kindOf[id] : null; hoverAt = null;
    if (k !== S.hover) { S.hover = k; $('view').style.cursor = k ? 'pointer' : ''; ui.update(shot()); dirty = true; }
  }
  if (moving || dirty || busy || !rest()) raf = requestAnimationFrame(tick);
}
let busy = false, drawn = null;
function wake() { dirty = true; if (!raf && stage) { if (performance.now() - last > 100) last = performance.now() - 16; raf = requestAnimationFrame(tick); } }

// ── 손으로 지붕 들기 ───────────────────────────────────────────────
// 다 지은 집의 지붕을 잡아 위로 끌면 들리고, 열린 지붕을 잡아 아래로 끌면 닫힌다. 그 밖의 끌기는 모두 돌리기다.
// 자석(kit.open.magnet)이면 처음에는 붙은 채 버티다가 툭 떨어지고, 가까이 오면 스스로 빨라지며 착 붙는다.
const buzz = (ms) => { if (!calm.matches) navigator.vibrate?.(ms); };
function take(x, y, dx, dy) {
  const shut = S.look !== 'open', along = shut ? -dy : dy;                                             // 지금 움직일 수 있는 쪽으로 끈 만큼
  if (S.tab !== kit.id || S.look === 'explode' || S.glide || S.play || S.t < kit.done || V.ex.v > 0.05 || along < Math.abs(dx) * 1.2) return false;
  if (!kit.open.parts.includes(stage.pick(x, y, director.parts))) return false; S.lift = { shut, o: V.open.v, off: !shut || !kit.open.magnet }; ui.update(shot()); return true;
}
function pull(dy) {
  const L = S.lift, M = MAGNET, reach = clamp(H * 0.34, 110, 230); if (!L) return; const along = L.shut ? -dy : dy;
  if (!L.off && along < M.hold) L.o = (M.strain * Math.max(0, along)) / M.hold;
  else { if (!L.off) { L.off = true; buzz(8); } L.o = clamp(!L.shut ? 1 - along / reach : kit.open.magnet ? M.off + (along - M.hold) / reach : along / reach); if (kit.open.magnet && L.o < (L.shut ? 0.1 : M.pull)) return drop(); }
  wake();
}
function drop() {
  const L = S.lift; S.lift = null; if (!L) return; const open = L.o > (L.shut ? 0.32 : 0.68); if (open !== L.shut) return changed();     // 조금만 움직였으면 제자리로
  S.pulled = true; act.look('open');
}
/** 닫히던 지붕이 자석에 끌려가 붙는 마지막 토막. 여기서 움직였으면 true */
function tug(dt) {
  const o = V.open; if (!kit.open.magnet || calm.matches || S.lift || o.to > 0 || o.v <= 0 || o.v > MAGNET.pull) return false;
  o.s = Math.min(o.s, -0.3) - 12 * dt; o.v += o.s * dt; if (o.v <= 0) { o.v = o.s = 0; S.clack = 0; buzz(12); } return true;
}

// ── 손과 자판 ────────────────────────────────────────────────────
function hands() {
  orbit = new Orbit($('view'), {
    change: wake, grab: () => { S.opening = null; if (!S.touched) { S.touched = true; } ui.update(shot()); wake(); },
    tap: (x, y) => { if (S.tab !== kit.id) return; const id = stage.pick(x, y, director.parts), k = id ? kindOf[id] : null; S.sel = k === S.sel ? null : k; if (matchMedia('(hover: none)').matches) S.hover = null; changed(); },
    hover: (x, y) => { hoverAt = [S.tab === kit.id ? x : null, y]; if (!raf) raf = requestAnimationFrame(tick); }, take, pull, drop,
  });
  $('view').addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [9, 0], ArrowRight: [-9, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); orbit.nudge(...d); }
  });
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const slide = ['radio', 'range'].includes(e.target.type), key = e.key.length === 1 ? e.key.toLowerCase() : e.key, code = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : '';
    const letter = CODES.includes(key) ? key : CODES.includes(code) ? code : null, on = e.target.closest?.('button, a, input');
    if (key === 'ArrowRight' && !slide) act.move(1); else if (key === 'ArrowLeft' && !slide) act.move(-1); else if (key === ' ' && !on) act.toggle(); else if (key === 'Escape') { if (S.sel) act.select(S.sel); else if (S.look) act.look(null); else return; } else if (letter) act[{ e: 'explode', r: 'roof', l: 'lamp', d: 'ink' }[letter]](); else if (key === '0') act.home(); else if (key === '+' || key === '=') orbit.zoomBy(0.18); else if (key === '-') orbit.zoomBy(-0.18); else if (/^[1-5]$/.test(key)) act.lattice(kit.lattices[key - 1].id); else return;
    e.preventDefault();
  });
}

// ── 시작 ───────────────────────────────────────────────────────
/** 주소 끝의 #lattice=kkot&step=4&look=open&lamp=1 로 원하는 장면부터 연다 */
function fromHash() {
  const q = new URLSearchParams(location.hash.slice(1)), l = q.get('lattice'), n = q.get('step'), look = q.get('look');
  if (kit.lattices.some((x) => x.id === l)) act.lattice(l); if (q.get('ink') === '1') S.ink = true; if (n !== null && kit.steps[+n]) act.step(+n); if (['explode', 'open'].includes(look)) act.look(look); if (q.get('lamp') === '1') S.lampBy = true;
  return n !== null || !!look || q.has('lamp') || q.has('ink') || q.has('still');
}
async function boot() {
  const asked = new URLSearchParams(location.hash.slice(1)).get('kit'), entry = kits.find((k) => k.load && k.id === asked) ?? kits[0];
  kit = (await entry.load()).default; S.tab = kit.id; for (const k of kit.kinds) for (const id of k.ids) kindOf[id] = k.id; S.t = kit.done; let wanted = null;
  const queue = new Proxy(act, { get: (o, k) => (...a) => { if (stage || plain) return o[k](...a); if (typeof o[k] === 'function') { wanted = () => o[k](...a); if (k === 'step' || k === 'start') { S.mode = 'build'; S.t = kit.steps[k === 'start' ? 0 : a[0]].at[1] - 0.01; } else if (k === 'lattice') S.lat.id = a[0]; ui.update(shot()); } } });   // 모형이 오기 전에 누른 것은 기억해 두었다가 한다
  ui = new UI(kit, queue); ui.update(shot());
  const dir = `models/${kit.id}/`, names = Object.keys(kit.files).filter((n) => n !== 'model'); let done = 0; const step = (v) => { ui.loading(++done, names.length + 1); return v; };
  const [m, ...im] = await Promise.all([loadModel(dir + kit.files.model).then(step), ...names.map((n) => loadImage(dir + kit.files[n]).then(step))]);
  const images = Object.fromEntries(names.map((n, i) => [n, im[i]])); model = m; ui.thumbs(images.lattice);
  const s = new Stage($('view'), model, images, kit); director = new Director(kit, model); director.parts.forEach((p, i) => (p.index = i)); rig = new Rig(0.62);
  labels = new Labels($('labels'), (k) => act.select(k)); s.onrestore = wake; hands(); stage = s; layout();
  new ResizeObserver(() => { const w = W, h = H; layout(); if (w !== W || h !== H) rig.goal(goal(), true); wake(); }).observe($('stage')); new ResizeObserver(() => { layout(); wake(); }).observe($('dock')); document.fonts?.ready.then(() => { labels.measure(); wake(); });
  S.lat.from = S.lat.to = S.lat.show = S.lat.id;
  if (wanted) { const w = wanted; wanted = null; w(); } else if (!fromHash() && !calm.matches) S.opening = { u: 0 };
  ui.ready(); changed();
}
window.hanchaeSimulator = {
  act, state: S, values: V, shot, wake, get stage() { return stage; }, get director() { return director; }, get kit() { return kit; }, get orbit() { return orbit; },
  /** 시험용: 시간을 sec초 직접 보내고, 멈춘 그림을 n장 겹쳐 그린다 */
  sim(sec, n = 1, each = 1 / 30) { cancelAnimationFrame(raf); raf = 0; for (let u = 0; u < sec; u += each) advance(each); dirty = true; cost = 16; last = performance.now() - 16; tick(performance.now()); for (let i = 0; i < n && !stage.settled; i++) tick(performance.now()); },
};
boot().catch((e) => { console.error(e); document.body.classList.add('plain'); if (!ui) return; plain = true; stage = null; ui.fail(); changed(); });
