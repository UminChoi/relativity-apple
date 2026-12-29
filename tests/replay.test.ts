// 레벨 정답/오답 리플레이: 저장된 입력열(src/levels/solutions.ts)만으로 판정한다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { runInputs } from './helpers';

/** 우주 컨셉으로 다시 만드는 중: 레벨을 더할 때마다 늘린다 */
const EXPECTED_LEVELS = 8;
const MUST_FAIL = [2, 3, 4, 5, 6, 7, 8];

describe('레벨 정답 리플레이', () => {
  it(`레벨이 ${EXPECTED_LEVELS}개 있고 모두 정답이 저장돼 있다`, () => {
    expect(LEVELS.map((l) => l.id)).toEqual(Array.from({ length: EXPECTED_LEVELS }, (_, i) => i + 1));
    for (const l of LEVELS) expect(SOLUTIONS[l.id]).toBeTruthy();
  });

  for (const level of LEVELS) {
    it(`레벨 ${level.id}: 정답 입력열로 클리어된다 (30초 이내, 신선도 20% 이상)`, () => {
      const rle = SOLUTIONS[level.id];
      const s = runInputs(level, rle);
      expect(s.status).toBe('won');
      expect(decodeInputs(rle).length / 60).toBeLessThanOrEqual(30);
      for (const f of s.fruits) expect(f.eatenRatio!).toBeGreaterThanOrEqual(0.2);
    });
  }
});

describe('레벨 오답 리플레이', () => {
  it(`레벨 ${MUST_FAIL.join(', ')} 에 의도된 틀린 경로가 저장돼 있다`, () => {
    for (const id of MUST_FAIL) expect(WRONG_PATHS.some((w) => w.level === id)).toBe(true);
  });

  for (const w of WRONG_PATHS) {
    it(`레벨 ${w.level}: 틀린 경로 "${w.name}" 로는 실패한다`, () => {
      const level = LEVELS.find((l) => l.id === w.level)!;
      // 입력이 끝난 뒤에도 60초를 더 기다려 본다
      const s = runInputs(level, w.inputs, 3600);
      expect(s.status).toBe('failed');
    });
  }
});
