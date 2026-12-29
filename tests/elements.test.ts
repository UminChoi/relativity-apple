// 퍼즐 요소 규칙: 씨앗.
import { describe, expect, it } from 'vitest';
import { createState, step } from '../src/sim/sim';
import type { Input, State } from '../src/sim/types';
import { roomLevel } from './helpers';

const WAIT: Input = { dx: 0, dy: 0 };
const run = (s: State, n: number, i: Input = WAIT) => {
  for (let k = 0; k < n; k++) step(s, i);
  return s;
};

describe('씨앗', () => {
  const mk = () =>
    createState(
      roomLevel(12, 5, {
        entities: [
          { type: 'player', x: 2.5, y: 2.5 },
          { type: 'seed', x: 5.5, y: 2.5, G: 1, R: 2 },
        ],
      }),
    );

  it('씨앗 상태에서는 먹을 수 없고 그냥 지나갈 수 있다', () => {
    const s = run(mk(), 56, { dx: 1, dy: 0 }); // 0.93초 동안 4.3타일: 씨앗을 지나침
    expect(s.hero.x).toBeGreaterThan(6.4);
    expect(s.fruits[0].stage).toBe('seed');
    expect(s.status).toBe('playing');
  });

  it('G초 뒤 사과가 되고 그때부터 R초 뒤 썩어 실패한다', () => {
    const s = mk();
    run(s, 59);
    expect(s.fruits[0].stage).toBe('seed');
    run(s, 2);
    expect(s.fruits[0].stage).toBe('apple');
    expect(s.fruits[0].fresh).toBeGreaterThan(1.95);
    run(s, 110);
    expect(s.status).toBe('playing');
    run(s, 12);
    expect(s.status).toBe('failed');
    expect(s.failReason).toBe('rotten');
  });

  it('자란 사과를 먹으면 클리어된다', () => {
    const s = run(mk(), 70);
    run(s, 40, { dx: 1, dy: 0 });
    expect(s.fruits[0].stage).toBe('eaten');
    expect(s.status).toBe('won');
  });
});
