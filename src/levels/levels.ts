// 레벨 데이터. 맵 크기·질량체 배치·R/G 등 레벨 수치는 이 파일에서 고친다.
// 수치를 고치면 `npm run gen` 으로 정답/오답 입력열을 다시 만들고 `npm test` 로 확인한다.
import type { Level, MassDef } from '../sim/types';

const open = (n: number) => '.'.repeat(n);
/** 열린 공간 n × rows */
const field = (n: number, rows: number) => Array.from({ length: rows }, () => open(n));

// 질량체의 기본 모습. 레벨마다 over 로 일부만 바꿀 수 있다 (시간·공간·중력의 세기는 서로 독립이다).
type Over = Partial<Omit<MassDef, 'kind' | 'pos'>>;

/** 행성: 잘 밀리는 물체. 중력은 약하고 시간은 거의 그대로다. 사과는 표면에 얹힌다 */
export const planet = (x: number, y: number, over: Over = {}): MassDef => ({ kind: 'planet', pos: [x, y], radius: 0.8, reach: 3, slow: 0.97, dense: 1.1, pull: 0.75, ...over });
/** 항성: 중력이 뚜렷하지만 걸어서 벗어난다. 시간은 조금만 느리다. 뜨거워서 사과가 닿으면 불탄다 */
export const star = (x: number, y: number, over: Over = {}): MassDef => ({ kind: 'star', pos: [x, y], radius: 1.2, reach: 5, slow: 0.8, dense: 1.4, pull: 3, ...over });
/** 중성자별: 가까이에서는 대시로만 벗어나고, 오래 붙어 있으면 시간 지연이 문제가 된다. 두 번 밀어야 항성만큼 간다 */
export const neutron = (x: number, y: number, over: Over = {}): MassDef => ({ kind: 'neutron', pos: [x, y], radius: 0.5, reach: 4.5, slow: 0.4, dense: 2.2, pull: 9, ...over });
/** 쌍성계: 똑같은 두 별이 (x, y) 를 가운데 두고 서로 마주 보며 돈다. r = 중심에서 별까지, start = 첫 별의 방향(라디안) */
export const binary = (make: (x: number, y: number, over?: Over) => MassDef, x: number, y: number, r: number, period: number, start = 0, over: Over = {}): MassDef[] =>
  [start, start + Math.PI].map((a) => make(x + Math.cos(a) * r, y + Math.sin(a) * r, { ...over, orbit: { center: [x, y], period } }));
/** 블랙홀: 시공간을 크게 휜다. 너무 가까우면 대시로도 벗어날 수 없고, 지평선(radius)을 넘으면 끝난다. 다른 질량체를 삼킨다 */
export const hole = (x: number, y: number, over: Over = {}): MassDef => ({ kind: 'hole', pos: [x, y], radius: 1.2, reach: 7, slow: 0.05, dense: 3.4, pull: 45, ...over });

// ---------------- 1: 이동과 먹기 ----------------
const L1: Level = {
  id: 1,
  name: '사과',
  map: field(14, 8),
  entities: [
    { type: 'player', x: 2.5, y: 4 },
    { type: 'apple', x: 11.5, y: 4, R: 20 },
  ],
};

// ---------------- 2: 항성 ----------------
// 항성 너머의 사과가 항성으로 끌려가고 있다. 닿으면 불타므로 그 전에 먹어야 한다.
// 똑바로 가면 항성에 막히고, 너무 크게 돌면 늦는다.
const L2: Level = {
  id: 2,
  name: '항성',
  map: field(24, 13),
  masses: [star(12, 6.5)],
  entities: [
    { type: 'player', x: 3.5, y: 6.5 },
    { type: 'apple', x: 16.85, y: 6.5, R: 20 },
  ],
};

// ---------------- 3: 행성 ----------------
// 우주의 균열에 난 하나뿐인 틈을 행성이 막고 있다. 대시로 부딪혀 밀어내야 지나갈 수 있다.
const L3_ROW = open(9) + '##' + open(13);
const L3_END = open(9) + 'WW' + open(13);
const L3: Level = {
  id: 3,
  name: '행성',
  map: [L3_END, L3_ROW, L3_ROW, L3_ROW, open(24), open(24), L3_ROW, L3_ROW, L3_ROW, L3_END],
  masses: [planet(10, 5)],
  entities: [
    { type: 'player', x: 3.5, y: 5 },
    { type: 'apple', x: 20.5, y: 2.5, R: 11 },
  ],
};

// ---------------- 4: 중성자별 ----------------
// 쌍성계: 두 중성자별이 서로의 둘레를 돈다. 그 사이를 곧게 지나갈 수는 있지만 두 별의 시간 지연이 겹쳐,
// 지나는 동안 바깥의 사과가 13초 늙는다. 위나 아래로 돌아가면 5~7초다. (별의 회전에 맞춰 비스듬히 대시하면 드물게 사이로도 이길 수 있다)
// 몸이 40% 인 채로 시작한다: 가운데를 대시 네다섯 번으로 뚫는 길을 막는다 (세 번까지는 가장 잘 써도 9초 넘게 늙는다).
const L4: Level = {
  id: 4,
  name: '중성자별',
  map: field(24, 15),
  hunger: { start: 0.4 },
  masses: binary(neutron, 12, 7.5, 2.4, 3.5, -Math.PI / 2, { reach: 7, pull: 7 }),
  entities: [
    { type: 'player', x: 2.5, y: 7.5 },
    { type: 'apple', x: 21.5, y: 7.5, R: 8.5 },
  ],
};

// ---------------- 5: 탈출 ----------------
// 첫 사과는 중성자별의 "걸어서 탈출 한계" 안에 못 박혀 있다. 먹으러 들어가면 걸어서는 나올 수 없고, 별을 비켜 대시해야 한다.
// 첫 사과가 먼저 썩으므로, 바깥 사과부터 먹고 마지막에 뛰어드는 길은 막혀 있다.
const L5: Level = {
  id: 5,
  name: '탈출',
  map: field(24, 13),
  masses: [neutron(10, 6.5)],
  entities: [
    { type: 'player', x: 2.5, y: 6.5 },
    { type: 'apple', x: 8.9, y: 6.5, R: 2, pinned: true },
    { type: 'apple', x: 21.5, y: 6.5, R: 9 },
  ],
};

// ---------------- 6: 좁은 틈 ----------------
// 우주의 균열은 공간이 빽빽해져도 그대로다. 균열에 난 하나뿐인 틈(0.5타일)은 평소의 몸(0.8타일)보다 좁다.
// 멀리 떠 있는 중성자별을 대시로 밀어 균열에 붙이면, 틈 둘레의 공간이 빽빽해져 몸이 0.4타일로 작아지고 지나갈 수 있다.
// 별에 바짝 붙어서 대시하면 한 번에, 떨어져서 대시하면 두 번 만에 붙는다. 별이 틈에서 2타일쯤 떨어져 있으면 모자란다.
// 이 별은 다른 중성자별보다 공간을 더 세게, 더 넓게 휘고, 걸어서 벗어날 수 있을 만큼만 끌어당긴다.
// 틈 아래의 얇은 선반은 별이 지나갈 길을 잡아 주고, 별에 끌리는 몸을 받쳐 틈의 높이에 맞춰 준다.
const L6: Level = {
  id: 6,
  name: '좁은 틈',
  map: ['W', '#', '#', '#', 'T', '#', '#', '#', '#', '#', '#', '#', 'W'].map((c, y) => (y === 5 ? open(8) + 'TTT' : open(11)) + c + open(12)),
  masses: [neutron(7.2, 6.1, { dense: 3.5, reach: 6, pull: 4 })],
  entities: [
    { type: 'player', x: 0.6, y: 6.1 },
    { type: 'apple', x: 20.5, y: 4.75, R: 30 },
  ],
};

// ---------------- 7: 블랙홀 ----------------
// 레벨 5 의 반대다. 첫 사과는 블랙홀의 "대시로 탈출 한계" 안에 못 박혀 있어, 먹으러 들어가면 무엇을 해도 나올 수 없다.
// 그래서 바깥 사과를 먼저 먹고 마지막에 뛰어들어야 한다. 다 먹으면 끝나므로 나올 필요가 없다.
// 안쪽 사과의 신선도는 3초뿐이지만 시간이 거의 멈춘 곳이라 기다려 준다. 사과가 있는 왼쪽으로 돌아와서 뛰어들어야 사과를 지난다.
const L7: Level = {
  id: 7,
  name: '블랙홀',
  map: field(26, 15),
  masses: [hole(13, 7.5, { reach: 6 })],
  entities: [
    { type: 'player', x: 2.5, y: 7.5 },
    { type: 'apple', x: 10.8, y: 7.5, R: 3, pinned: true },
    { type: 'apple', x: 23.5, y: 7.5, R: 10 },
  ],
};

// ---------------- 8: 길을 막은 항성 ----------------
// 항성이 하나뿐인 틈의 입구에 끼어 있다. 레벨 3 의 행성처럼 앞으로 밀면 벽에 막히고, 천장과 왼쪽의 얇은 벽 때문에 위나 왼쪽으로도 치울 수 없다.
// 왼쪽 위에서 비스듬히 밀어 아래로 보내면, 통로를 따라 미끄러지다가 블랙홀에 끌려가 삼켜지고 길이 열린다.
// 항성은 통로에 꼭 맞게 조금 크다 (1.24): 기본 크기면 왼쪽 위로 살짝 비켜 놓고 비집고 들어갈 수 있다.
// 블랙홀의 영향 범위 바로 밖에 있어, 밀기 전에는 스스로 끌려가지 않는다. 밀고 나서 따라 내려가면 함께 삼켜진다.
const L8: Level = {
  id: 8,
  name: '길 치우기',
  map: ['W', '#', '#', '#', '.', '#', '#', '#', '#', '#', '#', '#', '#', '#', 'W'].map((c, y) => (y === 2 ? open(10) + '###' : y >= 5 && y <= 7 ? open(10) + 'L..' : open(13)) + c + open(12)),
  masses: [star(11.755, 4.5, { radius: 1.24 }), hole(11.755, 11.8, { reach: 5 })],
  entities: [
    { type: 'player', x: 3, y: 4.5 },
    { type: 'apple', x: 21.5, y: 4.5, R: 14 },
  ],
};

export const LEVELS: Level[] = [L1, L2, L3, L4, L5, L6, L7, L8];
