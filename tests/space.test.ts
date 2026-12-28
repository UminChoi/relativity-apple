// 공간 규칙: 크기·속도·카메라, 좁은 틈, 균열, 밀기 판정이 크기별로 맞는지. 스위치 포함.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { followCamera } from '../src/render/camera';
import { DT, HERO_BASE_SIZE, HERO_SPEED, SUPPORT_FRACTION, SWITCH_BLEND_TIME } from '../src/sim/constants';
import { spaceAt, timeAt } from '../src/sim/field';
import { createState, step } from '../src/sim/sim';
import type { EntityDef, Input, Level, SourceDef, State } from '../src/sim/types';
import { boxSizeAt, floorFraction, heroFreeAt, heroSizeAt, rectAt } from '../src/sim/world';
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

describe('균열 (폭 1타일의 허공)', () => {
  const row = '#....' + ' ' + '....#';
  const level = (S: number): Level => ({
    id: 99,
    name: 'crack',
    map: ['#'.repeat(11), row, row, row, row, '#'.repeat(11)],
    time: [],
    space: uniform(S),
    entities: [{ type: 'player', x: 2.5, y: 3 }, { type: 'apple', x: 9.5, y: 1.3, R: 1000 }],
  });
  it.each([
    [1, 0.8, false],
    [0.6, 1.333, false],
    [0.55, 1.455, false],
    [0.53, 1.509, true],
    [0.5, 1.6, true],
  ])('S=%f (크기 %f) → 건넘 %s', (S, size, crosses) => {
    const s = createState(level(S));
    expect(heroSizeAt(s, 2.5, 3)).toBeCloseTo(size, 2);
    for (let i = 0; i < 120; i++) {
      step(s, RIGHT);
      // 어느 순간에도 몸 면적의 1/3 이상이 바닥 위에 있다 (허공으로 떨어지지 않고 막힌다)
      const f = floorFraction(s, rectAt(s.hero.x, s.hero.y, heroSizeAt(s, s.hero.x, s.hero.y)));
      expect(f).toBeGreaterThanOrEqual(SUPPORT_FRACTION - 1e-6);
    }
    expect(s.hero.x > 6.5).toBe(crosses);
    // 건너지 못하면 몸의 2/3까지만 허공 위로 내밀 수 있다 (중심은 가장자리에서 크기/6 이내)
    if (!crosses) expect(s.hero.x).toBeLessThanOrEqual(5 + heroSizeAt(s, s.hero.x, s.hero.y) / 6 + 1e-6);
  });
});

describe('밀기', () => {
  const level = (boxBase: number, extra: EntityDef[] = [], space: SourceDef[] = []): Level =>
    roomLevel(16, 7, {
      space,
      entities: [{ type: 'player', x: 2.5, y: 3.5 }, { type: 'box', x: 5.5, y: 3.5, size: boxBase }, { type: 'apple', x: 14.5, y: 1.5, R: 1000 }, ...extra],
    });

  it.each([
    [0.6, true],
    [0.8, true],
    [0.9, false],
    [1.2, false],
  ])('상자 크기 %f, 주인공 크기 0.8 → 밀림 %s', (base, pushed) => {
    const s = run(createState(level(base)), 60, RIGHT);
    expect(s.boxes[0].x > 5.6).toBe(pushed);
    // 겹치지 않는다
    expect(s.boxes[0].x - s.hero.x).toBeGreaterThanOrEqual((base + 0.8) / 2 - 1e-6);
  });

  it('커져야 큰 상자를 민다: 밀도 낮은 곳에 선 주인공(1.6)은 바깥쪽의 큰 상자를 밀 수 있다', () => {
    // 주인공 쪽만 밀도가 낮다. 상자(기준 1.0)는 감쇠 구간에 있어 주인공보다 작다.
    const sparse: SourceDef[] = [{ shape: 'rect', pos: [2, 3.5], size: [4, 7], strength: 0.5, falloff: 3 }];
    const big = createState(level(1, [], sparse));
    expect(heroSizeAt(big, 2.5, 3.5)).toBeCloseTo(1.6, 6);
    const sizeBefore = boxSizeAt(big, big.boxes[0], 5.5, 3.5);
    expect(sizeBefore).toBeGreaterThan(1);
    run(big, 30, RIGHT);
    expect(big.boxes[0].x).toBeGreaterThan(5.8);
    // 같은 상자를 평소 크기(0.8)로는 밀 수 없다
    const small = run(createState(level(1)), 60, RIGHT);
    expect(small.boxes[0].x).toBe(5.5);
    // 바깥으로 밀려난 상자는 위치의 S에 따라 작아진다
    expect(boxSizeAt(big, big.boxes[0], big.boxes[0].x, 3.5)).toBeLessThan(sizeBefore);
    // 더 밀다 보면 주인공이 상자보다 작아져 더는 밀리지 않는다
    run(big, 300, RIGHT);
    const x = big.boxes[0].x;
    run(big, 60, RIGHT);
    expect(big.boxes[0].x).toBe(x);
    expect(x).toBeLessThan(9);
  });

  it('벽, 허공, 다른 상자 쪽으로는 밀리지 않는다', () => {
    const wall = run(createState(level(0.6)), 300, RIGHT);
    expect(wall.boxes[0].x).toBeCloseTo(15 - 0.3, 3); // 오른쪽 벽에 닿아 멈춤
    expect(wall.hero.x).toBeLessThanOrEqual(15 - 0.6 - 0.4 + 1e-3);

    const two = run(createState(level(0.6, [{ type: 'box', x: 8.5, y: 3.5, size: 0.6 }])), 300, RIGHT);
    expect(two.boxes[1].x).toBe(8.5);
    expect(two.boxes[0].x).toBeCloseTo(8.5 - 0.6, 3);

    const row = '#.......' + ' ' + '......#';
    const voidLv: Level = { ...level(0.6), map: ['#'.repeat(16), row, row, row, row, row, '#'.repeat(16)] };
    const v = run(createState(voidLv), 300, RIGHT);
    expect(v.boxes[0].x).toBeCloseTo(8 - 0.3, 3); // 허공(x=8) 앞에서 멈춤
  });
});

describe('스위치', () => {
  const plateLevel = (kind: 'plate' | 'toggle'): Level =>
    roomLevel(16, 7, {
      time: [{ shape: 'circle', pos: [12.5, 3.5], size: 1, strength: 1, falloff: 2 }],
      entities: [
        { type: 'player', x: 2.5, y: 3.5 },
        { type: kind, x: 5, y: 3, targets: [{ field: 'time', source: 0, value: 4 }] },
        { type: 'apple', x: 14.5, y: 1.5, R: 1000 },
      ],
    });

  it('발판: 올라가 있는 동안만 켜지고, 세기는 0.5초에 걸쳐 부드럽게 바뀐다', () => {
    const s = createState(plateLevel('plate'));
    for (let i = 0; i < 60 && !s.switches[0].on; i++) step(s, RIGHT);
    expect(s.switches[0].on).toBe(true);
    expect(s.hero.x).toBeLessThan(5.1); // 중심이 발판 타일에 들어선 순간 켜진다
    let prev = Math.log2(timeAt(s, 12.5, 3.5));
    const start = s.time;
    let doneAt = -1;
    for (let i = 0; i < 60; i++) {
      step(s, WAIT);
      const v = Math.log2(timeAt(s, 12.5, 3.5));
      expect(v - prev).toBeGreaterThanOrEqual(0);
      expect(v - prev).toBeLessThan(0.12); // 한 스텝에 갑자기 바뀌지 않는다
      if (doneAt < 0 && v === 2) doneAt = s.time - start;
      prev = v;
    }
    expect(doneAt).toBeGreaterThan(SWITCH_BLEND_TIME - 3 * DT);
    expect(doneAt).toBeLessThan(SWITCH_BLEND_TIME + 3 * DT);
    run(s, 12, RIGHT); // 발판에서 내려옴
    expect(s.switches[0].on).toBe(false);
    run(s, 40);
    expect(timeAt(s, 12.5, 3.5)).toBe(1);
  });

  it('발판: 상자가 올라가 있어도 켜진다', () => {
    const lv = plateLevel('plate');
    lv.entities.push({ type: 'box', x: 4, y: 3.5, size: 0.7 });
    const s = createState(lv);
    run(s, 30, RIGHT);
    expect(s.boxes[0].x).toBeGreaterThanOrEqual(5);
    expect(s.boxes[0].x).toBeLessThan(6);
    run(s, 30, { dx: -1, dy: 0 }); // 주인공은 떠나고 상자만 남음
    run(s, 40);
    expect(s.switches[0].on).toBe(true);
    expect(timeAt(s, 12.5, 3.5)).toBe(4);
  });

  it('토글: 밟을 때마다 두 값 사이에서 전환되고, 내려와도 유지된다', () => {
    const s = createState(plateLevel('toggle'));
    run(s, 36, RIGHT);
    run(s, 40);
    expect(timeAt(s, 12.5, 3.5)).toBe(4);
    run(s, 24, RIGHT); // 내려옴
    run(s, 40);
    expect(timeAt(s, 12.5, 3.5)).toBe(4);
    run(s, 24, { dx: -1, dy: 0 }); // 다시 밟음
    run(s, 40);
    expect(timeAt(s, 12.5, 3.5)).toBe(1);
  });

  it('스위치로 장이 바뀌어 벽과 겹치게 되면 가장 가까운 빈 곳으로 밀려난다', () => {
    // 높이 1타일 통로에 선 주인공(0.8)이 토글로 1.6까지 커진다 → 통로 왼쪽의 넓은 방으로 밀려난다
    const lv: Level = {
      id: 99,
      name: 'eject',
      map: ['##########', '#....#####', '#........#', '#....#####', '##########'],
      time: [],
      space: [{ shape: 'rect', pos: [5, 2.5], size: [20, 20], strength: 1, falloff: 2 }],
      entities: [
        { type: 'player', x: 4.2, y: 2.5 },
        { type: 'toggle', x: 5, y: 2, targets: [{ field: 'space', source: 0, value: 0.5 }] },
        { type: 'apple', x: 8.5, y: 2.5, R: 1000 },
      ],
    };
    const s = createState(lv);
    run(s, 12, RIGHT);
    expect(s.switches[0].on).toBe(true);
    for (let i = 0; i < 60; i++) {
      step(s, WAIT);
      expect(heroFreeAt(s, s.hero.x, s.hero.y)).toBe(true);
    }
    expect(heroSizeAt(s, s.hero.x, s.hero.y)).toBeCloseTo(1.6, 6);
    expect(s.hero.x).toBeLessThan(4.3);
  });
});

describe('레벨 6·7의 크기 판정', () => {
  it('레벨 6: 평소 크기로는 틈을 지날 수 없다', () => {
    const lv = LEVELS.find((l) => l.id === 6)!;
    const s = createState({ ...lv, space: [] });
    run(s, 120, { dx: 1, dy: 1 });
    run(s, 300, RIGHT);
    expect(s.hero.x).toBeLessThan(10);
  });

  it('레벨 7: 상자를 밀지 않으면 두 번째 균열을 건널 수 없다', () => {
    const lv = LEVELS.find((l) => l.id === 7)!;
    const s = createState(lv);
    run(s, 50, { dx: 1, dy: -1 }); // 상자를 피해 위쪽으로 (밀도가 낮은 영역 안에서: 더 벗어나면 작아져 첫 균열도 못 건넌다)
    run(s, 230, RIGHT);
    expect(s.hero.x).toBeGreaterThan(15);
    expect(s.hero.x).toBeLessThan(18.5);
    expect(s.switches[0].on).toBe(false);
  });
});
