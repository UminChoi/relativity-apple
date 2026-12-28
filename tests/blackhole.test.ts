// 블랙홀 레벨: 등방 좌표의 슈바르츠실트 계량. u = a/ρ, N = (1−u)/(1+u), g_ij = (1+u)⁴ δ_ij.
import { describe, expect, it } from 'vitest';
import { bestRoute } from '../scripts/optimal';
import { LEVELS } from '../src/levels/levels';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { fruitTimers, routeInfo, timeRatioAt } from '../src/render/analysis';
import { followCamera } from '../src/render/camera';
import { DT, HERO_BASE_SIZE, HERO_SPEED, HOLE_U_MAX } from '../src/sim/constants';
import { fieldBounds, holePotential, holeU, spaceAt, timeAt } from '../src/sim/field';
import { clockAlong, lapseAt, metricAt, norm, properLength } from '../src/sim/metric';
import { createState, step } from '../src/sim/sim';
import type { EntityDef, HoleDef } from '../src/sim/types';
import { heroSizeAt } from '../src/sim/world';
import { roomLevel, runInputs } from './helpers';

const L15 = LEVELS.find((l) => l.id === 15)!;
const hole = L15.holes![0];
const [cx, cy] = hole.pos;
const a = hole.horizon;
const N_MIN = (1 - HOLE_U_MAX) / (1 + HOLE_U_MAX);
const S_MAX_HOLE = (1 + HOLE_U_MAX) ** 2;

describe('블랙홀의 장', () => {
  const s = createState(L15);

  it('inner 안쪽에서는 식 그대로: u = a/ρ, N = (1−u)/(1+u), S = (1+u)², g_ij = S² δ_ij', () => {
    for (const rho of [1.8, 2, 2.5, 3, 4, 5, 6]) {
      for (const ang of [0.3, 2.1, 4]) {
        const x = cx + rho * Math.cos(ang), y = cy + rho * Math.sin(ang);
        const u = a / rho;
        expect(holePotential(hole, x, y)).toBeCloseTo(u, 12);
        expect(timeAt(s, x, y)).toBeCloseTo((1 - u) / (1 + u), 12);
        expect(spaceAt(s, x, y)).toBeCloseTo((1 + u) ** 2, 12);
        expect(metricAt(s, x, y).xx).toBeCloseTo((1 + u) ** 4, 10);
        expect(metricAt(s, x, y).xy).toBe(0);
      }
    }
  });

  it('중심에 가까울수록 시간은 느려지고(N ↓) 공간 밀도는 커진다(S ↑), 단조롭게', () => {
    let prevN = 0, prevS = Infinity;
    for (let rho = 0.05; rho <= hole.outer + 1; rho += 0.05) {
      const N = timeAt(s, cx + rho, cy), S = spaceAt(s, cx + rho, cy);
      expect(N).toBeGreaterThanOrEqual(prevN);
      expect(S).toBeLessThanOrEqual(prevS);
      prevN = N;
      prevS = S;
    }
    expect(timeAt(s, cx + 1.7, cy)).toBeLessThan(0.07);
    expect(spaceAt(s, cx + 1.7, cy)).toBeGreaterThan(3.5);
  });

  it('수치 폭주 방지: 중심과 지평선 안쪽에서도 유한하고 N > 0, 상한에 닿은 뒤로는 일정하다', () => {
    for (const [x, y] of [[cx, cy], [cx + 1e-12, cy], [cx + 0.5, cy - 0.3], [cx + a, cy], [cx, cy + a * 1.05]]) {
      expect(holeU(L15, x, y)).toBe(HOLE_U_MAX);
      expect(timeAt(s, x, y)).toBeCloseTo(N_MIN, 12);
      expect(spaceAt(s, x, y)).toBeCloseTo(S_MAX_HOLE, 12);
      expect(Number.isFinite(lapseAt(s, x, y) * metricAt(s, x, y).xx)).toBe(true);
    }
    // 상한에 닿는 반지름 a / u_max 에서 끊기지 않고 이어진다
    const r = a / HOLE_U_MAX;
    expect(timeAt(s, cx + r + 1e-6, cy)).toBeCloseTo(timeAt(s, cx + r - 1e-6, cy), 4);
    expect(N_MIN).toBeGreaterThan(0);
    expect(N_MIN).toBeLessThan(0.06);
    const b = fieldBounds(L15);
    expect(b.tMin).toBeLessThan(N_MIN);
    expect(b.sMax).toBeGreaterThan(S_MAX_HOLE);
    // 중심을 지나는 경로 적분도 유한하다
    expect(properLength(s, cx - 3, cy, cx + 3, cy)).toBeLessThan(6 * S_MAX_HOLE);
    expect(Number.isFinite(clockAlong(s, cx - 3, cy, cx + 3, cy, 3, 3))).toBe(true);
  });

  it('outer 바깥은 평평하고(N = 1, S = 1), inner~outer 사이는 부드럽게 이어진다', () => {
    expect(timeAt(s, cx - hole.outer, cy)).toBe(1);
    expect(spaceAt(s, cx - hole.outer - 3, cy)).toBe(1);
    expect(timeAt(s, 2.5, 10)).toBe(1);
    let prev = holePotential(hole, cx - hole.inner + 0.01, cy);
    for (let rho = hole.inner; rho <= hole.outer + 0.01; rho += 0.01) {
      const u = holePotential(hole, cx - rho, cy);
      expect(Math.abs(u - prev)).toBeLessThan(0.002);
      expect(u).toBeLessThanOrEqual(prev + 1e-12);
      prev = u;
    }
    expect(prev).toBe(0);
  });

  it('잘못 정의한 블랙홀은 거부한다', () => {
    const bad = (h: HoleDef) => () => createState(roomLevel(30, 30, { holes: [h] }));
    expect(bad({ pos: [15, 15], horizon: 0, inner: 5, outer: 9 })).toThrow();
    expect(bad({ pos: [15, 15], horizon: 2, inner: 2.1, outer: 9 })).toThrow(); // 상한에 닿는 반지름이 inner 밖
    expect(bad({ pos: [15, 15], horizon: 1, inner: 5, outer: 6 })).toThrow(); // 감쇠 구간이 2타일보다 짧음
    expect(bad({ pos: [15, 15], horizon: 1, inner: 5, outer: 9 })).not.toThrow();
  });
});

describe('블랙홀의 효과 (주인공 기준)', () => {
  const far: [number, number] = [3, 3];
  const deep: [number, number] = [cx - 2, cy]; // u = 0.75, N = 1/7
  const lv = (hero: [number, number], apple: [number, number]): typeof L15 => ({
    ...L15,
    entities: [{ type: 'player', x: hero[0], y: hero[1] }, { type: 'apple', x: apple[0], y: apple[1], R: 1000 }],
  });
  const rotPerSecond = (hero: [number, number], apple: [number, number]) => {
    const s = createState(lv(hero, apple));
    for (let i = 0; i < 60; i++) step(s, { dx: 0, dy: 0 });
    return 1000 - s.fruits[0].fresh;
  };

  it('깊은 곳에 있으면 바깥세상이 1/N = 7배로 흐른다', () => {
    expect(timeAt(createState(L15), ...deep)).toBeCloseTo(1 / 7, 12);
    expect(rotPerSecond(deep, far)).toBeCloseTo(7, 9);
  });

  it('깊은 곳의 사과는 멀리서 보면 N = 1/7 배로 천천히 썩고, 옆에 가면 1배다', () => {
    expect(rotPerSecond(far, deep)).toBeCloseTo(1 / 7, 9);
    expect(rotPerSecond([deep[0] - 0.4, deep[1]], [deep[0] - 0.4, deep[1] + 0.5])).toBeCloseTo(1, 1);
    expect(rotPerSecond(far, [3, 17])).toBeCloseTo(1, 9);
  });

  it('깊은 곳에서 주인공은 작아지고 좌표로는 느려지지만, 고유 길이로 잰 크기와 속력은 그대로다', () => {
    const s = createState(lv(deep, far));
    const S = spaceAt(s, ...deep);
    expect(S).toBeCloseTo(1.75 ** 2, 12);
    expect(heroSizeAt(s, ...deep)).toBeCloseTo(HERO_BASE_SIZE / S, 12);
    const g = metricAt(s, ...deep);
    step(s, { dx: -1, dy: 0 });
    const moved = deep[0] - s.hero.x;
    expect(moved / DT).toBeCloseTo(HERO_SPEED / S, 9);
    expect(norm(g, moved, 0) / DT).toBeCloseTo(HERO_SPEED, 9);
    // 화면상 크기는 그대로 (카메라가 S 만큼 확대)
    const flat = createState(lv(far, deep));
    expect(heroSizeAt(s, s.hero.x, s.hero.y) * followCamera(s, 1280, 720).scale).toBeCloseTo(heroSizeAt(flat, ...far) * followCamera(flat, 1280, 720).scale, 6);
  });

  it('지평선 쪽으로 갈수록 길이 멀어진다: 고유 길이 ∫(1+a/ρ)² dρ = [ρ + 2a ln ρ − a²/ρ]', () => {
    const s = createState(L15);
    const F = (r: number) => r + 2 * a * Math.log(r) - (a * a) / r;
    expect(properLength(s, cx - 6, cy, cx - 2, cy)).toBeCloseTo(F(6) - F(2), 3);
    expect(properLength(s, cx - 6, cy, cx - 2, cy)).toBeGreaterThan(4 * 1.9);
    // 분석 모드의 경로 정보: 주인공 자리에서 사과까지
    const info = routeInfo(s, 19, 10);
    expect(info.length).toBeGreaterThan(16.5 * 1.2);
    expect(info.seconds).toBeCloseTo(info.length / HERO_SPEED, 12);
    // 가는 동안 깊은 곳의 사과 시계는 주인공 시계보다 훨씬 덜 간다
    expect(info.clock).toBeLessThan(info.seconds * 0.35);
  });

  it('분석 모드: 멀리서 본 깊은 사과의 남은 시간은 고유시간의 7배로 표시된다', () => {
    const s = createState(L15);
    const apple = s.fruits[0];
    expect(timeRatioAt(s, apple.x, apple.y)).toBeCloseTo(1 / 7, 9);
    expect(fruitTimers(s, apple)!.fresh).toBeCloseTo(apple.R * 7, 9);
  });
});

describe('블랙홀 레벨', () => {
  const ent = <K extends EntityDef['type']>(type: K) => L15.entities.find((e) => e.type === type) as Extract<EntityDef, { type: K }>;
  const apple = ent('apple'), seed = ent('seed'), player = ent('player');

  it('정답: 깊은 사과를 먹고 그 자리에서 씨앗을 기다렸다 올라오면 클리어 (30초 이내, 둘 다 25% 이상)', () => {
    const s = runInputs(L15, SOLUTIONS[15]);
    expect(s.status).toBe('won');
    expect(s.steps / 60).toBeLessThan(30);
    for (const f of s.fruits) expect(f.eatenRatio!).toBeGreaterThanOrEqual(0.25);
  });

  it('정답 경로에서 주인공은 N < 0.2, S > 2.8 인 곳까지 내려가고, 거기서 기다리는 동안 씨앗은 주인공 시간의 6배 넘게 자란다', () => {
    const s = createState(L15);
    let minN = 1, maxS = 1;
    const growth: number[] = [];
    let prev = s.fruits[1].growLeft;
    for (const tok of SOLUTIONS[15].split(' ')) {
      const n = Number(tok.replace(/^[A-Z]+/, '')), d = tok.replace(/\d+$/, '');
      const inp = { dx: d.includes('R') ? 1 : d.includes('L') ? -1 : 0, dy: d.includes('U') ? -1 : d.includes('D') ? 1 : 0 };
      for (let i = 0; i < n && s.status === 'playing'; i++) {
        step(s, inp);
        minN = Math.min(minN, timeAt(s, s.hero.x, s.hero.y));
        maxS = Math.max(maxS, spaceAt(s, s.hero.x, s.hero.y));
        if (d === 'W' && s.fruits[1].stage === 'seed') growth.push((prev - s.fruits[1].growLeft) / DT);
        prev = s.fruits[1].growLeft;
      }
    }
    expect(minN).toBeLessThan(0.2);
    expect(maxS).toBeGreaterThan(2.8);
    expect(growth.length).toBeGreaterThan(200);
    expect(Math.min(...growth)).toBeGreaterThan(6);
  });

  it('오답: 멀리서 씨앗을 기다리면 깊은 사과가 썩고, 싹이 튼 뒤에도 머물면 새 사과가 썩는다', () => {
    // 썩어서 실패하는 두 오답 (굶어서 실패하는 오답은 tests/hunger.test.ts)
    const wrong = WRONG_PATHS.filter((w) => w.level === 15 && !w.name.includes('굶음'));
    expect(wrong.length).toBe(2);
    // 분해를 끄고 보면 둘 다 사과가 썩어서 실패한다 (멀리서 기다리는 쪽은 분해를 켜면 그보다 먼저 굶는다)
    const free = { ...L15, hunger: { time: Infinity } };
    for (const w of wrong) {
      expect(runInputs(L15, w.inputs, 3600).status).toBe('failed');
      const s = runInputs(free, w.inputs, 3600);
      expect(s.status).toBe('failed');
      expect(s.failReason).toBe('rotten');
    }
    expect(runInputs(free, wrong[0].inputs, 3600).fruits[0].stage).toBe('rotten');
    expect(runInputs(free, wrong[1].inputs, 3600).fruits[1].stage).toBe('rotten');
  });

  it('수치: 깊은 사과는 평평한 곳이라면 닿기 전에 썩을 신선도지만, 최선으로 가면 55% 넘게 남는다', () => {
    const s = createState(L15);
    const toApple = bestRoute(s, [player.x, player.y], [apple.x, apple.y], timeAt(s, apple.x, apple.y), () => true, 0.4);
    expect(toApple.heroTime).toBeGreaterThan(apple.R * 1.5); // 주인공 시간으로는 R 보다 훨씬 오래 걸린다
    expect(toApple.cost).toBeLessThan(apple.R * 0.45); // 사과 시계로는 조금밖에 안 간다
    // 멀리서(N = 1) 기다리면: 사과는 주인공 시간 R / N(사과) 초 뒤에 썩는데 씨앗은 G 초가 걸린다
    expect(apple.R / timeAt(s, apple.x, apple.y)).toBeLessThan(seed.G * 0.5);
  });

  it('수치: 싹이 트자마자 올라오면 새 사과가 40% 넘게 남고, 사과 자리에서 1.5초 더 머물면 최선으로 올라와도 썩는다', () => {
    const s = createState(L15);
    const out = bestRoute(s, [apple.x, apple.y], [seed.x, seed.y], timeAt(s, seed.x, seed.y));
    expect(out.cost).toBeLessThan(seed.R * 0.6);
    const linger = 1.5 * (timeAt(s, seed.x, seed.y) / timeAt(s, apple.x, apple.y));
    expect(linger + out.cost).toBeGreaterThan(seed.R * 1.1);
  });
});
