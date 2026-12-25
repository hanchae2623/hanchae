// gzip 풀기(RFC 1951·1952). DecompressionStream이 없는 옛 브라우저에서만 불러 쓴다.

const LEN = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_X = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_X = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** 부호 길이 목록을 (길이별 개수, 차례로 놓은 기호)로 바꾼다 */
function tree(lengths) {
  const count = new Uint16Array(16), symbol = new Uint16Array(lengths.length), at = new Uint16Array(16);
  for (const l of lengths) count[l]++;
  count[0] = 0;
  for (let i = 1; i < 16; i++) at[i] = at[i - 1] + count[i - 1];
  lengths.forEach((l, s) => { if (l) symbol[at[l]++] = s; });
  return { count, symbol };
}

export function gunzip(src) {
  if (src[0] !== 0x1f || src[1] !== 0x8b || src[2] !== 8) throw new Error('gzip');
  let p = 10; const flag = src[3];
  if (flag & 4) p += 2 + (src[p] | (src[p + 1] << 8));
  for (const bit of [8, 16]) if (flag & bit) { while (src[p++]); }
  if (flag & 2) p += 2;

  const n = src.length, size = src[n - 4] | (src[n - 3] << 8) | (src[n - 2] << 16) | (src[n - 1] << 24);
  const out = new Uint8Array(size >>> 0);
  let o = 0, hold = 0, have = 0;
  const bits = (k) => {
    while (have < k) { hold |= src[p++] << have; have += 8; }
    const v = hold & ((1 << k) - 1); hold >>>= k; have -= k; return v;
  };
  const read = (t) => {
    let code = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      code |= bits(1);
      const c = t.count[l];
      if (code - c < first) return t.symbol[index + code - first];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('gzip');
  };

  for (let last = 0; !last;) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {                                     // 줄이지 않고 담은 덩어리
      hold = have = 0;
      const len = src[p] | (src[p + 1] << 8); p += 4;
      out.set(src.subarray(p, p + len), o); o += len; p += len;
      continue;
    }
    let lit, dist;
    if (type === 1) {
      lit = tree(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
      dist = tree(new Array(30).fill(5));
    } else {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Array(19).fill(0), all = [];
      for (let i = 0; i < nc; i++) cl[ORDER[i]] = bits(3);
      const t = tree(cl);
      while (all.length < nl + nd) {
        const s = read(t);
        if (s < 16) all.push(s);
        else { const v = s === 16 ? all[all.length - 1] : 0, r = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); for (let i = 0; i < r; i++) all.push(v); }
      }
      lit = tree(all.slice(0, nl)); dist = tree(all.slice(nl));
    }
    for (let s = read(lit); s !== 256; s = read(lit)) {
      if (s < 256) { out[o++] = s; continue; }
      const len = LEN[s - 257] + bits(LEN_X[s - 257]), d = read(dist), back = DIST[d] + bits(DIST_X[d]);
      for (let i = 0; i < len; i++, o++) out[o] = out[o - back];
    }
  }
  return out;
}
