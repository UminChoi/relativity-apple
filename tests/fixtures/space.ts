// 테스트와 스크린샷용 레벨: 게임의 레벨 목록과 상관없이 규칙과 그림을 확인한다.
import { hole, neutron, star } from '../../src/levels/levels';
import type { EntityDef, Level, MassDef } from '../../src/sim/types';

const player = (x: number, y: number): EntityDef => ({ type: 'player', x, y });

/** 열린 공간에 질량체만 놓은 레벨 */
export const massLevel = (masses: MassDef[], at: [number, number] = [2.5, 6.5], entities: EntityDef[] = []): Level => ({
  id: 900, name: '시험', map: Array.from({ length: 13 }, () => '.'.repeat(24)), masses, entities: [player(...at), ...entities],
});

/** 모든 요소를 한 화면에: 항성, 중성자별, 블랙홀, 균열, 못 박힌 사과와 끌려가는 사과, 씨앗 */
export const GALLERY: Level = {
  id: 901,
  name: '모음',
  map: [
    '............##..............',
    '............##..............',
    '............B#..............',
    '.............R..............',
    '............................',
    '............................',
    '............................',
    '............#L..............',
    '...........###..............',
    '####.......####.............',
    '#####......#####............',
    'WWWWWWW...WWWWWWWWW.........',
    'WWWWWWWW.WWWWWWWWWWW........',
    'WWWWWWWW.WWWWWWWWWWWW.......',
  ],
  masses: [star(5, 5), neutron(18.5, 7.5), hole(23, 3)],
  entities: [
    player(9.5, 5),
    { type: 'apple', x: 20.5, y: 1.4, R: 200, pinned: true },
    { type: 'apple', x: 9.5, y: 7.6, R: 30 },
    { type: 'seed', x: 25.5, y: 9.5, G: 6, R: 30, pinned: true },
    { type: 'seed', x: 2.5, y: 2.5, G: 3, R: 30, pinned: true },
  ],
};
