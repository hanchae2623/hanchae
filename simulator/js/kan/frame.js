// 칸 배치를 볕채 한칸의 부재로 옮긴다. 기둥·벽체·창방 같은 부재를 기둥 줄 위에 돌려 놓고, 길이가 다른 자리에는 늘이거나 줄여 맞춘다.
//
// 부재마다 이름표(key)가 있다. 칸을 더하거나 빼도 같은 자리의 부재는 같은 이름표를 가지므로, 그대로 있는 것과 새로 생긴 것을 가릴 수 있다.

import { SIDES, WIDE, DEEP, beside, has, cells, rect } from './plan.js';
import { slopes, EAVE, HALF, LIP } from './slopes.js';

const PX = WIDE / 2, PY = DEEP / 2, LONG = 65;            // 한칸 기둥의 자리, 이보다 긴 변에는 문창살을 단다
/** 쓰는 부재: 한칸 모형에서 가져올 이름과, 돌리고 늘일 때의 기준점 */
export const MESH = {
  post1: [-PX, -PY], post4: [PX, -PY], stone_fl: [-PX, -PY], stone_bl: [-PX, PY], stone_br: [PX, PY], stone_fr: [PX, -PY],
  sill_l: [-PX, 0], wall_l: [-PX, 0], beam_l: [-PX, 0], strut_l: [-37.5, 0], jamb_f: [0, -PY], window_f: [0, -PY], lintel_f: [0, -PY], purlin_f: [0, -PY], nose_fr: [PX, -PY], under: [0, 0], ridge: [0, 0],
};
const STONES = ['stone_fl', 'stone_bl', 'stone_br', 'stone_fr'];
/** 분해했을 때 떠오르는 높이와 바깥으로 비켜나는 거리. models/hankan/kit.js의 분해도와 같은 차례다 */
const APART = { stone: [15, 0], post: [38, 0], sill: [31, 24], jamb: [38, 25], wall: [46, 46], window: [46, 50], lintel: [66, 14], nose: [66, 14], beam: [84, 0], purlin: [100, 12], strut: [110, 0], under: [126, 0], ridge: [146, 0], roof: [170, 0] };
/** 짓는 차례 (models/hankan/kit.js의 단계 번호) */
const STEP = { post: 1, sill: 1, jamb: 1, stone: 2, wall: 4, window: 4, lintel: 5, nose: 5, beam: 6, purlin: 6, strut: 7, under: 7, ridge: 7, roof: 7 };

/** 한 변의 가운데와 길이. dir은 SIDES의 번호 */
export function side({ X, Y }, c, r, dir) {
  const [x0, x1, y0, y1] = rect({ X, Y }, c, r); return dir % 2 ? { x: dir === 1 ? x1 : x0, y: (y0 + y1) / 2, l: y1 - y0 } : { x: (x0 + x1) / 2, y: dir ? y1 : y0, l: x1 - x0 };
}

/**
 * 칸 배치에 필요한 부재를 모두 적는다.
 * @returns {{parts: object[], sides: object[]}} parts: { key, kind, mesh, at(lines) → { x, y, z, turn, sx, sy, sz }, home:[c,r], out:[x,y], step, seat, near }
 *   sides: 바깥으로 드러난 변 { c, r, dir, window } — 창에서 새는 불빛을 그릴 때 쓴다
 */
export function frame(bits, at, style) {
  const all = cells(bits), S = slopes(bits, at, style), parts = [], sides = [], posts = new Map(), seen = new Set();
  const add = (kind, key, mesh, home, place, more = {}) => { const k = `${kind}@${key}`; if (seen.has(k)) return; seen.add(k); parts.push({ key: k, kind, mesh, home, at: place, out: [0, 0], step: STEP[kind], up: APART[kind][0], away: APART[kind][1], seat: 1, near: 1, ...more }); };
  const gable = (c, r, dir) => style === 'gable' && S.ends.some((e) => {      // 이 변이 박공인지
    const n = SIDES[dir]; if (e.I[0] !== -n[0] || e.I[1] !== -n[1]) return false; const s = side(at, c, r, dir), dx = s.x - e.p[0], dy = s.y - e.p[1], d = dx * e.I[0] + dy * e.I[1], t = dx * e.T[0] + dy * e.T[1]; return Math.abs(d - EAVE) < 0.5 && t > 0 && t < e.len;
  });
  const sideOf = (c, r, dir) => (has(bits, ...beside(c, r, SIDES[dir])) ? 'inner' : gable(c, r, dir) ? 'gable' : 'eave');
  /** 변의 한쪽 끝이 어떤 모서리인지. e는 변을 따라가는 방향의 번호 */
  const corner = (c, r, dir, e) => { const b = beside(c, r, SIDES[e]); return !has(bits, ...b) ? 'outer' : has(bits, ...beside(...b, SIDES[dir])) ? 'inner' : 'straight'; };
  const postOf = (c, r, dir, e) => { const n = SIDES[dir], u = SIDES[e], x = n[0] + u[0], y = n[1] + u[1]; return [x > 0 ? c + 1 : c, y > 0 ? r : r + 1]; };

  for (const [c, r] of all) for (let dir = 0; dir < 4; dir++) {
    const kind = sideOf(c, r, dir), n = SIDES[dir], key = `${c},${r},${dir}`, home = [c, r], long = side(at, c, r, dir).l > LONG, next = (dir + 1) % 4, back = (dir + 3) % 4;
    const face = (off = 0, stretch = 0) => (l) => { const s = side(l, c, r, dir); return { x: s.x + SIDES[next][0] * off, y: s.y + SIDES[next][1] * off, turn: dir, sx: stretch ? (s.l + stretch) / (WIDE + stretch) : 1 }; };      // 앞면 부재(바깥이 -Y)를 이 변으로
    const flank = (stretch = 0) => (l) => { const s = side(l, c, r, dir); return { x: s.x, y: s.y, turn: next, sy: stretch ? (s.l + stretch) / (DEEP + stretch) : 1 }; };      // 옆면 부재(바깥이 -X)를 이 변으로
    for (const e of [next, back]) { const p = postOf(c, r, dir, e), id = p.join(), o = posts.get(id) ?? { p, home, arms: [] }; if (kind !== 'inner') o.arms.push({ to: back === e ? next : back, long, dir }); posts.set(id, o); }
    if (kind === 'inner') {                               // 두 칸 사이: 벽 없이 보나 창방만 건너지른다
      if (dir === 0 || dir === 3) continue; if (long) add('lintel', key, 'lintel_f', home, face(0, -7.46), { out: [0, 0], seat: 0.25, near: 0.4 }); else add('beam', key, 'beam_l', home, flank(-7.48), { seat: 0.25, near: 0.5 }); continue;
    }
    sides.push({ c, r, dir, window: long });
    const E = [back, next].map((e) => ({ e, type: corner(c, r, dir, e), p: postOf(c, r, dir, e) })), near = E.some((o) => o.type === 'inner'), out = (kind) => ({ out: n, ...(near && { away: APART[kind][1] * 0.32 }) });      // 안으로 꺾인 자리에서는 마주 보는 벽과 부딪치지 않게 덜 벌린다
    if (long) { add('jamb', key, 'jamb_f', home, face(0, -7.46), out('jamb')); add('window', key, 'window_f', home, face(), out('window')); } else { add('sill', key, 'sill_l', home, flank(-7.48), out('sill')); add('wall', key, 'wall_l', home, flank(-7.48), out('wall')); }
        if (kind === 'gable') { add('beam', key, 'beam_l', home, flank(-7.48), { out: n }); for (const { p } of E) add('nose', `${p},${dir}`, 'nose_fr', home, (l) => ({ x: l.X[p[0]], y: l.Y[p[1]], turn: [3, 0, 1, 2][dir] }), { out: n }); continue; }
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
    const h = (i * 7 + j * 13 + i * j * 5) % 16; add('stone', id, STONES[h % 4], home, put((h >> 2) % 4), { seat: end ? 1 : 0.3 });
  }

  // 종도리·종장여와 그것을 받치는 대공. 지붕과 함께 정해지므로 칸의 가운데에서 잰 자리로 둔다
  const lines = [at.X, at.Y];
  S.ridges.forEach((g) => {
    const along = lines[g.x ? 0 : 1], up = 0.601 * (g.h - HALF), tip = style === 'gable' ? 7.22 : LIP + 1.4, a = g.a + (g.free[0] ? tip : 0), b = g.b - (g.free[1] ? tip : 0), P = (v) => (g.x ? [v, g.at] : [g.at, v]);
    const inCell = (x, y) => all.reduce((m, c) => { const q = rect(at, ...c), d = Math.max(q[0] - x, x - q[1], 0) + Math.max(q[2] - y, y - q[3], 0); return d < m[0] - 1e-6 ? [d, c] : m; }, [1e9, null])[1];
    const marks = [a, ...along.filter((v) => v > a + 26 && v < b - 26), b].sort((p, q) => p - q);
    for (let i = 0; i + 1 < marks.length; i++) {
      const [p, q] = [marks[i], marks[i + 1]], mid = P((p + q) / 2), cell = inCell(...mid), m = rect(at, ...cell), dx = mid[0] - (m[0] + m[1]) / 2, dy = mid[1] - (m[2] + m[3]) / 2, id = `${cell},${g.x ? 'x' : 'y'}`;
      const put = (l) => { const w = rect(l, ...cell); return { x: (w[0] + w[1]) / 2 + dx, y: (w[2] + w[3]) / 2 + dy, z: up, turn: g.x ? 0 : 1, sx: (q - p) / 110.6 }; };
      add('under', id, 'under', cell, put); add('ridge', id, 'ridge', cell, put, { withRoof: true });
    }
    along.forEach((v, i) => {
      if (v < g.a - 1 || v > g.b + 1) return; const stand = (x, y, key, home, place) => add('strut', key, 'strut_l', home, (l) => ({ ...place(l), turn: g.x ? 0 : 1, z: -82.02 * (up / 11.48), sz: (11.48 + up) / 11.48 }));
      const post = g.x ? at.Y.findIndex((y) => Math.abs(y - g.at) < 0.1) : at.X.findIndex((x) => Math.abs(x - g.at) < 0.1);
      if (post >= 0) { const id = g.x ? `${i},${post}` : `${post},${i}`, o = posts.get(id); if (o) stand(0, 0, `p${id}`, o.home, (l) => ({ x: l.X[o.p[0]], y: l.Y[o.p[1]] })); return; }
      const [x, y] = P(v), hit = all.find(([c, r]) => { const q = rect(at, c, r); return g.x ? (Math.abs(q[0] - v) < 0.1 || Math.abs(q[1] - v) < 0.1) && y > q[2] && y < q[3] : (Math.abs(q[2] - v) < 0.1 || Math.abs(q[3] - v) < 0.1) && x > q[0] && x < q[1]; }); if (!hit) return;
      const q = rect(at, ...hit), dir = g.x ? (Math.abs(q[1] - v) < 0.1 ? 1 : 3) : Math.abs(q[3] - v) < 0.1 ? 2 : 0, kind = sideOf(...hit, dir); if (kind === 'eave') return;
      stand(x, y, `${g.x ? 'x' : 'y'}${i},${g.x ? hit[1] : hit[0]}`, hit, (l) => { const s = side(l, ...hit, dir); return { x: s.x, y: s.y }; });
    });
  });
  return { parts, sides, slopes: S };
}

/** 부재의 자리를 4×4 행렬의 앞 세 줄(가로줄 우선, 12개)로. shift: 옮긴 거리 */
export function matrix(mesh, { x, y, z = 0, turn = 0, sx = 1, sy = 1, sz = 1 }, shift, out, o) {
  const [px, py] = MESH[mesh] ?? [0, 0], c = [1, 0, -1, 0][turn & 3], s = [0, 1, 0, -1][turn & 3];
  out[o] = c * sx; out[o + 1] = -s * sy; out[o + 2] = 0; out[o + 3] = x + shift[0] - (c * sx * px - s * sy * py);
  out[o + 4] = s * sx; out[o + 5] = c * sy; out[o + 6] = 0; out[o + 7] = y + shift[1] - (s * sx * px + c * sy * py);
  out[o + 8] = 0; out[o + 9] = 0; out[o + 10] = sz; out[o + 11] = z + shift[2];
}
