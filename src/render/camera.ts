// 카메라: 주인공의 화면상 크기가 일정하도록 배율 = 기준배율 × S(주인공 위치).
// 기본(stageCamera)은 맵 전체가 보이는 고정 카메라. 일부러 거대하게 만든 레벨(followCamera)만
// 주인공을 따라가되 맵 가장자리에서 멈춘다 (화면 절반이 빈 우주가 되지 않게).
// 확대·축소는 주인공의 화면 위치를 고정점으로 한다.
import { lengthScale, metricAt } from '../sim/metric';
import { followsHero, stageOf } from '../sim/stage';
import type { State } from '../sim/types';

export interface Camera {
  cx: number;
  cy: number;
  /** 픽셀/타일 */
  scale: number;
}

/** 화면 짧은 변에 S=1 기준으로 보이는 타일 수 */
export const VIEW_TILES = 12;

/** 맵 가장자리 바깥으로 화면에 보여 줄 여백 (타일) */
export const EDGE_MARGIN = 1;

/**
 * 한 축에서 화면 중앙에 올 월드 좌표 (S=1 배율 기준). 맵이 화면보다 작으면 맵 가운데에 고정하고,
 * 크면 주인공을 따라가되 맵 바깥이 여백 이상 보이지 않게 멈춘다.
 * 두 경우가 만나는 지점(범위가 한 점으로 줄어드는 곳)에서 값이 이어진다.
 */
function clampAxis(hero: number, size: number, half: number): number {
  const lo = half - EDGE_MARGIN, hi = size + EDGE_MARGIN - half;
  if (lo >= hi) return size / 2;
  return hero < lo ? lo : hero > hi ? hi : hero;
}

/**
 * 주인공이 화면의 어디에 놓이는지는 S=1 배율을 기준으로 주인공의 위치만으로 정한다 (가장자리에서 멈추는 카메라).
 * 확대·축소는 그 화면 위치를 고정점으로 해서 일어난다. 그래서 밀도가 변해도 주인공은 화면에서
 * 크기도 위치도 그대로이고, 세상이 주인공을 중심으로 커지거나 작아진다.
 */
export function followCamera(state: State, w: number, h: number): Camera {
  const base = Math.min(w, h) / VIEW_TILES;
  const { x, y } = state.hero;
  // 주인공 위치의 길이 배율 (det g)^(1/4): 등방 계량에서는 공간 밀도 S
  const S = lengthScale(metricAt(state, x, y));
  return {
    cx: x + (clampAxis(x, state.width, w / 2 / base) - x) / S,
    cy: y + (clampAxis(y, state.height, h / 2 / base) - y) / S,
    scale: base * S,
  };
}

/**
 * 맵 전체가 보이는 카메라 (기본). 주인공 자리의 밀도가 1 일 때 무대(맵 전체와 둘레 여백, stage.ts)가 화면에 꼭 맞게 들어온다.
 * 주인공을 따라가지 않는다: 주인공이 무대 밖으로 걸어 나가면 화면 밖으로 나간다(가장자리에 방향 표시).
 * 밀도가 변하면 followCamera 와 똑같이, 주인공의 화면 위치를 고정점으로 해서 S 배로 확대·축소된다
 * (주인공의 화면상 크기와 위치는 그대로, 세상이 커지거나 작아진다).
 */
export function stageCamera(state: State, w: number, h: number): Camera {
  const st = stageOf(state.width, state.height);
  const base = Math.min(w / (st.x1 - st.x0), h / (st.y1 - st.y0));
  const { x, y } = state.hero;
  const S = lengthScale(metricAt(state, x, y));
  const cx0 = (st.x0 + st.x1) / 2, cy0 = (st.y0 + st.y1) / 2;
  return { cx: x + (cx0 - x) / S, cy: y + (cy0 - y) / S, scale: base * S };
}

/** 이 레벨의 카메라: 기본은 맵 전체가 보이는 카메라, 일부러 거대하게 만든 레벨(camera: 'follow')만 주인공을 따라간다 */
export const levelCamera = (state: State, w: number, h: number): Camera => (followsHero(state.level) ? followCamera(state, w, h) : stageCamera(state, w, h));

export const toScreen = (c: Camera, w: number, h: number, x: number, y: number): [number, number] => [
  (x - c.cx) * c.scale + w / 2,
  (y - c.cy) * c.scale + h / 2,
];

export const toWorld = (c: Camera, w: number, h: number, sx: number, sy: number): [number, number] => [
  (sx - w / 2) / c.scale + c.cx,
  (sy - h / 2) / c.scale + c.cy,
];
