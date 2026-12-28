// 장(시간장·공간장)의 표현은 평상시에는 옅고, 일시 정지(분석 화면)에서만 강조된다. 형태는 그대로이고 진하기만 바뀐다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layerColor, LAYER_DEFS, SKY_LUMA_MAX } from '../src/render/cosmos';
import { alphaOver, EMPHASIS_FADE, GRID_STRENGTH, LINE_STRENGTH, luma, OVER_MAX, stepEmphasis, strengthAt, TINT_STRENGTH } from '../src/render/emphasis';
import { tintAlpha } from '../src/render/tint';

/** 27번 이전의 값: 평상시 / 정지 */
const BEFORE = { grid: [0.14, 0.28], tint: [0.8, 0.8], line: [0.3, 0.75] };

describe('평상시에는 옅게, 정지에서만 강조', () => {
  it('평상시: 격자·색조·등고선 모두 예전의 절반 이하로 옅다 (그래도 0 은 아니다 — 형태는 보인다)', () => {
    expect(GRID_STRENGTH.play).toBeLessThanOrEqual(BEFORE.grid[0] * 0.5);
    expect(TINT_STRENGTH.play).toBeLessThanOrEqual(BEFORE.tint[0] * 0.5);
    expect(LINE_STRENGTH.play).toBeLessThanOrEqual(BEFORE.line[0] * 0.5);
    for (const s of [GRID_STRENGTH, TINT_STRENGTH, LINE_STRENGTH]) expect(s.play).toBeGreaterThan(0.03);
  });

  it('정지: 예전의 정지 화면 이상으로 진하다', () => {
    expect(GRID_STRENGTH.paused).toBeGreaterThanOrEqual(BEFORE.grid[1]);
    expect(TINT_STRENGTH.paused).toBeGreaterThanOrEqual(BEFORE.tint[1]);
    expect(LINE_STRENGTH.paused).toBeGreaterThanOrEqual(BEFORE.line[1]);
    for (const s of [GRID_STRENGTH, TINT_STRENGTH, LINE_STRENGTH]) expect(s.paused).toBeLessThanOrEqual(1);
  });

  it('강조 비율: 정지 화면이 평상시의 세 배 이상 진하다 (예전에는 격자 2배, 색조 1배, 등고선 2.5배)', () => {
    expect(GRID_STRENGTH.paused / GRID_STRENGTH.play).toBeGreaterThanOrEqual(3);
    expect(TINT_STRENGTH.paused / TINT_STRENGTH.play).toBeGreaterThanOrEqual(3);
    expect(LINE_STRENGTH.paused / LINE_STRENGTH.play).toBeGreaterThanOrEqual(3);
  });

  it('색조: 가장 진한 곳도 평상시에는 화면을 5분의 1 넘게 덮지 않는다. 정지에서는 절반쯤', () => {
    const strongest = tintAlpha(10); // 시간 비율이 아주 큰 곳
    expect(strongest * TINT_STRENGTH.play).toBeLessThan(0.2);
    expect(strongest * TINT_STRENGTH.paused).toBeGreaterThan(0.45);
    expect(strongest * TINT_STRENGTH.paused).toBeLessThan(0.62); // 그 위의 물체가 묻히지 않는다
  });

  it('strengthAt: e = 0 이면 평상시 값, 1 이면 정지 값, 그 사이는 곧게 잇는다. 범위 밖은 끝값', () => {
    for (const s of [GRID_STRENGTH, TINT_STRENGTH, LINE_STRENGTH]) {
      expect(strengthAt(s, 0)).toBe(s.play);
      expect(strengthAt(s, 1)).toBeCloseTo(s.paused, 12);
      expect(strengthAt(s, 0.5)).toBeCloseTo((s.play + s.paused) / 2, 12);
      expect(strengthAt(s, -3)).toBe(s.play);
      expect(strengthAt(s, 7)).toBeCloseTo(s.paused, 12);
      let prev = -1;
      for (let e = 0; e <= 1.0001; e += 0.05) {
        const v = strengthAt(s, e);
        expect(v).toBeGreaterThan(prev);
        prev = v;
      }
    }
  });
});

describe('전환: 정지로 들어갈 때와 나올 때 부드럽게', () => {
  it('0.2~0.3초에 걸쳐 넘어간다', () => {
    expect(EMPHASIS_FADE).toBeGreaterThanOrEqual(0.2);
    expect(EMPHASIS_FADE).toBeLessThanOrEqual(0.3);
  });

  it('정지로 들어가면 60프레임/초에서 열댓 프레임에 걸쳐 조금씩 진해지고, 다 진해지면 그대로 있다', () => {
    let e = 0, frames = 0, biggest = 0;
    while (e < 1 && frames < 1000) {
      const next = stepEmphasis(e, true, 1 / 60);
      expect(next).toBeGreaterThan(e);
      biggest = Math.max(biggest, next - e);
      e = next;
      frames++;
    }
    expect(Math.abs(frames - EMPHASIS_FADE * 60)).toBeLessThanOrEqual(1); // (부동소수점 끝수로 한 프레임 차이는 난다)
    expect(biggest).toBeLessThan(0.1); // 뚝 끊겨 바뀌지 않는다
    expect(stepEmphasis(1, true, 1)).toBe(1);
    // 그 동안 격자의 진하기도 조금씩
    expect(strengthAt(GRID_STRENGTH, biggest) - GRID_STRENGTH.play).toBeLessThan((GRID_STRENGTH.paused - GRID_STRENGTH.play) * 0.1);
  });

  it('정지에서 나오면 같은 빠르기로 옅어진다. 도중에 다시 정지하면 그 자리에서 되돌아간다 (튀지 않는다)', () => {
    let e = 1, frames = 0;
    while (e > 0 && frames < 1000) {
      e = stepEmphasis(e, false, 1 / 60);
      frames++;
    }
    expect(Math.abs(frames - EMPHASIS_FADE * 60)).toBeLessThanOrEqual(1); // (부동소수점 끝수로 한 프레임 차이는 난다)
    expect(stepEmphasis(0, false, 1)).toBe(0);
    let mid = 0;
    for (let k = 0; k < 6; k++) mid = stepEmphasis(mid, true, 1 / 60);
    const back = stepEmphasis(mid, false, 1 / 60);
    expect(mid - back).toBeCloseTo(1 / 60 / EMPHASIS_FADE, 12);
    expect(stepEmphasis(back, true, 1 / 60)).toBeCloseTo(mid, 12);
  });

  it('프레임이 길어도(느린 기계, 탭 전환) 범위를 넘지 않고, 시간이 거꾸로 가도 움직이지 않는다', () => {
    expect(stepEmphasis(0.3, true, 5)).toBe(1);
    expect(stepEmphasis(0.3, false, 5)).toBe(0);
    expect(stepEmphasis(0.3, true, -1)).toBe(0.3);
    expect(stepEmphasis(0.3, true, 0)).toBe(0.3);
  });
});

describe('렌더러에서', () => {
  const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const draw = src.slice(src.indexOf('  draw(state'), src.indexOf('private drawStars'));

  it('격자·색조·등고선의 진하기는 모두 같은 강조 정도 e 에서 나온다. 정지 판정은 기존의 view.paused', () => {
    expect(draw).toMatch(/this\.emphasis = stepEmphasis\(this\.emphasis, view\.paused, /);
    expect(draw).toMatch(/this\.drawGrid\(cam, strengthAt\(GRID_STRENGTH, e\)\)/);
    expect(draw).toMatch(/this\.drawTimeTint\(state, cam, strengthAt\(TINT_STRENGTH, e\)\)/);
    expect(draw.match(/strengthAt\(LINE_STRENGTH, e\)/g)!.length).toBe(2);
    // 예전의 고정 값은 남아 있지 않다
    for (const name of ['GRID_ALPHA', 'TIME_LINE', 'TIME_SOFT']) expect(src).not.toContain(name);
  });

  it('전환은 실제 시간으로 잰다 (정지 중에는 게임의 시간이 흐르지 않는다). 레벨을 시작하면 평상시 상태에서 시작한다', () => {
    expect(draw).toMatch(/performance\.now\(\)/);
    const start = src.slice(src.indexOf('this.introAt = performance.now();'), src.indexOf('this.introAt = performance.now();') + 120);
    expect(start).toMatch(/this\.emphasis = 0;/);
  });

  it('형태는 그대로: 등고선은 평상시에는 흐르는 점선, 정지에서는 실선. 값 라벨·남은 시간·경로는 정지에서만', () => {
    expect(draw).toMatch(/if \(view\.paused\) this\.strokeContours\([^;]*, null, /);
    expect(draw).toMatch(/else this\.strokeContours\([^;]*, \[3, 4\], /);
    const labels = draw.slice(draw.lastIndexOf('if (view.paused) {'));
    for (const name of ['this.drawTimers(', 'this.labelContours(', 'this.drawMouseInfo(', 'this.drawPauseFrame(']) expect(labels).toContain(name);
    expect(draw).toMatch(/if \(view\.paused\) this\.drawPatrolPaths\(/);
  });
});

describe('배경은 장의 뒤에 있다: 격자선은 천체 위에서도 묻히지 않는다', () => {
  const line = luma(143, 240, 180), base = luma(6, 8, 18);
  /** 밝기 under 위에 알파 a 로 그은 선이 바탕보다 얼마나 밝은가 (비율) */
  const contrast = (a: number, under: number) => (a * (line - under)) / (under + 24);

  it('빈 우주 위에서는 정해진 알파 그대로', () => {
    for (const a of [GRID_STRENGTH.play, GRID_STRENGTH.paused]) expect(alphaOver(a, line, base, base)).toBe(a);
  });
  it('평상시: 하늘에서 가장 밝은 도트 위에서도 빈 우주 위와 같은 비율로 보인다', () => {
    const a = GRID_STRENGTH.play, want = contrast(a, base);
    for (let under = base; under <= SKY_LUMA_MAX; under += 4) expect(contrast(alphaOver(a, line, base, under), under)).toBeCloseTo(want, 6);
    // 예전처럼 같은 알파로 그으면 절반도 안 되게 묻힌다
    expect(contrast(a, SKY_LUMA_MAX)).toBeLessThan(want / 2);
  });
  it('밝은 곳일수록 진해지기만 하고, 상한을 넘지 않는다', () => {
    for (const a of [GRID_STRENGTH.play, GRID_STRENGTH.paused]) {
      let prev = 0;
      for (let under = 0; under <= 255; under += 5) {
        const v = alphaOver(a, line, base, under);
        expect(v).toBeGreaterThanOrEqual(prev);
        expect(v).toBeLessThanOrEqual(OVER_MAX);
        prev = v;
      }
    }
  });
  it('하늘의 어떤 도트도 밝기 한도를 넘지 않는다 (항성의 중심, 별 포함)', () => {
    for (const L of LAYER_DEFS) expect(luma(...layerColor(L, 255, 255, 255))).toBeLessThanOrEqual(SKY_LUMA_MAX + 1);
  });
});
