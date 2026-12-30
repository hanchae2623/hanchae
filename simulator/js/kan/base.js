// 기단. 칸들의 바깥으로 한 뼘씩 내민 단을 그때그때 만든다. 벽돌 무늬는 셰이더가 그리므로, 옆면에는 변의 어디쯤인지만 적어 둔다.

import { outline, region } from './slopes.js';

export const TOP = 17, OUT = [25.47, 23.96];              // 기단의 높이, 기둥 가운데에서 기단 끝까지 (볕채 한칸과 같다)
const EDGE = 0.3, STEP = 100, MARK = 100;                 // 위 모서리를 깎은 만큼, 자리를 적는 단위(1/100 mm), 변의 길이를 적는 단위

/**
 * rooms: 칸마다 기둥 줄로 잰 네 변 [왼, 오른, 앞, 뒤].
 * 정점은 js/stage.js와 같은 16바이트인데, 자리가 1/100 mm라 그릴 때 두 배로 키운다
 */
export function plinth(rooms) {
  const rects = rooms.map((q) => [q[0] - OUT[0], q[1] + OUT[0], q[2] - OUT[1], q[3] + OUT[1]]), edges = outline(rects), g = region(rects), v = [], idx = [];
  const point = (x, y, z, n, s = 0, l = 0) => v.push([x, y, z, n, s, l]) - 1, quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  for (const e of edges) {
    const out = [-e.I[0], -e.I[1], 0], P = (t, d, z, n) => point(e.p[0] + e.T[0] * t + e.I[0] * d, e.p[1] + e.T[1] * t + e.I[1] * d, z, n, t, e.len), a = e.out[0] ? EDGE : -EDGE, b = e.out[1] ? e.len - EDGE : e.len + EDGE;
    quad(P(0, 0, 0, out), P(e.len, 0, 0, out), P(e.len, 0, TOP - EDGE, out), P(0, 0, TOP - EDGE, out));
    const up = [out[0] * 0.707, out[1] * 0.707, 0.707]; quad(P(0, 0, TOP - EDGE, up), P(e.len, 0, TOP - EDGE, up), P(b, EDGE, TOP, up), P(a, EDGE, TOP, up));
  }
  // 윗면: 칸 나눔 그대로. 둘레는 모서리를 깎은 만큼 들여놓는다
  const pull = (i, j) => { const f = (x, y) => (g.at(x, y) ? 1 : 0), w = [f(i - 1, j - 1), f(i, j - 1), f(i - 1, j), f(i, j)], n = w[0] + w[1] + w[2] + w[3]; if (n === 4 || !n) return [0, 0]; const x = w[1] + w[3] - w[0] - w[2], y = w[2] + w[3] - w[0] - w[1]; return [Math.sign(x) * EDGE, Math.sign(y) * EDGE]; };
  const seen = new Map(), up = [0, 0, 1], top = (i, j) => { const k = i * 64 + j; if (!seen.has(k)) { const [x, y] = pull(i, j); seen.set(k, point(g.xs[i] + x, g.ys[j] + y, TOP, up)); } return seen.get(k); };
  for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) if (g.at(i, j)) quad(top(i, j), top(i + 1, j), top(i + 1, j + 1), top(i, j + 1));
  const buf = new ArrayBuffer(v.length * 16), i16 = new Int16Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf), u16 = new Uint16Array(buf);
  v.forEach(([x, y, z, n, s, l], i) => { i16[i * 8] = Math.round(x * STEP); i16[i * 8 + 1] = Math.round(y * STEP); i16[i * 8 + 2] = Math.round(z * STEP); u8[i * 16 + 6] = 14; for (let k = 0; k < 3; k++) i8[i * 16 + 8 + k] = Math.round(n[k] * 127); u16[i * 8 + 6] = Math.round(s * MARK); u16[i * 8 + 7] = Math.round(l * MARK); });
  return { data: new Uint8Array(buf), idx: new Uint16Array(idx), edges };
}
