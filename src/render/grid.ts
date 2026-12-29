// 공간 계량의 시각화: 고유 거리의 격자. 기준점은 주인공이다.
// 격자선은 "기준선에서 고유 거리로 n 만큼 떨어진 점들"(등거리선)이다. 기준선은 주인공의 지금 위치 (hx, hy) 를 지나는 세로선·가로선:
//   세로선:  U(x, y) = n,   U = hx + (세로선 x = hx 에서 (x, y) 까지의 가장 짧은 고유 거리, 오른쪽 +, 왼쪽 −)
//   가로선:  V(x, y) = m,   V = hy + (가로선 y = hy 에서 (x, y) 까지의 가장 짧은 고유 거리, 아래쪽 +, 위쪽 −)
// 고유 거리는 metric.ts 의 계량 g_ij 로 잰 길이 ∫ √(g_ij dx^i dx^j) 이고, 거리 함수는 아이코날 방정식
//   g^ij ∂_i U ∂_j U = 1      (등방 계량 g_ij = S² δ_ij 에서는 |∇U| = S)
// 을 만족한다. 그래서 이웃한 두 격자선 사이의 고유 거리는 어디서나 1 이고, 좌표(화면)로는 간격이 1 / S 가 된다:
// 밀도가 높은 곳에서는 칸이 촘촘해지고, 평탄한 곳(S = 1)에서는 U = x, V = y 라 타일 경계와 겹치는 정사각 격자다.
// 주인공이 선 자리에서는 격자 좌표가 월드 좌표와 같고(U = hx, V = hy), 주인공에게서 멀어질수록 그 사이의 계량이 쌓여 어긋난다.
// 주인공이 움직이거나 장이 바뀌면 다시 푼다 (HeroGridSolver). 값을 키우거나 꾸미는 계수는 없다.
// DOM 에 의존하지 않는다 (테스트 가능).
import { inverse, metricAt } from '../sim/metric';
import type { State } from '../sim/types';

/** 격자를 푸는 범위는 주인공이 갈 수 있는 범위 전체(state.bounds: 맵과 그 바깥의 열린 공간)다 */
type Space = Pick<State, 'spaceSrc' | 'masses' | 'level' | 'bounds'>;

/** 거리 함수를 푸는 격자의 간격 (타일) */
export const GRID_STEP = 0.125;
/** 격자선 사이의 고유 거리 (평탄한 곳에서 타일 하나) */
export const GRID_SPACING = 1;

export interface DistanceField {
  /** 노드 수 (가로, 세로). 노드 (i, j) 는 좌표 (x0 + i × step, y0 + j × step) */
  nx: number;
  ny: number;
  step: number;
  /** 첫 노드의 좌표 (범위의 왼쪽 위) */
  x0: number;
  y0: number;
  data: Float64Array;
}

/** 노드마다의 "느림": 좌표 길이 1 의 고유 길이 f = 1 / √(g^ii) (등방 계량에서는 두 축이 같고 S 다). 장이 바뀔 때만 다시 구한다. */
export interface Slowness {
  nx: number;
  ny: number;
  step: number;
  x0: number;
  y0: number;
  fx: Float64Array;
  fy: Float64Array;
}

export function slowness(state: Space, step = GRID_STEP): Slowness {
  const { x0, y0 } = state.bounds;
  const nx = Math.round((state.bounds.x1 - x0) / step) + 1, ny = Math.round((state.bounds.y1 - y0) / step) + 1;
  const fx = new Float64Array(nx * ny), fy = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const inv = inverse(metricAt(state, x0 + i * step, y0 + j * step));
    fx[j * nx + i] = 1 / Math.sqrt(inv.xx);
    fy[j * nx + i] = 1 / Math.sqrt(inv.yy);
  }
  return { nx, ny, step, x0, y0, fx, fy };
}

/** 훑기를 멈추는 기준 (한 바퀴 동안 가장 크게 바뀐 값, 고유 거리)과 바퀴 수의 상한 */
const SWEEP_TOL = 1e-5;
const SWEEP_ROUNDS = 40;
/** 프레임마다 풀 때의 바퀴 수 (한 바퀴 = 네 방향). 수렴 확인 없이 이만큼만 훑는다 */
export const QUICK_ROUNDS = 2;

/** 풀이에 쓰는 작업 배열 (가장자리에 무한대 띠를 두른 것). 크기가 같으면 다시 쓴다 */
let work = new Float64Array(0), workHx = new Float64Array(0), workHy = new Float64Array(0);
let workOf: Slowness | null = null;

/**
 * 기준선(axis 'x': x = origin 인 세로선, 'y': y = origin 인 가로선)을 지나는 좌표 origin 에서 시작해,
 * 기준선에서의 부호 있는 고유 거리(기준선의 오른쪽·아래쪽이 +)를 더한 값 origin + d 를 맵 전체에서 푼다.
 * 평탄하면 그대로 좌표(x 또는 y)가 되고, 기준선 위에서는 언제나 좌표와 같다.
 * 빠른 훑기(fast sweeping): 네 방향으로 번갈아 훑으며 각 노드를 이웃에서 오는 가장 이른 값으로 갱신한다(1차 풍상 차분).
 * out 을 주면 그 배열에 쓴다(프레임마다 새로 잡지 않게).
 * rounds 를 주면 수렴을 확인하지 않고 그만큼만 훑는다(프레임마다 풀 때). 0 이면 더 바뀌지 않을 때까지 훑는다.
 */
export function solveDistance(sl: Slowness, axis: 'x' | 'y', origin = 0, out?: Float64Array, rounds = 0): DistanceField {
  const { nx, ny, step, fx, fy } = sl;
  const n = nx * ny, W = nx + 2, size = W * (ny + 2);
  // 작업 배열: 가장자리 밖의 이웃을 무한대로 두어 안쪽 계산에서 가장자리를 따로 가리지 않는다
  if (work.length !== size) work = new Float64Array(size);
  if (workOf !== sl) {
    if (workHx.length !== size) {
      workHx = new Float64Array(size);
      workHy = new Float64Array(size);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      workHx[(j + 1) * W + i + 1] = fx[j * nx + i] * step;
      workHy[(j + 1) * W + i + 1] = fy[j * nx + i] * step;
    }
    workOf = sl;
  }
  const u = work, hx = workHx, hy = workHy;
  u.fill(Infinity);
  // 기준선을 사이에 둔 두 줄의 노드는 기준선까지의 거리를 바로 안다 (좌표 거리 × 그 사이의 평균 느림). 이 두 줄은 고정한다.
  const along = axis === 'x' ? nx : ny;
  const a0 = axis === 'x' ? sl.x0 : sl.y0; // 범위가 시작하는 좌표
  const o = Math.max(0, Math.min((along - 1) * step, origin - a0)); // 범위의 시작에서 잰 기준선의 자리
  const c0 = Math.max(0, Math.min(along - 2, Math.floor(o / step))), c1 = c0 + 1;
  const t0 = o / step - c0; // 기준선이 두 줄 사이에서 놓인 자리 (0~1)
  const fixedCol = axis === 'x';
  if (fixedCol) {
    for (let j = 0; j < ny; j++) {
      const k = j * nx + c0, q = (j + 1) * W + c0 + 1;
      const mid = fx[k] * (1 - t0) + fx[k + 1] * t0; // 기준선 위의 느림
      u[q] = t0 * step * (fx[k] + mid) / 2;
      u[q + 1] = (1 - t0) * step * (fx[k + 1] + mid) / 2;
    }
  } else {
    for (let i = 0; i < nx; i++) {
      const k = c0 * nx + i, q = (c0 + 1) * W + i + 1;
      const mid = fy[k] * (1 - t0) + fy[k + nx] * t0;
      u[q] = t0 * step * (fy[k] + mid) / 2;
      u[q + W] = (1 - t0) * step * (fy[k + nx] + mid) / 2;
    }
  }
  const limit = rounds > 0 ? rounds : SWEEP_ROUNDS;
  for (let round = 0; round < limit; round++) {
    let change = 0;
    // 네 방향: (줄 ↓, 칸 →) (줄 ↓, 칸 ←) (줄 ↑, 칸 ←) (줄 ↑, 칸 →)
    for (let dir = 0; dir < 4; dir++) {
      const jUp = dir < 2, iUp = dir === 0 || dir === 3;
      for (let jj = 0; jj < ny; jj++) {
        const j = jUp ? jj : ny - 1 - jj;
        if (!fixedCol && (j === c0 || j === c1)) continue;
        const base = (j + 1) * W + 1;
        for (let ii = 0; ii < nx; ii++) {
          const i = iUp ? ii : nx - 1 - ii;
          if (fixedCol && (i === c0 || i === c1)) continue;
          const k = base + i;
          const l = u[k - 1], r = u[k + 1], up = u[k - W], dn = u[k + W];
          const a = l < r ? l : r, b = up < dn ? up : dn;
          const ha = hx[k], hb = hy[k];
          let t: number;
          if (ha === hb) {
            // 등방(두 축의 느림이 같다): 두 이웃에서 함께 오는 값 (t − a)² + (t − b)² = h² 은 두 값의 차가 h 보다 작을 때만 있다
            const d = a - b;
            if (d >= ha) t = b + ha;
            else if (d <= -ha) t = a + ha;
            else t = (a + b + Math.sqrt(2 * ha * ha - d * d)) * 0.5;
          } else {
            // 한쪽 이웃만으로 오는 값
            t = a + ha < b + hb ? a + ha : b + hb;
            // 두 이웃에서 함께 오는 값: ((t − a) / ha)² + ((t − b) / hb)² = 1
            if (a !== Infinity && b !== Infinity) {
              const ia = 1 / (ha * ha), ib = 1 / (hb * hb);
              const A = ia + ib, B = -2 * (a * ia + b * ib), C = a * a * ia + b * b * ib - 1;
              const D = B * B - 4 * A * C;
              if (D >= 0) {
                const q = (-B + Math.sqrt(D)) / (2 * A);
                if (q >= a && q >= b && q < t) t = q;
              }
            }
          }
          const was = u[k];
          if (t < was) {
            u[k] = t;
            const d = was === Infinity ? Infinity : was - t;
            if (d > change) change = d;
          }
        }
      }
    }
    if (change < SWEEP_TOL) break;
  }
  // 부호(기준선의 왼쪽·위쪽은 −)를 붙이고 기준선의 좌표를 더해 옮겨 적는다
  const data = out && out.length === n ? out : new Float64Array(n);
  for (let j = 0; j < ny; j++) {
    const base = (j + 1) * W + 1, neg = !fixedCol && j <= c0;
    for (let i = 0, k = j * nx; i < nx; i++, k++) data[k] = neg || (fixedCol && i <= c0) ? a0 + o - u[base + i] : a0 + o + u[base + i];
  }
  return { nx, ny, step, x0: sl.x0, y0: sl.y0, data };
}

/** 기준선(axis 'x': x = origin, 'y': y = origin)에서 잰 격자 좌표 (origin = 0 이면 맵의 왼쪽 끝·위쪽 끝에서의 고유 거리) */
export function distanceField(state: Space, axis: 'x' | 'y', step = GRID_STEP, origin = 0): DistanceField {
  return solveDistance(slowness(state, step), axis, origin);
}

/** 거리 함수의 (x, y) 에서의 값 (노드 사이는 쌍선형 보간, 범위 밖은 가장자리 값) */
export function sampleField(f: DistanceField, x: number, y: number): number {
  const gx = Math.max(0, Math.min(f.nx - 1, (x - f.x0) / f.step)), gy = Math.max(0, Math.min(f.ny - 1, (y - f.y0) / f.step));
  const i = Math.min(f.nx - 2, Math.floor(gx)), j = Math.min(f.ny - 2, Math.floor(gy));
  const tx = gx - i, ty = gy - j;
  const k = j * f.nx + i;
  return (f.data[k] * (1 - tx) + f.data[k + 1] * tx) * (1 - ty) + (f.data[k + f.nx] * (1 - tx) + f.data[k + f.nx + 1] * tx) * ty;
}

/** 이 레벨에 공간 계량을 바꾸는 것이 있는가 (없으면 U = x, V = y 라 풀 필요가 없다) */
export const spaceIsFlat = (state: Pick<State, 'spaceSrc' | 'masses'>): boolean => state.spaceSrc.length === 0 && state.masses.length === 0;

export interface SpaceGrid {
  /** 세로선의 거리 함수 U, 가로선의 거리 함수 V (평탄하면 null: U = x, V = y) */
  u: DistanceField | null;
  v: DistanceField | null;
}

/** 지금 장의 격자 (두 거리 함수). 기준점 (ox, oy) 를 지나는 세로선·가로선에서 잰다. */
export function spaceGrid(state: Space, step = GRID_STEP, ox = 0, oy = 0): SpaceGrid {
  if (spaceIsFlat(state)) return { u: null, v: null };
  const sl = slowness(state, step);
  return { u: solveDistance(sl, 'x', ox), v: solveDistance(sl, 'y', oy) };
}

/** (x, y) 의 격자 좌표 [U, V]: 기준점의 좌표 + 기준점을 지나는 세로선·가로선에서의 고유 거리 */
export function gridCoords(g: SpaceGrid, x: number, y: number): [number, number] {
  return [g.u ? sampleField(g.u, x, y) : x, g.v ? sampleField(g.v, x, y) : y];
}

/**
 * 화면 어디에서나 쓸 수 있는 격자 좌표: 푼 범위(주인공이 갈 수 있는 범위) 안은 gridCoords 와 같고,
 * 그 밖은 가장자리 값에서 좌표 거리만큼 더 나아간다(평탄하게 잇는다). 배경의 하늘이 화면 전체에서 이 좌표로 그려진다.
 */
export function coordsAt(g: SpaceGrid, x: number, y: number): [number, number] {
  const f = g.u;
  if (!f || !g.v) return [x, y];
  const cx = Math.max(f.x0, Math.min(f.x0 + (f.nx - 1) * f.step, x)), cy = Math.max(f.y0, Math.min(f.y0 + (f.ny - 1) * f.step, y));
  return [sampleField(f, cx, cy) + (x - cx), sampleField(g.v, cx, cy) + (y - cy)];
}

/**
 * 화면의 모든 픽셀의 격자 좌표를 한꺼번에 구한다 (픽셀 중심의 월드 좌표에서 coordsAt). out[2k] = U, out[2k + 1] = V, k = y × w + x.
 * 격자선과 배경의 하늘, 물체가 이 한 벌의 값을 함께 쓴다: 같은 변환이다.
 */
export function screenCoords(g: SpaceGrid, cam: { cx: number; cy: number; scale: number }, w: number, h: number, out: Float32Array): void {
  const u = g.u, v = g.v;
  let k = 0;
  const x0 = u ? u.x0 : 0, y0 = u ? u.y0 : 0, x1 = u ? x0 + (u.nx - 1) * u.step : 0, y1 = u ? y0 + (u.ny - 1) * u.step : 0;
  for (let py = 0; py < h; py++) {
    const wy = (py + 0.5 - h / 2) / cam.scale + cam.cy;
    if (!u || !v) {
      for (let px = 0; px < w; px++) {
        out[k++] = (px + 0.5 - w / 2) / cam.scale + cam.cx;
        out[k++] = wy;
      }
      continue;
    }
    const cy = wy < y0 ? y0 : wy > y1 ? y1 : wy;
    const gy = Math.min(u.ny - 1, (cy - y0) / u.step), j = Math.min(u.ny - 2, Math.floor(gy)), ty = gy - j;
    const row = j * u.nx;
    for (let px = 0; px < w; px++) {
      const wx = (px + 0.5 - w / 2) / cam.scale + cam.cx;
      const cx = wx < x0 ? x0 : wx > x1 ? x1 : wx;
      const gx = Math.min(u.nx - 1, (cx - x0) / u.step), i = Math.min(u.nx - 2, Math.floor(gx)), tx = gx - i;
      const a = row + i, b = a + u.nx;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      out[k++] = u.data[a] * w00 + u.data[a + 1] * w10 + u.data[b] * w01 + u.data[b + 1] * w11 + (wx - cx);
      out[k++] = v.data[a] * w00 + v.data[a + 1] * w10 + v.data[b] * w01 + v.data[b + 1] * w11 + (wy - cy);
    }
  }
}

/** 주인공 기준의 격자를 푸는 간격 (타일): 예전의 고정 격자와 같은 간격이라 정확도도 같다 */
export const HERO_GRID_STEP = GRID_STEP;
/** 한 번에 푸는 칸 수의 상한. 풀이 범위(보이지 않는 경계 안쪽 전체)가 이보다 크면 간격을 두 배로 넓힌다 */
export const HERO_GRID_CELLS = 70000;
/**
 * 이 범위를 푸는 간격. 맵이 큰 레벨은 화면에 작게 나오므로(맵 전체가 보이는 카메라) 간격이 넓어도 화면에서는 같은 촘촘함이다.
 * 지금은 레벨 12 만 0.25 타일이고 나머지는 0.125 타일이다.
 */
export function heroGridStep(b: { x0: number; y0: number; x1: number; y1: number }): number {
  let step = HERO_GRID_STEP;
  while (((b.x1 - b.x0) * (b.y1 - b.y0)) / (step * step) > HERO_GRID_CELLS) step *= 2;
  return step;
}

/** 주인공 기준의 격자: 주인공의 지금 위치가 기준점이다 (끝까지 푼 것) */
export const heroGrid = (state: Space & Pick<State, 'hero'>, step = HERO_GRID_STEP): SpaceGrid => spaceGrid(state, step, state.hero.x, state.hero.y);

/**
 * 주인공 기준의 격자를 필요할 때만 다시 푼다.
 *  - 장이 바뀌면(밀린 질량체가 미끄러지는 동안 포함) 느림부터 다시 구한다.
 *  - 주인공이 움직이면 거리 함수만 다시 푼다 (느림은 그대로). 이때는 QUICK_ROUNDS 바퀴만 훑는다 — 이 게임의 장에서는 두 바퀴면 끝까지 풀린다.
 *  - 주인공도 장도 그대로면: 바로 다음 한 번만 수렴을 확인하며 끝까지 풀고(혹시 덜 풀린 곳이 있으면 고친다), 그 뒤로는 아무것도 하지 않는다.
 */
export class HeroGridSolver {
  /** 지금까지 거리 함수를 푼 횟수(주인공이나 장이 바뀌어서), 끝까지 풀어 확인한 횟수, 느림을 구한 횟수 (테스트·성능 확인용) */
  solves = 0;
  refines = 0;
  fieldBuilds = 0;
  private fieldKey = '';
  private at = '';
  private refined = false;
  private sl: Slowness | null = null;
  private bufU = new Float64Array(0);
  private bufV = new Float64Array(0);
  private grid: SpaceGrid = { u: null, v: null };
  /** 지금 쓰는 간격 (타일). 생성할 때 정하지 않으면 풀이 범위의 크기에 맞춘다 (heroGridStep) */
  step: number;
  constructor(private readonly fixedStep?: number) {
    this.step = fixedStep ?? HERO_GRID_STEP;
  }

  get(state: Space & Pick<State, 'hero'>): SpaceGrid {
    if (spaceIsFlat(state)) {
      this.fieldKey = this.at = '';
      this.grid = { u: null, v: null };
      return this.grid;
    }
    const fk = `${gridKey(state)}:${state.bounds.x0},${state.bounds.y0},${state.bounds.x1},${state.bounds.y1}`;
    if (fk !== this.fieldKey || !this.sl) {
      this.step = this.fixedStep ?? heroGridStep(state.bounds);
      this.sl = slowness(state, this.step);
      this.fieldKey = fk;
      this.at = '';
      this.fieldBuilds++;
      const n = this.sl.nx * this.sl.ny;
      if (this.bufU.length !== n) {
        this.bufU = new Float64Array(n);
        this.bufV = new Float64Array(n);
      }
    }
    const at = `${state.hero.x},${state.hero.y}`;
    if (at !== this.at) {
      this.grid = { u: solveDistance(this.sl, 'x', state.hero.x, this.bufU, QUICK_ROUNDS), v: solveDistance(this.sl, 'y', state.hero.y, this.bufV, QUICK_ROUNDS) };
      this.at = at;
      this.refined = false;
      this.solves++;
    } else if (!this.refined) {
      // 주인공이 멈췄다: 한 번만 끝까지 푼다. 같은 배열에 쓰므로 돌려주는 격자는 같은 것이다
      solveDistance(this.sl, 'x', state.hero.x, this.bufU);
      solveDistance(this.sl, 'y', state.hero.y, this.bufV);
      this.refined = true;
      this.refines++;
    }
    return this.grid;
  }
}

/** 격자 칸 번호: 같은 번호인 점들은 같은 두 격자선 사이에 있다. 이웃한 화면 픽셀의 번호가 다르면 그 사이로 격자선이 지난다. */
export const gridCell = (value: number): number => Math.floor(value / GRID_SPACING + 1e-9);

/** 격자가 달라졌는지 가리는 열쇠 (밀린 질량체가 미끄러지는 동안에는 스텝마다 달라진다) */
export const gridKey = (state: Pick<State, 'spaceSrc' | 'masses' | 'level'>): string => `${state.level.id}:${state.spaceSrc.map((s) => s.cur.toFixed(6)).join(',')}:${state.masses.map((m) => `${m.x.toFixed(5)},${m.y.toFixed(5)},${m.scale.toFixed(3)}`).join(';')}`;
