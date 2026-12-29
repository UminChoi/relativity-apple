// 슬라임 애니메이션과 효과음 사건 감지 (표시·소리용 순수 로직). 시뮬레이션에는 영향을 주지 않는다.
import { describe, expect, it } from 'vitest';
import { diffEvents, snapshot, type SfxEvent } from '../src/audio/events';
import { hole, LEVELS, neutron, planet, star } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { GULP_SIZE, GULP_TIME, gulpSprite, type Gulp } from '../src/render/gulp';
import { newSlime, slimePose, stepSlime } from '../src/render/slime';
import { PALETTE, SLIME_FULL, slimeSprite } from '../src/render/sprites';
import { createState, step, stepAfterFail } from '../src/sim/sim';
import type { Level } from '../src/sim/types';
import { massLevel } from './fixtures/space';

function eventsOf(levelId: number, rle: string, extraWait = 0): SfxEvent[] {
  const s = createState(LEVELS.find((l) => l.id === levelId)!);
  const out: SfxEvent[] = [];
  const run = (i: { dx: number; dy: number }) => {
    const before = snapshot(s);
    step(s, i);
    out.push(...diffEvents(before, s));
  };
  for (const i of decodeInputs(rle)) if (s.status === 'playing') run(i);
  for (let k = 0; k < extraWait && s.status === 'playing'; k++) run({ dx: 0, dy: 0 });
  return out;
}
const count = (ev: SfxEvent[], e: SfxEvent) => ev.filter((x) => x === e).length;
const wrong = (level: number) => WRONG_PATHS.find((w) => w.level === level)!.inputs;

describe('효과음 사건', () => {
  it('레벨 1: 먹기와 클리어가 한 번씩', () => {
    expect(eventsOf(1, SOLUTIONS[1])).toEqual(['eat', 'win']);
  });

  it('레벨 2: 오답 경로에서는 사과가 불타는 소리, 레벨 3: 걷기만 하면 썩는 소리가 난다', () => {
    expect(eventsOf(2, wrong(2), 3600)).toContain('burn');
    expect(eventsOf(3, wrong(3), 3600)).toContain('rot');
    expect(eventsOf(3, SOLUTIONS[3])).toEqual(['dash', 'shove', 'eat', 'win']);
  });

  it('씨앗이 자라면 sprout, 질량체를 밀면 shove, 사과가 중성자별에 닿으면 lost, 질량체가 블랙홀에 삼켜지면 devour, 블랙홀에 삼켜지면 swallow', () => {
    const events = (level: Level, rle: string) => {
      const s = createState(level), out: SfxEvent[] = [];
      for (const i of decodeInputs(rle)) {
        const before = snapshot(s);
        step(s, i);
        out.push(...diffEvents(before, s));
      }
      return out;
    };
    expect(events(massLevel([], [2, 2], [{ type: 'seed', x: 9, y: 9, G: 0.5, R: 9 }]), 'W60')).toEqual(['sprout']);
    expect(events(massLevel([star(6, 6.5)], [3.5, 6.5]), 'R!1 R40')).toEqual(['dash', 'shove']);
    expect(events(massLevel([neutron(6, 6.5)], [20, 6.5], [{ type: 'apple', x: 7, y: 6.5, R: 99 }]), 'W240')).toContain('lost');
    expect(events(massLevel([hole(6, 6.5), planet(8, 6.5)], [22, 6.5]), 'W300')).toContain('devour');
    expect(events(massLevel([hole(6, 6.5)], [4, 6.5]), 'W240')).toEqual(['swallow']);
  });

  it('아무 일도 없으면 사건도 없다', () => {
    const s = createState(LEVELS[0]);
    const before = snapshot(s);
    step(s, { dx: 0, dy: 0 });
    expect(diffEvents(before, s)).toEqual([]);
  });
});

describe('슬라임 애니메이션', () => {
  const play = (levelId: number) => {
    const s = createState(LEVELS.find((l) => l.id === levelId)!);
    const a = newSlime();
    const poses = [];
    for (const i of decodeInputs(SOLUTIONS[levelId])) {
      step(s, i);
      stepSlime(a, s);
      poses.push(slimePose(a, s.status));
    }
    return { s, a, poses };
  };

  it('찌그러짐은 작게 유지되고(판정 크기와 크게 어긋나지 않게) 연속적으로 변한다', () => {
    for (const id of [1, 2]) {
      const { poses } = play(id);
      let prev = poses[0];
      for (const p of poses) {
        for (const v of [p.scaleX, p.scaleY]) {
          expect(v).toBeGreaterThan(0.8);
          expect(v).toBeLessThan(1.4);
        }
        expect(Math.abs(p.scaleX - prev.scaleX)).toBeLessThan(0.08);
        expect(Math.abs(p.scaleY - prev.scaleY)).toBeLessThan(0.08);
        expect(p.eyeOpen).toBeGreaterThanOrEqual(0);
        expect(p.eyeOpen).toBeLessThanOrEqual(1);
        prev = p;
      }
    }
  });

  it('이동 방향으로 늘어나고, 멈추면 출렁이다 원래대로 돌아온다', () => {
    const s = createState(LEVELS[0]);
    const a = newSlime();
    for (let i = 0; i < 30; i++) {
      step(s, { dx: 1, dy: 0 });
      stepSlime(a, s);
    }
    expect(a.sx).toBeGreaterThan(1.05);
    expect(a.sy).toBeLessThan(0.97);
    let under = false;
    for (let i = 0; i < 90; i++) {
      step(s, { dx: 0, dy: 0 });
      stepSlime(a, s);
      if (a.sx < 0.995) under = true; // 용수철이라 한 번 지나쳤다 돌아온다
    }
    expect(under).toBe(true);
    expect(a.sx).toBeCloseTo(1, 3);
    expect(a.sy).toBeCloseTo(1, 3);
  });

  it('먹는 순간 사과를 감싸 삼키기 시작하고, 실패·클리어에 따라 표정이 바뀐다', () => {
    const { a, s, poses } = play(1);
    expect(s.status).toBe('won');
    expect(a.gulp).toBe(1);
    expect(poses[poses.length - 1].mood).toBe('happy');
    stepSlime(a, s);
    stepSlime(a, s);
    expect(a.gulps.length).toBe(1);
    expect(slimePose(a, 'failed').mood).toBe('dead');
  });

  it('같은 입력열에는 같은 애니메이션이 나오고, 시뮬레이션 상태는 건드리지 않는다', () => {
    const one = play(2), two = play(2);
    expect(JSON.stringify(one.poses)).toBe(JSON.stringify(two.poses));
    const s = createState(LEVELS[1]);
    const frozen = JSON.stringify(s);
    stepSlime(newSlime(), s);
    expect(JSON.stringify(s)).toBe(frozen);
  });
});

describe('사과를 삼키는 그림', () => {
  const body = slimeSprite(SLIME_FULL), apple = { w: 12, h: 12, data: new Uint8ClampedArray(144 * 4).map((_, i) => [232, 52, 52, 255][i % 4]) };
  const colors = { edge: PALETTE.d, body: PALETTE.g, shade: PALETTE.G };
  const draw = (...gulps: Gulp[]) => gulpSprite(body, gulps.map((gulp) => ({ gulp, apple })), colors);
  const count = (s: { data: Uint8ClampedArray }, f: (r: number, g: number, a: number) => boolean) => {
    let n = 0;
    for (let i = 0; i < s.data.length; i += 4) if (f(s.data[i], s.data[i + 1], s.data[i + 3])) n++;
    return n;
  };
  const red = (r: number, g: number, a: number) => a > 0 && r > g + 60, any = (_r: number, _g: number, a: number) => a > 0;

  it('처음에는 사과가 그대로 보이고, 감싸이며 초록에 묻히고, 끝에는 몸만 남는다', () => {
    const at = (t: number) => draw({ x: 13, y: 0, t, fresh: 1 });
    expect(count(at(0), red)).toBe(144);
    expect(count(at(0.6), red)).toBeLessThan(count(at(0), red));
    expect(count(at(0.99), red)).toBeLessThanOrEqual(4);
    const green = (r: number, g: number, al: number) => any(r, g, al) && !red(r, g, al);
    expect(count(at(0.45), green)).toBeGreaterThan(count(at(0), green) + 40); // 몸이 흘러나와 감싼다
    expect(count(at(0.99), any)).toBeLessThanOrEqual(count(body, any) + 4);
  });

  it('어느 쪽에서 먹어도, 여러 개를 함께 먹어도 그림 밖으로 잘리지 않는다', () => {
    for (let t = 0; t < 1; t += 0.1) for (const [x, y] of [[14, 14], [-14, 14], [14, -14], [-14, -14], [0, 0]]) {
      const s = draw({ x, y, t, fresh: 1 }, { x: -x, y, t: t / 2, fresh: 1 });
      for (let i = 0; i < GULP_SIZE; i++) for (const k of [i, i * GULP_SIZE, (GULP_SIZE - 1) * GULP_SIZE + i, i * GULP_SIZE + GULP_SIZE - 1]) expect(s.data[k * 4 + 3]).toBe(0);
    }
  });

  it('먹는 동안 이동은 조금도 느려지지 않고, 짧게 끝난다. 잇달아 먹으면 저마다 진행된다', () => {
    const row = (apples: number[]) => createState({ ...LEVELS[0], id: 950, map: Array.from({ length: 9 }, () => '.'.repeat(24)), masses: [], hunger: { time: Infinity }, entities: [{ type: 'player', x: 2, y: 4.5 }, ...apples.map((x) => ({ type: 'apple' as const, x, y: 4.5, R: 99 })), { type: 'apple', x: 22, y: 1, R: 99 }] });
    const a = row([4, 4.8]), b = row([]), slime = newSlime();
    let most = 0, last = 0;
    for (let i = 0; i < 90; i++) {
      step(a, { dx: 1, dy: 0 });
      step(b, { dx: 1, dy: 0 });
      stepSlime(slime, a);
      most = Math.max(most, slime.gulps.length);
      if (slime.gulps.length) last = i;
      expect(a.hero.x).toBe(b.hero.x);
    }
    expect(most).toBe(2);
    expect(last).toBeLessThan(75);
    expect(GULP_TIME).toBeLessThanOrEqual(0.4);
  });
});

describe('게임 오버 뒤', () => {
  const fail = () => {
    const s = createState(LEVELS[3]);
    s.fruits[0].fresh = 0.001;
    step(s, { dx: 0, dy: 0 });
    expect([s.status, s.failReason]).toEqual(['failed', 'rotten']);
    return s;
  };

  it('세계가 계속 흐르고 주인공도 움직이지만, 승패와 까닭은 바뀌지 않는다', () => {
    const s = fail(), x = s.hero.x, star = [s.masses[0].x, s.masses[0].y], body = s.hero.body;
    for (let i = 0; i < 60; i++) stepAfterFail(s, { dx: 1, dy: 0 });
    expect(s.hero.x).toBeGreaterThan(x + 2);
    expect(Math.hypot(s.masses[0].x - star[0], s.masses[0].y - star[1])).toBeGreaterThan(0.3);
    expect(s.hero.body).toBeLessThan(body);
    expect([s.status, s.failReason]).toEqual(['failed', 'rotten']);
    s.fruits = [];
    stepAfterFail(s, { dx: 0, dy: 0 });
    expect(s.status).toBe('failed');
  });

  it('몸이 다 흩어지면 사라져 더는 움직이지 않고, 세계는 그 뒤에도 흐른다', () => {
    const s = fail();
    s.hero.body = 0.001;
    for (let i = 0; i < 5; i++) stepAfterFail(s, { dx: 0, dy: 0 });
    expect(s.hero.gone).toBe(true);
    const x = s.hero.x, clock = s.masses[0].clock;
    for (let i = 0; i < 30; i++) stepAfterFail(s, { dx: 1, dy: 0 });
    expect(s.hero.x).toBe(x);
    expect(s.masses[0].clock).toBeGreaterThan(clock);
    expect(s.failReason).toBe('rotten');
  });

  it('이기거나 진행 중인 판에는 아무 일도 하지 않는다', () => {
    const s = createState(LEVELS[0]), was = JSON.stringify(s);
    stepAfterFail(s, { dx: 1, dy: 0 });
    expect(JSON.stringify(s)).toBe(was);
  });
});
