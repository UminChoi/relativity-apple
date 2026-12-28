// 배경의 별: 수가 줄었고, 각자 원호(곡선)를 그리며 천천히 끊김 없이 움직인다.
import { describe, expect, it } from 'vitest';
import { makeStars, starAlpha, starPos, STAR_PIVOT, STAR_TOTAL } from '../src/render/stars';

const W = 427, H = 240;
const visible = (t: number) => makeStars().filter((s) => {
  const [x, y] = starPos(s, t, W, H);
  return x >= 0 && y >= 0 && x < W && y < H;
});

describe('배경의 별', () => {
  it('한 번에 화면에 보이는 별은 20~70개다 (이전에는 260개)', () => {
    expect(makeStars().length).toBe(STAR_TOTAL);
    for (const t of [0, 7, 31.5, 120, 600, 3000]) {
      const n = visible(t).length;
      expect(n).toBeGreaterThanOrEqual(20);
      expect(n).toBeLessThanOrEqual(70);
    }
  });

  it('같은 씨앗이면 같은 별이 나온다 (화면 표시용 난수는 고정)', () => {
    expect(makeStars(42)).toEqual(makeStars(42));
    expect(makeStars(42)).not.toEqual(makeStars(7));
  });

  it('각 별은 화면 밖의 한 점을 중심으로 한 원 위를 돈다: 궤적이 직선이 아니라 곡선이다', () => {
    const px = STAR_PIVOT[0] * W, py = STAR_PIVOT[1] * H;
    expect(py).toBeGreaterThan(H); // 중심은 화면 아래 바깥
    for (const s of makeStars().slice(0, 60)) {
      const pts = [0, 20, 40].map((t) => starPos(s, t, W, H));
      for (const [x, y] of pts) expect(Math.hypot(x - px, y - py)).toBeCloseTo(s.r * H, 6);
      // 세 점이 한 직선 위에 있지 않다 (가운데 점이 양 끝을 잇는 선에서 벗어난다)
      const [a, b, c] = pts;
      const cross = (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0]);
      const sag = Math.abs(cross) / Math.hypot(c[0] - a[0], c[1] - a[1]);
      expect(sag).toBeGreaterThan(0.005 * s.r * H);
      // 모두 같은 방향으로 돈다
      expect(s.omega).toBeGreaterThan(0);
    }
  });

  it('움직임은 느리고 끊기지 않는다: 한 프레임(1/60초)에 0.25픽셀 미만, 가까운 층이 더 빠르다', () => {
    const stars = makeStars();
    for (const s of stars) {
      const [x0, y0] = starPos(s, 10, W, H), [x1, y1] = starPos(s, 10 + 1 / 60, W, H);
      const d = Math.hypot(x1 - x0, y1 - y0);
      expect(d).toBeGreaterThan(0);
      expect(d).toBeLessThan(0.25);
    }
    // 30초 동안에는 눈에 보일 만큼 움직인다
    const moved = visible(0).map((s) => {
      const [x0, y0] = starPos(s, 0, W, H), [x1, y1] = starPos(s, 30, W, H);
      return Math.hypot(x1 - x0, y1 - y0);
    });
    expect(Math.min(...moved)).toBeGreaterThan(15);
    const omegas = stars.map((s) => s.omega);
    expect(Math.max(...omegas) / Math.min(...omegas)).toBeGreaterThan(1.5);
  });

  it('밝기는 세 단계로만 반짝인다', () => {
    const s = makeStars()[3];
    const levels = new Set<number>();
    for (let t = 0; t < 60; t += 0.05) levels.add(Number((starAlpha(s, t) / Math.min(1, s.a)).toFixed(3)));
    expect([...levels].sort()).toEqual([0.45, 0.75, 1]);
  });
});
