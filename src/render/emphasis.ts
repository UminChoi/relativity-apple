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

/** 중력: 탈출 한계선의 알파 */
export const ESCAPE_STRENGTH: Strength = { play: 0.4, paused: 0.95 };

/**
 * 강조의 정도 e (0 = 평상시, 1 = 정지) 를 dt 초만큼 목표 쪽으로 옮긴다. EMPHASIS_FADE 초에 걸쳐 일정한 빠르기로 넘어간다.
 */
export function stepEmphasis(e: number, paused: boolean, dt: number): number {
  const d = Math.max(0, dt) / EMPHASIS_FADE;
  return paused ? Math.min(1, e + d) : Math.max(0, e - d);
}

/** 강조의 정도 e 에서의 진하기: 평상시 값과 정지 값 사이를 곧게 잇는다 */
export const strengthAt = (s: Strength, e: number): number => s.play + (s.paused - s.play) * Math.min(1, Math.max(0, e));

/** 색의 밝기 (0~255) */
export const luma = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;

/** 천체 위에서 선을 진하게 할 때의 알파 상한 */
export const OVER_MAX = 0.45;

/**
 * 배경의 천체 위를 지나는 선의 알파: 빈 우주(밝기 base) 위에서 알파 a 로 그은 선(밝기 line)이 바탕보다 밝은 비율을,
 * 밝기 under 인 도트 위에서도 똑같이 지킨다. 같은 알파로 그으면 밝은 천체 위에서 선이 묻혀 천체가 장의 앞에 있는 것처럼 보인다.
 * 눈은 밝기의 차가 아니라 비율에 가깝게 느끼므로, 어두운 쪽의 치우침을 막는 LUMA_FLOOR 를 더한 비율로 잰다.
 */
const LUMA_FLOOR = 24;
export function alphaOver(a: number, line: number, base: number, under: number): number {
  if (under <= base) return a;
  const ratio = (a * (line - base)) / (base + LUMA_FLOOR);
  const need = (ratio * (under + LUMA_FLOOR)) / Math.max(1, line - under);
  return Math.max(a, Math.min(OVER_MAX, need));
}
