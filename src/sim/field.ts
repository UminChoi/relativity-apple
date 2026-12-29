// 시간 배율 T와 공간 밀도 S의 연속 장 계산. 시뮬레이션과 화면이 같은 함수를 쓴다.
import { MASS_LOG_S_MAX, MASS_LOG_T_MIN, S_MAX, S_MIN, T_MAX, T_MIN } from './constants';
import type { Mass, MassDef, SourceDef, SourceState, State } from './types';

/** 시간장·공간장을 읽는 데 필요한 상태의 부분 */
export type TimeField = Pick<State, 'timeSrc' | 'masses'>;
export type SpaceField = Pick<State, 'spaceSrc' | 'masses'>;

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

// ---------- 질량체 ----------

/**
 * 질량체의 영향의 세기 (0~1): 표면과 그 안쪽에서 1, 바깥으로 reach 에 걸쳐 (1 − t)² 로 줄어 0 이 된다.
 * 표면 가까이에서 가파르고 멀수록 완만하며, 끝에서 기울기까지 0 이라 경계가 보이지 않는다.
 * 시간·공간·중력이 모두 이 한 곡선을 따른다.
 */
export function massWeight(def: Pick<MassDef, 'radius' | 'reach'>, dist: number): number {
  const t = (dist - def.radius) / def.reach;
  return t <= 0 ? 1 : t >= 1 ? 0 : (1 - t) * (1 - t);
}

/** 지금 이 질량체가 (x, y) 에 미치는 영향의 세기 (0~1). 삼켜지는 동안 약해진다 */
export const massInfluence = (m: Pick<Mass, 'def' | 'x' | 'y' | 'scale'>, x: number, y: number): number => {
  // 화면의 칸마다 질량체 수만큼 불린다: 먼 것은 제곱근 없이 거르고, 느린 Math.hypot 대신 제곱근을 쓴다
  const dx = x - m.x, dy = y - m.y, d2 = dx * dx + dy * dy, far = m.def.radius + m.def.reach;
  return d2 >= far * far ? 0 : m.scale * massWeight(m.def, Math.sqrt(d2));
};
/** 지금 표면의 반지름: 다른 질량체 곁의 빽빽한 공간에서는 주인공·사과처럼 작아진다. 자기가 만드는 장의 모양은 그대로다 */
export const massRadius = (m: Pick<Mass, 'def' | 'scale' | 'fit'>): number => m.def.radius * m.scale * m.fit;

/** log2 T(x, y) */
export function timeLog2At(state: TimeField, x: number, y: number): number {
  let l = clamp(sumLog2(state.timeSrc, x, y), LOG_T_MIN, LOG_T_MAX);
  for (const m of state.masses) {
    const w = massInfluence(m, x, y);
    if (w > 0) l += Math.log2(m.def.slow) * w;
  }
  return l < MASS_LOG_T_MIN ? MASS_LOG_T_MIN : l;
}

/** log2 S(x, y) */
export function spaceLog2At(state: SpaceField, x: number, y: number): number {
  let l = clamp(sumLog2(state.spaceSrc, x, y), LOG_S_MIN, LOG_S_MAX);
  for (const m of state.masses) {
    const w = massInfluence(m, x, y);
    if (w > 0) l += Math.log2(m.def.dense) * w;
  }
  return l > MASS_LOG_S_MAX ? MASS_LOG_S_MAX : l;
}

/** 시간 배율 T(x, y) */
export const timeAt = (state: TimeField, x: number, y: number): number => Math.pow(2, timeLog2At(state, x, y));

/** 공간 밀도 S(x, y) */
export const spaceAt = (state: SpaceField, x: number, y: number): number => Math.pow(2, spaceLog2At(state, x, y));

export const makeSourceStates = (defs: SourceDef[] = []): SourceState[] => defs.map((def) => ({ def, cur: Math.log2(def.strength) }));
