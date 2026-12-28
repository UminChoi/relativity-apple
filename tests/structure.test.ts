// 기술 사양의 구조 요구: 시뮬레이션은 DOM과 시계에 의존하지 않는 순수 로직이고, 런타임 의존성이 없다.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs, encodeInputs } from '../src/levels/replay';
import { SOLUTIONS } from '../src/levels/solutions';
import { MIN_FALLOFF, S_MAX, S_MIN, T_MAX, T_MIN } from '../src/sim/constants';
import * as sim from '../src/sim';
import { cloneState } from '../src/sim/sim';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('구조', () => {
  it('src/sim 과 src/levels 는 DOM·시계·난수·다른 폴더에 의존하지 않는다', () => {
    for (const dir of ['sim', 'levels']) {
      for (const f of readdirSync(new URL(`../src/${dir}/`, import.meta.url))) {
        const src = stripComments(read(`../src/${dir}/${f}`));
        expect(src, f).not.toMatch(/\b(document|window|navigator|localStorage|performance|requestAnimationFrame|setTimeout|setInterval|Date|AudioContext)\b/);
        expect(src, f).not.toMatch(/Math\.random/);
        for (const m of src.matchAll(/from\s+'([^']+)'/g)) expect(m[1], f).toMatch(dir === 'sim' ? /^\.\// : /^\.\.?\/(sim\/)?[a-z]+$/);
      }
    }
  });

  it('런타임 의존성이 없다', () => {
    const pkg = JSON.parse(read('../package.json'));
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
    for (const k of ['dev', 'test', 'build']) expect(pkg.scripts[k]).toBeTruthy();
  });

  it('시뮬레이션 API: createState, step, timeAt, spaceAt 이 있고 상수 범위가 기획서와 같다', () => {
    for (const k of ['createState', 'step', 'timeAt', 'spaceAt'] as const) expect(typeof sim[k]).toBe('function');
    expect([T_MIN, T_MAX, S_MIN, S_MAX, MIN_FALLOFF, sim.DT]).toEqual([0.25, 4, 0.5, 2, 2, 1 / 60]);
    expect(sim.HERO_BASE_SIZE).toBe(0.8);
    expect(sim.HERO_SPEED).toBe(5);
  });

  it('timeAt, spaceAt 은 상태를 바꾸지 않는다', () => {
    for (const level of LEVELS) {
      const s = sim.createState(level);
      const before = JSON.stringify(s);
      for (let x = 0; x < s.width; x += 1.7) for (let y = 0; y < s.height; y += 1.3) {
        sim.timeAt(s, x, y);
        sim.spaceAt(s, x, y);
      }
      expect(JSON.stringify(s)).toBe(before);
    }
  });

  it('모든 레벨: 같은 입력열은 항상 같은 결과를 내고, 도중에 복사한 상태에서 이어도 같다', () => {
    for (const level of LEVELS) {
      const inputs = decodeInputs(SOLUTIONS[level.id]);
      const a = sim.createState(level), b = sim.createState(level);
      let fork = null as ReturnType<typeof cloneState> | null;
      inputs.forEach((inp, i) => {
        if (i === Math.floor(inputs.length / 2)) fork = cloneState(a);
        sim.step(a, inp);
        sim.step(b, inp);
      });
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      inputs.slice(Math.floor(inputs.length / 2)).forEach((inp) => sim.step(fork!, inp));
      expect(JSON.stringify(fork)).toBe(JSON.stringify(a));
    }
  });

  it('입력은 방향 {dx, dy}(-1, 0, 1)와 대시 여부뿐이고 입력열 표기는 왕복 변환된다', () => {
    for (const level of LEVELS) {
      const inputs = decodeInputs(SOLUTIONS[level.id]);
      for (const i of inputs) {
        expect(Object.keys(i).filter((k) => k !== 'dash').sort()).toEqual(['dx', 'dy']);
        if ('dash' in i) expect(i.dash).toBe(true);
        expect([-1, 0, 1]).toContain(i.dx);
        expect([-1, 0, 1]).toContain(i.dy);
      }
      expect(encodeInputs(inputs)).toBe(SOLUTIONS[level.id]);
    }
  });
});
