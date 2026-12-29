// 질량체(행성, 항성, 중성자별, 블랙홀)와 우주의 균열의 도트 그림. DOM 에 의존하지 않는다 (테스트 가능).
import { boundsOf, followsHero } from '../sim/stage';
import type { MassKind, State } from '../sim/types';
import { hitsWalls } from '../sim/world';
import { bayer, TILE_PX } from './pixel';
import { hash, noise2, noise3 } from './noise';
import type { SpriteData } from './sprites';

type RGB = readonly [number, number, number];
export type RGBA4 = [number, number, number, number];

// ---------- 질량체 ----------

const PLANET_PAL: readonly RGB[] = [[16, 30, 46], [30, 66, 84], [52, 108, 116], [96, 156, 146], [164, 204, 176], [226, 238, 212]];
const PLANET_AIR: RGB = [58, 110, 130];
const STAR_CORE: readonly RGB[] = [[186, 74, 22], [232, 118, 30], [255, 170, 58], [255, 214, 112], [255, 246, 206]];
const STAR_CORONA: readonly RGB[] = [[96, 34, 18], [160, 66, 22], [226, 118, 34]];
const NEUTRON_CORE: readonly RGB[] = [[38, 58, 160], [66, 106, 224], [118, 168, 255], [184, 220, 255], [240, 250, 255]];
const NEUTRON_BEAM: readonly RGB[] = [[34, 54, 130], [70, 112, 210], [150, 200, 255]];
const NEUTRON_RING: readonly RGB[] = [[44, 40, 120], [84, 84, 196], [140, 156, 246], [212, 226, 255]];
const HOLE_DISK: readonly RGB[] = [[122, 44, 18], [224, 102, 28], [255, 179, 71], [255, 241, 192]];

/** 그림이 표면 반지름의 몇 배까지 퍼지는가 */
export const MASS_EXTENT: Record<MassKind, number> = { planet: 1.1, star: 1.45, neutron: 4, hole: 1.38 };

const step = (pal: readonly RGB[], v: number, b: number): RGB => pal[Math.max(0, Math.min(pal.length - 1, Math.floor(v * pal.length + b - 0.5)))];

/** 중성자별의 자전축: 화면의 위쪽에서 오른쪽으로 기운 각 (고정). 빛줄기는 이 축을 따라서만 뻗고, 별과 원반은 이 축을 중심으로 돈다 */
export const NEUTRON_TILT = 0.38;
const AXIS_C = Math.cos(NEUTRON_TILT), AXIS_S = Math.sin(NEUTRON_TILT);
/** 자전 속도 (라디안/자기 시간 초) */
const NEUTRON_SPIN = 2.6;
/** 자전축에 수직인 원반: 안쪽·바깥쪽 반지름과, 비스듬히 보여 납작해진 정도 */
const RING_IN = 1.45, RING_OUT = 2.35, RING_FLAT = 0.26;

/** 중성자별 둘레의 원반의 한 도트 (p = 자전축에서 떨어진 거리, q = 축을 따라 잰 거리). 축을 중심으로 도는 밝은 결이 흐른다 */
function ringDot(p: number, q: number, t: number, b: number): RGB | null {
  const e = q / RING_FLAT, r = Math.sqrt(p * p + e * e);
  if (r < RING_IN || r > RING_OUT) return null;
  const k = (r - RING_IN) / (RING_OUT - RING_IN); // 안쪽이 밝고 바깥으로 옅어진다
  const swirl = 0.5 + 0.5 * Math.sin(Math.atan2(e, p) * 2 + r * 4 - t * NEUTRON_SPIN * 2);
  const idx = Math.floor((1 - k) * (0.55 + 0.6 * swirl) * 4 + b);
  return idx <= 0 ? null : NEUTRON_RING[Math.min(3, idx - 1)];
}

/**
 * 질량체의 한 도트. (u, v) 는 중심에서 표면 반지름을 1 로 잰 자리, t 는 그 질량체 자신의 시계(초), b 는 디더링 문턱(0~1).
 * 표면(거리 1)은 판정과 정확히 같은 자리다. 투명하면 null.
 */
export function massDot(kind: MassKind, u: number, v: number, t: number, b: number): RGB | null {
  const d = Math.sqrt(u * u + v * v); // 도트마다 불리므로 느린 Math.hypot 을 쓰지 않는다
  if (d > MASS_EXTENT[kind]) return null;
  if (kind === 'hole') {
    if (d <= 1) return [0, 0, 0];
    const ang = Math.atan2(v, u);
    // 원반: 지평선에 가까울수록 밝고, 나선 무늬가 돈다. 블랙홀의 시계는 거의 멈춰 있으므로 원반은 바깥의 빠르기로 돌린다 (호출하는 쪽에서 t 를 정한다)
    const swirl = Math.sin(ang * 3 + d * 16 - t * 1.7);
    const idx = Math.floor((1 - (d - 1) / 0.38) * (0.62 + 0.38 * swirl) * 4.6 + b);
    return idx <= 0 ? null : HOLE_DISK[Math.min(3, idx - 1)];
  }
  if (d <= 1) {
    const z = Math.sqrt(Math.max(0, 1 - d * d)); // 공의 앞면
    if (kind === 'planet') {
      // 왼쪽 위에서 빛을 받는 공. 구름 띠가 자전하며 흘러간다 (스스로 빛나지 않아 항성과 구별된다)
      const light = Math.max(0, -0.5 * u - 0.55 * v + 0.67 * z);
      const lon = Math.atan2(u, z) + t * 0.35;
      const band = 0.5 + 0.5 * Math.sin(v * 9 + 1.6 * noise3(Math.cos(lon) * 1.6 + 20, v * 2 + 20, Math.sin(lon) * 1.6 + 20, 12));
      return step(PLANET_PAL, 0.06 + light * (0.55 + 0.35 * band), b);
    }
    if (kind === 'neutron') {
      // 자전축을 중심으로 도는 공: 축의 두 극은 희게 타오르고, 어두운 얼룩이 적도를 따라 흘러간다
      const p = u * AXIS_C + v * AXIS_S, q = v * AXIS_C - u * AXIS_S;
      if (q > 0) { // 원반의 앞쪽 절반은 별 앞을 지난다
        const ring = ringDot(p, q, t, b);
        if (ring) return ring;
      }
      const lon = Math.atan2(p, z) - t * NEUTRON_SPIN;
      const spot = Math.max(0, Math.sin(lon * 2 + q * 2.5)) * (1 - q * q);
      return step(NEUTRON_CORE, 0.24 + 0.72 * z - 0.2 * spot + 0.5 * q * q * q * q, b);
    }
    // 항성: 천천히 자전하며 끓는 쌀알 무늬 + 가장자리로 갈수록 어두워짐
    const c = Math.cos(t * 0.25), s = Math.sin(t * 0.25);
    const g = noise3((u * c + z * s) * 3.2 + 20, v * 3.2 + 20, (z * c - u * s) * 3.2 + 20 + t * 0.3, 5);
    return step(STAR_CORE, 0.22 + 0.55 * z + 0.42 * (g - 0.4), b);
  }
  if (kind === 'neutron') {
    // p = 자전축에서 떨어진 거리, q = 축을 따라 잰 거리
    const p = u * AXIS_C + v * AXIS_S, q = v * AXIS_C - u * AXIS_S, ap = Math.abs(p), aq = Math.abs(q);
    // 두 극에서 축을 따라 뻗는 빛줄기: 극에서 가장 굵고 희며, 끝으로 갈수록 가늘고 푸르게 사라진다. 밝은 결이 바깥으로 흐른다
    if (ap < 0.42) {
      const fade = 1 - (d - 1) / 3, wide = 0.12 + 0.3 * fade;
      const flow = 0.9 + 0.1 * Math.sin(aq * 5 - t * 11);
      const idx = Math.floor((1 - ap / wide) * (0.25 + 0.95 * fade) * flow * 4.6 + b - 0.3);
      if (idx > 0) return idx > 3 ? NEUTRON_CORE[4] : NEUTRON_BEAM[idx - 1];
    }
    const ring = ringDot(p, q, t, b);
    if (ring) return ring;
    // 별을 감싼 빛무리
    const glow = 1 - (d - 1) / 0.7;
    const idx = glow <= 0 ? 0 : Math.floor(glow * glow * 2.6 + b);
    return idx <= 0 ? null : NEUTRON_BEAM[Math.min(1, idx - 1)];
  }
  if (kind === 'planet') return b > (d - 1) / 0.1 ? PLANET_AIR : null; // 얇은 대기
  // 코로나: 불꽃이 일렁인다
  const flame = noise2((u / d) * 3 + 9, (v / d) * 3 + 9 + t * 0.5, 8);
  const idx = Math.floor((1 - (d - 1) / (0.2 + 0.25 * flame)) * 3 + b);
  return idx <= 0 ? null : STAR_CORONA[Math.min(2, idx - 1)];
}

/**
 * 불타는 사과의 불꽃. (u, v) 는 사과 중심에서 사과의 반지름을 1 로 잰 자리 (v 가 음수면 위), t 는 불이 붙은 뒤의 초.
 * 확 타오르고 (0.15초), 위로 갈수록 뾰족하게 일렁이다가 FLAME_TIME 에 재만 남는다.
 */
const FLAME: readonly RGB[] = [[150, 22, 26], [214, 44, 28], [246, 92, 32], [255, 158, 54], [255, 226, 130]];
export const FLAME_TIME = 0.8;
export function flameDot(u: number, v: number, t: number, b: number): RGB | null {
  const size = Math.min(1, t / 0.15) * Math.max(0, 1 - Math.max(0, t - 0.45) / (FLAME_TIME - 0.45));
  if (size <= 0) return null;
  const y = (v + 0.6) / 1.5; // 불꽃의 바닥은 사과의 아래쪽
  const width = y > 0 ? 1.25 * Math.sqrt(Math.max(0, 1 - y * y)) : 1.25 * Math.max(0, 1 + y / 1.9);
  const wave = 0.45 * (noise2(u * 2.2 + 30, v * 2.2 + 30 + t * 14, 91) - 0.5);
  const heat = size * (1 - Math.abs(u + wave) / Math.max(0.05, width * size)) + 0.25 * (noise2(u * 3 + 50, v * 3 + 50 + t * 18, 92) - 0.5);
  if (width <= 0 || heat <= 0.06) return null;
  return step(FLAME, Math.min(0.99, heat * 0.95), b);
}

/** 이 자리(화면 픽셀)의 디더링 문턱 */
export const ditherAt = bayer;

// ---------- 우주의 균열 ----------

/** 찢긴 가장자리가 판정 안쪽으로 파고드는 가장 깊은 곳 (텍셀). 검은 속이 판정보다 크게 보이는 일은 없다 (밖으로는 가는 금만 뻗는다) */
export const RIFT_TEAR = 6;
/** 밖으로 뻗는 가는 금의 가장 긴 길이 (텍셀) */
export const RIFT_CRACK = 14;
const RIFT_HOT: RGB = [226, 178, 255], RIFT_EDGE: RGB = [166, 88, 246], RIFT_GLOW: RGB = [84, 34, 142], RIFT_DEEP: RGB = [34, 13, 62], RIFT_BLACK: RGB = [5, 2, 10];

export interface RiftTexture extends SpriteData {
  /** 그림의 왼쪽 위의 월드 좌표 */
  x0: number;
  y0: number;
}

/**
 * 레벨의 균열 전체를 한 장의 그림(타일당 TILE_PX 도트)으로 만든다: 속은 검고, 가장자리는 들쭉날쭉 찢어져 보랏빛으로 빛난다.
 * 균열이 없으면 null.
 */
export function riftTexture(state: State): RiftTexture | null {
  if (!state.tiles.some((r) => /[^.]/.test(r))) return null;
  const { x0, y0, x1, y1 } = boundsOf(state.width, state.height, followsHero(state.level));
  const w = (x1 - x0) * TILE_PX, h = (y1 - y0) * TILE_PX;
  // 열린 곳까지의 거리 (텍셀, 두 번 훑는 거리 변환). 경계 바깥은 균열이 이어진다고 본다
  const FAR = 1e3, D = Math.SQRT2;
  const dist = new Float32Array(w * h);
  const half = TILE_PX / 2;
  for (let j = 0; j < h; j += half) for (let i = 0; i < w; i += half) {
    // 반 칸 단위로 판정과 같은 함수에 묻는다 (경계벽에 걸리지 않게 안쪽의 작은 사각형으로)
    const cx = x0 + (i + half / 2) / TILE_PX, cy = y0 + (j + half / 2) / TILE_PX;
    const solid = hitsWalls(state, { x0: cx - 0.1, y0: cy - 0.1, x1: cx + 0.1, y1: cy + 0.1 });
    for (let b = j; b < j + half; b++) dist.fill(solid ? FAR : 0, b * w + i, b * w + i + half);
  }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? FAR : dist[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (dist[k] > 0) dist[k] = Math.min(dist[k], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const k = y * w + x;
    if (dist[k] > 0) dist[k] = Math.min(dist[k], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
  }
  // 둘레에서 균열이 차지하는 비율: 볼록한 모서리일수록 작다. 모서리를 깎아 타일의 계단이 비스듬한 찢김으로 보이게 한다
  const NEAR = 9;
  const filled = (x: number, y: number) => {
    let n = 0;
    for (let k = 0; k < 16; k++) if (at(Math.round(x + NEAR * Math.cos((k * Math.PI) / 8)), Math.round(y + NEAR * Math.sin((k * Math.PI) / 8))) > 0) n++;
    return n / 16;
  };
  // 이 자리의 두께의 절반 (가로·세로 중 짧은 쪽). 얇은 균열(반 칸)은 얕게 찢어야 다 뜯겨 사라지지 않는다
  const depth = (x: number, y: number) => {
    const run = (dx: number, dy: number) => {
      let n = 0;
      while (n < TILE_PX && at(x + dx * (n + 1), y + dy * (n + 1)) > 0) n++;
      return n;
    };
    return Math.min(half, (1 + Math.min(run(1, 0) + run(-1, 0), run(0, 1) + run(0, -1))) / 2);
  };
  const data = new Uint8ClampedArray(w * h * 4);
  const dot = (x: number, y: number, c: RGB) => data.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = dist[y * w + x];
    if (d === 0) continue;
    // 큰 굴곡과 날카로운 톱니를 겹치고, 볼록한 모서리는 더 깊이 뜯어낸다
    const rough = 0.6 * noise2(x / 10, y / 10, 71) + 0.45 * Math.abs(2 * noise2(x / 3.5, y / 3.5, 72) - 1);
    const corner = d <= RIFT_TEAR ? Math.max(0, 0.56 - filled(x, y)) * 3 : 0;
    const deep = d <= RIFT_TEAR ? Math.min(1, Math.max(0, (depth(x, y) - 2) / (half - 2))) : 1;
    const tear = RIFT_TEAR * deep * Math.min(1, rough + corner);
    const e = d - tear;
    if (e <= 0) continue;
    // 속의 옅은 금: 잡음의 능선
    const vein = Math.abs(2 * noise2(x / 13, y / 13, 73) - 1);
    const c = e <= 1.2 ? (hash(x, y, 74) < 0.22 ? RIFT_HOT : RIFT_EDGE)
      : e <= 2.4 ? RIFT_GLOW
        : e <= 5 && bayer(x, y) > (e - 2.4) / 2.6 ? RIFT_DEEP
          : vein < 0.028 ? RIFT_DEEP : RIFT_BLACK;
    dot(x, y, c);
  }
  // 가장자리에서 열린 공간으로 뻗는 가는 금: 거리의 기울기를 따라 밖으로, 지그재그로 꺾이며 옅어진다
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (dist[y * w + x] !== 1 || hash(x, y, 75) > 0.03) continue;
    const gx = Math.sign(at(x - 1, y) - at(x + 1, y)), gy = Math.sign(at(x, y - 1) - at(x, y + 1));
    if (gx === 0 && gy === 0) continue;
    const len = 4 + Math.floor(hash(x, y, 76) * (RIFT_CRACK - 4));
    let px = x - gx * 4, py = y - gy * 4;
    for (let k = -4; k < len; k++) {
      const turn = hash(px, py, 77);
      px += gx !== 0 ? gx : turn < 0.35 ? -1 : turn > 0.65 ? 1 : 0;
      py += gy !== 0 ? gy : turn < 0.35 ? -1 : turn > 0.65 ? 1 : 0;
      if (px < 0 || py < 0 || px >= w || py >= h) break;
      if (k >= 0 && at(px, py) > 0) break; // 다른 균열에 닿았다
      dot(px, py, k < len * 0.4 ? RIFT_EDGE : RIFT_GLOW);
    }
  }
  return { w, h, data, x0, y0 };
}
