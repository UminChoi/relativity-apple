// 개발용: 정답 계획을 실행하며 주기적으로 상태를 출력한다.  npx tsx scripts/trace.ts <레벨> [간격]
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { createState, step } from '../src/sim/sim';
import { spaceAt } from '../src/sim/field';
import { boxSizeAt, heroSizeAt } from '../src/sim/world';
import { PLANS } from './plans';
import { runPlan } from './autopilot';
const n = Number(process.argv[2]);
const every = Number(process.argv[3] ?? 15);
const lv = LEVELS.find((l) => l.id === n)!;
const plan = PLANS.find((p) => p.level === n && p.kind === 'good')!;
const r = runPlan(lv, plan.actions);
console.log(r.rle, r.log);
const s = createState(lv);
decodeInputs(r.rle).forEach((inp, i) => {
  step(s, inp);
  if (i % every === 0)
    console.log(
      i, `in=${inp.dx},${inp.dy}`, `hero=${s.hero.x.toFixed(2)},${s.hero.y.toFixed(2)} size=${heroSizeAt(s, s.hero.x, s.hero.y).toFixed(2)} S=${spaceAt(s, s.hero.x, s.hero.y).toFixed(2)}`,
      s.boxes.map((b) => `box=${b.x.toFixed(2)},${b.y.toFixed(2)} size=${boxSizeAt(s, b, b.x, b.y).toFixed(2)}`).join(' '),
      s.switches.map((w) => (w.on ? 'ON' : 'off')).join(','), s.status,
    );
});
