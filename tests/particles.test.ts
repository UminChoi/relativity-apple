// 떠다니는 입자(시간의 흐름을 보여 주는 흰 점)는 화면에 드문드문(COUNT 개 이하) 있고, 짧게 나타났다가 사라진다.
// 맵 안에 갇혀 있지 않다: 화면 전체(네 귀퉁이, 맵 밖의 열린 공간, 경계벽 너머)에 고르게 생긴다. 하늘의 별도 화면 전체에 있다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { levelCamera, toWorld } from '../src/render/camera';
import { bodyAt, COSMOS_SIZE, COSMOS_TEXELS, locateBodies, makeCosmos, makeView } from '../src/render/cosmos';
import { HeroGridSolver, screenCoords } from '../src/render/grid';
import { COUNT, FADE, FADE_STEPS, LIFE_MAX, LIFE_MIN, makeParticles, particleAlpha, refitParticles, SEEN_MAX, stepParticles, type Particles, type Rect } from '../src/render/particles';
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

describe('떠다니는 입자: 적게, 짧게 나타났다 사라진다', () => {
  it('개수: 맵 크기·화면 넓이와 상관없이 COUNT 개 (수십 개 이하). 화면에 보이는 것은 언제나 그 이하', () => {
    expect(COUNT).toBeLessThanOrEqual(40);
    expect(COUNT).toBeGreaterThanOrEqual(12);
    for (const id of IDS) {
      const s = level(id), r = viewRect(s), ps = makeParticles(s, r);
      expect(ps.list.length).toBe(COUNT);
      for (let k = 0; k < 600; k++) {
        stepParticles(ps, s, r);
        let shown = 0;
        for (const p of ps.list) if (particleAlpha(p.age, p.life) > 0 && inside(r, p.x, p.y)) shown++;
        expect(shown).toBeLessThanOrEqual(COUNT);
        if (k > 60) expect(shown, `레벨 ${id}`).toBeGreaterThan(COUNT / 3); // 텅 비지도 않는다
      }
    }
    // 예전(타일당 0.7개)에 비해: 레벨 3 의 화면은 800타일쯤 → 560개였다. 지금은 그 1/10 이하
    const r3 = viewRect(level(3));
    expect(COUNT / ((r3.x1 - r3.x0) * (r3.y1 - r3.y0) * 0.7)).toBeLessThan(0.1);
    // 화면이 축소되는 레벨 12 (주인공 자리의 밀도 0.5) 도 같은 수
    expect(makeParticles(level(12), viewRect(level(12))).list.length).toBe(COUNT);
  });

  it('언제나 같은 배치로 시작하고, 나이는 저마다 다르다 (한꺼번에 나타나거나 사라지지 않는다)', () => {
    const s = level(3), r = viewRect(s);
    expect(makeParticles(s, r).list).toEqual(makeParticles(s, r).list);
    const ps = makeParticles(s, r);
    const phases = ps.list.map((p) => p.age / p.life);
    for (const lo of [0, 0.25, 0.5, 0.75]) expect(phases.filter((f) => f >= lo && f < lo + 0.25).length).toBeGreaterThan(COUNT / 12);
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
    expect(total).toBeGreaterThan(COUNT * 6); // 10초 동안 입자마다 여러 번 (수명 0.6~1.5초)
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

  it('수명: 평탄한 곳에서는 0.6~1.5초 살고 사라진 뒤 다른 곳에서 다시 생긴다', () => {
    expect(LIFE_MIN).toBeCloseTo(0.6);
    expect(LIFE_MAX).toBeCloseTo(1.5);
    const s = level(1), r = viewRect(s), ps = makeParticles(s, r);
    for (let k = 0; k < 120; k++) stepParticles(ps, s, r); // 처음의 어긋난 나이를 지나 보낸다
    const born = ps.list.map(() => -1), spans: number[] = [];
    let moved = 0, n = 0;
    for (let k = 0; k < 1200; k++) {
      const before = ps.list.map((p) => ({ life: p.life, x: p.x, y: p.y }));
      stepParticles(ps, s, r);
      ps.list.forEach((p, i) => {
        if (p.life === before[i].life) return;
        expect(p.life).toBeGreaterThanOrEqual(LIFE_MIN);
        expect(p.life).toBeLessThanOrEqual(LIFE_MAX);
        expect(inside(r, p.x, p.y)).toBe(true);
        n++;
        if (Math.hypot(p.x - before[i].x, p.y - before[i].y) > 1) moved++;
        if (born[i] >= 0) spans.push((k - born[i]) * DT);
        born[i] = k;
      });
    }
    expect(spans.length).toBeGreaterThan(COUNT * 10);
    // 화면 밖으로 나가 일찍 다시 태어난 것 말고는 수명대로 산다
    for (const t of spans) expect(t).toBeLessThanOrEqual(LIFE_MAX + 2 * DT);
    expect(spans.filter((t) => t >= LIFE_MIN - DT).length / spans.length).toBeGreaterThan(0.9);
    expect(moved / n).toBeGreaterThan(0.9); // 다른 자리에서
  });

  it('수명은 그 자리의 시간으로 흐른다: 레벨 3 의 느린 띠(×½) 안의 입자는 두 배 오래 걸려 나타났다 사라진다', () => {
    const s = level(3), r = viewRect(s), ps = makeParticles(s, r);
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
    const s = level(15), r = viewRect(s), ps = makeParticles(s, r);
    for (let k = 0; k < 1500; k++) {
      stepParticles(ps, s, r);
      for (const p of ps.list) expect(p.seen).toBeLessThanOrEqual(SEEN_MAX + DT);
    }
  });
});

describe('떠다니는 입자는 화면 전체에 고르게 생긴다', () => {
  it('레벨 1·3·6·12·15: 화면을 4×3 으로 나눈 칸마다 평균 입자 수가 같다 (맵 밖의 칸, 시간장이 있는 칸도). 네 귀퉁이에도 나온다', () => {
    for (const id of IDS) {
      const s = level(id), r = viewRect(s), ps = makeParticles(s, r);
      const cells = new Array(12).fill(0), corners = [0, 0, 0, 0];
      const cw = (r.x1 - r.x0) / 6, ch = (r.y1 - r.y0) / 6;
      const STEPS = 6000;
      for (let k = 0; k < STEPS; k++) {
        stepParticles(ps, s, r);
        tally(ps, r, 4, 3, cells);
        if (k % 10 === 0) [[r.x0, r.y0], [r.x1 - cw, r.y0], [r.x0, r.y1 - ch], [r.x1 - cw, r.y1 - ch]].forEach(([x, y], c) => {
          for (const p of ps.list) if (particleAlpha(p.age, p.life) > 0 && inside({ x0: x, y0: y, x1: x + cw, y1: y + ch }, p.x, p.y)) corners[c]++;
        });
      }
      const mean = cells.reduce((a, b) => a + b, 0) / 12;
      expect(mean / STEPS).toBeGreaterThan((COUNT / 12) * 0.75); // 대부분이 화면에 보인다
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
      const s = level(id), r = viewRect(s), ps = makeParticles(s, r);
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
    const s = level(15), ps = makeParticles(s, viewRect(s));
    s.hero.x += 6;
    s.hero.y -= 3;
    const r = viewRect(s);
    stepParticles(ps, s, r);
    for (const p of ps.list) expect(inside({ x0: r.x0 - 0.1, y0: r.y0 - 0.1, x1: r.x1 + 0.1, y1: r.y1 + 0.1 }, p.x, p.y)).toBe(true);
    const cells = new Array(4).fill(0);
    for (let k = 0; k < 3000; k++) {
      stepParticles(ps, s, r);
      tally(ps, r, 2, 2, cells);
    }
    const mean = cells.reduce((a, b) => a + b, 0) / 4;
    for (const n of cells) expect(Math.abs(n / mean - 1)).toBeLessThan(0.3);
  });

  it('멈춘 화면을 축소·이동하면(분석 화면) 입자가 새 화면 전체에 그대로 옮겨진다: 가운데에 몰리지 않고 수도 그대로', () => {
    const s = level(3), r = viewRect(s), ps = makeParticles(s, r);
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
