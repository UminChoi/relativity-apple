// 열린 무대: 맵 전체가 보이는 카메라, 맵 밖의 열린 공간과 보이지 않는 경계벽, 화면 밖 표시
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { followCamera, levelCamera, stageCamera, toScreen } from '../src/render/camera';
import { EDGE_INSET, EDGE_TOP_EXTRA, edgeMark } from '../src/render/offscreen';
import { spaceAt } from '../src/sim/field';
import { createState, step } from '../src/sim/sim';
import { BOUND_MARGIN, STAGE_PAD, boundsOf, followsHero, stageOf } from '../src/sim/stage';
import type { Level, State } from '../src/sim/types';
import { heroRect, heroSizeAt, hitsWalls, outOfBounds, rectAt, tileChar } from '../src/sim/world';

const SIZES: [number, number][] = [[1280, 720], [640, 360], [1024, 768], [720, 1280]];
const run = (s: State, n: number, dx: number, dy: number) => {
  for (let i = 0; i < n; i++) step(s, { dx, dy });
};
const open = (w: number, h: number, extra: Partial<Level> = {}): Level => ({
  id: 99, name: 'test', map: Array.from({ length: h }, () => '.'.repeat(w)), time: [], space: [], hunger: { time: Infinity }, entities: [{ type: 'player', x: w / 2, y: h / 2 }], ...extra,
});

describe('무대와 카메라', () => {
  it('무대는 맵 전체와 둘레 여백을 담는 16:9 사각형이고, 맵 가운데에 맞춰져 있다', () => {
    for (const [w, h] of [[14, 8], [46, 7], [10, 30], [23, 9]]) {
      const st = stageOf(w, h);
      expect((st.x1 - st.x0) / (st.y1 - st.y0)).toBeCloseTo(16 / 9, 9);
      expect(st.x0).toBeLessThanOrEqual(-STAGE_PAD + 1e-9);
      expect(st.y0).toBeLessThanOrEqual(-STAGE_PAD + 1e-9);
      expect(st.x1).toBeGreaterThanOrEqual(w + STAGE_PAD - 1e-9);
      expect(st.y1).toBeGreaterThanOrEqual(h + STAGE_PAD - 1e-9);
      expect((st.x0 + st.x1) / 2).toBeCloseTo(w / 2, 9);
      expect((st.y0 + st.y1) / 2).toBeCloseTo(h / 2, 9);
      // 한쪽은 여백에 꼭 맞는다 (필요 이상으로 작게 보이지 않는다)
      expect(Math.min(-STAGE_PAD - st.x0, -STAGE_PAD - st.y0)).toBeCloseTo(0, 9);
    }
  });

  it('주인공을 따라가는 레벨은 블랙홀(15) 하나뿐이다. 나머지는 모두 맵 전체가 보이는 카메라를 쓴다', () => {
    expect(LEVELS.filter(followsHero).map((l) => l.id)).toEqual([15]);
    for (const lv of LEVELS) {
      const s = createState(lv);
      const cam = levelCamera(s, 1280, 720);
      expect(cam).toEqual(followsHero(lv) ? followCamera(s, 1280, 720) : stageCamera(s, 1280, 720));
    }
  });

  for (const lv of LEVELS.filter((l) => !followsHero(l))) {
    it(`레벨 ${lv.id}: 기본 상태(주인공 자리의 밀도 1)에서 맵 전체와 모든 요소가 화면 안에 있다`, () => {
      // 공간장을 뺀 상태와(언제나 밀도 1), 실제 시작 상태(주인공 자리의 밀도가 1 인 레벨) 둘 다 본다
      const states = [createState({ ...lv, space: [] })];
      const real = createState(lv);
      if (Math.abs(spaceAt(real, real.hero.x, real.hero.y) - 1) < 1e-6) states.push(real);
      expect(states.length).toBe(2); // 모든 레벨이 밀도 1 인 곳에서 시작한다
      for (const s of states) for (const [w, h] of SIZES) {
        const cam = stageCamera(s, w, h);
        const pts: [number, number][] = [[0, 0], [s.width, 0], [0, s.height], [s.width, s.height]];
        for (const e of lv.entities) {
          if (e.type === 'patrol') pts.push(...e.path);
          else pts.push([e.x, e.y]);
        }
        for (const f of [...lv.time, ...lv.space]) pts.push([f.pos[0], f.pos[1]]);
        for (const [x, y] of pts) {
          const [sx, sy] = toScreen(cam, w, h, x, y);
          expect(sx).toBeGreaterThanOrEqual(-1e-6);
          expect(sx).toBeLessThanOrEqual(w + 1e-6);
          expect(sy).toBeGreaterThanOrEqual(-1e-6);
          expect(sy).toBeLessThanOrEqual(h + 1e-6);
        }
        // 주인공이 움직여도(밀도가 1 인 동안) 카메라는 그대로다
        const moved = { ...s, hero: { ...s.hero, x: s.hero.x + 0.7, y: s.hero.y - 0.4 } };
        if (Math.abs(spaceAt(moved, moved.hero.x, moved.hero.y) - 1) < 1e-9) {
          const c2 = stageCamera(moved, w, h);
          expect(c2.cx).toBeCloseTo(cam.cx, 9);
          expect(c2.cy).toBeCloseTo(cam.cy, 9);
          expect(c2.scale).toBeCloseTo(cam.scale, 9);
        }
      }
    });
  }

  it('16:9 화면에서는 무대가 화면에 꼭 맞는다 (가장 긴 레벨도 타일이 25픽셀 이상)', () => {
    for (const lv of LEVELS.filter((l) => !followsHero(l))) {
      const s = createState({ ...lv, space: [] });
      const st = stageOf(s.width, s.height);
      const cam = stageCamera(s, 1280, 720);
      expect(cam.scale).toBeCloseTo(1280 / (st.x1 - st.x0), 9);
      expect(cam.scale).toBeGreaterThan(25);
      expect(toScreen(cam, 1280, 720, st.x0, st.y0).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 0]);
    }
  });

  it('밀도가 변하면 주인공의 화면 위치를 고정점으로 S 배 확대·축소된다 (주인공의 화면상 크기는 그대로)', () => {
    const lv = LEVELS.find((l) => l.id === 6)!;
    const flat = createState({ ...lv, space: [] });
    const s = createState(lv);
    let seen = 0;
    for (const [x, y] of [[9.5, 4.5], [10.5, 4.5], [6, 4.5], [12, 3]]) {
      s.hero.x = flat.hero.x = x;
      s.hero.y = flat.hero.y = y;
      const S = spaceAt(s, x, y);
      if (Math.abs(S - 1) > 0.05) seen++;
      const c0 = stageCamera(flat, 1280, 720), c1 = stageCamera(s, 1280, 720);
      expect(c1.scale).toBeCloseTo(c0.scale * S, 6);
      const a = toScreen(c0, 1280, 720, x, y), b = toScreen(c1, 1280, 720, x, y);
      expect(b[0]).toBeCloseTo(a[0], 6);
      expect(b[1]).toBeCloseTo(a[1], 6);
      expect(heroSizeAt(s, x, y) * c1.scale).toBeCloseTo(heroSizeAt(flat, x, y) * c0.scale, 6);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('맵 밖의 열린 공간과 보이지 않는 경계벽', () => {
  it('경계는 무대에서 BOUND_MARGIN 만큼 더 나간 곳이다: 화면 밖이지만 멀지 않다', () => {
    for (const lv of LEVELS) {
      const s = createState(lv);
      const st = stageOf(s.width, s.height, followsHero(lv));
      expect(s.bounds).toEqual(boundsOf(s.width, s.height, followsHero(lv)));
      for (const [edge, stage] of [[-s.bounds.x0, -st.x0], [-s.bounds.y0, -st.y0], [s.bounds.x1, st.x1], [s.bounds.y1, st.y1]]) {
        expect(edge - stage).toBeGreaterThanOrEqual(BOUND_MARGIN);
        expect(edge - stage).toBeLessThan(BOUND_MARGIN + 1);
      }
    }
  });

  it('맵 밖은 걸을 수 있는 열린 공간이다. 경계 너머는 벽으로 판정한다 (그려지지 않는다)', () => {
    const s = createState(open(14, 8));
    expect(tileChar(s, -1, 3)).toBe('.');
    expect(tileChar(s, 20, -5)).toBe('.');
    expect(hitsWalls(s, rectAt(-1.5, 3, 0.8))).toBe(false);
    const b = s.bounds;
    expect(hitsWalls(s, rectAt(b.x0 + 0.41, 3, 0.8))).toBe(false);
    expect(hitsWalls(s, rectAt(b.x0 + 0.39, 3, 0.8))).toBe(true);
    expect(hitsWalls(s, rectAt(3, b.y1 - 0.39, 0.8))).toBe(true);
    expect(outOfBounds(s, { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 })).toBe(false);
  });

  it('네 방향 어디로 계속 걸어도 경계에서 멈춘다. 그때 주인공은 화면 밖에 있다', () => {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) {
      const s = createState(open(14, 8));
      run(s, 400, dx, dy);
      expect(s.status).toBe('playing');
      const r = heroRect(s), b = s.bounds;
      expect(outOfBounds(s, r)).toBe(false);
      if (dx < 0) expect(r.x0).toBeCloseTo(b.x0, 2);
      if (dx > 0) expect(r.x1).toBeCloseTo(b.x1, 2);
      if (dy < 0) expect(r.y0).toBeCloseTo(b.y0, 2);
      if (dy > 0) expect(r.y1).toBeCloseTo(b.y1, 2);
      const before = [s.hero.x, s.hero.y];
      run(s, 60, dx, dy);
      expect([s.hero.x, s.hero.y]).toEqual(before);
      // 화면 밖: 가장자리 표시가 나온다
      const cam = stageCamera(s, 1280, 720);
      const [sx, sy] = toScreen(cam, 1280, 720, s.hero.x, s.hero.y);
      const mark = edgeMark(sx, sy, (heroSizeAt(s, s.hero.x, s.hero.y) / 2) * cam.scale, 1280, 720);
      expect(mark).not.toBeNull();
      expect([mark!.ux, mark!.uy]).toEqual([dx, dy]);
      // 돌아올 수 있다
      run(s, 60, -dx, -dy);
      expect(edgeMark(...toScreen(stageCamera(s, 1280, 720), 1280, 720, s.hero.x, s.hero.y), 10, 1280, 720)).toBeNull();
    }
  });

  it('상자도 경계 너머로는 밀리지 않는다', () => {
    const s = createState(open(14, 8, { entities: [{ type: 'player', x: 3, y: 4 }, { type: 'box', x: 5, y: 4, size: 0.8 }] }));
    run(s, 1500, 1, 0);
    expect(s.boxes[0].x + 0.4).toBeCloseTo(s.bounds.x1, 2);
    expect(s.hero.x).toBeLessThan(s.boxes[0].x);
  });

  it("맵 가장자리의 'W' 벽과 균열은 맵 밖으로 이어진다: 밖으로 돌아서 지나갈 수 없다", () => {
    const s = createState({ id: 99, name: 't', map: ['...W. .', '...#. .', '..... .', '...W. .'], time: [], space: [], entities: [{ type: 'player', x: 1, y: 2.5 }] });
    expect(tileChar(s, 3, 0)).toBe('#');
    expect(tileChar(s, 3, 1)).toBe('#');
    for (const j of [-1, -4, 4, 9]) {
      expect(tileChar(s, 3, j)).toBe('#'); // 'W' 위아래로 벽이 이어진다
      expect(tileChar(s, 5, j)).toBe(' '); // 균열도 이어진다
      expect(tileChar(s, 4, j)).toBe('.');
      expect(tileChar(s, 2, j)).toBe('.');
    }
    expect(tileChar(s, -2, 1)).toBe('.'); // 왼쪽 가장자리는 평범한 바닥이라 열려 있다
    expect(hitsWalls(s, rectAt(3.5, -3, 0.8))).toBe(true);
  });

  it('벽이 길을 막는 레벨: 맵 밖으로 돌아가도 벽·균열 너머로 갈 수 없다 (경계까지 이어져 있다)', () => {
    // 레벨 6 의 가운데 벽(x = 10), 레벨 7 의 두 균열(x = 8, 18), 레벨 14 의 벽(x = 7)
    for (const [id, col, kind] of [[6, 10, '#'], [7, 8, ' '], [7, 18, ' '], [14, 7, '#'], [11, 13, '#']] as [number, number, string][]) {
      const s = createState(LEVELS.find((l) => l.id === id)!);
      for (let j = s.bounds.y0; j < 0; j++) expect(tileChar(s, col, j)).toBe(kind);
      for (let j = s.height; j < s.bounds.y1; j++) expect(tileChar(s, col, j)).toBe(kind);
    }
  });
});

describe('화면 밖 표시', () => {
  const W = 480, H = 270;
  it('화면에 조금이라도 걸쳐 있으면 표시하지 않는다', () => {
    expect(edgeMark(100, 100, 8, W, H)).toBeNull();
    expect(edgeMark(-7, 100, 8, W, H)).toBeNull();
    expect(edgeMark(W + 7, H + 7, 8, W, H)).toBeNull();
    expect(edgeMark(-9, 100, 8, W, H)).not.toBeNull();
  });

  it('완전히 나가면 가장 가까운 화면 가장자리에, 나간 방향(8방향)과 함께 표시한다', () => {
    expect(edgeMark(-40, 100, 8, W, H)).toEqual({ x: EDGE_INSET, y: 100, ux: -1, uy: 0 });
    expect(edgeMark(W + 40, 100, 8, W, H)).toEqual({ x: W - EDGE_INSET, y: 100, ux: 1, uy: 0 });
    expect(edgeMark(200, H + 30, 8, W, H)).toEqual({ x: 200, y: H - EDGE_INSET, ux: 0, uy: 1 });
    // 위쪽은 HUD 를 피해 조금 더 내려온다
    expect(edgeMark(200, -30, 8, W, H)).toEqual({ x: 200, y: EDGE_INSET + EDGE_TOP_EXTRA, ux: 0, uy: -1 });
    expect(edgeMark(W + 50, H + 50, 8, W, H)).toMatchObject({ x: W - EDGE_INSET, y: H - EDGE_INSET, ux: 1, uy: 1 });
    expect(edgeMark(-50, -50, 8, W, H)).toMatchObject({ ux: -1, uy: -1 });
  });

  it('사과와 주인공이 같은 표시를 쓴다 (렌더러)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8');
    const fruit = src.slice(src.indexOf('private drawOffscreenFruits('), src.indexOf('private drawOffscreenHero('));
    const hero = src.slice(src.indexOf('private drawOffscreenHero('), src.indexOf('private edgeBadge('));
    for (const body of [fruit, hero]) {
      expect(body).toMatch(/edgeMark\(/);
      expect(body).toMatch(/this\.edgeBadge\(/);
    }
    expect(src).toMatch(/this\.drawOffscreenFruits\(state, cam\);\s*this\.drawOffscreenHero\(state, cam\);\s*this\.drawHud\(/);
  });
});
