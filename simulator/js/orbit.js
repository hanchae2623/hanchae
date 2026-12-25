// 손으로 돌리기·확대·밀기. 단계마다 정해진 시점 위에 사용자가 움직인 만큼(az, el, zoom, pan)을 더한다.
// 한 손가락·왼쪽 버튼 = 돌리기, 두 손가락 = 확대와 밀기, 휠 = 확대, 오른쪽 버튼 = 밀기.
// 끌기 시작할 때 take가 true를 주면 그 손짓은 돌리기가 아니라 부재(지붕)를 옮기는 데 쓴다.

import { clamp } from './math.js';

const TAP = 7, REACH = 80;                                // 눌렀다고 볼 움직임(px), 밀 수 있는 거리(mm)

export class Orbit {
  /** @param {{change:()=>void, tap:(x:number,y:number)=>void, hover:(x:number|null,y?:number)=>void, grab:()=>void,
   *   take:(x:number,y:number,dx:number,dy:number)=>boolean, pull:(dy:number)=>void, drop:()=>void}} on */
  constructor(el, on) {
    this.el_ = el; this.on = on; this.az = 0; this.el = 0; this.zoom = 0; this.pan = [0, 0];
    this.speed = [0, 0]; this.homing = false; this.taken = false; this.points = new Map(); this.mm = 0.3;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, (e) => this.up(e, t === 'pointercancel'));
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.points.size) on.hover(null); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0014)); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get held() { return this.points.size > 0; }
  spot(e) { const r = this.el_.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  down(e) {
    if (e.pointerType === 'mouse' && e.button === 1) return;
    this.el_.setPointerCapture?.(e.pointerId);
    const [x, y] = this.spot(e);
    this.points.set(e.pointerId, { x, y });
    if (this.points.size === 1) { this.start = { x, y, t: e.timeStamp, far: false }; this.slide = e.pointerType === 'mouse' && (e.button === 2 || e.shiftKey); } else { this.start.far = true; this.letGo(); }
    this.homing = false; this.speed = [0, 0]; this.last = e.timeStamp; this.on.grab();
  }

  move(e) {
    const p = this.points.get(e.pointerId), [x, y] = this.spot(e);
    if (!p) { if (e.pointerType === 'mouse') this.on.hover(x, y); return; }
    const dx = x - p.x, dy = y - p.y;
    if (this.points.size === 1) {
      if (!this.start.far && Math.hypot(x - this.start.x, y - this.start.y) < TAP) return;    // 누르는 중의 작은 떨림
      if (!this.start.far) { this.start.far = true; p.x = x; p.y = y; this.taken = !this.slide && this.on.take(this.start.x, this.start.y, x - this.start.x, y - this.start.y); return; }
      if (this.taken) { p.x = x; p.y = y; return this.on.pull(y - this.start.y); }
      if (this.slide) this.slideBy(dx, dy);
      else {
        const k = e.pointerType === 'mouse' ? 0.34 : 0.42, dt = Math.max(e.timeStamp - this.last, 1) / 1000;
        this.az -= dx * k; this.el += dy * k * 0.8;
        const f = Math.min(1, dt / 0.05), s = this.speed; s[0] += ((-dx * k) / dt - s[0]) * f; s[1] += ((dy * k * 0.8) / dt - s[1]) * f;
      }
    } else if (this.points.size === 2) {
      const [a, b] = [...this.points.values()], o = a === p ? b : a, before = Math.hypot(p.x - o.x, p.y - o.y), after = Math.hypot(x - o.x, y - o.y);
      if (before > 8 && after > 8) this.zoom = clamp(this.zoom + Math.log(after / before), -0.8, 1.5);
      this.slideBy(dx / 2, dy / 2);
    }
    p.x = x; p.y = y; this.last = e.timeStamp; this.on.change();
  }

  up(e, cancelled) {
    if (!this.points.delete(e.pointerId)) return;
    this.letGo();
    if (this.points.size) { this.speed = [0, 0]; return; }
    if (e.timeStamp - this.last > 70 || this.slide) this.speed = [0, 0];
    if (!cancelled && !this.start.far && e.timeStamp - this.start.t < 600) this.on.tap(this.start.x, this.start.y);
    this.on.change();
  }

  letGo() { if (this.taken) { this.taken = false; this.on.drop(); } }
  slideBy(dx, dy) { this.pan = [clamp(this.pan[0] - dx * this.mm, -REACH, REACH), clamp(this.pan[1] + dy * this.mm, -REACH, REACH)]; }
  zoomBy(d) { this.homing = false; this.zoom = clamp(this.zoom + d, -0.8, 1.5); this.on.change(); }
  nudge(az, el) { this.homing = false; this.speed = [this.speed[0] * 0.3 + az * 4, this.speed[1] * 0.3 + el * 4]; this.on.change(); }

  /** 처음 시점으로 */
  home() { this.az = ((this.az % 360) + 540) % 360 - 180; this.speed = [0, 0]; this.homing = true; this.on.change(); }
  get moved() { return Math.abs(this.az) + Math.abs(this.el) + Math.abs(this.zoom) * 40 + Math.abs(this.pan[0]) + Math.abs(this.pan[1]) > 0.5; }

  /** 시간을 dt초 보낸다. 아직 움직이고 있으면 true */
  step(dt, calm) {
    if (this.held) return false;
    if (this.homing) {
      const k = calm ? 0 : Math.exp(-dt * 5.2);
      this.az *= k; this.el *= k; this.zoom *= k; this.pan = [this.pan[0] * k, this.pan[1] * k];
      if (this.moved) return true;
      this.az = this.el = this.zoom = 0; this.pan = [0, 0]; this.homing = false; return true;
    }
    const [a, b] = this.speed;
    if (Math.abs(a) + Math.abs(b) < 1.2) { this.speed = [0, 0]; return false; }
    const k = Math.exp(-dt / 0.26); this.az += a * dt; this.el += b * dt; this.speed = calm ? [0, 0] : [a * k, b * k];
    return true;
  }
}
