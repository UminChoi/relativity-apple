// 그림·격자·좌표 테스트용 고정 레벨. 게임의 레벨이 바뀌어도 흔들리지 않게 따로 둔다.
// 번호는 예전 레벨의 번호를 그대로 쓴다: 1 평탄, 2 시간 ×2 띠, 3 시간 ×½ 띠, 6 공간 ×2, 8 시간 ×¼, 12 시간·공간이 겹침, 14 넓은 공간 ×2, 15 블랙홀(따라가는 카메라).
import { createState } from '../../src/sim/sim';
import type { EntityDef, Level } from '../../src/sim/types';

const open = (n: number) => '.'.repeat(n);
const field = (n: number, rows: number) => Array.from({ length: rows }, () => open(n));
const at = (x: number, y: number, ax: number, ay: number, R = 30): EntityDef[] => [{ type: 'player', x, y }, { type: 'apple', x: ax, y: ay, R, pinned: true }];
const GAP = open(10) + '#' + open(10);

export const FIELDS: Level[] = [
  { id: 1, name: '평탄', map: field(14, 8), entities: at(2.5, 4, 11.5, 4) },
  { id: 2, name: '빠른 띠', map: [open(44), open(44), '..' + '#'.repeat(40) + '..', ...field(44, 5)], time: [{ shape: 'rect', pos: [22, 6.25], size: [44, 1.5], strength: 2, falloff: 3 }], entities: at(1.5, 1.5, 42.5, 1.5) },
  { id: 3, name: '느린 띠', map: field(36, 11), time: [{ shape: 'rect', pos: [18, 5.5], size: [18, 1], strength: 0.5, falloff: 3 }], entities: at(1.5, 5.5, 34.5, 5.5) },
  { id: 6, name: '좁은 틈', map: ['W', '#', '#', '#', '#', '#', '#', 'T', 'W'].map((c) => GAP.replace('#', c)), space: [{ shape: 'circle', pos: [10.5, 7.75], size: 1.5, strength: 2, falloff: 3 }], entities: at(2.5, 3.5, 18.5, 3.5) },
  { id: 8, name: '아주 느린 곳', map: field(22, 10), time: [{ shape: 'circle', pos: [4.5, 6.5], size: 1, strength: 0.25, falloff: 2 }, { shape: 'rect', pos: [17, 5], size: [12, 18], strength: 0.25, falloff: 3 }], entities: at(2.5, 2.5, 4.5, 6.5) },
  {
    id: 12, name: '겹친 장', map: field(40, 12),
    time: [{ shape: 'rect', pos: [20, 2], size: [26, 1], strength: 2, falloff: 2 }, { shape: 'rect', pos: [20, 9], size: [26, 1], strength: 2, falloff: 2 }],
    space: [{ shape: 'rect', pos: [20, 2], size: [26, 1], strength: 2, falloff: 2 }, { shape: 'rect', pos: [20, 9], size: [26, 1], strength: 0.5, falloff: 2 }],
    entities: at(1.5, 5.5, 38.5, 5.5),
  },
  { id: 14, name: '넓은 밀도', map: field(22, 7), space: [{ shape: 'rect', pos: [11.5, 3.5], size: [9, 7], strength: 2, falloff: 2 }], entities: at(3.5, 3.5, 19.5, 3.5) },
  {
    id: 15, name: '블랙홀', map: field(32, 20), camera: 'follow',
    masses: [{ kind: 'hole', pos: [21, 10], radius: 1.5, reach: 10.5, slow: 0.05, dense: 3.6, pull: 40 }],
    entities: at(2.5, 10, 19, 10),
  },
];

export const fieldLevel = (id: number): Level => FIELDS.find((l) => l.id === id)!;
/** 번호로 새 상태를 만든다 */
export const fieldState = (id: number) => createState(fieldLevel(id));
