// 픽셀 아트 공통: 화면 해상도, 디더링 행렬, 픽셀 선분. DOM 에 의존하지 않는다 (테스트 가능).
// 게임 화면 전체(타일·스프라이트·UI·글자)를 하나의 저해상도 캔버스에 그리고, 정수 배로 최근접(nearest-neighbor) 확대한다.

/** 저해상도 캔버스의 짧은 변 기준 픽셀 수 */
export const PIXEL_ROWS = 240;
/** S = 1 일 때 타일 하나의 픽셀 수 (PIXEL_ROWS / VIEW_TILES). 스프라이트는 이 크기에 맞춰 그렸다. */
export const TILE_PX = 20;

/** 창 크기(CSS 픽셀)에서 저해상도 픽셀 하나를 몇 배로 확대할지 (정수) */
export function pixelScale(cssW: number, cssH: number): number {
  return Math.max(1, Math.round(Math.min(cssW, cssH) / PIXEL_ROWS));
}

/** 4×4 Bayer 행렬 (0~15). 농도를 점의 밀도로 바꿀 때 쓴다. */
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 화면 픽셀 (x, y) 의 디더링 문턱값, 0~1 사이 (16단계) */
export const bayer = (x: number, y: number): number => (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

/** 농도 a(0~1)를 levels 단계로 줄이되, 단계 사이는 점의 밀도로 표현한다 */
export function ditherLevel(a: number, levels: number, x: number, y: number): number {
  return Math.min(levels, Math.floor(a * levels + bayer(x, y))) / levels;
}

/** 정수 격자 위의 선분 (Bresenham). 끝점을 포함해 지나는 픽셀마다 plot 을 부른다. */
export function pixelLine(x0: number, y0: number, x1: number, y1: number, plot: (x: number, y: number) => void) {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 4096; guard++) {
    plot(x0, y0);
    if (x0 === x1 && y0 === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** 반지름 r 인 원 위의 픽셀들 (각도 순, 중복 없음). frac(0~1) 만큼만, 12시 방향에서 시계 방향으로. */
export function pixelArc(r: number, frac = 1): [number, number][] {
  const out: [number, number][] = [];
  const seen = new Set<number>();
  const n = Math.max(8, Math.ceil(2 * Math.PI * r * 2));
  const end = Math.round(n * Math.min(1, Math.max(0, frac)));
  for (let k = 0; k <= end; k++) {
    const a = -Math.PI / 2 + (k / n) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * r), y = Math.round(Math.sin(a) * r);
    const key = (x + 512) * 1024 + (y + 512);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([x, y]);
  }
  return out;
}
