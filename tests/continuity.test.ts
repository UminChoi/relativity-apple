// 장의 연속성: 모든 레벨에서 가까운 두 점의 T와 S가 갑자기 달라지는 곳이 없는지.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { MIN_FALLOFF } from '../src/sim/constants';
import { fieldBounds, spaceAt, timeAt } from '../src/sim/field';
import { createState } from '../src/sim/sim';
import type { State } from '../src/sim/types';

/** 0.1타일 떨어진 두 점 사이에 허용하는 최대 배율 변화 (log2). 12%쯤. */
const MAX_JUMP = 0.17;
/** 블랙홀 레벨: 지평선 근처는 가파르다. 0.1타일에 2배 미만이면서, 간격을 반으로 줄이면 변화도 반으로 줄어야 한다(끊긴 곳이 없다). */
const MAX_JUMP_HOLE = 1;

function maxJump(s: State, f: (s: State, x: number, y: number) => number, lo: number, hi: number, STEP = 0.1): number {
  let worst = 0;
  const nx = Math.round((s.width + 4) / STEP), ny = Math.round((s.height + 4) / STEP);
  let prevRow: number[] = [];
  for (let j = 0; j <= ny; j++) {
    const row: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const v = f(s, -2 + i * STEP, -2 + j * STEP);
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(hi);
      const l = Math.log2(v);
      row.push(l);
      if (i > 0) worst = Math.max(worst, Math.abs(l - row[i - 1]));
      if (j > 0) worst = Math.max(worst, Math.abs(l - prevRow[i]));
    }
    prevRow = row;
  }
  return worst;
}

/** 스위치가 만들 수 있는 모든 세기 조합 (켜짐/꺼짐) */
function switchVariants(s: State): State[] {
  const out: State[] = [s];
  const n = s.switches.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const v = createState(s.level);
    s.switches.forEach((sw, k) => {
      if (!(mask & (1 << k))) return;
      for (const t of sw.targets) {
        const src = (t.field === 'time' ? v.timeSrc : v.spaceSrc)[t.source];
        src.cur = src.from = src.to = Math.log2(t.value);
      }
    });
    out.push(v);
  }
  return out;
}

describe('장의 연속성', () => {
  for (const level of LEVELS) {
    it(`레벨 ${level.id}: T와 S에 갑자기 달라지는 곳이 없다`, () => {
      for (const src of [...level.time, ...level.space]) expect(src.falloff).toBeGreaterThanOrEqual(MIN_FALLOFF);
      for (const s of switchVariants(createState(level))) {
        const b = fieldBounds(level);
        const jt = maxJump(s, timeAt, b.tMin, b.tMax), js = maxJump(s, spaceAt, b.sMin, b.sMax);
        if (!level.holes?.length) {
          expect([b.tMin, b.tMax, b.sMin, b.sMax]).toEqual([0.25, 4, 0.5, 2]);
          expect(jt).toBeLessThan(MAX_JUMP);
          expect(js).toBeLessThan(MAX_JUMP);
        } else {
          expect(jt).toBeLessThan(MAX_JUMP_HOLE);
          expect(js).toBeLessThan(MAX_JUMP_HOLE);
          expect(maxJump(s, timeAt, b.tMin, b.tMax, 0.05)).toBeLessThan(jt * 0.6);
          expect(maxJump(s, spaceAt, b.sMin, b.sMax, 0.05)).toBeLessThan(js * 0.6);
        }
      }
    }, 60000);
  }

  it('감쇠 거리가 2타일보다 짧은 원천은 거부한다', () => {
    const bad = { ...LEVELS[0], time: [{ shape: 'circle' as const, pos: [3, 3] as [number, number], size: 1, strength: 2, falloff: 1 }] };
    expect(() => createState(bad)).toThrow();
  });
});
