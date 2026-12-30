// 칸 배치. 5×5 판에 칸을 놓고, 기둥 줄 사이의 거리와 바깥으로 드러난 면을 정한다.
//
// 칸 (c, r): c는 왼쪽에서, r은 뒤에서 센 번호. 배치 하나는 칸마다 한 자리씩 쓴 25자리 이진수(bits)로 적는다.
// 한 칸은 앞면 75 mm, 옆면 55 mm다. 집채가 어느 쪽으로 뻗든 지붕의 폭은 55 mm로 같고, 두 채가 꺾여 만나는 칸은 55×55 mm가 된다.

export const BOARD = 5, MAX = 9;                          // 판의 크기, 놓을 수 있는 가장 많은 칸
export const WIDE = 75.06, DEEP = 55.08;                  // 기둥 가운데에서 가운데까지 (볕채 한칸과 같다)
export const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];  // 앞, 오른쪽, 뒤, 왼쪽 (바깥 방향. 앞이 -Y)

const inside = (c, r) => c >= 0 && r >= 0 && c < BOARD && r < BOARD;
export const bit = (c, r) => 1 << (r * BOARD + c);
export const has = (bits, c, r) => inside(c, r) && (bits & bit(c, r)) !== 0;
/** 옆 칸. 방향의 y는 위가 뒤쪽이므로 줄 번호와 반대다 */
export const beside = (c, r, [x, y]) => [c + x, r - y];

export function cells(bits) {
  const out = [];
  for (let r = 0; r < BOARD; r++) for (let c = 0; c < BOARD; c++) if (bits & bit(c, r)) out.push([c, r]);
  return out;
}
export const count = (bits) => cells(bits).length;

/** 벽을 맞댄 칸끼리 모두 이어져 있는지 */
export function joined(bits) {
  const all = cells(bits); if (!all.length) return false;
  let seen = bit(...all[0]); const queue = [all[0]];
  while (queue.length) {
    const [c, r] = queue.pop();
    for (const d of SIDES) { const [a, b] = beside(c, r, d); if (has(bits, a, b) && !(seen & bit(a, b))) { seen |= bit(a, b); queue.push([a, b]); } }
  }
  return seen === bits;
}
export const canAdd = (bits, c, r) => inside(c, r) && !has(bits, c, r) && count(bits) < MAX && SIDES.some((d) => has(bits, ...beside(c, r, d)));
export const canRemove = (bits, c, r) => has(bits, c, r) && count(bits) > 1 && joined(bits & ~bit(c, r));
/** 지금 집에 이어 붙일 수 있는 빈자리들 */
export const spots = (bits) => { const out = []; for (let r = 0; r < BOARD; r++) for (let c = 0; c < BOARD; c++) if (canAdd(bits, c, r)) out.push([c, r]); return out; };

// ── 판 위에서 옮기기 ──
/** 모양을 그대로 (dc, dr)만큼 옮긴다. 판 밖으로 나간 칸은 없어진다 */
export function shift(bits, dc, dr) { let b = 0; for (const [c, r] of cells(bits)) if (inside(c + dc, r + dr)) b |= bit(c + dc, r + dr); return b; }
/** 판의 한쪽 끝에 닿았는데 맞은편이 비어 있으면 옮길 만큼. 같은 쪽으로 계속 이어 지을 수 있게 한다 */
export function nudge(bits) {
  const all = cells(bits), off = (v) => { const lo = Math.min(...v), hi = Math.max(...v); return lo === 0 && hi < BOARD - 1 ? 1 : hi === BOARD - 1 && lo > 0 ? -1 : 0; };
  return [off(all.map((a) => a[0])), off(all.map((a) => a[1]))];
}
/** 판 위의 자리는 따지지 않고 모양이 같은지 */
export function alike(a, b) { const flat = (v) => { const all = cells(v); return shift(v, -Math.min(...all.map((p) => p[0])), -Math.min(...all.map((p) => p[1]))); }; return flat(a) === flat(b); }
/** a를 얼마나 옮기면 b와 가장 많이 겹치는지. 모양이 바뀌어도 그대로 둘 수 있는 부재를 찾는 데 쓴다 */
export function align(a, b) {
  let best = [0, 0], most = -1;
  for (let dr = 1 - BOARD; dr < BOARD; dr++) for (let dc = 1 - BOARD; dc < BOARD; dc++) { const n = count(shift(a, dc, dr) & b) - (Math.abs(dc) + Math.abs(dr)) * 0.01; if (n > most) { most = n; best = [dc, dr]; } }
  return best;
}

/** 한 방향으로 이어진 칸의 수 */
function run(bits, c, r, x, y) {
  let n = 1; for (const s of [-1, 1]) for (let k = 1; has(bits, c + x * k * s, r + y * k * s); k++) n++; return n;
}
/** 칸이 뻗은 방향. 0이면 좌우로(용마루가 좌우), 1이면 앞뒤로 */
export const lie = (bits, c, r) => (run(bits, c, r, 1, 0) >= run(bits, c, r, 0, 1) ? 0 : 1);

/**
 * 기둥 줄의 자리. X[c]~X[c+1]이 c번째 칸의 좌우, Y[r]~Y[r+1]이 r번째 줄의 뒤와 앞이다. 집의 한가운데가 (0, 0).
 * 좌우로 뻗은 채가 지나는 줄은 깊이를, 앞뒤로 뻗은 채가 지나는 열은 너비를 55 mm로 좁힌다.
 */
export function lines(bits) {
  const w = Array(BOARD).fill(WIDE), d = Array(BOARD).fill(WIDE), all = cells(bits);
  for (const [c, r] of all) if (lie(bits, c, r)) w[c] = DEEP; else d[r] = DEEP;
  const X = [0], Y = [0]; for (let i = 0; i < BOARD; i++) { X.push(X[i] + w[i]); Y.push(Y[i] - d[i]); }
  const cs = all.map((a) => a[0]), rs = all.map((a) => a[1]);
  const mx = (X[Math.min(...cs)] + X[Math.max(...cs) + 1]) / 2, my = (Y[Math.min(...rs)] + Y[Math.max(...rs) + 1]) / 2;
  return { X: X.map((x) => x - mx), Y: Y.map((y) => y - my) };
}
/** 칸의 네 변 [왼, 오른, 앞, 뒤] */
export const rect = ({ X, Y }, c, r) => [X[c], X[c + 1], Y[r + 1], Y[r]];

/** 미리 만들어 둔 모양. 판을 줄마다 적은 것(#이 칸) */
const draw = (...rows) => { const w = Math.max(...rows.map((s) => s.length)), x = (BOARD - w) >> 1, y = (BOARD - rows.length) >> 1; let b = 0; rows.forEach((s, r) => [...s].forEach((ch, c) => { if (ch === '#') b |= bit(c + x, r + y); })); return b; };
export const shapes = [
  { id: 'one', name: '한칸', bits: draw('#') },
  { id: 'line', name: '일자', bits: draw('###') },
  { id: 'giyeok', name: 'ㄱ자', bits: draw('###', '  #', '  #') },
  { id: 'digeut', name: 'ㄷ자', bits: draw('###', '# #') },
  { id: 'mieum', name: 'ㅁ자', bits: draw('###', '# #', '###') },
  { id: 'tee', name: 'T자', bits: draw('###', ' # ', ' # ') },
  { id: 'cross', name: '십자', bits: draw(' # ', '###', ' # ') },
  { id: 'twin', name: '겹집', bits: draw('###', '###') },
];

/** 주소에 적는 짧은 글자로 바꾸고 되돌린다. 이어지지 않았거나 칸이 넘치는 것은 받지 않는다 */
export const encode = (bits) => bits.toString(36);
export function decode(text) { const b = /^[0-9a-z]{1,5}$/.test(text ?? '') ? parseInt(text, 36) : 0; return b > 0 && b < 1 << (BOARD * BOARD) && count(b) <= MAX && joined(b) ? b : null; }
