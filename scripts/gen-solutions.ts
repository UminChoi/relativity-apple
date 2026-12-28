// 개발용: scripts/plans.ts 의 정답/오답 계획을 실행해 src/levels/solutions.ts 를 다시 쓴다.
//   npm run gen
import { writeFileSync } from 'node:fs';
import { LEVELS } from '../src/levels/levels';
import { PLANS } from './plans';
import { runPlan } from './autopilot';

const good: Record<number, string> = {};
const wrong: { level: number; name: string; inputs: string }[] = [];
for (const p of PLANS) {
  if (p.kind === 'probe') continue;
  const lv = LEVELS.find((l) => l.id === p.level);
  if (!lv) continue;
  const r = runPlan(lv, p.actions);
  const ok = p.kind === 'good' ? r.state.status === 'won' : r.state.status === 'failed';
  console.log(`L${p.level} ${p.kind} ${p.name}: ${r.state.status} ${(r.steps / 60).toFixed(2)}s ${ok ? 'OK' : '!! UNEXPECTED'}`);
  if (!ok) process.exitCode = 1;
  if (p.kind === 'good') good[p.level] = r.rle;
  else wrong.push({ level: p.level, name: p.name, inputs: r.rle });
}

const fmt = (o: Record<number, string>) =>
  '{\n' + Object.entries(o).map(([k, v]) => `  ${k}: '${v}',`).join('\n') + '\n}';

writeFileSync(
  new URL('../src/levels/solutions.ts', import.meta.url),
  `// 자동 생성 파일 (npm run gen). 레벨별 정답/오답 입력열. 형식은 replay.ts 참고.\n\n` +
    `/** 레벨 번호 → 정답 입력열 */\nexport const SOLUTIONS: Record<number, string> = ${fmt(good)};\n\n` +
    `/** 의도된 틀린 경로 입력열 (실패해야 함) */\nexport const WRONG_PATHS: { level: number; name: string; inputs: string }[] = [\n${wrong.map((w) => `  { level: ${w.level}, name: '${w.name}', inputs: '${w.inputs}' },`).join('\n')}\n];\n`,
);
