// 배경의 하늘: 격자와 같은 좌표 변환(고유 거리 좌표 U, V)으로 그려진다.
// 평탄한 곳에서는 그림 그대로(항등), 밀도 S 인 곳에서는 타일 하나에 20·S 텍셀이 들어간다(1 / S 로 눌려 보인다). 과장 계수는 없다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { coordsAt, gridCell, gridCoords, screenCoords, spaceGrid, spaceIsFlat } from '../src/render/grid';
import { TILE_PX } from '../src/render/pixel';
import { makeSky, makeStarField, SKY_CELL, SKY_SIZE, SKY_TEXELS, skyObjects, skyTexel, STAR_COUNT, STAR_FADE_STEPS, STAR_LIFE, STAR_PERIOD_MAX, STAR_PERIOD_MIN, STAR_SIZE, starAlphaAt, starOffset, starPeriod, starTexel } from '../src/render/sky';
import { spaceAt } from '../src/sim/field';
import { createState } from '../src/sim/sim';

const level = (id: number) => createState(LEVELS.find((l) => l.id === id)!);
const CURVED = [6, 12, 14, 15];
const quantile = (sorted: number[], p: number) => sorted[Math.floor(p * (sorted.length - 1))];
/** 하늘 텍셀 좌표 (끊지 않은 값) */
const texel = (s: ReturnType<typeof level>, g: ReturnType<typeof spaceGrid>, x: number, y: number) => coordsAt(g, x, y).map((c) => c * SKY_TEXELS) as [number, number];

describe('하늘의 좌표 변환', () => {
  it('고유 거리 1 에 타일 하나 분량(20텍셀)이 들어간다', () => {
    expect(SKY_TEXELS).toBe(TILE_PX);
    expect(skyTexel(0)).toBe(0);
    expect(skyTexel(1)).toBe(SKY_TEXELS);
    expect(skyTexel(SKY_SIZE / SKY_TEXELS + 0.5)).toBe(SKY_TEXELS / 2); // 되풀이
    expect(skyTexel(-0.05)).toBe(SKY_SIZE - 1);
  });

  it('평탄한 레벨에서는 항등: 월드 좌표가 그대로 하늘 좌표다 (맵 밖도)', () => {
    for (const id of [1, 3, 8]) {
      const s = level(id);
      expect(spaceIsFlat(s)).toBe(true);
      const g = spaceGrid(s);
      for (const [x, y] of [[0.3, 0.7], [5.25, 3.5], [s.width - 0.1, s.height - 0.1], [-4, -2.5], [s.width + 7, 1]]) {
        expect(coordsAt(g, x, y)).toEqual([x, y]);
      }
    }
  });

  it('공간장이 있는 레벨에서도 밀도가 1인 곳에서는 변형이 없다: 한 타일에 20텍셀', () => {
    for (const id of CURVED) {
      const s = level(id), g = spaceGrid(s);
      const out: number[] = [];
      for (let y = 1.5; y < s.height - 1; y += 1) for (let x = 1.5; x < s.width - 1; x += 1) {
        // 주변까지 평탄한 곳만
        let flat = true;
        for (let dy = -1; dy <= 1 && flat; dy++) for (let dx = -1; dx <= 1; dx++) if (Math.abs(spaceAt(s, x + dx, y + dy) - 1) > 1e-3) flat = false;
        if (!flat) continue;
        const h = 0.25;
        const a = texel(s, g, x - h, y), b = texel(s, g, x + h, y), c = texel(s, g, x, y - h), d = texel(s, g, x, y + h);
        out.push(Math.hypot(b[0] - a[0], d[0] - c[0]) / (2 * h), Math.hypot(b[1] - a[1], d[1] - c[1]) / (2 * h));
      }
      if (!out.length) continue;
      out.sort((p, q) => p - q);
      expect(quantile(out, 0.5)).toBeGreaterThan(SKY_TEXELS * 0.98);
      expect(quantile(out, 0.5)).toBeLessThan(SKY_TEXELS * 1.02);
    }
  });

  it('국소 축척이 S 와 일치: 좌표 타일 하나에 20·S 텍셀 (블랙홀 근처 포함, 과장 없음)', () => {
    for (const id of CURVED) {
      const s = level(id), g = spaceGrid(s);
      const ratios: number[] = [];
      for (let y = 1.3; y < s.height - 1; y += 0.45) for (let x = 1.3; x < s.width - 1; x += 0.45) {
        const S = spaceAt(s, x, y);
        if (Math.abs(S - 1) < 0.05) continue;
        const h = 0.04;
        const a = texel(s, g, x - h, y), b = texel(s, g, x + h, y), c = texel(s, g, x, y - h), d = texel(s, g, x, y + h);
        // |∇U|, |∇V| 가 텍셀 단위로 20·S
        ratios.push(Math.hypot(b[0] - a[0], d[0] - c[0]) / (2 * h) / (SKY_TEXELS * S), Math.hypot(b[1] - a[1], d[1] - c[1]) / (2 * h) / (SKY_TEXELS * S));
      }
      expect(ratios.length).toBeGreaterThan(20);
      ratios.sort((p, q) => p - q);
      expect(quantile(ratios, 0.5)).toBeGreaterThan(0.97);
      expect(quantile(ratios, 0.5)).toBeLessThan(1.03);
      expect(quantile(ratios, 0.1)).toBeGreaterThan(0.85);
      expect(quantile(ratios, 0.9)).toBeLessThan(1.15);
    }
  });

  it('블랙홀에 가까울수록 같은 그림이 더 작게 보인다 (타일당 텍셀 수가 S 를 따라 늘어난다)', () => {
    const s = level(15), g = spaceGrid(s);
    const hole = s.level.holes![0];
    let prev = 0;
    for (const dist of [6, 4, 3, 2.2]) {
      const x = hole.pos[0] - dist, y = hole.pos[1], h = 0.05;
      const a = texel(s, g, x - h, y), b = texel(s, g, x + h, y);
      const perTile = (b[0] - a[0]) / (2 * h);
      const S = spaceAt(s, x, y);
      expect(perTile / (SKY_TEXELS * S)).toBeGreaterThan(0.9);
      expect(perTile / (SKY_TEXELS * S)).toBeLessThan(1.1);
      expect(perTile).toBeGreaterThan(prev);
      prev = perTile;
    }
    expect(prev).toBeGreaterThan(SKY_TEXELS * 1.5);
  });

  it('격자와 같은 변환: 화면 픽셀의 좌표는 gridCoords 와 같고, 격자선은 하늘 텍셀 20개마다 지난다', () => {
    for (const id of [3, 6, 15]) {
      const s = level(id), g = spaceGrid(s);
      const w = 64, h = 36, cam = { cx: s.width / 2, cy: s.height / 2, scale: 2.5 };
      const uv = new Float32Array(w * h * 2);
      screenCoords(g, cam, w, h, uv);
      for (let py = 0; py < h; py += 5) for (let px = 0; px < w; px += 3) {
        const wx = (px + 0.5 - w / 2) / cam.scale + cam.cx, wy = (py + 0.5 - h / 2) / cam.scale + cam.cy;
        const k = (py * w + px) * 2;
        const [u, v] = coordsAt(g, wx, wy);
        expect(uv[k]).toBeCloseTo(u, 3);
        expect(uv[k + 1]).toBeCloseTo(v, 3);
        if (wx >= 0 && wx <= s.width && wy >= 0 && wy <= s.height) {
          const [gu, gv] = gridCoords(g, wx, wy);
          expect(uv[k]).toBeCloseTo(gu, 3);
          expect(uv[k + 1]).toBeCloseTo(gv, 3);
          // 격자 칸 번호 = 하늘 텍셀을 20개씩 묶은 번호
          expect(gridCell(u)).toBe(Math.floor(Math.floor(u * SKY_TEXELS) / SKY_TEXELS));
        }
      }
    }
  });

  it('주인공이 갈 수 있는 범위(보이지 않는 경계) 밖은 가장자리에서 평탄하게 이어진다 (끊김 없음). 범위 안은 맵 밖이어도 실제 계량 그대로', () => {
    const s = level(15), g = spaceGrid(s);
    const edge = s.bounds.x1;
    const [u0, v0] = coordsAt(g, edge, 4);
    const [u1, v1] = coordsAt(g, edge + 3, 4);
    expect(u1 - u0).toBeCloseTo(3, 6);
    expect(v1).toBeCloseTo(v0, 6);
    const [u2] = coordsAt(g, edge + 1e-6, 4);
    expect(u2).toBeCloseTo(u0, 4);
    // 맵의 위쪽 끝(블랙홀 바로 위)은 블랙홀의 장이 아직 닿는 곳이다: 맵 밖에서도 격자 좌표의 기울기가 S 를 따른다
    expect(s.bounds.x1).toBeGreaterThan(s.width + 1);
    const x = 21, y = -0.6, h = 0.25;
    const [a] = coordsAt(g, x - h, y), [b] = coordsAt(g, x + h, y), [c] = coordsAt(g, x, y - h), [d] = coordsAt(g, x, y + h);
    const slope = Math.hypot(b - a, d - c) / (2 * h); // |∇U| = S
    expect(spaceAt(s, x, y)).toBeGreaterThan(1.01);
    expect(slope).toBeGreaterThan(1.01);
    expect(Math.abs(slope / spaceAt(s, x, y) - 1)).toBeLessThan(0.05);
  });
});

describe('하늘 그림', () => {
  const sky = makeSky();
  it('언제나 같은 그림이고, 대부분 비어 있다 (과하지 않게)', () => {
    expect(sky.length).toBe(SKY_SIZE * SKY_SIZE * 4);
    expect(Array.from(makeSky().subarray(0, 4000))).toEqual(Array.from(sky.subarray(0, 4000)));
    let filled = 0;
    for (let k = 3; k < sky.length; k += 4) if (sky[k] > 0) filled++;
    const part = filled / (SKY_SIZE * SKY_SIZE);
    expect(part).toBeGreaterThan(0.01);
    expect(part).toBeLessThan(0.08);
  });

  it('윤곽이 있는 요소가 네 종류 모두 있고, 칸마다 많아야 하나이며 칸 밖으로 나가지 않는다', () => {
    const objs = skyObjects();
    expect(new Set(objs.map((o) => o.kind))).toEqual(new Set(['galaxy', 'nebula', 'ringed', 'moon']));
    const cells = new Set(objs.map((o) => `${Math.floor(o.x / SKY_CELL)},${Math.floor(o.y / SKY_CELL)}`));
    expect(cells.size).toBe(objs.length);
    const n = (SKY_SIZE / SKY_CELL) ** 2;
    expect(objs.length).toBeGreaterThan(n * 0.15);
    expect(objs.length).toBeLessThan(n * 0.45);
    for (const o of objs) {
      expect(Math.floor((o.x - o.r) / SKY_CELL)).toBe(Math.floor((o.x + o.r) / SKY_CELL));
      expect(Math.floor((o.y - o.r) / SKY_CELL)).toBe(Math.floor((o.y + o.r) / SKY_CELL));
      // 요소의 한가운데에는 그림이 있다
      let any = false;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (sky[((o.y + dy) * SKY_SIZE + o.x + dx) * 4 + 3] > 0) any = true;
      expect(any).toBe(true);
    }
  });

  it('색 수가 적다 (픽셀 아트 팔레트)', () => {
    const colors = new Set<number>();
    for (let k = 0; k < sky.length; k += 4) if (sky[k + 3] > 0) colors.add((sky[k] << 16) | (sky[k + 1] << 8) | sky[k + 2]);
    expect(colors.size).toBeLessThanOrEqual(24);
  });

  it('별은 아주 드물다: 그림 전체에 수십 개, 화면(21×12타일)에 한 번에 떠 있는 것은 열 개 안쪽', () => {
    const f = makeStarField();
    let texels = 0;
    for (let k = 0; k < f.length; k += 2) if (f[k]) texels++;
    expect(texels).toBeGreaterThanOrEqual(STAR_COUNT * 0.9);
    expect(STAR_COUNT).toBeLessThanOrEqual(60);
    const perScreen = (STAR_COUNT * (21 * 12)) / (STAR_SIZE / SKY_TEXELS) ** 2;
    expect(perScreen * STAR_LIFE).toBeGreaterThan(1);
    expect(perScreen * STAR_LIFE).toBeLessThan(10);
    // 실제로 세어 본다: 여러 시각에 보이는 별(가운데 도트)의 수
    const stars: [number, number][] = [];
    for (let k = 0; k < f.length; k += 2) if (f[k] >= 2) stars.push([f[k], f[k + 1]]);
    let most = 0, sum = 0, n = 0;
    for (let t = 0; t < 300; t += 0.7) {
      const visible = stars.filter(([lv, ph]) => starAlphaAt(lv, ph, t) > 0).length;
      most = Math.max(most, visible);
      sum += visible;
      n++;
    }
    // 그림 전체(화면의 2.6배 넓이)에서 평균적으로 STAR_LIFE 만큼만 보인다
    expect(sum / n / stars.length).toBeGreaterThan(STAR_LIFE * 0.7);
    expect(sum / n / stars.length).toBeLessThan(STAR_LIFE * 1.3);
    expect(most).toBeLessThan(stars.length * 0.7);
  });

  it('별은 하늘 좌표에 고정되어 있다 (돌지 않는다): 같은 자리는 언제나 같은 텍셀', () => {
    expect(starTexel(3.26, 7.11)).toEqual([Math.floor(3.26 * SKY_TEXELS), Math.floor(7.11 * SKY_TEXELS)]);
    expect(starTexel(3.26 + STAR_SIZE / SKY_TEXELS, 7.11)).toEqual(starTexel(3.26, 7.11)); // 되풀이
  });

  it('별의 수명 주기: 안 보이다가 서서히 밝아지고, 다시 서서히 어두워져 사라진다. 되풀이된다', () => {
    expect(starAlphaAt(0, 0, 1)).toBe(0);
    for (const phase of [0, 40, 133, 255]) {
      const P = starPeriod(phase);
      expect(P).toBeGreaterThanOrEqual(STAR_PERIOD_MIN);
      expect(P).toBeLessThanOrEqual(STAR_PERIOD_MAX);
      // 이 별이 나타나는 시각 (주기 안의 위상이 0 이 되는 때)
      const t0 = (1 - starOffset(phase)) * P;
      const at = (frac: number) => starAlphaAt(3, phase, t0 + frac * P);
      // 주기의 STAR_LIFE 동안만 보인다
      expect(at(STAR_LIFE + 0.02)).toBe(0);
      expect(at(0.6)).toBe(0);
      expect(at(0.98)).toBe(0);
      expect(at(STAR_LIFE / 2)).toBe(255); // 한가운데에서 가장 밝다
      // 밝아지는 동안 줄지 않고, 어두워지는 동안 늘지 않는다
      let prev = 0;
      for (let k = 1; k <= 20; k++) {
        const a = at((STAR_LIFE / 2) * (k / 20));
        expect(a).toBeGreaterThanOrEqual(prev);
        prev = a;
      }
      for (let k = 1; k < 20; k++) {
        const a = at(STAR_LIFE / 2 + (STAR_LIFE / 2) * (k / 20));
        expect(a).toBeLessThanOrEqual(prev);
        prev = a;
      }
      expect(at(0.01)).toBeLessThan(255); // 갑자기 켜지지 않는다
      expect(at(STAR_LIFE - 0.01)).toBeLessThan(255);
      // 다음 주기에 똑같이 되풀이된다
      expect(at(1 + STAR_LIFE / 2)).toBe(255);
      // 밝기는 단계로 끊긴다
      const seen = new Set<number>();
      for (let k = 0; k <= 200; k++) seen.add(at(k / 200));
      expect(seen.size).toBeLessThanOrEqual(STAR_FADE_STEPS + 1);
      expect(seen.size).toBeGreaterThanOrEqual(3);
    }
    // 별마다 주기와 위상이 달라 한꺼번에 깜빡이지 않는다
    expect(new Set(Array.from({ length: 256 }, (_, p) => starPeriod(p))).size).toBeGreaterThan(8);
    expect(new Set(Array.from({ length: 256 }, (_, p) => starOffset(p))).size).toBeGreaterThan(100);
  });
});

describe('렌더러에서의 하늘', () => {
  const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const draw = src.slice(src.indexOf('  draw(state'), src.indexOf('private drawStars'));
  it('격자와 하늘이 같은 좌표(화면 픽셀마다의 U, V)를 쓴다', () => {
    expect(src.match(/screenCoords\(/g)!.length).toBe(1);
    const grid = src.slice(src.indexOf('private drawGrid'), src.indexOf('private updateCoords'));
    const sky = src.slice(src.indexOf('private drawSky'), src.indexOf('private drawHoles') > 0 ? src.indexOf('private drawHoles') : undefined);
    expect(grid).toContain('uv[p]');
    expect(sky).toContain('uv[p]');
    expect(grid).not.toContain('gridCoords(');
    expect(sky).not.toContain('spaceAt(');
  });
  it('순서: 하늘(배경) → 격자 → 시간장(색조, 등고선) → 벽·균열 → 블랙홀 → 물체 → 값·UI. 두 장은 배경 바로 위, 다른 모든 것의 아래', () => {
    const order = ['this.drawSky(', 'this.drawGrid(', 'this.drawTimeTint(', 'this.strokeContours(', 'this.drawParticles(', 'this.drawGround(', 'this.drawHoles(', 'this.drawSwitches(', 'this.drawDoors(', 'this.drawFruits(', 'this.drawBoxes(', 'this.drawHero(', 'this.drawTimers(', 'this.drawHud('];
    const at = order.map((name) => draw.indexOf(name));
    at.forEach((i, k) => {
      expect(i, order[k]).toBeGreaterThan(-1);
      if (k > 0) expect(i, `${order[k - 1]} → ${order[k]}`).toBeGreaterThan(at[k - 1]);
    });
    // 장을 그리는 것은 벽보다 뒤에 다시 나오지 않는다
    const afterGround = draw.slice(draw.indexOf('this.drawGround('));
    for (const name of ['this.drawSky(', 'this.drawGrid(', 'this.drawTimeTint(', 'this.strokeContours(']) expect(afterGround, name).not.toContain(name);
    expect(draw).not.toContain('this.drawStars(');
  });
  it('바닥 타일은 그리지 않는다 (열린 공간): 벽과 균열만 그린다', () => {
    const ground = src.slice(src.indexOf('private drawGround'), src.indexOf('private drawTimeTint'));
    expect(ground).not.toContain('art.floor');
    expect(ground).toContain('art.wall');
    expect(ground).toContain('COLOR_RIFT');
    expect(src).not.toContain('art.floor');
  });
  it('최근접 샘플링: 텍셀을 섞지 않고 그대로 가져온다 (Math.floor), 과장 계수 없음', () => {
    const sky = src.slice(src.indexOf('private drawSky'));
    expect(sky).toMatch(/Math\.floor\(v \* SKY_TEXELS\)/);
    expect(sky).toMatch(/Math\.floor\(u \* SKY_TEXELS\)/);
  });
});
