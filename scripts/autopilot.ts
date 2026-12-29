// 개발용: 경유점 계획을 시뮬레이션으로 실행해 입력열을 만든다.
// 실행 결과 입력열은 src/levels/solutions.ts 에 저장되고, 테스트는 저장된 입력열만 쓴다.
import { createState, step } from '../src/sim/sim';
import { DT, HERO_INERTIA, HERO_SPEED } from '../src/sim/constants';
import { spaceAt } from '../src/sim/field';
import type { Input, Level, State } from '../src/sim/types';
import { encodeInputs } from '../src/levels/replay';

export type Action =
  | { to: [number, number]; tol?: number }
  | { wait: number } // 스텝 수
  | { dash: [number, number] } // 이 방향으로 대시 키를 누르는 한 스텝
  | { until: (s: State) => boolean; max?: number }
  | { hold: Input; steps: number }
  | { hold: Input; until: (s: State) => boolean; max?: number };

export interface RunResult {
  rle: string;
  state: State;
  steps: number;
  log: string[];
}

export function runPlan(level: Level, plan: Action[], opts: { stopOnEnd?: boolean } = {}): RunResult {
  const s = createState(level);
  const inputs: Input[] = [];
  const log: string[] = [];
  const doStep = (i: Input) => {
    inputs.push(i);
    step(s, i);
  };
  outer: for (const a of plan) {
    if (s.status !== 'playing') break;
    if ('to' in a) {
      const tol = a.tol ?? 0.04;
      let stuck = 0;
      let last = [s.hero.x, s.hero.y];
      for (let k = 0; k < 4000; k++) {
        if (s.status !== 'playing') break outer;
        // 지금 손을 떼면 미끄러져 멈출 자리를 기준으로 맞춘다
        const glide = HERO_INERTIA / spaceAt(s, s.hero.x, s.hero.y);
        const ex = a.to[0] - s.hero.x - s.hero.vx * glide, ey = a.to[1] - s.hero.y - s.hero.vy * glide;
        // 한 스텝 이동 거리의 절반보다 가까우면 도착으로 본다 (커졌을 때 왔다 갔다 하지 않도록)
        const t = Math.max(tol, (0.5 * HERO_SPEED * DT) / spaceAt(s, s.hero.x, s.hero.y));
        if (Math.abs(ex) <= t && Math.abs(ey) <= t) break;
        doStep({ dx: Math.abs(ex) > t ? Math.sign(ex) : 0, dy: Math.abs(ey) > t ? Math.sign(ey) : 0 });
        const moved = Math.hypot(s.hero.x - last[0], s.hero.y - last[1]);
        last = [s.hero.x, s.hero.y];
        if (moved < 1e-4) {
          if (++stuck > 30) {
            log.push(`stuck going to ${a.to} at ${s.hero.x.toFixed(2)},${s.hero.y.toFixed(2)}`);
            break;
          }
        } else stuck = 0;
      }
    } else if ('dash' in a) {
      doStep({ dx: a.dash[0], dy: a.dash[1], dash: true });
    } else if ('wait' in a) {
      for (let k = 0; k < a.wait && s.status === 'playing'; k++) doStep({ dx: 0, dy: 0 });
    } else if ('until' in a && !('hold' in a)) {
      const max = a.max ?? 3000;
      for (let k = 0; k < max && s.status === 'playing' && !a.until(s); k++) doStep({ dx: 0, dy: 0 });
    } else if ('hold' in a && 'until' in a) {
      const max = a.max ?? 3000;
      for (let k = 0; k < max && s.status === 'playing' && !a.until(s); k++) doStep(a.hold);
    } else {
      for (let k = 0; k < a.steps && s.status === 'playing'; k++) doStep(a.hold);
    }
  }
  // 이후 상태가 결정될 때까지 대기 (오답 경로 확인용)
  if (opts.stopOnEnd !== false) {
    for (let k = 0; k < 3000 && s.status === 'playing'; k++) doStep({ dx: 0, dy: 0 });
  }
  return { rle: encodeInputs(inputs), state: s, steps: inputs.length, log };
}
