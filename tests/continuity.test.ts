// 장의 연속성: 모든 레벨에서 가까운 두 점의 T와 S가 갑자기 달라지는 곳이 없는지.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { spaceAt, timeAt } from '../src/sim/field';
import { createState } from '../src/sim/sim';
import { FIELDS } from './fixtures/fields';
import { GALLERY } from './fixtures/space';
import type { State } from '../src/sim/types';

/** 0.1타일에 2배 미만이면서, 간격을 반으로 줄이면 변화도 반으로 줄어야 한다 (끊긴 곳이 없다) */
const MAX_JUMP = 1;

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

describe('장의 연속성', () => {
  for (const level of [...LEVELS, ...FIELDS, GALLERY]) {
    it(`${level.id} ${level.name}: T와 S에 갑자기 달라지는 곳이 없다`, () => {
      const s = createState(level);
      for (const f of [timeAt, spaceAt]) {
        const j = maxJump(s, f, 2 ** -5, 4);
        expect(j).toBeLessThan(MAX_JUMP);
        if (j > 0.05) expect(maxJump(s, f, 2 ** -5, 4, 0.05)).toBeLessThan(j * 0.65);
      }
    }, 60000);
  }

  it('감쇠 거리가 2타일보다 짧은 원천은 거부한다', () => {
    const bad = { ...LEVELS[0], time: [{ shape: 'circle' as const, pos: [3, 3] as [number, number], size: 1, strength: 2, falloff: 1 }] };
    expect(() => createState(bad)).toThrow();
  });
});
