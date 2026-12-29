// 배경의 우주: 깊이가 다른 겹, 도트 그림, 천체마다의 시계.
// 천체의 시계는 주인공의 시간 dt 동안 dt × N(천체 자리) / N(주인공 자리) 만큼 간다 — 사과가 익고 썩는 것과 같은 규칙이고, 곱하는 계수는 없다.
import { describe, expect, it } from 'vitest';
import { fieldState as level } from './fixtures/fields';
import {
  advanceClocks, bodyAt, bodyFrame, clockRate, COSMOS_SIZE, COSMOS_TEXELS, drawCosmos, galaxyArt, HAZE, LAYER_DEFS, layerColor, locateBodies,
  makeCosmos, makeView, nebulaArt, partPose, poseBodies, sparkleArt, starGlow, STAR_SHOWN, texelColor, tickCosmos, unpackColor, type Frame,
} from '../src/render/cosmos';
import { TILE_PX } from '../src/render/pixel';
import { DT } from '../src/sim/constants';
import { lapseAt } from '../src/sim/metric';
import { createState } from '../src/sim/sim';

const cosmos = makeCosmos();
const GALAXY = [[30, 28, 70], [58, 54, 120], [96, 90, 170], [146, 138, 214], [204, 196, 240], [250, 240, 214]] as const;
const colors = (f: Frame) => {
  const set = new Set<number>();
  for (let k = 0; k < f.data.length; k += 4) if (f.data[k + 3]) set.add((f.data[k] << 16) | (f.data[k + 1] << 8) | f.data[k + 2]);
  return set;
};
const mask = (f: Frame) => Array.from(f.data).filter((_, k) => k % 4 === 3).map((a) => (a ? 1 : 0)).join('');
/** 평탄한 화면의 좌표 버퍼: 화면 (0, 0) 이 월드 (x0, y0), 배율 scale 픽셀/타일 */
const flatUv = (w: number, h: number, x0: number, y0: number, scale: number) => {
  const uv = new Float32Array(w * h * 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    uv[(y * w + x) * 2] = x0 + (x + 0.5) / scale;
    uv[(y * w + x) * 2 + 1] = y0 + (y + 0.5) / scale;
  }
  return uv;
};
/** 모든 천체를 화면에 있다고 보고 지금 모습을 하늘 그림에 합친 상태 */
const fullView = () => {
  const v = makeView(cosmos);
  v.seen.fill(0);
  poseBodies(cosmos, v);
  return v;
};

describe('배치: 언제나 같은 우주', () => {
  it('두 번 만들어도 천체의 종류·겹·자리·크기가 같다', () => {
    const a = makeCosmos(false), b = makeCosmos(false);
    const key = (c: typeof a) => c.bodies.map((o) => `${o.kind}:${o.layer}:${o.x},${o.y},${o.w},${o.h}:${o.parts.length}`).join(';');
    expect(key(a)).toBe(key(b));
    expect(key(a)).toBe(key(cosmos));
    expect(Array.from(a.blocks)).toEqual(Array.from(b.blocks));
  });

  it('고유 거리 1 에 타일 하나 분량(20텍셀): 격자·예전 하늘과 같은 축척', () => {
    expect(COSMOS_TEXELS).toBe(TILE_PX);
    expect(COSMOS_SIZE).toBe(1024);
  });

  it('겹마다 칸에 천체가 많아야 하나이고, 그림 상자는 칸 밖으로 나가지 않는다 (같은 겹끼리 겹치지 않는다)', () => {
    cosmos.layers.forEach((L, li) => {
      const seen = new Set<number>();
      for (const i of L.cells) {
        if (i < 0) continue;
        expect(seen.has(i)).toBe(false);
        seen.add(i);
        const b = cosmos.bodies[i];
        expect(b.layer).toBe(li);
        expect(Math.floor(b.x / L.cell)).toBe(Math.floor((b.x + b.w - 1) / L.cell));
        expect(Math.floor(b.y / L.cell)).toBe(Math.floor((b.y + b.h - 1) / L.cell));
        expect(bodyAt(cosmos, li, b.x, b.y)).toBe(i);
        expect(bodyAt(cosmos, li, b.x + b.w - 1, b.y + b.h - 1)).toBe(i);
      }
    });
  });

  it('종류가 고루 있다: 먼 성운·은하군, 별, 은하, 성운. 놀이의 질량체와 헷갈리는 항성·행성은 없다', () => {
    const kinds = new Set(cosmos.bodies.map((b) => b.kind));
    expect(kinds).toEqual(new Set(['backdrop', 'sparkle', 'galaxy', 'nebula']));
  });

  it('별은 적다: 화면(21×12타일)에 한 번에 보이는 별이 열 개를 넘지 않는다', () => {
    const stars = cosmos.bodies.filter((b) => b.kind === 'sparkle').length;
    const perScreen = stars * (21 * 12) / (COSMOS_SIZE / COSMOS_TEXELS) ** 2;
    expect(perScreen * STAR_SHOWN).toBeLessThan(10);
    expect(perScreen * STAR_SHOWN).toBeGreaterThan(1);
  });
});

describe('깊이', () => {
  it('겹은 먼 것부터 차례로 있다', () => {
    const depths = cosmos.layers.map((L) => L.depth);
    expect(depths).toEqual([...depths].sort((a, b) => b - a));
    expect(new Set(depths).size).toBe(depths.length);
    expect(cosmos.layers.length).toBe(LAYER_DEFS.length);
  });

  it('대기 원근: 먼 겹일수록 어둡고 푸르다 (점광원인 별의 겹은 제외)', () => {
    const solid = cosmos.layers.filter((L) => L.name !== '별');
    for (let k = 1; k < solid.length; k++) {
      expect(solid[k].light).toBeGreaterThan(solid[k - 1].light);
      expect(solid[k].haze).toBeLessThan(solid[k - 1].haze);
    }
    // 같은 회색을 겹마다 입히면: 먼 겹은 더 어둡고, 파랑의 비율이 더 높다
    const tint = solid.map((L) => layerColor(L, 180, 180, 180));
    for (let k = 1; k < tint.length; k++) {
      const sum = (c: number[]) => c[0] + c[1] + c[2];
      expect(sum(tint[k])).toBeGreaterThan(sum(tint[k - 1]));
      expect(tint[k][2] / tint[k][0]).toBeLessThan(tint[k - 1][2] / tint[k - 1][0]);
    }
    expect(HAZE[2]).toBeGreaterThan(HAZE[0] * 2);
  });

  it('먼 겹의 천체는 그림 자체가 작다: 같은 종류끼리 가까운 겹일수록 크다', () => {
    for (const kind of ['galaxy', 'nebula'] as const) {
      const mean = [2, 3, 4].map((li) => {
        const list = cosmos.bodies.filter((b) => b.kind === kind && b.layer === li).map((b) => b.parts[0].art.h);
        return list.length ? list.reduce((a, b) => a + b, 0) / list.length : NaN;
      });
      expect(mean[0]).toBeLessThan(mean[1]);
      if (mean[2] === mean[2]) expect(mean[1]).toBeLessThan(mean[2]);
    }
  });

  it('가까운 겹이 먼 겹을 가린다: 두 겹의 도트가 겹치는 텍셀에는 가까운 것이 보인다', () => {
    const view = fullView();
    let overlaps = 0;
    for (let i = 0; i < cosmos.bodies.length && overlaps < 400; i++) {
      const near = cosmos.bodies[i], np = view.pix[i];
      if (!np || near.layer < 2) continue;
      for (let j = 0; j < cosmos.bodies.length; j++) {
        const far = cosmos.bodies[j], fp = view.pix[j];
        if (!fp || far.layer >= near.layer) continue;
        for (let ty = Math.max(near.y, far.y); ty < Math.min(near.y + near.h, far.y + far.h); ty++) for (let tx = Math.max(near.x, far.x); tx < Math.min(near.x + near.w, far.x + far.w); tx++) {
          const nv = np[(ty - near.y) * near.w + tx - near.x], fv = fp[(ty - far.y) * far.w + tx - far.x];
          if (nv === 0 || fv === 0 || nv === fv) continue;
          // 더 가까운 다른 겹이 덮지 않았다면, 보이는 것은 near 의 도트다
          let covered = false;
          for (let li = near.layer + 1; li < cosmos.layers.length; li++) {
            const k = bodyAt(cosmos, li, tx, ty);
            if (k >= 0 && view.pix[k] && view.pix[k]![(ty - cosmos.bodies[k].y) * cosmos.bodies[k].w + tx - cosmos.bodies[k].x] !== 0) covered = true;
          }
          if (covered) continue;
          overlaps++;
          expect(view.tex[ty * COSMOS_SIZE + tx]).toBe(nv);
        }
      }
    }
    expect(overlaps).toBeGreaterThan(50);
  });

  it('시차는 없다: 모든 겹이 같은 (U, V) 에 붙어 있다 — 화면을 옮기면 모든 겹의 도트가 똑같이 옮겨진다', () => {
    const view = fullView();
    const w = 200, h = 120, scale = 20;
    const a = new Uint32Array(w * h), b = new Uint32Array(w * h);
    drawCosmos(view.tex, flatUv(w, h, 4, 6, scale), w, h, a);
    drawCosmos(view.tex, flatUv(w, h, 4 + 30 / scale, 6 + 10 / scale, scale), w, h, b); // 30, 10 픽셀만큼 옮긴 화면
    let same = 0, n = 0;
    for (let y = 0; y < h - 10; y++) for (let x = 0; x < w - 30; x++) {
      n++;
      if (b[y * w + x] === a[(y + 10) * w + x + 30]) same++;
    }
    expect(same).toBe(n);
  });
});

describe('도트 그림', () => {
  it('그림마다 색이 8가지를 넘지 않는다 (5~8색 도트 셰이딩)', () => {
    const arts = [
      galaxyArt(40, [[30, 28, 70], [58, 54, 120], [96, 90, 170], [146, 138, 214], [204, 196, 240], [250, 240, 214]], 4),
      nebulaArt(60, { a: [[44, 30, 82], [80, 52, 126], [124, 82, 170], [184, 136, 214]], b: [[30, 78, 100], [62, 132, 146], [150, 214, 208]] }, 9),
      sparkleArt(3, 0),
    ];
    for (const a of arts) for (const fi of [0, Math.floor(a.frames / 3)]) expect(colors(a.frame(fi)).size).toBeLessThanOrEqual(8);
    // 큰 그림은 단계가 넉넉하다 (5색 이상)
    for (const a of arts.slice(0, 2)) expect(colors(a.frame(0)).size).toBeGreaterThanOrEqual(5);
    // 우주에 실제로 놓인 그림도 모두
    for (const b of cosmos.bodies) for (const p of b.parts) if (p.art.w * p.art.h < 120 * 120) expect(colors(p.art.frame(0)).size).toBeLessThanOrEqual(8);
  });

  it('하늘은 눈에 덜 띈다: 대부분 비어 있고, 별을 뺀 천체의 밝기는 놀이 요소보다 낮다', () => {
    const view = fullView();
    let filled = 0, sum = 0, bright = 0;
    for (let k = 0; k < view.tex.length; k++) {
      const v = view.tex[k];
      if (v === 0) continue;
      filled++;
      const [r, g, b] = unpackColor(v);
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      sum += l;
      if (l > 200) bright++;
    }
    expect(filled / view.tex.length).toBeLessThan(0.6);
    expect(sum / filled).toBeLessThan(60); // 도트의 평균 밝기 (0~255)
    expect(bright / filled).toBeLessThan(0.002); // 아주 밝은 도트는 별과 항성의 중심뿐
    for (const L of cosmos.layers) if (L.name !== '별') expect(L.light).toBeLessThanOrEqual(0.8);
  });
});

describe('움직임: 자전, 공전, 회전, 반짝임', () => {
  it('자전: 자기 시계로 장이 넘어가고, 한 바퀴 돌면 처음으로 돌아온다', () => {
    const a = galaxyArt(18, GALAXY, 3);
    const p = { art: a, spin: 20, a: 0, b: 0, orbit: 0, phase: 0 };
    expect(partPose(p, 0).frame).toBe(0);
    expect(partPose(p, 5).frame).toBe(a.frames / 4);
    expect(partPose(p, 20).frame).toBe(0);
    expect(partPose(p, 20 * 7 + 5).frame).toBe(a.frames / 4);
  });

  it('공전: 조각은 타원 궤도를 주기마다 한 바퀴 돌고, 위쪽 절반에서는 중심의 뒤로 간다', () => {
    const moon = { art: sparkleArt(2, 0), spin: 9, a: 30, b: 10, orbit: 12, phase: 0 };
    expect(partPose(moon, 0)).toMatchObject({ dx: 30, dy: 0 });
    expect(partPose(moon, 3)).toMatchObject({ dx: 0, dy: 10, behind: false });
    expect(partPose(moon, 6)).toMatchObject({ dx: -30, dy: 0 });
    expect(partPose(moon, 9)).toMatchObject({ dx: 0, dy: -10, behind: true });
    expect(partPose(moon, 12)).toMatchObject({ dx: 30, dy: 0 });
  });

  it('은하와 성운은 통째로 돈다: 장마다 그림이 다르고, 도트 수는 거의 같다', () => {
    for (const a of [galaxyArt(20, [[30, 28, 70], [58, 54, 120], [96, 90, 170], [146, 138, 214], [204, 196, 240], [250, 240, 214]], 4), nebulaArt(30, { a: [[44, 30, 82], [80, 52, 126], [124, 82, 170], [184, 136, 214]], b: [[30, 78, 100], [62, 132, 146], [150, 214, 208]] }, 9)]) {
      const f0 = a.frame(0), f1 = a.frame(Math.floor(a.frames / 4));
      expect(Array.from(f1.data)).not.toEqual(Array.from(f0.data));
      const count = (f: Frame) => mask(f).split('1').length - 1;
      expect(Math.abs(count(f1) - count(f0)) / count(f0)).toBeLessThan(0.15);
      expect(a.frames).toBeGreaterThanOrEqual(24);
    }
  });

  it('별은 가끔 나타났다 사라진다: 주기의 일부 동안만, 네 단계로 밝아졌다 어두워진다', () => {
    const seen = new Set<number>();
    let on = 0;
    const N = 2000;
    for (let k = 0; k < N; k++) {
      const g = starGlow(12, 0.3, (k / N) * 12);
      seen.add(g);
      if (g > 0) on++;
    }
    expect(on / N).toBeCloseTo(STAR_SHOWN, 1);
    expect([...seen].sort()).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(starGlow(12, 0.3, 100)).toBe(starGlow(12, 0.3, 100 + 12 * 5)); // 주기마다 되풀이
    expect(starGlow(0, 0, 5)).toBe(1); // 별이 아닌 천체는 언제나 보인다
  });
});

describe('천체의 시계는 그 자리의 시간장을 따른다', () => {
  it('평탄한 곳(N = 1)에서는 기준 속도: 주인공의 1초에 천체의 시계도 1초', () => {
    const s = level(1);
    expect(clockRate(lapseAt(s, 7, 3), lapseAt(s, s.hero.x, s.hero.y))).toBe(1);
    const tau = new Float64Array([0, 5]);
    for (let k = 0; k < 60; k++) advanceClocks(tau, new Float32Array([1, 1]), DT);
    expect(tau[0]).toBeCloseTo(1, 9);
    expect(tau[1]).toBeCloseTo(6, 9);
  });

  it('시간이 느린 곳의 천체는 그만큼 느리다 (레벨 3 의 가운데 띠 ×½), 빠른 곳은 빠르다 (레벨 2 의 아래쪽 ×2). 곱하는 계수는 없다', () => {
    const s3 = level(3);
    const r3 = clockRate(lapseAt(s3, 18, 5.5), lapseAt(s3, s3.hero.x, 1.2));
    expect(r3).toBeCloseTo(0.5, 2);
    const s2 = level(2);
    const r2 = clockRate(lapseAt(s2, 22, 6.25), lapseAt(s2, s2.hero.x, s2.hero.y));
    expect(r2).toBeCloseTo(2, 2);
    const tau = new Float64Array(3);
    for (let k = 0; k < 600; k++) advanceClocks(tau, new Float32Array([1, r3, r2]), DT);
    expect(tau[0]).toBeCloseTo(10, 6);
    expect(tau[1]).toBeCloseTo(5, 1);
    expect(tau[2]).toBeCloseTo(20, 1);
  });

  it('블랙홀 가까이의 천체는 거의 멈춘다. 주인공이 깊이 들어가 있으면 먼 곳의 천체가 빨라진다 (주인공 기준)', () => {
    const s = level(15), hole = s.level.masses![0];
    const far: [number, number] = [2.5, 10], deep: [number, number] = [hole.pos[0] - 1.9, hole.pos[1]];
    const nearHorizon = clockRate(lapseAt(s, ...deep), lapseAt(s, ...far));
    expect(nearHorizon).toBeLessThan(0.2);
    expect(nearHorizon).toBeGreaterThan(0);
    // 다가갈수록 느려진다
    let prev = 1.01;
    for (const d of [10, 6, 4, 3, 2.2]) {
      const r = clockRate(lapseAt(s, hole.pos[0] - d, hole.pos[1]), lapseAt(s, ...far));
      expect(r).toBeLessThan(prev);
      prev = r;
    }
    expect(clockRate(lapseAt(s, ...far), lapseAt(s, ...deep))).toBeGreaterThan(5);
  });

  it('화면에서 찾은 자리의 시간장으로 간다: 레벨 3 에서 느린 띠 위에 보이는 천체는 띠 밖의 천체보다 덜 돈다', () => {
    const s = level(3);
    const w = 720, h = 220, scale = 20; // 맵 36×11 을 20픽셀/타일로
    const uv = flatUv(w, h, 0, 0, scale); // 평탄한 공간: (U, V) = 월드 좌표
    const view = makeView(cosmos);
    locateBodies(cosmos, uv, w, h, view.seen, 2);
    const heroN = lapseAt(s, s.hero.x, 1.2);
    const rates = new Float32Array(cosmos.bodies.length).fill(NaN);
    let slow = 0, normal = 0;
    for (let i = 0; i < cosmos.bodies.length; i++) {
      if (view.seen[i] < 0) continue;
      const px = view.seen[i] % w, py = Math.floor(view.seen[i] / w);
      const wx = (px + 0.5) / scale, wy = (py + 0.5) / scale;
      rates[i] = clockRate(lapseAt(s, wx, wy), heroN);
      // 찾은 자리는 그 천체의 그림 상자 근처다
      const b = cosmos.bodies[i];
      expect(Math.abs(wx * COSMOS_TEXELS - (b.x + b.w / 2))).toBeLessThan(b.w / 2 + 34);
      if (rates[i] < 0.75) slow++;
      else if (rates[i] > 0.99) normal++;
    }
    expect(slow).toBeGreaterThan(2);
    expect(normal).toBeGreaterThan(2);
    const t0 = Float64Array.from(view.tau);
    for (let k = 0; k < 600; k++) advanceClocks(view.tau, rates, DT);
    for (let i = 0; i < cosmos.bodies.length; i++) {
      const gone = view.tau[i] - t0[i];
      if (view.seen[i] < 0) expect(gone).toBeCloseTo(10, 6); // 화면 밖: 기준 속도
      else expect(gone).toBeCloseTo(10 * rates[i], 4);
      expect(gone).toBeLessThanOrEqual(10 + 1e-6); // 이 레벨에는 시간이 빠른 곳이 없다
    }
  });

  it('한 프레임(tickCosmos): 화면의 천체는 그 픽셀 자리의 N / 주인공의 N 으로, 화면 밖은 기준 속도로 간다. 멈춘 동안(dt = 0)은 아무것도 가지 않는다', () => {
    const s = level(3);
    const w = 720, h = 220, scale = 20;
    const uv = flatUv(w, h, 0, 0, scale);
    const view = makeView(cosmos), rates = new Float32Array(cosmos.bodies.length);
    const lapse = (px: number, py: number) => lapseAt(s, (px + 0.5) / scale, (py + 0.5) / scale);
    const t0 = Float64Array.from(view.tau);
    tickCosmos(cosmos, view, uv, w, h, lapse, 1, 0, rates);
    expect(Array.from(view.tau)).toEqual(Array.from(t0));
    for (let k = 0; k < 120; k++) tickCosmos(cosmos, view, uv, w, h, lapse, 1, DT, rates, Infinity);
    let slow = 0;
    for (let i = 0; i < cosmos.bodies.length; i++) {
      const q = view.seen[i];
      const want = q < 0 ? 1 : lapse(q % w, Math.floor(q / w));
      expect(view.tau[i] - t0[i]).toBeCloseTo(2 * want, 4);
      if (want < 0.75) slow++;
    }
    expect(slow).toBeGreaterThan(2);
    // 주인공이 느린 곳에 있으면(N = ½) 같은 하늘이 두 배로 빨리 간다
    const t1 = Float64Array.from(view.tau);
    tickCosmos(cosmos, view, uv, w, h, () => 1, 0.5, 1, rates, Infinity);
    for (let i = 0; i < cosmos.bodies.length; i++) expect(view.tau[i] - t1[i]).toBeCloseTo(view.seen[i] < 0 ? 1 : 2, 6);
  });

  it('시계가 간 만큼만 모습이 바뀐다: 시계가 멈추면(N → 0) 그림도 그대로, 가면 하늘 그림이 달라진다', () => {
    const view = fullView();
    const before = Uint32Array.from(view.tex);
    expect(poseBodies(cosmos, view)).toBe(false); // 시계가 그대로면 달라질 것이 없다
    expect(view.tex.every((v, k) => v === before[k])).toBe(true);
    advanceClocks(view.tau, new Float32Array(cosmos.bodies.length).fill(0), 5); // N = 0: 흐르지 않는다
    expect(poseBodies(cosmos, view)).toBe(false);
    advanceClocks(view.tau, new Float32Array(cosmos.bodies.length).fill(1), 5);
    expect(poseBodies(cosmos, view)).toBe(true);
    let diff = 0;
    for (let k = 0; k < before.length; k++) if (before[k] !== view.tex[k]) diff++;
    expect(diff).toBeGreaterThan(500);
  });
});

describe('화면에 그리기', () => {
  it('최근접: 화면 픽셀에는 그 픽셀의 (U, V) 자리의 도트가 그대로 온다 (섞지 않는다). 평탄한 곳에서는 도트 하나가 정사각형', () => {
    const view = fullView();
    const b = cosmos.bodies.find((o) => o.kind === 'galaxy' && o.layer >= 3)!;
    const w = 150, h = 150, scale = 60; // 텍셀 하나 = 3픽셀
    const x0 = b.x / COSMOS_TEXELS, y0 = b.y / COSMOS_TEXELS;
    const out = new Uint32Array(w * h);
    drawCosmos(view.tex, flatUv(w, h, x0, y0, scale), w, h, out);
    let filled = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const tx = b.x + Math.floor(x / 3), ty = b.y + Math.floor(y / 3);
      expect(out[y * w + x]).toBe(view.tex[ty * COSMOS_SIZE + tx]);
      if (out[y * w + x]) filled++;
    }
    expect(filled).toBeGreaterThan(500);
    expect(texelColor(view, b.x + Math.floor(b.w / 2), b.y + Math.floor(b.h / 2))[3]).toBe(255);
  });

  it('밀도 S 인 곳에서는 같은 그림이 1 / S 로 눌려 보인다: (U, V) 가 두 배로 촘촘하면 화면에서 반으로 준다', () => {
    const view = fullView();
    const b = cosmos.bodies.find((o) => o.kind === 'galaxy' && o.layer === 4)!;
    const count = (S: number) => {
      const w = 400, h = 400, scale = 40;
      const uv = new Float32Array(w * h * 2);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        uv[(y * w + x) * 2] = b.x / COSMOS_TEXELS + ((x + 0.5) / scale) * S;
        uv[(y * w + x) * 2 + 1] = b.y / COSMOS_TEXELS + ((y + 0.5) / scale) * S;
      }
      const out = new Uint32Array(w * h);
      drawCosmos(view.tex, uv, w, h, out);
      // 이 은하의 그림 상자 안에서 온 픽셀만 센다
      let n = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = uv[(y * w + x) * 2] * COSMOS_TEXELS, v = uv[(y * w + x) * 2 + 1] * COSMOS_TEXELS;
        if (u < b.x + b.w && v < b.y + b.h && out[y * w + x]) n++;
      }
      return n;
    };
    const flat = count(1), dense = count(2);
    expect(flat).toBeGreaterThan(2000);
    expect(dense / flat).toBeGreaterThan(0.22);
    expect(dense / flat).toBeLessThan(0.28);
  });

  it('새 그림을 만드는 시간에 한도를 주면 한 번에 다 만들지 않고 여러 번에 나눠 만든다 (화면이 끊기지 않게)', () => {
    const c = makeCosmos(false), view = makeView(c);
    view.seen.fill(0);
    let rounds = 0;
    while (poseBodies(c, view, 0) && rounds < 5000) rounds++; // 한도 0: 한 번에 새 그림 하나씩
    expect(rounds).toBeGreaterThan(1);
    const all = makeView(c);
    all.seen.fill(0);
    poseBodies(c, all);
    let diff = 0;
    for (let k = 0; k < all.tex.length; k++) if (view.tex[k] !== all.tex[k]) diff++;
    expect(diff).toBe(0);
  });
});
