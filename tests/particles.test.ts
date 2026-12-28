// 떠다니는 입자(시간의 흐름을 보여 주는 흰 점)는 별똥별처럼 가끔 하나씩(COUNT 개 이하) 나타나 짧게 지나가고 사라진다.
// 맵 안에 갇혀 있지 않다: 화면 전체(네 귀퉁이, 맵 밖의 열린 공간, 경계벽 너머)에 고르게 생긴다. 하늘의 별도 화면 전체에 있다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { levelCamera, toWorld } from '../src/render/camera';
import { bodyAt, COSMOS_SIZE, COSMOS_TEXELS, locateBodies, makeCosmos, makeView } from '../src/render/cosmos';
import { HeroGridSolver, screenCoords } from '../src/render/grid';
import { COUNT, FADE, FADE_STEPS, GAP_MAX, GAP_MIN, LIFE_MAX, LIFE_MIN, makeParticles, particleAlpha, refitParticles, SEEN_MAX, stepParticles, type Particles, type Rect } from '../src/render/particles';
import { DT } from '../src/sim/constants';
import { lapseAt } from '../src/sim/metric';
import { createState } from '../src/sim/sim';

const level = (id: number) => createState(LEVELS.find((l) => l.id === id)!);
const W = 1280, H = 720;
const IDS = [1, 3, 6, 12, 15];
/** 화면에 보이는 월드 범위 */
const viewRect = (s: ReturnType<typeof level>): Rect => {
  const cam = levelCamera(s, W, H);
  const [x0, y0] = toWorld(cam, W, H, 0, 0), [x1, y1] = toWorld(cam, W, H, W, H);
  return { x0, y0, x1, y1 };
};
const inside = (r: Rect, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
/** 보이는(밝기 > 0) 입자를 사각형의 cols × rows 칸에 센 것을 into 에 더한다 */
const tally = (ps: Particles, r: Rect, cols: number, rows: number, into: number[]) => {
  for (const p of ps.list) {
    if (particleAlpha(p.age, p.life) === 0 || !inside(r, p.x, p.y)) continue;
    const c = Math.min(cols - 1, Math.floor(((p.x - r.x0) / (r.x1 - r.x0)) * cols)), q = Math.min(rows - 1, Math.floor(((p.y - r.y0) / (r.y1 - r.y0)) * rows));
    into[q * cols + c]++;
  }
};

/** 분포와 수명의 통계를 볼 때 쓰는 입자 수 (실제 화면의 COUNT 개로는 표본이 너무 적다. 놓는 방법은 같다) */
const N = 36;
const many = (s: ReturnType<typeof level>, r: Rect) => makeParticles(s, r, N);
const shownIn = (ps: Particles, r: Rect) => ps.list.filter((p) => particleAlpha(p.age, p.life) > 0 && inside(r, p.x, p.y)).length;

describe('떠다니는 입자: 별똥별처럼 가끔 하나씩, 짧게 나타났다 사라진다', () => {
  it('개수: 맵 크기·화면 넓이와 상관없이 COUNT = 3 개. 화면에 한 번에 보이는 것은 0~3개', () => {
    expect(COUNT).toBe(3);
    for (const id of IDS) {
      const s = level(id), r = viewRect(s), ps = makeParticles(s, r);
      expect(ps.list.length).toBe(COUNT);
      for (let k = 0; k < 3000; k++) {
        stepParticles(ps, s, r);
        expect(shownIn(ps, r)).toBeLessThanOrEqual(3);
      }
    }
    // 화면이 축소되는 레벨 12 (주인공 자리의 밀도 0.5) 도, 넓은 레벨 3 도 같은 수
    expect(makeParticles(level(12), viewRect(level(12))).list.length).toBe(3);
    // 26번(화면당 36개)의 1/10 이하
    expect(COUNT / 36).toBeLessThan(0.1);
  });

  it('드문드문: 평탄한 레벨에서 10분 동안 — 절반쯤은 하나도 없고, 평균 한 개가 안 되며, 셋이 함께 보이는 때는 드물다', () => {
    const s = level(1), r = viewRect(s), ps = makeParticles(s, r);
    const hist = [0, 0, 0, 0];
    const STEPS = 36000;
    for (let k = 0; k < STEPS; k++) {
      stepParticles(ps, s, r);
      hist[shownIn(ps, r)]++;
    }
    const mean = (hist[1] + 2 * hist[2] + 3 * hist[3]) / STEPS;
    expect(hist[0] / STEPS).toBeGreaterThan(0.4);
    expect(hist[0] / STEPS).toBeLessThan(0.75); // 그래도 가끔은 나온다
    expect(mean).toBeGreaterThan(0.3);
    expect(mean).toBeLessThan(0.8);
    expect(hist[3] / STEPS).toBeLessThan(0.03);
    // 기대값: 입자마다 (수명) / (수명 + 쉬는 시간) 만큼 보인다
    const lifeMean = (LIFE_MIN + LIFE_MAX) / 2, gapMean = (GAP_MIN + GAP_MAX) / 2;
    expect(mean).toBeCloseTo((COUNT * lifeMean) / (lifeMean + gapMean), 0);
  });

  it('나타나는 간격이 불규칙하다: 쉬는 시간이 1.5~7초 사이에서 번번이 다르다', () => {
    const s = level(1), r = viewRect(s), ps = makeParticles(s, r);
    const gaps: number[] = [];
    let last = -1;
    for (let k = 0; k < 36000; k++) {
      const before = ps.list.map((p) => p.age);
      stepParticles(ps, s, r);
      ps.list.forEach((p, i) => {
        if (before[i] < 0 && p.age >= 0) {
          if (last >= 0) gaps.push((k - last) * DT);
          last = k;
        }
        if (p.age < 0) expect(p.age).toBeGreaterThanOrEqual(-GAP_MAX - 1e-9);
      });
    }
    expect(gaps.length).toBeGreaterThan(200);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    expect(mean).toBeGreaterThan(1);
    expect(mean).toBeLessThan(3);
    expect(sd / mean).toBeGreaterThan(0.5); // 고르지 않다
    expect(Math.max(...gaps)).toBeGreaterThan(mean * 2.5);
  });

  it('언제나 같은 배치로 시작하고, 나이는 저마다 다르다 (한꺼번에 나타나거나 사라지지 않는다)', () => {
    const s = level(3), r = viewRect(s);
    expect(many(s, r).list).toEqual(many(s, r).list);
    const ps = many(s, r);
    // 처음부터 보이는 것은 일부뿐이고(나머지는 쉬는 중), 쉬는 정도도 저마다 다르다
    const shown = ps.list.filter((p) => p.age >= 0).length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(N / 2);
    expect(new Set(ps.list.map((p) => Math.round(p.age * 10))).size).toBeGreaterThan(N / 2);
    // 스텝마다 다시 태어나는 수: 한 번에 몰리지 않는다
    let most = 0, total = 0;
    for (let k = 0; k < 600; k++) {
      const lives = ps.list.map((p) => p.life);
      stepParticles(ps, s, r);
      const born = ps.list.filter((p, i) => p.life !== lives[i]).length;
      most = Math.max(most, born);
      total += born;
    }
    expect(most).toBeLessThanOrEqual(5);
    expect(total).toBeGreaterThan(N); // 10초 동안 입자마다 한두 번 (수명 0.6~1.5초 + 쉬는 시간 1.5~7초)
  });

  it('밝기: 서서히 나타남 → 유지 → 서서히 사라짐, 네 단계. 수명이 끝나면 0', () => {
    const life = 1;
    const seen = new Set<number>();
    let prev = 0, rising = true;
    for (let k = 0; k <= 1000; k++) {
      const a = particleAlpha((k / 1000) * life * 0.9999, life);
      seen.add(a);
      if (a < prev) rising = false;
      if (rising) expect(a).toBeGreaterThanOrEqual(prev);
      else expect(a).toBeLessThanOrEqual(prev);
      prev = a;
    }
    expect([...seen].sort()).toEqual([0.25, 0.5, 0.75, 1]);
    expect(FADE_STEPS).toBe(4);
    expect(particleAlpha(0.5, 1)).toBe(1);
    expect(particleAlpha(FADE / 2 - 0.01, 1)).toBe(0.5);
    expect(particleAlpha(1 - FADE / 2 + 0.01, 1)).toBe(0.5);
    expect(particleAlpha(1, 1)).toBe(0);
    expect(particleAlpha(5, 1)).toBe(0);
  });

  it('수명: 평탄한 곳에서는 나타나서 0.6~1.5초 보이고 사라진 뒤, 한참 쉬었다가 다른 곳에서 다시 나타난다', () => {
    expect(LIFE_MIN).toBeCloseTo(0.6);
    expect(LIFE_MAX).toBeCloseTo(1.5);
    const s = level(1), r = viewRect(s), ps = many(s, r);
    const shownFor = ps.list.map(() => 0), whole = ps.list.map(() => false), spans: number[] = [];
    let moved = 0, n = 0;
    for (let k = 0; k < 3000; k++) {
      const before = ps.list.map((p) => ({ life: p.life, age: p.age, x: p.x, y: p.y }));
      stepParticles(ps, s, r);
      ps.list.forEach((p, i) => {
        const b = before[i];
        if (p.life !== b.life || p.age < b.age) {
          // 다시 태어났다: 새 자리에서 쉬는 중
          expect(p.life).toBeGreaterThanOrEqual(LIFE_MIN);
          expect(p.life).toBeLessThanOrEqual(LIFE_MAX);
          expect(p.age).toBeLessThan(-GAP_MIN + 2 * DT);
          expect(p.age).toBeGreaterThanOrEqual(-GAP_MAX);
          expect(particleAlpha(p.age, p.life)).toBe(0);
          expect(inside(r, p.x, p.y)).toBe(true);
          n++;
          if (Math.hypot(p.x - b.x, p.y - b.y) > 1) moved++;
          if (b.age >= b.life && whole[i]) spans.push(shownFor[i] * DT); // 나타나는 것부터 지켜봤고, 수명을 다 채우고 사라진 것
          shownFor[i] = 0;
          whole[i] = false;
        } else {
          if (b.age < 0 && p.age >= 0) whole[i] = true;
          if (particleAlpha(p.age, p.life) > 0) shownFor[i]++;
        }
        // 쉬는 동안에는 나타날 자리에서 움직이지 않는다
        if (b.age < 0 && p.life === b.life && p.age >= b.age) expect(Math.hypot(p.x - b.x, p.y - b.y)).toBe(0);
      });
    }
    expect(spans.length).toBeGreaterThan(N * 2);
    for (const t of spans) {
      expect(t).toBeGreaterThanOrEqual(LIFE_MIN - 2 * DT);
      expect(t).toBeLessThanOrEqual(LIFE_MAX + 2 * DT);
    }
    expect(moved / n).toBeGreaterThan(0.9); // 다른 자리에서
  });

  it('수명은 그 자리의 시간으로 흐른다: 레벨 3 의 느린 띠(×½) 안의 입자는 두 배 오래 걸려 나타났다 사라진다', () => {
    const s = level(3), r = viewRect(s), ps = many(s, r);
    const heroT = lapseAt(s, s.hero.x, s.hero.y);
    let slow = 0;
    for (let k = 0; k < 900; k++) {
      const before = ps.list.map((p) => ({ ...p }));
      stepParticles(ps, s, r);
      ps.list.forEach((p, i) => {
        const b = before[i];
        if (p.life !== b.life || p.vx !== b.vx) return;
        const ratio = lapseAt(s, b.x, b.y) / heroT;
        expect(p.age - b.age).toBeCloseTo(ratio * DT, 9);
        if (ratio < 0.55) slow++;
      });
    }
    expect(slow).toBeGreaterThan(200);
  });

  it('시간이 거의 멈춘 곳(블랙홀 곁)에 생긴 입자도 영영 남지는 않는다', () => {
    const s = level(15), r = viewRect(s), ps = many(s, r);
    for (let k = 0; k < 1500; k++) {
      stepParticles(ps, s, r);
      for (const p of ps.list) expect(p.seen).toBeLessThanOrEqual(SEEN_MAX + DT);
    }
  });
});

describe('떠다니는 입자는 화면 전체에 고르게 생긴다', () => {
  it('레벨 1·3·6·12·15: 화면을 4×3 으로 나눈 칸마다 평균 입자 수가 같다 (맵 밖의 칸, 시간장이 있는 칸도). 네 귀퉁이에도 나온다', () => {
    for (const id of IDS) {
      const s = level(id), r = viewRect(s), ps = many(s, r);
      const cells = new Array(12).fill(0), corners = [0, 0, 0, 0];
      const cw = (r.x1 - r.x0) / 6, ch = (r.y1 - r.y0) / 6;
      const STEPS = 30000;
      for (let k = 0; k < STEPS; k++) {
        stepParticles(ps, s, r);
        tally(ps, r, 4, 3, cells);
        if (k % 10 === 0) [[r.x0, r.y0], [r.x1 - cw, r.y0], [r.x0, r.y1 - ch], [r.x1 - cw, r.y1 - ch]].forEach(([x, y], c) => {
          for (const p of ps.list) if (particleAlpha(p.age, p.life) > 0 && inside({ x0: x, y0: y, x1: x + cw, y1: y + ch }, p.x, p.y)) corners[c]++;
        });
      }
      const mean = cells.reduce((a, b) => a + b, 0) / 12;
      expect(mean / STEPS).toBeGreaterThan((N / 12) * 0.1); // 입자마다 다섯 번에 한 번쯤 보인다
      cells.forEach((n, k) => {
        expect(n / mean, `레벨 ${id} 칸 ${k}`).toBeGreaterThan(0.6);
        expect(n / mean, `레벨 ${id} 칸 ${k}`).toBeLessThan(1.4);
      });
      const cornerMean = (mean / 3) * 0.1; // 귀퉁이 조각은 칸의 1/3 넓이, 10스텝마다 셌다
      corners.forEach((n, c) => expect(n / cornerMean, `레벨 ${id} 귀퉁이 ${c}`).toBeGreaterThan(0.4));
    }
  });

  it('맵 밖(열린 공간)에도, 보이지 않는 경계벽 너머에도 생긴다: 화면에서 맵이 차지하는 만큼만 맵 안에 있다', () => {
    for (const id of [1, 3, 12]) {
      const s = level(id), r = viewRect(s), ps = many(s, r);
      let all = 0, outside = 0, beyond = 0;
      for (let k = 0; k < 3000; k++) {
        stepParticles(ps, s, r);
        for (const p of ps.list) {
          all++;
          if (p.x < 0 || p.y < 0 || p.x > s.width || p.y > s.height) outside++;
          if (!inside(s.bounds, p.x, p.y)) beyond++;
        }
      }
      const share = (r0: Rect) => Math.max(0, Math.min(r.x1, r0.x1) - Math.max(r.x0, r0.x0)) * Math.max(0, Math.min(r.y1, r0.y1) - Math.max(r.y0, r0.y0)) / ((r.x1 - r.x0) * (r.y1 - r.y0));
      const mapShare = share({ x0: 0, y0: 0, x1: s.width, y1: s.height }), boundShare = share(s.bounds);
      expect(Math.abs(outside / all - (1 - mapShare)), `레벨 ${id}`).toBeLessThan(0.08);
      if (boundShare < 0.95) expect(beyond / all, `레벨 ${id} 경계 너머`).toBeGreaterThan((1 - boundShare) * 0.5);
    }
  });

  it('주인공이 움직여 화면이 옮겨지면 화면 밖으로 나간 입자는 새 화면 안에서 다시 생긴다: 곧 가장자리까지 채워진다', () => {
    const s = level(15), ps = many(s, viewRect(s));
    s.hero.x += 6;
    s.hero.y -= 3;
    const r = viewRect(s);
    stepParticles(ps, s, r);
    for (const p of ps.list) expect(inside({ x0: r.x0 - 0.1, y0: r.y0 - 0.1, x1: r.x1 + 0.1, y1: r.y1 + 0.1 }, p.x, p.y)).toBe(true);
    const cells = new Array(4).fill(0);
    for (let k = 0; k < 20000; k++) {
      stepParticles(ps, s, r);
      tally(ps, r, 2, 2, cells);
    }
    const mean = cells.reduce((a, b) => a + b, 0) / 4;
    for (const n of cells) expect(Math.abs(n / mean - 1)).toBeLessThan(0.3);
  });

  it('멈춘 화면을 축소·이동하면(분석 화면) 입자가 새 화면 전체에 그대로 옮겨진다: 가운데에 몰리지 않고 수도 그대로', () => {
    const s = level(3), r = viewRect(s), ps = many(s, r);
    for (let k = 0; k < 200; k++) stepParticles(ps, s, r);
    const rel = ps.list.map((p) => [(p.x - r.x0) / (r.x1 - r.x0), (p.y - r.y0) / (r.y1 - r.y0)]);
    const big: Rect = { x0: r.x0 - 30, y0: r.y0 - 20, x1: r.x1 + 50, y1: r.y1 + 25 };
    refitParticles(ps, big);
    ps.list.forEach((p, i) => {
      expect((p.x - big.x0) / (big.x1 - big.x0)).toBeCloseTo(rel[i][0], 9);
      expect((p.y - big.y0) / (big.y1 - big.y0)).toBeCloseTo(rel[i][1], 9);
    });
    expect(ps.rect).toEqual(big);
    const again = ps.list.map((p) => [p.x, p.y]);
    refitParticles(ps, big); // 화면이 그대로면 아무것도 바뀌지 않는다
    expect(ps.list.map((p) => [p.x, p.y])).toEqual(again);
  });
});

describe('하늘의 별도 화면 전체에 고르게 있다', () => {
  const cosmos = makeCosmos(false);
  const stars = cosmos.bodies.filter((b) => b.kind === 'sparkle');

  it('별은 하늘 그림 전체에 퍼져 있다: 4×4 로 나눈 칸마다 별이 있고, 어느 칸에도 몰려 있지 않다', () => {
    const n = new Array(16).fill(0);
    for (const b of stars) n[Math.floor((b.y + b.h / 2) / (COSMOS_SIZE / 4)) * 4 + Math.floor((b.x + b.w / 2) / (COSMOS_SIZE / 4))]++;
    const mean = stars.length / 16;
    for (const k of n) {
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThan(mean * 2.5);
    }
  });

  it('레벨 1·3·6·12·15: 화면의 네 사분면 모두에 하늘 천체가 걸려 있고, 네 귀퉁이의 픽셀도 하늘 좌표를 갖는다 (맵 밖에서도 하늘이 이어진다)', () => {
    for (const id of IDS) {
      const s = level(id), cam = levelCamera(s, W, H);
      const w = W / 4, h = H / 4, small = { cx: cam.cx, cy: cam.cy, scale: cam.scale / 4 };
      const uv = new Float32Array(w * h * 2);
      screenCoords(new HeroGridSolver().get(s), small, w, h, uv);
      for (const q of [0, w - 1, (h - 1) * w, h * w - 1]) {
        expect(Number.isFinite(uv[q * 2])).toBe(true);
        expect(Number.isFinite(uv[q * 2 + 1])).toBe(true);
      }
      const view = makeView(cosmos);
      locateBodies(cosmos, uv, w, h, view.seen, 2);
      const quad = [0, 0, 0, 0], starQuad = [0, 0, 0, 0];
      view.seen.forEach((px, i) => {
        if (px < 0) return;
        const k = (Math.floor(px / w) < h / 2 ? 0 : 2) + (px % w < w / 2 ? 0 : 1);
        quad[k]++;
        if (cosmos.bodies[i].kind === 'sparkle') starQuad[k]++;
      });
      for (const k of quad) expect(k, `레벨 ${id}`).toBeGreaterThan(0);
      // 화면에 걸린 하늘의 넓이만큼 별이 있다 (하늘 전체의 별 밀도와 같다)
      let texels = 0;
      for (let q = 0; q < w * h; q += 7) if (bodyAt(cosmos, 1, Math.floor(uv[q * 2] * COSMOS_TEXELS) & (COSMOS_SIZE - 1), Math.floor(uv[q * 2 + 1] * COSMOS_TEXELS) & (COSMOS_SIZE - 1)) >= 0) texels++;
      expect(texels, `레벨 ${id} 별의 도트`).toBeGreaterThan(0);
      expect(starQuad.reduce((a, b) => a + b, 0), `레벨 ${id}`).toBeGreaterThanOrEqual(3);
    }
  });
});
