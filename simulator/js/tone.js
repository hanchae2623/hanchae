// 낮(불 끔)과 밤(불 켬) 사이에서 바탕과 글자색을 바꾼다. 값은 style.css의 --paper, --ink 들과 같다.

import { lerp, smooth } from './math.js';

const root = document.documentElement;
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const TONE = {
  paper: [[240, 237, 230], [29, 27, 24]], ink: [[20, 20, 18], [240, 237, 230]], soft: [[102, 98, 90], [184, 177, 164]], line: [[214, 208, 195], [60, 56, 49]], tint: [[229, 224, 213], [43, 40, 35]],
};

/** n: 불이 켜진 정도(0~1) */
export function tone(n) {
  const k = smooth((n - 0.45) / 0.1); for (const [name, [a, b]] of Object.entries(TONE)) root.style.setProperty(`--${name}`, `rgb(${mix(a, b, name === 'paper' || name === 'tint' || name === 'line' ? n : k).map((v) => v.toFixed(1)).join(' ')})`);
  root.style.colorScheme = n > 0.5 ? 'dark' : 'light'; root.dataset.lamp = n > 0.5 ? 'on' : 'off'; root.classList.toggle('turning', n > 0 && n < 1);
}
