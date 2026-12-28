// 퍼즐 요소 규칙: 씨앗, 주기 문, 순찰 장애물.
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
    const s = run(mk(), 50, { dx: 1, dy: 0 }); // 0.83초 동안 4.2타일: 씨앗을 지나침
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

describe('주기 문', () => {
  const mk = (heroX: number) =>
    createState({
      id: 99,
      name: 'door',
      map: ['#########', '#.......#', '#########'],
      time: [],
      space: [],
      entities: [
        { type: 'player', x: heroX, y: 1.5 },
        { type: 'door', x: 4, y: 1, w: 1, h: 1, open: 1, closed: 1 },
        { type: 'apple', x: 7.5, y: 1.5, R: 100 },
      ],
    });

  it('열림 a초, 닫힘 b초를 반복하고 닫혀 있으면 벽이다', () => {
    const s = mk(1.5);
    expect(s.doors[0].isOpen).toBe(true);
    run(s, 62);
    expect(s.doors[0].isOpen).toBe(false);
    run(s, 50, { dx: 1, dy: 0 }); // 닫힌 문에 막힘
    expect(s.hero.x).toBeLessThanOrEqual(3.6 + 1e-6);
    run(s, 20, { dx: 1, dy: 0 }); // 다시 열리면 통과
    expect(s.doors[0].isOpen).toBe(true);
    expect(s.hero.x).toBeGreaterThan(3.7);
  });

  it('문 위에 무언가 있으면 닫히지 않고 기다렸다가, 비는 즉시 닫힌다. 주기 시계는 계속 흐른다', () => {
    const s = mk(4.5);
    run(s, 90); // 일정상 닫힘 구간이지만 주인공이 위에 있음
    expect(s.doors[0].isOpen).toBe(true);
    expect(s.doors[0].holding).toBe(true);
    expect(s.doors[0].clock).toBeCloseTo(1.5, 9);
    run(s, 12, { dx: 1, dy: 0 }); // 1타일 이동해 문에서 벗어남 (아직 닫힘 구간)
    expect(s.doors[0].isOpen).toBe(false);
    run(s, 20);
    expect(s.doors[0].isOpen).toBe(true); // 주기는 밀리지 않았다
  });
});

describe('순찰 장애물', () => {
  const mk = () =>
    createState(
      roomLevel(12, 7, {
        entities: [
          { type: 'player', x: 2.5, y: 3.5 },
          { type: 'patrol', path: [[6.5, 1.5], [6.5, 5.5]], speed: 2 },
          { type: 'apple', x: 10.5, y: 3.5, R: 100 },
        ],
      }),
    );

  it('정해진 경로를 왕복한다', () => {
    const s = run(mk(), 120);
    expect(s.patrols[0].y).toBeCloseTo(5.5, 6);
    run(s, 120);
    expect(s.patrols[0].y).toBeCloseTo(1.5, 6);
    expect(s.patrols[0].x).toBe(6.5);
  });

  it('닿으면 실패한다', () => {
    const s = mk();
    run(s, 30); // 장애물이 y=2.5 로 내려오는 중
    run(s, 60, { dx: 1, dy: 0 });
    expect(s.status).toBe('failed');
    expect(s.failReason).toBe('patrol');
  });
});
