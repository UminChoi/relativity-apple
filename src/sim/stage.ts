// 무대: 기본 상태(주인공 자리의 밀도 1)에서 화면에 들어오는 범위와, 그 바깥의 보이지 않는 경계.
// 시뮬레이션(경계벽)과 화면(카메라)이 같은 값을 쓴다. 순수 함수.
import type { Level } from './types';

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 화면의 가로세로 비 (무대를 잡는 기준. 실제 창이 달라도 무대는 화면 안에 다 들어온다) */
export const VIEW_ASPECT = 16 / 9;
/** 맵 둘레로 화면에 함께 보여 주는 여백 (타일) */
export const STAGE_PAD = 1;
/** 무대(화면) 밖으로 더 나갈 수 있는 거리 (타일). 그 너머는 보이지 않는 벽이다 */
export const BOUND_MARGIN = 2;

/**
 * 무대: 맵 전체(와 둘레 여백)가 들어가는 가장 작은 16:9 사각형. 맵 가운데에 맞춘다.
 * follow(주인공을 따라가는 카메라를 쓰는 거대한 레벨)이면 화면이 맵 전체를 담지 않으므로, 맵에 여백만 더한 사각형이다.
 */
export function stageOf(width: number, height: number, follow = false): Bounds {
  let w = width + 2 * STAGE_PAD, h = height + 2 * STAGE_PAD;
  if (!follow) {
    if (w / h < VIEW_ASPECT) w = h * VIEW_ASPECT;
    else h = w / VIEW_ASPECT;
  }
  return { x0: width / 2 - w / 2, y0: height / 2 - h / 2, x1: width / 2 + w / 2, y1: height / 2 + h / 2 };
}

/** 주인공과 질량체가 있을 수 있는 범위: 무대에서 BOUND_MARGIN 만큼 더 나간 곳까지 (정수 타일에 맞춘다). 그 밖은 보이지 않는 벽 */
export function boundsOf(width: number, height: number, follow = false): Bounds {
  const s = stageOf(width, height, follow);
  return { x0: Math.floor(s.x0 - BOUND_MARGIN), y0: Math.floor(s.y0 - BOUND_MARGIN), x1: Math.ceil(s.x1 + BOUND_MARGIN), y1: Math.ceil(s.y1 + BOUND_MARGIN) };
}

/** 이 레벨이 주인공을 따라가는 카메라를 쓰는가 (기본은 맵 전체가 보이는 고정 카메라) */
export const followsHero = (level: Pick<Level, 'camera'>): boolean => level.camera === 'follow';
