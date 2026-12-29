// 타일맵·충돌 판정 (순수 함수).
import { EPS, FRUIT_RADIUS, HERO_BASE_SIZE } from './constants';
import { coordSize, metricAt } from './metric';
import type { State } from './types';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const rectAt = (x: number, y: number, size: number): Rect => ({
  x0: x - size / 2,
  y0: y - size / 2,
  x1: x + size / 2,
  y1: y + size / 2,
});

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 - EPS && a.x1 > b.x0 + EPS && a.y0 < b.y1 - EPS && a.y1 > b.y0 + EPS;

/**
 * (i, j) 타일의 글자. 'W'(맵 밖으로 이어지는 균열)는 '#' 로 돌려준다.
 * 맵 밖은 열린 공간('.')이다. 단, 가장 가까운 가장자리 타일이 'W' 이면 균열이 맵 밖으로 이어진다 (돌아서 지나갈 수 없게).
 */
export function tileChar(state: Pick<State, 'tiles' | 'width' | 'height'>, i: number, j: number): string {
  if (j < 0 || j >= state.height || i < 0 || i >= state.width) {
    const e = state.tiles[Math.max(0, Math.min(state.height - 1, j))]?.[Math.max(0, Math.min(state.width - 1, i))];
    return e === 'W' ? '#' : '.';
  }
  const c = state.tiles[j][i];
  return c === 'W' ? '#' : c;
}

/** 사각형이 보이지 않는 경계(주인공이 있을 수 있는 범위)를 벗어나는가 */
export const outOfBounds = (state: Pick<State, 'bounds'>, r: Rect): boolean =>
  r.x0 < state.bounds.x0 - EPS || r.y0 < state.bounds.y0 - EPS || r.x1 > state.bounds.x1 + EPS || r.y1 > state.bounds.y1 + EPS;

/** 타일의 균열 부분 사각형 (없으면 null) */
export function tileSolid(c: string, i: number, j: number): Rect | null {
  switch (c) {
    case '#':
      return { x0: i, y0: j, x1: i + 1, y1: j + 1 };
    case 'L':
      return { x0: i, y0: j, x1: i + 0.5, y1: j + 1 };
    case 'R':
      return { x0: i + 0.5, y0: j, x1: i + 1, y1: j + 1 };
    case 'T':
      return { x0: i, y0: j, x1: i + 1, y1: j + 0.5 };
    case 'B':
      return { x0: i, y0: j + 0.5, x1: i + 1, y1: j + 1 };
    default:
      return null;
  }
}

export function hitsWalls(state: State, r: Rect): boolean {
  // 보이지 않는 경계벽: 무대 밖 일정 거리 너머로는 나갈 수 없다
  if (outOfBounds(state, r)) return true;
  const i0 = Math.floor(r.x0 + EPS), i1 = Math.floor(r.x1 - EPS);
  const j0 = Math.floor(r.y0 + EPS), j1 = Math.floor(r.y1 - EPS);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const s = tileSolid(tileChar(state, i, j), i, j);
      if (s && overlaps(r, s)) return true;
    }
  }
  return false;
}

/** 원이 균열이나 보이지 않는 경계에 닿는가 (밀린 질량체가 멈추는 곳) */
export function circleHitsRifts(state: State, x: number, y: number, r: number): boolean {
  for (let j = Math.floor(y - r); j <= Math.floor(y + r); j++) for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) {
    const s = tileSolid(tileChar(state, i, j), i, j);
    if (!s) continue;
    const dx = x - Math.max(s.x0, Math.min(s.x1, x)), dy = y - Math.max(s.y0, Math.min(s.y1, y));
    if (dx * dx + dy * dy < r * r - EPS) return true;
  }
  return false;
}

/** 주인공과 사과는 고유 길이로 잰 크기가 일정하다: 좌표 크기 = 기준 크기 / 길이 배율(g) */
export const heroSizeAt = (state: State, x: number, y: number) => coordSize(metricAt(state, x, y), HERO_BASE_SIZE);
export const heroRect = (state: State) => rectAt(state.hero.x, state.hero.y, heroSizeAt(state, state.hero.x, state.hero.y));
export const fruitSizeAt = (state: State, x: number, y: number) => coordSize(metricAt(state, x, y), FRUIT_RADIUS * 2);
export const fruitRect = (state: State, x: number, y: number) => rectAt(x, y, fruitSizeAt(state, x, y));

/** 주인공이 (x, y)에 그 위치의 크기로 있을 수 있는가 (질량체 제외) */
export const heroFreeAt = (state: State, x: number, y: number): boolean => !hitsWalls(state, rectAt(x, y, heroSizeAt(state, x, y)));
