// 개발용: 한 레벨의 모든 계획(정답/오답/probe)을 실행해 결과를 출력한다.  npx tsx scripts/probe.ts 15
import { LEVELS } from '../src/levels/levels';
import { runPlan } from './autopilot';
import { PLANS } from './plans';

const id = Number(process.argv[2]);
const lv = LEVELS.find((l) => l.id === id)!;
for (const p of PLANS.filter((p) => p.level === id)) {
  const r = runPlan(lv, p.actions);
  const fruits = r.state.fruits.map((f) => `${f.stage}${f.eatenRatio !== undefined ? ` ${(f.eatenRatio * 100).toFixed(0)}%` : ''}`).join(', ');
  console.log(`${p.kind.padEnd(5)} ${p.name}: ${r.state.status}${r.state.failReason ? `(${r.state.failReason})` : ''} ${(r.steps / 60).toFixed(1)}s  [${fruits}]  ${r.log.join(' | ')}\n      ${r.rle}`);
}
