// 배경의 하늘: 별, 성운, 은하, 행성. 픽셀 아트로 한 번 그려 둔 그림(텍셀)이다.
// 하늘은 "고유 거리 좌표" (U, V) 위에 그려져 있다 — 공간 격자(grid.ts)의 격자선이 U, V 가 정수인 곳이므로,
// 하늘 그림의 20텍셀(= 평탄한 곳의 타일 하나)이 언제나 격자 한 칸에 들어간다. 화면의 한 점 (x, y) 에는
// 하늘의 (U(x, y), V(x, y)) 자리의 텍셀이 보인다. 평탄한 곳은 U = x, V = y 라 그림 그대로이고,
// 밀도가 높은 곳에서는 같은 그림이 1 / S 로 눌려 보인다(격자 칸과 똑같이). 따로 곱하는 계수는 없다.
// DOM 에 의존하지 않는다 (테스트 가능).
import { BAYER4, TILE_PX } from './pixel';

/** 고유 거리 1(평탄한 곳의 타일 하나)에 들어가는 하늘 텍셀 수 */
export const SKY_TEXELS = TILE_PX;
/** 하늘 그림의 크기 (텍셀, 2의 거듭제곱. 51타일마다 되풀이된다) */
export const SKY_SIZE = 1024;
/** 윤곽이 있는 요소를 놓는 칸의 크기 (텍셀). 칸마다 많아야 하나 */
export const SKY_CELL = 64;
/** 칸에 요소가 있을 확률 */
const OBJECT_CHANCE = 0.3;
/**
 * 별 그림의 크기 (텍셀)와 별의 수. 별은 하늘 좌표에 고정된 자리에서 가끔 나타났다가 사라진다:
 * 별마다 주기(STAR_PERIOD_MIN ~ MAX 초)가 다르고, 주기의 STAR_LIFE 만큼만 보인다(서서히 밝아졌다가 어두워진다).
 * 그림 전체(25.6 × 25.6타일)에 STAR_COUNT 개라, 화면(21×12타일)에는 한 번에 대여섯 개쯤만 떠 있다.
 */
export const STAR_SIZE = 512;
export const STAR_COUNT = 48;
export const STAR_LIFE = 0.3;
export const STAR_PERIOD_MIN = 10;
export const STAR_PERIOD_MAX = 25;
/** 밝아지고 어두워지는 단계 수 (픽셀 아트라 매끄럽게 바꾸지 않고 끊는다) */
export const STAR_FADE_STEPS = 4;

export type SkyKind = 'galaxy' | 'nebula' | 'ringed' | 'moon';
export interface SkyObject {
  kind: SkyKind;
  /** 중심 (텍셀)과 대략의 반지름 */
  x: number;
  y: number;
  r: number;
}

const hash = (x: number, y: number, k: number) => {
  let n = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const wrap = (n: number, size: number) => ((n % size) + size) % size;
const bayerAt = (x: number, y: number) => (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

type RGB = [number, number, number];
const NEBULA: RGB[][] = [
  [[58, 44, 110], [96, 66, 160], [150, 110, 210]],
  [[30, 78, 104], [44, 122, 140], [96, 178, 180]],
  [[104, 44, 84], [160, 70, 110], [214, 120, 140]],
];
const GALAXY: RGB[] = [[96, 92, 170], [170, 160, 236], [255, 241, 200]];

/** 칸마다 놓이는 요소 목록 (자리와 종류는 칸 번호로 정해진다: 언제나 같은 하늘) */
export function skyObjects(): SkyObject[] {
  const out: SkyObject[] = [];
  const n = SKY_SIZE / SKY_CELL;
  for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) {
    if (hash(ci, cj, 1) > OBJECT_CHANCE) continue;
    const t = hash(ci, cj, 2);
    const kind: SkyKind = t < 0.34 ? 'galaxy' : t < 0.62 ? 'nebula' : t < 0.82 ? 'ringed' : 'moon';
    const size = hash(ci, cj, 3);
    const r = kind === 'nebula' ? 20 + Math.floor(size * 10) : kind === 'galaxy' ? 13 + Math.floor(size * 8) : kind === 'ringed' ? 17 : 6 + Math.floor(size * 4);
    // 칸 안에서 가장자리에 걸치지 않게 놓는다
    const span = SKY_CELL - 2 * r - 4;
    out.push({ kind, r, x: ci * SKY_CELL + r + 2 + Math.floor(hash(ci, cj, 4) * span), y: cj * SKY_CELL + r + 2 + Math.floor(hash(ci, cj, 5) * span) });
  }
  return out;
}

/** 부드러운 잡음 (0~1): 격자점의 난수를 매끄럽게 이은 것 */
function noise(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/** 하늘 그림 (RGBA, SKY_SIZE × SKY_SIZE). 빈 곳은 투명 */
export function makeSky(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SKY_SIZE * SKY_SIZE * 4);
  const put = (x: number, y: number, c: RGB, a: number) => {
    const k = (wrap(y, SKY_SIZE) * SKY_SIZE + wrap(x, SKY_SIZE)) * 4;
    data[k] = c[0];
    data[k + 1] = c[1];
    data[k + 2] = c[2];
    data[k + 3] = a;
  };
  skyObjects().forEach((o, idx) => {
    const { x: cx, y: cy, r } = o;
    if (o.kind === 'nebula') {
      // 성운: 잡음으로 만든 구름 덩어리. 농도를 세 단계로 끊고 단계 사이는 점의 밀도로 잇는다
      const pal = NEBULA[idx % NEBULA.length];
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const d = Math.hypot(dx, dy * 1.25) / r;
        if (d >= 1) continue;
        const v = (0.55 * noise((cx + dx) / 9, (cy + dy) / 9, idx) + 0.45 * noise((cx + dx) / 4, (cy + dy) / 4, idx + 77)) * (1 - d * d) * 4.2 - 0.5;
        const q = Math.floor(v + bayerAt(cx + dx, cy + dy));
        if (q >= 1) put(cx + dx, cy + dy, pal[Math.min(2, q - 1)], 200);
      }
    } else if (o.kind === 'galaxy') {
      // 나선 은하: 기울어진 원반, 밝은 핵, 두 개의 나선팔
      const tilt = 0.55 + 0.4 * hash(idx, 3, 9), ang = hash(idx, 4, 9) * Math.PI, spin = hash(idx, 5, 9) < 0.5 ? 1 : -1;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const px = dx * ca + dy * sa, py = (-dx * sa + dy * ca) / tilt;
        const rho = Math.hypot(px, py);
        if (rho > r) continue;
        const arm = Math.cos(2 * Math.atan2(py, px) - spin * 2.6 * Math.log(rho + 1));
        const v = 2.6 * Math.exp(-rho / (r * 0.2)) + (0.75 + 0.85 * arm) * (1 - (rho / r) ** 2) * 1.25;
        const q = Math.floor(v + bayerAt(cx + dx, cy + dy) * 0.6 - 0.1);
        if (q >= 1) put(cx + dx, cy + dy, GALAXY[Math.min(2, q - 1)], 235);
      }
    } else {
      // 행성·달: 왼쪽 위에서 빛을 받는 공. 고리 달린 행성은 납작한 타원 고리가 앞쪽만 몸을 가로지른다
      const body: RGB[] = o.kind === 'ringed' ? [[150, 100, 60], [214, 160, 96], [246, 214, 150]] : idx % 2 ? [[70, 84, 120], [130, 150, 190], [206, 220, 240]] : [[110, 60, 70], [190, 100, 96], [240, 170, 140]];
      const R = o.kind === 'ringed' ? 8 : r;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R + R * 0.6) continue;
        const light = (-dx - dy) / (R * 1.42);
        put(cx + dx, cy + dy, body[light > 0.35 ? 2 : light > -0.3 ? 1 : 0], 255);
      }
      if (o.kind === 'ringed') {
        const A = 16, B = 4.6;
        for (let dx = -17; dx <= 17; dx++) for (let dy = -6; dy <= 6; dy++) {
          const e = (dx * dx) / (A * A) + (dy * dy) / (B * B);
          if (e < 0.62 || e > 1.1) continue;
          const behind = dy < 0 && dx * dx + dy * dy <= R * R + R * 0.6; // 뒤쪽 고리는 몸에 가려진다
          if (!behind) put(cx + dx, cy + dy, [232, 214, 170], 255);
        }
      }
    }
  });
  return data;
}

/**
 * 별 그림 (STAR_SIZE × STAR_SIZE, 텍셀마다 2바이트: 밝기 단계 0~3, 반짝임의 위상 0~255). 0 은 빈 곳.
 * 큰 별(단계 3)은 십자 모양으로 5텍셀을 차지한다.
 */
export function makeStarField(): Uint8Array {
  const data = new Uint8Array(STAR_SIZE * STAR_SIZE * 2);
  const put = (x: number, y: number, level: number, phase: number) => {
    const k = (wrap(y, STAR_SIZE) * STAR_SIZE + wrap(x, STAR_SIZE)) * 2;
    if (data[k] >= level) return;
    data[k] = level;
    data[k + 1] = phase;
  };
  for (let n = 0; n < STAR_COUNT; n++) {
    const x = Math.floor(hash(n, 1, 21) * STAR_SIZE), y = Math.floor(hash(n, 2, 21) * STAR_SIZE);
    const t = hash(n, 3, 21), phase = Math.floor(hash(n, 4, 21) * 256);
    if (t < 0.12) {
      put(x, y, 3, phase);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + dx, y + dy, 1, phase);
    } else put(x, y, t < 0.5 ? 2 : 1, phase);
  }
  return data;
}

/** 고유 거리 좌표 → 하늘 그림의 텍셀 번호 (되풀이) */
export const skyTexel = (coord: number): number => Math.floor(coord * SKY_TEXELS) & (SKY_SIZE - 1);

/** (u, v) 자리의 별 그림 텍셀 [x, y]. 별은 하늘 좌표에 고정되어 있다 (움직이지 않는다) */
export function starTexel(u: number, v: number): [number, number] {
  return [Math.floor(u * SKY_TEXELS) & (STAR_SIZE - 1), Math.floor(v * SKY_TEXELS) & (STAR_SIZE - 1)];
}

/** 별의 주기 (초)와 주기 안에서의 시작 위상 (0~1). 별마다 다르다 (그림에 적힌 위상 0~255 에서 정해진다) */
export const starPeriod = (phase: number): number => STAR_PERIOD_MIN + ((phase & 15) / 15) * (STAR_PERIOD_MAX - STAR_PERIOD_MIN);
export const starOffset = (phase: number): number => ((phase * 97) & 255) / 256;

/**
 * 시각 t 에서의 별의 밝기 (0~255). 주기의 STAR_LIFE 동안만 보인다: 0 에서 서서히 밝아졌다가 다시 0 으로 (STAR_FADE_STEPS 단계로 끊음).
 * 나머지 시간에는 0 (보이지 않음).
 */
export function starAlphaAt(level: number, phase: number, t: number): number {
  if (level <= 0) return 0;
  const c = t / starPeriod(phase) + starOffset(phase);
  const cyc = c - Math.floor(c);
  if (cyc >= STAR_LIFE) return 0;
  const base = level >= 3 ? 255 : level === 2 ? 190 : 120;
  const glow = Math.sin((Math.PI * cyc) / STAR_LIFE);
  return Math.round((base * Math.ceil(glow * STAR_FADE_STEPS - 1e-9)) / STAR_FADE_STEPS);
}
