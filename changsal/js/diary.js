/**
 * 하루 한 편 뽑기와 기록.
 *
 * 창살 열두 가지와 볕 다섯 가지를 짝지은 예순 편을 기기마다 다른 차례로 세워 두고 날마다 하나씩 꺼낸다.
 *   - 열이틀이면 창살 열두 가지를, 예순 날이면 예순 편을 빠짐없이 만난다
 *   - 이틀 이어서 같은 창살이나 같은 볕이 나오지 않는다
 *   - 맨 처음에는 언제나 아침볕이 든다
 * 기록은 이 기기의 localStorage에만 남고 어디로도 보내지 않는다.
 */
import { SALS, LIGHTS } from './fortunes.js';

const KEY = 'changsal-unse';
const KINDS = Object.keys(SALS), LIGHT_NAMES = Object.keys(LIGHTS);
const ROUND = KINDS.length;                             // 열이틀
export const CYCLE = ROUND * LIGHT_NAMES.length;        // 예순 날

/** 1970년 1월 1일부터 센 날 수. 시계가 놓인 곳의 날짜로 센다 */
export const dayNumber = date => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);

/* 씨앗이 같으면 언제나 같은 차례로 나오는 난수 (mulberry32) */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 2 ** 32;
  };
}
function shuffle(list, roll) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
/* 바로 앞의 것과 창살도 볕도 다르게 늘어놓는다. 막히면 한 걸음 되짚어 다른 것을 놓아 본다 */
function lineUp(rest, before) {
  if (!rest.length) return [];
  for (const next of rest) {
    if (before && (next[0] === before[0] || next[1] === before[1])) continue;
    const tail = lineUp(rest.filter(x => x !== next), next);
    if (tail) return [next, ...tail];
  }
  return null;
}

const made = new Map();
/** 예순 날의 차례. turn은 몇 바퀴째인지 */
export function cycle(seed, turn) {
  const key = `${seed}/${turn}`;
  if (made.has(key)) return made.get(key);
  const roll = dice(seed + turn * 7919), out = [];
  let before = turn ? cycle(seed, turn - 1).at(-1) : null;
  // 창살마다 볕의 출발점을 고루 나눠 주고 열이틀마다 한 칸씩 옮기면 창살마다 다섯 볕을 한 번씩 만난다
  const from = shuffle(KINDS.map((_, i) => i % LIGHT_NAMES.length), roll), lights = shuffle(LIGHT_NAMES, roll);
  for (let r = 0; r < LIGHT_NAMES.length; r++) {
    const round = shuffle(KINDS.map((kind, i) => [kind, lights[(from[i] + r) % lights.length]]), roll);
    if (!turn && !r) round.sort((a, b) => (b[1] === 'morning') - (a[1] === 'morning'));
    out.push(...lineUp(round, before));
    before = out.at(-1);
  }
  made.set(key, out);
  return out;
}
export const pick = (seed, index) => cycle(seed, Math.floor(index / CYCLE))[index % CYCLE];

/** 친구가 보낸 주소의 끝(#kkot-morning)을 읽는다. 모르는 값이면 null */
export function fromHash(hash) {
  const [kind, light, more] = hash.replace(/^#/, '').split('-');
  return !more && Object.hasOwn(SALS, kind) && Object.hasOwn(LIGHTS, light ?? '') ? [kind, light] : null;
}

/** 달력 한 장. 첫 주의 빈칸은 null */
export function month(year, m, log) {
  const lead = new Date(year, m, 1).getDay(), days = new Date(year, m + 1, 0).getDate();
  return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => {
    const day = dayNumber(new Date(year, m, i + 1));
    return { date: i + 1, day, met: log[day]?.split('-') ?? null };
  })];
}

/** 기록장. storage()는 localStorage를 돌려주는 함수 (막힌 화면에서는 부르기만 해도 오류가 난다) */
export function openDiary(storage, today, random = Math.random) {
  let saved = null;
  try { saved = JSON.parse(storage().getItem(KEY)); } catch { /* 처음이거나 저장이 막힌 화면 */ }
  const seed = saved?.seed ?? 1 + Math.floor(random() * 2 ** 31);
  const first = saved?.first <= today ? saved.first : today;           // 시계를 뒤로 돌렸으면 오늘부터 다시 센다
  // 첫 판은 { met: { 창살: 날 } }로 적었다. 볕은 적지 않았으므로 창살만 옮긴다
  const log = saved?.log ?? Object.fromEntries(Object.entries(saved?.met ?? {}).map(([kind, day]) => [day, kind]));
  const save = () => { try { storage().setItem(KEY, JSON.stringify({ seed, first, log })); } catch { /* 저장이 막혀도 운세는 볼 수 있다 */ } };
  save();
  return {
    log,
    /** 오늘의 창. ahead는 며칠 뒤를 미리 볼지 */
    pick: (ahead = 0) => pick(seed, today - first + ahead),
    /** 오늘 창을 이미 열었나 */
    get opened() { return log[today] === this.pick().join('-'); },
    keep() { log[today] = this.pick().join('-'); save(); },
    /** 지금까지 만난 창살 */
    get met() { return new Set(Object.values(log).map(x => x.split('-')[0])); }
  };
}
