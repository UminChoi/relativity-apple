// 계량 텐서 계층: ds² = −N² dt² + g_ij dx^i dx^j 에서 길이·고유시간·속도·경로 적분이 나온다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { routeInfo } from '../src/render/analysis';
import { DT, HERO_BASE_SIZE, HERO_SPEED } from '../src/sim/constants';
import { spaceAt, timeAt } from '../src/sim/field';
import {
  areaScale, clockAlong, coordSize, coordTimeStep, coordVelocity, det, dot, intervalSq, inverse, lapseAt, lengthScale, metricAt, norm,
  properLength, properTime, properTimeAt, travelTime, type Sym2,
} from '../src/sim/metric';
import { createState, step } from '../src/sim/sim';
import { fruitSizeAt, heroSizeAt } from '../src/sim/world';
import { roomLevel } from './helpers';

const level = roomLevel(40, 20, {
  time: [{ shape: 'rect', pos: [30, 10], size: [6, 40], strength: 2, falloff: 3 }],
  space: [
    { shape: 'circle', pos: [10, 10], size: 2, strength: 2, falloff: 3 },
    { shape: 'rect', pos: [22, 10], size: [4, 40], strength: 0.5, falloff: 2 },
  ],
  entities: [{ type: 'player', x: 3, y: 10 }],
});

describe('텐서 연산', () => {
  const g: Sym2 = { xx: 4, xy: 1, yy: 3 }; // 등방이 아닌 대칭 텐서
  it('내적·노름·행렬식·역이 일반 대칭 텐서에서 성립한다', () => {
    expect(dot(g, 1, 2, 3, -1)).toBe(4 * 3 + 1 * (1 * -1 + 2 * 3) + 3 * 2 * -1);
    expect(norm(g, 1, 0)).toBe(2);
    expect(norm(g, 0, 1)).toBeCloseTo(Math.sqrt(3), 12);
    expect(det(g)).toBe(11);
    const inv = inverse(g);
    // g^ik g_kj = δ^i_j
    expect(inv.xx * g.xx + inv.xy * g.xy).toBeCloseTo(1, 12);
    expect(inv.xx * g.xy + inv.xy * g.yy).toBeCloseTo(0, 12);
    expect(inv.xy * g.xy + inv.yy * g.yy).toBeCloseTo(1, 12);
    expect(areaScale(g)).toBeCloseTo(Math.sqrt(11), 12);
    expect(lengthScale(g)).toBeCloseTo(Math.pow(11, 0.25), 12);
  });

  it('좌표 속도는 어느 방향에서나 고유 속력이 v 가 되게 정규화된다', () => {
    for (const [ux, uy] of [[1, 0], [0, 1], [1, 1], [-1, 1], [2, -5]]) {
      const [vx, vy] = coordVelocity(g, ux, uy, 5);
      expect(norm(g, vx, vy)).toBeCloseTo(5, 12);
      expect(vx * uy - vy * ux).toBeCloseTo(0, 12); // 방향은 입력 그대로
    }
    expect(coordVelocity(g, 0, 0, 5)).toEqual([0, 0]);
  });

  it('간격 ds² = −N² dt² + g_ij dx^i dx^j, 고유시간 dτ = √(−ds²) (c = 1), 속도 항이 없으면 N dt', () => {
    expect(intervalSq(0.5, g, 2, 0, 0)).toBe(-1);
    expect(intervalSq(0.5, g, 2, 1, 0)).toBe(3);
    expect(properTime(0.5, g, 2, 0, 0, 1)).toBe(1);
    expect(properTime(2, g, 3, 1, 0, 1)).toBeCloseTo(Math.sqrt(36 - 4), 12); // 움직이면 덜 흐른다 (c = 1 일 때)
    expect(properTime(2, g, 3, 1, 0)).toBe(6); // 게임 규칙: c = ∞, 속도와 무관
    expect(properTime(0.25, g, 1 / 60)).toBe(0.25 / 60);
  });
});

describe('장에서 만든 계량', () => {
  const s = createState(level);
  it('lapse N = T, g_ij = S² δ_ij 이고 길이 배율은 S 와 정확히 같다', () => {
    for (let x = 1.3; x < 39; x += 1.9) for (let y = 1.1; y < 19; y += 2.3) {
      const g = metricAt(s, x, y), S = spaceAt(s, x, y);
      expect(lapseAt(s, x, y)).toBe(timeAt(s, x, y));
      expect(g).toEqual({ xx: S * S, xy: 0, yy: S * S });
      expect(lengthScale(g)).toBe(S);
      expect(areaScale(g)).toBe(S * S);
    }
  });

  it('주인공·사과의 좌표 크기 = 기준 크기 / S: 고유 길이로 잰 크기는 어디서나 같다', () => {
    for (const [x, y] of [[3, 10], [10, 10], [13.5, 10], [22, 5], [19.2, 10]]) {
      const g = metricAt(s, x, y), size = heroSizeAt(s, x, y);
      expect(size).toBe(HERO_BASE_SIZE / spaceAt(s, x, y));
      expect(norm(g, size, 0)).toBeCloseTo(HERO_BASE_SIZE, 12);
      expect(norm(g, 0, size)).toBeCloseTo(HERO_BASE_SIZE, 12);
      expect(fruitSizeAt(s, x, y)).toBe(coordSize(g, 0.6));
    }
    expect(heroSizeAt(s, 10, 10)).toBe(0.4);
    expect(heroSizeAt(s, 22, 10)).toBe(1.6);
  });

  it('한 스텝의 변위를 그 자리의 계량으로 재면 8방향 모두 고유 속력 5 (좌표 속력은 5 / S)', () => {
    for (const [x, y] of [[4, 4], [10, 10], [12.9, 10.4], [22, 10], [19.5, 6]]) {
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        if (!dx && !dy) continue;
        const t = createState({ ...level, entities: [{ type: 'player', x, y }] });
        const g = metricAt(t, x, y);
        const n = Math.hypot(dx, dy);
        [t.hero.vx, t.hero.vy] = [(dx / n) * HERO_SPEED, (dy / n) * HERO_SPEED]; // 이미 그쪽으로 걷던 중 (관성은 따로 본다)
        step(t, { dx, dy });
        const mx = t.hero.x - x, my = t.hero.y - y;
        expect(norm(g, mx, my) / DT).toBeCloseTo(HERO_SPEED, 9);
        expect(Math.hypot(mx, my) / DT).toBeCloseTo(HERO_SPEED / spaceAt(t, x, y), 9);
      }
    }
  });

  it('고유시간: 좌표시간 dt = dτ주인공 / N(주인공), 엔티티는 N(엔티티) dt → 기획서의 dt × T(e) / T(주인공)', () => {
    for (const [hx, ex] of [[3, 30], [30, 3], [30, 30], [3, 3], [25.5, 31]]) {
      const dt = coordTimeStep(s, hx, 10);
      expect(properTimeAt(s, hx, 10, dt)).toBeCloseTo(DT, 15); // 주인공 자신은 항상 DT
      expect(properTimeAt(s, ex, 10, dt)).toBeCloseTo((DT * timeAt(s, ex, 10)) / timeAt(s, hx, 10), 15);
    }
  });
});

describe('경로 적분', () => {
  const s = createState(level);
  it('밀도가 일정한 곳에서 고유 길이 = S × 좌표 길이', () => {
    expect(properLength(s, 2, 2, 5, 6)).toBeCloseTo(5, 9); // S = 1
    expect(properLength(s, 9, 10, 11, 10)).toBeCloseTo(4, 9); // S = 2 인 중심 영역
    expect(properLength(s, 21, 3, 23, 3)).toBeCloseTo(1, 9); // S = 0.5
    expect(properLength(s, 4, 4, 4, 4)).toBe(0);
  });

  it('밀도가 변하는 곳에서는 ∫ S dℓ 과 같고, 방향을 뒤집어도 같으며, 구간을 나눠 더해도 같다', () => {
    let fine = 0;
    const n = 20000;
    for (let k = 0; k < n; k++) fine += spaceAt(s, 3 + ((k + 0.5) * 22) / n, 10) * (22 / n);
    const L = properLength(s, 3, 10, 25, 10);
    expect(L).toBeCloseTo(fine, 3);
    expect(properLength(s, 25, 10, 3, 10)).toBeCloseTo(L, 9);
    expect(properLength(s, 3, 10, 12, 10) + properLength(s, 12, 10, 25, 10)).toBeCloseTo(L, 3);
    expect(L).toBeGreaterThan(22); // 밀도 높은 곳을 지나서 좌표 길이보다 길다
  });

  it('걷는 시간 = 고유 길이 / 5 이고, 실제로 걸어 보면 그 시간이 걸린다', () => {
    const t = createState(level);
    const predicted = travelTime(t, 3, 10, 25, 10);
    t.hero.vx = HERO_SPEED; // 이미 걷던 중
    let steps = 0;
    while (t.hero.x < 25 && steps < 5000) {
      step(t, { dx: 1, dy: 0 });
      steps++;
    }
    expect(steps * DT).toBeCloseTo(predicted, 1);
    expect(routeInfo(createState(level), 25, 10).seconds).toBeCloseTo(predicted, 12);
    expect(routeInfo(createState(level), 25, 10).length).toBeCloseTo(predicted * HERO_SPEED, 12);
  });

  it('걷는 동안 시계가 가는 시간 = ∫ N(시계) / N(주인공 위치) dτ: 시간이 빠른 곳을 걷는 동안에는 덜 간다', () => {
    // 시계는 T = 1 인 곳(3, 3). 구간 27~33 은 T = 2 인 중심 영역, S = 1
    expect(clockAlong(s, 28, 5, 32, 5, 3, 3)).toBeCloseTo(4 / HERO_SPEED / 2, 9);
    expect(clockAlong(s, 2, 2, 6, 2, 3, 3)).toBeCloseTo(4 / HERO_SPEED, 9);
    // 시계도 같은 곳에 있으면 주인공 시간과 같다
    expect(clockAlong(s, 28, 5, 32, 5, 30, 8)).toBeCloseTo(travelTime(s, 28, 5, 32, 5), 9);
    // 실제 시뮬레이션과 비교: 사과를 두고 걸어 본다
    const t = createState({ ...level, entities: [{ type: 'player', x: 20, y: 3 }, { type: 'apple', x: 3, y: 17, R: 100 }] });
    const predicted = clockAlong(t, 20, 3, 34, 3, 3, 17);
    t.hero.vx = HERO_SPEED; // 이미 걷던 중
    while (t.hero.x < 34) step(t, { dx: 1, dy: 0 });
    expect(100 - t.fruits[0].fresh).toBeCloseTo(predicted, 1);
  });
});

describe('구조: 시뮬레이션과 화면은 장을 계량 계층을 통해서만 쓴다', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  it('sim.ts, world.ts, camera.ts, particles.ts 는 timeAt·spaceAt 을 직접 부르지 않는다', () => {
    for (const f of ['../src/sim/sim.ts', '../src/sim/world.ts', '../src/render/camera.ts', '../src/render/particles.ts']) {
      expect(read(f), f).not.toMatch(/\b(timeAt|spaceAt)\b/);
      expect(read(f), f).toMatch(/from '(\.|\.\.\/sim)\/metric'/);
    }
  });
});
