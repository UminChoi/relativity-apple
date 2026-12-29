// 질량체의 그림을 사과·주인공·배경 격자와 같은 좌표 변환(grid.ts)으로 휜다.
// 다른 점은 하나: 격자를 "그 질량체를 뺀" 장으로 푼다. 반지름이 곧 자기 장의 표면이라, 자기 장까지 넣으면 두 번 줄어든다.
// 화면의 점 (x, y) 에는 표면이 1 인 그림의 ((U − u0) / r, (V − v0) / r) 자리가 보인다. r 은 고유 반지름(좌표 반지름 × 중심의 밀도)이라
// 중심에서의 크기는 판정(massRadius)과 같다. 블랙홀은 크기가 변하지 않지만 모양은 똑같이 휜다. 판정은 언제나 원이다.
import { massRadius } from '../sim/field';
import { lengthScale, metricAt } from '../sim/metric';
import type { Mass, State } from '../sim/types';
import { coordsAt, HeroGridSolver, heroGridStep, spaceIsFlat, type SpaceGrid } from './grid';

/** 그림이 원래의 몇 배까지 뻗을 수 있다고 보고 범위를 잡는가 (격자가 비스듬하면 한쪽으로 길어진다) */
export const MASS_SPREAD = 2.6;

/** 중심에서 (dx, dy) 타일 떨어진 자리가 가리키는 그림의 자리 [u, v] (표면이 거리 1) */
export type MassWarp = (dx: number, dy: number) => [number, number];

/** 격자 g (m 을 뺀 장의 것)에서 m 의 그림이 휘는 변환 */
export function massWarp(state: Pick<State, 'spaceSrc' | 'masses'>, m: Mass, g: SpaceGrid): MassWarp {
  const s0 = lengthScale(metricAt({ spaceSrc: state.spaceSrc, masses: state.masses.filter((o) => o !== m) }, m.x, m.y));
  const k = 1 / (massRadius(m) * s0), [u0, v0] = coordsAt(g, m.x, m.y);
  return (dx, dy) => {
    const [u, v] = coordsAt(g, m.x + dx, m.y + dy);
    return [(u - u0) * k, (v - v0) * k];
  };
}

/** 격자를 푸는 범위의 여유 (타일): 질량체의 그림 둘레, 주인공 둘레 */
const PAD_MASS = 4, PAD_HERO = 2;

/** 질량체마다 자기를 뺀 장의 격자를 푼다. 배경 격자보다 두 배 성긴 간격으로, 주인공과 그 질량체를 둘러싼 범위만 푼다 (고유 거리는 그 사이의 장으로 정해진다) */
export class MassWarps {
  private solvers: HeroGridSolver[] = [];

  /** i 번째 질량체의 변환. 다른 장이 없으면 null (그림 그대로) */
  get(state: State, i: number): MassWarp | null {
    const m = state.masses[i], b = state.bounds, h = state.hero;
    // 정수 타일에 맞춘다: 조금 움직였다고 범위가 바뀌지 않는다. 평탄한 바깥은 coordsAt 이 잇는다
    const lo = (p: number, q: number, end: number) => Math.max(end, Math.floor(Math.min(p - PAD_MASS, q - PAD_HERO)));
    const hi = (p: number, q: number, end: number) => Math.min(end, Math.ceil(Math.max(p + PAD_MASS, q + PAD_HERO)));
    const bounds = { ...b, x0: lo(m.x, h.x, b.x0), y0: lo(m.y, h.y, b.y0), x1: hi(m.x, h.x, b.x1), y1: hi(m.y, h.y, b.y1) };
    const rest = { ...state, bounds, masses: state.masses.filter((o) => o !== m) };
    if (spaceIsFlat(rest) || bounds.x1 - bounds.x0 < 1 || bounds.y1 - bounds.y0 < 1) return null;
    const step = heroGridStep(state.bounds) * 2;
    if (this.solvers[i]?.step !== step) this.solvers[i] = new HeroGridSolver(step);
    return massWarp(state, m, this.solvers[i].get(rest));
  }
}

/** 변환을 계산하는 간격 (화면 도트): 푼 격자의 간격과 비슷해, 사이는 이어 붙여도 같은 그림이다 */
const CELL = 4;

/**
 * 중심에서 (x0, y0) 도트 떨어진 곳부터 W × H 도트마다 그림의 자리 (u, v) 를 구해 dot(x, y, u, v) 를 부른다.
 * CELL 간격으로만 변환을 계산하고, 네 귀퉁이가 모두 그림(중심에서 extent)에서 한참 떨어진 칸은 통째로 건너뛴다.
 */
export function eachDot(warp: MassWarp, scale: number, extent: number, x0: number, y0: number, W: number, H: number, dot: (x: number, y: number, u: number, v: number) => void): void {
  const nx = Math.ceil(W / CELL) + 1, ny = Math.ceil(H / CELL) + 1, U = new Float64Array(nx * ny), V = new Float64Array(nx * ny);
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) [U[k], V[k]] = warp((x0 + i * CELL) / scale, (y0 + j * CELL) / scale);
  const far = (k: number, size: number) => Math.hypot(U[k], V[k]) > extent + size;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    // 칸 안의 점은 네 귀퉁이의 평균 안에 있으므로, 칸의 대각선보다 멀면 닿지 않는다
    const size = Math.max(Math.hypot(U[a] - U[d], V[a] - V[d]), Math.hypot(U[b] - U[c], V[b] - V[c]));
    if (far(a, size) && far(b, size) && far(c, size) && far(d, size)) continue;
    const ye = Math.min(H, (j + 1) * CELL), xe = Math.min(W, (i + 1) * CELL);
    for (let y = j * CELL; y < ye; y++) {
      const t = (y + 0.5) / CELL - j, ul = U[a] + (U[c] - U[a]) * t, ur = U[b] + (U[d] - U[b]) * t, vl = V[a] + (V[c] - V[a]) * t, vr = V[b] + (V[d] - V[b]) * t;
      for (let x = i * CELL; x < xe; x++) {
        const s = (x + 0.5) / CELL - i;
        dot(x, y, ul + (ur - ul) * s, vl + (vr - vl) * s);
      }
    }
  }
}
