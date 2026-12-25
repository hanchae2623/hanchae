// 모델 파일 읽기.
// model.json = { note, gzip: base64(gzip([u32 머리말 길이][머리말 JSON][정렬][흐름들])) }. 흐름의 자리와 형은 머리말의 streams에 적혀 있다.

const TYPES = { i16: Int16Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array };

async function unzip(res) {
  const text = atob((await res.json()).gzip), raw = new Uint8Array(text.length); for (let i = 0; i < raw.length; i++) raw[i] = text.charCodeAt(i);
  if (typeof DecompressionStream === 'undefined') return (await import('./inflate.js')).gunzip(raw).buffer;      // 옛 브라우저
  return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** 앞값과의 차이(지그재그, 성분별로 나눠 담음)를 원래 값으로 되돌린다 */
function decode(bytes, { o, n, k, t }) {
  const wide = t.endsWith('16'), out = new TYPES[t](n * k), len = n * k;
  for (let c = 0; c < k; c++) {
    let v = 0;
    for (let i = 0, s = o + c * n; i < n; i++, s++) {
      const z = wide ? bytes[s] | (bytes[s + len] << 8) : bytes[s];
      v += z & 1 ? -((z + 1) >> 1) : z >> 1;
      out[i * k + c] = v;
    }
  }
  return out;
}

export async function loadModel(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const buf = await unzip(res);
  onProgress?.();
  const size = new DataView(buf).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)));
  const bytes = new Uint8Array(buf, 4 + size), get = (name) => decode(bytes, meta.streams[name]);
  const model = { meta, scale: 1 / meta.scale, pos: get('pos'), nrm: get('nrm'), uv: get('uv'), mat: get('mat'), idx: get('idx'), lines: get('lines'), parts: {}, order: [], lattices: {} };
  for (const p of meta.parts) { model.parts[p.id] = { id: p.id, start: p.i[0], count: p.i[1], line: p.l[0], lines: p.l[1], min: p.box[0], max: p.box[1], center: p.box[0].map((a, i) => (a + p.box[1][i]) / 2) }; model.order.push(p.id); }
  for (const l of meta.lattices) model.lattices[l.id] = { id: l.id, count: l.n, pos: get(`${l.id}.pos`), nrm: get(`${l.id}.nrm`), idx: get(`${l.id}.idx`), lines: get(`${l.id}.lines`) };
  return model;
}

export async function loadImage(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const blob = await res.blob();
  try { return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch { /* 옛 브라우저 */ }
  return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(blob); });
}

/** 그림의 한 채널만 꺼낸다 */
export function pixels(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, out = new Uint8Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
  return { w: c.width, h: c.height, data: out };
}
