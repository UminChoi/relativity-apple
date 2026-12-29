// 사과를 먹는 모습: 액체 괴물의 몸이 두 갈래로 흘러나와 사과를 감싸고, 삼킨 사과가 몸속으로 끌려 들어가며 녹는다.
// 판정은 닿는 순간 이미 끝나 있고(sim.ts) 여기서는 그림만 만든다. 자리는 모두 주인공 중심에서 잰 도트라 움직이는 몸을 그대로 따라오고,
// 여러 개를 잇달아 먹으면 저마다 따로 진행되면서 한 덩어리로 이어진다.
// DOM 에 의존하지 않는다 (테스트 가능).
import type { RGBA, SpriteData } from './sprites';

/** 사과 하나를 삼키는 시간 (초) */
export const GULP_TIME = 0.36;
/** 그림의 한 변 (도트). 가운데 16×16 이 몸의 자리다 */
export const GULP_SIZE = 48;
/** 사과 중심이 주인공 중심에서 떨어질 수 있는 가장 먼 거리 (축마다, 도트) */
export const GULP_FAR = 14;

export interface Gulp {
  /** 먹은 순간 사과의 자리 (주인공 중심에서, 도트) */
  x: number;
  y: number;
  /** 진행 0 → 1 */
  t: number;
  /** 먹은 순간의 신선도 0~1 (그림을 고른다) */
  fresh: number;
}

export interface GulpColors {
  edge: RGBA;
  body: RGBA;
  shade: RGBA;
}

const ease = (v: number) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

/**
 * 진행 t 에서: 감싼 정도, 끌려 들어간 정도, 사과의 자리, 감싼 덩어리의 크기, 그 안에서 녹아 작아진 사과의 크기, 액체에 비친 정도.
 * 초록을 많이 섞으면 갈색이 되어 썩은 사과처럼 보이므로 조금만 섞고, 대신 빨간 채로 작아지게 한다.
 */
export function gulpPhase(g: Gulp) {
  const wrap = ease(g.t / 0.45), pull = ease((g.t - 0.3) / 0.7);
  return { wrap, pull, x: g.x * (1 - pull), y: g.y * (1 - pull), scale: 1 - 0.7 * pull, core: (1 - 0.25 * wrap) * (1 - 0.9 * pull), melt: 0.15 * wrap };
}

/** 몸의 그림(16×16)에 삼키는 중인 사과들과 그것을 감싼 몸을 더한 그림 (GULP_SIZE × GULP_SIZE) */
export function gulpSprite(body: SpriteData, gulps: { gulp: Gulp; apple: SpriteData }[], colors: GulpColors): SpriteData {
  const N = GULP_SIZE, c = N / 2, off = (N - body.w) / 2;
  const data = new Uint8ClampedArray(N * N * 4), mask = new Uint8Array(N * N);
  const inBody = (x: number, y: number) => x >= off && y >= off && x < off + body.w && y < off + body.h && body.data[((y - off) * body.w + x - off) * 4 + 3] > 0;
  const list = gulps.map(({ gulp, apple }) => {
    const p = gulpPhase(gulp), d = Math.hypot(gulp.x, gulp.y);
    return { p, apple, ux: d > 1e-6 ? gulp.x / d : 0, uy: d > 1e-6 ? gulp.y / d : 1, r: (apple.w / 2) * p.scale, core: (apple.w / 2) * p.core };
  });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let on = inBody(x, y);
    const px = x + 0.5 - c, py = y + 0.5 - c;
    for (const { p, ux, uy, r } of list) {
      if (on) break;
      // 몸에서 사과까지 이어지는 목
      const len = Math.hypot(p.x, p.y), along = Math.max(0, Math.min(len, px * ux + py * uy));
      if (Math.hypot(px - ux * along, py - uy * along) < 2.5 + 3 * p.wrap * p.scale) on = true;
      // 사과 둘레를 양쪽으로 감아 도는 두 갈래: 몸 쪽에서 시작해 반대편에서 만난다
      const qx = px - p.x, qy = py - p.y, q = Math.hypot(qx, qy);
      if (q < r + 1.8 && Math.acos(Math.max(-1, Math.min(1, -(qx * ux + qy * uy) / (q || 1)))) <= p.wrap * Math.PI && (q > r - 3 || p.wrap === 1)) on = true;
    }
    if (on) mask[y * N + x] = 1;
  }
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && mask[y * N + x] === 1;
  const solid = (x: number, y: number) => at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4;
    if (at(x, y)) {
      let col: ArrayLike<number> = colors.edge;
      if (solid(x, y)) {
        const s = ((y - off) * body.w + x - off) * 4;
        // 원래 몸의 안쪽은 그림 그대로, 새로 흘러나온 곳과 안쪽이 된 테두리는 몸 색
        const inner = inBody(x, y) && inBody(x - 1, y) && inBody(x + 1, y) && inBody(x, y - 1) && inBody(x, y + 1);
        col = inner ? body.data.subarray(s, s + 4) : y > c + 4 ? colors.shade : colors.body;
      }
      for (let i = 0; i < 4; i++) data[k + i] = col[i];
    }
    for (const { p, apple, core } of list) {
      const ax = Math.floor(((x + 0.5 - c - p.x) / (2 * core) + 0.5) * apple.w), ay = Math.floor(((y + 0.5 - c - p.y) / (2 * core) + 0.5) * apple.h);
      if (ax < 0 || ay < 0 || ax >= apple.w || ay >= apple.h) continue;
      const s = (ay * apple.w + ax) * 4;
      if (apple.data[s + 3] === 0) continue;
      const m = p.melt;
      for (let i = 0; i < 3; i++) data[k + i] = apple.data[s + i] * (1 - m) + colors.body[i] * m;
      data[k + 3] = 255;
    }
  }
  return { w: N, h: N, data };
}
