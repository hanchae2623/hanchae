/**
 * 볕 다섯 가지의 빛깔.
 *   paper  불이 든 창호지와 글이 놓이는 한지의 색
 *   ink    풍경 위에 놓는 글씨: 밝은 하늘에는 먹, 밤하늘에는 흰 글씨
 *   bright 볕의 세기
 *   grade  불 켠 방 사진에 입히는 색 (채도, 빨강, 초록, 파랑)
 *   sun    볕의 기울기 (옆으로, 아래로). 음수면 왼쪽에서 든다. 창밖 그림의 해와 맞춘다
 *   sky    풍경이 아직 오지 않았을 때 창밖에 보이는 하늘빛
 *   focus  창에 풍경의 어디를 담을지 (왼쪽 0 - 오른쪽 1, 위 0 - 아래 1)
 *   zoom   보이는 창보다 풍경을 얼마나 크게 놓을지
 */
export const LIGHT = {
  dawn:    { paper: '#f8dfd2', ink: 'dark', bright: 1, grade: [.5, 1.03, .95, .98], sun: [-.34, .62], sky: '#f8eee9', focus: [.6, 1], zoom: 1.16 },
  morning: { paper: '#ffe3b8', ink: 'dark', bright: 1, grade: [.95, 1, 1.02, 1.05], sun: [-.42, .8], sky: '#eae1d3', focus: [.6, .6], zoom: 1.03 },
  noon:    { paper: '#fff0d3', ink: 'dark', bright: 1, grade: [.7, 1.06, 1.1, 1.22], sun: [.1, 1.45], sky: '#f6fafd', focus: [.7, .95], zoom: 1.16 },
  evening: { paper: '#ffcf9f', ink: 'dark', bright: 1, grade: [1, 1.06, .89, .74], sun: [.3, .6], sky: '#f8dcc1', focus: [.66, .7], zoom: 1.16 },
  moon:    { paper: '#d3dbe6', ink: 'light', bright: .74, grade: [.1, .68, .78, .94], sun: [.36, .95], sky: '#2c4066', focus: [.58, .6], zoom: 1.16 }
};

/** 글이 놓이는 한지의 색: 볕 색을 옅게 풀어 오래 읽어도 눈이 편하게 한다 */
export function sheetColor(light) {
  const part = (hex, i) => parseInt(hex.slice(i, i + 2), 16), mix = i => Math.round(part(LIGHT[light].paper, i) * .38 + part('#fbf7ee', i) * .62);
  return `rgb(${mix(1)}, ${mix(3)}, ${mix(5)})`;
}
