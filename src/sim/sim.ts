// 시뮬레이션 본체: createState(level), step(state, input).
// DOM·시계에 의존하지 않는다. 같은 입력열은 항상 같은 결과를 낸다.
import { boundsOf, followsHero } from './stage';
import { CORNER_NUDGE, DASH_BOOST, DASH_COST, DASH_TIME, DT, EPS, HERO_SPEED, HOLE_U_MAX, HUNGER_RESTORE, HUNGER_TIME, MIN_FALLOFF, SWITCH_BLEND_TIME } from './constants';
import { makeSourceStates, smoothstep } from './field';
import { coordTimeStep, coordVelocity, heroStep, metricAt, properTimeAt } from './metric';
import type { Door, Input, Level, Patrol, SourceState, State } from './types';
import {
  boxFreeAt,
  boxRect,
  boxSizeAt,
  doorRect,
  fruitRect,
  heroFreeAt,
  heroRect,
  heroSizeAt,
  overlaps,
  patrolRect,
  rectAt,
} from './world';

export function createState(level: Level): State {
  for (const s of [...level.time, ...level.space]) {
    if (!(s.falloff >= MIN_FALLOFF)) throw new Error(`level ${level.id}: falloff ${s.falloff} < ${MIN_FALLOFF}`);
    if (!(s.strength > 0)) throw new Error(`level ${level.id}: strength must be > 0`);
  }
  for (const h of level.holes ?? []) {
    if (!(h.horizon > 0)) throw new Error(`level ${level.id}: hole horizon must be > 0`);
    // 상한(u = HOLE_U_MAX)에 닿는 반지름은 식 그대로인 구간 안에 있어야 하고, 감쇠 구간은 원천과 같은 최소 길이를 지킨다
    if (!(h.inner >= h.horizon / HOLE_U_MAX)) throw new Error(`level ${level.id}: hole inner radius too small`);
    if (!(h.outer - h.inner >= MIN_FALLOFF)) throw new Error(`level ${level.id}: hole falloff < ${MIN_FALLOFF}`);
  }
  const width = Math.max(...level.map.map((r) => r.length));
  const tiles = level.map.map((r) => r.padEnd(width, ' '));
  const state: State = {
    level,
    width,
    height: tiles.length,
    tiles,
    bounds: boundsOf(width, tiles.length, followsHero(level)),
    timeSrc: makeSourceStates(level.time),
    spaceSrc: makeSourceStates(level.space),
    hero: { x: 1.5, y: 1.5, dirX: 1, dirY: 0, moving: false, body: Math.max(0, Math.min(1, level.hunger?.start ?? 1)), dash: 0, dashX: 1, dashY: 0 },
    fruits: [],
    doors: [],
    patrols: [],
    boxes: [],
    switches: [],
    status: 'playing',
    time: 0,
    steps: 0,
  };
  for (const e of level.entities) {
    switch (e.type) {
      case 'player':
        state.hero.x = e.x;
        state.hero.y = e.y;
        break;
      case 'apple':
        state.fruits.push({ x: e.x, y: e.y, stage: 'apple', growLeft: 0, G: 0, R: e.R, fresh: e.R });
        break;
      case 'seed':
        state.fruits.push({ x: e.x, y: e.y, stage: 'seed', growLeft: e.G, G: e.G, R: e.R, fresh: e.R });
        break;
      case 'door': {
        const d: Door = { x: e.x, y: e.y, w: e.w, h: e.h, open: e.open, closed: e.closed, clock: e.phase ?? 0, isOpen: true, holding: false };
        d.isOpen = doorScheduledOpen(d);
        state.doors.push(d);
        break;
      }
      case 'patrol': {
        const p: Patrol = { path: e.path, speed: e.speed, dist: 0, x: e.path[0][0], y: e.path[0][1] };
        state.patrols.push(p);
        break;
      }
      case 'box':
        state.boxes.push({ x: e.x, y: e.y, base: e.size });
        break;
      case 'plate':
      case 'toggle':
        state.switches.push({ kind: e.type, x: e.x, y: e.y, targets: e.targets, on: false, occupied: false });
        break;
    }
  }
  // 시작 시 이미 올라가 있는 발판 처리
  for (const sw of state.switches) {
    sw.occupied = switchOccupied(state, sw.x, sw.y);
    if (sw.kind === 'plate') sw.on = sw.occupied;
  }
  applySwitchTargets(state, true);
  return state;
}

export function cloneState(s: State): State {
  return {
    ...s,
    timeSrc: s.timeSrc.map((x) => ({ ...x })),
    spaceSrc: s.spaceSrc.map((x) => ({ ...x })),
    hero: { ...s.hero },
    fruits: s.fruits.map((x) => ({ ...x })),
    doors: s.doors.map((x) => ({ ...x })),
    patrols: s.patrols.map((x) => ({ ...x })),
    boxes: s.boxes.map((x) => ({ ...x })),
    switches: s.switches.map((x) => ({ ...x })),
  };
}

// ---------- 문 ----------

export function doorPhase(d: Door): number {
  const period = d.open + d.closed;
  const p = d.clock % period;
  return p < 0 ? p + period : p;
}

export const doorScheduledOpen = (d: Door) => doorPhase(d) < d.open;

/** 다음 일정 전환(열림→닫힘 또는 닫힘→열림)까지 남은 문 고유시간 */
export function doorTimeToChange(d: Door): number {
  const p = doorPhase(d);
  return p < d.open ? d.open - p : d.open + d.closed - p;
}

// ---------- 순찰 ----------

function pathLength(path: [number, number][]): number {
  let L = 0;
  for (let i = 1; i < path.length; i++) L += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return L;
}

export function patrolPosAt(path: [number, number][], dist: number): [number, number] {
  const L = pathLength(path);
  if (L <= 0) return [path[0][0], path[0][1]];
  let d = dist % (2 * L);
  if (d < 0) d += 2 * L;
  if (d > L) d = 2 * L - d;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1];
    const [bx, by] = path[i];
    const seg = Math.hypot(bx - ax, by - ay);
    if (d <= seg || i === path.length - 1) {
      const t = seg > 0 ? Math.min(1, d / seg) : 0;
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    d -= seg;
  }
  return [path[0][0], path[0][1]];
}

// ---------- 스위치 ----------

function switchOccupied(state: State, x: number, y: number): boolean {
  const inside = (px: number, py: number) => px >= x && px < x + 1 && py >= y && py < y + 1;
  if (inside(state.hero.x, state.hero.y)) return true;
  for (const b of state.boxes) if (inside(b.x, b.y)) return true;
  return false;
}

function applySwitchTargets(state: State, immediate: boolean) {
  const desired = (field: 'time' | 'space', list: SourceState[]) =>
    list.map((src, idx) => {
      let v = Math.log2(src.def.strength);
      for (const sw of state.switches) {
        if (!sw.on) continue;
        for (const t of sw.targets) if (t.field === field && t.source === idx) v = Math.log2(t.value);
      }
      return v;
    });
  const apply = (list: SourceState[], want: number[]) => {
    list.forEach((src, i) => {
      if (Math.abs(want[i] - src.to) < 1e-12) return;
      if (immediate) {
        src.cur = src.from = src.to = want[i];
        src.t = SWITCH_BLEND_TIME;
      } else {
        src.from = src.cur;
        src.to = want[i];
        src.t = 0;
      }
    });
  };
  apply(state.timeSrc, desired('time', state.timeSrc));
  apply(state.spaceSrc, desired('space', state.spaceSrc));
}

function advanceSources(list: SourceState[]): boolean {
  let changed = false;
  for (const src of list) {
    if (src.cur === src.to) continue;
    src.t += DT;
    const k = smoothstep(Math.min(1, src.t / SWITCH_BLEND_TIME));
    src.cur = src.t >= SWITCH_BLEND_TIME ? src.to : src.from + (src.to - src.from) * k;
    changed = true;
  }
  return changed;
}

// ---------- 겹침 해소 (장이 바뀌어 겹친 경우 가장 가까운 빈 곳으로) ----------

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

function heroClearAt(state: State, x: number, y: number): boolean {
  if (!heroFreeAt(state, x, y)) return false;
  const r = rectAt(x, y, heroSizeAt(state, x, y));
  for (const b of state.boxes) if (overlaps(r, boxRect(state, b))) return false;
  return true;
}

function resolveOverlaps(state: State) {
  state.boxes.forEach((b, i) => {
    if (boxFreeAt(state, i, b.x, b.y)) return;
    const p = nearestFree(b.x, b.y, (x, y) => boxFreeAt(state, i, x, y));
    if (p) [b.x, b.y] = p;
  });
  const h = state.hero;
  if (!heroClearAt(state, h.x, h.y)) {
    const p = nearestFree(h.x, h.y, (x, y) => heroClearAt(state, x, y));
    if (p) [h.x, h.y] = p;
  }
}

// ---------- 주인공 이동 ----------

interface Push {
  idx: number;
  x: number;
  y: number;
}

/** 주인공을 (nx, ny)로 옮기는 시도. 성공하면 함께 밀리는 상자 목록, 실패하면 null. */
function attemptHero(state: State, nx: number, ny: number, axis: 'x' | 'y' | null, sign: number): Push[] | null {
  if (!heroFreeAt(state, nx, ny)) return null;
  const hs = heroSizeAt(state, nx, ny);
  const hr = rectAt(nx, ny, hs);
  const curSize = heroSizeAt(state, state.hero.x, state.hero.y);
  const pushes: Push[] = [];
  for (let i = 0; i < state.boxes.length; i++) {
    const b = state.boxes[i];
    if (!overlaps(hr, boxRect(state, b))) continue;
    if (axis === null) return null;
    const ahead = (axis === 'x' ? b.x - state.hero.x : b.y - state.hero.y) * sign > 0;
    if (!ahead) return null;
    // 밀기: 주인공 크기가 상자 크기 이상일 때만
    if (curSize + EPS < boxSizeAt(state, b, b.x, b.y)) return null;
    let bx = b.x, by = b.y;
    // 상자 크기는 옮겨진 위치의 S에 따라 달라지므로, 주인공에 딱 붙는 위치를 반복해서 찾는다
    for (let k = 0; k < 40; k++) {
      const bs = boxSizeAt(state, b, bx, by);
      const prev = axis === 'x' ? bx : by;
      if (axis === 'x') {
        const t = nx + sign * (hs / 2 + bs / 2 + 1e-5);
        bx = sign > 0 ? Math.max(b.x, t) : Math.min(b.x, t);
      } else {
        const t = ny + sign * (hs / 2 + bs / 2 + 1e-5);
        by = sign > 0 ? Math.max(b.y, t) : Math.min(b.y, t);
      }
      if (Math.abs((axis === 'x' ? bx : by) - prev) < 1e-9) break;
    }
    if (!boxFreeAt(state, i, bx, by, hr)) return null;
    pushes.push({ idx: i, x: bx, y: by });
  }
  return pushes;
}

function applyMove(state: State, nx: number, ny: number, pushes: Push[]) {
  state.hero.x = nx;
  state.hero.y = ny;
  for (const p of pushes) {
    state.boxes[p.idx].x = p.x;
    state.boxes[p.idx].y = p.y;
  }
}

function moveAxis(state: State, axis: 'x' | 'y', delta: number, perpInput: number): number {
  if (delta === 0) return 0;
  const h = state.hero;
  const sign = Math.sign(delta);
  const at = (f: number) => (axis === 'x' ? attemptHero(state, h.x + delta * f, h.y, axis, sign) : attemptHero(state, h.x, h.y + delta * f, axis, sign));
  const commit = (f: number, pushes: Push[]) =>
    axis === 'x' ? applyMove(state, h.x + delta * f, h.y, pushes) : applyMove(state, h.x, h.y + delta * f, pushes);

  const full = at(1);
  if (full) {
    commit(1, full);
    return 1;
  }
  let lo = 0, hi = 1;
  let best: Push[] | null = null;
  for (let it = 0; it < 14; it++) {
    const mid = (lo + hi) / 2;
    const r = at(mid);
    if (r) {
      lo = mid;
      best = r;
    } else hi = mid;
  }
  if (best && lo > 0) commit(lo, best);
  if (lo < 0.05 && perpInput === 0) nudge(state, axis, delta);
  return lo;
}

/** 모서리 보정: 막혔을 때 살짝 옆으로 비켜서면 지나갈 수 있으면 그쪽으로 조금 이동 */
function nudge(state: State, axis: 'x' | 'y', delta: number) {
  const h = state.hero;
  const size = heroSizeAt(state, h.x, h.y);
  const maxOff = CORNER_NUDGE * size;
  const stepLen = Math.abs(delta);
  const sign = Math.sign(delta);
  for (let o = 0.01; o <= maxOff + 1e-9; o += 0.01) {
    for (const s of [1, -1]) {
      const px = axis === 'x' ? h.x : h.x + s * o;
      const py = axis === 'x' ? h.y + s * o : h.y;
      if (!heroClearAt(state, px, py)) continue;
      const fx = axis === 'x' ? px + delta : px;
      const fy = axis === 'x' ? py : py + delta;
      const r = attemptHero(state, fx, fy, axis, sign);
      if (!r || r.length > 0) continue;
      const m = Math.min(o, stepLen);
      const mx = axis === 'x' ? h.x : h.x + s * m;
      const my = axis === 'x' ? h.y + s * m : h.y;
      if (heroClearAt(state, mx, my)) {
        h.x = mx;
        h.y = my;
      }
      return;
    }
  }
}

/** 대시가 유지되는 스텝 수 */
export const DASH_STEPS = Math.round(DASH_TIME / DT);

/** 대시로 더해지는 고유 속력: 남은 스텝이 left 일 때. 처음에 DASH_BOOST × HERO_SPEED, 끝에서 0 (제곱으로 감속) */
export function dashSpeed(left: number): number {
  const k = Math.max(0, left) / DASH_STEPS;
  return DASH_BOOST * HERO_SPEED * k * k;
}

/** 분해 속도 (몸/초, 주인공 고유시간 기준) */
export const hungerRate = (level: Level): number => 1 / (level.hunger?.time ?? HUNGER_TIME);

/** 지금 몸으로 버틸 수 있는 주인공 고유시간 (초) */
export const starveTime = (state: State): number => state.hero.body / hungerRate(state.level);

/** 대시 시작: 몸이 DASH_COST 만큼 즉시 분해되고, 이동 입력 방향(없으면 마지막 이동 방향)으로 속도가 더해진다 */
function startDash(state: State, input: Input) {
  const h = state.hero;
  if (!input.dash || !state.level.dash || h.dash > 0) return;
  const dx = Math.sign(input.dx) || 0, dy = Math.sign(input.dy) || 0;
  const [ux, uy] = dx !== 0 || dy !== 0 ? [dx, dy] : [h.dirX, h.dirY];
  const n = Math.hypot(ux, uy);
  if (!(n > 0)) return;
  h.dashX = ux / n;
  h.dashY = uy / n;
  h.dash = DASH_STEPS;
  h.body = Math.max(0, h.body - DASH_COST);
}

function moveHero(state: State, input: Input) {
  const dx = Math.sign(input.dx), dy = Math.sign(input.dy);
  const h = state.hero;
  h.moving = dx !== 0 || dy !== 0 || h.dash > 0;
  if (!h.moving) return;
  if (dx !== 0 || dy !== 0) {
    h.dirX = dx;
    h.dirY = dy;
  }
  // 고유 속력이 일정: 현재 위치의 계량 g_ij 로 g_ij v^i v^j = HERO_SPEED² 이 되는 좌표 속도로 움직인다
  let [mx, my] = heroStep(state, h.x, h.y, dx, dy);
  if (h.dash > 0) {
    // 대시: 대시 방향으로 고유 속력 dashSpeed 가 걷는 속도에 더해진다 (같은 계량으로 좌표 속도로 바꾼다)
    const [vx, vy] = coordVelocity(metricAt(state, h.x, h.y), h.dashX, h.dashY, dashSpeed(h.dash));
    mx += vx * DT;
    my += vy * DT;
    h.dash--;
  }
  moveAxis(state, 'x', mx, Math.sign(my));
  moveAxis(state, 'y', my, Math.sign(mx));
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

  // 1. 스위치 전환 (주인공 시간 0.5초에 걸쳐)
  const a = advanceSources(state.timeSrc);
  const b = advanceSources(state.spaceSrc);
  if (a || b) resolveOverlaps(state);

  // 2. 주인공 이동 (대시 포함)
  startDash(state, input);
  moveHero(state, input);
  const h = state.hero;
  // 주인공의 고유시간 DT 가 흐르는 동안의 좌표시간
  const dtCoord = coordTimeStep(state, h.x, h.y);
  const hr = heroRect(state);

  // 3. 주기 문
  for (const d of state.doors) {
    d.clock += properDt(state, d.x + d.w / 2, d.y + d.h / 2, dtCoord);
    const dr = doorRect(d);
    const occupied = overlaps(hr, dr) || state.boxes.some((bx) => overlaps(boxRect(state, bx), dr));
    if (doorScheduledOpen(d)) {
      d.isOpen = true;
      d.holding = false;
    } else if (occupied && d.isOpen) {
      d.holding = true;
    } else {
      d.isOpen = false;
      d.holding = false;
    }
  }

  // 4. 순찰 장애물 (지나는 위치의 T를 계속 따름)
  for (const p of state.patrols) {
    p.dist += p.speed * properDt(state, p.x, p.y, dtCoord);
    [p.x, p.y] = patrolPosAt(p.path, p.dist);
    if (overlaps(hr, patrolRect(p.x, p.y))) {
      state.status = 'failed';
      state.failReason = 'patrol';
    }
  }

  // 5. 씨앗·사과
  for (const f of state.fruits) {
    if (f.stage === 'eaten' || f.stage === 'rotten') continue;
    const pdt = properDt(state, f.x, f.y, dtCoord);
    if (f.stage === 'seed') {
      f.growLeft -= pdt;
      if (f.growLeft <= 0) {
        f.stage = 'apple';
        f.fresh = f.R + f.growLeft; // 넘친 시간만큼 이미 신선도가 줄어 있음
        f.growLeft = 0;
      }
    } else {
      f.fresh -= pdt;
    }
    if (f.stage === 'apple' && f.fresh <= 0) {
      f.stage = 'rotten';
      f.fresh = 0;
    }
  }
  let ate = 0;
  for (const f of state.fruits) {
    if (f.stage === 'apple' && overlaps(hr, fruitRect(f.x, f.y))) {
      f.stage = 'eaten';
      f.eatenRatio = f.fresh / f.R;
      ate++;
    }
  }
  // 분해(배고픔): 몸은 주인공 자신의 고유시간(스텝마다 DT)을 따라 줄고, 사과를 먹으면 회복된다
  h.body = Math.max(0, h.body - hungerRate(state.level) * DT);
  if (ate > 0) h.body = Math.min(1, h.body + ate * (state.level.hunger?.restore ?? HUNGER_RESTORE));
  if (state.status === 'playing' && state.fruits.some((f) => f.stage === 'rotten')) {
    state.status = 'failed';
    state.failReason = 'rotten';
  }

  // 6. 스위치
  for (const sw of state.switches) {
    const occ = switchOccupied(state, sw.x, sw.y);
    if (sw.kind === 'plate') sw.on = occ;
    else if (occ && !sw.occupied) sw.on = !sw.on;
    sw.occupied = occ;
  }
  applySwitchTargets(state, false);

  state.time += DT;
  state.steps++;

  if (state.status === 'playing' && state.fruits.length > 0 && state.fruits.every((f) => f.stage === 'eaten')) {
    state.status = 'won';
  }
  // 몸이 다 분해되면 게임 오버. 대시가 유지되는 동안은 유예되어, 그 사이에 사과를 먹으면 살아난다.
  if (state.status === 'playing' && h.body <= 0 && h.dash <= 0) {
    state.status = 'failed';
    state.failReason = 'starved';
  }
  return state;
}
