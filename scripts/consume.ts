// 개발용: R을 크게 두고 각 계획에서 사과가 소비한 고유시간(=필요 R)을 출력
import { LEVELS } from '../src/levels/levels';
import { PLANS } from './plans';
import { runPlan } from './autopilot';
const only = process.argv[2] ? Number(process.argv[2]) : null;
for (const p of PLANS) {
  if (only !== null && p.level !== only) continue;
  const lv0 = LEVELS.find((l) => l.id === p.level)!;
  const lv = { ...lv0, entities: lv0.entities.map((e) => (e.type === 'apple' || e.type === 'seed' ? { ...e, R: 1000 } : e)) };
  const r = runPlan(lv, p.actions);
  const used = r.state.fruits.map((f) => (f.eatenRatio !== undefined ? (1000 * (1 - f.eatenRatio)).toFixed(2) : f.stage));
  const orig = lv0.entities.filter((e) => e.type === 'apple' || e.type === 'seed').map((e: any) => e.R);
  console.log(`L${p.level} ${p.kind.padEnd(5)} ${p.name.padEnd(22)} used=${used.join(',')} R=${orig.join(',')} ${r.state.status} t=${(r.steps/60).toFixed(2)}`);
}
