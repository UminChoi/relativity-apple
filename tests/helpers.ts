import { decodeInputs } from '../src/levels/replay';
import { createState, step } from '../src/sim/sim';
import type { Level, State } from '../src/sim/types';

/** 입력열을 끝까지 실행한다. 입력이 끝나도 진행 중이면 extraWait 스텝만큼 가만히 기다린다. */
export function runInputs(level: Level, rle: string, extraWait = 0): State {
  const s = createState(level);
  for (const i of decodeInputs(rle)) {
    if (s.status !== 'playing') break;
    step(s, i);
  }
  for (let k = 0; k < extraWait && s.status === 'playing'; k++) step(s, { dx: 0, dy: 0 });
  return s;
}

/** 테스트용 빈 방 레벨 */
export function roomLevel(w: number, h: number, extra: Partial<Level> = {}): Level {
  const map = [];
  for (let j = 0; j < h; j++) map.push(j === 0 || j === h - 1 ? '#'.repeat(w) : '#' + '.'.repeat(w - 2) + '#');
  return { id: 99, name: 'test', map, time: [], space: [], entities: [], ...extra };
}
