// 시간 배율 T와 공간 밀도 S의 연속 장 계산. 시뮬레이션과 화면이 같은 함수를 쓴다.
import { HOLE_U_MAX, S_MAX, S_MIN, T_MAX, T_MIN } from './constants';
import type { HoleDef, Level, SourceDef, SourceState, State } from './types';

export function smoothstep(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

/** 중심 영역 바깥까지의 거리 (안쪽이면 0) */
export function distanceOutside(def: SourceDef, x: number, y: number): number {
  const [cx, cy] = def.pos;
  if (def.shape === 'circle') {
    const r = def.size as number;
    return Math.max(0, Math.hypot(x - cx, y - cy) - r);
  }
  const [w, h] = def.size as [number, number];
  const dx = Math.max(0, Math.abs(x - cx) - w / 2);
  const dy = Math.max(0, Math.abs(y - cy) - h / 2);
  return Math.hypot(dx, dy);
}

/** 감쇠 가중치: 중심 영역 1, 감쇠 거리에 걸쳐 smoothstep으로 0 */
export function sourceWeight(def: SourceDef, x: number, y: number): number {
  const d = distanceOutside(def, x, y);
  return 1 - smoothstep(d / def.falloff);
}

function sumLog2(sources: SourceState[], x: number, y: number): number {
  let s = 0;
  for (const src of sources) {
    if (src.cur === 0) continue;
    const w = sourceWeight(src.def, x, y);
    if (w > 0) s += src.cur * w;
  }
  return s;
}

const LOG_T_MIN = Math.log2(T_MIN);
const LOG_T_MAX = Math.log2(T_MAX);
const LOG_S_MIN = Math.log2(S_MIN);
const LOG_S_MAX = Math.log2(S_MAX);

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ---------- 블랙홀 ----------

/**
 * 블랙홀 하나의 퍼텐셜 u(x, y) = horizon / ρ. inner 바깥에서는 outer 까지 smoothstep 으로 0 이 된다.
 * 중심(ρ = 0)에서는 무한대가 되므로 호출하는 쪽에서 HOLE_U_MAX 로 자른다.
 */
export function holePotential(def: HoleDef, x: number, y: number): number {
  const rho = Math.hypot(x - def.pos[0], y - def.pos[1]);
  if (rho >= def.outer) return 0;
  const u = def.horizon / rho;
  if (rho <= def.inner) return u;
  return u * (1 - smoothstep((rho - def.inner) / (def.outer - def.inner)));
}

/** 모든 블랙홀의 퍼텐셜 합, 0 ~ HOLE_U_MAX. 지평선(u = 1)에 닿기 전에 자르므로 N 은 0 이 되지 않고 S 는 발산하지 않는다. */
export function holeU(level: Pick<Level, 'holes'>, x: number, y: number): number {
  const holes = level.holes;
  if (!holes || holes.length === 0) return 0;
  let u = 0;
  for (const h of holes) u += holePotential(h, x, y);
  return u < HOLE_U_MAX ? u : HOLE_U_MAX;
}

/** 블랙홀이 더하는 log2 N = log2((1−u)/(1+u)) */
const holeTimeLog2 = (u: number) => Math.log2((1 - u) / (1 + u));
/** 블랙홀이 더하는 log2 S = 2 log2(1+u) */
const holeSpaceLog2 = (u: number) => 2 * Math.log2(1 + u);

/** 이 레벨에서 T 와 S 가 가질 수 있는 범위. 블랙홀이 없으면 기획서의 0.25~4, 0.5~2. */
export function fieldBounds(level: Pick<Level, 'holes'>): { tMin: number; tMax: number; sMin: number; sMax: number } {
  const hole = !!level.holes && level.holes.length > 0;
  return {
    tMin: T_MIN * (hole ? (1 - HOLE_U_MAX) / (1 + HOLE_U_MAX) : 1),
    tMax: T_MAX,
    sMin: S_MIN,
    sMax: S_MAX * (hole ? (1 + HOLE_U_MAX) * (1 + HOLE_U_MAX) : 1),
  };
}

/** log2 T(x, y) */
export function timeLog2At(state: Pick<State, 'timeSrc' | 'level'>, x: number, y: number): number {
  const l = clamp(sumLog2(state.timeSrc, x, y), LOG_T_MIN, LOG_T_MAX);
  const u = holeU(state.level, x, y);
  return u > 0 ? l + holeTimeLog2(u) : l;
}

/** log2 S(x, y) */
export function spaceLog2At(state: Pick<State, 'spaceSrc' | 'level'>, x: number, y: number): number {
  const l = clamp(sumLog2(state.spaceSrc, x, y), LOG_S_MIN, LOG_S_MAX);
  const u = holeU(state.level, x, y);
  return u > 0 ? l + holeSpaceLog2(u) : l;
}

/** 시간 배율 T(x, y), 0.25 ~ 4 (블랙홀이 있으면 그 아래로도 내려간다) */
export function timeAt(state: Pick<State, 'timeSrc' | 'level'>, x: number, y: number): number {
  return Math.pow(2, timeLog2At(state, x, y));
}

/** 공간 밀도 S(x, y), 0.5 ~ 2 (블랙홀이 있으면 그 위로도 올라간다) */
export function spaceAt(state: Pick<State, 'spaceSrc' | 'level'>, x: number, y: number): number {
  return Math.pow(2, spaceLog2At(state, x, y));
}

export function makeSourceStates(defs: SourceDef[]): SourceState[] {
  return defs.map((def) => {
    const l = Math.log2(def.strength);
    return { def, cur: l, from: l, to: l, t: 0 };
  });
}
