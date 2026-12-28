// 개발용: 현재 규칙으로 모든 레벨의 정답/오답 입력열을 실행한 결과를 tests/golden.ts 에 기록한다.
// 내부 계산을 바꾼 뒤에도 결과가 유지되는지 tests/golden.test.ts 가 이 기록과 비교한다.
//   npx tsx scripts/golden.ts            (의도적으로 규칙·레벨을 바꿨을 때만 다시 실행)
import { writeFileSync } from 'node:fs';
import { LEVELS } from '../src/levels/levels';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { runSummary as run } from '../tests/helpers';

const only = process.argv.slice(2).map(Number).filter(Boolean);
const levels = LEVELS.filter((l) => !only.length || only.includes(l.id));
const solutions = Object.fromEntries(levels.map((l) => [l.id, run(l, SOLUTIONS[l.id], 0)]));
const wrong = WRONG_PATHS.filter((w) => levels.some((l) => l.id === w.level)).map((w) => ({ level: w.level, name: w.name, ...run(LEVELS.find((l) => l.id === w.level)!, w.inputs, 3600) }));
const out = process.env.GOLDEN_OUT ?? '../tests/golden.ts';
writeFileSync(
  new URL(out, import.meta.url),
  `// 자동 생성 파일 (npx tsx scripts/golden.ts). 텐서 기반 계산으로 바꾸기 전 규칙으로 실행한 결과.\n` +
    `export const GOLDEN_SOLUTIONS = ${JSON.stringify(solutions, null, 1)} as const;\n\n` +
    `export const GOLDEN_WRONG = ${JSON.stringify(wrong, null, 1)} as const;\n`,
);
console.log(`levels ${levels.length}, wrong paths ${wrong.length}`);
