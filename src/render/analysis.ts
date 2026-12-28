// 분석 모드(정지 중)에 보여 주는 값의 계산. 그리기와 분리해 테스트할 수 있게 둔다.
import { timeLog2At } from '../sim/field';
import { clockAlong, lapseAt, properLength, travelTime } from '../sim/metric';
import { doorScheduledOpen, doorTimeToChange } from '../sim/sim';
import type { Door, Fruit, State } from '../sim/types';

/** (x, y)의 시간 배율을 주인공 현재 위치 대비 비율로 (예: 0.5, 1, 2) */
export function timeRatioAt(state: State, x: number, y: number): number {
  return Math.pow(2, timeLog2At(state, x, y) - timeLog2At(state, state.hero.x, state.hero.y));
}

/** (x, y)에 있는 것의 고유시간 proper초를, 주인공이 지금 자리에 가만히 있을 때의 주인공 기준 초로 환산 */
export function toHeroSeconds(state: State, proper: number, x: number, y: number): number {
  return (proper * lapseAt(state, state.hero.x, state.hero.y)) / lapseAt(state, x, y);
}

/** 사과·씨앗의 남은 시간 (주인공 기준 초). 씨앗은 자랄 때까지와 그 뒤 신선도. */
export function fruitTimers(state: State, f: Fruit): { grow?: number; fresh: number } | null {
  if (f.stage === 'seed') return { grow: toHeroSeconds(state, f.growLeft, f.x, f.y), fresh: toHeroSeconds(state, f.R, f.x, f.y) };
  if (f.stage === 'apple') return { fresh: toHeroSeconds(state, f.fresh, f.x, f.y) };
  return null;
}

/** 문이 다음에 열리거나 닫힐 때까지 (주인공 기준 초) */
export function doorTimer(state: State, d: Door): { opens: boolean; seconds: number } {
  return { opens: !doorScheduledOpen(d), seconds: toHeroSeconds(state, doorTimeToChange(d), d.x + d.w / 2, d.y + d.h / 2) };
}

/**
 * 주인공이 지금 자리에서 (x, y)까지 직선으로 걸어간다고 할 때의 경로 적분 값.
 * length: 고유 길이 ∫√(g_ij dx^i dx^j), seconds: 걷는 데 드는 주인공 시간, clock: 그동안 (x, y)에 있는 시계가 가는 시간.
 * (벽은 고려하지 않는다. 장을 읽기 위한 값이다.)
 */
export function routeInfo(state: State, x: number, y: number): { length: number; seconds: number; clock: number } {
  const { x: hx, y: hy } = state.hero;
  return { length: properLength(state, hx, hy, x, y), seconds: travelTime(state, hx, hy, x, y), clock: clockAlong(state, hx, hy, x, y, x, y) };
}
