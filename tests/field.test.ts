// 장의 정의: 중심 영역에서는 세기 그대로, 감쇠 거리에 걸쳐 smoothstep 으로 기본값 1로 돌아온다.
import { describe, expect, it } from 'vitest';
import { DT, HERO_INERTIA, HERO_SPEED } from '../src/sim/constants';
import { spaceAt, timeAt } from '../src/sim/field';
import { createState, step } from '../src/sim/sim';
import { roomLevel } from './helpers';

describe('원천의 모양', () => {
  it('원: 반지름 안은 세기 그대로, 감쇠 거리 끝에서 1, 중간은 smoothstep', () => {
    const s = createState(roomLevel(30, 30, { time: [{ shape: 'circle', pos: [15, 15], size: 2, strength: 4, falloff: 4 }] }));
    expect(timeAt(s, 15, 15)).toBe(4);
    expect(timeAt(s, 16.9, 15)).toBe(4);
    expect(timeAt(s, 15, 17)).toBeCloseTo(4, 9);
    expect(timeAt(s, 19, 15)).toBeCloseTo(2, 9); // 감쇠 절반 지점: smoothstep(0.5) = 0.5 → log2 값이 절반
    expect(timeAt(s, 18, 15)).toBeCloseTo(Math.pow(4, 1 - (0.25 * 0.25 * (3 - 0.5))), 9);
    expect(timeAt(s, 21, 15)).toBe(1);
    expect(timeAt(s, 28, 3)).toBe(1);
  });

  it('사각형: 안은 세기 그대로, 변과 모서리에서 같은 방식으로 감쇠', () => {
    const s = createState(roomLevel(30, 30, { space: [{ shape: 'rect', pos: [15, 15], size: [6, 2], strength: 0.5, falloff: 2 }] }));
    expect(spaceAt(s, 12.1, 14.1)).toBe(0.5);
    expect(spaceAt(s, 17.9, 15.9)).toBe(0.5);
    expect(spaceAt(s, 19, 15)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(spaceAt(s, 15, 17)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(spaceAt(s, 20, 15)).toBe(1);
    // 모서리에서는 모서리까지의 거리로
    const d = Math.SQRT1_2;
    expect(spaceAt(s, 18 + d, 16 + d)).toBeCloseTo(Math.SQRT1_2, 9);
    expect(timeAt(s, 15, 15)).toBe(1); // 시간 원천과 공간 원천은 독립
  });
});

describe('이동', () => {
  it('8방향 모두 같은 속도(5타일/초)에 이른다. 약간의 관성이 있어 빨라지고 멈추는 데 조금 걸린다', () => {
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      if (!dx && !dy) continue;
      const s = createState(roomLevel(20, 20, { entities: [{ type: 'player', x: 10, y: 10 }] }));
      step(s, { dx, dy });
      const first = Math.hypot(s.hero.x - 10, s.hero.y - 10);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThan(HERO_SPEED * DT * 0.3);
      for (let i = 0; i < 40; i++) step(s, { dx, dy });
      expect(Math.hypot(s.hero.vx, s.hero.vy)).toBeCloseTo(HERO_SPEED, 9);
      const [x, y] = [s.hero.x, s.hero.y];
      for (let i = 0; i < 40; i++) step(s, { dx: 0, dy: 0 });
      const glide = Math.hypot(s.hero.x - x, s.hero.y - y); // 키를 떼면 몸 반 개쯤 미끄러지다 멈춘다
      expect(glide).toBeGreaterThan(HERO_SPEED * HERO_INERTIA * 0.8);
      expect(glide).toBeLessThan(HERO_SPEED * HERO_INERTIA);
      expect([s.hero.vx, s.hero.vy].map(Math.abs)).toEqual([0, 0]);
    }
  });

  it('벽에 비스듬히 부딪히면 벽을 따라 미끄러진다', () => {
    const s = createState(roomLevel(20, 8, { entities: [{ type: 'player', x: 5, y: 1.5 }] }));
    for (let i = 0; i < 60; i++) step(s, { dx: 1, dy: -1 });
    expect(s.hero.y).toBeCloseTo(1.4, 3);
    expect(s.hero.x).toBeGreaterThan(8);
  });
});
