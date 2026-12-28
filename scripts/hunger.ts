// 개발용: 레벨별 정답에서 "먹지 않고 버텨야 하는 가장 긴 시간"과 분해 여유를 출력한다.  npx tsx scripts/hunger.ts
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS } from '../src/levels/solutions';
import { HUNGER_TIME } from '../src/sim/constants';
import { createState, step } from '../src/sim/sim';

for (const lv of LEVELS) {
  const rle = SOLUTIONS[lv.id];
  if (!rle) continue;
  // 분해를 끄고 돌려 먹는 시각만 잰다
  const free = createState({ ...lv, hunger: { ...lv.hunger, time: Infinity } });
  const eats: number[] = [];
  let eaten = 0;
  for (const i of decodeInputs(rle)) {
    step(free, i);
    const n = free.fruits.filter((f) => f.stage === 'eaten').length;
    if (n > eaten) eats.push(free.time);
    eaten = n;
  }
  const gaps = eats.map((t, k) => t - (k ? eats[k - 1] : 0));
  // 실제 설정으로 돌려 몸의 최저값을 잰다
  const s = createState(lv);
  let minBody = 1;
  for (const i of decodeInputs(rle)) {
    if (s.status !== 'playing') break;
    step(s, i);
    if (s.status === 'playing') minBody = Math.min(minBody, s.hero.body);
  }
  const time = lv.hunger?.time ?? HUNGER_TIME;
  console.log(
    `L${String(lv.id).padEnd(2)} ${lv.name.padEnd(8)} 먹는 시각 ${eats.map((t) => t.toFixed(1)).join(', ').padEnd(12)} 최대 간격 ${Math.max(...gaps).toFixed(1).padStart(5)}s  분해 ${String(time).padStart(4)}s (여유 ${(time / Math.max(...gaps)).toFixed(2)}배)  → ${s.status}${s.failReason ? `(${s.failReason})` : ''} 몸 최저 ${(minBody * 100).toFixed(0)}%`,
  );
}
