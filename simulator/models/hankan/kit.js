// 볕채 한칸(리뉴얼) 조립 정보. 순서와 문장은 고객용 조립 설명서, 시각은 리뉴얼 조립 영상을 따른다.
// 단위는 mm, 앞면이 -Y, 위가 +Z. 부재의 '자리'는 다 지은 상태에서 얼마나 옮겨져 있는지로 적는다.

import { quat } from '../../js/math.js';

const X = [1, 0, 0], Z = [0, 0, 1];
const VIDEO = 'https://youtu.be/lzuncHKbXwE';

// 좌우(-1, 1)와 앞뒤(-1, 1)
const post = { post1: [-1, -1], post2: [-1, 1], post3: [1, 1], post4: [1, -1] };
const stone = { stone_fl: [-1, -1], stone_bl: [-1, 1], stone_br: [1, 1], stone_fr: [1, -1] };
const FRAME = [...Object.keys(post), 'sill_l', 'sill_r', 'jamb_f', 'jamb_b'];
const nose = { nose_fl: [-1, -1], nose_bl: [-1, 1], nose_br: [1, 1], nose_fr: [1, -1] };

export default {
  id: 'hankan',
  title: '볕채 한칸',
  total: 32,
  anchor: 'base',                                        // 다른 부재를 받치는 부재. 불도 여기에 들어 있다
  video: VIDEO,
  shop: 'https://hanchae.site/byeotchae-hankan/',
  pictures: 'img/',                                      // 3D를 열 수 없는 기기에서 보여 줄 단계 그림이 있는 곳
  files: { model: 'model.json', ao: 'ao.webp', led0: 'led0.webp', led1: 'led1.webp', ground: 'ground.webp', lattice: 'lattice.webp', grain: 'grain.webp' },
  led: [0, 0, 19],
  cable: { part: 'base', end: [[142.6, -57, 0], [142.6, -45, 0], [142.6, -57, 7.4], [142.6, -45, 7.4]] },      // USB 단자 끝. 좁은 화면에서도 잘리지 않게 한다
  twoSided: 'roof',                                      // 뒷면까지 그릴 부재
  body: {                                                // 화면에 담을 크기. 전선은 빼고, 지붕은 박공 모양대로 잰다
    base: { min: [-63, -51.5, 0], max: [63, 51.5, 21.4] }, switch: null,
    roof: { points: [-1, 1].flatMap((x) => [[62.5, -51.2, 82], [62.5, 51.2, 82], [62.5, -40, 91], [62.5, 40, 91], [60, -3, 119], [60, 3, 119]].map((p) => [p[0] * x, p[1], p[2]])) },
  },

  // ── 부재 사전: 눌렀을 때 보이는 설명. anchor: 선으로 짚을 자리, named: 늘어놓았을 때 이름을 적을 자리(없으면 부재 아래) ──
  kinds: [
    { id: 'base', name: '기단 조명', ids: ['base', 'switch'], anchor: [0, -51.5, 9], named: [0, -25, 21.4], count: 1, step: 3, about: '집을 받치는 단이에요. 가운데에 USB로 켜는 따뜻한 3500K 조명이 들어 있어요.' },
    { id: 'stone', name: '초석', ids: Object.keys(stone), count: 4, step: 2, about: '기둥 밑을 받치는 돌이에요. 기단 위 돌기에 맞물려요.' },
    { id: 'post', name: '기둥', ids: Object.keys(post), count: 4, step: 1, about: '지붕의 무게를 초석으로 내려 주는 부재예요. 머리에 ①~④ 번호가 새겨져 있어요.' },
    { id: 'sill', name: '하인방', ids: ['sill_l', 'sill_r'], count: 2, step: 1, about: '기둥 아래쪽을 좌우에서 가로로 이어 줘요. 위쪽 홈에 벽체가 들어가요.' },
    { id: 'jamb', name: '문얼굴', ids: ['jamb_f', 'jamb_b'], anchor: [29, -30.5, 60], count: 2, step: 1, about: '문창살을 끼우는 틀이에요. 앞뒤에 하나씩 들어가요.' },
    { id: 'wall', name: '벽체', ids: ['wall_l', 'wall_r'], count: 2, step: 4, about: '좌우를 막는 벽이에요. 기둥의 홈을 따라 위에서 밀어 넣어요.' },
    { id: 'window', name: '문창살', ids: ['window_f', 'window_b'], count: 2, step: 4, about: '집의 얼굴이 되는 창이에요. 무늬 있는 면이 바깥을 봐요.' },
    { id: 'lintel', name: '창방', ids: ['lintel_f', 'lintel_b'], count: 2, step: 5, about: '앞뒤 기둥의 머리를 가로로 이어 줘요.' },
    { id: 'nose', name: '창방 뺄목', ids: Object.keys(nose), count: 4, step: 5, about: '창방이 기둥 밖으로 빠져나온 머리예요. 기둥 바깥쪽에 끼워 고정해요.' },
    { id: 'beam', name: '보', ids: ['beam_l', 'beam_r'], count: 2, step: 6, about: '앞뒤 기둥 위에 걸쳐 지붕의 무게를 받는 부재예요. 도리보다 먼저 걸어요.' },
    { id: 'purlin', name: '도리', ids: ['purlin_f', 'purlin_b'], count: 2, step: 6, about: '보 위에 좌우로 길게 얹어 지붕을 받쳐요.' },
    { id: 'strut', name: '대공', ids: ['strut_l', 'strut_r'], count: 2, step: 7, about: '보 가운데에 서서 종장여와 종도리를 받쳐요.' },
    { id: 'under', name: '종장여', ids: ['under'], count: 1, step: 7, about: '두 대공 위에 얹는 긴 부재예요. 종도리가 이 위에 맞물려요.' },
    { id: 'ridge', name: '종도리', ids: ['ridge'], count: 1, step: 7, about: '지붕 가장 높은 곳을 받치는 도리예요. 뒤집은 지붕의 안쪽 홈에 끼워요.' },
    { id: 'roof', name: '맞배지붕', ids: ['roof'], anchor: [30, -26, 102], count: 1, step: 7, about: '앞뒤 두 면으로 기운 지붕이에요. 기와와 서까래가 한 덩어리로 되어 있어요.' },
  ],

  lattices: [
    { id: 'wanja', name: '완자살', theme: '만복', line: '끝없이 이어지는 복', shape: '끊기지 않고 이어지는 만자 무늬예요.' },
    { id: 'guigap', name: '귀갑살', theme: '장수', line: '오래도록 건강하게', shape: '거북 등껍질의 육각을 이은 무늬예요.' },
    { id: 'aja', name: '아자살', theme: '존경', line: '곧고 바른 존경의 마음', shape: '여백을 넉넉히 둔 단정한 무늬예요.' },
    { id: 'kkot', name: '꽃살', theme: '사랑', line: '정성 어린 사랑', shape: '살대마다 꽃을 새긴 무늬예요.' },
    { id: 'sutdae', name: '숫대살', theme: '학업', line: '차곡차곡 쌓이는 배움', shape: '옛날에 셈할 때 쓰던 막대, 산가지를 닮은 무늬예요.' },
  ],

  // ── 단계. at: [시작, 끝](초), view: 보는 방향(az·el 도)과 화면에 담을 부재(ids)·시각(at), then: [시각, 그때부터 바꿔 볼 view] ──
  steps: [
    { id: '0', label: '준비', title: '부재 확인', video: 24, at: [0, 3], span: 0.9, uses: 'all',
      text: '구성품은 모두 32개예요. 종류별로 늘어놓고 빠진 것이 없는지 먼저 살펴봐요.',
      note: '문창살 2장은 다른 부재와 섞이지 않게 작은 봉투에 따로 담겨 있어요.',
      view: { az: 0, el: 60, at: [2], cable: true } },
    { id: '1', label: '골조', title: '골조 세우기', video: 66, at: [3, 13], uses: [['post', 4], ['sill', 2], ['jamb', 2]],
      text: '기둥 ①~④를 번호 자리에 세우고, 하인방(좌우)과 문얼굴(앞뒤)을 기둥 아래쪽 홈에 밑에서 끼워 올려요.',
      note: '기둥 방향이 가장 중요해요. 위에서 봤을 때 앞왼쪽이 ①, 뒤왼쪽이 ②, 뒤오른쪽이 ③, 앞오른쪽이 ④이고, 기둥 머리의 숫자가 정면에서 바로 읽혀야 홈이 맞아요.',
      view: { az: -12, el: 46, ids: FRAME, at: [3.02, 5.2] }, then: [4.9, { az: -24, el: 34, ids: FRAME, at: [7.2, 9, 10.5, 12.9] }] },
    { id: '2', label: '초석', title: '초석 끼우기', video: 124, at: [13, 18], uses: [['stone', 4]],
      text: '기둥 발마다 초석을 하나씩 끼워요.',
      note: '기둥을 기단에 바로 꽂지 마세요. 골조를 먼저 세운 뒤에 올립니다.',
      view: { az: -30, el: 15, ids: [...FRAME, ...Object.keys(stone)], at: [14.1, 15.2, 17.9] } },
    { id: '3', label: '기단', title: '기단에 올리기', video: 141, at: [18, 23.5], uses: [['base', 1]],
      text: '초석을 기단 위의 돌기 네 개에 맞춰 골조를 올려요.',
      note: '잘 안 들어가면 힘을 주기 전에 방향부터 다시 봐 주세요.',
      view: { az: -34, el: 26, ids: ['base', ...FRAME, ...Object.keys(stone)], at: [19.1, 20.6] }, then: [19.9, { az: -34, el: 26, ids: ['base', ...FRAME, ...Object.keys(stone)], at: [20.6, 23.4] }] },
    { id: '4', label: '벽체·창살', title: '벽체와 창살 끼우기', video: 169, at: [23.5, 30], uses: [['wall', 2], ['window', 2]],
      text: '좌우에는 벽체를, 앞뒤에는 문창살을 위에서 밀어 넣어요.',
      note: '무늬 있는 면이 바깥을 보게 해 주세요.',
      view: { az: -33, el: 24, at: [24.4, 29.9] } },
    { id: '5', label: '창방', title: '창방 두르기', video: 209, at: [30, 36], uses: [['lintel', 2], ['nose', 4]],
      text: '앞뒤 기둥 머리를 창방으로 잇고, 창방 뺄목 네 개를 기둥 바깥쪽에 끼워 고정해요.',
      view: { az: -26, el: 30, at: [30.9, 33.4, 35.9] } },
    { id: '6', label: '보·도리', title: '보와 도리 걸기', video: 252, at: [36, 42], uses: [['beam', 2], ['purlin', 2]],
      text: '보를 먼저 좌우에 걸고, 그다음 앞뒤로 도리를 보 위에 얹어요.',
      note: '순서를 바꾸지 말고 꼭 보부터 걸어 주세요.',
      view: { az: -36, el: 32, at: [37, 39.6, 41.9] } },
    { id: '7', label: '지붕', title: '지붕 짓기', video: 290, at: [42, 59], span: 2, uses: [['strut', 2], ['under', 1], ['ridge', 1], ['roof', 1]],
      parts: [
        { id: '7-1', at: [42, 46.5], video: 290, uses: ['strut', 'under'], text: '보 가운데에 대공을 하나씩 세우고, 두 대공 위에 종장여를 얹어요.', view: { az: -34, el: 26, at: [43.1, 45, 46.4] } },
        { id: '7-2', at: [46.5, 52], video: 324, uses: ['roof', 'ridge'], text: '맞배지붕을 뒤집어 놓고, 안쪽 홈에 종도리만 끼워요.', view: { az: -24, el: 36, at: [47.8, 51.9] } },
        { id: '7-3', at: [52, 59], video: 342, uses: ['roof', 'under'], text: '지붕을 다시 바로 세워, 지붕의 종도리가 골조의 종장여 위에 맞물리도록 얹어요.', view: { az: -34, el: 18, at: [55.3, 58.9] } },
      ] },
    { id: '8', label: '점등', title: '불 켜기', video: 363, at: [59, 66], uses: [],
      text: '기단 조명의 USB를 전원에 꽂고, 선 중간에 달린 스위치를 눌러 켜요.',
      note: '옮길 때는 지붕이 아니라 기단을 잡아 주세요.',
      view: { az: 34, el: 27, at: [59], cable: true }, then: [62.3, { az: -31, el: 13, at: [59] }] },
  ],
  done: 59,                                             // 다 지은 시각 (불 켜기 전)
  lampAt: 61.6,                                         // 스위치가 눌리는 시각
  press: { part: 'switch', depth: 1.1 },
  marks: { step: 1, from: 5.6, kind: 'post', text: '①②③④' },      // 부재 머리에 붙일 번호
  plugLabels: [['스위치', 'switch', [88, 16, 11]], ['USB', 'base', [137, -51, 6]]],

  hero: { az: -33, el: 14, at: [59] },
  exploded: { az: -36, el: 17, at: [59], explode: 1 },

  // ── 분해도: 다 폈을 때 옮겨지는 거리 ─────────────────────────────
  explode: {
    stone_fl: [-7, -6, 15], stone_bl: [-7, 6, 15], stone_br: [7, 6, 15], stone_fr: [7, -6, 15],
    post1: [-3, -3, 38], post2: [-3, 3, 38], post3: [3, 3, 38], post4: [3, -3, 38],
    sill_l: [-26, 0, 31], sill_r: [26, 0, 31], jamb_f: [0, -27, 38], jamb_b: [0, 27, 38],
    wall_l: [-52, 0, 46], wall_r: [52, 0, 46], window_f: [0, -58, 46], window_b: [0, 58, 46],
    lintel_f: [0, -14, 66], lintel_b: [0, 14, 66], nose_fl: [-18, -14, 66], nose_bl: [-18, 14, 66], nose_br: [18, 14, 66], nose_fr: [18, -14, 66],
    beam_l: [-12, 0, 84], beam_r: [12, 0, 84], purlin_f: [0, -12, 100], purlin_b: [0, 12, 100],
    strut_l: [-8, 0, 110], strut_r: [8, 0, 110], under: [0, 0, 126], ridge: [0, 0, 146], roof: [0, 0, 170],
  },

  // ── 지붕 열기: 곧게 들어 올린 뒤 뒤로 넘겨, 지붕 안쪽과 바닥의 조명이 함께 보이게 한다 ──
  open: {
    parts: ['roof', 'ridge'],
    view: { az: -27, el: 60, at: [59], open: 1 },
    title: '지붕 열기',
    magnet: true,                                       // 지붕이 자석으로 붙는지. false로 바꾸면 자석이라는 글과 버티고 붙는 움직임이 함께 빠진다
    get text() { return `지붕은 ${this.magnet ? '자석으로 붙어 있어 ' : ''}언제든 들어 열 수 있어요. 안쪽에 보와 대공, 종장여가 드러나고 바닥에는 기단 조명이 보여요.`; },
    note: '종도리는 지붕 안쪽 홈에 끼워져 있어 지붕과 함께 들려요.',
    labels: [                                           // 이름표로 짚어 줄 곳: [이름, 부재, 부재 안의 자리, 세울 쪽(왼쪽 -1)]
      ['맞배지붕', 'roof', [38, -36, 82]], ['종도리', 'ridge', [-40, 0, 97]], ['종장여', 'under', [44, 0, 97]], ['대공', 'strut_l', [-37.5, -4, 90]], ['보', 'beam_l', [-37.5, -15, 83]], ['기단 조명', 'base', [-9, -4, 21], -1],
    ],
    at(o) {
      const s = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, up = s(o / 0.5), back = s((o - 0.28) / 0.72);
      return { pos: [0, 76 * back, 62 * up - 43 * back], rot: quat.axis(X, -104 * back), pivot: [0, 0, 99] };
    },
  },

  // ── 안무 ─────────────────────────────────────────────────────
  choreography(d) {
    const lay = quat.axis(X, -90), T = (n) => this.steps[n].at[0];
    const at = (id, x, y, z = 0, rot = null) => {        // 부재 한가운데를 (x, y)에 두고 바닥(z)에 내려놓는다
      const p = d.model.parts[id], h = [0, 1, 2].map((i) => (p.max[i] - p.min[i]) / 2);
      const e = [[h[0], 0, 0], [0, h[1], 0], [0, 0, h[2]]].map((v) => Math.abs(quat.rotate(rot ?? quat.id, v)[2])).reduce((a, b) => a + b);
      return [x - p.center[0], y - p.center[1], z + e - p.center[2]];
    };
    // 0. 늘어놓기 ─ [x, y, 돌려 눕힌 방향]
    // 줄마다 아래쪽을 맞춰, 묶음 이름이 한 줄로 놓일 자리를 남긴다.
    const table = {
      base: [-117, 106], roof: [118, 104],
      jamb_f: [-146, 4, lay], jamb_b: [-71, 4, quat.mul(lay, quat.axis(Z, 180))],
      wall_l: [-6, 3, quat.mul(lay, quat.axis(Z, 90))], wall_r: [46, 3, quat.mul(lay, quat.axis(Z, -90))],
      window_f: [104, 3, lay], window_b: [156, 3, quat.mul(lay, quat.axis(Z, 180))],
      post1: [-130, -78, lay], post2: [-145, -78, lay], post3: [-160, -78, lay], post4: [-175, -78, lay],
      sill_l: [-98, -84], sill_r: [-86, -84], beam_l: [-56, -84], beam_r: [-42, -84], strut_l: [-14, -102], strut_r: [-1, -102],
      lintel_f: [51, -93], lintel_b: [51, -105], nose_fl: [103, -93], nose_bl: [123, -93], nose_br: [103, -105], nose_fr: [123, -105],
      stone_fl: [155, -83], stone_bl: [175, -83], stone_br: [155, -101], stone_fr: [175, -101],
      purlin_f: [-124, -138], purlin_b: [-124, -150], under: [1, -149], ridge: [126, -149],
    };
    d.layout = table;
    const pose = {};
    for (const [id, [x, y, r]] of Object.entries(table)) { pose[id] = at(id, x, y, 0, r); d.part(id).pos.set(-1e8, pose[id]); if (r) d.part(id).rot.set(-1e8, r); }
    const b = d.model.parts.base, off = pose.base; d.part('switch').pos.set(-1e8, off);
    const away = (id, t0 = T(1) + 0.1) => d.part(id).alpha.to(t0, t0 + 0.7, 0, 'inOut');
    const ready = (id, t, pos, show = 0.55) => { d.part(id).pos.set(t, pos); d.part(id).rot.set(t, quat.id); d.part(id).alpha.set(t, 0).to(t, t + show, 1, 'inOut'); };
    const drop = (id, t0, t1) => d.part(id).pos.to(t0, t1, [0, 0, 0], 'drop');

    // 골조는 묶음으로 오르내린다. 기둥 밑이 22 mm라 바닥에 서면 -22
    const F = d.group('frame'); F.set(-1e8, [0, 0, -22]);
    for (const id of FRAME) d.join(id, 'frame', T(1) - 1e-3);

    // 1. 골조: 기둥 넷이 번호 자리에 서고, 들어 올린 뒤 하인방과 문얼굴을 아래에서 끼운다
    const s1 = T(1);
    for (const id of ['sill_l', 'sill_r', 'jamb_f', 'jamb_b', 'base', 'switch', 'roof', 'ridge', 'under', 'purlin_f', 'purlin_b', 'beam_l', 'beam_r', 'strut_l', 'strut_r', 'lintel_f', 'lintel_b', 'wall_l', 'wall_r', 'window_f', 'window_b', ...Object.keys(nose), ...Object.keys(stone)]) away(id);
    const lift = (p, v) => [p[0] - v[0], p[1] - v[1], p[2] - v[2]];
    [['post1', 34], ['post2', 34], ['post3', 34], ['post4', [0, -26, 34]]].forEach(([id, arc], i) => {      // 넷째는 먼저 선 기둥을 앞으로 돌아 지나간다
      const t0 = s1 + 0.35 + i * 0.3, k = d.part(id);
      k.pos.set(s1 - 1e-3, lift(pose[id], [0, 0, -22])).to(t0, t0 + 1.5 + i * 0.07, [0, 0, 0], 'inOut', arc); k.rot.to(t0 + 0.08, t0 + 0.95, quat.id, 'inOut');
    });
    const under = [['sill_l', [-30, 0, -28], 4.0], ['sill_r', [30, 0, -28], 4.25], ['jamb_f', [0, -34, -28], 5.5], ['jamb_b', [0, 34, -28], 5.75]];
    for (const [id, from, t] of under) {
      const k = d.part(id), t0 = s1 + t;                 // 끼울 자리 앞에 놓였다가, 밑으로 들어가 밀어 올린다
      k.pos.set(s1 - 1e-3, lift(pose[id], [0, 0, -22])); ready(id, s1 + (from[1] ? 1.9 : 1.6), [from[0] * 1.5, from[1] * 1.5, 0]);
      k.pos.to(s1 + 3.0, s1 + 3.7, [from[0], from[1], from[2]], 'inOut').to(t0, t0 + 0.6, [0, 0, from[2]], 'inOut').to(t0 + 0.6, t0 + 1.35, [0, 0, 0], 'drop');
    }
    F.to(s1 + 3.0, s1 + 3.7, [0, 0, 6], 'inOut').to(s1 + 7.5, s1 + 8.3, [0, 0, -22], 'inOut');

    // 2. 초석: 골조를 들고, 바닥에 놓인 초석(밑면 17 mm)을 발마다 밑에서 끼운다. 다 끼우면 골조와 한 묶음이 된다
    const s2 = T(2); F.to(s2 + 0.2, s2 + 1.0, [0, 0, 8], 'inOut');
    Object.entries(stone).forEach(([id, [sx, sy]], i) => {
      ready(id, s2 + 0.1 + i * 0.08, [sx * 26, sy * 20, -17]);
      d.part(id).pos.to(s2 + 1.0 + i * 0.1, s2 + 1.7 + i * 0.1, [0, 0, -17], 'inOut').to(s2 + 1.8 + i * 0.28, s2 + 2.5 + i * 0.28, [0, 0, 8], 'drop').set(s2 + 3.65, [0, 0, 0]);
      d.join(id, 'frame', s2 + 3.65);
    });
    F.to(s2 + 3.7, s2 + 4.4, [0, 0, -17], 'inOut');

    // 3. 기단: 골조를 들고, 옆에서 들어온 기단에 내려 앉힌다
    const s3 = T(3); F.to(s3 + 0.2, s3 + 1.1, [0, 0, 30], 'inOut').to(s3 + 2.9, s3 + 4.3, [0, 0, 0], 'drop');
    for (const id of ['base', 'switch']) { ready(id, s3 + 0.4, [70, 6, 0], 0.7); d.part(id).pos.to(s3 + 0.7, s3 + 2.5, [0, 0, 0], 'inOut'); }

    // 4. 벽체와 창살
    const s4 = T(4); [['wall_l', 0.2], ['wall_r', 0.5], ['window_f', 2.4], ['window_b', 2.8]].forEach(([id, t]) => { ready(id, s4 + t, [0, 0, 66]); drop(id, s4 + t + 0.6, s4 + t + 2.3); });

    // 5. 창방, 뺄목
    const s5 = T(5); [['lintel_f', 0.2], ['lintel_b', 0.5]].forEach(([id, t]) => { ready(id, s5 + t, [0, 0, 42]); drop(id, s5 + t + 0.6, s5 + t + 1.7); });
    Object.entries(nose).forEach(([id, [sx]], i) => { const t = s5 + 2.5 + i * 0.3; ready(id, t, [sx * 14, 0, 30]); d.part(id).pos.to(t + 0.3, t + 0.8, [0, 0, 30], 'inOut').to(t + 0.8, t + 1.6, [0, 0, 0], 'drop'); });

    // 6. 보 다음에 도리
    const s6 = T(6); [['beam_l', 0.2, 42], ['beam_r', 0.5, 42], ['purlin_f', 2.7, 46], ['purlin_b', 3.0, 46]].forEach(([id, t, h]) => { ready(id, s6 + t, [0, 0, h]); drop(id, s6 + t + 0.6, s6 + t + 1.8); });

    // 7-1. 대공 둘, 종장여
    const s7 = T(7); [['strut_l', 0.2, 40], ['strut_r', 0.45, 40], ['under', 2.1, 44]].forEach(([id, t, h]) => { ready(id, s7 + t, [0, 0, h]); drop(id, s7 + t + 0.6, s7 + t + 1.7); });

    // 7-2. 뒤집은 지붕에 종도리, 7-3. 다시 세워 종장여 위로
    const [, p2, p3] = this.steps[7].parts.map((p) => p.at[0]), roof = d.model.parts.roof, flip = quat.axis(X, 180), low = roof.max[2] - roof.center[2];
    const seat = [6, -128, low - roof.center[2]], k = d.part('roof');      // 뒤집은 지붕은 집 앞에 놓는다
    ready('roof', p2 + 0.1, seat, 0.7); k.rot.set(p2 + 0.1, flip);
    ready('ridge', p2 + 1.2, [0, 0, -46]); d.part('ridge').pos.to(p2 + 1.9, p2 + 3.5, [0, 0, 0], 'drop');   // 지붕을 기준으로 한 자리(뒤집혀 있어 -가 위)
    d.attach('ridge', 'roof', p2, 1e9);
    k.pos.to(p3 + 0.3, p3 + 1.7, [3, -92, 92], 'inOut').to(p3 + 1.7, p3 + 3.2, [0, 0, 58], 'inOut').to(p3 + 3.6, p3 + 5.0, [0, 0, 0], 'drop');
    k.rot.to(p3 + 0.7, p3 + 2.7, quat.id, 'inOut');
  },
};
