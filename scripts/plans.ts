// 개발용: 레벨별 경유점 계획. kind = 'good'(정답) | 'wrong'(의도된 오답) | 'probe'(수치 확인용)
import type { Action } from './autopilot';
import type { State } from '../src/sim/types';

const doorOpen = (i: number) => (s: State) => s.doors[i].isOpen;
const grown = (i: number) => (s: State) => s.fruits[i].stage !== 'seed';
/** 순찰 장애물이 위쪽에 있어 아래로 지나가도 안전할 때 */
const patrolHigh = (s: State) => s.patrols[0].y < 2.6;

export interface Plan {
  level: number;
  kind: 'good' | 'wrong' | 'probe';
  name: string;
  actions: Action[];
}

export const PLANS: Plan[] = [
  { level: 1, kind: 'good', name: 'straight', actions: [{ to: [11.5, 4] }] },

  { level: 2, kind: 'good', name: 'deep detour', actions: [{ to: [1.5, 6] }, { to: [42.5, 6] }, { to: [42.5, 1.5] }] },
  { level: 2, kind: 'wrong', name: '직선 통로', actions: [{ to: [42.5, 1.5] }] },
  { level: 2, kind: 'wrong', name: '얕은 우회(y=3.5)', actions: [{ to: [1.5, 3.5] }, { to: [42.5, 3.5] }, { to: [42.5, 1.5] }] },
  { level: 2, kind: 'probe', name: 'mid detour', actions: [{ to: [1.5, 4.5] }, { to: [42.5, 4.5] }, { to: [42.5, 1.5] }] },

  { level: 3, kind: 'good', name: 'edge top', actions: [{ to: [5.5, 1.5] }, { to: [30.5, 1.5] }, { to: [34.5, 5.5] }] },
  { level: 3, kind: 'wrong', name: '가운데 직선', actions: [{ to: [34.5, 5.5] }] },
  { level: 3, kind: 'probe', name: 'row 2', actions: [{ to: [4.5, 2.5] }, { to: [31.5, 2.5] }, { to: [34.5, 5.5] }] },
  { level: 3, kind: 'probe', name: 'row 3', actions: [{ to: [3.5, 3.5] }, { to: [32.5, 3.5] }, { to: [34.5, 5.5] }] },
  { level: 3, kind: 'wrong', name: '가운데 옆줄(y=4.5)', actions: [{ to: [2.5, 4.5] }, { to: [33.5, 4.5] }, { to: [34.5, 5.5] }] },

  { level: 4, kind: 'good', name: 'apple, slow center', actions: [{ to: [2.9, 4.5] }, { to: [14.5, 4.5] }, { until: grown(1) }, { to: [20.5, 4.5] }] },
  { level: 4, kind: 'wrong', name: '씨앗부터 기다림', actions: [{ to: [14.5, 4.5] }, { until: grown(1) }, { to: [20.5, 4.5] }, { to: [2.9, 4.5] }] },
  { level: 4, kind: 'wrong', name: '사과를 먹고 씨앗 옆에서 기다림(굶음)', actions: [{ to: [2.9, 4.5] }, { to: [19.5, 4.5] }, { until: grown(1) }, { to: [20.5, 4.5] }] },

  {
    level: 5, kind: 'good', name: 'deep lane',
    actions: [{ to: [3.6, 1.5] }, { until: doorOpen(0) }, { to: [5.5, 1.5] }, { to: [9.5, 5.5] }, { to: [31.5, 5.5] }, { to: [35.5, 1.5] }, { to: [36.6, 1.5] }, { to: [38, 5.5] }, { until: patrolHigh }, { to: [41.5, 5.5] }],
  },
  {
    level: 5, kind: 'wrong', name: '위쪽 직선',
    actions: [{ to: [3.6, 1.5] }, { until: doorOpen(0) }, { to: [34.6, 1.5] }, { until: doorOpen(1) }, { to: [36.6, 1.5] }, { to: [38, 5.5] }, { until: patrolHigh }, { to: [41.5, 5.5] }],
  },
  {
    level: 5, kind: 'probe', name: 'mid lane',
    actions: [{ to: [3.6, 1.5] }, { until: doorOpen(0) }, { to: [5.5, 1.5] }, { to: [7.5, 3.5] }, { to: [33.5, 3.5] }, { to: [35.5, 1.5] }, { to: [36.6, 1.5] }, { to: [38, 5.5] }, { until: patrolHigh }, { to: [41.5, 5.5] }],
  },
  {
    level: 5, kind: 'probe', name: 'lane y4.5',
    actions: [{ to: [3.6, 1.5] }, { until: doorOpen(0) }, { to: [5.5, 1.5] }, { to: [8.5, 4.5] }, { to: [32.5, 4.5] }, { to: [35.5, 1.5] }, { to: [36.6, 1.5] }, { to: [38, 5.5] }, { until: patrolHigh }, { to: [41.5, 5.5] }],
  },

  { level: 6, kind: 'good', name: 'through the gap', actions: [{ to: [9, 7.75] }, { to: [12, 7.75] }, { to: [18.5, 3.5] }] },
  { level: 6, kind: 'wrong', name: '틈으로 가지 않음', actions: [{ to: [9.5, 3.5] }, { to: [18.5, 3.5] }] },

  {
    level: 7, kind: 'good', name: 'cross, push, cross',
    actions: [{ to: [10.5, 3.5] }, { hold: { dx: 1, dy: 0 }, until: (s) => s.switches[0].on, max: 600 }, { to: [13, 1.9] }, { to: [16.2, 1.9] }, { to: [16.6, 3.5] }, { wait: 30 }, { to: [20, 3.5] }],
  },
  { level: 7, kind: 'wrong', name: '상자를 밀지 않음', actions: [{ to: [10.5, 1.9] }, { to: [16.2, 1.9] }, { to: [16.6, 3.5] }, { to: [20, 3.5] }] },

  {
    level: 8, kind: 'good', name: 'toggle, wait, toggle back',
    actions: [{ to: [4.5, 1.5] }, { to: [4.5, 2.12] }, { until: grown(0) }, { to: [4.5, 1.9] }, { to: [19.5, 2.5] }, { to: [19.5, 5.5] }, { to: [4.5, 6.5] }],
  },
  {
    level: 8, kind: 'wrong', name: '되돌리지 않고 출발',
    actions: [{ to: [4.5, 1.5] }, { to: [4.5, 2.12] }, { until: grown(0) }, { to: [19.5, 2.5] }, { to: [19.5, 5.5] }, { to: [4.5, 6.5] }],
  },
  {
    level: 8, kind: 'wrong', name: '켜 둔 채 씨앗 옆으로',
    actions: [{ to: [4.5, 1.5] }, { to: [19.5, 2.5] }, { to: [19.5, 5.5] }, { to: [5.3, 6.5] }, { until: grown(0) }, { to: [4.5, 6.5] }],
  },

  { level: 9, kind: 'good', name: 'far fast apple first', actions: [{ to: [23.9, 4.5] }, { to: [6.1, 4.5] }] },
  { level: 9, kind: 'wrong', name: '가까운 사과부터', actions: [{ to: [6.1, 4.5] }, { to: [23.9, 4.5] }] },

  {
    level: 10, kind: 'good', name: 'box on plate, then run',
    actions: [{ to: [2.5, 2.5] }, { hold: { dx: 1, dy: 0 }, until: (s) => s.boxes[0].x >= 4.45, max: 300 }, { hold: { dx: 0, dy: 1 }, steps: 12 }, { to: [43.5, 3.5] }],
  },
  { level: 10, kind: 'wrong', name: '상자 없이 달림', actions: [{ to: [43.5, 3.5] }] },
  { level: 10, kind: 'wrong', name: '발판을 직접 밟고 달림', actions: [{ to: [4.5, 2.5] }, { wait: 40 }, { to: [43.5, 3.5] }] },

  {
    level: 11, kind: 'good', name: 'jam the door, left apple, then through',
    actions: [{ hold: { dx: 1, dy: 0 }, until: (s) => s.boxes[0].x >= 13.4, max: 300 }, { to: [3.1, 5.5] }, { to: [12, 4.5] }, { to: [19.5, 4.5] }],
  },
  { level: 11, kind: 'wrong', name: '상자 없이 왼쪽 사과부터', actions: [{ to: [8.5, 4.5] }, { to: [3.1, 5.5] }, { to: [12, 4.5] }, { to: [19.5, 4.5] }] },
  { level: 11, kind: 'wrong', name: '문 너머 사과부터', actions: [{ to: [8.5, 4.5] }, { to: [18.9, 4.5] }, { to: [12, 4.5] }, { to: [3.1, 5.5] }] },
  {
    level: 11, kind: 'wrong', name: '상자를 끼우고 문 너머 사과부터',
    actions: [{ hold: { dx: 1, dy: 0 }, until: (s) => s.boxes[0].x >= 13.4, max: 300 }, { to: [12.6, 4.5] }, { to: [18.9, 4.5] }, { to: [12, 4.5] }, { to: [3.1, 5.5] }],
  },

  { level: 12, kind: 'good', name: 'bottom lane: fast time, low density', actions: [{ to: [6, 9] }, { to: [34, 9] }, { to: [38.5, 5.5] }] },
  { level: 12, kind: 'wrong', name: '가운데 직선', actions: [{ to: [38.5, 5.5] }] },
  { level: 12, kind: 'wrong', name: '위쪽 길(시간은 빠르지만 밀도가 높음)', actions: [{ to: [6, 2] }, { to: [34, 2] }, { to: [38.5, 5.5] }] },

  {
    level: 13, kind: 'good', name: 'hug the top wall past the patrol',
    actions: [{ to: [7.5, 3.4] }, { hold: { dx: 1, dy: -1 }, until: (s) => s.hero.x > 19.3, max: 1500 }, { to: [23.5, 3.6] }, { to: [26.5, 3.5] }],
  },
  {
    level: 13, kind: 'probe', name: 'hug the bottom wall',
    actions: [{ to: [7.5, 4.1] }, { hold: { dx: 1, dy: 1 }, until: (s) => s.hero.x > 19.3, max: 1500 }, { to: [23.5, 3.6] }, { to: [26.5, 3.5] }],
  },
  { level: 13, kind: 'wrong', name: '복도 가운데로', actions: [{ to: [7.5, 3.75] }, { to: [22, 3.75] }, { to: [26.5, 3.5] }] },
  { level: 13, kind: 'wrong', name: '벽에 붙지 않고 위쪽으로', actions: [{ to: [7.5, 3.4] }, { to: [22, 3.4] }, { to: [26.5, 3.5] }] },

  {
    level: 14, kind: 'good', name: 'gap, toggle, crack, apple, and back',
    actions: [
      { to: [6.2, 5.75] }, { to: [8.6, 5.75] }, { to: [11.5, 2.6] }, { wait: 30 }, { to: [12.5, 3.5] }, { to: [18.9, 3.5] },
      { to: [12.5, 3.5] }, { to: [11.5, 2.6] }, { wait: 30 }, { to: [8.6, 5.75] }, { to: [6.2, 5.75] }, { to: [3.4, 3.5] }, { until: grown(0) }, { to: [2.5, 3.5] },
    ],
  },
  { level: 14, kind: 'wrong', name: '씨앗부터 기다림', actions: [{ until: grown(0) }, { to: [2.5, 3.5] }, { to: [6.2, 5.75] }, { to: [8.6, 5.75] }, { to: [11.5, 2.6] }, { wait: 30 }, { to: [12.5, 3.5] }, { to: [18.9, 3.5] }] },
  {
    level: 14, kind: 'wrong', name: '돌아올 때 토글을 다시 밟지 않음',
    actions: [{ to: [6.2, 5.75] }, { to: [8.6, 5.75] }, { to: [11.5, 2.6] }, { wait: 30 }, { to: [12.5, 3.5] }, { to: [18.9, 3.5] }, { to: [12.5, 3.5] }, { to: [9.2, 5.2] }, { to: [6.2, 5.75] }, { to: [2.5, 3.5] }],
  },

  // 블랙홀: 지평선 앞의 사과를 먹고, 그 깊은 곳에서 씨앗이 자라기를 기다렸다가 곧바로 올라온다
  { level: 15, kind: 'good', name: 'dive, eat, wait deep, climb out', actions: [{ to: [19, 10] }, { until: grown(1) }, { to: [9, 4.5] }, { to: [3.5, 4.5] }] },
  { level: 15, kind: 'wrong', name: '멀리서 씨앗을 기다림', actions: [{ to: [4.4, 4.5] }, { until: grown(1) }, { to: [3.5, 4.5] }, { to: [19, 10] }] },
  { level: 15, kind: 'wrong', name: '싹이 튼 뒤에도 깊은 곳에 머묾', actions: [{ to: [19, 10] }, { until: grown(1) }, { wait: 120 }, { to: [9, 4.5] }, { to: [3.5, 4.5] }] },
  { level: 15, kind: 'wrong', name: '먹고 바로 나와 씨앗 옆에서 기다림(굶음)', actions: [{ to: [19, 10] }, { to: [9, 4.5] }, { to: [4.4, 4.5] }, { until: grown(1) }, { to: [3.5, 4.5] }] },

  // 대시: 두 번 대시해서 사과가 썩기 전에 닿는다
  { level: 16, kind: 'good', name: 'dash twice', actions: [{ dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 35 }, { dash: [1, 0] }, { to: [20.5, 3.5] }] },
  { level: 16, kind: 'wrong', name: '대시 안 씀(걷기만)', actions: [{ to: [20.5, 3.5] }] },
  { level: 16, kind: 'wrong', name: '그냥 기다림', actions: [{ wait: 60 }] },
  { level: 16, kind: 'probe', name: 'dash once', actions: [{ dash: [1, 0] }, { to: [20.5, 3.5] }] },
  { level: 16, kind: 'probe', name: 'dash three times', actions: [{ dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 35 }, { dash: [1, 0] }, { hold: { dx: 1, dy: 0 }, steps: 35 }, { dash: [1, 0] }, { to: [20.5, 3.5] }] },

  // 마지막 한 입: 몸이 거의 다할 때까지 걷다가 대시하고, 유예 0.6초 안에 사과를 먹는다
  { level: 17, kind: 'good', name: 'walk until nearly gone, dash, eat in grace', actions: [{ hold: { dx: 1, dy: 0 }, until: (s) => s.hero.body < 0.06, max: 600 }, { dash: [1, 0] }, { to: [31.5, 3.5] }] },
  { level: 17, kind: 'wrong', name: '대시 안 씀(걷기만)', actions: [{ to: [31.5, 3.5] }] },
  { level: 17, kind: 'wrong', name: '처음부터 대시', actions: [{ dash: [1, 0] }, { to: [31.5, 3.5] }] },
  { level: 17, kind: 'wrong', name: '너무 일찍 대시(몸 30%)', actions: [{ hold: { dx: 1, dy: 0 }, until: (s) => s.hero.body < 0.3, max: 600 }, { dash: [1, 0] }, { to: [31.5, 3.5] }] },
  { level: 17, kind: 'wrong', name: '그냥 기다림', actions: [{ wait: 60 }] },
];
