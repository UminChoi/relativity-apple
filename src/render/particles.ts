// 별똥별처럼 가끔 하나씩 나타나 짧게 지나가고 사라지는 입자 (시간의 흐름). 각 입자의 속도·수명·쉬는 시간은 T(입자 위치) / T(주인공 위치)에 비례해 흐른다.
// 표시용이므로 시뮬레이션 상태에는 들어가지 않는다 (자체 난수 사용).
// 개수는 화면 기준으로 정해져 있다(COUNT 개): 맵이 크든 작든, 화면이 축소되든 화면에 보이는 것은 언제나 COUNT 개 이하이고,
// 입자마다 사라진 뒤 한참 쉬었다가(GAP) 다시 나타나므로 대개는 0~1개만 보인다.
// 입자는 맵 안에 갇혀 있지 않다: 화면에 보이는 범위 전체(맵 밖의 열린 공간, 경계벽 너머)에 고르게 생긴다.
import { DT } from '../sim/constants';
import { lapseAt } from '../sim/metric';
import type { State } from '../sim/types';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 마지막으로 계산한 속도 비율 (그릴 때 꼬리 길이에 사용) */
  ratio: number;
  /** 나타난 뒤 흐른 자기 시간 (초): 주인공의 시간 dt 동안 dt × ratio 만큼 간다. 음수면 아직 나타나지 않고 쉬는 중 (0 이 되면 나타난다) */
  age: number;
  /** 수명 (자기 시간, 초). age 가 여기에 이르면 사라지고 다른 곳에서 다시 생긴다 */
  life: number;
  /** 태어난 뒤 흐른 주인공의 시간 (초). 시간이 거의 멈춘 곳에 생긴 입자가 영영 남지 않게 하는 데만 쓴다 */
  seen: number;
}

/** 월드의 사각형 (화면에 보이는 범위) */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Particles {
  list: Particle[];
  /** 입자가 생기는 범위: 마지막으로 본 화면 */
  rect: Rect;
  rnd: () => number;
}

/** 입자 수: 화면에 보이는 것은 언제나 이 수 이하 */
export const COUNT = 3;
/** 사라진 뒤 다시 나타나기까지 쉬는 시간의 범위 (자기 시간, 초). 입자마다, 번번이 다르다 */
export const GAP_MIN = 1.5;
export const GAP_MAX = 7;
/** 수명의 범위 (자기 시간, 초) */
export const LIFE_MIN = 0.6;
export const LIFE_MAX = 1.5;
/** 수명 중 서서히 나타나는 구간과 서서히 사라지는 구간의 비율 (각각) */
export const FADE = 0.3;
/** 밝기의 단계 수 (도트 그림답게 끊어서 변한다) */
export const FADE_STEPS = 4;
/** 주인공의 시간으로 이만큼 지나면 수명이 남았어도 사라진다 (블랙홀 곁처럼 시간이 거의 멈춘 곳) */
export const SEEN_MAX = 24;
/** 새 자리를 고를 때 뽑아 보는 후보 수 */
const CANDIDATES = 8;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 입자의 밝기 (0~1, FADE_STEPS 단계): 서서히 나타남 → 유지 → 서서히 사라짐. 수명이 끝나면 0.
 */
export function particleAlpha(age: number, life: number): number {
  if (!(age >= 0) || age >= life) return 0;
  const f = age / life;
  const a = f < FADE ? f / FADE : f > 1 - FADE ? (1 - f) / FADE : 1;
  return Math.min(1, Math.ceil(a * FADE_STEPS + 1e-9) / FADE_STEPS);
}

/**
 * 입자 하나를 사각형 안의 새 자리에 다시 태어나게 한다.
 * 자리는 고르게 뽑은 후보들 중에서 그 자리의 시간 흐름(N)에 비례하는 확률로 고른다: 시간이 느린 곳에서는 입자가 오래 살므로(수명이 자기 시간 기준)
 * 덜 자주 태어나야 화면의 어디서나 입자 수가 같다 (태어나는 빈도 ∝ N, 사는 시간 ∝ 1 / N).
 */
function respawn(p: Particle, state: State, rect: Rect, rnd: () => number): void {
  let total = 0, bx = 0, by = 0;
  for (let k = 0; k < CANDIDATES; k++) {
    const x = rect.x0 + rnd() * (rect.x1 - rect.x0), y = rect.y0 + rnd() * (rect.y1 - rect.y0);
    const wgt = Math.max(0, lapseAt(state, x, y)) + 1e-9;
    total += wgt;
    if (rnd() * total < wgt) {
      bx = x;
      by = y;
    }
  }
  const ang = rnd() * Math.PI * 2;
  const sp = 1.2 + rnd() * 1.2; // 타일/초 (비율 1일 때). 짧은 수명 동안 한두 타일을 지나간다
  p.x = bx;
  p.y = by;
  p.vx = Math.cos(ang) * sp;
  p.vy = Math.sin(ang) * sp;
  p.life = LIFE_MIN + rnd() * (LIFE_MAX - LIFE_MIN);
  // 새 자리에서 한참 쉬었다가 나타난다 (쉬는 시간도 그 자리의 시간으로 흐른다)
  p.age = -(GAP_MIN + rnd() * (GAP_MAX - GAP_MIN));
  p.seen = 0;
  p.ratio = lapseAt(state, bx, by) / lapseAt(state, state.hero.x, state.hero.y);
}

/** 기본 범위: 주인공이 갈 수 있는 범위 전체 (보이지 않는 경계벽까지) */
const defaultRect = (state: State): Rect => ({ ...state.bounds });

/**
 * 입자 COUNT 개를 사각형(화면에 보이는 범위) 안에 고르게 놓는다. 레벨마다 언제나 같은 배치.
 * 나이는 저마다 다르게 시작한다 (한꺼번에 나타났다 한꺼번에 사라지지 않게). count 는 테스트에서 분포를 볼 때만 바꾼다.
 */
export function makeParticles(state: State, rect: Rect = defaultRect(state), count = COUNT): Particles {
  const rnd = mulberry32(state.level.id * 7919 + 13);
  const list: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const p: Particle = { x: 0, y: 0, vx: 0, vy: 0, ratio: 1, age: 0, life: 1, seen: 0 };
    respawn(p, state, rect, rnd);
    // 쉬는 시간과 수명을 합친 한 바퀴의 어디쯤에서 시작할지를 저마다 다르게
    p.age += rnd() * (p.life - p.age);
    list.push(p);
  }
  return { list, rect: { ...rect }, rnd };
}

/**
 * 시뮬레이션 한 스텝(주인공 시간 DT)만큼 입자를 움직이고 나이를 먹인다. 일시정지 중에는 호출하지 않는다.
 * rect: 지금 화면에 보이는 범위. 수명이 끝났거나 화면 밖으로 나간 입자는 화면 안의 다른 곳에서 다시 태어난다.
 */
export function stepParticles(ps: Particles, state: State, rect: Rect = ps.rect) {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  ps.rect = { ...rect };
  for (const p of ps.list) {
    if (p.age >= p.life || p.seen >= SEEN_MAX || p.x < rect.x0 || p.x > rect.x1 || p.y < rect.y0 || p.y > rect.y1) respawn(p, state, rect, ps.rnd);
    p.ratio = lapseAt(state, p.x, p.y) / heroT;
    if (p.age >= 0) {
      // 나타나 있는 동안에만 움직인다 (쉬는 동안에는 나타날 자리에서 기다린다)
      p.x += p.vx * p.ratio * DT;
      p.y += p.vy * p.ratio * DT;
    }
    p.age += p.ratio * DT;
    p.seen += DT;
  }
}

/** 주인공만 움직였을 때에도 비율이 즉시 반영되도록 다시 계산 */
export function refreshRatios(ps: Particles, state: State) {
  const heroT = lapseAt(state, state.hero.x, state.hero.y);
  for (const p of ps.list) p.ratio = lapseAt(state, p.x, p.y) / heroT;
}

/**
 * 멈춰 있는 동안(분석 화면) 화면이 옮겨지거나 축소·확대되면, 입자를 예전 화면에서의 자리 그대로 새 화면에 옮겨 놓는다.
 * 시간이 멈춰 있어 새로 태어날 수 없으므로, 이렇게 해야 축소한 화면에서도 입자가 가운데에 몰려 있지 않고 수도 그대로다.
 */
export function refitParticles(ps: Particles, rect: Rect): void {
  const o = ps.rect;
  if (o.x0 === rect.x0 && o.y0 === rect.y0 && o.x1 === rect.x1 && o.y1 === rect.y1) return;
  const sx = (rect.x1 - rect.x0) / (o.x1 - o.x0), sy = (rect.y1 - rect.y0) / (o.y1 - o.y0);
  for (const p of ps.list) {
    p.x = rect.x0 + (p.x - o.x0) * sx;
    p.y = rect.y0 + (p.y - o.y0) * sy;
  }
  ps.rect = { ...rect };
}
