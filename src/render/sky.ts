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
/** 별 그림의 크기 (텍셀)와 별의 수: 화면(21×12타일)에 40개 안팎 */
export const STAR_SIZE = 512;
export const STAR_COUNT = 170;
/** 별들이 하늘 좌표에서 도는 각속도 (rad/초)와 중심 (고유 거리 좌표). 한 바퀴에 5분쯤 */
export const STAR_SPIN = 0.02;
export const STAR_PIVOT: [number, number] = [14, 46];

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

/** 별은 하늘 좌표에서 STAR_PIVOT 을 중심으로 천천히 돈다: 시각 t 에 (u, v) 자리에 보이는 별 그림의 텍셀 [x, y] */
export function starTexel(u: number, v: number, t: number): [number, number] {
  const a = -STAR_SPIN * t, c = Math.cos(a), s = Math.sin(a);
  const du = u - STAR_PIVOT[0], dv = v - STAR_PIVOT[1];
  return [Math.floor((STAR_PIVOT[0] + du * c - dv * s) * SKY_TEXELS) & (STAR_SIZE - 1), Math.floor((STAR_PIVOT[1] + du * s + dv * c) * SKY_TEXELS) & (STAR_SIZE - 1)];
}

/** 별의 밝기 (0~255): 단계별 기본 밝기에 세 단계로 끊은 반짝임을 곱한다 */
export function starAlphaAt(level: number, phase: number, t: number): number {
  if (level <= 0) return 0;
  const base = level >= 3 ? 255 : level === 2 ? 190 : 120;
  const tw = Math.sin(t * (0.7 + (phase & 7) * 0.22) + (phase / 256) * Math.PI * 2);
  return Math.round(base * (tw > 0.4 ? 1 : tw > -0.4 ? 0.8 : 0.55));
}
