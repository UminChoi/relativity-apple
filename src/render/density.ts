// 공간 밀도의 시각화: 점의 농도. 보조선이나 과장 없이, 그 자리의 실제 밀도 값만으로 정한다.
//   l = log2 S,  S = (det g)^(1/4)  (metric.ts 의 길이 배율. 1 이 평탄)
//   4×4 픽셀 칸(Bayer 행렬)의 16픽셀 가운데 n 개를 찍는다:  n = ⌊|l| / 0.25⌋
//   → 찍힌 픽셀의 비율 = |log2 S| / 4 (0.25 단위로 끊음).  S = 1 이면 0, S = 2 면 25%, S = 4 면 50%.
//   밀도가 높은 곳(l > 0)은 밝은 점, 낮은 곳(l < 0)은 어두운 점. 같은 배율(×2 와 ×½)은 같은 농도다.
// 농도가 바뀌는 경계가 곧 밀도 등고선(S = 2^(±0.25n))이라 선을 따로 긋지 않는다.
// DOM 에 의존하지 않는다 (테스트 가능).
import { BAYER4 } from './pixel';

/** 농도 한 단계의 폭 (log2 S). 한 단계 = 16픽셀 가운데 1픽셀 */
export const DENSITY_STEP = 0.25;
/** 단계 경계를 이만큼(log2) 안쪽으로 당긴다: 원천 중심의 평탄한 값(정확히 ×2 등)이 계산 오차로 깜빡이지 않게 */
export const DENSITY_INSET = 0.03;

/** log2 S → 16픽셀 가운데 찍는 픽셀 수 (부호: + 밀도 높음, − 낮음) */
export function densityLevel(l: number): number {
  const n = Math.min(16, Math.floor((Math.abs(l) + DENSITY_INSET) / DENSITY_STEP));
  return l < 0 ? -n : n;
}

/** log2 S → 찍히는 픽셀의 비율 (0~1) */
export const densityCoverage = (l: number): number => Math.abs(densityLevel(l)) / 16;

/** 화면 픽셀 (x, y) 가 단계 level 에서 찍히는가 */
export const densityDot = (level: number, x: number, y: number): boolean => BAYER4[((y & 3) << 2) | (x & 3)] < Math.abs(level);
