// 시간 규칙: 주인공과 사과의 위치 조합별 부패 속도 비율이 기획서 표와 일치하는지.
import { describe, expect, it } from 'vitest';
import { DT, T_MAX, T_MIN } from '../src/sim/constants';
import { timeAt } from '../src/sim/field';
import { createState, step } from '../src/sim/sim';
import type { Level, SourceDef } from '../src/sim/types';
import { roomLevel } from './helpers';

const HERO: [number, number] = [3.5, 3.5];
const APPLE: [number, number] = [26.5, 3.5];

function levelWith(heroT: number, appleT: number): Level {
  const time: SourceDef[] = [];
  if (heroT !== 1) time.push({ shape: 'circle', pos: HERO, size: 1, strength: heroT, falloff: 2 });
  if (appleT !== 1) time.push({ shape: 'circle', pos: APPLE, size: 1, strength: appleT, falloff: 2 });
  return roomLevel(30, 7, {
    time,
    entities: [
      { type: 'player', x: HERO[0], y: HERO[1] },
      { type: 'apple', x: APPLE[0], y: APPLE[1], R: 100 },
    ],
  });
}

/** 주인공 시간 1초 동안 사과가 잃은 신선도 = 주인공이 체감하는 부패 속도 배율 */
function decayRate(heroT: number, appleT: number): number {
  const s = createState(levelWith(heroT, appleT));
  expect(timeAt(s, ...HERO)).toBeCloseTo(heroT, 10);
  expect(timeAt(s, ...APPLE)).toBeCloseTo(appleT, 10);
  for (let i = 0; i < 60; i++) step(s, { dx: 0, dy: 0 });
  expect(s.time).toBeCloseTo(1, 10); // 주인공은 항상 dt만큼 진행
  return 100 - s.fruits[0].fresh;
}

describe('시간 규칙', () => {
  it.each([
    [1, 1, 1],
    [1, 2, 2],
    [2, 1, 0.5],
    [0.5, 1, 2],
    [2, 2, 1],
  ])('주인공 T=%f, 사과 T=%f → 부패 속도 %f배', (heroT, appleT, expected) => {
    expect(decayRate(heroT, appleT)).toBeCloseTo(expected, 9);
  });

  it('씨앗·문·순찰 장애물도 각자 위치의 시계를 따른다', () => {
    const lv = roomLevel(30, 7, {
      time: [{ shape: 'circle', pos: APPLE, size: 2, strength: 2, falloff: 2 }],
      entities: [
        { type: 'player', x: HERO[0], y: HERO[1] },
        { type: 'seed', x: APPLE[0], y: APPLE[1], G: 50, R: 50 },
        { type: 'door', x: 26, y: 2, w: 1, h: 1, open: 50, closed: 50 },
        { type: 'patrol', path: [[26.5, 4.5], [26.5, 5.5]], speed: 0.1 },
        { type: 'door', x: 10, y: 3, w: 1, h: 1, open: 50, closed: 50 },
      ],
    });
    const s = createState(lv);
    for (let i = 0; i < 60; i++) step(s, { dx: 0, dy: 0 });
    expect(50 - s.fruits[0].growLeft).toBeCloseTo(2, 9);
    expect(s.doors[0].clock).toBeCloseTo(2, 9);
    expect(s.patrols[0].dist).toBeCloseTo(0.2, 9);
    expect(s.doors[1].clock).toBeCloseTo(1, 9);
  });

  it('주인공이 시간이 빠른 쪽으로 갈수록 사과는 점점 천천히 썩는다', () => {
    const s = createState(
      roomLevel(30, 7, {
        time: [{ shape: 'circle', pos: [20.5, 3.5], size: 1, strength: 2, falloff: 6 }],
        entities: [
          { type: 'player', x: 8.5, y: 3.5 },
          { type: 'apple', x: 2.5, y: 3.5, R: 100 },
        ],
      }),
    );
    let prevFresh = s.fruits[0].fresh;
    let prevRate = Infinity;
    for (let i = 0; i < 140; i++) {
      step(s, { dx: 1, dy: 0 });
      const rate = (prevFresh - s.fruits[0].fresh) / DT;
      expect(rate).toBeLessThanOrEqual(prevRate + 1e-12);
      prevRate = rate;
      prevFresh = s.fruits[0].fresh;
    }
    expect(prevRate).toBeCloseTo(0.5, 6);
  });

  it('겹친 원천은 log2 합을 범위로 자른다 (T는 0이 되지 않는다)', () => {
    const src = (strength: number): SourceDef => ({ shape: 'circle', pos: [5, 5], size: 2, strength, falloff: 2 });
    const mk = (list: SourceDef[]) => createState(roomLevel(12, 12, { time: list, entities: [{ type: 'player', x: 2, y: 2 }] }));
    expect(timeAt(mk([src(2), src(1.5)]), 5, 5)).toBeCloseTo(3, 10);
    expect(timeAt(mk([src(4), src(4)]), 5, 5)).toBe(T_MAX);
    expect(timeAt(mk([src(0.25), src(0.25)]), 5, 5)).toBe(T_MIN);
    expect(timeAt(mk([src(2), src(0.5)]), 5, 5)).toBeCloseTo(1, 10);
    expect(timeAt(mk([src(2)]), 11, 11)).toBe(1);
  });

  it('같은 입력열은 항상 같은 결과를 낸다', () => {
    const run = () => {
      const s = createState(levelWith(2, 0.5));
      for (let i = 0; i < 200; i++) step(s, { dx: i % 3 === 0 ? 1 : 0, dy: i % 5 === 0 ? -1 : 1 });
      return JSON.stringify({ h: s.hero, f: s.fruits, t: s.time });
    };
    expect(run()).toBe(run());
  });
});
