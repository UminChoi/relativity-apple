// 화면 쪽 순수 로직: 카메라 위치, 등고선 묶기. (그리기 자체는 scripts/screenshot.mjs 로 확인한다)
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { followCamera, toScreen } from '../src/render/camera';
import { chainSegments, contours } from '../src/render/contours';
import { heroSizeAt } from '../src/sim/world';
import { createState } from '../src/sim/sim';
import { roomLevel } from './helpers';

describe('카메라', () => {
  it('화면보다 작은 맵은 가운데에 고정된다', () => {
    const s = createState(roomLevel(10, 8, { entities: [{ type: 'player', x: 2, y: 2 }] }));
    const c = followCamera(s, 1280, 720);
    expect(c.cx).toBe(5);
    expect(c.cy).toBe(4);
  });

  it('큰 맵에서는 주인공을 따라가되 가장자리에서 멈추고, 주인공은 항상 화면 안에 있다', () => {
    const s = createState(roomLevel(60, 40, { entities: [{ type: 'player', x: 30, y: 20 }] }));
    expect(followCamera(s, 1280, 720)).toMatchObject({ cx: 30, cy: 20 });
    for (const [x, y] of [[1.5, 1.5], [58.5, 38.5], [1.5, 38.5], [30, 1.5]]) {
      s.hero.x = x;
      s.hero.y = y;
      const c = followCamera(s, 1280, 720);
      const [sx, sy] = toScreen(c, 1280, 720, x, y);
      expect(sx).toBeGreaterThan(0);
      expect(sx).toBeLessThan(1280);
      expect(sy).toBeGreaterThan(0);
      expect(sy).toBeLessThan(720);
      // 맵 바깥은 여백(1타일)까지만 보인다
      expect(c.cx - 640 / c.scale).toBeGreaterThanOrEqual(-1 - 1e-9);
      expect(c.cx + 640 / c.scale).toBeLessThanOrEqual(61 + 1e-9);
    }
  });

  it('모든 레벨: 주인공이 조금 움직이면 카메라도 조금만 움직인다 (튀지 않는다)', () => {
    for (const level of LEVELS) {
      const s = createState(level);
      for (let y = 0.5; y < s.height; y += 0.5) {
        let prev = null as null | { cx: number; cy: number; scale: number };
        for (let x = 0.5; x < s.width; x += 0.02) {
          s.hero.x = x;
          s.hero.y = y;
          const c = followCamera(s, 1280, 720);
          if (prev) {
            // 주인공의 화면상 위치 변화가 한 스텝에 몸 크기의 1/3을 넘지 않는다
            const px = Math.abs((x - c.cx) * c.scale - (x - 0.02 - prev.cx) * prev.scale);
            expect(px).toBeLessThan(heroSizeAt(s, x, y) * c.scale * 0.34);
            expect(Math.abs(Math.log2(c.scale / prev.scale))).toBeLessThan(0.05);
          }
          prev = c;
        }
      }
    }
  });
});

describe('카메라와 밀도', () => {
  it('제자리에서 밀도만 변하면 주인공의 화면 위치와 크기는 그대로이고 세상만 커지거나 작아진다', () => {
    const level = roomLevel(60, 40, {
      space: [{ shape: 'rect', pos: [30, 20], size: [80, 60], strength: 1, falloff: 2 }],
      entities: [{ type: 'player', x: 4, y: 30 }],
    });
    const s = createState(level);
    const at = (S: number) => {
      s.spaceSrc[0].cur = Math.log2(S);
      const c = followCamera(s, 1280, 720);
      return { pos: toScreen(c, 1280, 720, s.hero.x, s.hero.y), size: heroSizeAt(s, s.hero.x, s.hero.y) * c.scale, far: toScreen(c, 1280, 720, 30, 20) };
    };
    const one = at(1);
    for (const S of [0.5, 0.7, 1.4, 2]) {
      const v = at(S);
      expect(v.pos[0]).toBeCloseTo(one.pos[0], 6);
      expect(v.pos[1]).toBeCloseTo(one.pos[1], 6);
      expect(v.size).toBeCloseTo(one.size, 6);
      // 다른 곳은 주인공의 화면 위치를 중심으로 S배 멀어지거나 가까워진다
      expect(v.far[0] - v.pos[0]).toBeCloseTo((one.far[0] - one.pos[0]) * S, 6);
    }
  });
});

describe('등고선', () => {
  it('원형 장의 등고선 선분은 하나의 닫힌 꺾은선으로 묶인다', () => {
    const segs = contours((x, y) => -Math.hypot(x - 5, y - 5), { x0: 0, y0: 0, x1: 10, y1: 10 }, 0.25, [-3]).get(-3)!;
    const lines = chainSegments(segs);
    expect(lines.length).toBe(1);
    expect(lines[0].length).toBe(segs.length + 1);
    expect(lines[0][0]).toEqual(lines[0][lines[0].length - 1]);
    for (const [x, y] of lines[0]) expect(Math.hypot(x - 5, y - 5)).toBeCloseTo(3, 1);
  });
});

describe('화면 보간', () => {
  it('직전 스텝과 현재 스텝 사이를 섞되 시뮬레이션 상태는 바꾸지 않는다', async () => {
    const { blendState, capturePose } = await import('../src/render/interp');
    const { step } = await import('../src/sim/sim');
    const s = createState(LEVELS[4]); // 순찰 장애물이 있는 레벨 5
    for (let i = 0; i < 30; i++) step(s, { dx: 1, dy: 0 });
    const prev = capturePose(s);
    step(s, { dx: 1, dy: 0 });
    const frozen = JSON.stringify(s);
    const half = blendState(s, prev, 0.5);
    expect(half.hero.x).toBeCloseTo((prev.hx + s.hero.x) / 2, 12);
    expect(half.patrols[0].y).toBeCloseTo((prev.patrols[0][1] + s.patrols[0].y) / 2, 12);
    expect(blendState(s, prev, 0).hero.x).toBe(prev.hx);
    expect(blendState(s, prev, 1)).toBe(s);
    expect(blendState(s, null, 0.3)).toBe(s);
    expect(JSON.stringify(s)).toBe(frozen);
    // 섞은 상태에서도 화면상 크기는 그대로
    const c0 = followCamera(s, 1280, 720), c1 = followCamera(half, 1280, 720);
    expect(heroSizeAt(half, half.hero.x, half.hero.y) * c1.scale).toBeCloseTo(heroSizeAt(s, s.hero.x, s.hero.y) * c0.scale, 9);
  });
});
