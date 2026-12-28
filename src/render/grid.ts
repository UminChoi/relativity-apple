// 공간 계량의 시각화: 고유 거리의 격자.
// 격자선은 "기준선에서 고유 거리로 n 만큼 떨어진 점들"(등거리선)이다:
//   세로선:  U(x, y) = n,   U = 맵의 왼쪽 끝(x = 0)에서 (x, y) 까지의 가장 짧은 고유 거리
//   가로선:  V(x, y) = m,   V = 맵의 위쪽 끝(y = 0)에서 (x, y) 까지의 가장 짧은 고유 거리
// 고유 거리는 metric.ts 의 계량 g_ij 로 잰 길이 ∫ √(g_ij dx^i dx^j) 이고, 거리 함수는 아이코날 방정식
//   g^ij ∂_i U ∂_j U = 1      (등방 계량 g_ij = S² δ_ij 에서는 |∇U| = S)
// 을 만족한다. 그래서 이웃한 두 격자선 사이의 고유 거리는 어디서나 1 이고, 좌표(화면)로는 간격이 1 / S 가 된다:
// 밀도가 높은 곳에서는 칸이 촘촘해지고, 평탄한 곳(S = 1)에서는 U = x, V = y 라 타일 경계와 겹치는 정사각 격자다.
// 값을 키우거나 꾸미는 계수는 없다. 격자는 장(월드)에만 달려 있어 카메라나 주인공과 함께 움직이지 않는다.
// DOM 에 의존하지 않는다 (테스트 가능).
import { inverse, metricAt } from '../sim/metric';
import type { State } from '../sim/types';

type Space = Pick<State, 'spaceSrc' | 'level' | 'width' | 'height'>;

/** 거리 함수를 푸는 격자의 간격 (타일) */
export const GRID_STEP = 0.125;
/** 격자선 사이의 고유 거리 (평탄한 곳에서 타일 하나) */
export const GRID_SPACING = 1;

export interface DistanceField {
  /** 노드 수 (가로, 세로). 노드 (i, j) 는 좌표 (i × step, j × step) */
  nx: number;
  ny: number;
  step: number;
  data: Float64Array;
}

/**
 * 기준선(axis 'x': x = 0, 'y': y = 0)에서의 고유 거리 함수를 맵 전체에서 푼다.
 * 빠른 훑기(fast sweeping): 네 방향으로 번갈아 훑으며 각 노드를 이웃에서 오는 가장 이른 값으로 갱신한다(1차 풍상 차분).
 */
export function distanceField(state: Space, axis: 'x' | 'y', step = GRID_STEP): DistanceField {
  const nx = Math.round(state.width / step) + 1, ny = Math.round(state.height / step) + 1;
  // 노드에서의 "느림" f = 1 / √(g^ii) : 좌표 길이 1 의 고유 길이 (등방 계량에서는 두 축이 같고 S 다)
  const fx = new Float64Array(nx * ny), fy = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const inv = inverse(metricAt(state, i * step, j * step));
    fx[j * nx + i] = 1 / Math.sqrt(inv.xx);
    fy[j * nx + i] = 1 / Math.sqrt(inv.yy);
  }
  const u = new Float64Array(nx * ny).fill(Infinity);
  if (axis === 'x') for (let j = 0; j < ny; j++) u[j * nx] = 0;
  else for (let i = 0; i < nx; i++) u[i] = 0;
  const update = (i: number, j: number): number => {
    const k = j * nx + i;
    const a = Math.min(i > 0 ? u[k - 1] : Infinity, i < nx - 1 ? u[k + 1] : Infinity);
    const b = Math.min(j > 0 ? u[k - nx] : Infinity, j < ny - 1 ? u[k + nx] : Infinity);
    const ha = fx[k] * step, hb = fy[k] * step;
    // 한쪽 이웃만으로 오는 값
    let t = Math.min(a + ha, b + hb);
    // 두 이웃에서 함께 오는 값: ((t − a) / ha)² + ((t − b) / hb)² = 1
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const A = 1 / (ha * ha) + 1 / (hb * hb), B = -2 * (a / (ha * ha) + b / (hb * hb)), C = (a * a) / (ha * ha) + (b * b) / (hb * hb) - 1;
      const D = B * B - 4 * A * C;
      if (D >= 0) {
        const r = (-B + Math.sqrt(D)) / (2 * A);
        if (r >= Math.max(a, b)) t = Math.min(t, r);
      }
    }
    if (t < u[k]) {
      const d = u[k] - t;
      u[k] = t;
      return d;
    }
    return 0;
  };
  for (let round = 0; round < 40; round++) {
    let change = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) change = Math.max(change, update(i, j));
    for (let j = 0; j < ny; j++) for (let i = nx - 1; i >= 0; i--) change = Math.max(change, update(i, j));
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) change = Math.max(change, update(i, j));
    for (let j = ny - 1; j >= 0; j--) for (let i = 0; i < nx; i++) change = Math.max(change, update(i, j));
    if (change < 1e-7) break;
  }
  return { nx, ny, step, data: u };
}

/** 거리 함수의 (x, y) 에서의 값 (노드 사이는 쌍선형 보간, 맵 밖은 가장자리 값) */
export function sampleField(f: DistanceField, x: number, y: number): number {
  const gx = Math.max(0, Math.min(f.nx - 1, x / f.step)), gy = Math.max(0, Math.min(f.ny - 1, y / f.step));
  const i = Math.min(f.nx - 2, Math.floor(gx)), j = Math.min(f.ny - 2, Math.floor(gy));
  const tx = gx - i, ty = gy - j;
  const k = j * f.nx + i;
  return (f.data[k] * (1 - tx) + f.data[k + 1] * tx) * (1 - ty) + (f.data[k + f.nx] * (1 - tx) + f.data[k + f.nx + 1] * tx) * ty;
}

/** 이 레벨에 공간 계량을 바꾸는 것이 있는가 (없으면 U = x, V = y 라 풀 필요가 없다) */
export const spaceIsFlat = (state: Pick<State, 'spaceSrc' | 'level'>): boolean => state.spaceSrc.length === 0 && (state.level.holes?.length ?? 0) === 0;

export interface SpaceGrid {
  /** 세로선의 거리 함수 U, 가로선의 거리 함수 V (평탄하면 null: U = x, V = y) */
  u: DistanceField | null;
  v: DistanceField | null;
}

/** 지금 장의 격자 (두 거리 함수) */
export function spaceGrid(state: Space, step = GRID_STEP): SpaceGrid {
  if (spaceIsFlat(state)) return { u: null, v: null };
  return { u: distanceField(state, 'x', step), v: distanceField(state, 'y', step) };
}

/** (x, y) 의 격자 좌표 [U, V]: 왼쪽 끝·위쪽 끝에서의 고유 거리 */
export function gridCoords(g: SpaceGrid, x: number, y: number): [number, number] {
  return [g.u ? sampleField(g.u, x, y) : x, g.v ? sampleField(g.v, x, y) : y];
}

/**
 * 맵 밖까지 이어 붙인 격자 좌표: 맵 안은 gridCoords 와 같고, 맵 밖은 가장자리 값에서 좌표 거리만큼 더 나아간다(맵 밖은 평탄하게 잇는다).
 * 배경의 하늘이 화면 전체에서 이 좌표로 그려진다.
 */
export function coordsAt(g: SpaceGrid, mapW: number, mapH: number, x: number, y: number): [number, number] {
  if (!g.u || !g.v) return [x, y];
  const cx = Math.max(0, Math.min(mapW, x)), cy = Math.max(0, Math.min(mapH, y));
  return [sampleField(g.u, cx, cy) + (x - cx), sampleField(g.v, cx, cy) + (y - cy)];
}

/**
 * 화면의 모든 픽셀의 격자 좌표를 한꺼번에 구한다 (픽셀 중심의 월드 좌표에서 coordsAt). out[2k] = U, out[2k + 1] = V, k = y × w + x.
 * 격자선과 배경의 하늘이 이 한 벌의 값을 함께 쓴다: 같은 변환이다.
 */
export function screenCoords(g: SpaceGrid, mapW: number, mapH: number, cam: { cx: number; cy: number; scale: number }, w: number, h: number, out: Float32Array): void {
  const u = g.u, v = g.v;
  let k = 0;
  for (let py = 0; py < h; py++) {
    const wy = (py + 0.5 - h / 2) / cam.scale + cam.cy;
    if (!u || !v) {
      for (let px = 0; px < w; px++) {
        out[k++] = (px + 0.5 - w / 2) / cam.scale + cam.cx;
        out[k++] = wy;
      }
      continue;
    }
    const cy = wy < 0 ? 0 : wy > mapH ? mapH : wy;
    const gy = Math.min(u.ny - 1, cy / u.step), j = Math.min(u.ny - 2, Math.floor(gy)), ty = gy - j;
    const row = j * u.nx;
    for (let px = 0; px < w; px++) {
      const wx = (px + 0.5 - w / 2) / cam.scale + cam.cx;
      const cx = wx < 0 ? 0 : wx > mapW ? mapW : wx;
      const gx = Math.min(u.nx - 1, cx / u.step), i = Math.min(u.nx - 2, Math.floor(gx)), tx = gx - i;
      const a = row + i, b = a + u.nx;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      out[k++] = u.data[a] * w00 + u.data[a + 1] * w10 + u.data[b] * w01 + u.data[b + 1] * w11 + (wx - cx);
      out[k++] = v.data[a] * w00 + v.data[a + 1] * w10 + v.data[b] * w01 + v.data[b + 1] * w11 + (wy - cy);
    }
  }
}

/** 격자 칸 번호: 같은 번호인 점들은 같은 두 격자선 사이에 있다. 이웃한 화면 픽셀의 번호가 다르면 그 사이로 격자선이 지난다. */
export const gridCell = (value: number): number => Math.floor(value / GRID_SPACING + 1e-9);

/** 격자가 달라졌는지 가리는 열쇠 (스위치로 원천 세기가 바뀌는 동안에는 스텝마다 달라진다) */
export const gridKey = (state: Pick<State, 'spaceSrc' | 'level'>): string => `${state.level.id}:${state.spaceSrc.map((s) => s.cur.toFixed(6)).join(',')}`;
