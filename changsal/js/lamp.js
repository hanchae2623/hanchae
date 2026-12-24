/**
 * 등불과 눈의 움직임.
 * 등불은 손(마우스, 손가락)을 따라다니고, 손이 없으면 창 뒤를 천천히 오간다.
 * 마우스가 있는 화면에서는 눈도 조금 따라 움직여 방이 납작해 보이지 않는다.
 */
const HOME = [352, 600];                                 // 창의 가운데
const REST = 3500;                                       // 손이 멈춘 뒤 스스로 움직이기까지 (1/1000초)

export function carryLamp(surface, toWall) {
  const lamp = [...HOME], sway = [0, 0];
  let hand = null, moved = -Infinity, look = [0, 0];

  const follow = e => { hand = toWall(e.clientX, e.clientY); moved = performance.now(); };
  surface.addEventListener('pointerdown', follow);
  surface.addEventListener('pointermove', follow);
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') look = [e.clientX / innerWidth - .5, e.clientY / innerHeight - .5]; });

  return {
    /** now까지 dt초만큼 움직인 자리 */
    step(now, dt) {
      const t = now / 1000, wander = [HOME[0] + 98 * Math.sin(t * .47), HOME[1] + 125 * Math.sin(t * .34 + .9)];
      const to = now - moved < REST ? hand : wander, pull = 1 - Math.exp(-dt * (to === hand ? 9 : 1.6));
      const eye = [look[0] * 16 + Math.sin(t * .5) * 1.4, look[1] * 9 + Math.cos(t * .37) * 1.1], drift = 1 - Math.exp(-dt * 2.5);
      for (const i of [0, 1]) { lamp[i] += (to[i] - lamp[i]) * pull; sway[i] += (eye[i] - sway[i]) * drift; }
      return { lamp: [...lamp], sway: [...sway] };
    }
  };
}
