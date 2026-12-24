/**
 * WebGL2를 쓸 수 없는 화면에서 방을 대신 그린다. 하는 일의 이름은 room.js와 같다.
 * 사진 위에 창살을 얹고, 문이 열리는 대신 창 안에서 바깥 풍경이 밝아 온다.
 */
import { mix, onWall, outlook, rect, shots, WINDOW } from './camera.js';
import { W, H, paint } from './lattice.js';
import { LIGHT } from './light.js';
import { picture, roomPhotos } from './photos.js';

const PANES = [[168.2, 361.8], [367.7, 361.8]], PANE = [168, 490.2];     // 창호지 두 장의 자리와 크기
const bars = document.createElement('canvas');
bars.width = W * 2; bars.height = H * 2;

export function openPlain(canvas) {
  const screen = canvas.getContext('2d');
  let photos, frame, camera, kind, light, view, detail = 1.5;

  function render(g, { first, last, seen }, now, { lamp = [WINDOW.x, 640] }) {
    const at = Object.fromEntries(['scale', 'x', 'y'].map(k => [k, mix(first[k], last[k], now.dolly)])), { paper, bright, sky } = LIGHT[light];
    g.save();
    g.translate(at.x - WINDOW.x * at.scale, at.y - WINDOW.y * at.scale); g.scale(at.scale, at.scale);
    g.drawImage(photos.off, ...photos.at);
    g.globalAlpha = now.day * bright; g.drawImage(photos.on, ...photos.at);
    for (const [x, y] of PANES) {
      g.save();
      g.beginPath(); g.rect(x, y, ...PANE); g.clip();
      g.globalCompositeOperation = 'multiply'; g.fillStyle = paper; g.fillRect(x, y, ...PANE);
      const glow = g.createRadialGradient(...lamp, 0, ...lamp, 200);
      glow.addColorStop(0, '#ffb860'); glow.addColorStop(.4, '#a8581c'); glow.addColorStop(1, '#000');
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = now.lamp; g.fillStyle = glow; g.fillRect(x, y, ...PANE);
      g.restore();
      g.globalAlpha = .55 + .45 * Math.max(now.lamp, now.day); g.drawImage(bars, x, y, ...PANE);
    }
    g.restore();
    if (now.dolly > 0) {
      const { left, top, width, height } = rect(at);
      g.save();
      g.beginPath(); g.rect(left, top, width, height); g.clip();
      g.globalAlpha = now.dolly; g.fillStyle = sky; g.fillRect(left, top, width, height);
      if (view) { const far = outlook(seen, LIGHT[light], view); g.drawImage(view, far.left - last.x + at.x, far.top - last.y + at.y, far.width, far.height); }
      g.restore();
    }
  }

  const room = {
    async hang(nextKind, nextLight) {
      if (light !== nextLight) view = null;
      [kind, light] = [nextKind, nextLight];
      const g = bars.getContext('2d');
      g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H);
      g.fillStyle = '#1d120a'; paint(g, kind);
      if (view) return;
      const next = await picture(`view-${nextLight}`);
      if (light === nextLight) view = next;
    },
    async resize(next) {
      frame = next; camera = shots(frame);
      const ratio = room.detail;
      canvas.width = Math.round(frame.width * ratio); canvas.height = Math.round((frame.tall ?? frame.height) * ratio);
      if (!photos || camera.wide && photos.shape === 'tall') photos = await roomPhotos(camera.wide ? 'wide' : 'tall');
    },
    draw(now, options = {}) {
      if (!photos || !light) return;
      screen.setTransform(room.detail, 0, 0, room.detail, 0, 0);
      screen.fillStyle = '#0b0908'; screen.fillRect(0, 0, canvas.width, canvas.height);
      render(screen, camera, now, options);
    },
    wall: (x, y) => onWall(camera.first, x, y),
    get window() { return { shut: rect(camera.first), open: rect(camera.last) }; },
    get detail() { return Math.min(devicePixelRatio || 1, detail); },
    set detail(n) { detail = n; room.resize(frame); },
    picture(width, height, shot, now, options = {}) {
      const c = document.createElement('canvas');
      c.width = width; c.height = height; render(c.getContext('2d'), shot, now, options);
      return c;
    }
  };
  return room;
}
