/**
 * 불을 켜고 창이 열리기까지의 시간표 (초).
 * pose(t)는 시각마다 방의 모습을 숫자로 돌려준다. 같은 t에는 언제나 같은 모습이라 건너뛰거나 멈출 수 있다.
 */
export const BEATS = { name: 1.3, open: 3.1, read: 5, end: 6.4 };

const clamp = x => Math.min(1, Math.max(0, x));
const smooth = (from, to, t) => { const x = clamp((t - from) / (to - from)); return x * x * (3 - 2 * x); };
/* 천천히 시작해 천천히 멈춘다 */
const glide = x => (x = clamp(x), x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
/* 문은 묵직하게 움직이기 시작해 오래 미끄러진다 */
const swing = x => (x = clamp(x), 1 - (1 - x) ** 3 * (1 + 3 * x * (1 - x)));
const degrees = Math.PI / 180;

export function pose(t) {
  const wide = smooth(BEATS.open, BEATS.open + 1.6, t);
  return {
    lamp: 1 - smooth(0, 1.1, t),                          // 손을 따라다니는 등불
    fire: t <= 0 ? -160 : -80 + 1500 * clamp(t / 2.5) ** 1.5,   // 불이 번진 거리
    day: smooth(.7, 2.7, t),                              // 등불 색에서 볕 색으로
    doors: [80 * degrees * swing((t - BEATS.open) / 2.3), 56 * degrees * swing((t - BEATS.open - .15) / 2.3)],
    dolly: glide((t - BEATS.open - .5) / 2.8),            // 창 앞으로 다가선 정도
    beams: .5 * smooth(1, 2.6, t) + 1.1 * wide - 1.42 * smooth(BEATS.open + 1.2, BEATS.end, t),
    flare: wide * (1 - smooth(BEATS.open + .5, BEATS.end - .6, t)),
    motes: smooth(1.4, 2.8, t) * (1 - .45 * smooth(BEATS.read, BEATS.end, t)),
    vignette: .24 * (1 - smooth(BEATS.open, BEATS.end, t))
  };
}
