// 화면 밖에 있는 것(사과·씨앗·주인공)을 화면 가장자리에 알려 주는 표시의 자리와 방향. 순수 함수.

export interface EdgeMark {
  /** 표시를 그릴 화면 자리 (정수 픽셀) */
  x: number;
  y: number;
  /** 화면 밖의 대상이 있는 방향 (8방향, 각 성분 −1 / 0 / 1) */
  ux: number;
  uy: number;
}

/** 표시가 화면 가장자리에서 떨어지는 거리 (픽셀)와, 위쪽에서 HUD 를 피해 더 내려오는 거리 */
export const EDGE_INSET = 12;
export const EDGE_TOP_EXTRA = 12;

/**
 * 화면 좌표 (sx, sy) 에 반지름 r(픽셀)로 그려지는 대상이 화면(w × h)에 조금이라도 걸쳐 있으면 null.
 * 완전히 밖이면, 가장 가까운 화면 가장자리의 자리와 대상이 있는 방향을 돌려준다.
 */
export function edgeMark(sx: number, sy: number, r: number, w: number, h: number): EdgeMark | null {
  if (sx > -r && sx < w + r && sy > -r && sy < h + r) return null;
  const x = Math.round(Math.max(EDGE_INSET, Math.min(w - EDGE_INSET, sx)));
  const y = Math.round(Math.max(EDGE_INSET + EDGE_TOP_EXTRA, Math.min(h - EDGE_INSET, sy)));
  const ang = Math.round(Math.atan2(sy - y, sx - x) / (Math.PI / 4));
  return { x, y, ux: Math.round(Math.cos((ang * Math.PI) / 4)), uy: Math.round(Math.sin((ang * Math.PI) / 4)) };
}
