// 떠다니는 입자(시간의 흐름을 보여 주는 "움직이는 별")와 하늘의 별은 맵 안에 갇혀 있지 않다:
// 화면 전체(네 귀퉁이, 맵 밖의 열린 공간, 보이지 않는 경계벽까지)에 같은 밀도로 있다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { levelCamera, toWorld } from '../src/render/camera';
import { bodyAt, COSMOS_SIZE, COSMOS_TEXELS, locateBodies, makeCosmos, makeView } from '../src/render/cosmos';
import { screenCoords } from '../src/render/grid';
import { HeroGridSolver } from '../src/render/grid';
import { DENSITY, makeParticles, nearCopy, PERIOD_H, PERIOD_W, refreshRatios, stepParticles, visibleParticles } from '../src/render/particles';
import { lapseAt } from '../src/sim/metric';
import { createState } from '../src/sim/sim';

const level = (id: number) => createState(LEVELS.find((l) => l.id === id)!);
const W = 1280, H = 720;
const IDS = [1, 3, 6, 12, 15];
/** 화면에 보이는 월드 범위 */
const viewRect = (s: ReturnType<typeof level>) => {
  const cam = levelCamera(s, W, H);
  const [x0, y0] = toWorld(cam, W, H, 0, 0), [x1, y1] = toWorld(cam, W, H, W, H);
  return { x0, y0, x1, y1, cam };
};
/** 사각형을 cols × rows 로 나눠 칸마다 입자 수를 센다 */
const counts = (s: ReturnType<typeof level>, ps: ReturnType<typeof makeParticles>, r: { x0: number; y0: number; x1: number; y1: number }, cols: number, rows: number) => {
  const out = new Array(cols * rows).fill(0);
  visibleParticles(ps, s, r.x0, r.y0, r.x1, r.y1, (x, y) => {
    const c = Math.min(cols - 1, Math.floor(((x - r.x0) / (r.x1 - r.x0)) * cols)), q = Math.min(rows - 1, Math.floor(((y - r.y0) / (r.y1 - r.y0)) * rows));
    out[q * cols + c]++;
  });
  return out;
};
const expectUniform = (list: number[], expected: number, label: string) => {
  // 푸아송 잡음을 넉넉히 허용 (±4.5σ) 하되, 빈 칸은 없어야 한다
  const tol = 4.5 * Math.sqrt(expected);
  list.forEach((n, k) => {
    expect(n, `${label} 칸 ${k}`).toBeGreaterThan(Math.max(0, expected - tol));
    expect(n, `${label} 칸 ${k}`).toBeLessThan(expected + tol);
  });
};

describe('떠다니는 입자는 화면 전체에 고르게 있다', () => {
  it('입자 수는 맵 크기와 상관없다: 상자(64×36타일)에 타일당 0.7개', () => {
    for (const id of IDS) expect(makeParticles(level(id)).length).toBe(Math.floor(PERIOD_W * PERIOD_H * DENSITY));
    const a = makeParticles(level(3)), b = makeParticles(level(3));
    expect(a).toEqual(b); // 언제나 같은 배치
  });

  it('nearCopy: 되풀이되는 자리 중 기준에 가장 가까운 것', () => {
    expect(nearCopy(3, 0, 64)).toBe(3);
    expect(nearCopy(40, 0, 64)).toBe(-24);
    expect(nearCopy(-40, 0, 64)).toBe(24);
    expect(nearCopy(100, 500, 64)).toBe(100 + 64 * 6);
    for (const v of [-300.5, -1, 0, 17.25, 999]) {
      const n = nearCopy(v, 10, 36);
      expect(n).toBeGreaterThanOrEqual(10 - 18);
      expect(n).toBeLessThan(10 + 18);
      expect(((n - v) / 36) % 1 === 0).toBe(true);
    }
  });

  it('레벨 1·3·6·12·15: 시작 화면을 4×3 으로 나눈 칸마다 입자 밀도가 같다 (맵 밖의 칸도)', () => {
    for (const id of IDS) {
      const s = level(id), r = viewRect(s);
      const area = (r.x1 - r.x0) * (r.y1 - r.y0);
      const list = counts(s, makeParticles(s), r, 4, 3);
      expectUniform(list, (area * DENSITY) / 12, `레벨 ${id}`);
      const density = list.reduce((a, b) => a + b, 0) / area;
      expect(Math.abs(density - DENSITY) / DENSITY, `레벨 ${id}`).toBeLessThan(0.15); // 좁은 화면의 잡음
    }
  });

  it('화면 네 귀퉁이에도 있다: 귀퉁이마다 화면의 1/6 × 1/6 조각 안에 입자가 있고, 맵 밖(열린 공간)에도 있다', () => {
    for (const id of IDS) {
      const s = level(id), r = viewRect(s), ps = makeParticles(s);
      const cw = (r.x1 - r.x0) / 6, ch = (r.y1 - r.y0) / 6;
      for (const [cx, cy] of [[r.x0, r.y0], [r.x1 - cw, r.y0], [r.x0, r.y1 - ch], [r.x1 - cw, r.y1 - ch]]) {
        const n = counts(s, ps, { x0: cx, y0: cy, x1: cx + cw, y1: cy + ch }, 1, 1)[0];
        expect(n, `레벨 ${id} 귀퉁이 (${cx.toFixed(1)}, ${cy.toFixed(1)})`).toBeGreaterThan(0);
        expect(n).toBeGreaterThan(cw * ch * DENSITY * 0.3);
      }
      // 맵 밖에 있는 입자: 화면이 맵보다 넓은 만큼
      let outside = 0, all = 0;
      visibleParticles(ps, s, r.x0, r.y0, r.x1, r.y1, (x, y) => {
        all++;
        if (x < 0 || y < 0 || x > s.width || y > s.height) outside++;
      });
      const mapShare = (Math.min(r.x1, s.width) - Math.max(r.x0, 0)) * (Math.min(r.y1, s.height) - Math.max(r.y0, 0)) / ((r.x1 - r.x0) * (r.y1 - r.y0));
      if (mapShare < 0.9) expect(outside / all).toBeGreaterThan((1 - mapShare) * 0.6);
    }
  });

  it('보이지 않는 경계벽까지의 범위 전체(무대 밖 포함)에도 같은 밀도다', () => {
    for (const id of IDS) {
      const s = level(id), b = s.bounds;
      const area = (b.x1 - b.x0) * (b.y1 - b.y0);
      expectUniform(counts(s, makeParticles(s), b, 3, 2), (area * DENSITY) / 6, `레벨 ${id} 경계`);
    }
  });

  it('시간이 지나도(10초), 주인공이 움직여 화면이 옮겨지거나 확대·축소돼도 화면 가장자리까지 채워진다', () => {
    for (const id of IDS) {
      const s = level(id), ps = makeParticles(s);
      const b = s.bounds;
      // 주인공을 경계 안의 여러 곳으로 옮기며(밀도 S 가 다른 곳 포함) 그때의 화면 가운데를 따라 스텝을 밟는다
      const spots: [number, number][] = [[s.hero.x, s.hero.y], [b.x0 + 1.5, b.y0 + 1.5], [b.x1 - 1.5, b.y1 - 1.5], [s.width / 2, s.height / 2]];
      for (const [hx, hy] of spots) {
        if (!(lapseAt(s, hx, hy) > 0.05)) continue; // 블랙홀 안쪽은 건너뛴다
        s.hero.x = hx;
        s.hero.y = hy;
        const r = viewRect(s);
        for (let k = 0; k < 150; k++) stepParticles(ps, s, r.cam.cx, r.cam.cy);
        const area = (r.x1 - r.x0) * (r.y1 - r.y0);
        expectUniform(counts(s, ps, r, 4, 3), (area * DENSITY) / 12, `레벨 ${id} 주인공 (${hx}, ${hy})`);
        // 입자는 화면 가운데 둘레의 상자 안에 있다
        for (const p of ps) {
          expect(Math.abs(p.x - r.cam.cx)).toBeLessThanOrEqual(PERIOD_W / 2 + 1e-9);
          expect(Math.abs(p.y - r.cam.cy)).toBeLessThanOrEqual(PERIOD_H / 2 + 1e-9);
        }
      }
    }
  });

  it('상자보다 넓게 축소한 화면(분석 화면의 축소)에서도 빈 곳이 없다: 같은 배치가 되풀이된다', () => {
    const s = level(3), ps = makeParticles(s);
    const r = { x0: -80, y0: -50, x1: 120, y1: 70 };
    expectUniform(counts(s, ps, r, 5, 4), (200 * 120 * DENSITY) / 20, '축소');
    let n = 0;
    visibleParticles(ps, s, r.x0, r.y0, r.x1, r.y1, () => n++);
    expect(n / (200 * 120)).toBeCloseTo(DENSITY, 1);
  });

  it('속도 비율은 보이는 자리마다 그 자리의 시간장으로: 레벨 3 의 느린 띠 안의 입자는 ½, 맵 밖의 입자는 1', () => {
    const s = level(3), ps = makeParticles(s);
    stepParticles(ps, s);
    refreshRatios(ps, s); // 그리기 직전에 하는 것과 같다
    const r = viewRect(s);
    let slow = 0, outside = 0;
    visibleParticles(ps, s, r.x0, r.y0, r.x1, r.y1, (x, y, _p, ratio) => {
      expect(ratio).toBeCloseTo(lapseAt(s, x, y) / lapseAt(s, s.hero.x, s.hero.y), 6);
      if (ratio < 0.55) slow++;
      if (y < -0.5 && ratio > 0.99) outside++;
    });
    expect(slow).toBeGreaterThan(10);
    expect(outside).toBeGreaterThan(5);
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
