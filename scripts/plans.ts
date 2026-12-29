// 개발용: 레벨별 경유점 계획. kind = 'good'(정답) | 'wrong'(의도된 오답) | 'probe'(수치 확인용)
import type { Action } from './autopilot';

export interface Plan {
  level: number;
  kind: 'good' | 'wrong' | 'probe';
  name: string;
  actions: Action[];
}

/** 레벨 2: 항성을 높이 y 로 돌아 넘는다 */
const over = (y: number): Action[] => [{ to: [9.5, y] }, { to: [14, y] }, { to: [15.5, 6.5] }];

/** 레벨 4: 쌍성계를 높이 y 로 돌아간다 */
const around = (y: number): Action[] => [{ to: [9, y] }, { to: [15, y] }, { to: [21.5, 7.5] }];

/** 레벨 5: 못 박힌 사과를 먹을 때까지 곧장 들어간다 */
const dive: Action[] = [{ hold: { dx: 1, dy: 0 }, until: (s) => s.fruits[0].stage === 'eaten', max: 400 }];

/** 레벨 6: 별을 오른쪽으로 민다 (대시 n 번, 별의 중심에서 gap 타일 앞에서) */
const pushStar = (n: number, gap = 0.85): Action[] => Array.from({ length: n }, (): Action[] => [{ hold: { dx: 1, dy: 0 }, until: (s) => s.hero.dash === 0 && s.masses[0].x - s.hero.x < gap, max: 300 }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 40 }]).flat();
/** 별을 떠나 선반의 왼쪽 끝을 돌아 올라간다 */
const toGap: Action[] = [{ hold: { dx: -1, dy: 0 }, until: (s) => s.hero.x < 7.2, max: 200 }, { hold: { dx: 0, dy: -1 }, until: (s) => s.hero.y < 4.6, max: 200 }];
/** 오른쪽만 눌러 틈을 지난다 */
const through: Action = { hold: { dx: 1, dy: 0 }, until: (s) => s.hero.x > 13.5, max: 500 };

/** 레벨 7: 블랙홀을 높이 y 로 돌아 바깥 사과를 먹는다 / 같은 길로 돌아와 높이 at 에 선다 */
const outer7 = (y: number): Action[] => [{ to: [8, y] }, { to: [18, y] }, { to: [23.5, 7.5] }];
const back7 = (y: number, at = 7.5): Action[] => [{ to: [18, y] }, { to: [8, y] }, { to: [5, at] }];
const plunge = (dx: number): Action => ({ hold: { dx, dy: 0 }, steps: 900 });

/** 레벨 8: (x, y) 에서 오른쪽 아래로 대시해 항성을 민 뒤 틈을 지난다 */
const shoveDown = (x: number, y: number): Action[] => [{ to: [x, y] }, { dash: [1, 1] }, { wait: 40 }, { to: [11, 4.5] }, { to: [15, 4.5] }, { to: [21.5, 4.5] }];

export const PLANS: Plan[] = [
  { level: 1, kind: 'good', name: 'straight', actions: [{ to: [11.5, 4] }] },

  { level: 2, kind: 'good', name: '항성을 돌아 넘어 먹음', actions: over(3.8) },
  { level: 2, kind: 'wrong', name: '똑바로 감', actions: [{ hold: { dx: 1, dy: 0 }, steps: 900 }] },
  { level: 2, kind: 'wrong', name: '기다림', actions: [{ wait: 900 }] },
  ...[0, 1, 2, 3, 4.5].map((y): Plan => ({ level: 2, kind: 'probe', name: `y=${y}`, actions: over(y) })),
  { level: 2, kind: 'probe', name: '항성을 사과로 민다', actions: [{ to: [9, 6.5] }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 200 }] },

  { level: 3, kind: 'good', name: '행성을 밀고 지나감', actions: [{ to: [7.6, 5] }, { dash: [1, 0] }, { to: [12.5, 5] }, { to: [15, 2.5] }, { to: [20.5, 2.5] }] },
  { level: 3, kind: 'wrong', name: '걷기만 함', actions: [{ hold: { dx: 1, dy: 0 }, steps: 1000 }] },
  { level: 3, kind: 'wrong', name: '균열을 돌아가려 함', actions: [{ to: [7.5, -3] }, { hold: { dx: 1, dy: 0 }, steps: 1000 }] },
  { level: 3, kind: 'probe', name: '시작하자마자 대시', actions: [{ dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 1000 }] },

  { level: 4, kind: 'good', name: '쌍성계를 돌아감', actions: around(2) },
  { level: 4, kind: 'wrong', name: '사이로 걸어감', actions: [{ hold: { dx: 1, dy: 0 }, steps: 900 }] },
  { level: 4, kind: 'wrong', name: '사이로 대시 두 번', actions: [{ to: [9, 7.5] }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 40 }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 900 }] },
  ...[4, 3, 1, 0, -1, 11, 12, 13, 14, 15].map((y): Plan => ({ level: 4, kind: 'probe', name: `y=${y}`, actions: around(y) })),

  { level: 5, kind: 'good', name: '먹고 옆으로 대시해 탈출', actions: [...dive, { dash: [0, -1] }, { hold: { dx: 0, dy: -1 }, steps: 35 }, { to: [10, 3.2] }, { to: [15, 4] }, { to: [21.5, 6.5] }] },
  { level: 5, kind: 'wrong', name: '먹고 걸어 나오려 함', actions: [...dive, { hold: { dx: -1, dy: -1 }, steps: 900 }] },
  { level: 5, kind: 'wrong', name: '별 쪽으로 대시', actions: [...dive, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 900 }] },
  { level: 5, kind: 'wrong', name: '바깥 사과 먼저', actions: [{ to: [8, 3.5] }, { to: [13, 3.5] }, { to: [21, 6.5] }, { to: [8.9, 6.5] }] },
  ...([[-1, 0], [-1, -1], [0, 1]] as [number, number][]).map((d): Plan => ({ level: 5, kind: 'probe', name: `대시 ${d}`, actions: [...dive, { dash: d }, { hold: { dx: d[0], dy: d[1] }, steps: 35 }, { to: [d[0] < 0 ? 8 : 10, d[1] > 0 ? 9.8 : 3.2] }, { to: [15, d[1] > 0 ? 9 : 4] }, { to: [21.5, 6.5] }] })),

  { level: 6, kind: 'good', name: '별을 틈 옆으로 밀고 지나감', actions: [...pushStar(1), ...toGap, { dash: [1, 0] }, through, { to: [20.5, 4.75] }] },
  { level: 6, kind: 'wrong', name: '별을 두고 틈으로 곧장', actions: [{ to: [4, 3.6] }, { to: [8.5, 4.5] }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 1800 }] },
  { level: 6, kind: 'wrong', name: '멀리서 한 번만 밀고 틈으로', actions: [...pushStar(1, 1.5), { hold: { dx: -1, dy: -1 }, until: (s) => s.hero.y < 4.4, max: 300 }, { hold: { dx: 1, dy: 0 }, steps: 1800 }] },
  ...([[2, 1.5], [3, 0.85]] as const).map(([n, gap]): Plan => ({ level: 6, kind: 'probe', name: `${gap}타일 앞에서 ${n}번 밀고 걸어서`, actions: [...pushStar(n, gap), ...toGap, through, { to: [20.5, 4.75] }] })),

  { level: 7, kind: 'good', name: '바깥 사과를 먹고 돌아와 뛰어듦', actions: [...outer7(1), ...back7(1), plunge(1)] },
  { level: 7, kind: 'wrong', name: '안쪽 사과 먼저', actions: [plunge(1)] },
  { level: 7, kind: 'wrong', name: '안쪽 사과를 먹고 대시로 탈출하려 함', actions: [{ hold: { dx: 1, dy: 0 }, until: (s) => s.fruits[0].stage === 'eaten', max: 400 }, { dash: [-1, 0] }, plunge(-1)] },
  { level: 7, kind: 'wrong', name: '바깥 사과를 먹고 오른쪽에서 뛰어듦', actions: [...outer7(1), plunge(-1)] },
  ...[2, 1.5, 0, 13, 14].map((y): Plan => ({ level: 7, kind: 'probe', name: `y=${y}`, actions: [...outer7(y), ...back7(y), plunge(1)] })),
  ...[-1, -0.5, 0.5, 1].map((d): Plan => ({ level: 7, kind: 'probe', name: `높이 ${d} 어긋나 뛰어듦`, actions: [...outer7(1), ...back7(1, 7.5 + d), plunge(1)] })),

  { level: 8, kind: 'good', name: '왼쪽 위에서 블랙홀 쪽으로 밀어 넣음', actions: shoveDown(9.5, 3) },
  { level: 8, kind: 'wrong', name: '레벨 3 처럼 앞으로 밂', actions: [{ to: [9, 4.5] }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 60 }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 1200 }] },
  { level: 8, kind: 'wrong', name: '걷기만 함', actions: [{ hold: { dx: 1, dy: 0 }, steps: 1200 }] },
  { level: 8, kind: 'wrong', name: '민 별을 따라 내려감', actions: [{ to: [9.5, 3] }, { dash: [1, 1] }, { hold: { dx: 1, dy: 1 }, steps: 400 }] },
  ...([[10, 3.45], [9.3, 2.6], [9, 3.4]] as const).map(([x, y]): Plan => ({ level: 8, kind: 'probe', name: `(${x}, ${y}) 에서 밂`, actions: shoveDown(x, y) })),
];
