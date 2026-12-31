// 칸 더하기의 글. 부재의 이름과 짓는 차례는 볕채 한칸(models/hankan/kit.js)과 같다.
// 여러 칸짜리 집은 상상해 본 것이라, 부재의 수나 크기는 적지 않는다.

import one from '../../models/hankan/kit.js';
import { STEPS } from './house.js';

const TEXT = {
  frame: { text: '칸의 모서리마다 기둥을 세우고, 하인방과 문얼굴을 밑에서 끼워 올려요.', off: '골조 풀기', undo: '하인방과 문얼굴을 밑으로 빼면 기둥만 남아요.', uses: ['post', 'sill', 'jamb'], view: { az: -26, el: 40 } },
  stone: { text: '기둥 발마다 초석을 하나씩 끼워요.', off: '초석 빼기', undo: '골조를 들고 기둥 발에서 초석을 빼요.', uses: ['stone'], view: { az: -30, el: 24 } },
  base: { text: '칸 모양대로 만든 기단 위에 골조를 올려요.', off: '기단에서 들어내기', undo: '골조를 통째로 들어 기단과 나눠요.', uses: ['base'], view: { az: -34, el: 30 } },
  wall: { text: '긴 변에는 문창살을, 짧은 변에는 벽체를 위에서 밀어 넣어요. 칸과 칸 사이는 비워 두어 안이 하나로 이어져요.', off: '벽체와 창살 빼기', undo: '벽체와 문창살을 위로 밀어 올려 빼요.', uses: ['wall', 'window'], view: { az: -33, el: 30 } },
  lintel: { text: '기둥 머리를 창방으로 잇고, 모서리 바깥쪽에 창방 뺄목을 끼워 고정해요.', off: '창방 풀기', undo: '창방 뺄목을 먼저 빼고 창방을 들어 올려요.', uses: ['lintel', 'nose'], view: { az: -26, el: 34 } },
  beam: { text: '보를 먼저 걸고, 그 위에 도리를 얹어요. 보는 칸과 칸 사이에도 건너질러요.', more: { spur: '옆쪽도 기운 지붕이면 옆벽 가운데에서 안쪽 기둥으로 충량을 걸어요.' }, off: '도리와 보 내리기', undo: '걸 때와 반대로 도리부터 들어내고 보를 내려요.', uses: ['beam', 'spur', 'purlin'], view: { az: -36, el: 36 } },
  roof: { text: '대공과 종장여, 종도리를 차례로 올리고 칸마다 지붕을 얹어요.', more: { tie: '높이 선 대공끼리는 뜬창방으로 이어요.' }, corner: '꺾이는 칸에서는 두 지붕면이 골을 이루며 만나요.', off: '지붕 내리기', undo: '칸마다 지붕을 들어낸 다음 종도리와 종장여, 대공을 내려요.', uses: ['strut', 'tie', 'under', 'ridge', 'roof'], view: { az: -34, el: 28 } },
  lamp: { text: '기단에 든 조명을 켜면 창살 무늬가 바깥으로 비쳐요.', off: '불 끄기', undo: '분해하기 전에 불부터 꺼요.', uses: [], view: { az: -31, el: 15 } },
};

export default {
  shop: one.shop,
  steps: STEPS.map((s) => ({ ...s, ...TEXT[s.id] })),
  lattices: one.lattices,
  one,

  // shape: 앞에서 본 윤곽 (34×20)
  roofs: [
    { id: 'gable', name: '맞배지붕', about: '앞뒤 두 면으로 기운 지붕이에요.', shape: 'M2 17V4h30v13z' },
    { id: 'paljak', name: '팔작지붕', about: '옆면 위쪽에 세모난 합각을 둔 지붕이에요.', shape: 'M2 17l6-6V4h18v7l6 6z' },
    { id: 'hip', name: '우진각지붕', about: '네 면이 모두 처마까지 내려오는 지붕이에요.', shape: 'M2 17L11 4h12l9 13z' },
  ],

  // 눌렀을 때 보이는 설명. 지붕의 이름은 고른 모양을 따른다
  kinds: [
    { id: 'base', name: '기단 조명', about: '집을 받치는 단이에요. 칸마다 조명이 하나씩 들어 있다고 상상했어요.' },
    { id: 'stone', name: '초석', about: '기둥 밑을 받치는 돌이에요.' },
    { id: 'post', name: '기둥', about: '지붕의 무게를 초석으로 내려 줘요. 칸의 모서리마다 서요.' },
    { id: 'sill', name: '하인방', about: '기둥 아래쪽을 가로로 이어 줘요. 위쪽 홈에 벽체가 들어가요.' },
    { id: 'jamb', name: '문얼굴', about: '문창살을 끼우는 틀이에요.' },
    { id: 'wall', name: '벽체', about: '짧은 변을 막는 벽이에요. 기둥의 홈을 따라 위에서 밀어 넣어요.' },
    { id: 'window', name: '문창살', about: '집의 얼굴이 되는 창이에요. 바깥으로 난 긴 변에 들어가요.' },
    { id: 'lintel', name: '창방', about: '기둥의 머리를 가로로 이어 줘요.' },
    { id: 'nose', name: '창방 뺄목', about: '창방이 기둥 밖으로 빠져나온 머리예요. 기둥 바깥쪽에 끼워 고정해요.' },
    { id: 'beam', name: '보', about: '지붕의 무게를 받아 기둥으로 넘겨 줘요. 칸과 칸 사이에도 건너질러요.' },
    { id: 'spur', name: '충량', about: '옆벽 가운데 기둥에서 안쪽 기둥으로 건너질러 지붕의 옆쪽을 받쳐요.' },
    { id: 'purlin', name: '도리', about: '기둥 줄을 따라 길게 얹어 지붕을 받쳐요.' },
    { id: 'strut', name: '대공', about: '보나 기둥 위에 서서 종장여와 종도리를 받쳐요.' },
    { id: 'tie', name: '뜬창방', about: '대공과 대공을 가로로 이어 줘요. 기둥머리가 아니라 종장여 밑에 떠 있어요.' },
    { id: 'under', name: '종장여', about: '대공 위에 얹는 긴 부재예요. 종도리가 이 위에 맞물려요.' },
    { id: 'ridge', name: '종도리', about: '지붕 가장 높은 곳을 받치는 도리예요.' },
    { id: 'roof', name: '지붕', about: '분해하면 칸마다 한 조각씩 나뉘어요.' },
  ],
  open: ['under', 'strut', 'tie', 'spur', 'beam', 'purlin', 'base'],       // 지붕을 열었을 때 이름을 붙일 부재

  view: { edit: { az: -28, el: 48 }, house: { az: -32, el: 19 }, explode: { az: -34, el: 24 }, open: { az: -27, el: 56 } },
};
