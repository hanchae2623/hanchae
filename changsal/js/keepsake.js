/** 간직할 그림 1080 x 1920. 위에는 열린 창과 제목, 아래에는 풀이를 적은 한지 */
import { shots } from './camera.js';
import { SALS, LIGHTS } from './fortunes.js';
import { LIGHT, sheetColor } from './light.js';
import { picture } from './photos.js';
import { BEATS, pose } from './timeline.js';

const W = 1080, H = 1920, SKY = 1236, EDGE = 84;

/* 낱말을 끊지 않고 폭에 맞춰 줄을 나눈다 */
function wrap(g, text, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (g.measureText(longer).width <= width) lines[lines.length - 1] = longer; else lines.push(word);
  }
  return lines;
}

export async function keepsake({ room, kind, light, date }) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), S = SALS[kind], [head, say] = S.f[light];
  c.width = W; c.height = H;
  const [paper] = await Promise.all([picture('paper'), ...['700 60px Maru', '400 30px Pret', '600 30px Pret'].map(f => document.fonts.load(f, '창살'))]);

  const shot = shots({ width: W, height: SKY, view: { x: 0, y: 0, width: W, height: SKY } });
  shot.first.scale = shot.last.scale * .7;                            // 휴대폰에서 보던 만큼만 다가선다
  g.drawImage(room.picture(W, SKY, shot, pose(BEATS.end), { time: 8 }), 0, 0);

  const ink = LIGHT[light].ink === 'light' ? '#f8f1e2' : '#2b1c10';
  g.fillStyle = ink; g.textBaseline = 'alphabetic';
  g.font = '600 38px Pret'; g.fillText(date, EDGE, 168);
  g.font = '700 108px Maru'; g.letterSpacing = '-2px';
  head.forEach((line, i) => g.fillText(line, EDGE - 4, 300 + i * 146));
  g.letterSpacing = '0px';

  g.save();
  g.shadowColor = '#1a0d0599'; g.shadowBlur = 50; g.fillStyle = sheetColor(light); g.fillRect(0, SKY, W, H - SKY);
  g.restore();
  g.save(); g.globalCompositeOperation = 'multiply'; g.beginPath(); g.rect(0, SKY, W, H - SKY); g.clip(); g.drawImage(paper, 0, SKY, W, W * paper.height / paper.width); g.restore();

  g.fillStyle = '#2b1c10'; g.font = '700 66px Maru'; g.fillText(`${S.theme}의 ${S.name}`, EDGE, SKY + 124);
  g.fillStyle = '#644d36'; g.font = '400 36px Pret'; g.fillText(LIGHTS[light].line, EDGE, SKY + 186);
  g.fillStyle = '#2b1c10'; g.font = '400 41px Pret';
  wrap(g, say, W - EDGE * 2).forEach((line, i) => g.fillText(line, EDGE, SKY + 286 + i * 68));
  g.font = '700 40px Maru'; g.fillText('오늘의 창살 운세', EDGE, H - 84);
  g.textAlign = 'right'; g.fillStyle = '#644d36'; g.font = '400 36px Pret'; g.fillText('hanchae.site/changsal', W - EDGE, H - 84);
  return c;
}
