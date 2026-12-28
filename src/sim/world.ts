// 타일맵·충돌·지지면 판정 (순수 함수).
import { EPS, FRUIT_RADIUS, HERO_BASE_SIZE, PATROL_SIZE, SUPPORT_FRACTION } from './constants';
import { coordSize, metricAt } from './metric';
import type { Box, Door, State } from './types';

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

const overlapArea = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * (i, j) 타일의 글자. 'W'(맵 밖으로 이어지는 벽)는 '#' 로 돌려준다.
 * 맵 밖은 열린 공간('.')이다. 단, 가장 가까운 가장자리 타일이 'W' 나 ' '(균열)이면 그것이 맵 밖으로 이어진다:
 * 길을 막는 벽과 균열을 맵 바깥으로 돌아서 지나갈 수 없게.
 */
export function tileChar(state: Pick<State, 'tiles' | 'width' | 'height'>, i: number, j: number): string {
  if (j < 0 || j >= state.height || i < 0 || i >= state.width) {
    if (state.width <= 0 || state.height <= 0) return ' ';
    const e = state.tiles[Math.max(0, Math.min(state.height - 1, j))][Math.max(0, Math.min(state.width - 1, i))];
    return e === 'W' ? '#' : e === ' ' ? ' ' : '.';
  }
  const c = state.tiles[j][i] ?? ' ';
  return c === 'W' ? '#' : c;
}

/** 사각형이 보이지 않는 경계(주인공·상자가 있을 수 있는 범위)를 벗어나는가 */
export const outOfBounds = (state: Pick<State, 'bounds'>, r: Rect): boolean =>
  r.x0 < state.bounds.x0 - EPS || r.y0 < state.bounds.y0 - EPS || r.x1 > state.bounds.x1 + EPS || r.y1 > state.bounds.y1 + EPS;

/** 타일의 벽 부분 사각형 (없으면 null) */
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

export const isVoid = (c: string) => c === ' ';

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

/** 사각형 면적 중 바닥(허공이 아닌 곳) 위에 있는 비율 */
export function floorFraction(state: State, r: Rect): number {
  const area = (r.x1 - r.x0) * (r.y1 - r.y0);
  if (area <= 0) return 1;
  let floor = 0;
  const i0 = Math.floor(r.x0), i1 = Math.floor(r.x1 - EPS);
  const j0 = Math.floor(r.y0), j1 = Math.floor(r.y1 - EPS);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (isVoid(tileChar(state, i, j))) continue;
      floor += overlapArea(r, { x0: i, y0: j, x1: i + 1, y1: j + 1 });
    }
  }
  return floor / area;
}

export const doorRect = (d: Door): Rect => ({ x0: d.x, y0: d.y, x1: d.x + d.w, y1: d.y + d.h });

export function hitsClosedDoor(state: State, r: Rect): boolean {
  for (const d of state.doors) if (!d.isOpen && overlaps(r, doorRect(d))) return true;
  return false;
}

/** 주인공·상자는 고유 길이로 잰 크기가 일정하다: 좌표 크기 = 기준 크기 / 길이 배율(g) */
export const heroSizeAt = (state: State, x: number, y: number) => coordSize(metricAt(state, x, y), HERO_BASE_SIZE);
export const boxSizeAt = (state: State, b: Box, x: number, y: number) => coordSize(metricAt(state, x, y), b.base);
export const heroRect = (state: State) => rectAt(state.hero.x, state.hero.y, heroSizeAt(state, state.hero.x, state.hero.y));
export const boxRect = (state: State, b: Box) => rectAt(b.x, b.y, boxSizeAt(state, b, b.x, b.y));
export const fruitRect = (x: number, y: number) => rectAt(x, y, FRUIT_RADIUS * 2);
export const patrolRect = (x: number, y: number) => rectAt(x, y, PATROL_SIZE);

/** 주인공이 (x, y)에 그 위치의 크기로 있을 수 있는가 (상자 제외) */
export function heroFreeAt(state: State, x: number, y: number): boolean {
  const r = rectAt(x, y, heroSizeAt(state, x, y));
  if (hitsWalls(state, r)) return false;
  if (hitsClosedDoor(state, r)) return false;
  if (floorFraction(state, r) < SUPPORT_FRACTION - EPS) return false;
  return true;
}

/** 상자 idx가 (x, y)에 있을 수 있는가. 상자는 허공에 조금도 걸칠 수 없다. */
export function boxFreeAt(state: State, idx: number, x: number, y: number, avoid?: Rect): boolean {
  const b = state.boxes[idx];
  const r = rectAt(x, y, boxSizeAt(state, b, x, y));
  if (hitsWalls(state, r)) return false;
  if (hitsClosedDoor(state, r)) return false;
  if (floorFraction(state, r) < 1 - 1e-4) return false;
  for (let k = 0; k < state.boxes.length; k++) {
    if (k === idx) continue;
    if (overlaps(r, boxRect(state, state.boxes[k]))) return false;
  }
  if (avoid && overlaps(r, avoid)) return false;
  return true;
}
