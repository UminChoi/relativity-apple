// 레벨 설계 기준: 정답 판단이면 여유 있게 성공하고, 틀린 판단이면 아무리 잘 조작해도 실패한다.
// 저장된 입력열 하나가 아니라, 격자 최단경로로 구한 "그 판단 안에서의 최선"으로 확인한다 (scripts/optimal.ts).
import { describe, expect, it } from 'vitest';
import { bestRoute } from '../scripts/optimal';
import { LEVELS } from '../src/levels/levels';
import { timeAt } from '../src/sim/field';
import { createState } from '../src/sim/sim';
import type { EntityDef } from '../src/sim/types';

const L = (n: number) => LEVELS.find((l) => l.id === n)!;
const ent = <K extends EntityDef['type']>(n: number, type: K, i = 0) => L(n).entities.filter((e) => e.type === type)[i] as Extract<EntityDef, { type: K }>;

describe('레벨 수치: 판단으로 갈린다', () => {
  it('레벨 2: 직선 통로만으로는 최선으로 가도 썩고, 깊이 들어가면 30% 이상 남길 수 있다', () => {
    const s = createState(L(2)), a = ent(2, 'apple'), p = ent(2, 'player');
    const T = timeAt(s, a.x, a.y);
    const direct = bestRoute(s, [p.x, p.y], [a.x, a.y], T, (_x, y) => y <= 2.5);
    const shallow = bestRoute(s, [p.x, p.y], [a.x, a.y], T, (_x, y) => y <= 3.5);
    const best = bestRoute(s, [p.x, p.y], [a.x, a.y], T);
    expect(direct.cost).toBeGreaterThan(a.R * 1.05);
    expect(shallow.cost).toBeGreaterThan(a.R);
    expect(best.cost).toBeLessThan(a.R * 0.7);
  });

  it('레벨 3: 가운데 줄 근처(1타일 이내)로는 최선으로 가도 썩고, 가장자리로 돌면 28% 이상 남길 수 있다', () => {
    const s = createState(L(3)), a = ent(3, 'apple'), p = ent(3, 'player');
    const T = timeAt(s, a.x, a.y);
    const mid = bestRoute(s, [p.x, p.y], [a.x, a.y], T, (x, y) => x < 9 || x > 27 || Math.abs(y - 5.5) <= 1);
    const best = bestRoute(s, [p.x, p.y], [a.x, a.y], T);
    expect(mid.cost).toBeGreaterThan(a.R * 1.04);
    expect(best.cost).toBeLessThan(a.R * 0.72);
  });

  it('레벨 5: 위쪽 직선으로는 열린 동안 둘째 문에 닿지 못하고, 깊은 길은 20% 이상 여유가 있다', () => {
    const s = createState(L(5)), door = ent(5, 'door');
    for (const d of s.doors) d.isOpen = true;
    const straight = bestRoute(s, [3.625, 1.5], [35.5, 1.5], 1, (_x, y) => y <= 2, 0.9);
    const best = bestRoute(s, [3.625, 1.5], [35.5, 1.5], 1, () => true, 0.9);
    expect(straight.cost).toBeGreaterThan(door.open * 1.1);
    expect(best.cost).toBeLessThan(door.open * 0.8);
    // 다음 열림까지 기다리면 사과가 먼저 썩는다 (처음 열림 1.5초 + 한 주기)
    expect(1.5 + door.open + door.closed).toBeGreaterThan(ent(5, 'apple').R);
  });

  it('레벨 6: 틈을 지나는 최선의 길로 35% 이상 남는다', () => {
    const s = createState(L(6)), a = ent(6, 'apple'), p = ent(6, 'player');
    expect(bestRoute(s, [p.x, p.y], [a.x, a.y], 1).cost).toBeLessThan(a.R * 0.65);
  });

  it('레벨 8: 빠르게 켜 둔 채로는 최선으로 달려도 씨앗에 닿기 전에 썩고, 되돌리면 여유 있게 닿는다', () => {
    const seed = ent(8, 'seed'), toggle = ent(8, 'toggle');
    const from: [number, number] = [toggle.x + 0.5, toggle.y + 0.5];
    const on = createState(L(8));
    on.timeSrc[0].cur = on.timeSrc[0].from = on.timeSrc[0].to = Math.log2(toggle.targets[0].value);
    const left = bestRoute(on, from, [seed.x, seed.y], timeAt(on, seed.x, seed.y));
    // 토글을 밟은 순간부터 씨앗 시계가 G + R 넘게 흐른다 → 언제 출발해도, 옆에서 기다리려 해도 늦는다
    expect(left.cost).toBeGreaterThan((seed.G + seed.R) * 1.15);
    const off = createState(L(8));
    const back = bestRoute(off, from, [seed.x, seed.y], timeAt(off, seed.x, seed.y));
    expect(back.cost).toBeLessThan(seed.R * 0.4);
  });

  it('레벨 9: 가까운 사과부터 먹으면 최선으로 달려도 먼 사과가 썩고, 먼 사과부터면 둘 다 30% 이상 남는다', () => {
    const s = createState(L(9)), p = ent(9, 'player'), near = ent(9, 'apple', 0), far = ent(9, 'apple', 1);
    const Tfar = timeAt(s, far.x, far.y), Tnear = timeAt(s, near.x, near.y);
    // 가까운 것부터: 먼 사과의 시계로 잰 최소 비용 (출발→가까운 사과, 그 자리→먼 사과)
    const a = bestRoute(s, [p.x, p.y], [near.x, near.y], Tfar);
    const b = bestRoute(s, a.path[a.path.length - 1], [far.x, far.y], Tfar);
    expect(a.cost + b.cost).toBeGreaterThan(far.R * 1.2);
    // 먼 것부터: 먼 사과는 가는 동안, 가까운 사과는 왕복 내내 썩는다
    const c = bestRoute(s, [p.x, p.y], [far.x, far.y], Tfar);
    expect(c.cost).toBeLessThan(far.R * 0.7);
    const c2 = bestRoute(s, [p.x, p.y], [far.x, far.y], Tnear);
    const d = bestRoute(s, c2.path[c2.path.length - 1], [near.x, near.y], Tnear);
    expect(c2.cost + d.cost).toBeLessThan(near.R * 0.7);
  });

  it('레벨 10: 발판이 눌리지 않은 채로는 최선으로 달려도 썩는다', () => {
    const s = createState(L(10)), p = ent(10, 'player'), a = ent(10, 'apple');
    s.boxes.length = 0; // 상자를 건드리지 않고 지나간다고 본다
    expect(bestRoute(s, [p.x, p.y], [a.x, a.y], 1).cost).toBeGreaterThan(a.R * 1.05);
  });

  it('레벨 11: 상자 없이 왼쪽 사과를 먹고 오면 문이 닫혀 있고, 문 너머부터 가면 왼쪽 사과가 썩는다', () => {
    const s = createState(L(11)), p = ent(11, 'player'), left = ent(11, 'apple', 0), right = ent(11, 'apple', 1), door = ent(11, 'door');
    s.boxes.length = 0;
    const toLeft = bestRoute(s, [p.x, p.y], [left.x, left.y], 1);
    // 문에 몸이 걸치는 곳(문 왼쪽 변에서 0.4타일 이내)까지
    const back = bestRoute(s, toLeft.path[toLeft.path.length - 1], [door.x + 0.5, door.y + door.h / 2], 1, () => true, 0.9);
    expect(toLeft.cost + back.cost).toBeGreaterThan(door.open * 1.1);
    expect(door.open + door.closed).toBeGreaterThan(right.R);
    const toRight = bestRoute(s, [p.x, p.y], [right.x, right.y], 1);
    const toLeftAfter = bestRoute(s, toRight.path[toRight.path.length - 1], [left.x, left.y], 1);
    expect(toRight.cost + toLeftAfter.cost).toBeGreaterThan(left.R * 1.15);
  });

  it('레벨 12: 가운데 직선과 위쪽 길(위쪽 절반)로는 최선으로 가도 썩고, 아래쪽 길은 40% 이상 남길 수 있다', () => {
    const s = createState(L(12)), p = ent(12, 'player'), a = ent(12, 'apple');
    const upper = bestRoute(s, [p.x, p.y], [a.x, a.y], 1, (_x, y) => y <= 6.5);
    const best = bestRoute(s, [p.x, p.y], [a.x, a.y], 1);
    expect(upper.cost).toBeGreaterThan(a.R * 1.1);
    expect(best.cost).toBeLessThan(a.R * 0.6);
    expect(best.path.some(([, y]) => y > 8)).toBe(true);
  });

  it('레벨 13: 순찰 장애물이 다니는 구간에서 주인공은 벽에 붙으면 비켜 갈 만큼 작고, 평소 크기로는 자리가 없다', async () => {
    const { heroSizeAt } = await import('../src/sim/world');
    const { PATROL_SIZE, HERO_BASE_SIZE } = await import('../src/sim/constants');
    const s = createState(L(13)), patrol = ent(13, 'patrol');
    const corridor = 1.5; // 복도 높이
    const room = (corridor - PATROL_SIZE) / 2; // 장애물 옆에 남는 자리
    expect(HERO_BASE_SIZE).toBeGreaterThan(room);
    const [x0, x1] = [patrol.path[0][0], patrol.path[1][0]];
    for (let x = x0 - PATROL_SIZE / 2 - 0.3; x <= x1 + PATROL_SIZE / 2 + 0.3; x += 0.1) {
      expect(heroSizeAt(s, x, 3.2)).toBeLessThan(room);
      expect(heroSizeAt(s, x, 4.3)).toBeLessThan(room);
    }
  });
});
