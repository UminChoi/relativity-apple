// 공간 규칙: 크기·속도·카메라, 좁은 틈의 판정이 크기별로 맞는지.
import { describe, expect, it } from 'vitest';
import { followCamera } from '../src/render/camera';
import { DT, HERO_BASE_SIZE, HERO_SPEED } from '../src/sim/constants';
import { spaceAt } from '../src/sim/field';
import { createState, step } from '../src/sim/sim';
import type { EntityDef, Input, Level, SourceDef, State } from '../src/sim/types';
import { heroSizeAt } from '../src/sim/world';
import { roomLevel } from './helpers';

const RIGHT: Input = { dx: 1, dy: 0 };
const WAIT: Input = { dx: 0, dy: 0 };
const run = (s: State, n: number, i: Input = WAIT) => {
  for (let k = 0; k < n; k++) step(s, i);
  return s;
};
/** 맵 전체를 덮는 균일한 공간 밀도 */
const uniform = (strength: number): SourceDef[] => (strength === 1 ? [] : [{ shape: 'rect', pos: [10, 5], size: [60, 60], strength, falloff: 2 }]);
const far: EntityDef = { type: 'apple', x: 1.5, y: 1.5, R: 1000 };

describe('크기와 속도', () => {
  it.each([0.5, 0.75, 1, 1.5, 2])('S=%f: 월드 크기 0.8/S, 월드 속도 5/S, 화면상 크기와 화면상 속도는 일정', (S) => {
    const s = createState(roomLevel(40, 9, { space: uniform(S), entities: [{ type: 'player', x: 5, y: 4.5 }, { ...far, x: 38.5 }] }));
    expect(spaceAt(s, 5, 4.5)).toBeCloseTo(S, 10);
    expect(heroSizeAt(s, s.hero.x, s.hero.y)).toBeCloseTo(HERO_BASE_SIZE / S, 10);
    const cam0 = followCamera(s, 1280, 720);
    s.hero.vx = HERO_SPEED; // 이미 걷던 중
    run(s, 60, RIGHT);
    expect(s.hero.x - 5).toBeCloseTo(HERO_SPEED / S, 6);
    const cam = followCamera(s, 1280, 720);
    // 화면상 크기(px)와 화면상 속도(px/초)는 S와 무관
    const base = followCamera(createState(roomLevel(40, 9, { entities: [{ type: 'player', x: 5, y: 4.5 }, far] })), 1280, 720).scale;
    expect(heroSizeAt(s, s.hero.x, s.hero.y) * cam.scale).toBeCloseTo(HERO_BASE_SIZE * base, 6);
    expect((s.hero.x - 5) * cam0.scale).toBeCloseTo(HERO_SPEED * base, 4);
  });

  it('밀도가 변하는 곳을 걸으면 크기와 카메라 배율이 끊김 없이 변하고 화면상 크기는 그대로다', () => {
    const s = createState(
      roomLevel(40, 9, {
        space: [{ shape: 'circle', pos: [20, 4.5], size: 2, strength: 2, falloff: 6 }],
        entities: [{ type: 'player', x: 5, y: 4.5 }, { ...far, x: 38.5 }],
      }),
    );
    const screen0 = heroSizeAt(s, 5, 4.5) * followCamera(s, 1280, 720).scale;
    let prev = heroSizeAt(s, s.hero.x, s.hero.y);
    let min = prev;
    for (let i = 0; i < 400; i++) {
      step(s, RIGHT);
      const size = heroSizeAt(s, s.hero.x, s.hero.y);
      expect(Math.abs(size - prev)).toBeLessThan(0.02);
      expect(size * followCamera(s, 1280, 720).scale).toBeCloseTo(screen0, 6);
      min = Math.min(min, size);
      prev = size;
    }
    expect(min).toBeCloseTo(0.4, 6);
  });
});

describe('좁은 틈 (폭 0.5타일)', () => {
  const level = (S: number): Level => ({
    id: 99,
    name: 'gap',
    map: ['#########', '#...#...#', '#...T...#', '#########'],
    time: [],
    space: uniform(S),
    entities: [{ type: 'player', x: 2.5, y: 2.5 }, { type: 'apple', x: 7.5, y: 1.5, R: 1000 }],
  });
  it.each([
    [1, 0.8, false],
    [1.5, 0.533, false],
    [1.58, 0.506, false],
    [1.62, 0.494, true],
    [2, 0.4, true],
  ])('S=%f (크기 %f) → 통과 %s', (S, size, passes) => {
    const s = createState(level(S));
    expect(heroSizeAt(s, 2.5, 2.5)).toBeCloseTo(size, 2);
    // 아래 벽을 따라 미끄러지며 틈으로 들어가 본다
    run(s, 60, { dx: 1, dy: 1 });
    run(s, 240, RIGHT);
    expect(s.hero.x > 5.5).toBe(passes);
    if (!passes) expect(s.hero.x).toBeLessThan(4);
  });
});
