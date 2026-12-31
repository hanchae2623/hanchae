// 칸 배치를 볕채 한칸의 부재로 옮긴다. 기둥·벽체·창방 같은 부재를 기둥 줄 위에 돌려 놓고, 길이가 다른 자리에는 늘이거나 줄여 맞춘다.
// 홈과 촉이 서로 맞물려야 하는 종도리·종장여·대공·보는 치수(form)만 적어 두고, js/kan/carve.js가 그대로 깎는다.
//
// 부재마다 이름표(key)가 있다: '종류@열,줄,그 밖'. 칸을 더하거나 빼도 같은 자리의 부재는 같은 이름표를 가지므로, 그대로 있는 것과 새로 생긴 것을 가릴 수 있다.

import { SIDES, WIDE, DEEP, beside, has, cells, rect } from './plan.js';
import { slopes, EAVE, HALF, LIP } from './slopes.js';

const PX = WIDE / 2, PY = DEEP / 2, LONG = 65;            // 한칸 기둥의 자리, 이보다 긴 변에는 문창살을 단다
/** 쓰는 부재: 한칸 모형에서 가져올 이름과, 돌리고 늘일 때의 기준점 */
export const MESH = {
  post1: [-PX, -PY], post4: [PX, -PY], stone_fl: [-PX, -PY], stone_bl: [-PX, PY], stone_br: [PX, PY], stone_fr: [PX, -PY],
  sill_l: [-PX, 0], wall_l: [-PX, 0], beam_l: [-PX, 0], strut_l: [-37.5, 0], jamb_f: [0, -PY], window_f: [0, -PY], lintel_f: [0, -PY], purlin_f: [0, -PY], nose_fr: [PX, -PY], under: [0, 0], ridge: [0, 0],
};
/** 초석은 네 가지 모양을 섞어 쓴다. 어느 것을 어느 쪽으로 놓을지는 부재의 결(grain)로 고른다 */
export const STONES = ['stone_fl', 'stone_bl', 'stone_br', 'stone_fr'];
/** 분해했을 때 떠오르는 높이와 바깥으로 비켜나는 거리. models/hankan/kit.js의 분해도와 같은 차례다 */
const APART = { stone: [15, 0], post: [38, 0], sill: [31, 24], jamb: [38, 25], wall: [46, 46], window: [46, 50], lintel: [66, 14], nose: [66, 14], beam: [84, 0], spur: [84, 0], purlin: [100, 12], strut: [110, 0], tie: [118, 0], under: [126, 0], ridge: [146, 0], roof: [170, 0] };
/** 짓는 차례 (models/hankan/kit.js의 단계 번호) */
const STEP = { post: 1, sill: 1, jamb: 1, stone: 2, wall: 4, window: 4, lintel: 5, nose: 5, beam: 6, spur: 6, purlin: 6, strut: 7, tie: 7, under: 7, ridge: 7, roof: 7 };

const TALL = 10;                                          // 대공이 한칸의 것보다 이만큼 높으면 그 사이를 뜬창방으로 잇는다
const END = 12, APARTED = 24, JOIN = 26, OVER = 17.8;     // 종장여 끝에서 끝 대공까지, 대공끼리 떨어질 거리, 이음매를 둘 거리, 대공 밖으로 내미는 길이
const round = (v) => Math.round(v * 20) / 20, same = (a, b) => Math.abs(a - b) < 0.1;

/**
 * 용마루마다 그 밑의 종도리·종장여가 뻗는 범위 a~b와, 대공이 설 자리 stops를 정한다. 모두 용마루를 따라 잰 값이다.
 * stops: { v, i(기둥 줄의 번호. 칸 안에 서면 -1), end(칸 안에 선 것의 이름) }, row: 용마루가 기둥 줄 위를 지나면 그 번호, 칸 가운데를 지나면 -1
 */
function spines(S, at, style) {
  return S.ridges.map((g) => {
    const [along, across] = g.x ? [at.X, at.Y] : [at.Y, at.X], up = 0.601 * (g.h - HALF), tip = style === 'gable' ? 7.22 : LIP + 1.4, P = (v) => (g.x ? [v, g.at] : [g.at, v]);
    // 끝의 모양: 박공 밖으로 나온 끝(free), 꺾여 만나는 두 종도리의 모서리(corner), 다른 종도리 허리에 닿는 끝(meet), 더 높은 지붕 속으로 드는 끝(sink), 지붕면들이 모이는 꼭대기(top)
    const ends = [g.a, g.b].map((v, i) => {
      if (g.free[i]) return 'free'; const o = S.ridges.find((o) => o.x !== g.x && same(o.h, g.h) && Math.abs(o.at - v) < 1 && g.at > o.a - 1 && g.at < o.b + 1); if (o) return Math.min(Math.abs(g.at - o.a), Math.abs(g.at - o.b)) < 1 ? 'corner' : 'meet';
      return S.depth(...P(v + (i ? 2 : -2))).d > g.h + 0.5 ? 'sink' : 'top';
    });
    let [a, b] = [g.a, g.b].map((v, i) => v + (i ? -1 : 1) * (ends[i] === 'free' ? tip : ends[i] === 'corner' && g.x ? -2.6 : 0));      // 모서리에서는 한쪽을 반 너비만큼 내어 귀를 채운다
    const [lo, hi] = [a + (ends[0] === 'free' ? 4 : -1.5), b - (ends[1] === 'free' ? 4 : -1.5)], lines = along.flatMap((v, i) => (v > lo && v < hi ? [{ v, i }] : [])).sort((p, q) => p.v - q.v);
    if (lines.length) { const [p, q] = [lines[0].v, lines.at(-1).v]; if (ends[0] === 'top') a = Math.min(a, p - 5); if (ends[1] === 'top') b = Math.max(b, q + 5); if (ends[0] === 'sink') a = Math.max(a, p - OVER); if (ends[1] === 'sink') b = Math.min(b, q + OVER); }
    // 팔작과 우진각에서는 옆벽이 종장여 끝보다 바깥에 있으므로, 끝 대공을 그 안쪽에 따로 세운다
    const inner = [a + END, b - END].flatMap((v, i) => (ends[i] === 'top' || (ends[i] === 'free' && style !== 'gable') ? [{ v, i: -1, end: i }] : [])).filter((e) => lines.every((l) => Math.abs(l.v - e.v) > APARTED));
    const stops = !lines.length && (inner.length < 2 || b - a < END * 2 + JOIN) ? [{ v: (a + b) / 2, i: -1, end: 2 }] : [...lines, ...inner].sort((p, q) => p.v - q.v);
    return { g, up, a, b, P, stops, row: across.findIndex((v) => same(v, g.at)) };
  });
}

/** 한 변의 가운데와 길이. dir은 SIDES의 번호 */
export function side({ X, Y }, c, r, dir) {
  const [x0, x1, y0, y1] = rect({ X, Y }, c, r); return dir % 2 ? { x: dir === 1 ? x1 : x0, y: (y0 + y1) / 2, l: y1 - y0 } : { x: (x0 + x1) / 2, y: dir ? y1 : y0, l: x1 - x0 };
}

/**
 * 칸 배치에 필요한 부재를 모두 적는다.
 * @returns {{parts: object[], sides: object[]}} parts: { key, kind, mesh, form(깎을 치수), at(lines) → { x, y, z, turn, sx, sy, sz }, home:[c,r], out:[x,y], step, seat, near }
 *   sides: 바깥으로 드러난 변 { c, r, dir, window } — 창에서 새는 불빛을 그릴 때 쓴다
 */
export function frame(bits, at, style) {
  const all = cells(bits), S = slopes(bits, at, style), rows = spines(S, at, style), parts = [], sides = [], posts = new Map(), seen = new Set();
  const add = (kind, key, mesh, home, place, more = {}) => { const k = `${kind}@${key}`; if (seen.has(k)) return; seen.add(k); parts.push({ key: k, kind, mesh, home, at: place, out: [0, 0], step: STEP[kind], up: APART[kind][0], away: APART[kind][1], seat: 1, near: 1, ...more }); };
  const gable = (c, r, dir) => style === 'gable' && S.ends.some((e) => {      // 이 변이 박공인지
    const n = SIDES[dir]; if (e.I[0] !== -n[0] || e.I[1] !== -n[1]) return false; const s = side(at, c, r, dir), dx = s.x - e.p[0], dy = s.y - e.p[1], d = dx * e.I[0] + dy * e.I[1], t = dx * e.T[0] + dy * e.T[1]; return Math.abs(d - EAVE) < 0.5 && t > 0 && t < e.len;
  });
  const sideOf = (c, r, dir) => (has(bits, ...beside(c, r, SIDES[dir])) ? 'inner' : gable(c, r, dir) ? 'gable' : 'eave');
  /** 변의 한쪽 끝이 어떤 모서리인지. e는 변을 따라가는 방향의 번호 */
  const corner = (c, r, dir, e) => { const b = beside(c, r, SIDES[e]); return !has(bits, ...b) ? 'outer' : has(bits, ...beside(...b, SIDES[dir])) ? 'inner' : 'straight'; };
  /** 변이 좌우로 누웠는지, 그 변의 두 끝과 놓인 자리 */
  const edge = (c, r, dir) => { const q = rect(at, c, r); return dir % 2 ? { flat: false, lo: q[2], hi: q[3], v: dir === 1 ? q[1] : q[0] } : { flat: true, lo: q[0], hi: q[1], v: dir ? q[3] : q[2] }; };
  /** 이 변을 가로지르는 용마루의 대공이 서는 자리(변의 가운데에서 잰 거리). 없으면 null */
  const borne = ({ flat, lo, hi, v }) => { const o = rows.find(({ g, stops }) => g.x !== flat && g.at > lo + 1 && g.at < hi - 1 && stops.some((s) => same(s.v, v))); return o ? o.g.at - (lo + hi) / 2 : null; };
  /** 지붕이 이 변을 따라 흐르는지. 그러면 보처럼 지붕을 받치고, 아니면 창방처럼 기둥만 잇는다 */
  const falls = ({ flat, lo, hi, v }) => { let n = 0; for (const t of [0.15, 0.38, 0.62, 0.85]) for (const e of [-2, 2]) { const w = lo + (hi - lo) * t; if (S.depth(...(flat ? [w, v + e] : [v + e, w])).side === flat) n++; } return n > 4; };
  /** 변의 가운데에서 가장 가까운 용마루가 변과 나란한지, 나란하다면 그 위까지 뻗었는지 */
  const above = ({ flat, lo, hi, v }) => { const mid = (lo + hi) / 2; return rows.reduce((m, { g }) => { const side = g.x === flat, [p, q] = side ? [mid, v] : [v, mid], d = Math.max(g.a - p, p - g.b, 0) + Math.abs(q - g.at); return d < m.d ? { d, side, over: side && p > g.a && p < g.b } : m; }, { d: 1e9, side: false, over: false }); };
  /** 변에 걸치는 보. s: 대공을 세울 자리(변의 가운데에서 잰 거리) */
  const girder = (kind, [c, r, dir], turn, s, more) => {
    const L = side(at, c, r, dir).l, whole = same(L, DEEP) && s !== null && same(s, 0), w = whole ? DEEP - 7.48 : L - 7.48, peg = s !== null && round(turn === 0 || turn === 3 ? s : -s);
    add(kind, `${c},${r},${dir}`, 'beam_l', [c, r], (l) => { const q = side(l, c, r, dir); return { x: q.x, y: q.y, turn, sy: (q.l - 7.48) / w }; }, { ...(!whole && { form: ['beam', round(w / 2), ...(s === null ? [] : [peg])] }), ...more });
  };
  const postOf = (c, r, dir, e) => { const n = SIDES[dir], u = SIDES[e], x = n[0] + u[0], y = n[1] + u[1]; return [x > 0 ? c + 1 : c, y > 0 ? r : r + 1]; };

  for (const [c, r] of all) for (let dir = 0; dir < 4; dir++) {
    const kind = sideOf(c, r, dir), n = SIDES[dir], key = `${c},${r},${dir}`, home = [c, r], long = side(at, c, r, dir).l > LONG, next = (dir + 1) % 4, back = (dir + 3) % 4;
    const face = (off = 0, stretch = 0) => (l) => { const s = side(l, c, r, dir); return { x: s.x + SIDES[next][0] * off, y: s.y + SIDES[next][1] * off, turn: dir, sx: stretch ? (s.l + stretch) / (WIDE + stretch) : 1 }; };      // 앞면 부재(바깥이 -Y)를 이 변으로
    const flank = (stretch = 0) => (l) => { const s = side(l, c, r, dir); return { x: s.x, y: s.y, turn: next, sy: stretch ? (s.l + stretch) / (DEEP + stretch) : 1 }; };      // 옆면 부재(바깥이 -X)를 이 변으로
    for (const e of [next, back]) { const p = postOf(c, r, dir, e), id = p.join(), o = posts.get(id) ?? { p, home, arms: [] }; if (kind !== 'inner') o.arms.push({ to: back === e ? next : back, long, dir }); posts.set(id, o); }
    if (kind === 'inner') {                               // 두 칸 사이: 벽 없이 한 부재만 건너지른다
      if (dir === 0 || dir === 3) continue; const e = edge(c, r, dir), turn = e.flat ? 3 : 0, soft = { seat: 0.25, near: 0.5 }, over = rows.find(({ g, a, b, row }) => row >= 0 && g.x === e.flat && same(g.at, e.v) && Math.min(b, e.hi) - Math.max(a, e.lo) > 1);
      if (over) {                                         // 용마루 바로 밑: 두 끝에 모두 대공이 서면 그 사이를 뜬창방이 잇고, 아니면 충량이 옆 지붕을 받친다
        const on = over.stops.filter((s) => s.v > e.lo - 0.1 && s.v < e.hi + 0.1), one = on.find((s) => s.i < 0); if (on.filter((s) => s.i >= 0).length < 2) girder('spur', [c, r, dir], turn, one ? one.v - (e.lo + e.hi) / 2 : null, soft); continue;
      }
      const s = borne(e), g = above(e); if (s === null && (!falls(e) || (style === 'gable' && g.over))) add('lintel', key, 'lintel_f', home, face(0, -7.46), { seat: 0.25, near: 0.4 });
      else girder(s === null && g.side ? 'spur' : 'beam', [c, r, dir], turn, s, soft); continue;
    }
    sides.push({ c, r, dir, window: long });
    const E = [back, next].map((e) => ({ e, type: corner(c, r, dir, e), p: postOf(c, r, dir, e) })), near = E.some((o) => o.type === 'inner'), out = (kind) => ({ out: n, ...(near && { away: APART[kind][1] * 0.32 }) });      // 안으로 꺾인 자리에서는 마주 보는 벽과 부딪치지 않게 덜 벌린다
    if (long) { add('jamb', key, 'jamb_f', home, face(0, -7.46), out('jamb')); add('window', key, 'window_f', home, face(), out('window')); } else { add('sill', key, 'sill_l', home, flank(-7.48), out('sill')); add('wall', key, 'wall_l', home, flank(-7.48), out('wall')); }
    if (kind === 'gable') { girder('beam', [c, r, dir], next, borne(edge(c, r, dir)), { out: n }); for (const { p } of E) add('nose', `${p},${dir}`, 'nose_fr', home, (l) => ({ x: l.X[p[0]], y: l.Y[p[1]], turn: [3, 0, 1, 2][dir] }), { out: n }); continue; }
    add('lintel', key, 'lintel_f', home, face(0, -7.46), { out: n });
    const reach = E.map(({ e, type }) => (type === 'straight' ? 0 : type === 'inner' ? 3.2 : gable(c, r, e) ? 18.47 : 7.6)), span = reach[0] + reach[1];
    add('purlin', key, 'purlin_f', home, (l) => { const s = side(l, c, r, dir), o = (reach[1] - reach[0]) / 2; return { x: s.x + SIDES[next][0] * o, y: s.y + SIDES[next][1] * o, z: dir % 2 ? -0.12 : 0, turn: dir, sx: (s.l + span) / 112 }; }, { out: n });
    for (const { e, type, p } of E) if (type === 'outer' && !gable(c, r, e)) add('nose', `${p},${e}`, 'nose_fr', home, (l) => ({ x: l.X[p[0]], y: l.Y[p[1]], turn: [3, 0, 1, 2][e] }), { out: SIDES[e] });
  }

  // 기둥과 초석. 홈이 문얼굴과 하인방을 보도록 돌린다
  for (const [id, { p: [i, j], home, arms }] of posts) {
    const put = (turn) => (l) => ({ x: l.X[i], y: l.Y[j], turn }), jamb = arms.find((a) => a.long) ?? arms[0], other = arms.find((a) => a.to % 2 !== jamb.to % 2);
    // 곧은 벽 가운데의 기둥은 바깥 면이 바깥을 보게, 모서리 기둥은 홈이 두 벽을 향하게. 안으로 꺾인 모서리(벽 사이가 집 밖)에서는 구워 둔 빛을 쓰지 않는다
    const bend = other && arms.length === 2 && jamb.dir === other.to, left = !other || other.to === (jamb.to + 1) % 4, end = arms.length === 2 && !!other && !bend;
    add('post', id, left ? 'post1' : 'post4', home, put(!jamb ? 0 : !other ? jamb.dir : left ? (jamb.to + 3) % 4 : (jamb.to + 1) % 4), { seat: end ? 1 : other || !jamb ? 0 : 0.8, near: end ? 1 : bend || !jamb ? 0.35 : 0.6 });
    add('stone', id, STONES[0], home, put(0), { seat: end ? 1 : 0.3 });
  }

  // 종도리·종장여와 그것을 받치는 대공. 지붕과 함께 정해지므로 칸의 가운데에서 잰 자리로 둔다
  const inCell = (x, y) => all.reduce((m, c) => { const q = rect(at, ...c), d = Math.max(q[0] - x, x - q[1], 0) + Math.max(q[2] - y, y - q[3], 0); return d < m[0] - 1e-6 ? [d, c] : m; }, [1e9, null])[1];
  for (const { g, up, a, b, P, stops, row } of rows) {
    const turn = g.x ? 0 : 1, tag = `${g.x ? 'x' : 'y'}${row < 0 ? '' : '='}`, form = up > 0.05 ? ['strut', round(up)] : null;
    /** 용마루의 v 자리를 그것이 놓인 칸에 매어 둔다 */
    const hung = (v) => { const p = P(v), cell = inCell(...p), m = rect(at, ...cell), dx = p[0] - (m[0] + m[1]) / 2, dy = p[1] - (m[2] + m[3]) / 2; return { cell, m, dx, dy, put: (more) => (l) => { const w = rect(l, ...cell); return { x: (w[0] + w[1]) / 2 + dx, y: (w[2] + w[3]) / 2 + dy, turn, ...more }; } }; };
    const stand = (key, home, place, slim) => add('strut', key, 'strut_l', home, (l) => ({ ...place(l), turn }), slim ? { form: ['strut', round(up), 1] } : form && { form });
    for (const { v, i, end } of stops) {
      if (i < 0) {                                        // 칸 안에 서는 끝 대공: 용마루 밑의 충량이나, 따로 건너지른 보 위에
        const { cell, m, dx, dy, put } = hung(v), key = `${cell},${tag},${end}`; stand(key, cell, put(), row >= 0); if (row >= 0) continue;
        const L = g.x ? m[3] - m[2] : m[1] - m[0], s = g.x ? dy : dx; add('beam', key, 'beam_l', cell, (l) => { const w = rect(l, ...cell); return { x: (w[0] + w[1]) / 2 + (g.x ? dx : 0), y: (w[2] + w[3]) / 2 + (g.x ? 0 : dy), turn: g.x ? 0 : 3, sy: (g.x ? w[3] - w[2] : w[1] - w[0]) / L }; }, { form: ['beam', round(L / 2 - 1.62), round(s)], seat: 0.25, near: 0.5 }); continue;
      }
      if (row >= 0) { const id = g.x ? `${i},${row}` : `${row},${i}`, o = posts.get(id); if (o) stand(id, o.home, (l) => ({ x: l.X[o.p[0]], y: l.Y[o.p[1]] })); continue; }      // 기둥 위
      const [x, y] = P(v), hit = all.find(([c, r]) => { const q = rect(at, c, r); return g.x ? (same(q[0], v) || same(q[1], v)) && y > q[2] && y < q[3] : (same(q[2], v) || same(q[3], v)) && x > q[0] && x < q[1]; }); if (!hit) continue;      // 칸 사이의 보 위
      const q = rect(at, ...hit), dir = g.x ? (same(q[1], v) ? 1 : 3) : same(q[3], v) ? 2 : 0, s = g.at - (g.x ? q[2] + q[3] : q[0] + q[1]) / 2; stand(g.x ? `${i},${hit[1]},x` : `${hit[0]},${i},y`, hit, (l) => { const o = side(l, ...hit, dir); return g.x ? { x: o.x, y: o.y + s } : { x: o.x + s, y: o.y }; });
    }
    if (up >= TALL) for (let k = 1; k < stops.length; k++) {      // 뜬창방
      const [p, q] = [stops[k - 1].v, stops[k].v]; if (q - p < 20) continue; const { cell, put } = hung((p + q) / 2); add('tie', `${cell},${tag}`, 'lintel_f', cell, put({ z: 6.9 + up, sx: (q - p - 4.46) / 67.6 }), { seat: 0.25, near: 0.4 });
    }
    const marks = [a, ...stops.filter(({ v, i }) => i >= 0 && v > a + JOIN && v < b - JOIN).map((s) => s.v), b];      // 종장여와 종도리는 대공 위에서 잇는다
    for (let k = 1; k < marks.length; k++) {
      const [p, q] = [marks[k - 1], marks[k]], m = (p + q) / 2, h = (q - p) / 2, on = stops.map((s) => s.v - m).filter((v) => Math.abs(v) < h + 0.1), size = [h, on[0], ...(on.length > 1 ? [on.at(-1)] : [])].map(round), own = same(h, 55.3) && on.length > 1 && same(on[0], -37.5) && same(on[1], 37.5), { cell, put } = hung(m), at_ = put({ z: up });
      for (const id of ['under', 'ridge']) add(id, `${cell},${tag}`, id, cell, at_, { ...(!own && { form: [id, ...size] }), ...(id === 'ridge' && { withRoof: true }) });
    }
  }
  return { parts, sides, slopes: S };
}

/** 부재의 자리를 4×4 행렬의 앞 세 줄(가로줄 우선, 12개)로. shift: 옮긴 거리 */
export function matrix(mesh, { x, y, z = 0, turn = 0, sx = 1, sy = 1, sz = 1 }, shift, out, o) {
  const [px, py] = MESH[mesh] ?? [0, 0], c = [1, 0, -1, 0][turn & 3], s = [0, 1, 0, -1][turn & 3];
  out[o] = c * sx; out[o + 1] = -s * sy; out[o + 2] = 0; out[o + 3] = x + shift[0] - (c * sx * px - s * sy * py);
  out[o + 4] = s * sx; out[o + 5] = c * sy; out[o + 6] = 0; out[o + 7] = y + shift[1] - (s * sx * px + c * sy * py);
  out[o + 8] = 0; out[o + 9] = 0; out[o + 10] = sz; out[o + 11] = z + shift[2];
}
