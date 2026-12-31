// 칸 더하기 화면의 글과 단추. 재생 막대와 문창살 고르기는 js/ui.js의 것을 그대로 쓴다.

import { UI, h } from '../ui.js';
import { BOARD, MAX, alike, canAdd, cells, count, has, shapes } from './plan.js';

const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
const drawing = (w, h, d) => { const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', d); svg.append(path); return svg; };
/** 위에서 내려다본 칸 모양을 작은 그림으로 */
function sketch(bits) {
  const all = cells(bits), [c0, c1, r0, r1] = [0, 1].flatMap((k) => { const v = all.map((a) => a[k]); return [Math.min(...v), Math.max(...v)]; }), x = 18 - (c1 - c0 + 1) * 5.5, y = 18 - (r1 - r0 + 1) * 5.5;
  return drawing(36, 36, all.map(([c, r]) => `M${x + (c - c0) * 11} ${y + (r - r0) * 11}h11v11h-11z`).join(''));
}

export class KanUI extends UI {
  constructor(kit, act) {
    super(kit, act); this.cells = []; this.at = 12; this.own = Object.fromEntries(['many', 'full', 'undo', 'sameroof'].map((id) => [id, $(id)]));      // 다른 글로 바뀌면 화면에서 빠지므로 미리 잡아 둔다
    // 모양 고르기
    this.shapes = shapes.map((s) => { const b = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => act.shape(s.id) }, sketch(s.bits), h('span', null, s.name)); $('shapes').append(b); return { ...s, b }; });
    // 칸 배치판: 화살표로 옮겨 다니고, 누르면 칸을 놓거나 뺀다
    for (let r = 0; r < BOARD; r++) for (let c = 0; c < BOARD; c++) {
      const i = this.cells.length, b = h('button', { type: 'button', tabIndex: -1, onclick: () => { this.at = i; act.cell(c, r); }, onkeydown: (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const x = c + d[0], y = r + d[1]; if (x >= 0 && y >= 0 && x < BOARD && y < BOARD) this.reach(y * BOARD + x); } });
      $('board').append(b); this.cells.push({ c, r, b });
    }
    // 지붕 모양
    this.roofs = Object.fromEntries(kit.roofs.map((o) => { const input = h('input', { type: 'radio', name: 'roof', value: o.id, onchange: () => act.style(o.id) }); $('roofs').append(h('label', null, input, drawing(34, 20, o.shape), h('span', null, o.name))); return [o.id, input]; }));
  }

  named(i) { return `${i + 1}단계 ${this.kit.steps[i].title}`; }
  /** 판에서 자판으로 짚고 있는 칸을 옮긴다 */
  reach(i) { this.cells[this.at].b.tabIndex = -1; this.at = i; const { b } = this.cells[i]; b.tabIndex = 0; b.focus(); }

  // ── 왼쪽 글 ──
  /** 부재 이름 단추. 지금 집에 없는 부재(뜬창방, 충량 따위)는 뺀다 */
  kindsOf(ids) { return this.chips(ids.filter((id) => this.has(id)).map((id) => [id]), this.sel); }
  has(kind) { return !this.kinds || this.kinds.split(',').includes(kind); }
  button(text, run, line) { return h(`button.btn.btn-${line ? 'line' : 'fill'}`, { type: 'button', onclick: run }, text); }
  stepPage(s) {
    const { kit, act } = this, last = s.step === kit.steps.length - 1, o = kit.steps[s.step], next = kit.steps[s.step + 1];
    if (s.apart) {
      return [
        h('p.count', null, '분해하기'), h('h2', null, s.bare ? '기둥만 남았어요' : o.off), h('p.text', null, s.bare ? '재생 막대를 오른쪽으로 밀면 부재가 하나씩 돌아와요.' : o.undo), !s.bare && o.uses.length > 0 && this.kindsOf([...o.uses].reverse()),
        h('div.acts', null, s.bare ? this.button('다시 짓기', act.start) : this.button(s.playing ? '멈추기' : '이어서 분해하기', act.toggle, s.playing), this.button('칸 더하기', act.edit, true)),
      ];
    }
    return [
      h('p.count', null, h('b.num', null, String(s.step + 1)), h('span.num', null, ` / ${kit.steps.length}`)), h('h2', null, o.title),
      h('p.text', null, [o.text, ...Object.entries(o.more ?? {}).flatMap(([k, v]) => (this.kinds && this.has(k) ? [v] : [])), ...(o.corner && s.corner ? [o.corner] : [])].join(' ')), o.uses.length > 0 && this.kindsOf(o.uses),
      last && s.ended && h('p.text.fin', null, `${s.many}칸 집이 다 지어졌어요. 칸을 더 더하거나 다시 분해해 보세요.`),
      h('div.acts', null, last ? [this.button('칸 더하기', act.edit), this.button('분해하기', act.apart, true)] : h('button.btn.btn-fill', { type: 'button', onclick: () => act.move(1) }, '다음 단계', h('span.to', null, next.title))),
    ];
  }
  explodePage(s) {
    return [
      h('p.count', null, `${s.many}칸 집`), h('h2', null, '분해도'), h('p.text', null, '어느 부재가 어디에 들어가는지 펼쳐서 보여 드려요. 이름을 누르면 그 부재가 밝아져요.'),
      this.spreadBar(s.spread), this.kindsOf(this.kit.kinds.map((k) => k.id)),
      h('div.acts', null, this.button('순서대로 분해하기', this.act.apart), this.button('다시 모으기', this.act.explode, true)),
    ];
  }
  openPage(s) {
    return [
      h('p.count', null, `${s.many}칸 집 안쪽`), h('h2', null, '지붕 열기'), h('p.text', null, `지붕을 들어내면 보와 대공, 종장여가 드러나요.${s.many > 1 ? ' 칸과 칸 사이에는 벽이 없어 안이 하나로 이어져요.' : ''}`),
      h('div.acts', null, this.button('지붕 닫기', this.act.roof, true)),
    ];
  }

  /** 상태가 바뀔 때마다 부른다 */
  update(s) {
    const { kit } = this, building = s.mode === 'build' && !s.look, key = building ? `step.${s.apart}.${s.step}.${s.ended}.${s.bare}.${s.apart && s.playing}.${s.kinds}` : ['explode', 'open'].includes(s.look) ? `${s.look}.${s.many}.${s.kinds}` : 'plan'; this.sel = s.sel; this.kinds = s.kinds;
    if (this.bits !== s.bits || this.style !== s.style) this.plan(s);
    if (key !== this.key) {
      const first = !this.key, group = (k) => k.split('.')[0], fresh = group(key) !== group(this.key ?? ''), look = group(key); this.key = key;
      if (!(first && key === 'plan')) this.page.replaceChildren(...(building ? this.stepPage(s) : look === 'explode' ? this.explodePage(s) : look === 'open' ? this.openPage(s) : this.intro).flat(2).filter(Boolean));
      if (fresh && !first) { this.page.classList.remove('in'); void this.page.offsetWidth; this.page.classList.add('in'); this.page.scrollTop = 0; if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' }); }
      if (!first) this.say(building ? (s.bare ? '기둥만 남았어요' : s.apart ? kit.steps[s.step].off : this.named(s.step)) : look === 'explode' ? '분해도' : look === 'open' ? '지붕을 열었어요' : '칸 더하기');
    }
    for (const b of this.page.querySelectorAll('[data-kind]')) b.setAttribute('aria-pressed', String(b.dataset.kind === s.sel));
    document.body.dataset.mode = key.split('.')[0]; this.own.undo.disabled = !s.undo;
    for (const [k, v] of Object.entries({ edit: s.look === 'edit', explode: s.look === 'explode', roof: s.look === 'open', lamp: s.lamp })) this.tool[k].setAttribute('aria-pressed', String(v));
    this.tool.home.disabled = !s.moved; this.chosen(s.lattice); this.dock(s, building);
    $('prev').disabled = building && s.step === 0; $('next').disabled = !building || s.step === kit.steps.length - 1;
    this.range.setAttribute('aria-valuetext', building ? this.named(s.step) : '다 지은 집');
    this.tell(s);
  }

  /** 칸 수와 모양, 배치판, 지붕을 지금 집에 맞춘다 */
  plan(s) {
    this.bits = s.bits; this.style = s.style; const n = count(s.bits), roof = this.kit.roofs.find((r) => r.id === s.style); this.own.many.textContent = n; this.own.full.textContent = n < MAX ? `최대 ${MAX}칸` : `최대 ${MAX}칸을 다 채웠어요`;
    for (const o of this.shapes) o.b.setAttribute('aria-pressed', String(alike(o.bits, s.bits)));
    this.cells.forEach(({ c, r, b }, i) => {
      const on = has(s.bits, c, r), free = canAdd(s.bits, c, r); b.className = on ? 'on' : free ? 'free' : ''; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-disabled', String(!on && !free)); b.tabIndex = i === this.at ? 0 : -1;
      b.setAttribute('aria-label', `뒤에서 ${r + 1}번째 줄, 왼쪽에서 ${c + 1}번째. ${on ? '칸이 있어요' : free ? '칸을 더할 수 있어요' : '비어 있어요'}`);
    });
    this.roofs[s.style].checked = true; this.own.sameroof.hidden = !s.closed; this.kind.roof = { ...this.kit.kinds.find((k) => k.id === 'roof'), name: roof.name, about: `${roof.about} 분해하면 칸마다 한 조각씩 나뉘어요.` };
  }

  say(text) { $('say').textContent = text; }

  /** 짚은 부재의 설명, 막 일어난 일, 없으면 조작 안내 */
  tell(s) {
    const k = this.kind[s.hover ?? s.sel], hint = this.plain ? '이 기기에서는 3D 화면을 열 수 없어 그림으로 보여 드려요.' : s.opening ? '' : s.look !== 'edit' ? (s.look === 'explode' && !s.touched ? '부재를 누르면 이름이 나와요.' : '') : !s.added ? '+를 누르면 칸이 늘어나요. 끌면 집이 돌아가요.' : !s.picked && s.many > 1 ? '집을 누르면 그 칸을 뺄 수 있어요.' : '';
    const key = k ? `${k.id}.${k.name}` : `${s.note}|${hint}`; if (key === this.told) return; this.told = key;
    $('tell').replaceChildren(...(k ? [h('b', null, k.name), h('span', null, k.about)] : [h('span', null, s.note ?? hint)]));
  }

  /** 매 장면 부른다 */
  time(s) { super.time({ ...s, mode: 'build' }); }
}
