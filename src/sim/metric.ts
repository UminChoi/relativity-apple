// 계량 텐서 계층. 시공간 간격을
//   ds² = −N(x)² dt² + g_ij(x) dx^i dx^j          (i, j = x, y)
// 로 두고, 길이·고유시간·속도·경로 적분을 모두 이 식에서 계산한다.
//   N(x)    : lapse. 좌표시간 dt 동안 그 자리에 있는 것의 고유시간이 N dt 만큼 흐른다. 시간 배율 T(x)가 곧 N(x)다.
//   g_ij(x) : 공간 계량 텐서. 좌표 변위 dx 의 고유 길이는 √(g_ij dx^i dx^j) 다.
//             공간 밀도 S(x)는 등방 계량 g_ij = S² δ_ij 를 정한다 (밀도가 높을수록 같은 타일 안에 고유 길이가 더 많이 들어 있다).
// 주인공과 상자는 고유 길이로 잰 크기가 일정하고, 주인공은 고유 길이로 잰 속도가 일정하다.
// 그래서 타일 좌표로는 밀도가 높은 곳에서 작아지고 느려진다 (기획서의 "크기 = 기준 / S", "속도 = 5 / S").
//
// 텐서 연산(노름, 행렬식, 역)은 등방이 아닌 대칭 텐서에도 성립하게 써 두었다. 시뮬레이션과 화면은 장을 이 파일을 통해서만 읽는다.
import { DT, HERO_SPEED, LIGHT_SPEED } from './constants';
import { spaceAt, timeAt } from './field';
import type { State } from './types';

/** 2차원 대칭 (0,2) 텐서 g_ij */
export interface Sym2 {
  xx: number;
  xy: number;
  yy: number;
}

type FieldState = Pick<State, 'timeSrc' | 'spaceSrc' | 'level'>;

/** lapse N(x, y) */
export function lapseAt(state: Pick<State, 'timeSrc' | 'level'>, x: number, y: number): number {
  return timeAt(state, x, y);
}

/** 공간 계량 텐서 g_ij(x, y) = S² δ_ij */
export function metricAt(state: Pick<State, 'spaceSrc' | 'level'>, x: number, y: number): Sym2 {
  const S = spaceAt(state, x, y);
  const q = S * S;
  return { xx: q, xy: 0, yy: q };
}

export const det = (g: Sym2): number => g.xx * g.yy - g.xy * g.xy;

/** 역텐서 g^ij */
export function inverse(g: Sym2): Sym2 {
  const d = det(g);
  return { xx: g.yy / d, xy: -g.xy / d, yy: g.xx / d };
}

/** g_ij u^i v^j */
export const dot = (g: Sym2, ux: number, uy: number, vx: number, vy: number): number =>
  g.xx * ux * vx + g.xy * (ux * vy + uy * vx) + g.yy * uy * vy;

/** 고유 길이 √(g_ij v^i v^j) */
export const norm = (g: Sym2, vx: number, vy: number): number => Math.sqrt(dot(g, vx, vy, vx, vy));

/**
 * 길이 배율: 좌표 길이 1이 고유 길이로 얼마인가를 방향에 대해 평균한 값, (det g)^(1/4).
 * 등방 계량에서는 공간 밀도 S 와 같다. 카메라 배율과 정사각형 몸의 크기에 쓴다.
 */
export const lengthScale = (g: Sym2): number => Math.sqrt(Math.sqrt(det(g)));

/** 넓이 요소 √(det g): 좌표 넓이 1의 고유 넓이 */
export const areaScale = (g: Sym2): number => Math.sqrt(det(g));

/** 고유 길이 L 인 정사각형 몸의 좌표 크기 */
export const coordSize = (g: Sym2, L: number): number => L / lengthScale(g);

/**
 * 방향 (ux, uy) 로 고유 속력 v 로 움직일 때의 좌표 속도 dx^i/dτ.
 * g_ij (dx^i/dτ)(dx^j/dτ) = v² 이 되게 정규화한다.
 */
export function coordVelocity(g: Sym2, ux: number, uy: number, v: number): [number, number] {
  const n = norm(g, ux, uy);
  if (!(n > 0)) return [0, 0];
  return [(v * ux) / n, (v * uy) / n];
}

/** 시공간 간격 ds² = −N² dt² + g_ij dx^i dx^j (c = 1 단위) */
export function intervalSq(N: number, g: Sym2, dt: number, dx: number, dy: number): number {
  return -(N * dt) * (N * dt) + dot(g, dx, dy, dx, dy);
}

/**
 * 좌표시간 dt 동안 좌표 변위 (dx, dy) 로 움직인 것의 고유시간 dτ = √(N² dt² − g_ij dx^i dx^j / c²).
 * 게임 규칙은 "엔티티는 자기 위치의 T를 따른다"(속도와 무관)이므로 c = LIGHT_SPEED = ∞ 로 두어 속도 항이 사라진다.
 */
export function properTime(N: number, g: Sym2, dt: number, dx = 0, dy = 0, c = LIGHT_SPEED): number {
  const t2 = (N * dt) * (N * dt);
  const v2 = c === Infinity ? 0 : dot(g, dx, dy, dx, dy) / (c * c);
  return Math.sqrt(Math.max(0, t2 - v2));
}

/** 주인공의 고유시간 dτ 가 흐르는 동안의 좌표시간 dt = dτ / N(주인공) */
export function coordTimeStep(state: Pick<State, 'timeSrc' | 'level'>, heroX: number, heroY: number, dTau = DT): number {
  return dTau / lapseAt(state, heroX, heroY);
}

/** 좌표시간 dt 동안 (x, y)에 머무는 것의 고유시간 */
export function properTimeAt(state: FieldState, x: number, y: number, dt: number): number {
  return properTime(lapseAt(state, x, y), metricAt(state, x, y), dt);
}

/** 한 스텝(주인공 고유시간 DT) 동안 주인공의 좌표 변위. 방향은 입력 (ux, uy), 고유 속력은 HERO_SPEED. */
export function heroStep(state: Pick<State, 'spaceSrc' | 'level'>, x: number, y: number, ux: number, uy: number): [number, number] {
  const [vx, vy] = coordVelocity(metricAt(state, x, y), ux, uy, HERO_SPEED);
  return [vx * DT, vy * DT];
}

// ---------- 경로 적분 ----------

/** 직선 좌표 경로를 나누는 간격 (타일) */
const PATH_STEP = 0.05;

/** 직선 좌표 경로 a → b 를 따라 f(x, y, dℓ) 를 더한다. dℓ 은 그 구간의 고유 길이 √(g_ij dx^i dx^j). (중점 구적) */
function alongLine(state: Pick<State, 'spaceSrc' | 'level'>, ax: number, ay: number, bx: number, by: number, f: (x: number, y: number, dl: number) => number): number {
  const len = Math.hypot(bx - ax, by - ay);
  if (len === 0) return 0;
  const n = Math.max(1, Math.ceil(len / PATH_STEP));
  const dx = (bx - ax) / n, dy = (by - ay) / n;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const x = ax + dx * (k + 0.5), y = ay + dy * (k + 0.5);
    sum += f(x, y, norm(metricAt(state, x, y), dx, dy));
  }
  return sum;
}

/** 고유 길이 ∫ √(g_ij dx^i dx^j) */
export function properLength(state: Pick<State, 'spaceSrc' | 'level'>, ax: number, ay: number, bx: number, by: number): number {
  return alongLine(state, ax, ay, bx, by, (_x, _y, dl) => dl);
}

/** 주인공이 a → b 를 걸어가는 데 드는 주인공 고유시간 ∫ dℓ / v */
export function travelTime(state: Pick<State, 'spaceSrc' | 'level'>, ax: number, ay: number, bx: number, by: number): number {
  return properLength(state, ax, ay, bx, by) / HERO_SPEED;
}

/**
 * 주인공이 a → b 를 걸어가는 동안 (cx, cy)에 있는 시계가 가는 고유시간.
 * 주인공 고유시간 dτ = dℓ / v 동안 좌표시간은 dτ / N(주인공 위치), 시계는 N(시계 위치) × 좌표시간 만큼 간다.
 */
export function clockAlong(state: FieldState, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const Nc = lapseAt(state, cx, cy);
  return alongLine(state, ax, ay, bx, by, (x, y, dl) => (Nc / lapseAt(state, x, y)) * (dl / HERO_SPEED));
}
