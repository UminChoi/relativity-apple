// 완료 기준: 주인공이 움직이면 시간 색조·입자 속도·카메라 배율이 끊김 없이 변하고, 주인공이 선 곳은 항상 평범한 색이다.
// 정지 중 분석 정보의 환산값도 여기서 확인한다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS } from '../src/levels/solutions';
import { fruitTimers, timeRatioAt, toHeroSeconds } from '../src/render/analysis';
import { followCamera, VIEW_TILES } from '../src/render/camera';
import { makeParticles, refreshRatios, stepParticles } from '../src/render/particles';
import { tintAlpha, tintColor } from '../src/render/tint';
import { timeAt, timeLog2At } from '../src/sim/field';
import { dashLimit } from '../src/sim/gravity';
import { createState, step } from '../src/sim/sim';
import { heroSizeAt } from '../src/sim/world';
import { roomLevel } from './helpers';

/** 스텝(1/60초)당 허용하는 최대 변화. 스위치 전환(0.5초)이 가장 빠른 변화다. */
const MAX_ALPHA_STEP = 0.12;
const MAX_ZOOM_STEP = 0.1; // log2

describe('시간 색조', () => {
  it('비율 1이면 완전히 투명하고(평범한 색), 1에서 멀수록 진하며, 따뜻한 색/차가운 색이 갈린다', () => {
    expect(tintColor(0)[3]).toBe(0);
    expect(tintAlpha(0.5)).toBeGreaterThan(tintAlpha(0.1));
    expect(tintAlpha(2)).toBeGreaterThan(tintAlpha(1));
    expect(tintAlpha(-1)).toBeCloseTo(tintAlpha(1), 12);
    const warm = tintColor(1), cool = tintColor(-1);
    expect(warm[0]).toBeGreaterThan(warm[2]);
    expect(cool[2]).toBeGreaterThan(cool[0]);
    // 0 근처에서 끊기지 않는다 (색이 바뀌는 지점에서는 투명)
    expect(tintAlpha(1e-6)).toBeLessThan(1e-5);
  });

  for (const level of LEVELS) {
    it(`레벨 ${level.id}: 정답 경로 내내 주인공 자리는 평범한 색이고, 색조·입자 비율·카메라가 스텝마다 조금씩만 변한다`, () => {
      const s = createState(level);
      const pts: [number, number][] = [];
      for (let y = 0.25; y < s.height; y += 0.5) for (let x = 0.25; x < s.width; x += 0.5) pts.push([x, y]);
      const rel = () => {
        const h = timeLog2At(s, s.hero.x, s.hero.y);
        return pts.map(([x, y]) => timeLog2At(s, x, y) - h);
      };
      let prev = rel();
      let cam = followCamera(s, 1280, 720);
      const screenSize = heroSizeAt(s, s.hero.x, s.hero.y) * cam.scale;
      for (const input of decodeInputs(SOLUTIONS[level.id])) {
        const hx = s.hero.x, hy = s.hero.y;
        step(s, input);
        // 주인공이 선 곳의 색조는 항상 0
        expect(tintColor(Math.log2(timeRatioAt(s, s.hero.x, s.hero.y)))[3]).toBe(0);
        const cur = rel();
        let worst = 0;
        for (let k = 0; k < cur.length; k++) worst = Math.max(worst, Math.abs(tintAlpha(cur[k]) - tintAlpha(prev[k])));
        // 블랙홀로 추락하는 동안(대시로도 못 나오는 선 안)에는 떨어지는 만큼 빨리 변한다. 그 밖에서는 언제나 같은 기준이다
        const falling = s.masses.some((m) => m.def.kind === 'hole' && Math.hypot(m.x - s.hero.x, m.y - s.hero.y) < dashLimit(m.def)!);
        expect(worst).toBeLessThan(falling ? 0.15 : MAX_ALPHA_STEP);
        prev = cur;
        const c = followCamera(s, 1280, 720);
        expect(Math.abs(Math.log2(c.scale / cam.scale))).toBeLessThan(falling ? 0.15 : MAX_ZOOM_STEP);
        // 화면상 크기는 그대로
        expect(heroSizeAt(s, s.hero.x, s.hero.y) * c.scale).toBeCloseTo(screenSize, 6);
        // 주인공의 화면 위치는 주인공이 움직인 만큼만 변한다. 확대·축소로는 변하지 않는다 (세상이 주인공을 중심으로 변한다)
        const base = 720 / VIEW_TILES;
        const shift = Math.hypot((s.hero.x - c.cx) * c.scale - (hx - cam.cx) * cam.scale, (s.hero.y - c.cy) * c.scale - (hy - cam.cy) * cam.scale);
        expect(shift).toBeLessThanOrEqual(Math.hypot(s.hero.x - hx, s.hero.y - hy) * base + 1e-6);
        cam = c;
      }
    });
  }
});

describe('입자', () => {
  const level = roomLevel(24, 9, {
    time: [{ shape: 'rect', pos: [18, 4.5], size: [4, 20], strength: 4, falloff: 2 }],
    entities: [{ type: 'player', x: 3, y: 4.5 }],
  });

  it('입자 속도는 T(입자 위치) / T(주인공 위치)에 비례한다', () => {
    const s = createState(level);
    const ps = makeParticles(s, undefined, 36); // (통계를 보려고 화면의 3개보다 많이)
    const heroT = timeAt(s, s.hero.x, s.hero.y);
    let fast = 0, checked = 0;
    for (let k = 0; k < 300; k++) {
      const before = ps.list.map((p) => ({ ...p }));
      stepParticles(ps, s);
      ps.list.forEach((p, i) => {
        const b = before[i];
        if (p.life !== b.life || p.vx !== b.vx) return; // 이번 스텝에 다시 태어난 입자
        const ratio = timeAt(s, b.x, b.y) / heroT;
        expect(p.age - b.age).toBeCloseTo(ratio / 60, 9); // 나이(쉬는 시간 포함)도 같은 비율로 먹는다
        if (b.age < 0) return; // 쉬는 중: 나타날 자리에서 기다린다
        if (ratio > 3.9) fast++;
        checked++;
        expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeCloseTo((Math.hypot(b.vx, b.vy) * ratio) / 60, 9);
      });
    }
    expect(checked).toBeGreaterThan(500);
    expect(fast).toBeGreaterThan(5);
  });

  it('주인공이 움직이면 세상 전체의 입자 속도 비율이 함께 변한다', () => {
    const s = createState(level);
    const ps = makeParticles(s);
    refreshRatios(ps, s);
    const r0 = ps.list.map((p) => p.ratio);
    s.hero.x = 18; // 시간이 4배 빠른 곳으로
    refreshRatios(ps, s);
    ps.list.forEach((p, i) => expect(p.ratio).toBeCloseTo(r0[i] / 4, 9));
  });
});

describe('분석 모드의 환산값', () => {
  const level = roomLevel(30, 9, {
    time: [{ shape: 'rect', pos: [24, 4.5], size: [6, 20], strength: 2, falloff: 2 }],
    entities: [
      { type: 'player', x: 3, y: 4.5 },
      { type: 'apple', x: 24, y: 2.5, R: 10 },
      { type: 'seed', x: 24, y: 6.5, G: 8, R: 6 },
      { type: 'apple', x: 6, y: 2.5, R: 10 },
    ],
  });

  it('시간 비율은 주인공의 현재 위치 대비 값이다', () => {
    const s = createState(level);
    expect(timeRatioAt(s, 24, 4.5)).toBeCloseTo(2, 9);
    expect(timeRatioAt(s, 3, 4.5)).toBeCloseTo(1, 9);
    s.hero.x = 24;
    expect(timeRatioAt(s, 24, 4.5)).toBeCloseTo(1, 9);
    expect(timeRatioAt(s, 3, 4.5)).toBeCloseTo(0.5, 9);
  });

  it('남은 시간은 주인공이 지금 자리에 가만히 있을 때 실제로 걸리는 초와 같다', () => {
    const s = createState(level);
    const [fast, seed, normal] = s.fruits;
    expect(fruitTimers(s, fast)!.fresh).toBeCloseTo(5, 9); // T=2 인 곳의 10초 = 주인공(T=1) 기준 5초
    expect(fruitTimers(s, normal)!.fresh).toBeCloseTo(10, 9);
    expect(fruitTimers(s, seed)).toMatchObject({ grow: 4, fresh: 3 });
    expect(toHeroSeconds(s, 1, 24, 4.5)).toBeCloseTo(0.5, 9);

    // 실제로 기다려 보면 표시한 시간에 썩는다
    const predicted = fruitTimers(s, fast)!.fresh;
    let steps = 0;
    while (s.status === 'playing' && steps < 2000) {
      step(s, { dx: 0, dy: 0 });
      steps++;
    }
    expect(s.status).toBe('failed');
    expect(steps / 60).toBeCloseTo(predicted, 1);
  });
});
