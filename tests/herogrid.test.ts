// 주인공 기준의 격자: 기준점은 주인공의 지금 위치다. 격자 좌표 U = (주인공의 x) + (주인공을 지나는 세로선에서의 부호 있는 고유 거리), V 도 같다.
// 주인공이 움직이거나 장이 바뀌면 격자가 바뀌고, 기준점에서 잰 선 사이의 간격은 실제 계량으로 고유 거리 1 이다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fieldState as level } from './fixtures/fields';
import { coordsAt, GRID_STEP, gridCell, HERO_GRID_CELLS, HERO_GRID_STEP, heroGrid, heroGridStep, HeroGridSolver, sampleField, screenCoords, spaceGrid, type DistanceField } from '../src/render/grid';
import { spaceAt } from '../src/sim/field';
import { metricAt, norm, properLength } from '../src/sim/metric';
import { createState, step } from '../src/sim/sim';
import type { State } from '../src/sim/types';

const CURVED = [6, 12, 14, 15];
/** GRID_REPORT=1 로 돌리면 전후 비교 수치를 찍는다 (NOTES.md 에 옮겨 적은 값) */
const REPORT = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.GRID_REPORT;
const quantile = (sorted: number[], p: number) => sorted[Math.floor(p * (sorted.length - 1))];
const grad = (f: DistanceField, x: number, y: number, h = 0.03): [number, number] => [
  (sampleField(f, x + h, y) - sampleField(f, x - h, y)) / (2 * h),
  (sampleField(f, x, y + h) - sampleField(f, x, y - h)) / (2 * h),
];
/** 레벨마다 빽빽한 곳을 지나는 길 (꺾은선) */
const WALKS: Record<number, [number, number][]> = {
  6: [[2.5, 3.5], [7, 7.75], [14, 7.75], [18.5, 3.5]],
  12: [[1.5, 5.5], [8, 2], [32, 2], [38.5, 5.5]],
  14: [[3.5, 3.5], [19.5, 3.5]],
  15: [[2.5, 10], [18.5, 10]],
};
/** 그 길을 따라가며 주인공이 지나는 자리들 (count 개, 고르게) */
function heroSpots(id: number, count: number): State[] {
  const pts = WALKS[id];
  const seg = pts.slice(1).map((p, k) => Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]));
  const total = seg.reduce((a, b) => a + b, 0);
  return Array.from({ length: count }, (_, i) => {
    let d = (total * (i + 1)) / (count + 1), k = 0;
    while (d > seg[k]) d -= seg[k++];
    const s = level(id), t = d / seg[k];
    s.hero.x = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t;
    s.hero.y = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t;
    return s;
  });
}

/**
 * (x, y) 에서 기준선 쪽으로 이웃한 격자선(값이 origin 쪽으로 1 가까운 곳)까지, 가장 짧은 길을 따라가며
 * 계량으로 고유 길이 ∫ √(g_ij dx^i dx^j) 를 잰다. 맵 밖으로 나가거나 기준선을 넘으면 NaN.
 */
function toInnerLine(s: State, f: DistanceField, origin: number, x: number, y: number): number {
  const here0 = sampleField(f, x, y) - origin;
  const sign = here0 >= 0 ? 1 : -1;
  const target = Math.abs(here0) - 1;
  if (target < 0.3) return NaN;
  let len = 0;
  const ds = 0.005;
  for (let k = 0; k < 6000; k++) {
    const [gx, gy] = grad(f, x, y);
    const n = Math.hypot(gx, gy);
    if (!(n > 0)) return NaN;
    const dx = -sign * (gx / n) * ds, dy = -sign * (gy / n) * ds;
    const here = sign * (sampleField(f, x, y) - origin), next = sign * (sampleField(f, x + dx, y + dy) - origin);
    const seg = norm(metricAt(s, x + dx / 2, y + dy / 2), dx, dy);
    if (next <= target) return len + seg * ((here - target) / (here - next));
    len += seg;
    x += dx;
    y += dy;
    if (x < 0.2 || y < 0.2 || x > s.width - 0.2 || y > s.height - 0.2) return NaN;
  }
  return NaN;
}

/** 격자 교차점 U = n, V = m (뉴턴법). 없으면 null */
function crossing(s: State, u: DistanceField, v: DistanceField, n: number, m: number): [number, number] | null {
  let best = Infinity, x = 0, y = 0;
  const pad = Math.round(0.5 / u.step);
  for (let j = pad; j < u.ny - pad; j++) for (let i = pad; i < u.nx - pad; i++) {
    const d = Math.abs(u.data[j * u.nx + i] - n) + Math.abs(v.data[j * u.nx + i] - m);
    if (d < best) [best, x, y] = [d, u.x0 + i * u.step, u.y0 + j * u.step];
  }
  if (best > 0.6) return null;
  for (let k = 0; k < 20; k++) {
    const [ux, uy] = grad(u, x, y), [vx, vy] = grad(v, x, y);
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-6) return null;
    const eu = sampleField(u, x, y) - n, ev = sampleField(v, x, y) - m;
    x -= (eu * vy - ev * uy) / det;
    y -= (ev * ux - eu * vx) / det;
    if (!(x >= 0.5 && y >= 0.5 && x <= s.width - 0.5 && y <= s.height - 0.5)) return null;
  }
  return Math.abs(sampleField(u, x, y) - n) < 1e-3 && Math.abs(sampleField(v, x, y) - m) < 1e-3 ? [x, y] : null;
}

/** 교차점마다 기준선 쪽 이웃 선까지의 고유 거리 (세로선·가로선 모두). 밀도가 minS 이상인 교차점만 */
function crossingSpacings(s: State, u: DistanceField, v: DistanceField, ox: number, oy: number, minS = 0): number[] {
  const r: number[] = [];
  const u0 = Math.floor(ox - Math.floor(ox)), fracU = ox - Math.floor(ox) + u0, fracV = oy - Math.floor(oy);
  void fracU; void fracV;
  for (let m = -s.height * 4; m < s.height * 4; m++) for (let n = -s.width * 4; n < s.width * 4; n++) {
    if ((((n + m * 3) % 4) + 4) % 4 !== 0) continue; // 네 개에 하나씩
    const p = crossing(s, u, v, n, m);
    if (!p || spaceAt(s, p[0], p[1]) < minS) continue;
    const a = toInnerLine(s, u, ox, p[0], p[1]), b = toInnerLine(s, v, oy, p[0], p[1]);
    if (a === a) r.push(a);
    if (b === b) r.push(b);
  }
  return r.sort((a, b) => a - b);
}

/** 선이 꺾이는 칸들: 이웃한 칸끼리 거리 함수의 기울기 방향이 20° 넘게 달라지는 칸. [비율, 칸의 좌표들] */
function kinks(s: State, f: DistanceField): { part: number; at: [number, number][] } {
  const h = f.step;
  const at: [number, number][] = [];
  let total = 0;
  const dir = (x: number, y: number) => {
    const [gx, gy] = grad(f, x, y, h / 2);
    return Math.atan2(gy, gx);
  };
  const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (let y = 1 + h / 2; y < s.height - 1 - h; y += h) for (let x = 1 + h / 2; x < s.width - 1 - h; x += h) {
    const a = dir(x, y);
    total++;
    if (turn(a, dir(x + h, y)) > 0.35 || turn(a, dir(x, y + h)) > 0.35) at.push([x, y]);
  }
  return { part: at.length / total, at };
}

describe('기준점은 주인공', () => {
  it('주인공이 선 자리에서는 격자 좌표가 주인공의 좌표와 같다 (기준점)', () => {
    for (const id of CURVED) for (const s of heroSpots(id, 4)) {
      const g = heroGrid(s);
      expect(sampleField(g.u!, s.hero.x, s.hero.y)).toBeCloseTo(s.hero.x, 2);
      expect(sampleField(g.v!, s.hero.x, s.hero.y)).toBeCloseTo(s.hero.y, 2);
      // 주인공을 지나는 세로선·가로선 위에서는 어디서나
      expect(sampleField(g.u!, s.hero.x, 1.3)).toBeCloseTo(s.hero.x, 2);
      expect(sampleField(g.v!, 1.7, s.hero.y)).toBeCloseTo(s.hero.y, 2);
    }
  });

  it('주인공에게서 멀어지면 그 사이의 실제 계량만큼 격자 좌표가 늘어난다: 주인공에서 옆으로 잰 고유 길이를 넘지 않고, 평탄하면 좌표 거리 그대로', () => {
    for (const id of CURVED) for (const s of heroSpots(id, 3)) {
      const g = heroGrid(s);
      const { x: hx, y: hy } = s.hero;
      for (const d of [-6, -3, -1.5, 1.5, 3, 6]) {
        if (hx + d > 0.5 && hx + d < s.width - 0.5) {
          const du = Math.abs(sampleField(g.u!, hx + d, hy) - hx), straight = properLength(s, hx, hy, hx + d, hy);
          expect(du).toBeLessThanOrEqual(straight * 1.03 + 0.03);
          expect(du).toBeGreaterThanOrEqual(Math.abs(d) * 0.5 - 0.03); // 가장 낮은 밀도 ×½
          expect(Math.sign(sampleField(g.u!, hx + d, hy) - hx)).toBe(Math.sign(d));
        }
        if (hy + d > 0.5 && hy + d < s.height - 0.5) {
          const dv = Math.abs(sampleField(g.v!, hx, hy + d) - hy);
          expect(dv).toBeLessThanOrEqual(properLength(s, hx, hy, hx, hy + d) * 1.03 + 0.03);
          expect(Math.sign(sampleField(g.v!, hx, hy + d) - hy)).toBe(Math.sign(d));
        }
      }
    }
  });

  it('레벨 6: 밀도 ×2 안에 선 주인공에게서 1타일 옆은 고유 거리 2 — 기준점 바로 옆의 선 간격이 반 타일', () => {
    const s = level(6);
    // 밀도가 2 인 곳을 찾아 주인공을 세운다
    let spot: [number, number] | null = null;
    for (let y = 1.5; y < s.height - 1 && !spot; y += 0.5) for (let x = 2.5; x < s.width - 2.5; x += 0.5) {
      if ([-1.2, 0, 1.2].every((d) => Math.abs(spaceAt(s, x + d, y) - 2) < 1e-3)) { spot = [x, y]; break; }
    }
    expect(spot).not.toBeNull();
    [s.hero.x, s.hero.y] = spot!;
    const g = heroGrid(s);
    expect(sampleField(g.u!, s.hero.x + 1, s.hero.y) - s.hero.x).toBeCloseTo(2, 1);
    expect(sampleField(g.u!, s.hero.x - 1, s.hero.y) - s.hero.x).toBeCloseTo(-2, 1);
  });

  it('주인공이 움직이면 격자가 바뀐다 (레벨 15, 6): 같은 자리의 격자 좌표와 격자선의 자리가 달라진다', () => {
    for (const id of [15, 6]) {
      const [a, , b] = heroSpots(id, 3);
      expect(Math.hypot(a.hero.x - b.hero.x, a.hero.y - b.hero.y)).toBeGreaterThan(1);
      const ga = heroGrid(a), gb = heroGrid(b);
      let moved = 0, cells = 0, n = 0;
      for (let y = 1.2; y < a.height - 1; y += 0.7) for (let x = 1.2; x < a.width - 1; x += 0.7) {
        n++;
        const da = Math.abs(sampleField(ga.u!, x, y) - sampleField(gb.u!, x, y)) + Math.abs(sampleField(ga.v!, x, y) - sampleField(gb.v!, x, y));
        if (da > 0.05) moved++;
        if (gridCell(sampleField(ga.u!, x, y)) !== gridCell(sampleField(gb.u!, x, y))) cells++;
      }
      expect(moved / n).toBeGreaterThan(0.3);
      expect(cells).toBeGreaterThan(5);
    }
  });

  it('한 스텝만 걸어도 달라진다 (실시간): 밀도가 높은 곳을 걷는 동안 먼 곳의 격자 좌표가 스텝마다 움직인다', () => {
    const s = heroSpots(15, 3)[2];
    expect(spaceAt(s, s.hero.x, s.hero.y)).toBeGreaterThan(1.05);
    const solver = new HeroGridSolver();
    const far = (g: ReturnType<typeof heroGrid>) => sampleField(g.u!, 2.5, 3.5);
    const v0 = far(solver.get(s));
    const x0 = s.hero.x;
    step(s, { dx: -1, dy: 0 });
    expect(s.hero.x).not.toBe(x0);
    const v1 = far(solver.get(s));
    expect(Math.abs(v1 - v0)).toBeGreaterThan(1e-4);
    expect(solver.solves).toBe(2);
  });

  it('평탄한 레벨은 주인공이 어디 있든 U = x, V = y (풀지 않는다): 격자가 타일 경계에 그대로 있다', () => {
    const solver = new HeroGridSolver();
    for (const id of [1, 3, 8]) {
      const s = level(id);
      for (let k = 0; k < 40; k++) step(s, { dx: 1, dy: 0 });
      const g = solver.get(s);
      expect(g.u).toBeNull();
      expect(coordsAt(g, 3.25, 2.75)).toEqual([3.25, 2.75]);
    }
    expect(solver.solves).toBe(0);
  });

  it('휘어진 레벨에서도, 주인공과 그 자리 사이가 평탄하면 격자는 타일 경계에 있다 (레벨 15: 시작 자리의 주인공 주변)', () => {
    const s = level(15);
    const g = heroGrid(s);
    expect(spaceAt(s, s.hero.x, s.hero.y)).toBeCloseTo(1, 6);
    for (const [dx, dy] of [[1.5, 0], [-1, 1], [2, -1.5], [0.5, 2]]) {
      const x = s.hero.x + dx, y = s.hero.y + dy;
      if (x < 0.5 || y < 0.5 || y > s.height - 0.5) continue;
      expect(sampleField(g.u!, x, y)).toBeCloseTo(x, 1);
      expect(sampleField(g.v!, x, y)).toBeCloseTo(y, 1);
    }
  });
});

describe('주인공 기준 격자의 간격이 실제 계량과 일치한다', () => {
  for (const id of CURVED) {
    it(`레벨 ${id}: |∇U| = S, 기준선 쪽 이웃 선까지의 고유 거리 = 1 (주인공 자리 세 곳)`, () => {
      for (const s of heroSpots(id, 3)) {
        const g = heroGrid(s);
        const r: number[] = [], d: number[] = [];
        for (let y = 1; y < s.height - 1; y += 0.53) for (let x = 1; x < s.width - 1; x += 0.53) {
          let k = 0;
          for (const f of [g.u!, g.v!]) {
            const [gx, gy] = grad(f, x, y, 0.1);
            r.push(Math.hypot(gx, gy) / spaceAt(s, x, y));
            const len = toInnerLine(s, f, k++ === 0 ? s.hero.x : s.hero.y, x, y);
            if (len === len) d.push(len);
          }
        }
        r.sort((a, b) => a - b);
        d.sort((a, b) => a - b);
        expect(Math.abs(quantile(r, 0.5) - 1)).toBeLessThan(0.02);
        expect(quantile(r, 0.05)).toBeGreaterThan(0.9);
        expect(quantile(r, 0.95)).toBeLessThan(1.08);
        expect(d.length).toBeGreaterThan(150);
        expect(Math.abs(quantile(d, 0.5) - 1)).toBeLessThan(0.02);
        expect(quantile(d, 0.02)).toBeGreaterThan(0.93);
        expect(quantile(d, 0.98)).toBeLessThan(1.07);
      }
    });
  }

  it('기준점에서의 간격이 고유 거리 1: 주인공에서 좌우·위아래로 n 번째 선까지 곧게 잰 고유 길이가 n (가장 짧은 길이 곧은 길일 때)', () => {
    // 레벨 15 에서 블랙홀을 향해 선 주인공: 블랙홀 반대쪽(왼쪽)으로는 곧은 길이 가장 짧다
    for (const s of heroSpots(15, 3)) {
      const g = heroGrid(s);
      const { x: hx, y: hy } = s.hero;
      for (const n of [1, 2, 3]) {
        // U = hx − n 인 점을 주인공의 왼쪽에서 찾는다 (이분법)
        let lo = Math.max(0.3, hx - 3 * n - 1), hi = hx;
        if (sampleField(g.u!, lo, hy) > hx - n) continue;
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2;
          if (sampleField(g.u!, mid, hy) > hx - n) hi = mid; else lo = mid;
        }
        const len = properLength(s, hx, hy, lo, hy);
        expect(len).toBeGreaterThan(n * 0.96);
        expect(len).toBeLessThan(n * 1.06);
      }
    }
  });

  it('밀도가 높은 곳의 교차점 간격 오차가 예전(맵 왼쪽·위쪽 끝 기준)보다 나쁘지 않다', () => {
    const report: string[] = [];
    for (const id of [6, 15]) {
      const base = level(id);
      const old = spaceGrid(base, GRID_STEP);
      const eOld = crossingSpacings(base, old.u!, old.v!, 0, 0, 1.3).map((v) => Math.abs(v - 1)).sort((a, b) => a - b);
      const eNew: number[] = [];
      for (const s of heroSpots(id, 3)) {
        const g = heroGrid(s);
        eNew.push(...crossingSpacings(s, g.u!, g.v!, s.hero.x, s.hero.y, 1.3).map((v) => Math.abs(v - 1)));
      }
      eNew.sort((a, b) => a - b);
      expect(eOld.length).toBeGreaterThan(20);
      expect(eNew.length).toBeGreaterThan(20);
      report.push(`L${id} 교차점 간격 오차 |d − 1| (S ≥ 1.3): 예전 중앙 ${quantile(eOld, 0.5).toFixed(4)} / 90% ${quantile(eOld, 0.9).toFixed(4)} / 최대 ${eOld[eOld.length - 1].toFixed(3)} (n=${eOld.length}), 주인공 기준 중앙 ${quantile(eNew, 0.5).toFixed(4)} / 90% ${quantile(eNew, 0.9).toFixed(4)} / 최대 ${eNew[eNew.length - 1].toFixed(3)} (n=${eNew.length})`);
      expect(quantile(eNew, 0.5)).toBeLessThanOrEqual(quantile(eOld, 0.5) + 0.005);
      expect(quantile(eNew, 0.9)).toBeLessThanOrEqual(quantile(eOld, 0.9) + 0.01);
    }
    if (REPORT) console.log(report.join('\n'));
  });

  it('선이 꺾이는 곳: 주인공 가까이에는 없고(밀도 높은 곳의 건너편으로 밀려난다), 전체로는 여전히 드물다', () => {
    const report: string[] = [];
    for (const id of CURVED) {
      const base = level(id);
      const old = spaceGrid(base, HERO_GRID_STEP);
      const kOld = (kinks(base, old.u!).part + kinks(base, old.v!).part) / 2;
      const spots = heroSpots(id, 5);
      const each: number[] = [], nearNew: number[] = [], nearOld: number[] = [];
      const oldAt = [...kinks(base, old.u!).at, ...kinks(base, old.v!).at];
      for (const s of spots) {
        const g = heroGrid(s);
        const ku = kinks(s, g.u!), kv = kinks(s, g.v!);
        each.push((ku.part + kv.part) / 2);
        const dist = (p: [number, number]) => Math.hypot(p[0] - s.hero.x, p[1] - s.hero.y);
        nearNew.push(Math.min(Infinity, ...[...ku.at, ...kv.at].map(dist)));
        nearOld.push(Math.min(Infinity, ...oldAt.map(dist)));
      }
      const kNew = each.reduce((a, b) => a + b, 0) / each.length;
      report.push(`L${id} 꺾이는 칸의 비율: 예전 ${(kOld * 100).toFixed(2)}%, 주인공 기준 평균 ${(kNew * 100).toFixed(2)}% (자리별 ${each.map((v) => (v * 100).toFixed(2)).join(', ')}) / 주인공에서 가장 가까운 꺾임까지: 예전 ${nearOld.map((v) => v.toFixed(1)).join(', ')} → 주인공 기준 ${nearNew.map((v) => v.toFixed(1)).join(', ')}`);
      expect(kNew).toBeLessThan(0.02); // 열린 맵: 빽빽한 곳을 맵 밖으로 돌아가는 경로가 생겨 꺾임이 조금 늘었다 (가장 큰 레벨 14 에서 1.5%)
      for (const d of nearNew) expect(d).toBeGreaterThan(2); // 주인공 둘레 2타일 안에는 꺾이는 선이 없다
    }
    if (REPORT) console.log(report.join('\n'));
  });

  it('좌우 대칭: 블랙홀과 같은 세로줄에 선 주인공에게는 격자가 좌우 대칭이다 (예전에는 왼쪽 끝 기준이라 비대칭)', () => {
    const s = level(15);
    const hole = s.level.masses![0];
    [s.hero.x, s.hero.y] = [hole.pos[0], hole.pos[1] - 5];
    const g = heroGrid(s), old = spaceGrid(s, HERO_GRID_STEP);
    let worstNew = 0, worstOld = 0;
    for (let y = 2; y < s.height - 1; y += 0.75) for (const d of [1, 2.5, 4, 6, 8]) {
      const r = sampleField(g.u!, hole.pos[0] + d, y) - s.hero.x, l = s.hero.x - sampleField(g.u!, hole.pos[0] - d, y);
      worstNew = Math.max(worstNew, Math.abs(r - l));
      // 예전: 블랙홀의 세로줄에서 잰 좌우의 거리 차
      const mid = sampleField(old.u!, hole.pos[0], y);
      worstOld = Math.max(worstOld, Math.abs((sampleField(old.u!, hole.pos[0] + d, y) - mid) - (mid - sampleField(old.u!, hole.pos[0] - d, y))));
    }
    expect(worstNew).toBeLessThan(0.05);
    expect(worstOld).toBeGreaterThan(0.5);
    if (REPORT) console.log(`L15 좌우 차의 최댓값: 예전 ${worstOld.toFixed(3)}, 주인공 기준 ${worstNew.toFixed(3)}`);
  });
});

describe('필요할 때만 다시 푼다', () => {
  it('주인공이 서 있으면 다시 풀지 않는다, 움직이면 푼다', () => {
    const s = level(15);
    const solver = new HeroGridSolver();
    const g0 = solver.get(s);
    for (let k = 0; k < 30; k++) {
      step(s, { dx: 0, dy: 0 });
      expect(solver.get(s)).toBe(g0);
    }
    expect(solver.solves).toBe(1);
    expect(solver.fieldBuilds).toBe(1);
    for (let k = 0; k < 10; k++) {
      step(s, { dx: 1, dy: 0 });
      solver.get(s);
    }
    expect(solver.solves).toBe(11);
    expect(solver.fieldBuilds).toBe(1); // 장은 그대로: 느림은 다시 구하지 않는다
  });

  it('장이 바뀌면 갱신된다 (레벨 14: ×2 → ×½). 주인공은 제자리여도 다시 푼다', () => {
    const s = level(14);
    const solver = new HeroGridSolver();
    const span = () => {
      const g = solver.get(s);
      return sampleField(g.u!, 16, 3.5) - sampleField(g.u!, 7, 3.5);
    };
    const dense = span();
    expect(solver.solves).toBe(1);
    s.spaceSrc[0].cur = -1;
    const sparse = span();
    expect(solver.solves).toBe(2);
    expect(solver.fieldBuilds).toBe(2);
    expect(dense).toBeGreaterThan(15); // 9타일 × 2 에 조금 못 미친다: 맵 밖(열린 곳)의 덜 빽빽한 곳으로 돌아가는 길이 더 짧다
    expect(sparse).toBeLessThan(5); // 9타일 × ½
  });

  it('풀이 범위(보이지 않는 경계 안쪽)가 큰 레벨은 간격을 넓혀 푼다: 칸 수가 상한을 넘지 않고, 결과는 촘촘하게 푼 것과 거의 같다', () => {
    const steps: Record<number, number> = {};
    for (const id of CURVED) {
      const s = level(id), b = s.bounds;
      const solver = new HeroGridSolver();
      const g = solver.get(s);
      steps[id] = solver.step;
      expect(solver.step).toBe(heroGridStep(b));
      expect(g.u!.step).toBe(solver.step);
      expect(((b.x1 - b.x0) * (b.y1 - b.y0)) / solver.step ** 2).toBeLessThanOrEqual(HERO_GRID_CELLS);
    }
    expect(steps[15]).toBe(HERO_GRID_STEP); // 주인공을 따라가는(크게 보이는) 블랙홀 레벨은 촘촘한 그대로
    expect(steps[12]).toBe(HERO_GRID_STEP * 2); // 맵이 넓어 화면에 작게 나오는 레벨
    const s = level(12);
    const solver = new HeroGridSolver();
    solver.get(s);
    const g = solver.get(s), ref = heroGrid(s); // 두 번째 호출: 끝까지 푼 것
    let worst = 0;
    for (let y = 0.5; y < s.height; y += 0.5) for (let x = 0.5; x < s.width; x += 0.5) {
      worst = Math.max(worst, Math.abs(sampleField(g.u!, x, y) - sampleField(ref.u!, x, y)), Math.abs(sampleField(g.v!, x, y) - sampleField(ref.v!, x, y)));
    }
    expect(worst).toBeLessThan(0.15); // 격자선 간격(1)의 15% 안쪽: 화면에서 두 픽셀 남짓
    expect(new HeroGridSolver(HERO_GRID_STEP).get(s).u!.step).toBe(HERO_GRID_STEP); // 간격을 정해 주면 그대로 쓴다
  });

  it('장이 바뀌는 도중에도 스텝마다 따라간다 (원천 세기가 조금만 달라져도 다시 푼다)', () => {
    const s = level(14);
    const solver = new HeroGridSolver();
    const at = () => sampleField(solver.get(s).u!, 16, 3.5);
    let prev = at(), changes = 0;
    const from = s.spaceSrc[0].cur;
    for (let k = 1; k <= 10; k++) {
      s.spaceSrc[0].cur = from + (-1 - from) * (k / 10);
      const now = at();
      if (Math.abs(now - prev) > 1e-3) changes++;
      prev = now;
    }
    expect(changes).toBe(10);
    expect(solver.fieldBuilds).toBe(11);
  });

  it('다른 레벨로 넘어가면 새로 푼다 (크기가 달라도 안전)', () => {
    const solver = new HeroGridSolver();
    const a = solver.get(level(15)), b = solver.get(level(6));
    expect(b.u!.nx).not.toBe(a.u!.nx);
    expect(b.u!.data.length).toBe(b.u!.nx * b.u!.ny);
  });
});

describe('하늘과 렌더러', () => {
  it('배경의 하늘도 같은 주인공 기준 좌표를 쓴다: 화면 픽셀의 좌표가 주인공 기준 격자와 같고, 주인공이 움직이면 함께 바뀐다', () => {
    const [a, , b] = heroSpots(15, 3);
    const w = 48, h = 27, cam = { cx: a.width / 2, cy: a.height / 2, scale: 1.4 };
    const uvA = new Float32Array(w * h * 2), uvB = new Float32Array(w * h * 2);
    const ga = heroGrid(a);
    screenCoords(ga, cam, w, h, uvA);
    screenCoords(heroGrid(b), cam, w, h, uvB);
    let diff = 0;
    for (let k = 0; k < uvA.length; k++) if (Math.abs(uvA[k] - uvB[k]) > 0.05) diff++;
    expect(diff / uvA.length).toBeGreaterThan(0.2);
    const px = 20, py = 13;
    const wx = (px + 0.5 - w / 2) / cam.scale + cam.cx, wy = (py + 0.5 - h / 2) / cam.scale + cam.cy;
    const [u, v] = coordsAt(ga, wx, wy);
    expect(uvA[(py * w + px) * 2]).toBeCloseTo(u, 3);
    expect(uvA[(py * w + px) * 2 + 1]).toBeCloseTo(v, 3);
  });

  it('렌더러: 격자는 주인공 기준 풀이기에서 얻고, 격자와 하늘이 그 한 벌의 좌표를 쓴다', () => {
    const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(src).toMatch(/new HeroGridSolver\(\)/);
    expect(src).toMatch(/this\.grid = this\.solver\.get\(state\)/);
    expect(src).not.toMatch(/spaceGrid\(/);
    expect(src.match(/screenCoords\(/g)!.length).toBe(1);
    const grid = readFileSync(new URL('../src/render/grid.ts', import.meta.url), 'utf8');
    expect(grid).toMatch(/state\.hero\.x, state\.hero\.y/);
  });
});
