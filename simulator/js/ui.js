// 화면의 글과 단추. 상태를 받아 보여 주기만 하고, 누르면 act의 함수를 부른다.

import { pixels } from './model.js';
import { clamp } from './math.js';

const $ = (id) => document.getElementById(id);
/** 짧게 쓰는 요소 만들기: h('p.lead', {hidden:true}, '글', 요소…) */
export const h = (tag, props, ...kids) => {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) { if (v == null) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat().filter((k) => k != null && k !== false)); return e;
};
export const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('class', 'ico'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${id}`); s.append(u); return s; };
const LEAF = [17.41, 41.97, 2.46, 2.03, 0.6], PICTURE = [47.8, 50, 3.83, 4.06];      // 문 한 짝(mm): 문틀 안쪽의 너비·높이, 문틀의 옆·위아래 두께(옆에는 문틀에 붙은 살의 반쪽까지), 안쪽 모서리의 둥글기. 창살 그림이 담은 너비·높이와, 거기서 왼쪽 문짝 안쪽까지의 거리
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export class UI {
  constructor(kit, act) {
    this.kit = kit; this.act = act; this.key = ''; this.kind = Object.fromEntries(kit.kinds.map((k) => [k.id, k]));
    this.page = $('page'); if (kit.intro) { this.page.querySelector('h1').textContent = `${kit.title} 지어 보기`; this.page.querySelector('.text').textContent = kit.intro; }      // index.html에 적힌 글은 한칸 것이다
    this.intro = [...this.page.childNodes];
    this.spans(); this.transport(); this.lattices(); this.tools(); this.tabs();
    for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('click', () => act[b.dataset.act]());
  }

  // ── 시각 ↔ 슬라이더 자리. 단계마다 폭을 정해 두어 짧은 단계도 누르기 쉽다 ──
  spans() {
    const all = this.kit.steps.reduce((a, s) => a + (s.span ?? 1), 0); let x = 0;
    this.seg = this.kit.steps.map((s) => { const a = x; x += (s.span ?? 1) / all; return { a, b: x, t0: s.at[0], t1: s.at[1] }; });
  }
  posOf(t) { const s = this.seg.find((g) => t < g.t1) ?? this.seg.at(-1); return s.a + (s.b - s.a) * Math.min(1, Math.max(0, (t - s.t0) / (s.t1 - s.t0))); }
  timeAt(p) { const s = this.seg.find((g) => p < g.b) ?? this.seg.at(-1); return s.t0 + (s.t1 - s.t0) * Math.min(1, (p - s.a) / (s.b - s.a)); }

  /** 단계의 번호와 이름 */
  named(i) { return `${i ? `${i}단계 ` : ''}${this.kit.steps[i].title}`; }

  // ── 아래: 앞뒤 단계, 재생, 슬라이더 ──
  transport() {
    const { kit, act } = this, range = $('range'), marks = $('marks'), names = $('names'); this.range = range; this.play = $('play');
    this.seg.forEach((g, i) => {
      if (i) marks.append(h('i', { style: `left:${g.a * 100}%` }));
      kit.steps[i].parts?.slice(1).forEach((p) => marks.append(h('i.sub', { style: `left:${this.posOf(p.at[0]) * 100}%` })));
      const s = kit.steps[i]; names.append(h('button', { type: 'button', style: `left:${g.a * 100}%;width:${(g.b - g.a) * 100}%`, onclick: () => act.step(i), 'aria-label': this.named(i) }, s.label));
    });
    range.addEventListener('input', () => act.scrub(this.timeAt(range.value / 1000)));
    range.addEventListener('change', () => act.release());
    range.addEventListener('keydown', (e) => {
      const n = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1 }[e.key];
      if (n) { e.preventDefault(); e.stopPropagation(); act.move(n); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); act.step(e.key === 'Home' ? 0 : kit.steps.length - 1); }
    });
  }

  // ── 왼쪽 아래: 문창살 고르기 ──
  lattices() {
    const box = $('doors'); this.doors = {};
    for (const l of this.kit.lattices) {
      const bars = h('i'), input = h('input', { type: 'radio', name: 'lattice', value: l.id, onchange: () => this.act.lattice(l.id) });
      box.append(h('label', null, input, h('span.door', null, bars), h('span.nm', null, l.name))); this.doors[l.id] = { input, bars };
    }
    this.mean = $('mean');
  }
  /** 창살 그림(거리 지도)에서 문 한 짝씩 잘라 단추 그림을 만든다. 실제 문짝처럼 살이 문틀에 바로 닿게, 문틀 안쪽에 꼭 맞춰 자르고 둘레에 문틀을 두른다 */
  thumbs(img) {
    const { w, h: H, data } = pixels(img), n = this.kit.lattices.length, rows = H / n, k = 10, [W, T, FX, FY, R] = LEAF, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.round((W + FX * 2) * k); c.height = Math.round((T + FY * 2) * k);
    this.kit.lattices.forEach((l, i) => {
      const out = g.createImageData(c.width, c.height), cut = l.thumb ?? 53, at = (x, y) => data[(i * rows + Math.max(0, Math.min(rows - 1, y))) * w + Math.max(0, Math.min(w - 1, x))];
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const mx = (x + 0.5) / k - FX, my = (y + 0.5) / k - FY, qx = Math.abs(mx - W / 2) - W / 2 + R, qy = Math.abs(my - T / 2) - T / 2 + R, frame = (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R) * k + 0.5;      // 문틀 안쪽 모서리까지의 거리(px)
        const fx = ((mx + PICTURE[2]) / PICTURE[0]) * w - 0.5, fy = ((my + PICTURE[3]) / PICTURE[1]) * rows - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, d = (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
        out.data[(y * c.width + x) * 4 + 3] = clamp(Math.max(frame, (cut + 6 - d) / 12)) * 255;
      }
      g.putImageData(out, 0, 0); const url = `url(${c.toDataURL()})`, s = this.doors[l.id].bars.style; s.webkitMaskImage = url; s.maskImage = url;
    });
  }

  tools() { this.tool = Object.fromEntries([...document.querySelectorAll('[data-tool]')].map((b) => [b.dataset.tool, b])); for (const [k, b] of Object.entries(this.tool)) b.addEventListener('click', () => this.act[k]()); }
  tabs() { this.tab = [...document.querySelectorAll('[data-tab]')]; for (const b of this.tab) b.addEventListener('click', () => this.act.tab(b.dataset.tab)); }

  // ── 왼쪽 글 ──
  chips(list, sel) { return h('ul.uses', null, list.map(([id, n]) => h('li', null, h('button', { type: 'button', 'data-kind': id, 'aria-pressed': String(sel === id), onclick: () => this.act.select(id) }, this.kind[id].name, n && h('small', null, `${n}개`))))); }
  video(at) { return h('a.link', { href: `${this.kit.video}?t=${at}`, target: '_blank', rel: 'noopener' }, icon('film'), '조립 영상 ', h('span.num', null, clock(at)), '부터 보기'); }

  stepPage(s, n, part, ended) {
    const { kit, act } = this, last = n === kit.steps.length - 1, next = kit.steps[n + 1], kinds = s.uses === 'all' ? kit.kinds.map((k) => [k.id, k.count]) : s.uses;
    return [
      h('p.count', null, n ? [h('b.num', null, String(n)), h('span.num', null, ` / ${kit.steps.length - 1}`)] : '짓기 전에'),
      h('h2', null, s.title),
      s.parts ? h('ol.subs', null, s.parts.map((p, i) => h('li', { className: i === part ? 'now' : '', 'aria-current': i === part ? 'step' : null }, h('span.num', null, p.id), h('p', null, p.text)))) : h('p.text', null, s.text),
      s.note && h('p.note', null, h('b', null, '확인할 점'), s.note),
      kinds.length > 0 && [h('p.cap', null, n ? '이번에 쓰는 부재' : `모두 ${kit.total}개`), this.chips(kinds, this.sel)],
      last && ended && h('p.text.fin', null, '한 채가 다 지어졌어요. 문창살을 바꿔 보거나 지붕을 열어 안쪽도 살펴보세요.'),
      h('div.acts', null,
        next ? h('button.btn.btn-fill', { type: 'button', onclick: () => act.move(1) }, n ? '다음 단계' : '짓기 시작', h('span.to', null, next.title)) : [h('a.btn.btn-fill', { href: kit.shop }, `${kit.title} 보기`), h('button.btn.btn-line', { type: 'button', onclick: () => act.start() }, '처음부터 다시')],
      ),
      this.video(s.parts ? s.parts[part].video : s.video),
    ];
  }
  /** 분해도를 얼마나 펼칠지 */
  spreadBar(spread) {
    const out = h('output.num', null, `${Math.round(spread * 100)}%`), bar = h('input', { type: 'range', min: 0, max: 100, value: Math.round(spread * 100), id: 'spread', oninput: () => { out.textContent = `${bar.value}%`; bar.style.setProperty('--p', `${bar.value}%`); this.act.spread(bar.value / 100); } }); bar.style.setProperty('--p', `${bar.value}%`);
    return h('div.spread', null, h('label', { htmlFor: 'spread' }, '펼침'), bar, out);
  }
  explodePage(spread) {
    return [
      h('p.count', null, `부재 ${this.kit.total}개, ${this.kit.kinds.length}종류`), h('h2', null, '분해도'),
      h('p.text', null, '어느 부재가 어디에 들어가는지 펼쳐서 보여 드려요. 이름을 누르면 그 부재가 밝아져요.'),
      this.spreadBar(spread),
      this.chips(this.kit.kinds.map((k) => [k.id, k.count]), this.sel),
      h('div.acts', null, h('button.btn.btn-line', { type: 'button', onclick: () => this.act.explode() }, '다시 모으기')),
    ];
  }
  openPage() {
    const o = this.kit.open;
    return [h('p.count', null, '집 안쪽'), h('h2', null, o.title), h('p.text', null, o.text), h('p.note', null, h('b', null, '확인할 점'), o.note), h('div.acts', null, h('button.btn.btn-line', { type: 'button', onclick: () => this.act.roof() }, '지붕 닫기'))];
  }
  soonPage(k) {
    return [h('p.count', null, '출시 예정'), h('h2.big', null, `볕채 ${k.name}`), h('p.text', null, k.soon), h('div.acts', null, h('button.btn.btn-fill', { type: 'button', onclick: () => this.act.tab(this.kit.id) }, `${this.kit.title} 지어 보기`))];
  }

  /** 상태가 바뀔 때마다 부른다 */
  update(s) {
    const { kit } = this, key = s.soon ? 'soon' : s.look ?? (s.mode === 'intro' ? 'intro' : `${s.step}.${s.part}.${s.step === kit.steps.length - 1 && s.ended}`);
    this.sel = s.sel;
    if (key !== this.key) {
      const first = !this.key, group = (k) => k.split('.')[0], fresh = group(key) !== group(this.key); this.key = key;
      if (!(first && key === 'intro')) {
        this.page.replaceChildren(...(s.soon ? this.soonPage(s.soon) : s.look === 'explode' ? this.explodePage(s.spread) : s.look === 'open' ? this.openPage() : key === 'intro' ? this.intro : this.stepPage(kit.steps[s.step], s.step, s.part, s.ended)).flat(2).filter(Boolean));
        const now = !fresh && this.page.querySelector('.now'); if (now) this.page.scrollTo({ top: now.offsetTop - this.page.clientHeight / 3, behavior: 'smooth' });      // 낮은 화면에서 지금 하는 일이 보이게
        if (fresh) { this.page.classList.remove('in'); void this.page.offsetWidth; this.page.classList.add('in'); this.page.scrollTop = 0; if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' }); }
      }
      if (!first) $('say').textContent = s.soon ? `볕채 ${s.soon.name}, 출시 예정` : s.look === 'explode' ? '분해도' : s.look === 'open' ? '지붕을 열었어요' : key === 'intro' ? '다 지은 모습' : this.named(s.step);
    }
    for (const b of this.page.querySelectorAll('[data-kind]')) b.setAttribute('aria-pressed', String(b.dataset.kind === s.sel));
    document.body.dataset.mode = s.soon ? 'soon' : s.look ?? s.mode;
    const on = { explode: s.look === 'explode', roof: s.look === 'open', lamp: s.lamp, ink: s.ink };
    for (const [k, v] of Object.entries(on)) this.tool[k].setAttribute('aria-pressed', String(v));
    this.tool.home.disabled = !s.moved;
    for (const b of this.tab) b.setAttribute('aria-selected', String(b.dataset.tab === s.tab));
    this.chosen(s.lattice);
    this.dock(s, s.mode === 'build' && !s.look);
    $('prev').disabled = s.mode === 'intro' || s.step === 0; $('next').disabled = s.mode === 'build' && s.step === kit.steps.length - 1;
    this.range.setAttribute('aria-valuetext', s.mode === 'intro' ? '시작 전' : this.named(s.step));
    this.tell(s);
  }
  /** 고른 문창살과 그 뜻 */
  chosen(id) {
    if (this.lat === id) return; const l = this.kit.lattices.find((x) => x.id === id); this.lat = id; this.doors[id].input.checked = true;
    this.mean.replaceChildren(h('b', null, `${l.name}, ${l.theme}`), h('span', null, `${l.line}. ${l.shape}`));
  }
  /** 재생 막대 옆의 단추. building이면 지금 단계의 이름을 짚는다 */
  dock(s, building) {
    [...$('names').children].forEach((b, i) => { if (building && i === s.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    if (this.playing !== s.playing) { this.playing = s.playing; this.play.setAttribute('aria-label', s.playing ? '멈춤' : '이어서 재생'); this.play.querySelector('use').setAttribute('href', s.playing ? '#i-pause' : '#i-play'); }
  }

  /** 짚은 부재의 설명, 없으면 조작 안내 */
  tell(s) {
    const k = this.kind[s.hover ?? s.sel], built = !s.look && (s.mode === 'intro' || s.ended), key = k ? `${k.id}${s.sel === k.id}` : `hint.${s.look}.${built}.${s.touched}.${s.pulled}.${s.lifting}`; if (key === this.told) return; this.told = key;
    const turn = s.touched ? '' : matchMedia('(pointer: coarse)').matches ? '한 손가락으로 돌리고 두 손가락으로 확대해요.' : '끌어서 돌리고 휠로 확대해요.';      // 한 번이라도 만졌으면 거둔다
    const more = s.look === 'open' ? (s.pulled ? '' : '지붕을 잡아 아래로 끌면 닫혀요.') : built ? (s.pulled ? '' : '지붕을 잡아 위로 끌면 열려요.') : s.look || s.touched ? '' : '부재를 누르면 이름이 나와요.';
    const hint = s.soon || s.lifting ? '' : this.plain ? '이 기기에서는 3D 화면을 열 수 없어 그림으로 보여 드려요.' : s.look === 'open' ? more : `${turn} ${more}`.trim();
    $('tell').replaceChildren(...(k ? [h('b', null, k.name, h('small', null, `${k.count}개`)), h('span', null, k.about), s.sel === k.id && !(s.mode === 'build' && !s.look && s.step === k.step) && h('button.link', { type: 'button', onclick: () => this.act.step(k.step) }, `${k.step}단계 보기`)].filter(Boolean) : [h('span', null, hint)]));
  }

  /** 매 장면 부른다 */
  time(s) {
    const p = s.mode === 'intro' ? 0 : this.posOf(s.t); if (Math.abs(p - this.p) < 2e-4) return; this.p = p;
    $('track').parentElement.style.setProperty('--p', `${p * 100}%`); if (document.activeElement !== this.range || !s.dragging) this.range.value = Math.round(p * 1000);
  }

  loading(done, all) { $('bar').style.transform = `scaleX(${done / all})`; }
  ready() { document.body.classList.add('ready'); }
  fail() { this.plain = true; this.told = null; }
}
