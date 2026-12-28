// 화면 전체에 떠다니는 입자 (시간의 흐름). 각 입자의 속도는 T(입자 위치) / T(주인공 위치)에 비례한다.
// 표시용이므로 시뮬레이션 상태에는 들어가지 않는다 (자체 난수 사용).
// 입자는 맵 안에 갇혀 있지 않다: PERIOD_W × PERIOD_H 타일의 상자에 고르게 뿌리고, 그 상자가 사방으로 되풀이된다고 본다.
// 그래서 맵 밖(열린 공간)이든 화면 가장자리든, 카메라가 어디를 얼마나 넓게 비추든 타일당 입자 수가 같다.
import { DT } from '../sim/constants';
import { lapseAt } from '../sim/metric';
import type { State } from '../sim/types';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 마지막으로 계산한 속도 비율 (그릴 때 꼬리 길이에 사용) */
  ratio: number;
}

/** 타일당 입자 수 (어디서나 같다) */
export const DENSITY = 0.7;
/** 입자 상자의 크기 (타일). 이 간격으로 되풀이된다. 보통의 화면(평탄한 곳에서 맵 전체)보다 크게 잡았다 */
export const PERIOD_W = 64;
export const PERIOD_H = 36;

/** v 와 같은 되풀이 자리 중 c 에 가장 가까운 것: [c − period / 2, c + period / 2) */
export const nearCopy = (v: number, c: number, period: number): number => v - period * Math.floor((v - c) / period + 0.5);

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 입자를 맵 가운데에 놓인 상자 하나에 고르게 뿌린다 (레벨마다 언제나 같은 배치) */
export function makeParticles(state: State): Particle[] {
  const rnd = mulberry32(state.level.id * 7919 + 13);
  const n = Math.floor(PERIOD_W * PERIOD_H * DENSITY);
  const x0 = state.width / 2 - PERIOD_W / 2, y0 = state.height / 2 - PERIOD_H / 2;
  const out: Particle[] = [];
  for (let i = 0; i < n; i++) {
    const ang = rnd() * Math.PI * 2;
    const sp = 0.35 + rnd() * 0.5; // 타일/초 (비율 1일 때)
    out.push({ x: x0 + rnd() * PERIOD_W, y: y0 + rnd() * PERIOD_H, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ratio: 1 });
  }
  return out;
}

/**
 * 시뮬레이션 한 스텝(주인공 시간 DT)만큼 입자를 움직인다. 일시정지 중에는 호출하지 않는다.
 * (cx, cy): 화면 가운데의 월드 좌표. 입자는 그 둘레의 상자 안에 있는 자리로 옮겨 둔다(되풀이되는 자리 중 화면에 가장 가까운 것) —
 * 그 자리의 시간장으로 움직인다.
 */
export function stepParticles(ps: Particle[], state: State, cx = state.width / 2, cy = state.height / 2) {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  for (const p of ps) {
    p.ratio = lapseAt(state, p.x, p.y) / heroT;
    p.x = nearCopy(p.x + p.vx * p.ratio * DT, cx, PERIOD_W);
    p.y = nearCopy(p.y + p.vy * p.ratio * DT, cy, PERIOD_H);
  }
}

/**
 * 월드의 사각형 (x0, y0) ~ (x1, y1) 안에 보이는 입자를 모두 부른다: 입자마다, 되풀이되는 자리 중 사각형에 드는 것 전부.
 * 사각형이 상자보다 크면(멀리 축소한 화면) 같은 입자가 여러 번 나온다. 속도 비율은 자리마다 그 자리의 시간장으로 다시 계산한다.
 */
export function visibleParticles(ps: Particle[], state: State, x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number, p: Particle, ratio: number) => void): void {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  for (const p of ps) {
    for (let x = p.x + PERIOD_W * Math.ceil((x0 - p.x) / PERIOD_W); x <= x1; x += PERIOD_W) {
      for (let y = p.y + PERIOD_H * Math.ceil((y0 - p.y) / PERIOD_H); y <= y1; y += PERIOD_H) {
        fn(x, y, p, x === p.x && y === p.y ? p.ratio : lapseAt(state, x, y) / heroT);
      }
    }
  }
}

/** 주인공만 움직였을 때에도 비율이 즉시 반영되도록 다시 계산 */
export function refreshRatios(ps: Particle[], state: State) {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  for (const p of ps) p.ratio = lapseAt(state, p.x, p.y) / heroT;
}
