// 장(시간장·공간장) 표현의 진하기. 평상시에는 옅게 깔려 있다가, 일시 정지(분석 화면)에서만 강조된다.
// 형태(격자선의 자리, 색조의 색, 등고선의 자리)는 그대로이고 진하기(알파)만 바뀐다. 순수 함수.

/** 평상시 ↔ 정지 사이를 넘어가는 데 걸리는 시간 (초, 실제 시간 — 정지 중에는 게임의 시간이 흐르지 않는다) */
export const EMPHASIS_FADE = 0.25;

/** 진하기 한 쌍: 평상시 값과 정지(분석) 값 */
export interface Strength {
  play: number;
  paused: number;
}

/** 공간장: 격자선의 알파 */
export const GRID_STRENGTH: Strength = { play: 0.055, paused: 0.3 };
/** 시간장: 색조에 곱하는 값 (tintAlpha × 이 값) */
export const TINT_STRENGTH: Strength = { play: 0.3, paused: 0.9 };
/** 시간장: 등고선의 알파 */
export const LINE_STRENGTH: Strength = { play: 0.11, paused: 0.8 };

/**
 * 강조의 정도 e (0 = 평상시, 1 = 정지) 를 dt 초만큼 목표 쪽으로 옮긴다. EMPHASIS_FADE 초에 걸쳐 일정한 빠르기로 넘어간다.
 */
export function stepEmphasis(e: number, paused: boolean, dt: number): number {
  const d = Math.max(0, dt) / EMPHASIS_FADE;
  return paused ? Math.min(1, e + d) : Math.max(0, e - d);
}

/** 강조의 정도 e 에서의 진하기: 평상시 값과 정지 값 사이를 곧게 잇는다 */
export const strengthAt = (s: Strength, e: number): number => s.play + (s.paused - s.play) * Math.min(1, Math.max(0, e));
