// 분석 모드(정지 중)에 보여 주는 값의 계산. 그리기와 분리해 테스트할 수 있게 둔다.
import { massRadius, timeLog2At } from '../sim/field';
import { clockAlong, lapseAt, properLength, travelTime } from '../sim/metric';
import { DT } from '../sim/constants';
import { gravityAt } from '../sim/gravity';
import { coordVelocity, metricAt } from '../sim/metric';
import { fruitSizeAt } from '../sim/world';
import type { Fruit, MassKind, State } from '../sim/types';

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

/**
 * 못 박히지 않은 사과·씨앗이 지금 상태 그대로 끌려가 질량체에 닿을 때까지의 길과 시간 (주인공이 가만히 있을 때의 주인공 기준 초), 그리고 닿는 질량체의 종류.
 * 질량체는 지금 자리에 멈춰 있다고 본다.
 * 끌리지 않거나 limit 초(사과의 시간) 안에 닿지 않으면 null.
 */
export function fallOf(state: State, f: Fruit, limit = 60): { seconds: number; into: MassKind; path: [number, number][] } | null {
  if (f.pinned || (f.stage !== 'apple' && f.stage !== 'seed')) return null;
  let { x, y } = f, seconds = 0;
  const heroN = lapseAt(state, state.hero.x, state.hero.y);
  const dt = DT * 2;
  const path: [number, number][] = [[x, y]];
  for (let t = 0; t < limit; t += dt) {
    const [gx, gy] = gravityAt(state, x, y);
    const v = Math.hypot(gx, gy);
    if (v < 1e-3) return null;
    const [vx, vy] = coordVelocity(metricAt(state, x, y), gx, gy, v);
    seconds += (dt * heroN) / lapseAt(state, x, y);
    x += vx * dt;
    y += vy * dt;
    path.push([x, y]);
    const hit = state.masses.find((m) => Math.hypot(x - m.x, y - m.y) < massRadius(m) + fruitSizeAt(state, x, y) / (m.def.kind === 'planet' || m.def.kind === 'star' ? 2 : 4));
    if (hit) return { seconds, into: hit.def.kind, path };
  }
  return null;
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
