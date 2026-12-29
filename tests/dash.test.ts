// 대시: 몸을 떼어 내고 빨라졌다가 원래 속도로 돌아온다. 대시가 유지되는 동안은 몸이 다해도 죽지 않는다(유예).
import { describe, expect, it } from 'vitest';
import { diffEvents, snapshot } from '../src/audio/events';
import { decodeInputs, encodeInputs } from '../src/levels/replay';
import { DASH_BOOST, DASH_COST, DASH_TIME, DT, HERO_INERTIA, HERO_SPEED, HUNGER_TIME } from '../src/sim/constants';
import { createState, DASH_STEPS, dashSpeed, step } from '../src/sim/sim';
import type { Input, Level, State } from '../src/sim/types';
import { roomLevel } from './helpers';

const WAIT: Input = { dx: 0, dy: 0 };
const RIGHT: Input = { dx: 1, dy: 0 };
const DASH_R: Input = { dx: 1, dy: 0, dash: true };
/** 넓은 빈 방. 분해는 꺼 두고(대시의 양만 보이게) 사과는 멀리 둔다 */
const room = (extra: Partial<Level> = {}): Level =>
  roomLevel(60, 21, { hunger: { time: Infinity }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 57.5, y: 18.5, R: 1000 }], ...extra });
const run = (s: State, n: number, input: Input = WAIT) => {
  for (let k = 0; k < n && s.status === 'playing'; k++) step(s, input);
  return s;
};

describe('대시 수치', () => {
  it('유지 시간 0.6초 = 36스텝, 비용은 몸의 10%, 처음 속력은 걷기의 4배', () => {
    expect(DASH_STEPS).toBe(36);
    expect(DASH_STEPS * DT).toBeCloseTo(DASH_TIME, 12);
    expect(DASH_COST).toBe(0.1);
    expect(dashSpeed(DASH_STEPS)).toBe(DASH_BOOST * HERO_SPEED);
    expect(HERO_SPEED + dashSpeed(DASH_STEPS)).toBe(4 * HERO_SPEED);
    expect(dashSpeed(0)).toBe(0);
  });
});

describe('대시 속도 곡선', () => {
  it('누른 스텝에 가장 빠르고, 스텝마다 느려져(제곱 감속) 36스텝 뒤에는 걷는 속도로 돌아온다', () => {
    const s = createState(room());
    s.hero.vx = HERO_SPEED; // 이미 걷고 있던 중에 (관성을 뺀 대시만 본다)
    const dx: number[] = [];
    let x = s.hero.x;
    step(s, DASH_R);
    dx.push(s.hero.x - x);
    for (let k = 1; k < 50; k++) {
      x = s.hero.x;
      step(s, RIGHT);
      dx.push(s.hero.x - x);
    }
    for (let k = 0; k < DASH_STEPS; k++) {
      const left = DASH_STEPS - k;
      expect(dx[k]).toBeCloseTo((HERO_SPEED + DASH_BOOST * HERO_SPEED * (left / DASH_STEPS) ** 2) * DT, 9);
      if (k > 0) expect(dx[k]).toBeLessThan(dx[k - 1]);
    }
    expect(dx[0]).toBeCloseTo(4 * HERO_SPEED * DT, 9);
    for (let k = DASH_STEPS; k < 50; k++) expect(dx[k]).toBeCloseTo(HERO_SPEED * DT, 9);
    // 감속은 매끄럽다: 마지막 스텝의 덤은 거의 0
    expect(dx[DASH_STEPS - 1] - HERO_SPEED * DT).toBeLessThan(0.001);
  });

  it('대시 한 번의 덤은 약 3.1타일 (≈ DASH_BOOST × 속력 × 0.6초 / 3, 스텝 합이라 조금 더 간다)', () => {
    const a = run(createState(room()), DASH_STEPS, RIGHT);
    const b = createState(room());
    step(b, DASH_R);
    run(b, DASH_STEPS - 1, RIGHT);
    const extra = b.hero.x - a.hero.x;
    expect(extra).toBeGreaterThan(3);
    expect(extra).toBeLessThan(3.2);
    expect(extra).toBeCloseTo((DASH_BOOST * HERO_SPEED * DASH_TIME) / 3, 0);
  });

  it('이동 입력이 없으면 대시의 속도만으로 미끄러지다 멈춘다', () => {
    const s = createState(room());
    step(s, DASH_R);
    const x1 = s.hero.x;
    run(s, DASH_STEPS - 1);
    expect(s.hero.x - x1).toBeGreaterThan(2.5);
    expect(s.hero.moving).toBe(true);
    const x2 = s.hero.x;
    run(s, 10);
    expect(s.hero.x).toBe(x2);
    expect(s.hero.moving).toBe(false);
    expect(s.hero.y).toBe(10.5);
  });

  it('공간 밀도가 2인 곳에서는 좌표로 절반만 간다 (고유 속력이 같다: 계량으로 환산)', () => {
    const dense = room({ space: [{ shape: 'rect', pos: [30, 10.5], size: [80, 40], strength: 2, falloff: 2 }] });
    const a = createState(room()), b = createState(dense);
    step(a, DASH_R);
    step(b, DASH_R);
    run(a, 20, RIGHT);
    run(b, 20, RIGHT);
    expect(b.hero.x - 5.5).toBeCloseTo((a.hero.x - 5.5) / 2, 9);
  });
});

describe('대시 방향', () => {
  const dashed = (first: Input, before: Input[] = []) => {
    const s = createState(room());
    for (const i of before) step(s, i);
    const [x, y] = [s.hero.x, s.hero.y];
    step(s, first);
    run(s, DASH_STEPS - 1);
    return [s.hero.x - x, s.hero.y - y];
  };

  it('이동 입력 방향으로 나간다 (대각선은 속력이 같게 정규화)', () => {
    const [rx, ry] = dashed(DASH_R);
    expect(rx).toBeGreaterThan(3);
    expect(ry).toBe(0);
    const [ux, uy] = dashed({ dx: 0, dy: -1, dash: true });
    expect(ux).toBe(0);
    expect(uy).toBeCloseTo(-rx, 9);
    const [dx, dy] = dashed({ dx: -1, dy: 1, dash: true });
    expect(dx).toBeCloseTo(-dy, 9);
    expect(Math.hypot(dx, dy)).toBeCloseTo(rx, 3);
  });

  it('입력이 없으면 마지막으로 움직인 방향으로 나간다 (처음에는 오른쪽)', () => {
    const [x0, y0] = dashed({ dx: 0, dy: 0, dash: true });
    expect(x0).toBeGreaterThan(2.5);
    expect(y0).toBe(0);
    const [x1, y1] = dashed({ dx: 0, dy: 0, dash: true }, [{ dx: 0, dy: 1 }, WAIT, WAIT]);
    expect(x1).toBe(0);
    expect(y1).toBeGreaterThan(2.5);
  });

  it('대시 중에 방향키를 바꾸면 걷는 쪽만 바뀌고 대시의 속도는 처음 방향 그대로다', () => {
    const s = createState(room());
    step(s, DASH_R);
    const [x, y] = [s.hero.x, s.hero.y];
    run(s, DASH_STEPS - 1, { dx: 0, dy: 1 });
    expect(s.hero.x - x).toBeGreaterThan(2.5);
    expect(s.hero.y - y).toBeCloseTo((DASH_STEPS - 1) * HERO_SPEED * DT - HERO_SPEED * HERO_INERTIA, 1); // 관성만큼 늦다;
  });

  it('벽에 막히면 멈춘다 (벽을 뚫지 못한다)', () => {
    const s = createState(room({ entities: [{ type: 'player', x: 57, y: 10.5 }, { type: 'apple', x: 3.5, y: 3.5, R: 1000 }] }));
    step(s, DASH_R);
    run(s, DASH_STEPS, RIGHT);
    expect(s.hero.x).toBeLessThanOrEqual(59 - 0.4 + 1e-6);
    expect(s.hero.x).toBeGreaterThan(58.5);
  });
});

describe('대시 비용과 제한', () => {
  it('누른 스텝에 몸이 10% 즉시 분해된다', () => {
    const s = createState(room());
    step(s, DASH_R);
    expect(s.hero.body).toBeCloseTo(1 - DASH_COST, 12);
    expect(s.hero.dash).toBe(DASH_STEPS - 1);
  });

  it('대시 중에는 다시 대시할 수 없고(비용도 들지 않음), 끝난 뒤에는 다시 할 수 있다', () => {
    const s = createState(room());
    run(s, DASH_STEPS, DASH_R); // 계속 누르고 있어도 한 번
    expect(s.hero.body).toBeCloseTo(0.9, 12);
    expect(s.hero.dash).toBe(0);
    step(s, DASH_R);
    expect(s.hero.body).toBeCloseTo(0.8, 12);
    expect(s.hero.dash).toBe(DASH_STEPS - 1);
  });

});

describe('유예: 대시가 유지되는 동안은 몸이 다해도 죽지 않는다', () => {
  /** 몸 10% 로 시작. 사과는 appleX 에 */
  const hungry = (appleX: number): Level =>
    roomLevel(60, 21, { hunger: { time: HUNGER_TIME, start: 0.1 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: appleX, y: 10.5, R: 1000 }] });

  it('몸이 비용보다 적을 때 대시하면 몸은 0 이 되지만 대시가 끝날 때까지 살아 있다', () => {
    const s = createState(hungry(50));
    step(s, DASH_R);
    expect(s.hero.body).toBe(0);
    expect(s.status).toBe('playing');
    run(s, DASH_STEPS - 2, RIGHT);
    expect(s.status).toBe('playing');
    expect(s.hero.dash).toBe(1);
  });

  it('유예 후 사망: 사과를 먹지 못하면 대시가 끝나는 스텝(36번째)에 굶는다', () => {
    const s = createState(hungry(50));
    step(s, DASH_R);
    run(s, 1000, RIGHT);
    expect(s.status).toBe('failed');
    expect(s.failReason).toBe('starved');
    expect(s.steps).toBe(DASH_STEPS);
  });

  it('유예 중 생존: 대시가 유지되는 동안 사과를 먹으면 회복되어 살아난다', () => {
    // 사과가 하나뿐이면 먹는 순간 클리어라, 살아남는지 보려고 먼 사과를 하나 더 둔다
    const lv = hungry(9.5);
    lv.entities.push({ type: 'apple', x: 50.5, y: 3.5, R: 1000 });
    const s = createState(lv);
    step(s, DASH_R);
    let ateAt = -1, bodyBefore = -1;
    for (let k = 0; k < 200 && s.status === 'playing'; k++) {
      const b = s.hero.body;
      step(s, RIGHT);
      if (ateAt < 0 && s.fruits[0].stage === 'eaten') {
        ateAt = s.steps;
        bodyBefore = b;
      }
    }
    expect(ateAt).toBeGreaterThan(1);
    expect(ateAt).toBeLessThanOrEqual(DASH_STEPS);
    expect(bodyBefore).toBe(0); // 먹기 직전에는 몸이 다한 상태였다
    expect(s.status).toBe('playing'); // 대시가 끝난 뒤에도 살아 있다
    expect(s.steps).toBeGreaterThan(DASH_STEPS + 100);
    expect(s.hero.body).toBeGreaterThan(0.7);
  });

  it('걸어서는 닿지 못하는 거리다: 같은 상황에서 대시 없이 걸으면 굶는다', () => {
    // 몸 2.5%: 걸어서 0.6초(3타일)면 다한다. 사과는 5타일 밖(판정 거리 포함 5.7).
    const lv = roomLevel(60, 21, { hunger: { start: 0.025 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 11.2, y: 10.5, R: 1000 }] });
    expect(run(createState(lv), 1000, RIGHT).failReason).toBe('starved');
    const s = createState(lv);
    step(s, DASH_R);
    run(s, 1000, RIGHT);
    expect(s.status).toBe('won');
  });

  it('유예는 대시 한 번의 시간뿐이다: 먹는 것이 한 스텝만 늦어도 굶는다', () => {
    // 대시로 36스텝 동안 가는 거리(6.04타일) 바로 안쪽과 바깥쪽에 사과를 둔다 (판정 거리 0.7)
    const reach = (() => {
      const s = createState(room());
      step(s, DASH_R);
      run(s, DASH_STEPS - 1, RIGHT);
      return s.hero.x + 0.7;
    })();
    const near = createState(hungry(reach - 0.05)), far = createState(hungry(reach + 0.1));
    for (const s of [near, far]) {
      step(s, DASH_R);
      run(s, 1000, RIGHT);
    }
    expect(near.status).toBe('won');
    expect(far.failReason).toBe('starved');
  });

  it('대시 도중에 분해로 몸이 다해도(대시 때는 몸이 남아 있었어도) 대시가 끝날 때까지는 산다', () => {
    const lv = roomLevel(60, 21, { hunger: { time: 2, start: 0.2 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 50, y: 10.5, R: 1000 }] });
    const s = createState(lv);
    step(s, DASH_R); // 0.2 − 0.1 = 0.1 → 0.2초 뒤(12스텝)에 0
    run(s, 20, RIGHT);
    expect(s.hero.body).toBe(0);
    expect(s.status).toBe('playing');
    run(s, 100, RIGHT);
    expect(s.failReason).toBe('starved');
    expect(s.steps).toBe(DASH_STEPS);
  });

  it('대시 중이 아니면 유예가 없다: 몸이 다하는 스텝에 바로 굶는다', () => {
    const s = createState(hungry(50));
    run(s, 1000, RIGHT);
    expect(s.failReason).toBe('starved');
    expect(s.time).toBeCloseTo(0.1 * HUNGER_TIME, 1);
  });
});

describe('입력열과 효과음', () => {
  it("입력열의 '!' 는 그 스텝에 대시를 눌렀다는 뜻이고, 다시 적으면 같은 문자열이 된다", () => {
    const rle = 'R!1 R35 UL!1 W2 W!1 D3';
    const ins = decodeInputs(rle);
    expect(ins.length).toBe(43);
    expect(ins[0]).toEqual({ dx: 1, dy: 0, dash: true });
    expect(ins[1].dash).toBeFalsy();
    expect(ins[36]).toEqual({ dx: -1, dy: -1, dash: true });
    expect(ins[39]).toEqual({ dx: 0, dy: 0, dash: true });
    expect(encodeInputs(ins)).toBe(rle);
    expect(() => decodeInputs('R!')).toThrow();
  });

  it('대시를 시작한 스텝에 dash, 굶은 스텝에 starve 사건이 난다', () => {
    const s = createState(roomLevel(60, 21, { hunger: { start: 0.1 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 50, y: 10.5, R: 1000 }] }));
    const events: string[] = [];
    for (let k = 0; k < 60 && s.status === 'playing'; k++) {
      const before = snapshot(s);
      step(s, k === 0 ? DASH_R : RIGHT);
      events.push(...diffEvents(before, s));
    }
    expect(events).toEqual(['dash', 'hungry', 'starve']); // 대시로 몸이 10% 아래로 내려가 경고음도 난다
  });
});
