// 맵 전체에 떠다니는 입자. 각 입자의 속도는 T(입자 위치) / T(주인공 위치)에 비례한다.
// 표시용이므로 시뮬레이션 상태에는 들어가지 않는다 (자체 난수 사용).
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

/** 타일당 입자 수 */
const DENSITY = 0.7;
const MAX = 1200;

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

export function makeParticles(state: State): Particle[] {
  const rnd = mulberry32(state.level.id * 7919 + 13);
  const n = Math.min(MAX, Math.floor(state.width * state.height * DENSITY));
  const out: Particle[] = [];
  for (let i = 0; i < n; i++) {
    const ang = rnd() * Math.PI * 2;
    const sp = 0.35 + rnd() * 0.5; // 타일/초 (비율 1일 때)
    out.push({ x: rnd() * state.width, y: rnd() * state.height, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ratio: 1 });
  }
  return out;
}

/** 시뮬레이션 한 스텝(주인공 시간 DT)만큼 입자를 움직인다. 일시정지 중에는 호출하지 않는다. */
export function stepParticles(ps: Particle[], state: State) {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  const w = state.width, h = state.height;
  for (const p of ps) {
    p.ratio = lapseAt(state, p.x, p.y) / heroT;
    p.x += p.vx * p.ratio * DT;
    p.y += p.vy * p.ratio * DT;
    if (p.x < 0) p.x += w; else if (p.x >= w) p.x -= w;
    if (p.y < 0) p.y += h; else if (p.y >= h) p.y -= h;
  }
}

/** 주인공만 움직였을 때에도 비율이 즉시 반영되도록 다시 계산 */
export function refreshRatios(ps: Particle[], state: State) {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  for (const p of ps) p.ratio = lapseAt(state, p.x, p.y) / heroT;
}
