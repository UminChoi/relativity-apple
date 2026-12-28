// 공간 계량의 시각화: 휘어진 격자.
// (화면에서는 더 이상 쓰지 않는다. 공간장은 grid.ts 의 고유 거리 격자로 그린다. 이 파일의 계산과 테스트는 남겨 두었고, 렌더러는 hasSpaceField 만 쓴다.)
//  - 격자선은 밀도가 높은 쪽으로 끌려가 휜다. 변위 D = WARP_GAIN × ∇σ,  σ = ln S = ¼ ln det g.
//  - 격자 한 칸이 고유 길이로 대략 1이 되도록, 밀도가 높은 곳에서는 더 촘촘한 선이 나타난다
//    (간격 2, 1, ½, ¼ 타일의 선이 log2 S 에 따라 서서히 나타나고 사라진다).
// 장의 값을 샘플해서 그리는 데 필요한 순수 계산만 둔다.
import { metricAt, det } from '../sim/metric';
import type { State } from '../sim/types';

type Space = Pick<State, 'spaceSrc' | 'level'>;

/** 변위의 크기: ∇σ(1/타일)에 곱한다 */
export const WARP_GAIN = 0.9;
/** 변위의 상한 (타일). 가파른 곳에서도 선이 지나치게 접히지 않게 부드럽게 줄인다 */
export const WARP_MAX = 0.42;
const H = 0.04;

/** σ(x, y) = ¼ ln det g = ln S */
export const sigmaAt = (state: Space, x: number, y: number): number => 0.25 * Math.log(det(metricAt(state, x, y)));

/** 격자점 (x, y) 를 그릴 때의 변위 (타일). 중심 차분으로 ∇σ 를 구한다. */
export function warpOffset(state: Space, x: number, y: number): [number, number] {
  const gx = (sigmaAt(state, x + H, y) - sigmaAt(state, x - H, y)) / (2 * H);
  const gy = (sigmaAt(state, x, y + H) - sigmaAt(state, x, y - H)) / (2 * H);
  const m = Math.hypot(gx, gy) * WARP_GAIN;
  if (m < 1e-9) return [0, 0];
  const k = WARP_GAIN / (1 + m / WARP_MAX);
  return [gx * k, gy * k];
}

/** 좌표 c 를 지나는 격자선의 단계: −1(간격 2타일), 0(1타일), 1(½타일), 2(¼타일). 격자선이 아니면 null */
export function lineOrder(c: number): number | null {
  const n = Math.round(c * 4);
  if (Math.abs(c * 4 - n) > 1e-6) return null;
  const m = ((n % 8) + 8) % 8;
  return m === 0 ? -1 : m === 4 ? 0 : m % 2 === 0 ? 1 : 2;
}

/**
 * 단계 order 인 선이 log2 S = l 인 곳에서 얼마나 진하게 보이는가 (0~1).
 * 간격 2^(−order) 타일의 선은 S 가 2^(order−1) 을 넘으면서 나타나 2^order 에서 다 보인다.
 * 그래서 보이는 격자 한 칸의 고유 길이는 어디서나 1~2 사이다.
 */
export function lineAlpha(order: number, l: number): number {
  const a = l - order + 1;
  return a <= 0 ? 0 : a >= 1 ? 1 : a;
}

/** 이 레벨에 공간 계량을 바꾸는 것이 있는가 (없으면 휘어진 격자를 그릴 필요가 없다) */
export const hasSpaceField = (state: Space): boolean => state.spaceSrc.length > 0 || (state.level.holes?.length ?? 0) > 0;
