// 분해(배고픔): 몸은 주인공 고유시간에 따라 줄고, 사과를 먹으면 회복되고, 다 분해되면 게임 오버.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { DT, HUNGER_RESTORE, HUNGER_TIME } from '../src/sim/constants';
import { lapseAt } from '../src/sim/metric';
import { createState, hungerRate, starveTime, step } from '../src/sim/sim';
import type { Level, State } from '../src/sim/types';
import { roomLevel, runInputs } from './helpers';

const WAIT = { dx: 0, dy: 0 };
const RIGHT = { dx: 1, dy: 0 };
const run = (s: State, n: number, input = WAIT) => {
  for (let k = 0; k < n && s.status === 'playing'; k++) step(s, input);
  return s;
};
/** 멀리 있는 사과 하나(오래 감)만 있는 빈 방 */
const room = (extra: Partial<Level> = {}): Level =>
  roomLevel(30, 7, { entities: [{ type: 'player', x: 2.5, y: 3.5 }, { type: 'apple', x: 27.5, y: 3.5, R: 1000 }], ...extra });

describe('분해 진행', () => {
  it('온전한 몸(1)으로 시작해 가만히 있어도, 걸어도 같은 빠르기로 줄어든다', () => {
    const a = run(createState(room()), 120);
    const b = run(createState(room()), 120, RIGHT);
    expect(createState(room()).hero.body).toBe(1);
    expect(a.hero.body).toBeCloseTo(1 - 2 / HUNGER_TIME, 9);
    expect(b.hero.body).toBeCloseTo(a.hero.body, 12);
  });

  it('스텝마다 정확히 DT / (분해 시간) 만큼 줄고, 뒤로 가지 않는다', () => {
    const s = createState(room());
    let prev = s.hero.body;
    for (let k = 0; k < 300; k++) {
      step(s, WAIT);
      expect(prev - s.hero.body).toBeCloseTo(DT / HUNGER_TIME, 12);
      prev = s.hero.body;
    }
  });

  it('레벨의 hunger.time 으로 빠르기가 정해진다 (Infinity 면 줄지 않는다)', () => {
    expect(hungerRate(room())).toBeCloseTo(1 / HUNGER_TIME, 12);
    expect(run(createState(room({ hunger: { time: 4 } })), 60).hero.body).toBeCloseTo(0.75, 9);
    expect(run(createState(room({ hunger: { time: Infinity } })), 6000).hero.body).toBe(1);
    expect(createState(room({ hunger: { start: 0.4 } })).hero.body).toBe(0.4);
  });

  it('주인공 고유시간 기준: 시간장 N 이 다른 곳에 있어도 스텝당 분해량은 같다', () => {
    const slow = room({ time: [{ shape: 'rect', pos: [15, 3.5], size: [40, 20], strength: 0.25, falloff: 2 }] });
    const fast = room({ time: [{ shape: 'rect', pos: [15, 3.5], size: [40, 20], strength: 4, falloff: 2 }] });
    const a = run(createState(slow), 180), b = run(createState(fast), 180), c = run(createState(room()), 180);
    expect(lapseAt(a, a.hero.x, a.hero.y)).toBeCloseTo(0.25, 9);
    expect(a.hero.body).toBeCloseTo(c.hero.body, 12);
    expect(b.hero.body).toBeCloseTo(c.hero.body, 12);
  });

  it('그래서 시간이 느린 곳에서는 세상(사과)의 시간에 견주어 덜 배고프다', () => {
    // 같은 "사과 시계 8초"를 기다리는 동안: 느린 곳(N = 0.25)의 주인공은 자기 시간 2초, 보통 곳에서는 8초가 든다
    const mk = (strength: number) =>
      roomLevel(30, 7, {
        time: [{ shape: 'circle', pos: [4.5, 3.5], size: 1.5, strength, falloff: 2 }],
        entities: [{ type: 'player', x: 4.5, y: 3.5 }, { type: 'apple', x: 27.5, y: 3.5, R: 1000 }],
      });
    const until = (s: State) => {
      while (s.fruits[0].R - s.fruits[0].fresh < 8) step(s, WAIT);
      return s;
    };
    const deep = until(createState(mk(0.25))), flat = until(createState(mk(1)));
    expect(deep.time).toBeCloseTo(2, 1);
    expect(flat.time).toBeCloseTo(8, 1);
    expect(1 - deep.hero.body).toBeCloseTo((1 - flat.hero.body) / 4, 2);
  });

  it('starveTime: 지금 몸으로 버틸 수 있는 시간', () => {
    const s = run(createState(room()), 180);
    expect(starveTime(s)).toBeCloseTo(HUNGER_TIME - 3, 9);
  });
});

describe('회복', () => {
  const near = (extra: Partial<Level> = {}): Level =>
    roomLevel(30, 7, {
      entities: [{ type: 'player', x: 2.5, y: 3.5 }, { type: 'apple', x: 8.5, y: 3.5, R: 1000 }, { type: 'apple', x: 27.5, y: 3.5, R: 1000 }],
      ...extra,
    });

  it('사과를 먹으면 몸이 온전해진다 (기본 회복량 1)', () => {
    expect(HUNGER_RESTORE).toBe(1);
    const s = createState(near());
    run(s, 300);
    expect(s.hero.body).toBeCloseTo(1 - 5 / HUNGER_TIME, 9);
    while (s.fruits[0].stage !== 'eaten') step(s, RIGHT);
    expect(s.hero.body).toBe(1);
    step(s, WAIT);
    expect(s.hero.body).toBeLessThan(1); // 먹은 뒤에도 다시 줄기 시작한다
  });

  it('hunger.restore 로 회복량을 줄일 수 있고, 1 을 넘지는 않는다', () => {
    const s = createState(near({ hunger: { restore: 0.3 } }));
    run(s, 360);
    while (s.fruits[0].stage !== 'eaten') step(s, RIGHT);
    const before = 1 - s.time / HUNGER_TIME;
    expect(s.hero.body).toBeCloseTo(before + 0.3, 9);
    const t = createState(near({ hunger: { restore: 0.3 } }));
    while (t.fruits[0].stage !== 'eaten') step(t, RIGHT);
    expect(t.hero.body).toBe(1);
  });
});

describe('임계 게임 오버', () => {
  it('몸이 0 이 되는 스텝에 "굶음"으로 실패한다', () => {
    const s = createState(room({ hunger: { time: 2 } }));
    run(s, 119);
    expect(s.status).toBe('playing');
    expect(s.hero.body).toBeGreaterThan(0);
    run(s, 2);
    expect(s.status).toBe('failed');
    expect(s.failReason).toBe('starved');
    expect(s.hero.body).toBe(0);
    expect(s.time).toBeCloseTo(2, 1);
  });

  it('실패한 뒤에는 더 진행되지 않는다', () => {
    const s = run(createState(room({ hunger: { time: 1 } })), 200);
    const steps = s.steps;
    step(s, RIGHT);
    expect(s.steps).toBe(steps);
  });

  it('마지막 사과를 먹는 스텝에 몸이 0 이 되어도 클리어다', () => {
    // 사과에 닿는 스텝을 먼저 재고, 딱 그 스텝에 몸이 다하도록 분해 시간을 잡는다
    const lv = (time: number): Level => roomLevel(30, 7, { hunger: { time }, entities: [{ type: 'player', x: 2.5, y: 3.5 }, { type: 'apple', x: 8.5, y: 3.5, R: 1000 }] });
    const probe = run(createState(lv(Infinity)), 1000, RIGHT);
    expect(probe.status).toBe('won');
    const exact = run(createState(lv(probe.steps * DT)), 1000, RIGHT);
    expect(exact.status).toBe('won');
    const short = run(createState(lv((probe.steps - 2) * DT)), 1000, RIGHT);
    expect(short.failReason).toBe('starved');
  });
});

describe('기존 레벨 재검증 (분해 적용)', () => {
  for (const level of LEVELS.filter((l) => l.id <= 15)) {
    const time = level.hunger?.time ?? HUNGER_TIME;

    it(`레벨 ${level.id}: 정답으로 클리어되고 몸이 25% 넘게 남는다 (분해 ${time}초)`, () => {
      const s = createState(level);
      let min = 1;
      for (const i of decodeInputs(SOLUTIONS[level.id])) {
        step(s, i);
        if (s.status === 'playing') min = Math.min(min, s.hero.body);
      }
      expect(s.status).toBe('won');
      expect(min).toBeGreaterThan(0.25);
    });

    it(`레벨 ${level.id}: 가만히 기다리기만 하면 실패한다`, () => {
      const s = run(createState(level), 60 * 60);
      expect(s.status).toBe('failed');
      expect(s.time).toBeLessThanOrEqual(time + 2 * DT);
    });

    it(`레벨 ${level.id}: 정답의 맨 앞에 "분해 시간 − 첫 사과까지의 시간" 넘게 머뭇거리면 실패한다`, () => {
      // 첫 사과를 먹는 시각 (분해 없이 잰다)
      const free = createState({ ...level, hunger: { time: Infinity } });
      for (const i of decodeInputs(SOLUTIONS[level.id])) {
        step(free, i);
        if (free.fruits.some((f) => f.stage === 'eaten')) break;
      }
      const s = createState(level);
      run(s, Math.round((time - free.time) * 60) + 6);
      for (const i of decodeInputs(SOLUTIONS[level.id])) {
        if (s.status !== 'playing') break;
        step(s, i);
      }
      run(s, 3600);
      expect(s.status).toBe('failed');
    });
  }

  it('분해 시간을 따로 정한 레벨은 2, 4, 5, 8, 15 이고, 정답의 가장 긴 공복의 1.3~1.6배다', () => {
    const tuned = LEVELS.filter((l) => l.id <= 15 && l.hunger?.time !== undefined);
    expect(tuned.map((l) => l.id)).toEqual([2, 4, 5, 8, 15]);
    for (const level of tuned) {
      const s = createState({ ...level, hunger: { time: Infinity } });
      let last = 0, gap = 0, eaten = 0;
      for (const i of decodeInputs(SOLUTIONS[level.id])) {
        step(s, i);
        const n = s.fruits.filter((f) => f.stage === 'eaten').length;
        if (n > eaten) {
          gap = Math.max(gap, s.time - last);
          last = s.time;
          eaten = n;
        }
      }
      const ratio = level.hunger!.time! / gap;
      expect(ratio, `L${level.id}`).toBeGreaterThan(1.3);
      expect(ratio, `L${level.id}`).toBeLessThan(1.6);
    }
  });
});

describe('"그냥 기다리기"는 굶는다', () => {
  const starving = WRONG_PATHS.filter((w) => w.name.includes('굶음'));

  it('레벨 4, 15 에 굶어서 실패하는 오답이 저장돼 있다', () => {
    expect(starving.map((w) => w.level)).toEqual([4, 15]);
  });

  for (const w of starving) {
    it(`레벨 ${w.level}: "${w.name}" → 굶어서 실패`, () => {
      const s = runInputs(LEVELS.find((l) => l.id === w.level)!, w.inputs, 3600);
      expect(s.status).toBe('failed');
      expect(s.failReason).toBe('starved');
      // 사과는 아직 썩지 않았다: 실패의 원인은 기다림이다
      expect(s.fruits.some((f) => f.stage === 'rotten')).toBe(false);
    });
  }

  it('레벨 15: 그 풀이는 분해가 없다면 통한다 (분해 규칙이 막은 것이다)', () => {
    const L15 = LEVELS.find((l) => l.id === 15)!;
    const w = starving.find((x) => x.level === 15)!;
    // 저장된 입력열은 굶는 순간까지이므로, 그 뒤는 씨앗이 자라면 걸어가 먹는 것으로 잇는다
    const s = createState({ ...L15, hunger: { time: Infinity } });
    for (const i of decodeInputs(w.inputs)) step(s, i);
    while (s.status === 'playing' && s.fruits[1].stage === 'seed') step(s, WAIT);
    for (let k = 0; k < 600 && s.status === 'playing'; k++) step(s, { dx: Math.sign(s.fruits[1].x - s.hero.x), dy: Math.sign(s.fruits[1].y - s.hero.y) });
    expect(s.status).toBe('won');
  });

  it('레벨 15: 정답은 깊은 곳(N < 0.2)에서 기다린다. 자기 시간 6초 남짓 동안 씨앗의 시간은 40초 넘게 흐른다', () => {
    const L15 = LEVELS.find((l) => l.id === 15)!;
    const s = createState(L15);
    let waited = 0, seedClock = 0, maxN = 0;
    for (const i of decodeInputs(SOLUTIONS[15])) {
      const before = s.fruits[1].growLeft;
      step(s, i);
      if (i.dx === 0 && i.dy === 0) {
        waited += DT;
        seedClock += before - s.fruits[1].growLeft;
        maxN = Math.max(maxN, lapseAt(s, s.hero.x, s.hero.y));
      }
    }
    expect(s.status).toBe('won');
    expect(maxN).toBeLessThan(0.2);
    expect(waited).toBeGreaterThan(4);
    expect(waited).toBeLessThan(8);
    expect(seedClock).toBeGreaterThan(waited * 5);
  });

  it('레벨 4: 정답은 느린 곳에서 기다려, 씨앗 옆에서 기다릴 때보다 공복이 훨씬 짧다', () => {
    const L4 = LEVELS.find((l) => l.id === 4)!;
    const s = runInputs(L4, SOLUTIONS[4]);
    expect(s.status).toBe('won');
    expect(s.time).toBeLessThan(L4.hunger!.time!);
    // 씨앗 옆(N ≈ 1)에서 기다리면 씨앗이 자라는 데만 20초: 분해 시간 16초를 넘는다
    expect((L4.entities.find((e) => e.type === 'seed') as { G: number }).G).toBeGreaterThan(L4.hunger!.time!);
  });
});
