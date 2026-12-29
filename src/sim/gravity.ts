// 중력: 질량체가 주위의 것을 끌어당긴다.
// 가속이 쌓이는 방식이 아니라 강물처럼 그 자리의 세기로 떠민다: 끌리는 속도는 위치만으로 정해지고, 관성이 없다.
// 그래서 "걸어서 벗어날 수 있는 곳 / 대시로 벗어날 수 있는 곳 / 벗어날 수 없는 곳"이 질량체 둘레의 원으로 딱 갈린다.
// 속력은 고유 길이로 잰 값이라 (걷는 속력과 같은 단위) 좌표로는 밀도 S 로 나눈다.
import { DASH_BOOST, DASH_TIME, DT, HERO_SPEED, MASS_RANK } from './constants';
import { massInfluence, massWeight } from './field';
import type { Mass, MassDef } from './types';

/** (x, y) 에서 끌려가는 고유 속도 (타일/초) */
export function gravityAt(state: { masses: readonly Mass[] }, x: number, y: number): [number, number] {
  let gx = 0, gy = 0;
  for (const m of state.masses) {
    const dx = m.x - x, dy = m.y - y, d = Math.hypot(dx, dy);
    const w = massInfluence(m, x, y);
    if (w <= 0 || d < 1e-9) continue;
    gx += (m.def.pull * w * dx) / d;
    gy += (m.def.pull * w * dy) / d;
  }
  return [gx, gy];
}

/** o 가 m 을 끌어당기는가: 무겁거나 같은 것만. 가벼운 것은 무거운 것을 움직이지 못한다 */
export const attracts = (o: Mass, m: Mass): boolean => o !== m && MASS_RANK[o.def.kind] >= MASS_RANK[m.def.kind];

/** 대시가 유지되는 스텝 수 */
export const DASH_STEPS = Math.round(DASH_TIME / DT);

/** 대시로 더해지는 고유 속력: 남은 스텝이 left 일 때. 처음에 DASH_BOOST × HERO_SPEED, 끝에서 0 (제곱으로 감속) */
export function dashSpeed(left: number): number {
  const k = Math.max(0, left) / DASH_STEPS;
  return DASH_BOOST * HERO_SPEED * k * k;
}

/** 걸어서 벗어날 수 있는 가장 안쪽 거리 (중심에서, 타일). 표면에서도 걸어서 벗어날 수 있으면 null */
export function walkLimit(def: MassDef): number | null {
  return def.pull <= HERO_SPEED ? null : def.radius + def.reach * (1 - Math.sqrt(HERO_SPEED / def.pull));
}

/** 중심에서 d 떨어진 곳에서 바깥으로 대시하며 걸으면 걸어서 벗어날 수 있는 곳까지 나가는가 (질량체가 하나일 때) */
function dashEscapes(def: MassDef, d: number, walk: number): boolean {
  for (let left = DASH_STEPS; left > 0; left--) {
    const w = massWeight(def, d);
    d += ((HERO_SPEED + dashSpeed(left) - def.pull * w) / Math.pow(def.dense, w)) * DT;
    if (d >= walk) return true;
    if (d <= def.radius) return false;
  }
  return false;
}

const dashCache = new WeakMap<MassDef, number | null>();
/** 대시로 벗어날 수 있는 가장 안쪽 거리 (중심에서, 타일). 표면에서도 대시로 벗어날 수 있으면 null */
export function dashLimit(def: MassDef): number | null {
  const hit = dashCache.get(def);
  if (hit !== undefined) return hit;
  const walk = walkLimit(def);
  let out: number | null = null;
  if (walk !== null && !dashEscapes(def, def.radius + 1e-6, walk)) {
    let lo = def.radius, hi = walk;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (dashEscapes(def, mid, walk)) hi = mid;
      else lo = mid;
    }
    out = hi;
  }
  dashCache.set(def, out);
  return out;
}
