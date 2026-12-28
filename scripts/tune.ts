// 개발용: 레벨별 후보 경로를 돌려 결과를 출력한다.  npx tsx scripts/tune.ts [레벨번호]
import { LEVELS } from '../src/levels/levels';
import { PLANS } from './plans';
import { runPlan } from './autopilot';

const only = process.argv[2] ? Number(process.argv[2]) : null;
for (const p of PLANS) {
  if (only !== null && p.level !== only) continue;
  const lv = LEVELS.find((l) => l.id === p.level);
  if (!lv) continue;
  const r = runPlan(lv, p.actions);
  const fr = r.state.fruits.map((f) => `${f.stage}${f.eatenRatio !== undefined ? '(' + (f.eatenRatio * 100).toFixed(0) + '%)' : f.stage === 'apple' ? '(' + f.fresh.toFixed(2) + ')' : ''}`).join(',');
  console.log(
    `L${p.level} ${p.kind.padEnd(5)} ${p.name.padEnd(22)} -> ${r.state.status.padEnd(7)} ${(r.state.failReason ?? '').padEnd(7)} t=${(r.steps / 60).toFixed(2)}s  fruits=${fr}  hero=${r.state.hero.x.toFixed(2)},${r.state.hero.y.toFixed(2)} ${r.log.join(';')}`,
  );
}
