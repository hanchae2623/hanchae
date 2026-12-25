// 모형 둘레에 세우는 이름표.
//   side  : 집 왼쪽·오른쪽에 줄 맞춰 세우고 가는 선으로 부재를 짚는다 (분해도, 단계 설명, 지붕 열기)
//   under : 늘어놓은 부재 바로 아래 (부재 확인). 화면이 작아 이름끼리 닿으면 개수를 빼고, 그래도 닿으면 숨긴다
//   top   : 부재 머리 위의 짧은 표시 (기둥 번호)

import { clamp } from './math.js';

const NS = 'http://www.w3.org/2000/svg', GAP = 28, TIGHT = 16, ELBOW = 12;                  // 이름표 줄 사이(px): 넉넉할 때와, 낮은 화면에서 좁힐 수 있는 데까지
const svg = (name, attrs = {}) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

export class Labels {
  constructor(root, onPick) {
    this.root = root; this.onPick = onPick; this.items = new Map(); this.cut = 0;
    this.svg = svg('svg', { 'aria-hidden': 'true' }); root.append(this.svg);
  }

  /** @param {{key:string, type:string, text:string, count?:string, kind?:string, side?:number, at?:()=>number[], box?:()=>number[]}[]} list */
  show(list) {
    const keep = new Set(list.map((l) => l.key));
    for (const [k, i] of this.items) if (!keep.has(k)) { i.el.remove(); i.line?.remove(); i.dot?.remove(); this.items.delete(k); }
    for (const l of list) {
      let i = this.items.get(l.key);
      if (!i) {
        const el = document.createElement(l.kind ? 'button' : 'span'); el.className = `lab ${l.type}`;
        if (l.kind) { el.type = 'button'; el.tabIndex = -1; el.addEventListener('click', () => this.onPick(l.kind)); }
        el.append(l.text); if (l.count) { const c = document.createElement('small'); c.textContent = l.count; el.append(c); }
        this.root.append(el); i = { el, side: 0, fresh: true }; this.items.set(l.key, i);
        if (l.type === 'side') { i.line = svg('path', { class: 'lead' }); i.dot = svg('circle', { class: 'dot', r: 2.2 }); this.svg.append(i.line, i.dot); }
        this.trim(0); this.size(i);
      }
      i.def = l;
    }
  }
  /** 글꼴이나 화면이 바뀌면 너비를 다시 잰다 */
  measure() { this.trim(0); for (const i of this.items.values()) { this.size(i); i.fresh = true; } }
  size(i) { const c = i.el.querySelector('small'); i.w = i.el.offsetWidth; i.h = i.el.offsetHeight; i.n = c ? c.offsetLeft - 4 : i.w; }      // n: 개수를 뺀 너비 (4는 .lab small의 왼쪽 여백)
  /** 늘어놓은 부재의 이름을 줄인다 (0 이름과 개수, 1 이름만, 2 숨김) */
  trim(cut) { if (cut !== this.cut) { this.cut = cut; this.root.classList.toggle('bare', cut > 0); } }
  apart(list, w) { return list.every((a, j) => list.slice(j + 1).every((b) => Math.abs(a.b[0] + a.b[2] - b.b[0] - b.b[2]) >= a[w] + b[w] + 6 || Math.abs(a.b[3] - b.b[3]) >= Math.min(a.h, b.h))); }
  mark(kind) { for (const i of this.items.values()) i.el.classList.toggle('on', !!kind && i.def.kind === kind); }

  /**
   * 이름표 자리를 정한다. 아직 움직이고 있으면 true
   * @param {{project:(p:number[])=>number[], box:number[], area:number[], dt:number, home:boolean}} o box·area는 [왼, 위, 오, 아래] (px), home은 사용자가 돌리지 않은 처음 시점인지
   */
  place({ project, box, area, dt, home }) {
    const all = [...this.items.values()], side = all.filter((i) => i.def.type === 'side'), under = all.filter((i) => i.def.type === 'under'), cx = (box[0] + box[2]) / 2;
    let busy = false;
    for (const i of all) if (i.def.type !== 'side') i.b = i.def.box();
    if (home && under.length) this.trim(this.apart(under, 'w') ? 0 : this.apart(under, 'n') ? 1 : 2);      // 돌려 보는 동안에는 바꾸지 않는다
    for (const i of all) {
      if (i.def.type === 'side') continue;
      const cut = i.def.type === 'under' ? this.cut : 0, w = cut ? i.n : i.w, b = i.b, x = (b[0] + b[2]) / 2, y = i.def.type === 'top' ? b[1] - 5 - i.h : b[3] + 5, out = cut > 1 || x < area[0] || x > area[2] || y < area[1] - 20 || y > area[3];
      i.el.style.transform = `translate(${(x - w / 2).toFixed(1)}px, ${y.toFixed(1)}px)`; i.el.style.visibility = out ? 'hidden' : '';
    }
    if (!side.length) return false;

    for (const i of side) {
      [i.ax, i.ay] = project(i.def.at());
      const hold = i.def.side ? 90 : 16;                 // 자리를 정해 둔 이름표는 웬만해서는 반대쪽으로 넘기지 않는다
      if (!i.side) i.side = i.def.side ?? (i.ax < cx ? -1 : 1); else if (i.side < 0 ? i.ax > cx + hold : i.ax < cx - hold) i.side *= -1;
    }
    const left = side.filter((i) => i.side < 0), right = side.filter((i) => i.side > 0);
    for (const [a, b] of [[left, right], [right, left]]) while (a.length - b.length > 2) {       // 한쪽으로 몰리면 가운데에 가까운 것부터 옮긴다
      a.sort((p, q) => Math.abs(p.ax - cx) - Math.abs(q.ax - cx)); const m = a.shift(); m.side *= -1; b.push(m);
    }
    for (const [list, s] of [[left, -1], [right, 1]]) {
      if (!list.length) continue;
      const wide = Math.max(...list.map((i) => i.w)), edge = s < 0 ? Math.max(area[0] + wide, box[0] - 26) : Math.min(area[2] - wide, box[2] + 26);
      list.sort((p, q) => p.ay - q.ay);
      const y = list.map((i) => i.ay); const top = area[1] + 12, end = area[3] - 12, gap = clamp((end - top) / Math.max(1, list.length - 1), TIGHT, GAP);
      for (let k = 0; k < y.length; k++) y[k] = Math.max(y[k], k ? y[k - 1] + gap : top);
      for (let k = y.length - 1; k >= 0; k--) y[k] = Math.min(y[k], k < y.length - 1 ? y[k + 1] - gap : end);
      const cut = list[0].h / 2 - y[0]; if (cut > 0) for (let k = 0; k < y.length; k++) y[k] += cut;      // 아주 낮은 화면: 맨 위 이름이 머리글에 잘리지 않게 내린다
      list.forEach((i, k) => {
        const x = edge, f = i.fresh || dt <= 0 ? 1 : 1 - Math.exp(-dt * 13);
        if (i.fresh || i.was !== s) { i.x = x; i.y = y[k]; i.was = s; i.fresh = false; } else { i.x += (x - i.x) * f; i.y += (y[k] - i.y) * f; }
        if (Math.abs(x - i.x) + Math.abs(y[k] - i.y) > 0.3) busy = true; else { i.x = x; i.y = y[k]; }
        i.el.style.transform = `translate(${(s < 0 ? i.x - i.w : i.x).toFixed(1)}px, ${(i.y - i.h / 2).toFixed(1)}px)`;
        i.line.setAttribute('d', `M${(i.x + (s < 0 ? 4 : -4)).toFixed(1)} ${i.y.toFixed(1)}h${-s * ELBOW}L${i.ax.toFixed(1)} ${i.ay.toFixed(1)}`);
        i.dot.setAttribute('cx', i.ax.toFixed(1)); i.dot.setAttribute('cy', i.ay.toFixed(1));
      });
    }
    return busy;
  }
}
