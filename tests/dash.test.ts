// 대시: 몸을 떼어 내고 빨라졌다가 원래 속도로 돌아온다. 대시가 유지되는 동안은 몸이 다해도 죽지 않는다(유예).
import { describe, expect, it } from 'vitest';
import { diffEvents, snapshot } from '../src/audio/events';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs, encodeInputs } from '../src/levels/replay';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { DASH_BOOST, DASH_COST, DASH_TIME, DT, HERO_SPEED, HUNGER_TIME } from '../src/sim/constants';
import { createState, DASH_STEPS, dashSpeed, step } from '../src/sim/sim';
import type { Input, Level, State } from '../src/sim/types';
import { roomLevel, runInputs } from './helpers';

const WAIT: Input = { dx: 0, dy: 0 };
const RIGHT: Input = { dx: 1, dy: 0 };
const DASH_R: Input = { dx: 1, dy: 0, dash: true };
/** 넓은 빈 방. 분해는 꺼 두고(대시의 양만 보이게) 사과는 멀리 둔다 */
const room = (extra: Partial<Level> = {}): Level =>
  roomLevel(60, 21, { dash: true, hunger: { time: Infinity }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 57.5, y: 18.5, R: 1000 }], ...extra });
const run = (s: State, n: number, input: Input = WAIT) => {
  for (let k = 0; k < n && s.status === 'playing'; k++) step(s, input);
  return s;
};

describe('대시 수치', () => {
  it('유지 시간 0.6초 = 36스텝, 비용은 몸의 25%, 처음 속력은 걷기의 4배', () => {
    expect(DASH_STEPS).toBe(36);
    expect(DASH_STEPS * DT).toBeCloseTo(DASH_TIME, 12);
    expect(DASH_COST).toBe(0.25);
    expect(dashSpeed(DASH_STEPS)).toBe(DASH_BOOST * HERO_SPEED);
    expect(HERO_SPEED + dashSpeed(DASH_STEPS)).toBe(4 * HERO_SPEED);
    expect(dashSpeed(0)).toBe(0);
  });
});

describe('대시 속도 곡선', () => {
  it('누른 스텝에 가장 빠르고, 스텝마다 느려져(제곱 감속) 36스텝 뒤에는 걷는 속도로 돌아온다', () => {
    const s = createState(room());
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
    expect(Math.hypot(dx, dy)).toBeCloseTo(rx, 9);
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
    expect(s.hero.y - y).toBeCloseTo((DASH_STEPS - 1) * HERO_SPEED * DT, 9);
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
  it('누른 스텝에 몸이 25% 즉시 분해된다', () => {
    const s = createState(room());
    step(s, DASH_R);
    expect(s.hero.body).toBeCloseTo(1 - DASH_COST, 12);
    expect(s.hero.dash).toBe(DASH_STEPS - 1);
  });

  it('대시 중에는 다시 대시할 수 없고(비용도 들지 않음), 끝난 뒤에는 다시 할 수 있다', () => {
    const s = createState(room());
    run(s, DASH_STEPS, DASH_R); // 계속 누르고 있어도 한 번
    expect(s.hero.body).toBeCloseTo(0.75, 12);
    expect(s.hero.dash).toBe(0);
    step(s, DASH_R);
    expect(s.hero.body).toBeCloseTo(0.5, 12);
    expect(s.hero.dash).toBe(DASH_STEPS - 1);
  });

  it('대시를 허용하지 않은 레벨에서는 눌러도 아무 일도 없다', () => {
    const a = run(createState(room({ dash: false })), 40, DASH_R);
    const b = run(createState(room({ dash: undefined })), 40, DASH_R);
    const c = run(createState(room()), 40, RIGHT);
    for (const s of [a, b]) {
      expect(s.hero.x).toBeCloseTo(c.hero.x, 12);
      expect(s.hero.body).toBe(1);
      expect(s.hero.dash).toBe(0);
    }
  });

  it('레벨 1~15 는 대시가 꺼져 있다: 정답의 모든 스텝에 대시를 눌러도 결과가 같다', () => {
    for (const level of LEVELS.filter((l) => l.id <= 15)) {
      expect(level.dash, `L${level.id}`).toBeFalsy();
      const a = createState(level), b = createState(level);
      for (const i of decodeInputs(SOLUTIONS[level.id])) {
        step(a, i);
        step(b, { ...i, dash: true });
      }
      expect(b.status).toBe('won');
      expect([b.hero.x, b.hero.y, b.steps]).toEqual([a.hero.x, a.hero.y, a.steps]);
    }
    expect(LEVELS.filter((l) => l.dash).map((l) => l.id)).toEqual([16, 17]);
  });
});

describe('유예: 대시가 유지되는 동안은 몸이 다해도 죽지 않는다', () => {
  /** 몸 10% 로 시작. 사과는 appleX 에 */
  const hungry = (appleX: number): Level =>
    roomLevel(60, 21, { dash: true, hunger: { time: HUNGER_TIME, start: 0.1 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: appleX, y: 10.5, R: 1000 }] });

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
    // 몸 5%: 걸어서 0.6초(3타일)면 다한다. 사과는 5타일 밖(판정 거리 포함 5.7).
    const lv = roomLevel(60, 21, { dash: true, hunger: { start: 0.05 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 11.2, y: 10.5, R: 1000 }] });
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
    const lv = roomLevel(60, 21, { dash: true, hunger: { time: 2, start: 0.35 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 50, y: 10.5, R: 1000 }] });
    const s = createState(lv);
    step(s, DASH_R); // 0.35 − 0.25 = 0.1 → 0.2초 뒤(12스텝)에 0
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
    const s = createState(roomLevel(60, 21, { dash: true, hunger: { start: 0.1 }, entities: [{ type: 'player', x: 5.5, y: 10.5 }, { type: 'apple', x: 50, y: 10.5, R: 1000 }] }));
    const events: string[] = [];
    for (let k = 0; k < 60 && s.status === 'playing'; k++) {
      const before = snapshot(s);
      step(s, k === 0 ? DASH_R : RIGHT);
      events.push(...diffEvents(before, s));
    }
    expect(events).toEqual(['dash', 'hungry', 'starve']); // 대시로 몸이 10% 아래로 내려가 경고음도 난다
  });
});

describe('대시 레벨 16: 대시', () => {
  const L16 = LEVELS.find((l) => l.id === 16)!;
  const apple = L16.entities.find((e) => e.type === 'apple') as { x: number; R: number };

  it('정답(대시 두 번)으로 클리어된다', () => {
    const ins = decodeInputs(SOLUTIONS[16]);
    expect(ins.filter((i) => i.dash).length).toBe(2);
    const s = runInputs(L16, SOLUTIONS[16]);
    expect(s.status).toBe('won');
    expect(s.hero.body).toBe(1); // 먹어서 회복
  });

  it('대시 없이는 제시간에 못 먹는다: 곧장 걸어가도 닿기 전에 썩는다', () => {
    const s = createState(L16);
    run(s, 2000, RIGHT);
    expect(s.status).toBe('failed');
    expect(s.failReason).toBe('rotten');
    expect(s.hero.x).toBeGreaterThan(apple.x - 0.7 - 2.5); // 거의 다 와서 썩는다
    expect(s.hero.x).toBeLessThan(apple.x - 0.7);
    // 정답에서 대시만 빼도 실패한다
    const plain = encodeInputs(decodeInputs(SOLUTIONS[16]).map((i) => ({ dx: i.dx, dy: i.dy })));
    expect(runInputs(L16, plain, 3600).status).toBe('failed');
  });

  it('대시 횟수에 따라: 0번 실패, 1번 아슬아슬, 2번·3번 넉넉 (많이 쓸수록 사과는 싱싱하고 몸은 줄어든 채 도착)', () => {
    const go = (n: number) => {
      const s = createState(L16);
      let used = 0, minBody = 1;
      while (s.status === 'playing' && s.steps < 2000) {
        const dash = used < n && s.hero.dash === 0;
        if (dash) used++;
        step(s, dash ? DASH_R : RIGHT);
        if (s.status === 'playing') minBody = Math.min(minBody, s.hero.body);
      }
      return { status: s.status, fresh: s.fruits[0].eatenRatio ?? 0, minBody };
    };
    const r = [0, 1, 2, 3].map(go);
    expect(r.map((x) => x.status)).toEqual(['failed', 'won', 'won', 'won']);
    expect(r[1].fresh).toBeLessThan(0.1);
    expect(r[2].fresh).toBeGreaterThan(0.25);
    expect(r[3].fresh).toBeGreaterThan(r[2].fresh);
    expect(r[3].minBody).toBeLessThan(r[2].minBody);
    expect(r[3].minBody).toBeGreaterThan(0);
  });

  it('오답(대시 안 씀, 그냥 기다림)은 실패한다', () => {
    const wrong = WRONG_PATHS.filter((w) => w.level === 16);
    expect(wrong.map((w) => w.name)).toEqual(['대시 안 씀(걷기만)', '그냥 기다림']);
    for (const w of wrong) expect(runInputs(L16, w.inputs, 3600).status).toBe('failed');
  });
});

describe('대시 레벨 17: 마지막 한 입 (유예 중 먹기)', () => {
  const L17 = LEVELS.find((l) => l.id === 17)!;
  const time = L17.hunger!.time!;
  /** t초에 대시하고 계속 오른쪽으로 */
  const dashAt = (t: number) => {
    const s = createState(L17);
    const at = Math.round(t * 60);
    while (s.status === 'playing' && s.steps < 2000) step(s, s.steps === at ? DASH_R : RIGHT);
    return s;
  };

  it('정답: 몸이 거의 다했을 때 대시해서, 몸이 0 인 채로(유예 중에) 사과를 먹고 살아난다', () => {
    const s = createState(L17);
    let dashBody = -1, bodyBeforeEat = -1, dashLeftAtEat = -1;
    for (const i of decodeInputs(SOLUTIONS[17])) {
      const before = s.hero.body;
      if (i.dash) dashBody = before;
      step(s, i);
      if (s.fruits[0].stage === 'eaten' && bodyBeforeEat < 0) {
        bodyBeforeEat = before;
        dashLeftAtEat = s.hero.dash;
      }
    }
    expect(s.status).toBe('won');
    expect(dashBody).toBeLessThan(DASH_COST); // 대시 한 번으로 죽는 상황에서 대시했다
    expect(bodyBeforeEat).toBe(0); // 먹기 직전 몸은 0
    expect(dashLeftAtEat).toBeGreaterThan(0); // 아직 대시가 유지되는 중이었다
    expect(s.hero.body).toBe(1);
    expect(s.time).toBeGreaterThan(time); // 걷기만 해서는 살아 있을 수 없는 시각에 먹었다
  });

  it('대시 없이 걷기만 하면 사과 3타일 앞에서 굶는다', () => {
    const s = run(createState(L17), 2000, RIGHT);
    expect(s.failReason).toBe('starved');
    const apple = L17.entities.find((e) => e.type === 'apple') as { x: number };
    expect(apple.x - 0.7 - s.hero.x).toBeGreaterThan(2.5);
    expect(apple.x - 0.7 - s.hero.x).toBeLessThan(4);
  });

  it('대시할 때가 맞아야 한다: 4.4초 전에 쓰면 굶고, 그 뒤 0.5~0.7초 사이만 통한다', () => {
    const ok: number[] = [];
    for (let t = 0; t <= time + 0.2; t += 0.05) if (dashAt(t).status === 'won') ok.push(t);
    const first = ok[0], last = ok[ok.length - 1];
    expect(first).toBeGreaterThan(4.3);
    expect(first).toBeLessThan(4.5);
    expect(last).toBeLessThanOrEqual(time);
    expect(last - first).toBeGreaterThan(0.5);
    expect(last - first).toBeLessThan(0.7);
    // 그 사이는 빠짐없이 통한다
    expect(ok.length).toBe(Math.round((last - first) / 0.05) + 1);
    // 통하는 때의 몸은 모두 대시 비용보다 적다 (대시 한 번으로 죽는 상황)
    expect(1 - first / time).toBeLessThan(DASH_COST);
  });

  it('일찍 대시할수록 덜 간다: 처음에 쓰면 걷기만 할 때보다도 먼저 굶는다', () => {
    const walk = run(createState(L17), 2000, RIGHT);
    const early = dashAt(0), mid = dashAt(2.5);
    for (const s of [early, mid]) expect(s.failReason).toBe('starved');
    expect(early.hero.x).toBeLessThan(walk.hero.x);
    expect(mid.hero.x).toBeLessThan(walk.hero.x);
  });

  it('대시를 두 번 써도 안 된다 (어느 두 시각에 쓰든 굶는다, 0.25초 간격으로 모두 확인)', () => {
    for (let a = 0; a <= 4.25; a += 0.25) {
      for (let b = a + DASH_TIME; b <= time + 0.5; b += 0.25) {
        const s = createState(L17);
        const sa = Math.round(a * 60), sb = Math.round(b * 60);
        while (s.status === 'playing' && s.steps < 2000) step(s, s.steps === sa || s.steps === sb ? DASH_R : RIGHT);
        expect(s.status, `dash at ${a}, ${b}`).toBe('failed');
      }
    }
  });

  it('오답(대시 안 씀, 처음부터 대시, 너무 일찍 대시, 그냥 기다림)은 모두 굶는다', () => {
    const wrong = WRONG_PATHS.filter((w) => w.level === 17);
    expect(wrong.length).toBe(4);
    for (const w of wrong) {
      const s = runInputs(L17, w.inputs, 3600);
      expect(s.status).toBe('failed');
      expect(s.failReason).toBe('starved');
    }
  });
});
