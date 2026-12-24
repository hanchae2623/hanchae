/** 그림 읽기. 방 사진은 불 켠 것과 끈 것이 한 벌이고, 옆으로 넓은 화면에는 좌우를 넓힌 것을 쓴다 */
async function read(file) {
  const answer = await fetch(new URL(`../img/${file}.webp`, import.meta.url));
  if (!answer.ok) throw new Error(`${file}.webp ${answer.status}`);
  return createImageBitmap(await answer.blob());
}
/** 그림 하나를 읽는다. 끊기면 한 번 더 해 본다 */
export const picture = file => read(file).catch(() => read(file));

const ROOM = {
  tall: { file: '', at: [0, 0, 700, 1254] },              // at: 사진이 덮는 칸 (왼쪽, 위, 폭, 높이)
  wide: { file: '-wide', at: [-581, 106, 1862, 1039] }
};
export async function roomPhotos(shape) {
  const { file, at } = ROOM[shape], [on, off] = await Promise.all([picture(`room-on${file}`), picture(`room-off${file}`)]);
  return { shape, at, on, off };
}
