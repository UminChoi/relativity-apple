// 개발용: 레벨별 정답 여유와 오답 실패를 "최선의 조작" 기준으로 검증한다.  npx tsx scripts/verify.ts
import { LEVELS } from '../src/levels/levels';
import { timeAt } from '../src/sim/field';
import { bestRoute, pct, stateOf } from './optimal';

const L = (n: number) => LEVELS.find((l) => l.id === n)!;
const line = (name: string, cost: number, R: number, t?: number) =>
  console.log(`  ${name.padEnd(38)} 사과 소모 ${cost === Infinity ? '  -  ' : cost.toFixed(2).padStart(5)} / R ${R}  → 남는 신선도 ${pct(cost, R).padStart(5)} ${cost > R ? '(실패)' : ''}${t ? `  주인공 시간 ${t.toFixed(1)}s` : ''}`);

{
  const lv = L(2), s = stateOf(lv);
  const a = lv.entities.find((e) => e.type === 'apple') as { x: number; y: number; R: number };
  const p = lv.entities.find((e) => e.type === 'player') as { x: number; y: number };
  const T = timeAt(s, a.x, a.y);
  console.log('L2  (아래로 얼마나 깊이 들어가느냐)');
  for (const ymax of [2.5, 3.5, 4, 4.5, 5, 5.5, 6, 6.6]) {
    const r = bestRoute(s, [p.x, p.y], [a.x, a.y], T, (_x, y) => y <= ymax + 1e-9);
    line(`y ≤ ${ymax} 까지만 내려감`, r.cost, a.R, r.heroTime);
  }
}
{
  const lv = L(3), s = stateOf(lv);
  const a = lv.entities.find((e) => e.type === 'apple') as { x: number; y: number; R: number };
  const p = lv.entities.find((e) => e.type === 'player') as { x: number; y: number };
  const T = timeAt(s, a.x, a.y);
  console.log('L3  (가운데 줄에서 얼마나 멀리 도느냐. 가운데 구간 x 9~27 에서의 제한)');
  for (const d of [0, 1, 1.5, 2, 2.5, 3, 3.5, 4.1]) {
    const r = bestRoute(s, [p.x, p.y], [a.x, a.y], T, (x, y) => x < 9 || x > 27 || Math.abs(y - 5.5) <= d + 1e-9);
    line(`가운데에서 ${d}타일 이내로만`, r.cost, a.R, r.heroTime);
  }
  const free = bestRoute(s, [p.x, p.y], [a.x, a.y], T);
  line('제한 없음(최선)', free.cost, a.R, free.heroTime);
}
{
  const lv = L(5), s = stateOf(lv);
  // 두 문 모두 닫힌 채로는 길이 막히므로 열어 두고 잰다
  for (const d of s.doors) d.isOpen = true;
  const d0 = lv.entities.filter((e) => e.type === 'door')[0] as { open: number; closed: number };
  console.log(`L5  (첫 문 앞 3.6,1.5 에서 둘째 문에 몸이 걸칠 때까지 걸리는 문 시계 시간. 열림 ${d0.open}초 안이어야 통과)`);
  for (const ymax of [2, 3.5, 4, 4.5, 5, 5.5, 6.6]) {
    const r = bestRoute(s, [3.625, 1.5], [35.5, 1.5], 1, (_x, y) => y <= ymax + 1e-9, 0.9);
    console.log(`  y ≤ ${String(ymax).padEnd(4)} 문 시계 ${r.cost.toFixed(2)}초  ${r.cost < d0.open ? `통과 (여유 ${(100 * (1 - r.cost / d0.open)).toFixed(0)}%)` : `막힘 (${(100 * (r.cost / d0.open - 1)).toFixed(0)}% 모자람)`}  주인공 시간 ${r.heroTime.toFixed(1)}s`);
  }
}
{
  const lv = L(6), s = stateOf(lv);
  const a = lv.entities.find((e) => e.type === 'apple') as { x: number; y: number; R: number };
  const p = lv.entities.find((e) => e.type === 'player') as { x: number; y: number };
  console.log('L6');
  const r = bestRoute(s, [p.x, p.y], [a.x, a.y], 1);
  line('틈을 지나는 최선', r.cost, a.R, r.heroTime);
}
{
  const lv = L(8);
  const seed = lv.entities.find((e) => e.type === 'seed') as { x: number; y: number; G: number; R: number };
  console.log('L8  (토글 위 4.5,1.5 에서 씨앗까지 가는 동안 씨앗 시계가 얼마나 가는가)');
  const on = stateOf(lv);
  on.timeSrc[0].cur = on.timeSrc[0].from = on.timeSrc[0].to = 2; // ×4 로 켜 둔 채
  const r1 = bestRoute(on, [4.5, 1.5], [seed.x, seed.y], timeAt(on, seed.x, seed.y));
  console.log(`  켜 둔 채(×4) 바로 출발: 씨앗 시계 ${r1.cost.toFixed(1)}초 흐름. G+R = ${seed.G + seed.R}초 ${r1.cost > seed.G + seed.R ? `→ 도착 전에 썩음 (${(100 * (r1.cost / (seed.G + seed.R) - 1)).toFixed(0)}% 초과)` : '→ !! 씨앗 옆에서 기다렸다 먹을 수 있음'}  주인공 시간 ${r1.heroTime.toFixed(1)}s`);
  const off = stateOf(lv);
  const r0 = bestRoute(off, [4.5, 1.5], [seed.x, seed.y], timeAt(off, seed.x, seed.y));
  console.log(`  되돌린 뒤(×0.25) 출발: 씨앗 시계 ${r0.cost.toFixed(1)}초 흐름 (R = ${seed.R}초 중)  주인공 시간 ${r0.heroTime.toFixed(1)}s`);
}
