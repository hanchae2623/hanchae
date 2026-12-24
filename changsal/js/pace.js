/**
 * 기기에 맞춰 그림의 촘촘함을 정한다.
 * 장면마다 걸린 시간을 재다가 버거워지면 조금 거칠게 그려 움직임이 끊기지 않게 한다.
 */
const SLOW = .022, SMOOTH = 1 / 60;                 // 한 장면에 이보다 오래 걸리면 버겁다, 바라는 시간 (초)
const COARSEST = .75;                               // 가장 거친 정도
const SAMPLES = 24, ENOUGH = .8;                    // 잴 장면 수. 느린 기기는 이만큼의 시간(초)만 재도 안다

const within = (low, x, high) => Math.min(high, Math.max(low, x));

/** 장면마다 걸린 시간(초)을 알려 주는 함수를 돌려준다. room.detail을 고친다 */
export function watchPace(room) {
  let skip = .2, took = [], spent = 0;              // 처음 잠깐은 재지 않는다
  let limit = SLOW, before = null;                  // 이보다 오래 걸리면 버겁다, 거칠게 바꾸기 전의 { detail, middle }
  return seconds => {
    if ((skip -= seconds) > 0) return;
    spent += seconds;
    if (took.push(seconds) < SAMPLES && (spent < ENOUGH || took.length < 5)) return;
    const middle = took.sort((a, b) => a - b)[took.length >> 1], { detail } = room;
    [took, spent] = [[], 0];

    if (before && Math.abs(middle / before.middle - 1) < .1) {
      room.detail = before.detail;                  // 거칠게 그려도 그대로면 화면이 원래 그만큼 천천히 바뀌는 것이다 (절전 모드)
      limit = middle * 1.3;
      before = null;
    } else if (middle <= limit || detail <= COARSEST) before = null;
    else {
      before = { detail, middle };
      room.detail = Math.max(COARSEST, detail * within(.5, Math.sqrt(SMOOTH / middle), .8));       // 걸리는 시간은 촘촘함의 제곱을 따라간다
      skip = .1;
    }
  };
}
