/**
 * 창살 도안 열두 가지. 창 한 짝(167 x 490)을 채운다.
 *
 * 완자·귀갑·아자·숫대·꽃살은 한채 창살 코스터 v4 도면의 칸 배치를 세로로 긴 창에 맞춘 것이고,
 * 나머지는 한국민족문화대백과사전의 설명(각도, 살의 수)과 실제 창 사진을 보고 그렸다.
 *   띠살: 논산 명재고택 세살창 (위 4, 가운데 7, 아래 4)
 *   빗꽃살: 대안사 빗꽃살 (살 가장자리를 꽃잎처럼 파고, 만나는 자리에 작은 구멍 넷)
 *
 * 새 창살을 넣으려면 DRAW에 함수를 하나 더하고 fortunes.js에 같은 이름으로 글을 쓴다.
 * 함수는 { bars, fills }를 돌려준다.
 *   bars:  [x0, y0, x1, y1, 굵기]  곧은 살
 *   fills: [[x, y], ...]           모양을 판 살 (다각형)
 */
export const W = 167, H = 490;

/* 격자 위의 짧은 토막들을 이어 긴 살로 만든다. 토막은 [x0, y0, x1, y1] 정수 칸 좌표 */
function join(cuts, sx, sy, width) {
  const lines = new Map();
  for (const [x0, y0, x1, y1] of cuts) {
    const flat = y0 === y1, key = (flat ? 'h' : 'v') + (flat ? y0 : x0);
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push(flat ? [Math.min(x0, x1), Math.max(x0, x1)] : [Math.min(y0, y1), Math.max(y0, y1)]);
  }
  const bars = [];
  for (const [key, runs] of lines) {
    const at = +key.slice(1);
    runs.sort((a, b) => a[0] - b[0]);
    let [from, to] = runs[0];
    const put = () => bars.push(key[0] === 'h' ? [from * sx, at * sy, to * sx, at * sy, width] : [at * sx, from * sy, at * sx, to * sy, width]);
    for (const [a, b] of runs) if (a <= to) to = Math.max(to, b); else { put(); [from, to] = [a, b]; }
    put();
  }
  return bars;
}
/* 네모 칸 [x0, y0, x1, y1]의 테두리 */
const edges = cells => cells.flatMap(([a, b, c, d]) => [[a, b, c, b], [a, d, c, d], [a, b, a, d], [c, b, c, d]]);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

/* 두 점 사이를 잇는, 굵기가 변하는 살. half(t)는 0-1 위치에서 살 굵기의 절반 */
function carved([ax, ay], [bx, by], half, steps = 28) {
  const len = Math.hypot(bx - ax, by - ay), nx = (ay - by) / len, ny = (bx - ax) / len, one = [], other = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, h = half(t), x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
    one.push([x + nx * h, y + ny * h]); other.unshift([x - nx * h, y - ny * h]);
  }
  return [...one, ...other];
}
const bump = (t, at, spread) => Math.exp(-(((t - at) / spread) ** 2));

const DRAW = {
  /* 한 칸 6 x 6을 세 번 잇는다 */
  wanja() {
    const across = ['######', '.####.', '##..##', '######', '##..##', '.####.', '######'];
    const down = ['#.###.#', '#######', '##.#.##', '##.#.##', '#######', '#.###.#'], cuts = [];
    for (let t = 0; t < 3; t++) {
      across.forEach((row, r) => [...row].forEach((c, i) => { if (c === '#') cuts.push([i, t * 6 + r, i + 1, t * 6 + r]); }));
      down.forEach((row, r) => [...row].forEach((c, i) => { if (c === '#') cuts.push([i, t * 6 + r, i, t * 6 + r + 1]); }));
    }
    return { bars: join(cuts, W / 6, H / 18, 5) };
  },
  guigap() {
    const nx = 6, ny = 18, sx = W / nx, sy = H / ny, knot = i => i % 3 === 1, cuts = [], cross = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i <= nx; i++) if (!(knot(j) && (knot(i) || knot(i - 1)))) cuts.push([i, j, i, j + 1]);
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) if (!(knot(i) && (knot(j) || knot(j - 1)))) cuts.push([i, j, i + 1, j]);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (knot(i) && knot(j)) {
      cross.push([i * sx, j * sy, (i + 1) * sx, (j + 1) * sy, 5.3], [i * sx, (j + 1) * sy, (i + 1) * sx, j * sy, 5.3]);
    }
    return { bars: [...join(cuts, sx, sy, 5.3), ...cross] };
  },
  aja() {
    const one = [[0, 0, 1, 1], [1, 0, 3, 1], [3, 0, 4, 1], [4, 0, 6, 1], [6, 0, 7, 1], [0, 6, 1, 7], [1, 6, 3, 7], [3, 6, 4, 7], [4, 6, 6, 7], [6, 6, 7, 7],
      [0, 1, 1, 3], [0, 3, 1, 4], [0, 4, 1, 6], [6, 1, 7, 3], [6, 3, 7, 4], [6, 4, 7, 6], [1, 1, 2, 3], [2, 1, 3, 2], [3, 1, 4, 2], [4, 1, 5, 2], [5, 1, 6, 3],
      [2, 2, 5, 5], [1, 3, 2, 4], [5, 3, 6, 4], [1, 4, 2, 6], [2, 5, 3, 6], [3, 5, 4, 6], [4, 5, 5, 6], [5, 4, 6, 6]];
    const cells = range(3, t => one.map(([a, b, c, d]) => [a, b + 7 * t, c, d + 7 * t])).flat();
    return { bars: join(edges(cells), W / 7, H / 21, 5) };
  },
  sutdae() {
    const rows = 13, cells = range(6, t => (t - 1) * 4).flatMap(o => [[0, o, 2, o + 1], [3, o, 5, o + 1], [2, o - 1, 3, o + 2], [0, o + 1, 1, o + 4], [4, o + 1, 5, o + 4],
      [1, o + 1, 2, o + 2], [3, o + 1, 4, o + 2], [1, o + 2, 4, o + 3], [1, o + 3, 2, o + 4], [3, o + 3, 4, o + 4]])
      .filter(([, b, , d]) => d > 0 && b < rows).map(([a, b, c, d]) => [a, Math.max(b, 0), c, Math.min(d, rows)]);
    return { bars: join(edges(cells), W / 5, H / rows, 6) };
  },
  /* 세 방향 살마다 가운데가 도톰한 꽃잎을 새겼다 */
  kkot() {
    const cols = 4, rows = 20, dx = W / cols, dy = H / rows, k = dx / 17.2 / 2, fills = [];
    const half = t => {
      const s = Math.max(0, Math.sin(Math.PI * t));
      return (2.1 + 1.6 * s ** 1.4 + 2 * (bump(t, .28, .08) + bump(t, .72, .08)) * s / Math.sin(Math.PI * .28) + .6 * bump(t, .5, .08)) * k;
    };
    const node = (a, m) => [a * dx, (a - 2 * m) * dy];
    for (let a = -1; a <= cols; a++) for (let m = -rows; m < rows; m++) {
      const y = node(a, m)[1];
      if (y > -3 * dy && y < H + 3 * dy) fills.push(carved(node(a, m), node(a, m - 1), half, 24), carved(node(a, m), node(a + 1, m), half, 24), carved(node(a, m), node(a + 1, m + 1), half, 24));
    }
    return { fills };
  },
  /* 곧은 살만 나란히 */
  nal: () => ({ bars: range(9, i => [i * W / 8, 0, i * W / 8, H, 7]) }),
  tti() {
    const bars = range(8, i => [(i + 1) * W / 9, 0, (i + 1) * W / 9, H, 4.2]), band = [18, 37, 56, 76];
    for (const y of [...band, ...range(7, i => H / 2 + (i - 3) * 20), ...band.map(y => H - y)]) bars.push([0, y, W, y, 4.2]);
    return { bars };
  },
  yong: () => ({ bars: [[W / 2, 0, W / 2, H, 6.5], [0, H / 3, W, H / 3, 6.5], [0, H * 2 / 3, W, H * 2 / 3, 6.5]] }),
  jeong: () => ({ bars: [...range(8, i => [i * W / 7, 0, i * W / 7, H, 4.8]), ...range(22, i => [0, i * H / 21, W, i * H / 21, 4.8])] }),
  /* 45도와 135도 */
  bit() {
    const n = 5, m = 15, sx = W / n, sy = H / m;
    return { bars: range(n + m + 1, i => i - n).flatMap(i => [[0, i * sy, W, (i + n) * sy, 4.8], [0, (i + n) * sy, W, i * sy, 4.8]]) };
  },
  /* 30도와 150도, 그리고 곧게 선 살 */
  soseul() {
    const n = 6, rise = H / 30, tilt = range(19, i => (i - 3) * 2 * rise);
    return { bars: [...range(n + 1, i => [i * W / n, 0, i * W / n, H, 4.6]), ...tilt.flatMap(y => [[0, y, W, y + n * rise, 4.6], [0, y + n * rise, W, y, 4.6]])] };
  },
  bitkkot() {
    const n = 4, m = 12, sx = W / n / 2, sy = H / m / 2, fills = [];
    const half = t => 2.5 + 3.6 * (bump(t, .215, .062) + bump(t, .785, .062)) + 2.3 * (bump(t, .4, .07) + bump(t, .6, .07));
    for (let i = -1; i <= 2 * n; i++) for (let j = -1; j <= 2 * m; j++) {
      const even = (i + j) % 2 === 0;
      fills.push(even ? carved([i * sx, j * sy], [(i + 1) * sx, (j + 1) * sy], half, 48) : carved([i * sx, (j + 1) * sy], [(i + 1) * sx, j * sy], half, 48));
    }
    return { fills };
  }
};

const made = {};
/** 도안의 살 목록. 한 번 만들면 다시 쓴다 */
export const lattice = kind => made[kind] ??= { bars: [], fills: [], ...DRAW[kind]() };

/** 캔버스에 그린다. 지금 색(fillStyle)으로 167 x 490 칸을 채운다 */
export function paint(g, kind) {
  const { bars, fills } = lattice(kind);
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.strokeStyle = g.fillStyle; g.lineCap = 'square';
  for (const [x0, y0, x1, y1, w] of bars) { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  if (fills.length) { g.beginPath(); for (const pts of fills) { pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); } g.fill(); }
  g.restore();
}

/** 창 한 칸의 작은 그림. paper를 주면 그 색으로 불이 켜지고, 없으면 꺼진 창. 달력과 모음에 쓴다 */
export function tile(kind, { width, height, paper = null }) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), w = c.width = width * 2, h = c.height = height * 2;
  g.fillStyle = paper ?? '#2b231d'; g.fillRect(0, 0, w, h);
  if (paper) {
    const glow = g.createRadialGradient(w / 2, h * .58, 0, w / 2, h * .58, Math.hypot(w, h) * .56);
    glow.addColorStop(0, '#fffbeecc'); glow.addColorStop(.5, '#fffbee33'); glow.addColorStop(1, '#8a4a1666');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
  }
  if (kind) {
    const fit = Math.max(w / W, h / H);
    g.scale(fit, fit); g.fillStyle = paper ? '#38230f' : '#17110d'; paint(g, kind);
  }
  return c;
}
