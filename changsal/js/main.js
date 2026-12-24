/**
 * 오늘의 창살 운세. 화면의 흐름을 맡는다.
 *
 * 지금 어디인지는 body[data-scene]에 적는다. 보이고 감추는 일은 style.css가 한다.
 *   load   그림을 읽는 중
 *   dark   불 꺼진 방. 손을 기다린다
 *   lit    불이 번진다
 *   named  벽에 오늘의 창살 이름이 뜬다
 *   open   창이 열린다
 *   read   창밖 풍경과 글
 */
import { closeup } from './camera.js';
import { dayNumber, fromHash, openDiary } from './diary.js';
import { SALS, LIGHTS } from './fortunes.js';
import { carryLamp } from './lamp.js';
import { watchPace } from './pace.js';
import { $, hangCalendar, hangKinds, write } from './page.js';
import { openPlain } from './plain.js';
import { openRoom } from './room.js';
import { LIVE, shareButtons } from './share.js';
import { BEATS, pose } from './timeline.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const now = new Date(), today = dayNumber(now);
const date = now.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
const diary = openDiary(() => localStorage, today);

let shown;                               // 지금 걸린 창 { kind, light, from }. from은 today(오늘), friend(친구가 보낸 창), sample(미리보기)
let scene;                               // 지금 장면
let clock = 0, pace = 1;                 // 시간표의 시각(초)과 빠르기
let outdoors = false;                    // 창밖 풍경을 다 읽었나

/* ---------- 창 걸기 ---------- */

/* 창을 걸고 불 꺼진 방으로 간다. 이미 연 창(opened)이면 바로 글을 보여 준다 */
async function hang(kind, light, from, opened = false) {
  const mine = shown = { kind, light, from };
  write(shown, date);
  outdoors = false;
  scrollTo(0, 0);
  const view = room.hang(kind, light).catch(console.error);         // 풍경을 못 읽으면 하늘빛만 보인다
  [clock, pace] = opened ? [BEATS.end, 1] : [0, 1];
  go(opened ? 'read' : 'dark');
  await view;
  if (shown === mine) { outdoors = true; stir(); }
}
const hangToday = () => hang(...diary.pick(), 'today', diary.opened);

function go(next) {
  if (scene === next) return;
  document.body.dataset.scene = scene = next;
  if (next === 'read') read();
}
function read() {
  if (shown.from === 'today') diary.keep();
  if (shown.from !== 'friend') {
    hangCalendar(now, today, diary.log);
    hangKinds(shown, diary.met.add(shown.kind));
  }
  $('close').replaceChildren(room.picture(1040, 624, closeup(1040), { ...pose(BEATS.open), vignette: 0, motes: 0 }));
  $('head').focus({ preventScroll: true });
}

/* ---------- 불 붙이기 ---------- */

let lampAt, fireAt;                      // 등불이 있는 곳, 불을 댄 곳 (벽 위의 자리)
const inWindow = ([x, y]) => [Math.min(530, Math.max(174, x)), Math.min(842, Math.max(370, y))];

/* 불을 붙인다. 이미 타고 있으면 서둘러 넘긴다 */
function touch(at = lampAt) {
  if (scene === 'dark') {
    fireAt = at;
    clock = calm.matches ? BEATS.end : .001;
    go(calm.matches ? 'read' : 'lit');
  } else if (scene !== 'read' && clock > .4) pace = 5;
}

/* 손을 뗀 자리에 불이 붙는다. 자판과 읽어 주는 기기는 click만 보낸다 */
let released = -Infinity;
$('touch').addEventListener('pointerup', e => {
  if (e.button || calm.matches) return;                // 움직임을 줄인 화면은 곧바로 글로 바뀌므로 click까지 기다린다
  released = performance.now();
  touch(inWindow(room.wall(e.clientX, e.clientY)));
});
$('touch').addEventListener('click', () => { if (performance.now() - released > 700) touch(); });

/* ---------- 그리기 ---------- */

let last = 0, painted = 0, stirred = 0;                // 이번 장면, 마지막으로 그린 때, 마지막으로 손이 닿은 때
const stir = () => { stirred = performance.now(); };
for (const what of ['pointermove', 'pointerdown', 'scroll', 'keydown']) addEventListener(what, stir, { passive: true });

function tick(time) {
  requestAnimationFrame(tick);
  const took = (time - last) / 1000, dt = Math.min(.25, took);
  last = time;
  if (clock > 0 && clock < BEATS.end) {
    clock = Math.min(clock + dt * pace, outdoors ? BEATS.end : BEATS.open);      // 풍경이 늦으면 창 앞에서 기다린다
    if (scene !== 'read') go(['read', 'open', 'name'].find(beat => clock >= BEATS[beat])?.replace('name', 'named') ?? 'lit');
  } else if (resting(time)) return;
  if (scene !== 'read') gauge(took);
  show(dt);
}
/* 오래 가만히 있으면 쉰다. 글을 읽는 동안에는 천천히 그리고, 창이 화면 밖에 있으면 그리지 않는다 */
function resting(time) {
  if (time - stirred > 60000) return true;
  return scene === 'read' && (time - painted < 30 || $('sky').getBoundingClientRect().bottom < 0);
}
function show(dt = 0) {
  const { lamp: at, sway } = lamp.step(last, dt);
  [painted, lampAt] = [last, at];
  room.draw(pose(clock), calm.matches ? {} : { time: last / 1000, lamp: at, sway, fireAt: fireAt ?? at });
}

/* 화면 크기에 맞춘다. 방이 놓인 자리를 style.css에도 알려 준다 */
let fitted;
async function fit() {
  const sky = $('sky').getBoundingClientRect(), view = { x: 0, y: 0, width: sky.width, height: sky.height };
  const frame = { width: $('scene').clientWidth, height: $('room').clientHeight, tall: $('scene').clientHeight, view };
  const size = JSON.stringify([frame, devicePixelRatio]);
  if (size === fitted) return;
  fitted = size;
  await room.resize(frame);
  if (last) show();
  const { shut, open } = room.window;
  const places = {
    left: shut.left, top: shut.top, bottom: shut.top + shut.height,
    'sky-x': open.left + open.width * .1, 'sky-y': open.top + open.height * .09, 'sky-w': open.width * .7
  };
  for (const [name, px] of Object.entries(places)) document.documentElement.style.setProperty(`--${name}`, `${Math.round(px)}px`);
}

/* ---------- 시작 ---------- */

/* 미리보기에서만: 창살과 볕을 골라 열어 본다 */
if (!LIVE) {
  for (const [id, from] of [['sampleKind', SALS], ['sampleLight', LIGHTS]]) $(id).replaceChildren(...Object.entries(from).map(([value, { name }]) => new Option(name, value)));
  $('sample').onsubmit = e => { e.preventDefault(); hang($('sampleKind').value, $('sampleLight').value, 'sample'); };
  $('sample').hidden = false;
}

async function openAny(canvas) {
  try {
    const room = await openRoom(canvas);
    if (room) return room;
  } catch (error) { console.error(error); }
  const fresh = canvas.cloneNode();                    // WebGL로 열었던 캔버스에는 다른 방법으로 그릴 수 없다
  canvas.replaceWith(fresh);
  return openPlain(fresh);
}
const room = await openAny($('scene'));
const lamp = carryLamp($('touch'), (x, y) => inWindow(room.wall(x, y)));
const gauge = watchPace(room);
await fit();

const openHash = () => { const sent = fromHash(location.hash); if (sent) hang(...sent, 'friend'); return sent; };
if (!openHash()) hangToday();
addEventListener('hashchange', openHash);
new ResizeObserver(fit).observe($('scene'));
addEventListener('resize', fit);

$('own').onclick = () => { history.replaceState(null, '', location.pathname + location.search); hangToday(); };
$('again').onclick = () => hang(shown.kind, shown.light, shown.from);
shareButtons(() => ({ room, date, ...shown }));

/* 열어 둔 채 날이 바뀌었으면 오늘의 창으로 다시 연다 */
const comeBack = () => { stir(); if (!document.hidden && dayNumber(new Date()) !== today) location.reload(); };
document.addEventListener('visibilitychange', comeBack);
addEventListener('pageshow', comeBack);
requestAnimationFrame(tick);
