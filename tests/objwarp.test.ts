// 물체의 도트 그림을 격자·하늘과 같은 좌표(화면 픽셀마다의 U, V)로 그린다.
// 평탄한 곳에서는 그림 그대로(항등), 밀도 S 인 곳에서는 1 / S 로 눌린다. 중심은 물체가 있는 자리 그대로이고, 과장 계수는 없다.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { coordsAt, heroGrid, screenCoords, spaceGrid } from '../src/render/grid';
import { dotAt, MIN_DENSITY, warpBox, warpDots, type Box, type Dots } from '../src/render/objwarp';
import { FRUIT_RADIUS, HERO_BASE_SIZE } from '../src/sim/constants';
import { spaceAt } from '../src/sim/field';
import { createState } from '../src/sim/sim';
import type { State } from '../src/sim/types';
import { heroSizeAt } from '../src/sim/world';

const level = (id: number) => createState(LEVELS.find((l) => l.id === id)!);
const W = 240, H = 160;

/** 꽉 찬 n × n 그림: 도트마다 색이 다르다 (r = 열, g = 행) */
const solid = (n: number): Dots => {
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data.set([x * 10, y * 10, 200, 255], (y * n + x) * 4);
  return { w: n, h: n, data };
};

interface Drawn {
  box: Box;
  out: Uint8ClampedArray;
  count: number;
  /** 그려진 픽셀의 범위와 무게중심 (화면 픽셀) */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
}

/** 물체를 (wx, wy) 에 고유 크기 lw × lh 로, 카메라를 그 물체에 맞춰 그린다 */
function draw(s: State, grid: ReturnType<typeof spaceGrid>, dots: Dots, wx: number, wy: number, lw: number, lh: number, scale: number): Drawn {
  const cam = { cx: wx, cy: wy, scale };
  const uv = new Float32Array(W * H * 2);
  screenCoords(grid, s.width, s.height, cam, W, H, uv);
  const [u0, v0] = coordsAt(grid, s.width, s.height, wx, wy);
  const box = warpBox(W / 2, H / 2, lw, lh, scale, W, H);
  const out = new Uint8ClampedArray((box.x1 - box.x0) * (box.y1 - box.y0) * 4);
  const count = warpDots(uv, W, dots, u0, v0, lw, lh, box, out);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sx = 0, sy = 0, n = 0;
  const bw = box.x1 - box.x0;
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
    if (out[((y - box.y0) * bw + x - box.x0) * 4 + 3] === 0) continue;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    sx += x + 0.5; sy += y + 0.5; n++;
  }
  expect(n).toBe(count);
  return { box, out, count, minX, maxX, minY, maxY, cx: sx / n, cy: sy / n };
}

describe('평탄한 공간: 변형 없음 (항등)', () => {
  it('그림이 그대로 정사각으로 확대되어 보인다: 도트 하나가 화면에서 같은 크기의 정사각형', () => {
    for (const id of [1, 3]) {
      const s = level(id), g = heroGrid(s);
      const dots = solid(16);
      // 고유 크기 0.8, 화면 배율 40 → 32 × 32 픽셀, 도트 하나가 2 × 2 픽셀
      const d = draw(s, g, dots, 4.5, 3.5, 0.8, 0.8, 40);
      expect(d.count).toBe(32 * 32);
      expect(d.maxX - d.minX + 1).toBe(32);
      expect(d.maxY - d.minY + 1).toBe(32);
      expect(d.cx).toBeCloseTo(W / 2, 6);
      expect(d.cy).toBeCloseTo(H / 2, 6);
      const bw = d.box.x1 - d.box.x0;
      for (let y = d.minY; y <= d.maxY; y++) for (let x = d.minX; x <= d.maxX; x++) {
        const k = ((y - d.box.y0) * bw + x - d.box.x0) * 4;
        expect(d.out[k]).toBe(Math.floor((x - d.minX) / 2) * 10);
        expect(d.out[k + 1]).toBe(Math.floor((y - d.minY) / 2) * 10);
      }
    }
  });

  it('공간장이 있는 레벨에서도 밀도가 1인 곳의 물체는 그대로다 (레벨 15: 시작 자리의 주인공)', () => {
    const s = level(15), g = heroGrid(s);
    expect(spaceAt(s, s.hero.x, s.hero.y)).toBeCloseTo(1, 6);
    const d = draw(s, g, solid(16), s.hero.x, s.hero.y, HERO_BASE_SIZE, HERO_BASE_SIZE, 40);
    expect(d.maxX - d.minX + 1).toBe(32);
    expect(d.maxY - d.minY + 1).toBe(32);
    expect(d.count).toBe(32 * 32);
  });

  it('투명한 도트는 그리지 않는다, 색은 섞이지 않는다 (그림에 있는 색만)', () => {
    const s = level(1), g = heroGrid(s);
    const dots = solid(8);
    for (let k = 3; k < dots.data.length; k += 8) dots.data[k] = 0; // 한 칸 걸러 투명
    const d = draw(s, g, dots, 4.3, 3.1, 0.6, 0.6, 37);
    const colors = new Set<number>();
    for (let k = 0; k < d.out.length; k += 4) if (d.out[k + 3]) colors.add((d.out[k] << 16) | (d.out[k + 1] << 8) | d.out[k + 2]);
    const src = new Set<number>();
    for (let k = 0; k < dots.data.length; k += 4) if (dots.data[k + 3]) src.add((dots.data[k] << 16) | (dots.data[k + 1] << 8) | dots.data[k + 2]);
    expect(colors.size).toBe(32);
    for (const c of colors) expect(src.has(c)).toBe(true);
  });
});

describe('휘어진 공간: 격자와 같은 변환으로 눌린다', () => {
  it('주인공: 그려진 너비·높이가 충돌 크기(고유 크기 / S)와 같다 — 레벨 15 에서 블랙홀로 다가가며, 레벨 6 의 밀도 ×2 안에서', () => {
    const scale = 60;
    const spots: [number, number, number][] = [];
    const s15 = level(15), hole = s15.level.holes![0];
    for (const dist of [8, 5, 3.5, 2.5, 1.9]) spots.push([15, hole.pos[0] - dist, hole.pos[1]]);
    spots.push([6, 10.5, 7.75]);
    let densest = 1;
    for (const [id, x, y] of spots) {
      const s = level(id);
      [s.hero.x, s.hero.y] = [x, y];
      const g = heroGrid(s);
      const S = spaceAt(s, x, y);
      densest = Math.max(densest, S);
      const d = draw(s, g, solid(16), x, y, HERO_BASE_SIZE, HERO_BASE_SIZE, scale);
      const want = heroSizeAt(s, x, y) * scale; // 시뮬레이션이 쓰는 충돌 크기 (화면 픽셀)
      expect(want).toBeCloseTo((HERO_BASE_SIZE / S) * scale, 6);
      // 블랙홀 쪽은 더 눌리므로(몸 안에서도 S 가 변한다) 너비는 조금 다를 수 있다: 10% + 1픽셀 이내
      expect(Math.abs(d.maxX - d.minX + 1 - want)).toBeLessThan(want * 0.1 + 1.01);
      expect(Math.abs(d.maxY - d.minY + 1 - want)).toBeLessThan(want * 0.1 + 1.01);
      // 중심은 주인공이 있는 자리 그대로 (위치는 옮기지 않는다)
      expect(Math.abs(d.cx - W / 2)).toBeLessThan(want * 0.06 + 0.6);
      expect(Math.abs(d.cy - H / 2)).toBeLessThan(want * 0.06 + 0.6);
    }
    expect(densest).toBeGreaterThan(2.5);
  });

  it('과장 없음: 그려진 넓이 × S² 가 평탄한 곳의 넓이와 같다 (기준점인 주인공 자리에서는 격자가 직각)', () => {
    const scale = 80;
    const s = level(15), hole = s.level.holes![0];
    const flat = (HERO_BASE_SIZE * scale) ** 2;
    for (const dist of [6, 4, 2.6]) {
      [s.hero.x, s.hero.y] = [hole.pos[0] - dist, hole.pos[1] + 0.4];
      const S = spaceAt(s, s.hero.x, s.hero.y);
      const d = draw(s, heroGrid(s), solid(16), s.hero.x, s.hero.y, HERO_BASE_SIZE, HERO_BASE_SIZE, scale);
      expect((d.count * S * S) / flat).toBeGreaterThan(0.88);
      expect((d.count * S * S) / flat).toBeLessThan(1.12);
    }
  });

  it('사과: 밀도가 높은 곳의 사과는 주인공과 같은 비율(1 / S)로 작게 보인다. 주인공에게서 떨어져 있어도 중심은 제자리', () => {
    const scale = 70;
    const s = level(15), hole = s.level.holes![0];
    // 주인공은 멀리, 사과는 블랙홀 가까이
    [s.hero.x, s.hero.y] = [hole.pos[0] - 7, hole.pos[1] + 1];
    const g = heroGrid(s);
    const L = FRUIT_RADIUS * 2;
    let prev = Infinity;
    for (const dist of [6, 4, 3, 2.2]) {
      const x = hole.pos[0] - dist, y = hole.pos[1];
      const S = spaceAt(s, x, y);
      const d = draw(s, g, solid(16), x, y, L, L, scale);
      const flat = (L * scale) ** 2;
      // 넓이는 S² 로 줄어든다 (격자가 비스듬한 만큼의 차이는 허용: 1 / sin θ)
      expect((d.count * S * S) / flat).toBeGreaterThan(0.85);
      expect((d.count * S * S) / flat).toBeLessThan(1.35);
      expect(d.count).toBeLessThan(prev);
      prev = d.count;
      expect(Math.hypot(d.cx - W / 2, d.cy - H / 2)).toBeLessThan((L / S) * scale * 0.12 + 0.8);
    }
  });

  it('밀도가 낮은 곳(×½)에서는 두 배로 늘어나 보인다 (레벨 12 의 아래쪽 길)', () => {
    const s = level(12);
    let spot: [number, number] | null = null;
    for (let y = 1.5; y < s.height - 1 && !spot; y += 0.25) for (let x = 3; x < s.width - 3; x += 0.5) {
      if ([-1, 0, 1].every((d) => Math.abs(spaceAt(s, x + d, y) - 0.5) < 1e-3) && Math.abs(spaceAt(s, x, y - 0.4) - 0.5) < 1e-3 && Math.abs(spaceAt(s, x, y + 0.4) - 0.5) < 1e-3) { spot = [x, y]; break; }
    }
    expect(spot).not.toBeNull();
    [s.hero.x, s.hero.y] = spot!;
    const d = draw(s, heroGrid(s), solid(16), spot![0], spot![1], 0.5, 0.5, 40);
    expect(Math.abs(d.maxX - d.minX + 1 - 40)).toBeLessThanOrEqual(2); // 0.5 / 0.5 × 40
    expect(Math.abs(d.maxY - d.minY + 1 - 40)).toBeLessThanOrEqual(2);
  });

  it('격자·하늘과 같은 좌표: 물체의 도트 경계는 격자 좌표의 등간격 — 고유 크기 1 인 물체는 정확히 격자 한 칸을 채운다', () => {
    const s = level(15), hole = s.level.holes![0];
    [s.hero.x, s.hero.y] = [hole.pos[0] - 5, hole.pos[1] - 1];
    const g = heroGrid(s);
    const cam = { cx: hole.pos[0] - 3, cy: hole.pos[1], scale: 50 };
    const uv = new Float32Array(W * H * 2);
    screenCoords(g, s.width, s.height, cam, W, H, uv);
    // 격자 칸 (n ≤ U < n + 1, m ≤ V < m + 1) 의 중심에 고유 크기 1 인 그림을 놓는다
    const [uc, vc] = coordsAt(g, s.width, s.height, cam.cx, cam.cy);
    const n = Math.floor(uc), m = Math.floor(vc);
    const box = { x0: 0, y0: 0, x1: W, y1: H };
    const out = new Uint8ClampedArray(W * H * 4);
    warpDots(uv, W, solid(4), n + 0.5, m + 0.5, 1, 1, box, out);
    let inside = 0, mismatch = 0;
    for (let k = 0; k < W * H; k++) {
      const inCell = Math.floor(uv[2 * k]) === n && Math.floor(uv[2 * k + 1]) === m;
      if (inCell) inside++;
      if (inCell !== out[4 * k + 3] > 0) mismatch++;
    }
    expect(inside).toBeGreaterThan(200);
    expect(mismatch).toBe(0);
  });

  it('주인공이 움직이면(기준점이 바뀌면) 멀리 있는 물체의 모양도 함께 바뀐다: 격자와 같은 변환을 쓰기 때문', () => {
    const s = level(15), hole = s.level.holes![0];
    const at: [number, number] = [hole.pos[0] - 2.4, hole.pos[1] - 1.5];
    const shape = (hx: number, hy: number) => {
      [s.hero.x, s.hero.y] = [hx, hy];
      const d = draw(s, heroGrid(s), solid(16), at[0], at[1], 0.6, 0.6, 90);
      return Array.from(d.out).join(',');
    };
    expect(shape(hole.pos[0] - 8, hole.pos[1] + 3)).not.toBe(shape(hole.pos[0] - 3, hole.pos[1] - 4));
  });
});

describe('보조 함수', () => {
  it('dotAt: 중심은 가운데 도트, 고유 크기 밖은 null', () => {
    const d = { w: 16, h: 16 };
    expect(dotAt(d, 5, 7, 5, 7, 0.8, 0.8)).toEqual([8, 8]);
    expect(dotAt(d, 5 - 0.399, 7 + 0.399, 5, 7, 0.8, 0.8)).toEqual([0, 15]);
    expect(dotAt(d, 5 + 0.41, 7, 5, 7, 0.8, 0.8)).toBeNull();
    expect(dotAt(d, 5, 7 - 0.41, 5, 7, 0.8, 0.8)).toBeNull();
    // 가로·세로 고유 크기가 다르면(찌그러짐) 그만큼만 달라진다
    expect(dotAt(d, 5.5, 7, 5, 7, 1.6, 0.8)).toEqual([13, 8]);
  });

  it('warpBox: 가장 낮은 밀도에서 가장 크게 보이는 범위를 덮고, 화면 밖으로 나가지 않는다', () => {
    const b = warpBox(100, 80, 0.8, 0.8, 40, W, H);
    const need = (0.8 / MIN_DENSITY) * 40 / 2;
    expect(b.x0).toBeLessThanOrEqual(100 - need);
    expect(b.x1).toBeGreaterThanOrEqual(100 + need);
    expect(b.y0).toBeLessThanOrEqual(80 - need);
    const edge = warpBox(5, 5, 0.8, 0.8, 40, W, H);
    expect(edge.x0).toBe(0);
    expect(edge.y0).toBe(0);
    const off = warpBox(-500, 80, 0.8, 0.8, 40, W, H);
    expect(off.x1 - off.x0).toBeLessThanOrEqual(0);
  });
});
