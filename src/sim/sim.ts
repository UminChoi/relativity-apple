// 시뮬레이션 본체: createState(level), step(state, input).
// DOM·시계에 의존하지 않는다. 같은 입력열은 항상 같은 결과를 낸다.
import { boundsOf, followsHero } from './stage';
import { CORNER_NUDGE, DASH_BOOST, DASH_COST, DEVOUR_TIME, DT, EPS, HERO_INERTIA, HERO_SPEED, HUNGER_RESTORE, HUNGER_TIME, MIN_FALLOFF, SHOVE_COS, SHOVE_DECEL, SHOVE_SPEED } from './constants';
import { makeSourceStates, massRadius } from './field';
import { DASH_STEPS, dashSpeed, attracts, gravityAt } from './gravity';
import { coordSize, coordTimeStep, coordVelocity, metricAt, properTimeAt } from './metric';
import type { Fruit, Input, Level, Mass, State } from './types';
import { circleHitsRifts, fruitRect, fruitSizeAt, heroFreeAt, heroRect, heroSizeAt, hitsWalls, overlaps } from './world';

export { DASH_STEPS, dashSpeed } from './gravity';

export function createState(level: Level): State {
  for (const s of [...(level.time ?? []), ...(level.space ?? [])]) {
    if (!(s.falloff >= MIN_FALLOFF)) throw new Error(`level ${level.id}: falloff ${s.falloff} < ${MIN_FALLOFF}`);
    if (!(s.strength > 0)) throw new Error(`level ${level.id}: strength must be > 0`);
  }
  for (const m of level.masses ?? []) {
    if (!(m.radius > 0)) throw new Error(`level ${level.id}: mass radius must be > 0`);
    if (!(m.reach >= MIN_FALLOFF)) throw new Error(`level ${level.id}: mass reach < ${MIN_FALLOFF}`);
    if (!(m.slow > 0 && m.slow <= 1 && m.dense >= 1 && m.pull >= 0)) throw new Error(`level ${level.id}: mass must slow time, densify space and pull`);
  }
  const width = Math.max(...level.map.map((r) => r.length));
  const tiles = level.map.map((r) => r.padEnd(width, '.'));
  const state: State = {
    level,
    width,
    height: tiles.length,
    tiles,
    bounds: boundsOf(width, tiles.length, followsHero(level)),
    timeSrc: makeSourceStates(level.time),
    spaceSrc: makeSourceStates(level.space),
    masses: (level.masses ?? []).map((def) => ({ def, x: def.pos[0], y: def.pos[1], vx: 0, vy: 0, scale: 1, fit: 1, orbiting: !!def.orbit, clock: 0 })),
    hero: { x: 1.5, y: 1.5, dirX: 1, dirY: 0, moving: false, vx: 0, vy: 0, body: Math.max(0, Math.min(1, level.hunger?.start ?? 1)), gone: false, dash: 0, dashX: 1, dashY: 0 },
    fruits: [],
    status: 'playing',
    time: 0,
    steps: 0,
  };
  for (const e of level.entities) {
    if (e.type === 'player') {
      state.hero.x = e.x;
      state.hero.y = e.y;
    } else {
      const G = e.type === 'seed' ? e.G : 0;
      state.fruits.push({ x: e.x, y: e.y, stage: e.type, pinned: !!e.pinned, growLeft: G, G, R: e.R, fresh: e.R });
    }
  }
  for (const m of state.masses) m.fit = fitAt(state, m, m.x, m.y);
  return state;
}

export function cloneState(s: State): State {
  return {
    ...s,
    timeSrc: s.timeSrc.map((x) => ({ ...x })),
    spaceSrc: s.spaceSrc.map((x) => ({ ...x })),
    masses: s.masses.map((x) => ({ ...x })),
    hero: { ...s.hero },
    fruits: s.fruits.map((x) => ({ ...x })),
  };
}

// ---------- 겹침 해소 (질량체가 움직여 장이 바뀌면 몸이 커져 균열에 겹칠 수 있다: 가장 가까운 빈 곳으로) ----------

function nearestFree(x: number, y: number, ok: (x: number, y: number) => boolean): [number, number] | null {
  if (ok(x, y)) return [x, y];
  const stepR = 0.02;
  for (let r = stepR; r <= 4; r += stepR) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / stepR));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const cx = x + Math.cos(a) * r;
      const cy = y + Math.sin(a) * r;
      if (ok(cx, cy)) return [cx, cy];
    }
  }
  return null;
}

function resolveOverlap(state: State) {
  const h = state.hero;
  const p = nearestFree(h.x, h.y, (x, y) => heroFreeAt(state, x, y));
  if (p) [h.x, h.y] = p;
}

// ---------- 주인공 이동 ----------

function moveAxis(state: State, axis: 'x' | 'y', delta: number, assist: boolean): void {
  if (delta === 0) return;
  const h = state.hero;
  const free = (f: number) => (axis === 'x' ? heroFreeAt(state, h.x + delta * f, h.y) : heroFreeAt(state, h.x, h.y + delta * f));
  let lo = 0;
  if (free(1)) lo = 1;
  else if (growAside(state, axis, delta)) return;
  else {
    let hi = 1;
    for (let it = 0; it < 14; it++) {
      const mid = (lo + hi) / 2;
      if (free(mid)) lo = mid;
      else hi = mid;
    }
  }
  if (axis === 'x') h.x += delta * lo;
  else h.y += delta * lo;
  // 끌려가는 힘에 밀려 벽에서 살짝 떨어져 있어도 막힌 것으로 본다
  if (lo < 0.9 && assist) nudge(state, axis, delta);
}

/**
 * 벽에 붙은 채 공간이 성긴 쪽으로 가면 몸이 커지며 벽에 걸린다. 커진 만큼만 벽에서 물러나면 갈 수 있으면 그렇게 간다.
 * (이것이 없으면 질량체 옆의 벽에서 떨어져 나올 수 없다)
 */
function growAside(state: State, axis: 'x' | 'y', delta: number): boolean {
  const h = state.hero;
  const x = axis === 'x' ? h.x + delta : h.x, y = axis === 'x' ? h.y : h.y + delta;
  const grow = (heroSizeAt(state, x, y) - heroSizeAt(state, h.x, h.y)) / 2;
  if (grow <= 0) return false;
  for (const s of [1, -1]) {
    const o = s * (grow * 1.1 + EPS), px = axis === 'x' ? x : x + o, py = axis === 'x' ? y + o : y;
    if (!heroFreeAt(state, px, py)) continue;
    h.x = px;
    h.y = py;
    return true;
  }
  return false;
}

/** 모서리 보정: 막혔을 때 살짝 옆으로 비켜서면 지나갈 수 있으면 그쪽으로 조금 이동 */
function nudge(state: State, axis: 'x' | 'y', delta: number) {
  const h = state.hero;
  const maxOff = CORNER_NUDGE * heroSizeAt(state, h.x, h.y);
  const stepLen = Math.abs(delta);
  for (let o = 0.01; o <= maxOff + 1e-9; o += 0.01) {
    for (const s of [1, -1]) {
      const px = axis === 'x' ? h.x : h.x + s * o;
      const py = axis === 'x' ? h.y + s * o : h.y;
      if (!heroFreeAt(state, px, py)) continue;
      if (!heroFreeAt(state, axis === 'x' ? px + delta : px, axis === 'x' ? py : py + delta)) continue;
      moveAxis(state, axis === 'x' ? 'y' : 'x', s * Math.min(o, stepLen), false); // 커지며 벽에 걸리는 것도 여기서 풀린다
      return;
    }
  }
}

/** 분해 속도 (몸/초, 주인공 고유시간 기준) */
export const hungerRate = (level: Level): number => 1 / (level.hunger?.time ?? HUNGER_TIME);

/** 지금 몸으로 버틸 수 있는 주인공 고유시간 (초) */
export const starveTime = (state: State): number => state.hero.body / hungerRate(state.level);

/** 대시 시작: 몸이 DASH_COST 만큼 즉시 분해되고, 이동 입력 방향(없으면 마지막 이동 방향)으로 속도가 더해진다 */
function startDash(state: State, input: Input) {
  const h = state.hero;
  if (!input.dash || h.dash > 0) return;
  const dx = Math.sign(input.dx) || 0, dy = Math.sign(input.dy) || 0;
  const [ux, uy] = dx !== 0 || dy !== 0 ? [dx, dy] : [h.dirX, h.dirY];
  const n = Math.hypot(ux, uy);
  if (!(n > 0)) return;
  h.dashX = ux / n;
  h.dashY = uy / n;
  h.dash = DASH_STEPS;
  h.body = Math.max(0, h.body - DASH_COST);
}

/** 고유 속도 (vx, vy) 를 (x, y) 에서의 좌표 속도로 */
function toCoord(state: State, x: number, y: number, vx: number, vy: number): [number, number] {
  return coordVelocity(metricAt(state, x, y), vx, vy, Math.hypot(vx, vy));
}

/** 관성: v 가 target 으로 다가간 한 스텝 뒤의 값 */
const INERTIA_STEP = 1 - Math.exp(-DT / HERO_INERTIA);
function approach(v: number, target: number): number {
  const next = v + (target - v) * INERTIA_STEP;
  return Math.abs(next - target) < 0.01 ? target : next;
}

function moveHero(state: State, input: Input) {
  const dx = Math.sign(input.dx), dy = Math.sign(input.dy);
  const h = state.hero;
  h.moving = dx !== 0 || dy !== 0 || h.dash > 0;
  // 끌려가는 속도는 걷기 전의 자리에서 잰다
  const [gx, gy] = gravityAt(state, h.x, h.y);
  const [fx, fy] = toCoord(state, h.x, h.y, gx, gy);
  if (dx !== 0 || dy !== 0) {
    h.dirX = dx;
    h.dirY = dy;
  }
  // 걷는 고유 속도는 누른 방향의 HERO_SPEED 로 (손을 떼면 0 으로) 관성을 두고 다가간다
  const n = Math.hypot(dx, dy) || 1;
  h.vx = approach(h.vx, (dx / n) * HERO_SPEED);
  h.vy = approach(h.vy, (dy / n) * HERO_SPEED);
  let [mx, my] = toCoord(state, h.x, h.y, h.vx, h.vy);
  mx *= DT;
  my *= DT;
  if (h.dash > 0) {
    // 대시: 대시 방향으로 고유 속력 dashSpeed 가 걷는 속도에 더해진다 (같은 계량으로 좌표 속도로 바꾼다)
    const [vx, vy] = coordVelocity(metricAt(state, h.x, h.y), h.dashX, h.dashY, dashSpeed(h.dash));
    mx += vx * DT;
    my += vy * DT;
    h.dash--;
  }
  const x0 = h.x, y0 = h.y;
  // 모서리 보정은 한 방향으로만 누르고 있을 때 (관성으로 남은 옆 속도는 따지지 않는다)
  const dashing = h.dash > 0;
  moveAxis(state, 'x', mx, dy === 0 && !(dashing && h.dashY !== 0));
  moveAxis(state, 'y', my, dx === 0 && !(dashing && h.dashX !== 0));
  // 벽에 막힌 쪽의 속도는 사라진다 (벽을 따라 나온 뒤에 튀어 나가지 않게)
  if (Math.abs(h.x - x0) < Math.abs(mx) * 0.5) h.vx = 0;
  if (Math.abs(h.y - y0) < Math.abs(my) * 0.5) h.vy = 0;
  moveAxis(state, 'x', fx * DT, false);
  moveAxis(state, 'y', fy * DT, false);
  touchMasses(state);
}

/** 질량체의 표면: 행성·항성·중성자별은 단단해서 막힌다 (닿아도 다치지 않는다). 대시로 부딪히면 그 방향으로 밀어낸다. */
function touchMasses(state: State) {
  const h = state.hero;
  for (const m of state.masses) {
    const dx = h.x - m.x, dy = h.y - m.y, d = Math.hypot(dx, dy);
    if (m.def.kind === 'hole') {
      // 사건의 지평선 너머로 사라지면 끝
      if (d < massRadius(m)) {
        h.gone = true;
        // 이미 게임 오버였다면 처음 실패한 까닭을 그대로 둔다
        if (state.status === 'playing') {
          state.status = 'failed';
          state.failReason = 'swallowed';
        }
      }
      continue;
    }
    if (m.scale < 1) continue; // 블랙홀에 삼켜지는 중
    const gap = massRadius(m) + heroSizeAt(state, h.x, h.y) / 2 - d;
    if (gap <= 0) continue;
    const [nx, ny] = d > 1e-9 ? [dx / d, dy / d] : [-h.dashX, -h.dashY];
    if (h.dash > 0 && !m.def.pinned && -(h.dashX * nx + h.dashY * ny) >= SHOVE_COS) {
      breakOrbit(state, m);
      // 부딪힌 순간의 대시 속력에 비례해 밀린다 (h.dash 는 이번 스텝에 이미 하나 줄었다)
      const v = (SHOVE_SPEED[m.def.kind] * dashSpeed(h.dash + 1)) / (DASH_BOOST * HERO_SPEED);
      m.vx += h.dashX * v;
      m.vy += h.dashY * v;
      h.vx = h.vy = 0;
      h.dash = 0; // 힘을 모두 넘겨주고 멈춘다
    }
    moveAxis(state, 'x', nx * gap, false);
    moveAxis(state, 'y', ny * gap, false);
  }
}

// ---------- 질량체와 사과의 움직임 ----------

/**
 * m 이 받는 공간장을 만드는 질량체들. 무거운 것도 가벼운 것의 장을 받는다 (가벼울수록 장이 약해 그만큼 조금만 받는다).
 * 블랙홀만은 예외라, 다른 블랙홀의 장만 받는다. 끌려가는 것은 이와 달리 무거운 쪽으로만이다 (attracts).
 */
const spaceMakers = (state: State, m: Mass): Mass[] => state.masses.filter((o) => o !== m && (m.def.kind !== 'hole' || o.def.kind === 'hole'));

/** (x, y) 에서 m 이 받는 크기 배율 1 / S. 자기 자신이 만든 장은 뺀다: 반지름이 곧 그 장의 표면이라, 넣으면 두 번 세는 것이 된다 */
const fitAt = (state: State, m: Mass, x: number, y: number): number => coordSize(metricAt({ ...state, masses: spaceMakers(state, m) }, x, y), 1);

/** 질량체들의 크기를 지금 자리의 공간장에 맞춘다. 커지며 벽이나 다른 것에 걸리면 커진 만큼 비켜서고, 비킬 곳이 없으면 커지지 않는다 */
function refitMasses(state: State) {
  for (const m of state.masses) {
    const fit = fitAt(state, m, m.x, m.y), grow = (fit - m.fit) * m.def.radius;
    if (grow > 1e-12 && m.scale === 1 && !massFreeAt(state, m, m.x, m.y)) {
      const o = grow * 1.5 + EPS, k = Math.SQRT1_2;
      const at = [[o, 0], [-o, 0], [0, o], [0, -o], [o * k, o * k], [-o * k, o * k], [o * k, -o * k], [-o * k, -o * k]].find(([dx, dy]) => massFreeAt(state, m, m.x + dx, m.y + dy));
      if (!at) continue;
      m.x += at[0];
      m.y += at[1];
    }
    m.fit = fitAt(state, m, m.x, m.y);
  }
}

/** 질량체가 (x, y) 에 있을 수 있는가: 균열, 다른 질량체, 못 박힌 사과에 막힌다. 화면 밖의 보이지 않는 경계는 질량체를 막지 않는다. 블랙홀은 막지 않는다 (삼킨다) */
function massFreeAt(state: State, m: Mass, x: number, y: number, r = m.def.radius * fitAt(state, m, x, y)): boolean {
  if (circleHitsRifts(state, x, y, r)) return false;
  for (const o of state.masses) if (o !== m && o.scale === 1 && o.def.kind !== 'hole' && m.def.kind !== 'hole' && Math.hypot(o.x - x, o.y - y) < massRadius(o) + r) return false;
  for (const f of state.fruits) {
    if (f.pinned && (f.stage === 'apple' || f.stage === 'seed') && Math.hypot(f.x - x, f.y - y) < r + fruitSizeAt(state, f.x, f.y) / 2) return false;
  }
  return true;
}

/** m 과 같은 중심을 도는 무리 (자신 포함) */
const orbitGroup = (state: State, m: Mass): Mass[] => {
  const c = m.def.orbit!.center;
  return state.masses.filter((o) => o.orbiting && o.def.orbit!.center[0] === c[0] && o.def.orbit!.center[1] === c[1]);
};

/** 무리의 하나가 흐트러지면 공전이 모두 깨진다. 그 뒤로는 서로의 중력에 끌린다 */
function breakOrbit(state: State, m: Mass) {
  if (m.orbiting) for (const o of orbitGroup(state, m)) o.orbiting = false;
}

/** 공전하는 무리들을 돌린다. 무리는 모양이 흐트러지지 않게 구성원의 평균 시간으로 함께 돈다. 움직였으면 true */
function orbitMasses(state: State, dtCoord: number): boolean {
  const done = new Set<Mass>();
  for (const m of state.masses) {
    if (!m.orbiting || done.has(m)) continue;
    const group = orbitGroup(state, m), { center: [cx, cy], period } = m.def.orbit!;
    const dt = group.reduce((s, o) => s + properDt(state, o.x, o.y, dtCoord), 0) / group.length;
    const a = (2 * Math.PI * dt) / period, c = Math.cos(a), s = Math.sin(a);
    const next = group.map((o) => [cx + (o.x - cx) * c - (o.y - cy) * s, cy + (o.x - cx) * s + (o.y - cy) * c]);
    if (group.every((o, i) => massFreeAt(state, o, next[i][0], next[i][1]))) {
      group.forEach((o, i) => ([o.x, o.y] = next[i]));
    } else breakOrbit(state, m);
    for (const o of group) done.add(o);
  }
  return done.size > 0;
}

/**
 * 한 축으로 d 만큼 옮긴다. 막혔으면, 둥근 몸이 모서리를 타고 옆으로 비켜 갈 수 있는지 본다 (비키는 폭은 나아가는 폭까지).
 * 이것이 없으면 틈의 입구에 살짝 파고든 질량체가 다시는 빠지지 않는다. 옮겼으면 true
 */
function slideAxis(state: State, m: Mass, dx: number, dy: number): boolean {
  for (const side of [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1]) {
    const x = m.x + dx + dy * side, y = m.y + dy + dx * side;
    if (!massFreeAt(state, m, x, y)) continue;
    m.x = x;
    m.y = y;
    return true;
  }
  return false;
}

/** 밀린 질량체를 미끄러뜨린다. 막힌 축의 속도만 사라진다. 움직였으면 true (장이 바뀌었다) */
function slideMass(state: State, m: Mass, dt: number): boolean {
  const v = Math.hypot(m.vx, m.vy);
  if (v === 0) return false;
  // 일정하게 느려지다 멈춘다. 이번 스텝의 이동은 앞뒤 속력의 평균으로 (미끄러지는 거리가 v² / 2a 와 꼭 맞게).
  // 고유 길이로 잰 거리라, 빽빽한 곳에서는 좌표로 그만큼 덜 간다
  const next = Math.max(0, v - SHOVE_DECEL * dt), d = ((v * v - next * next) / (2 * SHOVE_DECEL)) * m.fit;
  const dx = (m.vx / v) * d, dy = (m.vy / v) * d;
  let moved = false;
  if (dx !== 0 && slideAxis(state, m, dx, 0)) moved = true;
  else m.vx = 0;
  if (dy !== 0 && slideAxis(state, m, 0, dy)) moved = true;
  else m.vy = 0;
  m.vx *= next / v;
  m.vy *= next / v;
  return moved;
}

/** 화면 밖으로 멀리 나가 더는 영향이 닿지 않는 질량체를 없앤다 */
function dropFarMasses(state: State) {
  const b = state.bounds;
  const far = (m: Mass) => {
    const r = m.def.radius + m.def.reach;
    return m.x + r < b.x0 || m.x - r > b.x1 || m.y + r < b.y0 || m.y - r > b.y1;
  };
  if (state.masses.some(far)) state.masses = state.masses.filter((m) => !far(m));
}

/** 무겁거나 같은 질량체 쪽으로 끌려간다 (자기 시간으로). 공전하는 것은 끌려가지 않는다. 막히면 막히지 않은 축으로만 간다. 움직였으면 true */
function driftMass(state: State, m: Mass, dt: number): boolean {
  if (m.def.pinned || m.orbiting) return false;
  const pullers = state.masses.filter((o) => attracts(o, m));
  if (pullers.length === 0) return false;
  const [gx, gy] = gravityAt({ masses: pullers }, m.x, m.y);
  if (gx === 0 && gy === 0) return false;
  // 자기 자신의 장은 빼고, 다른 것들이 만든 계량으로 좌표 속도를 구한다
  const [vx, vy] = coordVelocity(metricAt({ ...state, masses: spaceMakers(state, m) }, m.x, m.y), gx, gy, Math.hypot(gx, gy));
  const dx = vx * dt, dy = vy * dt;
  let moved = false;
  if (massFreeAt(state, m, m.x + dx, m.y)) {
    m.x += dx;
    moved = true;
  }
  if (massFreeAt(state, m, m.x, m.y + dy)) {
    m.y += dy;
    moved = true;
  }
  return moved;
}

/** 블랙홀에 절반쯤 잠긴 질량체는 삼켜진다: 빨려 들며 줄어들다가 목록에서 빠진다. 장이 바뀌었으면 true */
function devourMasses(state: State): boolean {
  let changed = false;
  for (const m of state.masses) {
    if (m.scale === 1) {
      const eater = state.masses.find((o) => {
        if (o === m || o.def.kind !== 'hole' || o.scale < 1) return false;
        // 블랙홀끼리는 큰 쪽이 (같으면 먼저 놓인 쪽이) 삼킨다
        if (m.def.kind === 'hole' && (m.def.radius > o.def.radius || (m.def.radius === o.def.radius && state.masses.indexOf(m) < state.masses.indexOf(o)))) return false;
        return Math.hypot(o.x - m.x, o.y - m.y) < massRadius(o) + massRadius(m) / 2;
      });
      if (!eater) continue;
      breakOrbit(state, m);
      m.vx = m.vy = 0;
    }
    const hole = state.masses.find((o) => o !== m && o.def.kind === 'hole' && o.scale === 1);
    const k = Math.min(1, DT / (DEVOUR_TIME * m.scale));
    if (hole) {
      m.x += (hole.x - m.x) * k;
      m.y += (hole.y - m.y) * k;
    }
    m.scale = Math.max(0, m.scale - DT / DEVOUR_TIME);
    changed = true;
  }
  if (changed) state.masses = state.masses.filter((m) => m.scale > 1e-9);
  return changed;
}

/**
 * 못 박히지 않은 사과·씨앗은 자기 시간으로 중력에 끌려간다. 질량체에 닿으면:
 * 행성에는 얹혀 멈추고 (행성이 밀고 오면 함께 밀린다), 항성에서는 불타고, 중성자별에서는 부서지고, 블랙홀에는 삼켜진다.
 */
function pullFruit(state: State, f: Fruit, dt: number) {
  const nudge = (dx: number, dy: number) => {
    if (!hitsWalls(state, fruitRect(state, f.x + dx, f.y))) f.x += dx;
    if (!hitsWalls(state, fruitRect(state, f.x, f.y + dy))) f.y += dy;
  };
  if (!f.pinned) {
    const [gx, gy] = gravityAt(state, f.x, f.y);
    if (gx !== 0 || gy !== 0) {
      const [vx, vy] = toCoord(state, f.x, f.y, gx, gy);
      nudge(vx * dt, vy * dt);
    }
  }
  for (const m of state.masses) {
    if (m.scale < 1) continue;
    const dx = f.x - m.x, dy = f.y - m.y, d = Math.hypot(dx, dy), size = fruitSizeAt(state, f.x, f.y);
    if (m.def.kind === 'planet') {
      const gap = massRadius(m) + size / 2 - d;
      if (gap > 0 && !f.pinned && d > 1e-9) nudge((dx / d) * gap, (dy / d) * gap);
    } else if (d < massRadius(m) + size * (m.def.kind === 'star' ? 0.5 : 0.25)) { // 항성은 닿기만 해도 탄다
      f.stage = 'lost';
      f.lostTo = m.def.kind;
      return;
    }
  }
}

// ---------- 스텝 ----------

/**
 * 엔티티가 (x, y)에 있을 때 이번 스텝의 고유시간 진행량.
 * dtCoord 는 이번 스텝의 좌표시간(= DT / N(주인공 위치)), 엔티티의 고유시간은 ds² = −N² dt² 에서 N(x, y) × dtCoord.
 */
export function properDt(state: State, x: number, y: number, dtCoord: number): number {
  return properTimeAt(state, x, y, dtCoord);
}

export function step(state: State, input: Input): State {
  if (state.status !== 'playing') return state;
  advance(state, input);
  judge(state);
  return state;
}

/** 게임 오버 뒤의 한 스텝: 세계는 똑같이 흐르고 주인공도 남아 있으면 움직이지만, 승패는 바뀌지 않는다 */
export function stepAfterFail(state: State, input: Input): State {
  if (state.status !== 'failed') return state;
  advance(state, input);
  if (state.hero.body <= 0 && state.hero.dash <= 0) state.hero.gone = true;
  return state;
}

/** 세계를 주인공의 고유시간 DT 만큼 흐르게 한다 */
function advance(state: State, input: Input) {
  const h = state.hero;

  // 1. 주인공 이동 (걷기·대시·중력), 질량체에 부딪히기·밀기
  if (h.gone) {
    h.moving = false;
    h.dash = 0;
  } else {
    startDash(state, input);
    moveHero(state, input);
  }
  // 주인공의 고유시간 DT 가 흐르는 동안의 좌표시간
  const dtCoord = coordTimeStep(state, h.x, h.y);

  // 2. 질량체: 공전하거나, 밀리거나, 무거운 것에 끌려가거나, 블랙홀에 삼켜진다 (자기 자리의 시간을 따른다). 움직이면 장이 함께 움직인다
  let moved = orbitMasses(state, dtCoord);
  for (const m of state.masses) {
    const pdt = properDt(state, m.x, m.y, dtCoord);
    m.clock += pdt;
    if (m.scale < 1) continue;
    if (slideMass(state, m, pdt)) moved = true;
    if (driftMass(state, m, pdt)) moved = true;
  }
  if (devourMasses(state)) moved = true;
  if (moved) {
    dropFarMasses(state);
    refitMasses(state);
    resolveOverlap(state);
  }

  // 3. 씨앗·사과: 끌려가고, 자라고, 썩는다
  const hr = heroRect(state);
  let ate = 0;
  for (const f of state.fruits) {
    if (f.stage === 'eaten' || f.stage === 'lost') continue; // 썩은 사과도 계속 끌려간다 (게임 오버 뒤)
    const pdt = properDt(state, f.x, f.y, dtCoord);
    pullFruit(state, f, pdt);
    if ((f.stage as Fruit['stage']) === 'lost') continue;
    if (f.stage === 'seed') {
      f.growLeft -= pdt;
      if (f.growLeft <= 0) {
        f.stage = 'apple';
        f.fresh = f.R + f.growLeft; // 넘친 시간만큼 이미 신선도가 줄어 있음
        f.growLeft = 0;
      }
    } else if (f.stage === 'apple') {
      f.fresh -= pdt;
    }
    if (f.stage !== 'apple') continue;
    if (f.fresh <= 0) {
      f.stage = 'rotten';
      f.fresh = 0;
    } else if (!h.gone && overlaps(hr, fruitRect(state, f.x, f.y))) {
      f.stage = 'eaten';
      f.eatenRatio = f.fresh / f.R;
      ate++;
    }
  }
  // 분해(배고픔): 몸은 주인공 자신의 고유시간(스텝마다 DT)을 따라 줄고, 사과를 먹으면 회복된다
  if (!h.gone) h.body = Math.max(0, h.body - hungerRate(state.level) * DT);
  if (ate > 0) h.body = Math.min(1, h.body + ate * (state.level.hunger?.restore ?? HUNGER_RESTORE));

  state.time += DT;
  state.steps++;
}

/** 이번 스텝의 결과로 승패를 가린다 */
function judge(state: State) {
  const h = state.hero;
  if (state.status !== 'playing') return; // 블랙홀에 빨려 들었다
  const bad = state.fruits.find((f) => f.stage === 'rotten' || f.stage === 'lost');
  if (bad) {
    state.status = 'failed';
    state.failReason = bad.stage === 'rotten' ? 'rotten' : bad.lostTo === 'star' ? 'burned' : bad.lostTo === 'neutron' ? 'crushed' : 'lost';
  } else if (state.fruits.length > 0 && state.fruits.every((f) => f.stage === 'eaten')) {
    state.status = 'won';
  } else if (h.body <= 0 && h.dash <= 0) {
    // 몸이 다 분해되면 게임 오버. 대시가 유지되는 동안은 유예되어, 그 사이에 사과를 먹으면 살아난다.
    state.status = 'failed';
    state.failReason = 'starved';
    h.gone = true;
  }
}
