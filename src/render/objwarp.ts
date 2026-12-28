// 물체(주인공, 사과, 씨앗, 상자, 순찰자, 대시 잔상)의 도트 그림을 배경·격자와 같은 좌표 변환으로 그린다.
// 물체는 "고유 거리 좌표" (U, V) 위에 놓인 그림이다: 중심이 (u0, v0) = 물체가 있는 자리의 격자 좌표이고,
// 고유 길이로 가로 lw, 세로 lh 를 차지한다. 화면의 한 픽셀에는, 그 픽셀의 격자 좌표 (U, V) 가 가리키는 그림의 도트가 보인다:
//   도트 번호 = ⌊ ((U − u0) / lw + ½) × 그림 너비 ⌋
// 그림을 늘이거나 줄여 붙이는 것이 아니라 픽셀마다 변환된 좌표에서 도트를 골라 오는 것이라(최근접), 도트는 섞이지 않는다.
// 평탄한 곳은 U = x, V = y 라 그림 그대로이고, 밀도 S 인 곳에서는 격자 칸·배경과 똑같이 1 / S 로 눌려 보인다.
// 격자가 비스듬한 곳에서는 그림도 격자 칸을 따라 기운다. 곱하는 계수(과장)는 없다.
// DOM 에 의존하지 않는다 (테스트 가능).

/** 도트 그림 (RGBA) */
export interface Dots {
  w: number;
  h: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** 화면에서 물체가 그려질 수 있는 범위 (픽셀, x1·y1 은 포함하지 않음) */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 범위를 잡을 때 가정하는 가장 낮은 밀도 (이 게임의 공간장은 ×½ 까지) */
export const MIN_DENSITY = 0.5;

/**
 * 중심이 화면 (cx, cy) 이고 고유 크기가 lw × lh 인 물체가 그려질 수 있는 화면 범위.
 * 밀도가 가장 낮을 때(×½) 가장 크게 보이고, 격자가 비스듬하면 대각선만큼 더 퍼질 수 있어 넉넉히 잡는다.
 */
export function warpBox(cx: number, cy: number, lw: number, lh: number, scale: number, w: number, h: number): Box {
  const half = (Math.hypot(lw, lh) / 2 / MIN_DENSITY) * scale + 2;
  return {
    x0: Math.max(0, Math.floor(cx - half)),
    y0: Math.max(0, Math.floor(cy - half)),
    x1: Math.min(w, Math.ceil(cx + half) + 1),
    y1: Math.min(h, Math.ceil(cy + half) + 1),
  };
}

/** 격자 좌표 (u, v) 가 가리키는 그림의 도트 [tx, ty]. 그림 밖이면 null */
export function dotAt(dots: Pick<Dots, 'w' | 'h'>, u: number, v: number, u0: number, v0: number, lw: number, lh: number): [number, number] | null {
  const tx = Math.floor(((u - u0) / lw + 0.5) * dots.w), ty = Math.floor(((v - v0) / lh + 0.5) * dots.h);
  return tx >= 0 && ty >= 0 && tx < dots.w && ty < dots.h ? [tx, ty] : null;
}

/**
 * 범위 box 안의 화면 픽셀마다, 화면 좌표 버퍼 uv (격자·하늘과 함께 쓰는 것: uv[2k] = U, uv[2k + 1] = V, k = y × w + x) 에서
 * 그 픽셀이 가리키는 도트를 골라 out (box 크기의 RGBA) 에 쓴다. 쓴 픽셀 수를 돌려준다.
 */
export function warpDots(uv: Float32Array, w: number, dots: Dots, u0: number, v0: number, lw: number, lh: number, box: Box, out: Uint8ClampedArray | Uint8Array): number {
  const bw = box.x1 - box.x0;
  const kx = dots.w / lw, ky = dots.h / lh;
  const ox = dots.w / 2 - u0 * kx, oy = dots.h / 2 - v0 * ky;
  const src = dots.data;
  let count = 0;
  for (let y = box.y0; y < box.y1; y++) {
    let p = (y * w + box.x0) * 2, q = (y - box.y0) * bw * 4;
    for (let x = box.x0; x < box.x1; x++, p += 2, q += 4) {
      const tx = Math.floor(uv[p] * kx + ox), ty = Math.floor(uv[p + 1] * ky + oy);
      if (tx < 0 || ty < 0 || tx >= dots.w || ty >= dots.h) continue;
      const s = (ty * dots.w + tx) * 4;
      if (src[s + 3] === 0) continue;
      out[q] = src[s];
      out[q + 1] = src[s + 1];
      out[q + 2] = src[s + 2];
      out[q + 3] = src[s + 3];
      count++;
    }
  }
  return count;
}
