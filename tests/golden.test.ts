// 내부 계산을 계량 텐서 기반으로 바꾼 뒤에도 기존 레벨의 결과가 유지되는지.
// tests/golden.ts 는 바꾸기 전 규칙(크기 = 기준/S, 속도 = 5/S, 고유시간 = dt·T/T주인공)으로 실행해 기록한 값이다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { GOLDEN_SOLUTIONS, GOLDEN_WRONG } from './golden';
import { runSummary } from './helpers';

/**
 * 기록은 분해(배고픔) 규칙이 생기기 전의 것이므로 분해를 끄고 비교한다:
 * 시간·공간 규칙 자체는 그대로임을 확인한다. 분해를 켠 결과는 tests/hunger.test.ts 가 본다.
 */
const noHunger = (id: number) => {
  const level = LEVELS.find((l) => l.id === id)!;
  return { ...level, hunger: { time: Infinity } };
};

/** 부동소수점 연산 순서만 달라진 정도의 차이 */
const TOL = 1e-9;

function same(now: unknown, was: unknown, path: string) {
  if (typeof was === 'number') expect(Math.abs((now as number) - was), path).toBeLessThan(TOL);
  else if (Array.isArray(was)) {
    expect((now as unknown[]).length, path).toBe(was.length);
    was.forEach((v, i) => same((now as unknown[])[i], v, `${path}[${i}]`));
  } else if (was && typeof was === 'object') {
    for (const [k, v] of Object.entries(was)) same((now as Record<string, unknown>)[k], v, `${path}.${k}`);
  } else expect(now, path).toBe(was);
}

describe('기존 레벨 결과 유지 (텐서 기반 계산)', () => {
  const ids = Object.keys(GOLDEN_SOLUTIONS).map(Number);
  it('레벨 1~14 의 기록이 모두 있다', () => {
    expect(ids).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(GOLDEN_WRONG.length).toBe(22);
  });

  for (const id of ids) {
    it(`레벨 ${id}: 정답 입력열의 결과(스텝 수, 위치, 신선도, 중간 경로)가 기록과 같다`, () => {
      const level = noHunger(id);
      same(runSummary(level, SOLUTIONS[id], 0), (GOLDEN_SOLUTIONS as Record<number, unknown>)[id], `L${id}`);
    });
  }

  for (const g of GOLDEN_WRONG) {
    it(`레벨 ${g.level}: 오답 "${g.name}" 의 결과가 기록과 같다`, () => {
      const level = noHunger(g.level);
      const w = WRONG_PATHS.find((x) => x.level === g.level && x.name === g.name)!;
      const { level: _l, name: _n, ...was } = g;
      // 저장된 오답 입력열은 실패하는 순간까지다. 분해가 생긴 뒤 더 일찍(굶어서) 끝나게 된 것은 기록의 스텝 수까지 기다림으로 잇는다.
      const short = (was as { steps: number }).steps - decodeInputs(w.inputs).length;
      same(runSummary(level, short > 0 ? `${w.inputs} W${short}` : w.inputs, 3600), was, `L${g.level} ${g.name}`);
    });
  }
});
