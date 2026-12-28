// 공간 밀도의 시각화 (점의 농도): 실제 밀도 값만으로 정해지고, 선·격자·변형은 쓰지 않는다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { DENSITY_INSET, DENSITY_STEP, densityCoverage, densityDot, densityLevel } from '../src/render/density';
import { spaceLog2At } from '../src/sim/field';
import { lengthScale, metricAt } from '../src/sim/metric';
import { createState } from '../src/sim/sim';

const src = readFileSync(new URL('../src/render/renderer.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('밀도 → 점의 농도', () => {
  it('평탄한 곳(S = 1)은 0, ×2 는 16픽셀 가운데 4개(25%), ×4 는 8개(50%)', () => {
    expect(densityLevel(0)).toBe(0);
    expect(densityCoverage(0)).toBe(0);
    expect(densityLevel(1)).toBe(4);
    expect(densityCoverage(1)).toBe(0.25);
    expect(densityLevel(2)).toBe(8);
    expect(densityCoverage(2)).toBe(0.5);
  });

  it('농도는 |log2 S| / 4 를 0.25 단위로 끊은 값이다: 실제 값보다 크게 보이게 하지 않는다', () => {
    for (let l = -2; l <= 2; l += 0.01) {
      const exact = Math.abs(l) / 4;
      expect(densityCoverage(l)).toBeLessThanOrEqual(exact + DENSITY_INSET / 4 + 1e-12);
      expect(densityCoverage(l)).toBeGreaterThan(exact - DENSITY_STEP / 4 - 1e-12);
    }
  });

  it('같은 배율은 같은 농도(×2 와 ×½), 부호로 밝은 점·어두운 점을 가른다', () => {
    for (const l of [0.25, 0.5, 0.77, 1, 1.85]) {
      expect(densityLevel(-l)).toBe(-densityLevel(l));
      expect(densityCoverage(-l)).toBe(densityCoverage(l));
    }
    expect(densityLevel(1)).toBeGreaterThan(0);
    expect(densityLevel(-1)).toBeLessThan(0);
  });

  it('밀도가 높을수록 진해진다 (단조), 16을 넘지 않는다', () => {
    let prev = 0;
    for (let l = 0; l <= 6; l += 0.01) {
      const n = densityLevel(l);
      expect(n).toBeGreaterThanOrEqual(prev);
      expect(n).toBeLessThanOrEqual(16);
      prev = n;
    }
    expect(densityLevel(100)).toBe(16);
  });

  it('원천 중심의 평탄한 값은 계산 오차가 있어도 같은 단계다 (깜빡이지 않는다)', () => {
    for (const k of [1, 2, 3, 4]) for (const e of [-1e-9, 0, 1e-9]) expect(densityLevel(k * 0.25 + e)).toBe(k);
  });

  it('찍히는 픽셀 수: 4×4 칸마다 정확히 |단계| 개, 단계가 오르면 찍힌 점은 그대로 남고 늘어나기만 한다', () => {
    for (let n = 0; n <= 16; n++) {
      let lit = 0;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        if (densityDot(n, x, y)) lit++;
        if (n > 0 && densityDot(n - 1, x, y)) expect(densityDot(n, x, y)).toBe(true);
        expect(densityDot(-n, x, y)).toBe(densityDot(n, x, y));
        expect(densityDot(n, x + 4, y + 8)).toBe(densityDot(n, x, y));
      }
      expect(lit).toBe(n);
    }
  });
});

describe('레벨의 실제 밀도와의 대응', () => {
  it('값은 계량에서 온다: log2 S = log2 (det g)^(1/4)', () => {
    const s = createState(LEVELS.find((l) => l.id === 15)!);
    for (const [x, y] of [[5, 5], [15, 10], [18, 10], [19.2, 10]]) {
      expect(spaceLog2At(s, x, y)).toBeCloseTo(Math.log2(lengthScale(metricAt(s, x, y))), 9);
    }
  });

  it('레벨 6 (중심 ×2): 중심은 4/16, 멀리는 0, 그 사이는 가까울수록 진하다', () => {
    const s = createState(LEVELS.find((l) => l.id === 6)!);
    const at = (x: number, y: number) => densityLevel(spaceLog2At(s, x, y));
    expect(at(10.5, 7.5)).toBe(4);
    expect(at(2.5, 2.5)).toBe(0);
    let prev = 0;
    for (let x = 4; x <= 10.5; x += 0.1) {
      expect(at(x, 7.5)).toBeGreaterThanOrEqual(prev);
      prev = at(x, 7.5);
    }
  });

  it('레벨 12: 위쪽 길(×2)은 밝은 점 4/16, 아래쪽 길(×½)은 어두운 점 4/16', () => {
    const s = createState(LEVELS.find((l) => l.id === 12)!);
    expect(densityLevel(spaceLog2At(s, 20, 2))).toBe(4);
    expect(densityLevel(spaceLog2At(s, 20, 9))).toBe(-4);
    expect(densityLevel(spaceLog2At(s, 20, 5.5))).toBe(0);
  });

  it('레벨 15 (블랙홀): 지평선으로 갈수록 진해지고, 상한(S = 3.61)에서 7/16. 멀리는 0', () => {
    const s = createState(LEVELS.find((l) => l.id === 15)!);
    const at = (rho: number) => densityLevel(spaceLog2At(s, 21 - rho, 10));
    expect(at(18)).toBe(0);
    expect(at(1.7)).toBe(7);
    let prev = 16;
    for (let rho = 1.7; rho <= 12; rho += 0.1) {
      expect(at(rho)).toBeLessThanOrEqual(prev);
      prev = at(rho);
    }
  });

  it('공간장이 없는 레벨(1~5, 8~11, 16, 17)은 어디에도 점이 없다', () => {
    for (const id of [1, 2, 3, 4, 5, 8, 9, 10, 11, 16, 17]) {
      const s = createState(LEVELS.find((l) => l.id === id)!);
      for (let y = 0.5; y < s.height; y += 1) for (let x = 0.5; x < s.width; x += 1) expect(densityLevel(spaceLog2At(s, x, y))).toBe(0);
    }
  });
});

describe('렌더러', () => {
  it('공간장은 점 농도로만 그린다: 휘어진 격자·촘촘한 보조선·밀도 등고선 긋기가 없다', () => {
    expect(src).toMatch(/drawDensity\(/);
    expect(src).toMatch(/densityLevel\(spaceLog2At\(/);
    expect(src).not.toMatch(/drawWarp|warpOffset|lineAlpha|lineOrder/);
    // 밀도 등고선(sCont)은 정지 중 값을 적을 자리를 찾는 데만 쓰고 선으로 긋지 않는다
    expect(src).not.toMatch(/strokeContours\(cam, sCont/);
    expect(src).toMatch(/labelContours\(cam, sCont/);
  });

  it('겹치는 순서: 시간장(색조 → 등고선)이 먼저, 공간장(점)이 그 위', () => {
    const draw = src.slice(src.indexOf('draw(state: State, view: ViewOpts)'));
    const ground = draw.indexOf('this.drawGround('), tLine = draw.indexOf('this.strokeContours(cam, tCont'), dens = draw.indexOf('this.drawDensity('), hero = draw.indexOf('this.drawHero(');
    expect(ground).toBeGreaterThan(0);
    expect(tLine).toBeGreaterThan(ground);
    expect(dens).toBeGreaterThan(tLine);
    expect(hero).toBeGreaterThan(dens);
    // 시간 등고선을 긋는 곳은 모두 공간장보다 앞이다 (정지 중의 실선 포함)
    expect(draw.lastIndexOf('this.strokeContours(cam, tCont')).toBeLessThan(dens);
    // 정지 중의 값 표시는 그대로 맨 위에 있다
    expect(draw.indexOf('this.labelContours(cam, tCont')).toBeGreaterThan(hero);
    expect(draw.indexOf('this.drawMouseInfo(')).toBeGreaterThan(hero);
  });
});
