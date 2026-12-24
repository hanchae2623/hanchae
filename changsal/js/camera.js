/**
 * 창과 눈의 자리를 셈한다. 길이는 모두 방 사진의 칸(700 x 1254)으로 재고, 화면의 자리는 px로 돌려준다.
 *
 * 카메라 { scale, x, y }: 방 사진 한 칸이 화면에서 scale px이고, 창의 가운데가 (x, y)에 놓인다.
 */
export const WINDOW = { x: 352, y: 606, w: 390, h: 512, sill: 862 };     // 창의 가운데, 크기, 창턱
export const LEAF = { w: 195, thick: 12 };                              // 문짝 하나의 폭과 두께

export const mix = (a, b, k) => a + (b - a) * k;
const within = (low, x, high) => Math.min(high, Math.max(low, x));

/** 그 카메라로 볼 때 창이 화면에서 차지하는 자리 */
export const rect = ({ scale, x, y }) => ({ left: x - WINDOW.w / 2 * scale, top: y - WINDOW.h / 2 * scale, width: WINDOW.w * scale, height: WINDOW.h * scale });

/** 화면의 점이 닿는 벽 위의 자리 */
export const onWall = ({ scale, x, y }, px, py) => [WINDOW.x + (px - x) / scale, WINDOW.y + (py - y) / scale];

/** angle만큼 열린 문짝이 눈 [x, y, z]에서 보아 벽을 가리는 왼쪽 끝과 오른쪽 끝. way는 왼쪽 문이 1, 오른쪽 문이 -1 */
export function covered([x, , z], way, angle) {
  const hinge = WINDOW.x - way * WINDOW.w / 2, c = Math.cos(angle), s = Math.sin(angle);
  const corners = [[0, 0], [LEAF.w, 0], [0, LEAF.thick], [LEAF.w, LEAF.thick]];
  const ends = corners.map(([u, v]) => x + (hinge + way * (u * c + v * s) - x) * z / (z - u * s + v * c));
  return [Math.min(...ends), Math.max(...ends)];
}

/**
 * 처음 장면(first)과 창이 다 열린 마지막 장면(last)의 카메라.
 * view는 마지막에 창이 놓일 자리, seen은 그 안에서 창밖이 보이는 자리,
 * wide는 방 사진의 좌우를 넓힌 것이 필요한지
 */
export function shots({ width, height, view }) {
  let scale = Math.max(Math.min(width / 390 * .76, height * .47 / WINDOW.h), height * .51 / 606);
  const wide = width > 640 * scale;
  if (wide) scale = Math.max(scale, height * .51 / 499, width / 1800);
  const first = { scale, x: width / 2, y: height * .51 };

  // 세로로 긴 화면에서는 창턱이 글 위에 걸치고, 옆으로 넓은 화면에서는 창 전체가 글 옆에 놓인다
  const beside = view.width < width * .9, last = { x: view.x + view.width / 2 };
  if (beside) {
    last.scale = Math.max(Math.min(view.width / 480, view.height / 590), scale);
    last.y = view.y + view.height / 2;
  } else {
    last.scale = Math.max(view.width / 356, view.height / 492);
    last.y = view.y + view.height - (WINDOW.sill - WINDOW.y + 3) * last.scale;
  }
  const open = rect(last), left = Math.max(open.left, view.x), top = Math.max(open.top, view.y);
  const seen = { left, top, width: Math.min(open.left + open.width, view.x + view.width) - left, height: Math.min(open.top + open.height, view.y + view.height) - top };
  return { first, last, seen, wide };
}

/** 불 켜진 창살을 가까이에서 본다. 창의 폭이 그림에 꽉 찬다 */
export function closeup(width) {
  const scale = width / (WINDOW.w - 18), shot = { scale, x: width / 2, y: (WINDOW.h / 2 - 9) * scale };
  return { first: shot, last: shot, seen: rect(shot) };
}

/**
 * 창밖 풍경 그림을 놓는 자리. seen을 빈틈없이 덮는다.
 * 오른쪽 문이 덜 열려 있으므로 볼 것(focus)은 가운데보다 조금 왼쪽에 둔다
 */
export function outlook(seen, { focus: [x, y], zoom }, picture) {
  const cover = Math.max(seen.width / picture.width, seen.height / picture.height) * zoom, width = picture.width * cover, height = picture.height * cover;
  return { left: seen.left - within(0, x * width - seen.width * .4, width - seen.width), top: seen.top - y * (height - seen.height), width, height };
}
