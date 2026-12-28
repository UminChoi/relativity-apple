// 픽셀 아트: 해상도, 스프라이트 데이터, 픽셀 선·원·디더링. (그린 결과는 scripts/screenshot.mjs 로 확인한다)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VIEW_TILES } from '../src/render/camera';
import { bayer, BAYER4, ditherLevel, pixelArc, pixelLine, PIXEL_ROWS, pixelScale, TILE_PX } from '../src/render/pixel';
import {
  APPLE, APPLE_STAGES, appleStage, boxTile, decodeSprite, doorTile, floorTile, PALETTE, patrolSprite, SEEDS, seedStage, SLIME_BODY, SLIME_DEAD,
  switchTile, wallTile,
} from '../src/render/sprites';
import { FRUIT_RADIUS, HERO_BASE_SIZE } from '../src/sim/constants';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('해상도', () => {
  it('1280×720 창은 3배 확대, 저해상도 화면은 240줄이고 S = 1 에서 타일 하나가 20픽셀이다', () => {
    expect(pixelScale(1280, 720)).toBe(3);
    expect(Math.ceil(720 / pixelScale(1280, 720))).toBe(PIXEL_ROWS);
    expect(PIXEL_ROWS / VIEW_TILES).toBe(TILE_PX);
    expect(pixelScale(1920, 1080)).toBe(5);
    expect(pixelScale(2560, 1440)).toBe(6);
    expect(pixelScale(300, 200)).toBe(1);
    for (const [w, h] of [[640, 480], [1280, 720], [1920, 1200], [3840, 2160]]) expect(Number.isInteger(pixelScale(w, h))).toBe(true);
  });

  it('스프라이트는 S = 1 의 화면 크기 그대로 그렸다: 슬라임 16픽셀, 사과·씨앗 12픽셀, 타일 20픽셀', () => {
    expect(SLIME_BODY.length).toBe(HERO_BASE_SIZE * TILE_PX);
    expect(APPLE.length).toBe(FRUIT_RADIUS * 2 * TILE_PX);
    for (const s of SEEDS) expect(s.length).toBe(FRUIT_RADIUS * 2 * TILE_PX);
    for (const t of [floorTile(0), wallTile(), boxTile(true), doorTile(), switchTile('plate', true, false)]) expect([t.w, t.h]).toEqual([TILE_PX, TILE_PX]);
  });

  it('화면은 저해상도 캔버스를 최근접 확대하고, 렌더러는 흐려지는 그리기(곡선 경로·부드러운 확대·글자 직접 그리기)를 쓰지 않는다', () => {
    expect(read('../index.html')).toMatch(/image-rendering:\s*pixelated/);
    const main = read('../src/main.ts');
    expect(main).toMatch(/pixelScale\(/);
    const src = stripComments(read('../src/render/renderer.ts'));
    expect(src).not.toMatch(/\.(arc|arcTo|ellipse|quadraticCurveTo|bezierCurveTo|stroke|strokeRect|strokeText|lineTo|createRadialGradient)\(/);
    expect(src).not.toMatch(/imageSmoothingEnabled\s*=\s*true/);
    // 글자는 textBitmap 한 곳에서만 글꼴로 그리고(1비트로 끊는다), 화면에는 비트맵으로 찍는다
    expect(src.match(/\.fillText\(/g)!.length).toBe(1);
    expect(src).toMatch(/TEXT_THRESHOLD/);
  });
});

describe('스프라이트 데이터', () => {
  it('모든 글자 그림은 줄 길이가 같고 팔레트에 있는 글자만 쓴다', () => {
    for (const rows of [SLIME_BODY, APPLE, ...SEEDS]) {
      const s = decodeSprite(rows);
      expect(s.w).toBe(rows[0].length);
      expect(s.h).toBe(rows.length);
      expect(s.w).toBe(s.h);
      expect(s.data.length).toBe(s.w * s.h * 4);
    }
    expect(() => decodeSprite(['ab', 'a'])).toThrow();
    expect(() => decodeSprite(['?'])).toThrow();
    expect(decodeSprite(['.']).data[3]).toBe(0);
  });

  it('색 바꾸기: 실패한 슬라임, 신선도 단계별 사과는 모양은 같고 색만 다르다', () => {
    const a = decodeSprite(SLIME_BODY), b = decodeSprite(SLIME_BODY, SLIME_DEAD);
    let differ = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      expect(a.data[i + 3]).toBe(b.data[i + 3]);
      if (a.data[i] !== b.data[i]) differ++;
    }
    expect(differ).toBeGreaterThan(100);
    expect(APPLE_STAGES.length).toBe(4);
    for (const sw of [...APPLE_STAGES, SLIME_DEAD]) for (const k of Object.keys(sw)) expect(PALETTE[k]).toBeTruthy();
    expect([1, 0.61, 0.59, 0.31, 0.29, 0.01, 0].map(appleStage)).toEqual([0, 0, 1, 1, 2, 2, 3]);
    expect([0, 0.33, 0.35, 0.66, 0.68, 1].map(seedStage)).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('함수로 그린 텍스처: 순찰 장애물은 두 프레임이 다르고 가운데가 차 있다, 스위치는 켜짐/꺼짐이 다르다', () => {
    const p0 = patrolSprite(0), p1 = patrolSprite(1);
    expect([p0.w, p0.h]).toEqual([15, 15]);
    expect(p0.data[(7 * 15 + 7) * 4 + 3]).toBe(255);
    expect(p0.data[3]).toBe(0); // 모서리는 투명
    expect(Array.from(p0.data)).not.toEqual(Array.from(p1.data));
    for (const kind of ['plate', 'toggle'] as const) for (const time of [true, false]) {
      expect(Array.from(switchTile(kind, time, true).data)).not.toEqual(Array.from(switchTile(kind, time, false).data));
    }
    expect(Array.from(boxTile(true).data)).not.toEqual(Array.from(boxTile(false).data));
    expect(Array.from(floorTile(0).data)).not.toEqual(Array.from(floorTile(1).data));
  });
});

describe('픽셀 선·원·디더링', () => {
  it('선분은 양 끝을 포함하고 끊기지 않으며 픽셀 수는 max(|dx|, |dy|) + 1', () => {
    for (const [x0, y0, x1, y1] of [[0, 0, 10, 0], [0, 0, 0, -7], [2, 3, 9, 8], [5, 5, -4, 9], [1.4, 1.6, 6.5, 2.2], [3, 3, 3, 3]]) {
      const pts: [number, number][] = [];
      pixelLine(x0, y0, x1, y1, (x, y) => pts.push([x, y]));
      const a = [Math.round(x0), Math.round(y0)], b = [Math.round(x1), Math.round(y1)];
      expect(pts[0]).toEqual(a);
      expect(pts[pts.length - 1]).toEqual(b);
      expect(pts.length).toBe(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) + 1);
      for (let i = 1; i < pts.length; i++) {
        expect(Math.max(Math.abs(pts[i][0] - pts[i - 1][0]), Math.abs(pts[i][1] - pts[i - 1][1]))).toBe(1);
        expect(Number.isInteger(pts[i][0]) && Number.isInteger(pts[i][1])).toBe(true);
      }
    }
  });

  it('원 둘레: 중복 없이 반지름 ±0.71 안에 있고, 비율만큼만 그린다', () => {
    for (const r of [3, 7, 8.4, 25]) {
      const full = pixelArc(r);
      expect(new Set(full.map((p) => p.join(','))).size).toBe(full.length);
      for (const [x, y] of full) expect(Math.abs(Math.hypot(x, y) - r)).toBeLessThan(0.71);
      expect(full.length).toBeGreaterThan(2 * Math.PI * r * 0.85);
      const half = pixelArc(r, 0.5);
      expect(half.length / full.length).toBeGreaterThan(0.42);
      expect(half.length / full.length).toBeLessThan(0.58);
      expect(half[0]).toEqual([0, -Math.round(r)]); // 12시 방향에서 시작
      for (const [x] of half) expect(x).toBeGreaterThanOrEqual(0); // 시계 방향: 오른쪽 절반
    }
    expect(pixelArc(6, 0).length).toBe(1);
  });

  it('디더링: 문턱값 16개가 고르게 퍼져 있고, 4×4 블록의 평균이 원래 농도와 같다', () => {
    expect([...BAYER4].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i));
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      expect(bayer(x, y)).toBeGreaterThan(0);
      expect(bayer(x, y)).toBeLessThan(1);
      expect(bayer(x + 4, y + 8)).toBe(bayer(x, y));
    }
    for (const a of [0, 0.07, 0.25, 0.333, 0.62, 1]) {
      let sum = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const q = ditherLevel(a, 10, x, y);
        expect(Math.abs(q - a)).toBeLessThanOrEqual(0.1 + 1e-9);
        sum += q;
      }
      expect(sum / 16).toBeCloseTo(a, 1);
    }
    expect(ditherLevel(0, 10, 1, 2)).toBe(0);
    expect(ditherLevel(1, 10, 1, 2)).toBe(1);
  });
});

// ---------- 분해(배고픔)의 도트 그림 ----------
import { maskConnected, SLIME_FULL, SLIME_MIN, SLIME_ORDER, slimeCount, slimeFace, slimeMask, slimeRows, slimeSprite } from '../src/render/sprites';

describe('분해되는 슬라임의 도트', () => {
  const size = (m: Uint8Array) => m.reduce((a, b) => a + b, 0);
  /** 몸의 가로·세로 폭 (도트) */
  const extent = (m: Uint8Array) => {
    let x0 = 16, x1 = -1, y0 = 16, y1 = -1;
    m.forEach((on, i) => {
      if (!on) return;
      const x = i % 16, y = (i - x) / 16;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    });
    return [x1 - x0 + 1, y1 - y0 + 1];
  };

  it('온전한 몸은 원래 그림 그대로이고, 도트는 하나씩 떨어진다 (단계 수 = 떨어지는 도트 수, 200개 이상)', () => {
    expect(slimeRows(SLIME_FULL)).toEqual(SLIME_BODY);
    expect(SLIME_ORDER.length).toBe(SLIME_FULL - SLIME_MIN);
    expect(SLIME_ORDER.length).toBeGreaterThan(200);
    expect(new Set(SLIME_ORDER).size).toBe(SLIME_ORDER.length);
    for (let c = SLIME_FULL; c >= SLIME_MIN; c--) expect(size(slimeMask(c))).toBe(c);
  });

  it('떨어지는 것은 언제나 가장자리 도트이고, 몸은 늘 한 덩어리다', () => {
    for (let c = SLIME_FULL; c > SLIME_MIN; c--) {
      const m = slimeMask(c);
      const i = SLIME_ORDER[SLIME_FULL - c];
      const x = i % 16, y = (i - x) / 16;
      const edge = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => a < 0 || b < 0 || a > 15 || b > 15 || !m[b * 16 + a]);
      expect(m[i], `count ${c}`).toBe(1);
      expect(edge, `count ${c}`).toBe(true);
      expect(maskConnected(slimeMask(c - 1)), `count ${c - 1}`).toBe(true);
    }
  });

  it('작아질수록 둥글어진다: 모서리부터 떨어지고, 가로·세로 폭이 함께 줄어 끝까지 비슷하다', () => {
    // 처음 떨어지는 도트 20개는 모두 중심에서 7.5 넘게 떨어진 모서리 쪽
    for (const i of SLIME_ORDER.slice(0, 20)) expect(Math.hypot((i % 16) - 7.5, Math.floor(i / 16) - 7.5)).toBeGreaterThan(7.5);
    let prev = 16;
    for (const body of [1, 0.8, 0.6, 0.4, 0.2, 0]) {
      const m = slimeMask(slimeCount(body));
      const [w, h] = extent(m);
      expect(Math.abs(w - h), `body ${body}`).toBeLessThanOrEqual(2);
      expect(Math.max(w, h)).toBeLessThanOrEqual(prev);
      prev = Math.max(w, h);
      // 원에 가까움: 도트 수가 같은 원의 지름과 폭이 2도트 이내
      if (body < 1) expect(Math.abs(Math.max(w, h) - 2 * Math.sqrt(size(m) / Math.PI)), `body ${body}`).toBeLessThan(2.5);
    }
    expect(extent(slimeMask(SLIME_MIN))[0]).toBeLessThanOrEqual(7);
  });

  it('몸의 양 → 도트 수는 비례한다 (1 → 전부, 0 → 최소)', () => {
    expect(slimeCount(1)).toBe(SLIME_FULL);
    expect(slimeCount(0)).toBe(SLIME_MIN);
    expect(slimeCount(-1)).toBe(SLIME_MIN);
    expect(slimeCount(0.5)).toBe(Math.round((SLIME_FULL + SLIME_MIN) / 2));
    for (let b = 0; b < 1; b += 0.01) expect(slimeCount(b + 0.01)).toBeGreaterThanOrEqual(slimeCount(b));
  });

  it('도트 그림은 16×16 그대로다 (확대·축소 없음). 가장자리는 늘 테두리 색이다', () => {
    for (const c of [SLIME_FULL, 180, 120, 60, SLIME_MIN]) {
      const s = slimeSprite(c);
      expect([s.w, s.h]).toEqual([16, 16]);
      let opaque = 0;
      for (let i = 3; i < s.data.length; i += 4) if (s.data[i]) opaque++;
      expect(opaque).toBe(c);
      const rows = slimeRows(c), m = slimeMask(c);
      rows.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === '.') return;
        const edge = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => a < 0 || b < 0 || a > 15 || b > 15 || !m[b * 16 + a]);
        expect(ch === 'd', `count ${c} (${x},${y})`).toBe(edge);
      }));
    }
    // 렌더러는 분해로 줄어든 몸을 그릴 때 slimeCount → 도트 그림을 쓴다
    const src = stripComments(read('../src/render/renderer.ts'));
    expect(src).toMatch(/slimeCanvas\(count,/);
    expect(src).toMatch(/slimeCount\(hero\.body\)/);
  });

  it('얼굴: 온전할 때는 원래 자리, 작아지면 눈이 작아지고 몸 안쪽에 놓인다', () => {
    expect(slimeFace(SLIME_FULL)).toEqual({ leftX: 3, rightX: 10, eyeY: 5, eyeW: 3, eyeH: 4, mouthY: 11, mouthW: 4 });
    let prevW = 3;
    for (let c = SLIME_FULL; c >= SLIME_MIN; c--) {
      const f = slimeFace(c), m = slimeMask(c);
      expect(f.eyeW).toBeLessThanOrEqual(prevW);
      prevW = f.eyeW;
      expect(f.rightX, `count ${c}`).toBeGreaterThanOrEqual(f.leftX + f.eyeW + 1); // 두 눈 사이가 한 칸 이상
      for (const ex of [f.leftX, f.rightX]) expect(m[f.eyeY * 16 + ex], `count ${c}`).toBe(1);
    }
    expect(slimeFace(SLIME_MIN).eyeW).toBe(1);
  });
});
