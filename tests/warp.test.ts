// 장의 시각화에 쓰는 계산: 공간 계량의 휘어진 격자 (변위와 촘촘해지는 단계).
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { hasSpaceField, lineAlpha, lineOrder, sigmaAt, WARP_MAX, warpOffset } from '../src/render/warp';
import { spaceAt, spaceLog2At } from '../src/sim/field';
import { createState } from '../src/sim/sim';
import { roomLevel } from './helpers';

const dense = createState(roomLevel(30, 30, { space: [{ shape: 'circle', pos: [15, 15], size: 2, strength: 2, falloff: 4 }] }));
const sparse = createState(roomLevel(30, 30, { space: [{ shape: 'circle', pos: [15, 15], size: 2, strength: 0.5, falloff: 4 }] }));
const hole = createState(LEVELS.find((l) => l.id === 15)!);

describe('휘어진 격자의 변위', () => {
  it('σ = ¼ ln det g = ln S', () => {
    for (const [x, y] of [[15, 15], [18.5, 15], [3, 3], [17, 19]]) expect(sigmaAt(dense, x, y)).toBeCloseTo(Math.log(spaceAt(dense, x, y)), 12);
  });

  it('밀도가 일정한 곳(평평한 곳, 중심 영역 안)에서는 격자가 휘지 않는다', () => {
    expect(warpOffset(dense, 3, 3)).toEqual([0, 0]);
    expect(warpOffset(dense, 15.5, 14.6)).toEqual([0, 0]);
    expect(warpOffset(createState(LEVELS[0]), 5, 4)).toEqual([0, 0]);
  });

  it('밀도가 높은 쪽으로 끌려간다 (낮은 쪽에서는 밀려난다): 변위는 ∇σ 방향', () => {
    for (const ang of [0, 1, 2.5, 4, 5.5]) {
      const x = 15 + 4 * Math.cos(ang), y = 15 + 4 * Math.sin(ang);
      const [dx, dy] = warpOffset(dense, x, y);
      // 중심을 향한다
      expect(dx * (15 - x) + dy * (15 - y)).toBeGreaterThan(0);
      expect(Math.abs(dx * (15 - y) - dy * (15 - x))).toBeLessThan(1e-3);
      const [ox, oy] = warpOffset(sparse, x, y);
      expect(ox * (15 - x) + oy * (15 - y)).toBeLessThan(0);
      // 실제로 그 방향으로 가면 밀도가 커진다
      expect(spaceAt(dense, x + dx, y + dy)).toBeGreaterThan(spaceAt(dense, x, y));
    }
  });

  it('변위는 상한을 넘지 않고 위치에 따라 끊김 없이 변한다 (블랙홀 포함)', () => {
    // 블랙홀은 원반 그림에 가려지지 않는 곳(ρ ≥ 2.4)을 지나는 줄에서 잰다. 그 안쪽 상한 경계(ρ = 1.67)에서는 기울기가 꺾인다.
    for (const [s, y] of [[dense, 9.9], [sparse, 9.9], [hole, 7.6]] as const) {
      let prev = warpOffset(s, 0.5, y);
      for (let x = 0.5; x < 29.5; x += 0.02) {
        const d = warpOffset(s, x, y);
        expect(Math.hypot(d[0], d[1])).toBeLessThan(WARP_MAX);
        expect(Math.hypot(d[0] - prev[0], d[1] - prev[1])).toBeLessThan(0.05);
        prev = d;
      }
    }
  });

  it('블랙홀: 격자가 중심 쪽으로 끌려가고, 가까울수록 더 많이 끌려간다', () => {
    const [cx, cy] = hole.level.holes![0].pos;
    let prev = 0;
    for (const rho of [6, 5, 3.5, 2.5, 2]) { // 식 그대로인 구간(ρ ≤ 6)
      const [dx, dy] = warpOffset(hole, cx - rho, cy);
      expect(dx).toBeGreaterThan(0);
      expect(Math.abs(dy)).toBeLessThan(1e-9);
      expect(dx).toBeGreaterThan(prev);
      prev = dx;
    }
    expect(prev).toBeGreaterThan(0.15);
  });
});

describe('촘촘해지는 격자', () => {
  it('선의 단계: 2타일 간격(−1), 1타일(0), ½타일(1), ¼타일(2)', () => {
    expect([0, 2, -4].map(lineOrder)).toEqual([-1, -1, -1]);
    expect([1, 3, -1].map(lineOrder)).toEqual([0, 0, 0]);
    expect([0.5, 1.5, -2.5].map(lineOrder)).toEqual([1, 1, 1]);
    expect([0.25, 0.75, 3.25].map(lineOrder)).toEqual([2, 2, 2]);
    expect(lineOrder(0.3)).toBeNull();
  });

  it('평평한 곳(S = 1)에서는 타일 격자 그대로: 1타일 간격까지만 보인다', () => {
    expect([-1, 0, 1, 2].map((o) => lineAlpha(o, 0))).toEqual([1, 1, 0, 0]);
  });

  it('보이는 격자 한 칸의 고유 길이는 어디서나 1 이상 2 미만이다 (주인공은 늘 0.4~0.8칸)', () => {
    for (const S of [0.5, 0.6, 0.99, 1, 1.3, 1.99, 2, 2.9, 3.61]) {
      const l = Math.log2(S);
      // 다 보이는(농도 1) 가장 촘촘한 선의 간격
      const full = [-1, 0, 1, 2].filter((o) => lineAlpha(o, l) >= 1);
      const spacing = Math.pow(2, -Math.max(...full));
      expect(spacing * S).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(spacing * S).toBeLessThan(2);
    }
  });

  it('선은 밀도에 따라 서서히 나타난다 (갑자기 생기지 않는다)', () => {
    for (const o of [0, 1, 2]) {
      let prev = lineAlpha(o, -1.5);
      for (let l = -1.5; l <= 2.2; l += 0.01) {
        const a = lineAlpha(o, l);
        expect(a).toBeGreaterThanOrEqual(prev);
        expect(a - prev).toBeLessThan(0.011);
        prev = a;
      }
    }
    // 밀도 높은 영역 안쪽에는 ½타일 선이 다 보이고, 바깥에는 없다
    expect(lineAlpha(1, spaceLog2At(dense, 15, 15))).toBe(1);
    expect(lineAlpha(1, spaceLog2At(dense, 3, 3))).toBe(0);
  });

  it('공간 계량을 바꾸는 것이 없는 레벨에서는 그리지 않는다', () => {
    expect(hasSpaceField(createState(LEVELS[0]))).toBe(false);
    expect(hasSpaceField(createState(LEVELS[2]))).toBe(false); // 시간 원천만 있는 레벨 3
    expect(hasSpaceField(createState(LEVELS[5]))).toBe(true); // 레벨 6
    expect(hasSpaceField(hole)).toBe(true);
  });
});
