/** 운세 글과 달력, 창살 모음을 화면에 적는다. 무엇을 언제 보일지는 main.js가 정한다 */
import { month } from './diary.js';
import { DETAIL, PARTS } from './detail.js';
import { SALS, LIGHTS } from './fortunes.js';
import { tile } from './lattice.js';
import { LIGHT, sheetColor } from './light.js';

const SHOP = 'https://hanchae.site/byeotchae-hankan/?utm_source=changsal-unse';
const PRODUCTS = ['wanja', 'guigap', 'aja', 'sutdae', 'kkot'];             // 볕채 한칸에서 고를 수 있는 창살
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한'];

export const $ = id => document.getElementById(id);

/* 요소 하나를 만든다. text는 글이 되고 나머지는 그대로 속성이 된다 */
function make(tag, { text = '', ...attributes } = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value) el.setAttribute(name, value);
  el.append(text, ...children);
  return el;
}

/* 이름과 글의 짝을 dl에 넣을 꼴로 만든다. 글이 없는 짝은 뺀다 */
const list = pairs => pairs.filter(([, text]) => text).map(([name, text]) => make('div', {}, make('dt', { text: name }), make('dd', { text })));

/* 제목은 글자마다 차례로 떠오르게 나눠 담고, 읽어 주는 기기에는 한 문장으로 들려준다 */
function writeHead(lines) {
  let order = 0;
  const letter = text => make('span', { text, style: `--i:${order++}` });
  $('head').replaceChildren(...lines.map(line => make('div', { 'aria-hidden': 'true' }, ...[...line].map(letter))));
  $('head').setAttribute('aria-label', lines.join(' '));
}

/** 오늘(또는 친구가 보낸) 창의 글을 적는다 */
export function write({ kind, light, from }, today) {
  const sal = SALS[kind], sun = LIGHTS[light], [head, say, todo] = sal.f[light], friend = from === 'friend';
  const [more, ...parts] = DETAIL[kind][light], care = parts.pop();
  const name = `${sal.theme}의 ${sal.name}`;
  const texts = {
    today: friend ? '친구가 연 창입니다' : today,
    date: friend ? '친구가 보낸 창' : today,
    name, line: sun.line, say, more, todo, when: sun.when, side: sun.side,
    meaning: `${sal.name}에 담긴 뜻`
  };
  for (const [id, text] of Object.entries(texts)) $(id).textContent = text;
  writeHead(head);
  $('caption').replaceChildren(make('b', { text: name }), make('span', { text: `${sun.name}이 들었습니다` }));
  $('color').replaceChildren(make('i', { style: `background:${sal.color[1]}` }), sal.color[0]);
  $('parts').replaceChildren(...list(PARTS.map((part, i) => [part, parts[i]])));
  $('care').replaceChildren(make('b', { text: '조심할 점' }), ` ${care}`);
  $('sense').replaceChildren(...list([['생김새', sal.look], ['쓰인 곳', sal.used], ['무늬 이야기', sal.tale], [`한채가 담은 마음, ${sal.theme}`, sal.ours]]));
  $('refs').replaceChildren('참고', ...sal.refs.map(([text, href]) => make(href ? 'a' : 'span', { text, href, ...href && { target: '_blank', rel: 'noopener' } })));
  $('sky').classList.toggle('light', LIGHT[light].ink === 'light');
  document.documentElement.style.setProperty('--sheet', sheetColor(light));

  const ours = PRODUCTS.includes(kind);
  $('shop').href = SHOP;
  $('shopImg').src = `img/p-${ours ? kind : 'wanja'}.webp`;
  $('shopHead').textContent = `${ours ? `${sal.name} 창에 불이 들어오는` : '창살을 골라 불을 켜는'} 볕채\u00a0한칸`;
  $('shopText').textContent = '손으로 조립하는 작은 한옥 조명입니다.' + (ours ? '' : ' 완자살, 귀갑살, 아자살, 숫대살, 꽃살 가운데 고릅니다.');

  $('mine').hidden = friend;
  $('theirs').hidden = !friend;
  for (const id of ['diary', 'dozen']) $(id).parentElement.hidden = friend;
}

/** 이번 달 달력. 창을 연 날마다 작은 창에 불이 켜져 있다 */
export function hangCalendar(now, today, log) {
  const days = month(now.getFullYear(), now.getMonth(), log), lit = days.filter(day => day?.met).length;
  $('diary').textContent = `${now.getMonth() + 1}월에 불을 켠 날`;
  $('days').textContent = lit > 1 ? `이번 달에 창 ${lit}칸을 밝혔습니다.` : '첫 불을 켰습니다. 날마다 한 칸씩 밝아집니다.';

  const cell = day => {
    if (!day) return make('li', { 'aria-hidden': 'true' });
    const mark = [day.met && 'lit', day.day === today && 'now'].filter(Boolean).join(' ');
    if (!day.met) return make('li', { class: mark }, make('span', { class: 'off' }), String(day.date));
    const [kind, light = 'morning'] = day.met, pane = tile(kind, { width: 48, height: 60, paper: LIGHT[light].paper });
    pane.setAttribute('role', 'img');
    pane.setAttribute('aria-label', SALS[kind].name);
    return make('li', { class: mark }, pane, String(day.date));
  };
  $('calendar').replaceChildren(...[...'일월화수목금토'].map(text => make('li', { text, class: 'week' })), ...days.map(cell));
}

/** 창살 열두 가지. 만난 창살에는 불이 켜져 있고, 누르면 뜻을 보여 준다 */
export function hangKinds({ kind: current, light }, met) {
  const paper = LIGHT[light].paper;
  $('count').textContent = met.size < 12
    ? `${COUNT[met.size]} 가지를 만났습니다. 날마다 하나씩, 열이틀이면 모두 만납니다.`
    : '모두 만났습니다. 볕이 바뀌면 같은 창살도 다른 이야기를 합니다.';

  const tell = kind => {
    const { name, theme, mean } = SALS[kind], known = met.has(kind);
    for (const button of $('kinds').querySelectorAll('button')) button.setAttribute('aria-pressed', button.dataset.kind === kind);
    $('about').replaceChildren(
      make('b', { text: known ? `${theme}의 ${name}` : name }),
      known ? ` ${mean}` : ' 아직 불이 켜지지 않은 창입니다. 만나는 날 뜻을 알려 드립니다.');
  };
  $('kinds').replaceChildren(...Object.keys(SALS).map(kind => {
    const known = met.has(kind), pane = tile(kind, { width: 108, height: 144, paper: known ? paper : null });
    const button = make('button', { class: known ? 'lit' : 'dark', 'data-kind': kind }, pane, SALS[kind].name);
    button.onclick = () => tell(kind);
    return make('li', {}, button);
  }));
  tell(current);
}

/** 아래쪽에 잠깐 뜨는 알림 */
export function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').hidden = true; }, 2600);
}
