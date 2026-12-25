// 시뮬레이터에 올릴 집 목록. 새 집은 폴더(모델 파일 + kit.js)를 만들고 여기에 한 줄 더한다.

export const kits = [
  { id: 'hankan', name: '한칸', load: () => import('./hankan/kit.js') },
  { id: 'sekan', name: '세칸', soon: '팔작지붕을 얹은 세칸도 한칸처럼 부재를 하나씩 끼워 지어 볼 수 있게 준비하고 있어요.' },
];
