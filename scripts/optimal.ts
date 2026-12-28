// 개발용: 격자 최단경로로 "조작을 아무리 잘해도" 가능한 최선을 계산한다.
// 비용 = 사과가 쓰는 고유시간 = ∫ T(사과) / T(주인공 위치) dt.  주인공은 8방향, 속도 5/S.
// 문·상자·스위치는 다루지 않는다(정적인 장에서의 이동만). 그런 레벨은 scripts/plans.ts 의 probe 로 확인한다.
import { HERO_SPEED } from '../src/sim/constants';
import { lapseAt, metricAt, norm } from '../src/sim/metric';
import { createState } from '../src/sim/sim';
import type { Level, State } from '../src/sim/types';
import { heroFreeAt } from '../src/sim/world';

export const GRID = 0.125;

export interface Route {
  /** 목표 사과가 쓴 고유시간 (allowed 안에서의 최솟값). 길이 없으면 Infinity */
  cost: number;
  /** 주인공 시간 */
  heroTime: number;
  path: [number, number][];
}

/**
 * from 에서 (to 에 있는 사과에 닿는 곳)까지, clockT(사과 위치의 T)로 잰 비용이 최소인 경로.
 * allowed 로 지날 수 있는 곳을 제한해 "틀린 판단" 안에서의 최선을 구한다.
 */
export function bestRoute(s: State, from: [number, number], to: [number, number], clockT: number, allowed: (x: number, y: number) => boolean = () => true, reach = 0.68): Route {
  // 맵 밖(보이지 않는 경계까지)도 걸을 수 있으므로 그 범위 전체에서 찾는다
  const ox = s.bounds.x0, oy = s.bounds.y0;
  const nx = Math.round((s.bounds.x1 - ox) / GRID), ny = Math.round((s.bounds.y1 - oy) / GRID);
  const id = (i: number, j: number) => j * (nx + 1) + i;
  const free = new Int8Array((nx + 1) * (ny + 1)).fill(-1);
  const isFree = (i: number, j: number) => {
    if (i < 0 || j < 0 || i > nx || j > ny) return false;
    const k = id(i, j);
    if (free[k] < 0) free[k] = heroFreeAt(s, ox + i * GRID, oy + j * GRID) && allowed(ox + i * GRID, oy + j * GRID) ? 1 : 0;
    return free[k] === 1;
  };
  // 간선 (dx, dy) 의 고유 길이 √(g_ij dx^i dx^j) 를 걷는 주인공 시간과, 그동안 시계(clockT = 시계 위치의 N)가 가는 시간
  const pace = (x: number, y: number, dx: number, dy: number) => norm(metricAt(s, x, y), dx, dy) / HERO_SPEED;
  const rate = (x: number, y: number, dx: number, dy: number) => (clockT / lapseAt(s, x, y)) * pace(x, y, dx, dy);
  const dist = new Float64Array((nx + 1) * (ny + 1)).fill(Infinity);
  const htime = new Float64Array((nx + 1) * (ny + 1));
  const prev = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const si = Math.round((from[0] - ox) / GRID), sj = Math.round((from[1] - oy) / GRID);
  // 이진 힙
  const heap: [number, number][] = [];
  const push = (d: number, k: number) => {
    heap.push([d, k]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let p = 0;
      for (;;) {
        let m = p;
        const l = 2 * p + 1, r = l + 1;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === p) break;
        [heap[p], heap[m]] = [heap[m], heap[p]];
        p = m;
      }
    }
    return top;
  };
  dist[id(si, sj)] = 0;
  push(0, id(si, sj));
  let goal = -1;
  while (heap.length) {
    const [d, k] = pop();
    if (d > dist[k]) continue;
    const i = k % (nx + 1), j = (k - i) / (nx + 1);
    const x = ox + i * GRID, y = oy + j * GRID;
    if (Math.abs(x - to[0]) < reach && Math.abs(y - to[1]) < reach) {
      goal = k;
      break;
    }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const a = i + di, b = j + dj;
      if (!isFree(a, b)) continue;
      if (di && dj && (!isFree(a, j) || !isFree(i, b))) continue;
      const ex = di * GRID, ey = dj * GRID;
      const mx = x + (di * GRID) / 2, my = y + (dj * GRID) / 2;
      const nd = d + rate(mx, my, ex, ey);
      const kk = id(a, b);
      if (nd < dist[kk]) {
        dist[kk] = nd;
        htime[kk] = htime[k] + pace(mx, my, ex, ey);
        prev[kk] = k;
        push(nd, kk);
      }
    }
  }
  if (goal < 0) return { cost: Infinity, heroTime: Infinity, path: [] };
  const path: [number, number][] = [];
  for (let k = goal; k >= 0; k = prev[k]) path.push([ox + (k % (nx + 1)) * GRID, oy + Math.floor(k / (nx + 1)) * GRID]);
  return { cost: dist[goal], heroTime: htime[goal], path: path.reverse() };
}

export const stateOf = (level: Level) => createState(level);
export const pct = (cost: number, R: number) => (cost === Infinity ? '길 없음' : `${(100 * (1 - cost / R)).toFixed(0)}%`);
