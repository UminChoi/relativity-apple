// 공간장의 격자: 격자선은 기준선(맵의 왼쪽 끝·위쪽 끝)에서의 고유 거리가 정수인 곳이다.
// 실제 계량(metric.ts)으로 잰 값과 일치하는지 수치로 확인한다. 증폭·장식 계수는 없다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { distanceField, GRID_SPACING, GRID_STEP, gridCell, gridCoords, gridKey, sampleField, spaceGrid, spaceIsFlat, type DistanceField } from '../src/render/grid';
import { spaceAt } from '../src/sim/field';
import { metricAt, norm, properLength } from '../src/sim/metric';
import { createState, step } from '../src/sim/sim';
import type { State } from '../src/sim/types';

const level = (id: number) => createState(LEVELS.find((l) => l.id === id)!);
const CURVED = [6, 12, 14, 15];
const grad = (f: DistanceField, x: number, y: number, h = 0.03): [number, number] => [
  (sampleField(f, x + h, y) - sampleField(f, x - h, y)) / (2 * h),
  (sampleField(f, x, y + h) - sampleField(f, x, y - h)) / (2 * h),
];
const quantile = (sorted: number[], p: number) => sorted[Math.floor(p * (sorted.length - 1))];

/**
 * (x, y) 에서 이웃한 격자선(거리 함수가 1 작은 곳)까지, 가장 짧은 길(거리 함수가 가장 빨리 줄어드는 쪽)을 따라가며
 * 계량으로 고유 길이 ∫ √(g_ij dx^i dx^j) 를 잰다. 맵 밖으로 나가면 NaN.
 */
function toPreviousLine(s: State, f: DistanceField, x: number, y: number): number {
  const target = sampleField(f, x, y) - GRID_SPACING;
  if (target < 0.5) return NaN; // 기준선에 너무 가까움
  let len = 0;
  const ds = 0.005;
  for (let k = 0; k < 6000; k++) {
    const [gx, gy] = grad(f, x, y);
    const n = Math.hypot(gx, gy);
    if (!(n > 0)) return NaN;
    const dx = -(gx / n) * ds, dy = -(gy / n) * ds;
    const here = sampleField(f, x, y), next = sampleField(f, x + dx, y + dy);
    const seg = norm(metricAt(s, x + dx / 2, y + dy / 2), dx, dy);
    if (next <= target) return len + seg * ((here - target) / (here - next));
    len += seg;
    x += dx;
    y += dy;
    if (x < 0.2 || y < 0.2 || x > s.width - 0.2 || y > s.height - 0.2) return NaN;
  }
  return NaN;
}

/** 격자 교차점 U = n, V = m 을 찾는다 (가장 가까운 노드에서 시작해 뉴턴법). 없으면 null */
function crossing(s: State, u: DistanceField, v: DistanceField, n: number, m: number): [number, number] | null {
  let best = Infinity, x = 0, y = 0;
  for (let j = 4; j < u.ny - 4; j += 2) for (let i = 4; i < u.nx - 4; i += 2) {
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
    if (x < 0.5 || y < 0.5 || x > s.width - 0.5 || y > s.height - 0.5) return null;
  }
  return Math.abs(sampleField(u, x, y) - n) < 1e-3 && Math.abs(sampleField(v, x, y) - m) < 1e-3 ? [x, y] : null;
}

describe('평탄한 공간: 균등한 정사각 격자', () => {
  it('공간장이 없는 레벨은 U = x, V = y 그대로다 (거리 함수를 풀지 않는다)', () => {
    for (const id of [1, 2, 3, 4, 5, 8, 9, 10, 11, 16, 17]) {
      const s = level(id);
      expect(spaceIsFlat(s)).toBe(true);
      const g = spaceGrid(s);
      expect(g.u).toBeNull();
      expect(g.v).toBeNull();
      expect(gridCoords(g, 3.25, 4.75)).toEqual([3.25, 4.75]);
    }
    for (const id of CURVED) expect(spaceIsFlat(level(id))).toBe(false);
  });

  it('격자선은 타일 경계(정수 좌표)에 놓인다: 칸 번호가 정수 좌표에서 바뀐다', () => {
    expect(GRID_SPACING).toBe(1);
    for (const n of [1, 2, 7, 30]) {
      expect(gridCell(n - 0.01)).toBe(n - 1);
      expect(gridCell(n + 0.01)).toBe(n);
    }
  });

  it('풀어도 같다: 평탄한 계량에서 거리 함수는 좌표와 같다', () => {
    const s = level(1);
    const u = distanceField(s, 'x'), v = distanceField(s, 'y');
    for (const [x, y] of [[0.5, 0.5], [3.3, 4.1], [12.9, 6.6]]) {
      expect(sampleField(u, x, y)).toBeCloseTo(x, 9);
      expect(sampleField(v, x, y)).toBeCloseTo(y, 9);
    }
  });

  it('휘어진 레벨에서도 장이 닿지 않는 곳은 정사각 격자다 (레벨 15: 블랙홀에서 12타일 넘게 떨어진 왼쪽)', () => {
    const s = level(15);
    const g = spaceGrid(s);
    for (const [x, y] of [[2, 3], [5.5, 10], [8, 17]]) {
      expect(spaceAt(s, x, y)).toBe(1);
      const [u, v] = gridCoords(g, x, y);
      expect(u).toBeCloseTo(x, 6);
      expect(Math.abs(v - y)).toBeLessThan(0.02); // 위쪽에서 내려오는 길도 거의 곧다
    }
  });
});

describe('격자의 휘어짐이 실제 S 와 일치한다', () => {
  for (const id of CURVED) {
    const s = level(id);
    const g = spaceGrid(s);

    it(`레벨 ${id}: 거리 함수의 기울기 |∇U| 가 그 자리의 S 다 (격자선의 화면 간격 = 1 / S)`, () => {
      const r: number[] = [];
      for (let y = 1; y < s.height - 1; y += 0.37) for (let x = 1; x < s.width - 1; x += 0.37) {
        for (const f of [g.u!, g.v!]) {
          const [gx, gy] = grad(f, x, y, 0.05);
          r.push(Math.hypot(gx, gy) / spaceAt(s, x, y));
        }
      }
      r.sort((a, b) => a - b);
      expect(Math.abs(quantile(r, 0.5) - 1)).toBeLessThan(0.01);
      expect(quantile(r, 0.05)).toBeGreaterThan(0.95);
      expect(quantile(r, 0.95)).toBeLessThan(1.05);
      // 과장이 없다: 어디서도 실제 밀도보다 촘촘하지 않다 (수치 오차 5% 이내). 더 성긴 곳은 선이 꺾이는 자리뿐이다.
      expect(r[r.length - 1]).toBeLessThan(1.06);
    });

    it(`레벨 ${id}: 이웃한 격자선 사이의 고유 거리는 어디서나 1 이다 (계량으로 길이를 적분)`, () => {
      const r: number[] = [];
      for (let y = 1.3; y < s.height - 0.5; y += 0.61) for (let x = 1.3; x < s.width - 0.5; x += 0.61) {
        for (const f of [g.u!, g.v!]) {
          const d = toPreviousLine(s, f, x, y);
          if (d === d) r.push(d);
        }
      }
      r.sort((a, b) => a - b);
      expect(r.length).toBeGreaterThan(400);
      expect(Math.abs(quantile(r, 0.5) - 1)).toBeLessThan(0.01);
      expect(quantile(r, 0.01)).toBeGreaterThan(0.95);
      // 열린 맵: 빽빽한 곳을 맵 밖으로 돌아가는 최단 경로가 생겨서, 경로가 갈리는 선(꺾임) 위의 표본이 조금 늘었다
      expect(quantile(r, 0.99)).toBeLessThan(1.08);
      expect(r[0]).toBeGreaterThan(0.9);
      expect(r[r.length - 1]).toBeLessThan(1.3);
    });

    it(`레벨 ${id}: 격자 교차점마다, 이웃한 세로선·가로선까지의 고유 거리가 1 로 일정하다`, () => {
      const r: number[] = [];
      let count = 0;
      for (let m = 2; m < s.height * 4; m++) for (let n = 2; n < s.width * 4; n++) {
        if ((n + m * 3) % 4 !== 0) continue; // 네 개에 하나씩
        const p = crossing(s, g.u!, g.v!, n, m);
        if (!p) continue;
        count++;
        for (const f of [g.u!, g.v!]) {
          const d = toPreviousLine(s, f, p[0], p[1]);
          if (d === d) r.push(d);
        }
      }
      r.sort((a, b) => a - b);
      expect(count).toBeGreaterThan(30);
      expect(Math.abs(quantile(r, 0.5) - 1)).toBeLessThan(0.01);
      expect(quantile(r, 0.02)).toBeGreaterThan(0.95);
      expect(quantile(r, 0.98)).toBeLessThan(1.05);
      expect(r[0]).toBeGreaterThan(0.9);
      expect(r[r.length - 1]).toBeLessThan(1.3);
    });

    it(`레벨 ${id}: 거리 함수는 가장 짧은 길의 길이다 — 곧은 길로 잰 고유 길이를 넘지 않는다`, () => {
      for (let y = 0.9; y < s.height; y += 1.3) for (let x = 1.1; x < s.width; x += 1.7) {
        const [u, v] = gridCoords(g, x, y);
        expect(u).toBeLessThanOrEqual(properLength(s, 0, y, x, y) * 1.02 + 0.02);
        expect(v).toBeLessThanOrEqual(properLength(s, x, 0, x, y) * 1.02 + 0.02);
        // 그리고 좌표 거리 × 가장 낮은 밀도보다 짧을 수는 없다
        expect(u).toBeGreaterThanOrEqual(x * 0.5 - 0.02);
      }
    });
  }

  it('레벨 6: 밀도 ×2 인 중심을 지나는 줄에서는 세로선이 두 배로 촘촘하다', () => {
    const s = level(6);
    const g = spaceGrid(s);
    // 중심(10.5, 7.75) 반지름 1.5 안은 S = 2. 중심 줄에서 가로 1타일 사이에 고유 거리 2 → 격자선 2개
    expect(spaceAt(s, 10.5, 7.75)).toBeCloseTo(2, 9);
    const dU = sampleField(g.u!, 11, 7.75) - sampleField(g.u!, 10, 7.75);
    expect(dU).toBeGreaterThan(1.9);
    expect(dU).toBeLessThan(2.05);
    // 장이 닿지 않는 위쪽 줄에서는 1타일에 1개
    expect(sampleField(g.u!, 4, 1.5) - sampleField(g.u!, 3, 1.5)).toBeCloseTo(1, 3);
  });

  it('레벨 15: 블랙홀에 가까울수록 선이 촘촘하다 — 중심을 향한 줄에서 1타일 안의 선 개수가 S 를 따라 늘어난다', () => {
    const s = level(15);
    const g = spaceGrid(s);
    let prev = 0;
    for (const x of [8, 12, 15, 17, 18.5]) {
      const per = sampleField(g.u!, x + 0.5, 10) - sampleField(g.u!, x - 0.5, 10);
      const S = spaceAt(s, x, 10);
      expect(per).toBeGreaterThan(prev);
      expect(Math.abs(per / S - 1)).toBeLessThan(0.06);
      prev = per;
    }
    // 가장 촘촘한 곳도 상한(S = 3.61)을 넘지 않는다
    expect(prev).toBeLessThan(3.61);
  });

  it('레벨 12: 밀도가 낮은 아래쪽 길(×½)에서는 칸이 두 배로 넓다', () => {
    const s = level(12);
    const g = spaceGrid(s);
    expect(spaceAt(s, 20, 9)).toBeCloseTo(0.5, 9);
    const [gx, gy] = grad(g.u!, 20, 9);
    expect(Math.hypot(gx, gy)).toBeGreaterThan(0.47);
    expect(Math.hypot(gx, gy)).toBeLessThan(0.53);
  });

  it('풀이의 격자 간격을 반으로 줄여도 격자선의 위치가 거의 같다 (수렴)', () => {
    const s = level(15);
    const a = distanceField(s, 'x', GRID_STEP), b = distanceField(s, 'x', GRID_STEP / 2);
    let worst = 0;
    for (let y = 1; y < s.height - 1; y += 0.9) for (let x = 1; x < s.width - 1; x += 0.9) {
      if (Math.hypot(x - 21, y - 10) < 1.7) continue; // 지평선 안쪽(검은 원에 가려짐)
      worst = Math.max(worst, Math.abs(sampleField(a, x, y) - sampleField(b, x, y)) / spaceAt(s, x, y));
    }
    expect(worst).toBeLessThan(0.25); // 좌표로 타일의 1/4 이내
  });
});

describe('기준점을 고정하면 격자는 장에만 달려 있다 (주인공 기준의 격자는 herogrid.test.ts)', () => {
  it('기준점이 같으면 주인공이 움직여도 풀이는 그대로다 (풀이는 장과 기준점에만 달려 있다)', () => {
    const s = level(15);
    const before = gridKey(s), g0 = spaceGrid(s);
    for (let k = 0; k < 200; k++) step(s, { dx: 1, dy: 0 });
    expect(s.hero.x).toBeGreaterThan(8);
    expect(gridKey(s)).toBe(before);
    const g1 = spaceGrid(s);
    expect(Array.from(g1.u!.data)).toEqual(Array.from(g0.u!.data));
  });

  it('스위치로 원천 세기가 바뀌면 격자도 바뀐다 (레벨 14: 토글로 ×2 → ×½)', () => {
    const s = level(14);
    const before = gridKey(s);
    const dense = sampleField(spaceGrid(s).u!, 16, 3.5) - sampleField(spaceGrid(s).u!, 7, 3.5);
    s.spaceSrc[0].cur = s.spaceSrc[0].from = s.spaceSrc[0].to = -1;
    expect(gridKey(s)).not.toBe(before);
    const sparse = sampleField(spaceGrid(s).u!, 16, 3.5) - sampleField(spaceGrid(s).u!, 7, 3.5);
    expect(dense).toBeGreaterThan(15); // 9타일 × 2 에 조금 못 미친다: 맵 밖(열린 곳)의 덜 빽빽한 곳으로 돌아가는 길이 더 짧다
    expect(sparse).toBeLessThan(5); // 9타일 × ½
  });
});

describe('렌더러', () => {
  const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const body = src.slice(src.indexOf('private drawGrid('), src.indexOf('private drawSky('));

  it('공간장은 격자 하나로만 그린다: 점 농도, 휘어짐을 키운 격자, 보조 격자선, 밀도 등고선 긋기가 없다', () => {
    expect(src).toMatch(/this\.drawGrid\(cam, strengthAt\(GRID_STRENGTH, e\)\)/);
    expect(src).not.toMatch(/drawDensity|densityLevel|densityDot|drawWarp|warpOffset|lineAlpha|lineOrder|WARP_GAIN/);
    expect(src).not.toMatch(/strokeContours\(cam, sCont/);
    expect(src).toMatch(/labelContours\(cam, sCont/); // 정지 중의 밀도 값은 그대로 적는다
  });

  it('격자는 화면이 아니라 월드 좌표로 계산한다: 픽셀의 월드 좌표에서 격자 좌표를 읽는다 (기준점인 주인공 위치는 풀이기만 안다)', () => {
    // 화면 픽셀마다의 격자 좌표는 카메라로 구한 월드 좌표에서 읽는다 (배경의 하늘과 함께 쓰는 한 벌의 값)
    expect(body).toMatch(/screenCoords\(this\.grid, [^;]*cam, w, h, this\.uv\)/);
    expect(body).toMatch(/gridCell\(uv\[p\]\)/);
    expect(body).not.toMatch(/hero/);
    // 색은 한 가지, 선은 한 종류
    expect(src.match(/GRID_COLOR\[/g)!.length).toBe(3);
  });

  it('겹치는 순서: 공간장(격자) → 시간장(색조 → 등고선) → 벽·균열 → 물체 → 값 표시. 장은 벽과 물체보다 아래', () => {
    const draw = src.slice(src.indexOf('draw(state: State, view: ViewOpts)'));
    const ground = draw.indexOf('this.drawGround('), grid = draw.indexOf('this.drawGrid('), tint = draw.indexOf('this.drawTimeTint('), hero = draw.indexOf('this.drawHero(');
    expect(tint).toBeGreaterThan(grid);
    expect(draw.indexOf('this.strokeContours(cam, tCont')).toBeGreaterThan(tint);
    expect(draw.lastIndexOf('this.strokeContours(cam, tCont')).toBeLessThan(ground);
    expect(hero).toBeGreaterThan(ground);
    expect(draw.indexOf('this.labelContours(cam, tCont')).toBeGreaterThan(hero);
    expect(draw.indexOf('this.drawMouseInfo(')).toBeGreaterThan(hero);
  });
});
