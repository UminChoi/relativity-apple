// 배경의 우주: 깊이가 다른 여러 겹의 천체(먼 성운·은하군, 은하, 성운, 행성, 항성계, 별)와 그 움직임.
//
// 자리:   모든 천체는 격자와 같은 "고유 거리 좌표" (U, V) 위에 놓인다 (고유 거리 1 = 20텍셀). 화면의 한 픽셀에는
//         그 픽셀의 (U, V) 자리에 있는 도트가 보인다. 그래서 어느 겹의 천체든 격자 칸과 똑같이 눌리고 휜다.
// 깊이:   겹마다 거리가 다르다. 먼 겹은 그림 자체를 작게 그리고(확대·축소가 아니라 작은 도트 그림), 어둡고 푸르게 가라앉힌다
//         (대기 원근). 가까운 겹이 먼 겹을 가린다. 시차(겹마다 다르게 미끄러지기)는 넣지 않는다 — 넣으면 격자와 어긋난다.
// 움직임: 천체마다 자기 시계 τ 가 있다. 주인공의 시간 dt 동안 τ 는 dt × N(천체 자리) / N(주인공 자리) 만큼 간다
//         (사과가 익고 썩는 것과 같은 규칙). 시간이 느린 곳의 천체는 느리게 돌고, 블랙홀 가까이에서는 거의 멈춘다. 곱하는 계수는 없다.
// 그림은 모두 절차적으로 만든 도트이고, 언제나 같은 우주가 만들어진다. DOM 에 의존하지 않는다 (테스트 가능).
import { BAYER4, TILE_PX } from './pixel';

/** 고유 거리 1(평탄한 곳의 타일 하나)에 들어가는 텍셀 수 */
export const COSMOS_TEXELS = TILE_PX;
/** 우주가 되풀이되는 크기 (텍셀, 2의 거듭제곱) */
export const COSMOS_SIZE = 1024;

type RGB = readonly [number, number, number];

// ---------- 난수·잡음 ----------

const hash = (x: number, y: number, k: number): number => {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 2147483647)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const bayerAt = (x: number, y: number) => (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** 부드러운 잡음 (0~1) */
function noise2(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const sx = smooth(x - i), sy = smooth(y - j);
  const a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
/** 두 겹을 더한 잡음 (0~1) */
const fbm = (x: number, y: number, k: number) => 0.65 * noise2(x, y, k) + 0.35 * noise2(x * 2.3 + 11, y * 2.3 - 7, k + 31);
/** 3차원 잡음 (0~1): 공 표면의 무늬에 쓴다 (경도를 한 바퀴 돌면 이어진다) */
function noise3(x: number, y: number, z: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z);
  const sx = smooth(x - i), sy = smooth(y - j), sz = smooth(z - l);
  const h = (a: number, b: number, c: number) => hash(a + c * 57, b + c * 113, k);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(
    lerp(lerp(h(i, j, l), h(i + 1, j, l), sx), lerp(h(i, j + 1, l), h(i + 1, j + 1, l), sx), sy),
    lerp(lerp(h(i, j, l + 1), h(i + 1, j, l + 1), sx), lerp(h(i, j + 1, l + 1), h(i + 1, j + 1, l + 1), sx), sy),
    sz,
  );
}

// ---------- 도트 그림 ----------

/** 한 장의 도트 그림 (RGBA) */
export interface Frame {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}
const blank = (w: number, h: number): Frame => ({ w, h, data: new Uint8ClampedArray(w * h * 4) });
const put = (f: Frame, x: number, y: number, c: RGB, a = 255) => {
  if (x < 0 || y < 0 || x >= f.w || y >= f.h) return;
  const k = (y * f.w + x) * 4;
  f.data[k] = c[0];
  f.data[k + 1] = c[1];
  f.data[k + 2] = c[2];
  f.data[k + 3] = a;
};
/** 밝기 v(0~1)를 팔레트의 단계로 끊는다. 단계 사이는 점의 밀도로 잇는다 (도트 셰이딩) */
const shade = (pal: readonly RGB[], v: number, x: number, y: number): RGB => pal[Math.max(0, Math.min(pal.length - 1, Math.floor(v * (pal.length - 1) + bayerAt(x, y))))];

/** 그림 src 를 dst 의 (ox, oy) 에 겹쳐 그린다 */
function stamp(dst: Frame, src: Frame, ox: number, oy: number) {
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const s = (y * src.w + x) * 4;
    if (src.data[s + 3] === 0) continue;
    const dx = ox + x, dy = oy + y;
    if (dx < 0 || dy < 0 || dx >= dst.w || dy >= dst.h) continue;
    const d = (dy * dst.w + dx) * 4;
    dst.data[d] = src.data[s];
    dst.data[d + 1] = src.data[s + 1];
    dst.data[d + 2] = src.data[s + 2];
    dst.data[d + 3] = src.data[s + 3];
  }
}

// 팔레트 (어두운 것 → 밝은 것, 5~7색). 사과(빨강)·상자(주황 갈색)와 헷갈리지 않게 채도와 명도를 낮춘 차가운 색 위주다.
export const PLANET_PALS: readonly (readonly RGB[])[] = [
  [[18, 26, 44], [34, 56, 84], [52, 92, 118], [86, 132, 150], [140, 176, 184], [196, 218, 216]], // 청록 가스
  [[26, 22, 46], [50, 44, 86], [82, 72, 126], [118, 108, 160], [162, 152, 194], [208, 202, 226]], // 보라 가스
  [[26, 28, 34], [48, 52, 62], [78, 84, 96], [112, 118, 130], [152, 158, 168], [198, 202, 208]], // 잿빛 암석
  [[30, 30, 34], [58, 56, 58], [92, 88, 84], [128, 122, 112], [164, 158, 144], [204, 198, 184]], // 모래빛(채도 낮음)
  [[20, 30, 48], [40, 66, 100], [70, 110, 150], [116, 158, 192], [170, 204, 226], [226, 240, 248]], // 얼음
];
/** 고리: 두 색 (몸의 6색과 합쳐 8색) */
const RING_PAL: readonly RGB[] = [[92, 96, 114], [168, 170, 182]];
/** 항성: 색온도별 (가장자리 → 중심), 그리고 코로나 세 단계 */
const STAR_CLASSES: readonly { core: readonly RGB[]; corona: readonly RGB[] }[] = [
  { core: [[120, 160, 255], [170, 200, 255], [220, 234, 255], [255, 255, 255]], corona: [[30, 44, 96], [52, 76, 150], [92, 124, 210]] }, // 청백색 (뜨거움)
  { core: [[226, 210, 150], [244, 232, 184], [252, 246, 220], [255, 255, 255]], corona: [[60, 56, 52], [104, 96, 78], [160, 148, 110]] }, // 황백색
  { core: [[170, 120, 110], [200, 150, 132], [226, 190, 170], [246, 228, 214]], corona: [[48, 36, 46], [78, 56, 64], [118, 84, 88]] }, // 붉은 왜성 (어둡고 채도 낮음)
];
const GALAXY_PALS: readonly (readonly RGB[])[] = [
  [[30, 28, 70], [58, 54, 120], [96, 90, 170], [146, 138, 214], [204, 196, 240], [250, 240, 214]],
  [[20, 40, 70], [36, 72, 112], [64, 112, 156], [110, 160, 196], [176, 210, 226], [240, 244, 232]],
];
const DUST: RGB = [22, 18, 40];
const NEBULA_PALS: readonly { a: readonly RGB[]; b: readonly RGB[] }[] = [
  { a: [[44, 30, 82], [80, 52, 126], [124, 82, 170], [184, 136, 214]], b: [[30, 78, 100], [62, 132, 146], [150, 214, 208]] },
  { a: [[26, 56, 86], [42, 98, 126], [78, 146, 164], [150, 206, 206]], b: [[70, 40, 90], [122, 70, 134], [206, 150, 204]] },
  { a: [[64, 32, 66], [108, 52, 96], [156, 84, 128], [212, 142, 174]], b: [[40, 48, 110], [76, 92, 170], [160, 182, 236]] },
];
const WHITE: RGB = [255, 255, 255];

/** 그림의 한 장을 만드는 함수와 장 수. 만든 장은 기억해 둔다 */
export interface Art {
  w: number;
  h: number;
  frames: number;
  frame(f: number): Frame;
  /** 그 장을 이미 만들어 두었는가 (큰 그림은 한 장 만드는 데 몇 ms 가 든다) */
  ready(f: number): boolean;
}
function art(w: number, h: number, frames: number, make: (f: number) => Frame): Art {
  const cache: (Frame | undefined)[] = [];
  return { w, h, frames, frame: (f) => (cache[f] ??= make(f)), ready: (f) => cache[f] !== undefined };
}

/**
 * 행성·달: 왼쪽 위 앞에서 빛을 받는 공. 표면 무늬(가스 행성의 띠와 큰 점, 암석의 크레이터)는 경도·위도에 붙어 있어
 * 자전하면 옆으로 흘러간다. 빛이 닿지 않는 쪽은 그림자, 빛을 받는 가장자리는 대기의 밝은 테두리. 고리는 앞쪽만 몸을 가로지른다.
 */
export function planetArt(r: number, pal: readonly RGB[], kind: 'gas' | 'rock', seed: number, ring: boolean, frames = 24): Art {
  const half = ring ? Math.ceil(r * 2.15) + 1 : r + 1;
  const hh = r + 1;
  const w = half * 2 + 1, h = hh * 2 + 1;
  return art(w, h, frames, (fi) => {
    const f = blank(w, h);
    const rot = (fi / frames) * Math.PI * 2;
    const edge = r * r + r * 0.6;
    const A = r * 2.1, B = Math.max(2, r * 0.34);
    const ringAt = (dx: number, dy: number): RGB | null => {
      const e = Math.sqrt((dx * dx) / (A * A) + (dy * dy) / (B * B));
      if (e < 0.62 || e > 1 || (e > 0.8 && e < 0.845)) return null; // 고리 사이의 틈
      return RING_PAL[(1 - Math.abs(e - 0.74) * 3.4) * 1.6 + bayerAt(dx + 64, dy + 64) * 0.7 >= 1 ? 1 : 0];
    };
    for (let dy = -hh; dy <= hh; dy++) for (let dx = -half; dx <= half; dx++) {
      const x = dx + half, y = dy + hh;
      const d2 = dx * dx + dy * dy;
      const inBody = d2 <= edge;
      if (ring) {
        const rc = ringAt(dx, dy);
        // 뒤쪽(위쪽) 고리는 몸에 가려지고, 앞쪽(아래쪽) 고리는 몸 위를 지난다
        if (rc && (!inBody || dy > 0)) {
          put(f, x, y, rc);
          continue;
        }
      }
      if (!inBody) continue;
      const nx = dx / r, ny = dy / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const light = -0.52 * nx - 0.46 * ny + 0.72 * nz;
      const lat = Math.asin(Math.max(-1, Math.min(1, ny))), lon = Math.atan2(nx, nz) + rot;
      const cl = Math.cos(lat);
      const px = Math.cos(lon) * cl, pz = Math.sin(lon) * cl; // 공 표면의 점 (자전하는 좌표)
      let tex: number;
      if (kind === 'gas') {
        // 위도 띠가 조금씩 물결치고, 큰 점(폭풍) 하나가 함께 돈다
        tex = 0.5 + 0.5 * Math.sin(lat * (5 + (seed % 3)) + 1.6 * (noise3(px * 2 + 5, ny * 3, pz * 2 + 5, seed) - 0.5) * 2);
        const sl = Math.atan2(Math.sin(lon - 1.3), Math.cos(lon - 1.3));
        if (sl * sl * 5 + (lat - 0.32) * (lat - 0.32) * 22 < 1) tex = 1;
      } else {
        // 크레이터와 바다: 잡음이 낮은 곳이 어둡게 패인다
        const n = noise3(px * 2.6 + 9, ny * 2.6 + 9, pz * 2.6 + 9, seed);
        tex = n < 0.36 ? 0.15 : n < 0.42 ? 0.95 : 0.55 + 0.3 * noise3(px * 6, ny * 6, pz * 6, seed + 5);
      }
      if (light < -0.08) {
        put(f, x, y, pal[0]); // 그림자 면
        continue;
      }
      const lit = Math.max(0, Math.min(1, 0.18 + 0.82 * light));
      let c = shade(pal, lit * (0.62 + 0.38 * tex), x, y);
      // 대기의 테두리: 빛을 받는 쪽 가장자리 한 줄
      if (d2 > (r - 1) * (r - 1) && light > 0.12 && r >= 5) c = pal[pal.length - 1];
      put(f, x, y, c);
    }
    return f;
  });
}

/** 항성: 중심이 밝은 원반과, 일렁이는 코로나 (바깥으로 갈수록 성긴 점) */
export function starArt(r: number, cls: number, seed: number, frames = 8): Art {
  const { core, corona } = STAR_CLASSES[cls % STAR_CLASSES.length];
  const R = Math.ceil(r * 2.4) + 1;
  const w = R * 2 + 1;
  return art(w, w, frames, (fi) => {
    const f = blank(w, w);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.hypot(dx, dy), x = dx + R, y = dy + R;
      if (d <= r + 0.3) {
        // 표면: 가장자리로 갈수록 어두워지고(주연 감광), 쌀알 무늬가 장마다 바뀐다
        const g = noise2(dx * 0.9 + fi * 1.7, dy * 0.9 - fi * 1.1, seed);
        put(f, x, y, shade(core, Math.sqrt(Math.max(0, 1 - (d / (r + 0.3)) ** 2)) * 0.85 + 0.2 * g, x, y));
        continue;
      }
      if (d > R) continue;
      const ang = Math.atan2(dy, dx);
      const ray = 0.5 + 0.5 * Math.sin(ang * 6 + fi * ((Math.PI * 2) / frames) + 3 * noise2(ang * 2 + 20, fi * 0.9, seed + 3));
      const v = (1 - (d - r) / (R - r)) ** 2 * (0.55 + 0.45 * ray);
      const q = Math.floor(v * 3.2 + bayerAt(x, y) - 0.25);
      if (q >= 1) put(f, x, y, corona[Math.min(2, q - 1)]);
    }
    return f;
  });
}

/** 나선 은하: 기울어진 원반, 밝은 중심 팽대부, 두 개의 나선팔과 그 안쪽의 먼지띠, 팔을 따라 박힌 밝은 별. 통째로 돈다 */
export function galaxyArt(r: number, pal: readonly RGB[], seed: number, frames = 48): Art {
  const incl = 0.45 + 0.45 * hash(seed, 1, 77), pa = hash(seed, 2, 77) * Math.PI, wind = 2.2 + hash(seed, 3, 77) * 1.2;
  const dir = hash(seed, 4, 77) < 0.5 ? 1 : -1;
  const w = r * 2 + 3;
  const cp = Math.cos(pa), sp = Math.sin(pa);
  return art(w, w, frames, (fi) => {
    const f = blank(w, w);
    const rot = dir * (fi / frames) * Math.PI * 2;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let dy = -r - 1; dy <= r + 1; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) {
      // 화면 → 원반 면 (기울기를 펴고) → 은하와 함께 도는 좌표
      const ax = dx * cp + dy * sp, ay = (-dx * sp + dy * cp) / incl;
      const rho = Math.hypot(ax, ay);
      if (rho > r) continue;
      const gx = ax * cr + ay * sr, gy = -ax * sr + ay * cr;
      const th = Math.atan2(gy, gx);
      const phase = 2 * th - dir * wind * Math.log(rho + 1);
      const arm = Math.cos(phase);
      const fall = 1 - (rho / r) ** 2;
      const bulge = Math.exp(-rho / (r * 0.17));
      let v = 1.25 * bulge + fall * (0.16 + 0.5 * Math.max(0, arm) ** 1.5) + 0.1 * fall * (noise2(gx * 0.5 + 40, gy * 0.5 + 40, seed) - 0.5);
      const x = dx + r + 1, y = dy + r + 1;
      // 먼지띠: 팔의 안쪽 가장자리를 따라 어둡게
      const lane = Math.cos(phase + 1.25);
      if (lane > 0.86 && bulge < 0.55 && fall > 0.25 && rho > r * 0.18) {
        if (bayerAt(x, y) < 0.8) put(f, x, y, DUST);
        continue;
      }
      // 팔에 박힌 밝은 별 (은하와 함께 돈다)
      if (arm > 0.5 && fall > 0.2 && hash(Math.round(gx), Math.round(gy), seed + 9) < 0.035) {
        put(f, x, y, pal[pal.length - 1]);
        continue;
      }
      v = Math.min(1, v);
      const q = Math.floor(v * pal.length + bayerAt(x, y) * 0.8 - 0.5);
      if (q >= 0) put(f, x, y, pal[Math.min(pal.length - 1, q)]);
    }
    return f;
  });
}

/** 성운: 색이 다른 두 겹의 가스, 그 사이의 어두운 먼지, 안쪽에서 빛나는 어린 별. 통째로 천천히 돈다 */
export function nebulaArt(r: number, pal: { a: readonly RGB[]; b: readonly RGB[] }, seed: number, frames = 48, stars = true): Art {
  const w = r * 2 + 1;
  const squash = 0.7 + 0.3 * hash(seed, 5, 88);
  const lights: [number, number][] = [];
  if (stars) for (let k = 0; k < 2 + Math.floor(hash(seed, 6, 88) * 3); k++) {
    const a = hash(seed, k, 89) * Math.PI * 2, d = hash(seed, k, 90) * r * 0.45;
    lights.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  const s1 = Math.max(5, r / 3.2), s2 = Math.max(3, r / 6);
  // 가스의 진하기(두 겹)와 먼지: 성운과 함께 도는 좌표의 격자점마다 한 번만 계산해 둔다. 장마다 이 값을 돈 자리에서 읽고,
  // 도트로 끊는 것(단계·점의 밀도)은 장마다 화면의 도트 격자에서 새로 한다. 그림을 돌려 붙이는 것이 아니다.
  let field: Float32Array | null = null;
  const fields = (): Float32Array => {
    if (field) return field;
    field = new Float32Array(w * w * 3);
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const gx = i - r, gy = j - r;
      const d = Math.hypot(gx, gy / squash) / r;
      const k = (j * w + i) * 3;
      if (d >= 1) {
        field[k] = field[k + 1] = -1;
        continue;
      }
      const env = (1 - d * d) ** 1.3;
      field[k] = fbm(gx / s1 + 50, gy / s1 + 50, seed) * env * 1.9 - 0.42;
      field[k + 1] = fbm(gx / s2 + 90, gy / s2 + 90, seed + 17) * env * 1.7 - 0.62;
      field[k + 2] = fbm(gx / s2 + 130, gy / s2 + 130, seed + 29);
    }
    return field;
  };
  return art(w, w, frames, (fi) => {
    const f = blank(w, w);
    const fl = fields();
    const rot = (fi / frames) * Math.PI * 2;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      // 성운과 함께 도는 좌표의 가장 가까운 격자점
      const gi = Math.round(dx * cr + dy * sr) + r, gj = Math.round(-dx * sr + dy * cr) + r;
      if (gi < 0 || gj < 0 || gi >= w || gj >= w) continue;
      const k = (gj * w + gi) * 3;
      const x = dx + r, y = dy + r;
      const g1 = fl[k], g2 = fl[k + 1], dust = fl[k + 2];
      if (g1 <= 0 && g2 <= 0) continue;
      if (dust > 0.68 && g1 < 0.5) {
        if (bayerAt(x, y) < 0.6) put(f, x, y, DUST);
        continue;
      }
      // 안쪽 겹(밝은 가스)이 진한 곳은 그것을, 아니면 바깥 겹을 보인다
      if (g2 > 0.06) {
        const q = Math.floor(g2 * 4 + bayerAt(x, y));
        if (q >= 1) {
          put(f, x, y, pal.b[Math.min(pal.b.length - 1, q - 1)]);
          continue;
        }
      }
      const q = Math.floor(g1 * 4.4 + bayerAt(x, y));
      if (q >= 1) put(f, x, y, pal.a[Math.min(pal.a.length - 1, q - 1)]);
    }
    // 안쪽의 밝은 별: 십자 모양
    for (const [lx, ly] of lights) {
      const x = Math.round(r + lx * cr - ly * sr), y = Math.round(r + lx * sr + ly * cr);
      put(f, x, y, pal.b[pal.b.length - 1]);
      if (r >= 16) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(f, x + ox, y + oy, pal.a[pal.a.length - 1]);
    }
    return f;
  });
}

/** 별: 밝기 등급에 따라 점 하나, 작은 십자, 광조가 뻗은 큰 십자. 반짝이며 광조 길이가 바뀐다 */
export function sparkleArt(grade: number, cls: number, frames = 4): Art {
  const core = STAR_CLASSES[cls % STAR_CLASSES.length].core;
  const R = grade >= 3 ? 3 : grade === 2 ? 1 : 0;
  const w = R * 2 + 1;
  return art(w, w, frames, (fi) => {
    const f = blank(w, w);
    const bright = fi % 2 === 0;
    put(f, R, R, bright ? WHITE : core[2]);
    if (grade === 2) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (bright || (fi & 2) === 0) put(f, R + ox, R + oy, core[0]);
    if (grade >= 3) {
      const len = fi === 0 ? 3 : fi === 2 ? 2 : 1;
      for (let k = 1; k <= len; k++) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(f, R + ox * k, R + oy * k, k === 1 ? core[2] : core[0]);
    }
    return f;
  });
}

// ---------- 천체 ----------

export type Kind = 'backdrop' | 'sparkle' | 'galaxy' | 'nebula' | 'planet' | 'system';

/** 한 그림 조각: 자기 축으로 도는 그림(주기 spin 초)이, 중심에서 a × b 타원 궤도를 주기 orbit 초로 돈다 (a = 0 이면 중심에 있다) */
export interface Part {
  art: Art;
  /** 그림이 한 바퀴(모든 장) 도는 데 걸리는 자기 시간 (초). 0 이면 멈춘 그림 */
  spin: number;
  a: number;
  b: number;
  /** 공전 주기 (초)와 처음 위상 (바퀴) */
  orbit: number;
  phase: number;
}

export interface Body {
  kind: Kind;
  /** 겹 번호 (0 이 가장 멀다) */
  layer: number;
  /** 그림 상자의 왼쪽 위 (텍셀)와 크기 */
  x: number;
  y: number;
  w: number;
  h: number;
  parts: Part[];
  /** 별: 나타났다 사라지는 주기 (초)와 처음 위상. 다른 천체는 0 */
  life: number;
  lifePhase: number;
}

/** 깊이의 겹: 먼 것부터. cell = 천체를 놓는 칸의 크기(텍셀, 칸마다 많아야 하나) */
export interface Layer {
  name: string;
  /** 거리 (클수록 멀다) */
  depth: number;
  cell: number;
  /** 밝기(0~1)와, 먼 하늘빛(HAZE)으로 가라앉히는 정도(0~1): 멀수록 어둡고 푸르다 */
  light: number;
  haze: number;
  /** 칸 번호 → 천체 번호 (없으면 −1) */
  cells: Int16Array;
}

const LAYER_COUNT = 5;

/** 대기 원근의 먼 하늘빛 */
export const HAZE: RGB = [14, 24, 58];

export interface Cosmos {
  layers: Layer[];
  bodies: Body[];
  /**
   * 빨리 찾기 위한 표: 하늘을 BLOCK 텍셀짜리 구역으로 나누고, 구역마다 그 구역에 걸친 천체 번호를 가까운 겹부터 BLOCK_SLOTS 개까지 적어 둔다 (나머지는 −1).
   * 겹마다 칸이 다르고 칸마다 천체가 많아야 하나라, 한 구역에 걸치는 천체는 겹의 수를 넘지 않는다.
   */
  blocks: Int16Array;
}

/** 빨리 찾기 표의 구역 크기 (텍셀, 2의 거듭제곱)와 구역마다의 자리 수 */
export const BLOCK = 32;
export const BLOCK_SLOTS = LAYER_COUNT;

/**
 * 겹의 정의 (먼 것부터): 거리, 칸 크기, 칸에 천체가 있을 확률, 밝기, 푸르게 가라앉는 정도.
 * 밝기는 가장 가까운 겹도 절반 아래다: 배경은 공간장·시간장보다 뒤에 있으므로, 옅은 격자와 색조가 천체 위에서도 읽혀야 한다.
 */
export const LAYER_DEFS: readonly { name: string; depth: number; cell: number; fill: number; light: number; haze: number }[] = [
  { name: '먼 성운·은하군', depth: 5, cell: 512, fill: 1, light: 0.26, haze: 0.6 },
  { name: '별', depth: 4, cell: 64, fill: 0.3, light: 0.95, haze: 0 },
  { name: '먼 천체', depth: 3, cell: 64, fill: 0.42, light: 0.32, haze: 0.42 },
  { name: '중간 천체', depth: 2, cell: 128, fill: 0.5, light: 0.38, haze: 0.2 },
  { name: '가까운 천체', depth: 1, cell: 256, fill: 0.56, light: 0.44, haze: 0 },
];

const TAU = Math.PI * 2;

/** 한 칸에 들어갈 천체를 만든다 (칸 번호로 정해진다). 그림 상자는 칸 안에 들어가야 한다 */
function makeBody(li: number, ci: number, cj: number, cell: number): Body | null {
  const k = li * 1000;
  const rnd = (n: number) => hash(ci, cj, k + n);
  const seed = Math.floor(rnd(1) * 100000);
  const parts: Part[] = [];
  let kind: Kind, life = 0;
  const still = (a: Art): Part => ({ art: a, spin: 0, a: 0, b: 0, orbit: 0, phase: 0 });
  const turning = (a: Art, spin: number): Part => ({ art: a, spin, a: 0, b: 0, orbit: 0, phase: rnd(40) });
  if (li === 0) {
    // 아주 멀고 큰 구조: 하늘의 큰 부분을 덮는 거대한 성운, 또는 작은 은하가 모인 은하군. 너무 멀어 움직임이 보이지 않는다
    kind = 'backdrop';
    if (rnd(2) < 0.6) parts.push(still(nebulaArt(150 + Math.floor(rnd(3) * 70), NEBULA_PALS[seed % 3], seed, 1, false)));
    else {
      const n = 5 + Math.floor(rnd(4) * 4);
      for (let q = 0; q < n; q++) {
        const ang = rnd(50 + q) * TAU, dist = 30 + rnd(60 + q) * 130;
        parts.push({ art: galaxyArt(5 + Math.floor(rnd(70 + q) * 7), GALAXY_PALS[q % 2], seed + q, 1), spin: 0, a: dist, b: dist, orbit: 0, phase: ang / TAU });
      }
    }
  } else if (li === 1) {
    kind = 'sparkle';
    const g = rnd(2);
    parts.push(turning(sparkleArt(g < 0.12 ? 3 : g < 0.45 ? 2 : 1, Math.floor(rnd(3) * 3)), 1.2 + rnd(4) * 1.6));
    life = 9 + rnd(5) * 11;
  } else {
    const t = rnd(2);
    // 겹이 가까울수록 같은 종류라도 그림 자체가 크다 (2: 먼, 3: 중간, 4: 가까운)
    const big = li - 2;
    if (t < 0.3) {
      kind = 'galaxy';
      const r = [7, 15, 34][big] + Math.floor(rnd(3) * [5, 9, 16][big]);
      parts.push(turning(galaxyArt(r, GALAXY_PALS[seed % 2], seed), 70 + rnd(4) * 50));
    } else if (t < 0.5) {
      kind = 'nebula';
      const r = [11, 26, 60][big] + Math.floor(rnd(3) * [8, 16, 30][big]);
      parts.push(turning(nebulaArt(r, NEBULA_PALS[seed % 3], seed, 48, big > 0), 200 + rnd(4) * 120));
    } else if (t < 0.78) {
      // 행성: 자전하고, 위성이 둘레를 돈다 (위성도 자전한다)
      kind = 'planet';
      const r = [3, 8, 20][big] + Math.floor(rnd(3) * [3, 6, 13][big]);
      const gas = rnd(4) < 0.55;
      const pal = PLANET_PALS[gas ? Math.floor(rnd(5) * 2) : 2 + Math.floor(rnd(5) * 3)];
      parts.push(turning(planetArt(r, pal, gas ? 'gas' : 'rock', seed, gas && rnd(6) < 0.6 && r >= 5), 14 + rnd(7) * 22));
      const moons = big === 0 ? 0 : 1 + Math.floor(rnd(8) * (big + 0.99));
      for (let q = 0; q < moons; q++) {
        const mr = Math.max(1, Math.round(r * (0.14 + 0.1 * rnd(20 + q))));
        const a = r * (1.75 + 0.75 * q + 0.4 * rnd(24 + q));
        // 케플러: 주기 ∝ a^1.5
        parts.push({ art: planetArt(mr, PLANET_PALS[2 + ((seed + q) % 3)], 'rock', seed + 7 + q, false, 12), spin: 9 + q * 4, a, b: a * 0.32, orbit: 5 * (a / r) ** 1.5, phase: rnd(28 + q) });
      }
    } else {
      // 항성계: 가운데 항성과, 그 둘레를 서로 다른 주기로 도는 행성들
      kind = 'system';
      const sr = [2, 4, 7][big] + Math.floor(rnd(3) * [1, 2, 4][big]);
      parts.push(turning(starArt(sr, Math.floor(rnd(4) * 3), seed), 1.6 + rnd(5)));
      const n = [1, 2, 3][big] + Math.floor(rnd(6) * 1.99);
      let a = sr * 2.9;
      for (let q = 0; q < n; q++) {
        a += sr * (0.9 + 0.8 * rnd(30 + q)) + 2;
        const pr = Math.max(1, Math.round(sr * (0.22 + 0.3 * rnd(34 + q))));
        const gas = rnd(38 + q) < 0.5;
        parts.push({ art: planetArt(pr, PLANET_PALS[gas ? (seed + q) % 2 : 2 + ((seed + q) % 3)], gas ? 'gas' : 'rock', seed + 11 + q, false, 12), spin: 8 + q * 3, a, b: a * 0.42, orbit: 3.2 * (a / sr) ** 1.5, phase: rnd(42 + q) });
      }
    }
  }
  // 그림 상자: 모든 조각이 궤도의 어디에 있어도 들어가는 크기
  let hw = 0, hh = 0;
  for (const p of parts) {
    hw = Math.max(hw, p.a + p.art.w / 2);
    hh = Math.max(hh, p.b + p.art.h / 2);
  }
  const w = Math.ceil(hw) * 2 + 1, h = Math.ceil(hh) * 2 + 1;
  if (w > cell - 2 || h > cell - 2) return null;
  return {
    kind, layer: li, w, h, parts, life, lifePhase: rnd(9),
    x: ci * cell + 1 + Math.floor(rnd(10) * (cell - 1 - w)),
    y: cj * cell + 1 + Math.floor(rnd(11) * (cell - 1 - h)),
  };
}

/** 우주를 만든다 (언제나 같은 우주). warm = false 면 큰 그림을 미리 만들지 않는다 (배치만 볼 때) */
/** 이 넓이(텍셀²)가 넘는 그림은 우주를 만들 때 첫 장을 미리 만든다 */
const WARM_AREA = 110 * 110;

export function makeCosmos(warm = true): Cosmos {
  const bodies: Body[] = [];
  const layers: Layer[] = LAYER_DEFS.map((d, li) => {
    const n = COSMOS_SIZE / d.cell;
    const cells = new Int16Array(n * n).fill(-1);
    for (let cj = 0; cj < n; cj++) for (let ci = 0; ci < n; ci++) {
      if (hash(ci, cj, li * 1000 + 99) >= d.fill) continue;
      const b = makeBody(li, ci, cj, d.cell);
      if (!b) continue;
      cells[cj * n + ci] = bodies.length;
      bodies.push(b);
    }
    return { name: d.name, depth: d.depth, cell: d.cell, light: d.light, haze: d.haze, cells };
  });
  if (layers.length !== LAYER_COUNT) throw new Error('LAYER_COUNT');
  // 큰 그림(먼 성운 등)은 첫 장을 미리 만들어 둔다: 한 장에 수십 ms 가 걸려, 놀이 도중에 만들면 화면이 끊긴다
  if (warm) for (const b of bodies) for (const p of b.parts) if (p.art.w * p.art.h >= WARM_AREA) p.art.frame(0);
  // 빨리 찾기 표: 가까운 겹의 천체부터 적는다
  const nb = COSMOS_SIZE / BLOCK;
  const blocks = new Int16Array(nb * nb * BLOCK_SLOTS).fill(-1);
  const order = bodies.map((_, i) => i).sort((p, q) => bodies[q].layer - bodies[p].layer);
  for (const i of order) {
    const b = bodies[i];
    for (let bj = Math.floor(b.y / BLOCK); bj <= Math.floor((b.y + b.h - 1) / BLOCK); bj++) for (let bi = Math.floor(b.x / BLOCK); bi <= Math.floor((b.x + b.w - 1) / BLOCK); bi++) {
      const at = (bj * nb + bi) * BLOCK_SLOTS;
      let slot = 0;
      while (slot < BLOCK_SLOTS && blocks[at + slot] >= 0) slot++;
      if (slot >= BLOCK_SLOTS) throw new Error('cosmos block overflow');
      blocks[at + slot] = i;
    }
  }
  return { layers, bodies, blocks };
}

// ---------- 시간 ----------

/**
 * 천체의 시계가 가는 빠르기: 주인공의 시간 1초 동안 그 자리의 시간이 흐르는 양 = N(천체 자리) / N(주인공 자리).
 * 평탄한 곳끼리는 1, 시간이 느린 곳의 천체는 그만큼 느리고, 블랙홀 가까이(N → 0)에서는 0 에 가까워진다.
 */
export const clockRate = (lapseThere: number, lapseHero: number): number => lapseThere / lapseHero;

/** 천체들의 시계 τ 를 주인공의 시간 dt 만큼 진행한다: τ += dt × rate. (rate 가 NaN 이면 1 로 본다) */
export function advanceClocks(tau: Float64Array, rates: Float32Array | Float64Array, dt: number): void {
  for (let i = 0; i < tau.length; i++) {
    const r = rates[i];
    tau[i] += dt * (r === r ? r : 1);
  }
}

/** 별의 밝기 (0~1, 네 단계): 자기 시계로 주기 life 마다 한 번, 주기의 STAR_SHOWN 만큼만 서서히 나타났다 사라진다 */
export const STAR_SHOWN = 0.4;
export function starGlow(life: number, lifePhase: number, tau: number): number {
  if (!(life > 0)) return 1;
  const u = (((tau / life + lifePhase) % 1) + 1) % 1;
  if (u >= STAR_SHOWN) return 0;
  return Math.ceil(Math.sin((u / STAR_SHOWN) * Math.PI) * 4) / 4;
}

/** 조각의 지금 장 번호와, 중심에서의 자리 [dx, dy, 뒤쪽인가] (자기 시계 τ 에서) */
export function partPose(p: Part, tau: number): { frame: number; dx: number; dy: number; behind: boolean } {
  const frame = p.spin > 0 ? ((Math.floor((tau / p.spin + p.phase) * p.art.frames) % p.art.frames) + p.art.frames) % p.art.frames : 0;
  if (p.a === 0) return { frame, dx: 0, dy: 0, behind: false };
  const ang = (p.orbit > 0 ? tau / p.orbit + p.phase : p.phase) * TAU;
  // 궤도의 위쪽 절반(화면에서 위)은 중심 천체의 뒤쪽이다
  return { frame, dx: Math.round(Math.cos(ang) * p.a) + 0, dy: Math.round(Math.sin(ang) * p.b) + 0, behind: Math.sin(ang) < 0 };
}

/**
 * 천체의 지금 모습 (자기 시계 τ 에서). 조각이 하나뿐이고 제자리에 있으면 그 그림의 장을 그대로 돌려주고,
 * 여럿이면 into 에 겹쳐 그린다: 뒤쪽 궤도의 조각 → 가운데 조각 → 앞쪽 궤도의 조각.
 */
export function bodyFrame(b: Body, tau: number, into?: Frame): Frame {
  const first = b.parts[0];
  if (b.parts.length === 1 && first.a === 0 && first.art.w === b.w && first.art.h === b.h) return first.art.frame(partPose(first, tau).frame);
  const f = into && into.w === b.w && into.h === b.h ? into : blank(b.w, b.h);
  f.data.fill(0);
  const cx = (b.w - 1) / 2, cy = (b.h - 1) / 2;
  const poses = b.parts.map((p) => partPose(p, tau));
  const draw = (i: number) => {
    const p = b.parts[i], q = poses[i];
    stamp(f, p.art.frame(q.frame), Math.round(cx + q.dx - (p.art.w - 1) / 2), Math.round(cy + q.dy - (p.art.h - 1) / 2));
  };
  for (let i = 0; i < b.parts.length; i++) if (b.parts[i].a !== 0 && poses[i].behind) draw(i);
  for (let i = 0; i < b.parts.length; i++) if (b.parts[i].a === 0) draw(i);
  for (let i = 0; i < b.parts.length; i++) if (b.parts[i].a !== 0 && !poses[i].behind) draw(i);
  return f;
}

// ---------- 그리기 ----------

/** 하늘 도트의 밝기(0~255)가 넘지 않는 한도. 어두운 곳은 거의 그대로 두고 밝은 곳(항성, 은하의 중심)만 부드럽게 누른다: 배경이 장보다 앞에 보이지 않게 */
export const SKY_LUMA_MAX = 80;

/** 겹의 밝기와 대기 원근을 입힌 색 */
export function layerColor(layer: Pick<Layer, 'light' | 'haze'>, r: number, g: number, b: number, glow = 1): [number, number, number] {
  const hz = layer.haze;
  const l = (0.3 * (r * (1 - hz) + HAZE[0] * hz) + 0.59 * (g * (1 - hz) + HAZE[1] * hz) + 0.11 * (b * (1 - hz) + HAZE[2] * hz)) * layer.light * glow;
  const k = (layer.light * glow) / Math.hypot(1, l / SKY_LUMA_MAX);
  return [Math.round((r * (1 - hz) + HAZE[0] * hz) * k), Math.round((g * (1 - hz) + HAZE[1] * hz) * k), Math.round((b * (1 - hz) + HAZE[2] * hz) * k)];
}

/** 색을 화면 버퍼(32비트, 리틀 엔디언 RGBA)에 바로 쓸 수 있는 수로 묶는다. 0 은 "도트 없음" */
export const packColor = (r: number, g: number, b: number): number => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
export const unpackColor = (v: number): [number, number, number, number] => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];

/** 그림에 겹의 밝기·대기 원근(과 별의 밝기)을 입혀 32비트 도트로 만든다 */
function tint(f: Frame, layer: Pick<Layer, 'light' | 'haze'>, glow: number, into?: Uint32Array): Uint32Array {
  const n = f.w * f.h;
  const out = into && into.length === n ? into : new Uint32Array(n);
  const d = f.data;
  for (let i = 0, s = 0; i < n; i++, s += 4) {
    if (d[s + 3] === 0) {
      out[i] = 0;
      continue;
    }
    const [r, g, b] = layerColor(layer, d[s], d[s + 1], d[s + 2], glow);
    out[i] = packColor(r, g, b);
  }
  return out;
}

/** 화면에 그릴 때 쓰는 상태: 천체마다의 시계, 지금 모습, 화면에서 찾은 자리, 겹을 모두 합친 하늘 그림 */
export interface CosmosView {
  /** 천체마다의 자기 시계 τ (초) */
  tau: Float64Array;
  /** 천체가 보이는 화면 픽셀 번호 (y × w + x): 그림 상자의 한가운데에 가장 가까운 픽셀. 화면 근처에 없으면 −1 */
  seen: Int32Array;
  /** 지금 모습: 색을 입힌 32비트 도트 (그림 상자 크기). 보이지 않으면 null */
  pix: (Uint32Array | null)[];
  /** 지금 모습을 가리는 표지 (장 번호·궤도 위의 자리·별의 밝기). 달라지면 그 천체의 자리를 다시 합친다 */
  sig: string[];
  /** 겹을 모두 합친 하늘 그림 (COSMOS_SIZE², 32비트 RGBA, 0 = 빈 곳). 텍셀마다 가장 가까운 겹의 도트가 들어 있다 */
  tex: Uint32Array;
  /** 색을 입혀 둔 그림 (그림의 장마다, 별은 밝기 단계마다)과 여러 조각을 겹쳐 그리는 작업 그림 */
  tinted: WeakMap<Frame, (Uint32Array | undefined)[]>;
  scratch: (Frame | undefined)[];
  scratchPix: (Uint32Array | undefined)[];
}

export function makeView(c: Cosmos): CosmosView {
  const n = c.bodies.length;
  // 처음 시계는 천체마다 다르게 (모두 같은 장에서 시작하지 않도록)
  const tau = new Float64Array(n);
  c.bodies.forEach((b, i) => (tau[i] = hash(b.x, b.y, 7) * 60));
  return { tau, seen: new Int32Array(n).fill(-1), pix: c.bodies.map(() => null), sig: c.bodies.map(() => ''), tex: new Uint32Array(COSMOS_SIZE * COSMOS_SIZE), tinted: new WeakMap(), scratch: [], scratchPix: [] };
}

const MASK = COSMOS_SIZE - 1;
const BLOCK_SHIFT = Math.round(Math.log2(BLOCK));
const BLOCK_COLS = COSMOS_SIZE / BLOCK;

/** 하늘의 텍셀 (tx, ty) 에 있는 겹 li 의 천체 번호 (그림 상자 안일 때만, 없으면 −1) */
export function bodyAt(c: Cosmos, li: number, tx: number, ty: number): number {
  const L = c.layers[li];
  const n = COSMOS_SIZE / L.cell;
  const i = L.cells[Math.floor(ty / L.cell) * n + Math.floor(tx / L.cell)];
  if (i < 0) return -1;
  const b = c.bodies[i];
  return tx >= b.x && ty >= b.y && tx < b.x + b.w && ty < b.y + b.h ? i : -1;
}

/**
 * 화면 좌표 버퍼 uv (격자와 함께 쓰는 것) 를 성기게 훑어, 화면에 걸친(또는 바로 곁의) 천체를 찾는다.
 * seen[i] = 그 천체의 그림 상자 한가운데에 가장 가까운 화면 픽셀. 그 픽셀의 월드 좌표가 "천체가 있는 자리"이고,
 * 거기의 시간장 N 으로 그 천체의 시계가 간다.
 */
export function locateBodies(c: Cosmos, uv: Float32Array, w: number, h: number, seen: Int32Array, stride = 6): void {
  const { bodies, blocks } = c;
  seen.fill(-1);
  const best = new Float32Array(bodies.length).fill(Infinity);
  for (let y = stride >> 1; y < h; y += stride) for (let x = stride >> 1; x < w; x += stride) {
    const p = (y * w + x) * 2;
    const tx = Math.floor(uv[p] * COSMOS_TEXELS) & MASK, ty = Math.floor(uv[p + 1] * COSMOS_TEXELS) & MASK;
    let at = ((ty >> BLOCK_SHIFT) * BLOCK_COLS + (tx >> BLOCK_SHIFT)) * BLOCK_SLOTS;
    for (const end = at + BLOCK_SLOTS; at < end; at++) {
      const i = blocks[at];
      if (i < 0) break;
      const b = bodies[i];
      const d = Math.abs(tx - b.x - b.w / 2) + Math.abs(ty - b.y - b.h / 2);
      if (d < best[i]) {
        best[i] = d;
        seen[i] = y * w + x;
      }
    }
  }
}

/** 그 천체의 그림 상자 자리를 하늘 그림에 다시 합친다: 텍셀마다 가까운 겹부터 찾아 처음 만나는 도트 */
function compose(c: Cosmos, view: CosmosView, i: number): void {
  const { bodies, blocks } = c;
  const { pix, tex } = view;
  const b = bodies[i];
  for (let ty = b.y; ty < b.y + b.h; ty++) {
    for (let tx = b.x; tx < b.x + b.w; tx++) {
      let at = ((ty >> BLOCK_SHIFT) * BLOCK_COLS + (tx >> BLOCK_SHIFT)) * BLOCK_SLOTS;
      let v = 0;
      for (const end = at + BLOCK_SLOTS; at < end; at++) {
        const j = blocks[at];
        if (j < 0) break;
        const f = pix[j];
        if (f === null) continue;
        const o = bodies[j];
        const lx = tx - o.x, ly = ty - o.y;
        if (lx < 0 || ly < 0 || lx >= o.w || ly >= o.h) continue;
        v = f[ly * o.w + lx];
        if (v !== 0) break;
      }
      tex[ty * COSMOS_SIZE + tx] = v;
    }
  }
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);

/**
 * 화면에 걸친 천체들의 지금 모습(자기 시계에서의 장·궤도 위의 자리·별의 밝기)을 준비하고, 달라진 천체의 자리를 하늘 그림에 다시 합친다.
 * 하늘 그림이 달라졌으면 true.
 * budgetMs: 아직 만들지 않은 그림의 장을 새로 만드는 데 쓸 시간. 넘으면 남은 천체는 지금 모습 그대로 두고 다음 프레임에 이어서 한다
 * (큰 성운 한 장이 몇 ms 걸려서, 한꺼번에 만들면 화면이 끊긴다). Infinity 면 모두 바로 만든다.
 */
export function poseBodies(c: Cosmos, view: CosmosView, budgetMs = Infinity): boolean {
  let any = false;
  const t0 = budgetMs < Infinity ? now() : 0;
  let over = false, made = 0;
  for (let i = 0; i < c.bodies.length; i++) {
    if (view.seen[i] < 0) continue; // 화면 밖: 하늘 그림에 남은 예전 모습은 보이지 않으므로 그대로 둔다
    const b = c.bodies[i], L = c.layers[b.layer], tau = view.tau[i];
    const glow = starGlow(b.life, b.lifePhase, tau);
    let sig = String(glow);
    let fresh = false; // 새로 만들어야 하는 장이 있는가
    if (glow > 0) for (const p of b.parts) {
      const q = partPose(p, tau);
      sig += `|${q.frame},${q.dx},${q.dy},${q.behind ? 1 : 0}`;
      if (!p.art.ready(q.frame)) fresh = true;
    }
    if (sig === view.sig[i]) continue;
    if (fresh) {
      if (over) continue;
      // 한 번 부를 때 적어도 하나는 만든다 (다른 일이 한도를 다 써도 새 그림이 영영 밀리지 않게)
      if (budgetMs < Infinity && made > 0 && now() - t0 > budgetMs) {
        over = true;
        continue;
      }
      made++;
    }
    view.sig[i] = sig;
    any = true;
    if (glow === 0) view.pix[i] = null;
    else {
      const first = b.parts[0];
      if (b.parts.length === 1 && first.a === 0 && first.art.w === b.w && first.art.h === b.h) {
        // 조각 하나: 그 장에 색을 입힌 것을 기억해 두고 쓴다
        const f = first.art.frame(partPose(first, tau).frame);
        let slots = view.tinted.get(f);
        if (!slots) view.tinted.set(f, (slots = []));
        view.pix[i] = slots[Math.round(glow * 4)] ??= tint(f, L, glow);
      } else {
        const f = bodyFrame(b, tau, (view.scratch[i] ??= blank(b.w, b.h)));
        view.pix[i] = view.scratchPix[i] = tint(f, L, glow, view.scratchPix[i]);
      }
    }
    compose(c, view, i);
  }
  return any;
}

/**
 * 하늘을 화면에 그린다: 화면 픽셀마다 그 픽셀의 (U, V) 자리에 있는 하늘 그림의 도트를 그대로 가져온다 (최근접).
 * out 은 화면 크기(w × h)의 32비트 RGBA. 천체가 없는 픽셀은 0(투명).
 */
export function drawCosmos(tex: Uint32Array, uv: Float32Array, w: number, h: number, out: Uint32Array): void {
  const n = w * h;
  for (let q = 0, p = 0; q < n; q++, p += 2) {
    out[q] = tex[((Math.floor(uv[p + 1] * COSMOS_TEXELS) & MASK) << 10) | (Math.floor(uv[p] * COSMOS_TEXELS) & MASK)];
  }
}
if (COSMOS_SIZE !== 1 << 10) throw new Error('COSMOS_SIZE');

/** 하늘의 텍셀 (tx, ty) 에 지금 보이는 도트 [r, g, b, a] (없으면 a = 0) */
export const texelColor = (view: Pick<CosmosView, 'tex'>, tx: number, ty: number): [number, number, number, number] => unpackColor(view.tex[((ty & MASK) << 10) | (tx & MASK)]);

/**
 * 한 프레임: 화면에 걸친 천체를 찾고, 천체마다 그 자리의 시간장으로 시계를 보내고, 달라진 모습을 하늘 그림에 합친다.
 * lapseAtPixel(px, py): 그 화면 픽셀이 보여 주는 월드 자리의 N. lapseHero: 주인공 자리의 N. dt: 주인공의 고유 시간(초) — 멈춰 있으면 0.
 * 화면 밖의 천체는 기준 속도로 간다 (보이지 않으므로 어느 쪽이든 같다. 다시 보일 때 모두 같은 장에서 멈춰 있지 않게).
 */
export function tickCosmos(c: Cosmos, view: CosmosView, uv: Float32Array, w: number, h: number, lapseAtPixel: (px: number, py: number) => number, lapseHero: number, dt: number, rates: Float32Array, budgetMs = 2): boolean {
  locateBodies(c, uv, w, h, view.seen);
  if (dt > 0) {
    for (let i = 0; i < rates.length; i++) {
      const q = view.seen[i];
      rates[i] = q < 0 ? 1 : clockRate(lapseAtPixel(q % w, (q / w) | 0), lapseHero);
    }
    advanceClocks(view.tau, rates, dt);
  }
  return poseBodies(c, view, budgetMs);
}
