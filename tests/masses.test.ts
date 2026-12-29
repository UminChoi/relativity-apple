// 질량체: 느린 시간·빽빽한 공간·중력, 대시로 밀기, 탈출 한계, 사건의 지평선, 균열의 못, 우주의 균열.
import { describe, expect, it } from 'vitest';
import { binary, hole, LEVELS, neutron, planet, star } from '../src/levels/levels';
import { SOLUTIONS } from '../src/levels/solutions';
import { decodeInputs } from '../src/levels/replay';
import { fallOf } from '../src/render/analysis';
import { MASS_EXTENT, FLAME_TIME, flameDot, massDot, NEUTRON_TILT, RIFT_CRACK, riftTexture } from '../src/render/bodies';
import { blendState, capturePose } from '../src/render/interp';
import { TILE_PX } from '../src/render/pixel';
import { FRUIT_RADIUS, HERO_INERTIA, HERO_SPEED, SHOVE_DECEL, SHOVE_SPEED } from '../src/sim/constants';
import { massRadius, spaceAt, timeAt } from '../src/sim/field';
import { coordsAt, heroGrid } from '../src/render/grid';
import { eachDot, MassWarps } from '../src/render/masswarp';
import { dashLimit, gravityAt, walkLimit } from '../src/sim/gravity';
import { createState, step } from '../src/sim/sim';
import type { EntityDef, Input, Level, MassDef, State } from '../src/sim/types';
import { fruitSizeAt, heroFreeAt, heroSizeAt, hitsWalls, rectAt } from '../src/sim/world';
import { GALLERY, massLevel } from './fixtures/space';

const WAIT: Input = { dx: 0, dy: 0 }, LEFT: Input = { dx: -1, dy: 0 }, RIGHT: Input = { dx: 1, dy: 0 };
const DASH_L: Input = { dx: -1, dy: 0, dash: true }, DASH_R: Input = { dx: 1, dy: 0, dash: true };
const run = (s: State, n: number, i: Input = WAIT) => {
  for (let k = 0; k < n && s.status === 'playing'; k++) step(s, i);
  return s;
};
/** 배고픔 없이 규칙만 본다 */
const mk = (masses: MassDef[], at: [number, number], entities: EntityDef[] = []) => createState({ ...massLevel(masses, at, entities), hunger: { time: Infinity } });
const far: EntityDef = { type: 'apple', x: 23, y: 0.5, R: 1e6, pinned: true };
const X = 14, Y = 6.5;

describe('질량체 둘레의 장', () => {
  it.each([planet(X, Y), star(X, Y), neutron(X, Y), hole(X, Y)])('$kind: 표면에서 정한 세기이고, 멀어질수록 약해져 reach 에서 사라진다', (m) => {
    const s = mk([m], [1, 1]);
    const at = (d: number) => [timeAt(s, X - d, Y), spaceAt(s, X - d, Y), Math.hypot(...gravityAt(s, X - d, Y))];
    const [t, d, g] = at(m.radius);
    expect(t).toBeCloseTo(m.slow, 9);
    expect(d).toBeCloseTo(m.dense, 9);
    expect(g).toBeCloseTo(m.pull, 9);
    let prev = at(m.radius);
    for (let k = 1; k <= 10; k++) {
      const cur = at(m.radius + (m.reach * k) / 10);
      expect(cur[0]).toBeGreaterThan(prev[0]);
      expect(cur[1]).toBeLessThan(prev[1]);
      expect(cur[2]).toBeLessThan(prev[2]);
      prev = cur;
    }
    prev.forEach((v, i) => expect(v).toBeCloseTo([1, 1, 0][i], 12));
  });

  it('시간·공간·중력의 세기는 서로 독립이다', () => {
    const a = mk([star(X, Y, { slow: 0.2 })], [1, 1]), b = mk([star(X, Y)], [1, 1]);
    expect(timeAt(a, X - 2, Y)).toBeLessThan(timeAt(b, X - 2, Y));
    expect(spaceAt(a, X - 2, Y)).toBe(spaceAt(b, X - 2, Y));
    expect(gravityAt(a, X - 2, Y)).toEqual(gravityAt(b, X - 2, Y));
  });

  it('질량체가 없는 곳은 평탄하다', () => {
    const s = createState(LEVELS[0]);
    for (let x = 0; x < s.width; x++) expect([timeAt(s, x, 3), spaceAt(s, x, 3), ...gravityAt(s, x, 3)]).toEqual([1, 1, 0, 0]);
  });
});

describe('중력에서 벗어나기', () => {
  it('가만히 있으면 끌려가고, 항성의 표면에 닿으면 멈춘다 (다치지 않는다)', () => {
    const m = star(X, Y), s = run(mk([m], [X - 4, Y], [far]), 600);
    expect(s.status).toBe('playing');
    expect(X - s.hero.x).toBeCloseTo(m.radius + heroSizeAt(s, s.hero.x, s.hero.y) / 2, 2);
  });

  it('항성: 표면에서도 걸어서 벗어난다', () => {
    const m = star(X, Y);
    expect(m.pull).toBeLessThan(HERO_SPEED);
    expect(walkLimit(m)).toBeNull();
    const s = run(mk([m], [X - m.radius - 0.3, Y], [far]), 300, LEFT);
    expect(X - s.hero.x).toBeGreaterThan(m.radius + m.reach);
  });

  it('중성자별: 노란 선 안에서는 걸어서 못 나오고, 표면에서도 대시로는 나온다', () => {
    const m = neutron(X, Y), limit = walkLimit(m)!;
    expect(limit).toBeGreaterThan(m.radius);
    expect(dashLimit(m)).toBeNull();
    const inside = run(mk([m], [X - limit + 0.05, Y], [far]), 600, LEFT);
    expect(X - inside.hero.x).toBeLessThan(limit);
    const outside = mk([m], [X - limit - 0.05, Y], [far]);
    outside.hero.vx = -HERO_SPEED; // 이미 걷던 중. 멈춰 있었다면 속도가 붙는 동안 끌려가는 만큼 더 밖이어야 한다
    expect(X - run(outside, 600, LEFT).hero.x).toBeGreaterThan(m.radius + m.reach);
    const still = run(mk([m], [X - limit - 2 * HERO_SPEED * HERO_INERTIA, Y], [far]), 600, LEFT);
    expect(X - still.hero.x).toBeGreaterThan(m.radius + m.reach);
    const surface = run(mk([m], [X - m.radius, Y], [far]), 60); // 표면에 붙은 채로
    step(surface, DASH_L);
    run(surface, 300, LEFT);
    expect(X - surface.hero.x).toBeGreaterThan(m.radius + m.reach);
  });

  it('블랙홀: 빨간 선 안에서는 대시로도 못 나오고 지평선을 넘으면 게임 오버. 선 바로 밖에서는 대시로 나온다', () => {
    const m = hole(X, Y), walk = walkLimit(m)!, dash = dashLimit(m)!;
    expect(dash).toBeGreaterThan(m.radius);
    expect(walk).toBeGreaterThan(dash);
    const go = (d: number, first: Input) => {
      const s = mk([m], [X - d, Y], [far]);
      s.hero.vx = -HERO_SPEED; // 이미 걷던 중
      step(s, first);
      return run(s, 600, LEFT);
    };
    const lost = go(dash - 0.05, DASH_L);
    expect([lost.status, lost.failReason]).toEqual(['failed', 'swallowed']);
    expect(go(dash + 0.05, DASH_L).status).toBe('playing');
    expect(go(walk - 0.05, LEFT).failReason).toBe('swallowed');
    expect(go(walk + 0.05, LEFT).status).toBe('playing');
  });
});

describe('대시로 밀기', () => {
  /** 질량체의 표면에서 몸 사이의 틈이 gap 인 곳에서 대시해 밀고, 밀려난 거리를 잰다 */
  const shoved = (make: typeof planet, gap: number) => {
    const m = make(0, Y), s = mk([m], [-m.radius - 0.4 - gap, Y], [far]);
    step(s, DASH_R);
    run(s, 1500);
    return s.masses.length ? s.masses[0].x : Infinity;
  };

  it.each([[planet, 'planet'], [star, 'star'], [neutron, 'neutron']] as const)('%o: 대시로 닿으면 그 방향으로 미끄러지다 멈춘다. 처음 속력의 제곱에 비례하는 거리다', (make, kind) => {
    const m = make(2, Y), s = mk([m], [2 - m.radius - 1.2, Y], [far]);
    step(s, DASH_R);
    let v0 = 0;
    for (let k = 0; k < 1500; k++) {
      step(s, WAIT);
      v0 = Math.max(v0, s.masses[0].vx);
    }
    expect(v0).toBeGreaterThan(0);
    expect(v0).toBeLessThan(SHOVE_SPEED[kind]);
    // 부딪힌 스텝에 이미 한 스텝만큼 느려진 값을 쟀으므로 조금 더 간다
    expect(s.masses[0].x - 2).toBeGreaterThanOrEqual(v0 ** 2 / (2 * SHOVE_DECEL) - 1e-6);
    expect(s.masses[0].x - 2).toBeLessThan((v0 + SHOVE_DECEL / 60) ** 2 / (2 * SHOVE_DECEL) + 1e-6);
    expect(s.masses[0].y).toBe(Y);
    expect([s.masses[0].vx, s.masses[0].vy]).toEqual([0, 0]);
    // 장도 함께 옮겨 갔다
    expect(timeAt(s, s.masses[0].x, Y)).toBeCloseTo(m.slow, 9);
  });

  it('대시 직후에 부딪힐수록 많이 밀리고, 막바지에 부딪히면 거의 밀리지 않는다', () => {
    for (const make of [star, neutron]) {
      const d = [0.05, 1, 2, 2.6].map((gap) => shoved(make, gap));
      for (let k = 1; k < d.length; k++) expect(d[k]).toBeLessThan(d[k - 1]);
      expect(d[3]).toBeLessThan(d[0] * 0.2);
    }
  });

  it('행성은 대시 한 번에 화면의 절반 넘게 가고, 두 번이면 2초 안에 화면 밖으로 사라진다', () => {
    const s = mk([planet(3, Y)], [3 - 0.8 - 0.4 - 1, Y], [far]);
    step(s, DASH_R);
    run(s, 1200);
    expect(s.masses[0].x - 3).toBeGreaterThan(s.width / 2);
    // 끝나자마자 따라가 또 민다
    const t = mk([planet(3, Y)], [3 - 0.8 - 0.4 - 0.1, Y], [far]);
    step(t, DASH_R);
    run(t, 12, RIGHT);
    t.hero.x = t.masses[0].x - 0.8 - 0.4 - 0.1;
    step(t, DASH_R);
    run(t, 120, WAIT);
    expect(t.masses.length === 0 || t.masses[0].x > t.bounds.x1).toBe(true);
  });

  it('걸어서 부딪히면 밀리지 않고, 스치는 대시로도 밀리지 않는다', () => {
    const walk = run(mk([star(8, Y)], [5, Y], [far]), 200, RIGHT);
    expect(walk.masses[0].x).toBe(8);
    const graze = mk([star(8, Y)], [7.6, Y - 1.5], [far]);
    step(graze, DASH_R);
    run(graze, 200, RIGHT);
    expect(graze.masses[0].x).toBe(8);
  });

  it('블랙홀과 못 박힌 항성은 밀리지 않는다', () => {
    const pinned = mk([star(8, Y, { pinned: true })], [5.5, Y], [far]);
    step(pinned, DASH_R);
    run(pinned, 200);
    expect(pinned.masses[0].x).toBe(8);
    const h = mk([hole(8, Y)], [5.5, Y], [far]);
    step(h, DASH_R);
    run(h, 200);
    expect(h.masses[0].x).toBe(8);
    expect(h.failReason).toBe('swallowed');
  });

  it('밀린 항성은 균열, 다른 질량체, 못 박힌 사과 앞에서 멈춘다', () => {
    const shove = (masses: MassDef[], map?: string[], more: EntityDef[] = []) => {
      const s = createState({ ...massLevel(masses, [5.5, Y], [far, ...more]), ...(map && { map }), hunger: { time: Infinity } });
      step(s, DASH_R);
      return run(s, 300).masses[0];
    };
    const row = '.'.repeat(11) + '#' + '.'.repeat(12);
    const rift = shove([star(8, Y)], Array.from({ length: 13 }, () => row));
    expect(rift.x + 1.2).toBeLessThanOrEqual(11 + 1e-6);
    expect(rift.x).toBeGreaterThan(9.2);
    const two = shove([star(8, Y), star(12, Y, { pinned: true })]);
    expect(two.x).toBeLessThanOrEqual(12 - 2.4 * 0.7); // 서로의 공간장으로 작아진 만큼 더 다가간다
    expect(two.x).toBeGreaterThan(8.5);
    const nail = shove([star(8, Y)], undefined, [{ type: 'apple', x: 11, y: Y, R: 1e6, pinned: true }]);
    expect(nail.x + 1.2).toBeLessThan(11);
  });
});

describe('사과와 균열의 못', () => {
  it('못이 없으면 끌려가 빨려 들고(실패), 못이 박혀 있으면 제자리다', () => {
    const loose = run(mk([star(X, Y)], [1, 1], [{ type: 'apple', x: X - 3, y: Y, R: 1e6 }]), 6000);
    expect([loose.status, loose.failReason]).toEqual(['failed', 'burned']);
    const nailed = run(mk([hole(X, Y)], [1, 1], [{ type: 'apple', x: X - 2, y: Y, R: 1e6, pinned: true }]), 3000);
    expect(nailed.status).toBe('playing');
    expect(nailed.fruits[0].x).toBe(X - 2);
  });

  it('분석 화면의 "추락" 시간은 실제로 빨려 드는 시간과 같다', () => {
    const s = mk([star(X, Y)], [1, 1], [{ type: 'apple', x: X - 3, y: Y + 1, R: 1e6 }]);
    const want = fallOf(s, s.fruits[0])!.seconds;
    run(s, 6000);
    expect(s.time).toBeCloseTo(want, 1);
    expect(fallOf(mk([star(X, Y)], [1, 1], [far]), s.fruits[0])).toBeNull(); // 이미 사라진 사과
  });

  it('사과의 판정 크기는 그림과 같다: 주인공처럼 1 / S 로 작아진다', () => {
    const s = mk([hole(X, Y)], [1, 1]);
    expect(fruitSizeAt(s, 1, 1)).toBeCloseTo(FRUIT_RADIUS * 2, 12);
    expect(fruitSizeAt(s, X - 1.5, Y)).toBeCloseTo((FRUIT_RADIUS * 2) / spaceAt(s, X - 1.5, Y), 12);
  });
});

describe('보간', () => {
  it('질량체와 사과의 위치도 두 스텝 사이를 섞고, 시뮬레이션 상태는 바꾸지 않는다', () => {
    const s = mk([star(8, Y)], [6.2, Y], [far, { type: 'apple', x: 11, y: Y, R: 1e6 }]);
    step(s, DASH_R);
    while (s.masses[0].x === 8) step(s, RIGHT);
    const pose = capturePose(s), x0 = s.masses[0].x, a0 = s.fruits[1].x;
    step(s, WAIT);
    const before = JSON.stringify(s), mid = blendState(s, pose, 0.5);
    expect(mid.masses[0].x).toBeCloseTo((x0 + s.masses[0].x) / 2, 12);
    expect(mid.fruits[1].x).toBeCloseTo((a0 + s.fruits[1].x) / 2, 12);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('그림', () => {
  it('질량체: 표면 안쪽은 빈틈이 없고, 정한 범위 밖은 투명하다. 블랙홀의 안쪽은 완전히 검다', () => {
    for (const kind of ['planet', 'star', 'neutron', 'hole'] as const) for (let a = 0; a < 6.28; a += 0.4) for (const t of [0, 3.7]) {
      for (const d of [0, 0.5, 0.98]) expect(massDot(kind, d * Math.cos(a), d * Math.sin(a), t, 0.5)).not.toBeNull();
      const out = MASS_EXTENT[kind] + 0.01;
      expect(massDot(kind, out * Math.cos(a), out * Math.sin(a), t, 0.99)).toBeNull();
    }
    expect(massDot('hole', 0.5, 0.5, 1, 0.5)).toEqual([0, 0, 0]);
  });

  it('균열: 검은 속은 판정 안에만 있고, 밖으로는 보라색 금만 짧게 뻗는다. 균열이 없는 레벨에는 그림이 없다', () => {
    expect(riftTexture(createState(LEVELS[0]))).toBeNull();
    const s = createState(GALLERY), t = riftTexture(s)!;
    let inside = 0, cracks = 0, solidPx = 0;
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
      const wx = t.x0 + (x + 0.5) / TILE_PX, wy = t.y0 + (y + 0.5) / TILE_PX;
      const solid = hitsWalls(s, rectAt(wx, wy, 0.01));
      if (solid) solidPx++;
      const k = (y * t.w + x) * 4;
      if (t.data[k + 3] === 0) continue;
      if (solid) { inside++; continue; }
      cracks++;
      expect(t.data[k + 2]).toBeGreaterThan(t.data[k + 1] + 60); // 보라색
      const r = (RIFT_CRACK + 1) / TILE_PX;
      expect(hitsWalls(s, { x0: wx - r, y0: wy - r, x1: wx + r, y1: wy + r })).toBe(true);
    }
    expect(inside / solidPx).toBeGreaterThan(0.85); // 판정의 대부분을 덮는다
    expect(cracks).toBeGreaterThan(20);
    expect(cracks).toBeLessThan(inside * 0.05);
  });
});

describe('얇은 균열의 그림', () => {
  it('레벨 6: 반 칸 두께의 선반도 다 뜯겨 사라지지 않고, 부딪히는 자리에 이어진 선으로 보인다', () => {
    const t = riftTexture(createState(LEVELS[5]))!;
    // 왼쪽 끝의 조금만 빼고, 세로 줄마다 두께(10도트)의 절반은 칠해져 있다
    for (let x = Math.ceil(8.2 * TILE_PX); x < 11 * TILE_PX; x++) {
      let n = 0;
      for (let y = 5 * TILE_PX; y < 5.5 * TILE_PX; y++) if (t.data[((y - t.y0 * TILE_PX) * t.w + (x - t.x0 * TILE_PX)) * 4 + 3]) n++;
      expect(n, `x=${x / TILE_PX}`).toBeGreaterThanOrEqual(TILE_PX / 4);
    }
  });
});

describe('네 질량체의 성격', () => {
  const kinds = [planet(X, Y), star(X, Y), neutron(X, Y), hole(X, Y)];
  it('무거울수록 세게 끌고, 시간이 느리고, 공간이 빽빽하고, 덜 밀린다', () => {
    for (let k = 1; k < kinds.length; k++) {
      const a = kinds[k - 1], b = kinds[k];
      expect(b.pull).toBeGreaterThan(a.pull);
      expect(b.slow).toBeLessThan(a.slow);
      expect(b.dense).toBeGreaterThan(a.dense);
      expect(SHOVE_SPEED[b.kind]).toBeLessThan(SHOVE_SPEED[a.kind]);
    }
  });

  it('항성 옆에서는 바깥세상이 1.25배, 중성자별 옆에서는 2.5배 빠르다', () => {
    expect(1 / star(X, Y).slow).toBeCloseTo(1.25, 9);
    expect(1 / neutron(X, Y).slow).toBeCloseTo(2.5, 9);
  });

  it('움직이는 중에 또 밀면 속도가 더해진다', () => {
    const s = mk([star(8, Y)], [6.2, Y], [far]);
    step(s, DASH_R);
    run(s, 20, RIGHT);
    const v = s.masses[0].vx;
    expect(v).toBeGreaterThan(0);
    s.hero.x = s.masses[0].x - s.masses[0].def.radius - 0.4;
    s.hero.dash = 0;
    step(s, DASH_R);
    step(s, WAIT);
    expect(s.masses[0].vx).toBeGreaterThan(v + SHOVE_SPEED.star * 0.7);
  });

  it('사과는 행성에 얹혀 멈추고, 항성에서 불타고, 중성자별에서 부서지고, 블랙홀에 삼켜진다', () => {
    const fall = (m: MassDef) => run(mk([m], [1, 1], [{ type: 'apple', x: X - m.radius - 1, y: Y, R: 1e6 }]), 6000);
    const p = fall(planet(X, Y));
    expect(p.status).toBe('playing');
    expect(X - p.fruits[0].x).toBeCloseTo(0.8 + fruitSizeAt(p, p.fruits[0].x, Y) / 2, 2);
    expect(fall(star(X, Y)).failReason).toBe('burned');
    expect(fall(neutron(X, Y)).failReason).toBe('crushed');
    expect(fall(hole(X, Y)).failReason).toBe('lost');
  });
});

describe('질량체끼리', () => {
  const drift = (a: MassDef, b: MassDef, n = 600) => run(mk([a, b], [1, 1], [far]), n);
  it('무거운 쪽만 가벼운 쪽을 끈다. 끌려간 것은 표면에 닿아 멈춘다', () => {
    for (const [heavy, light] of [[star, planet], [neutron, planet], [neutron, star]]) {
      const a = heavy(12, Y), b = light(12 + a.radius + 2.2, Y);
      const s = drift(a, b, 6000);
      expect(s.masses[0].x).toBe(12);
      expect(s.masses[1].x).toBeLessThan(b.pos[0]);
      const touch = massRadius(s.masses[0]) + massRadius(s.masses[1]);
      expect(s.masses[1].x - 12).toBeGreaterThanOrEqual(touch - 0.02);
      expect(s.masses[1].x - 12).toBeLessThan(touch + 0.1);
    }
  });

  it('같은 종류끼리는 서로 끌려가 표면이 맞닿아 멈춘다. 블랙홀끼리는 하나로 합쳐진다', () => {
    for (const make of [planet, star, neutron]) {
      const [a, b] = drift(make(10, Y), make(13, Y), 6000).masses;
      expect(a.x).toBeGreaterThan(10);
      expect(b.x).toBeLessThan(13);
      expect(b.x - a.x).toBeGreaterThanOrEqual(massRadius(a) + massRadius(b) - 0.02);
      expect(b.x - a.x).toBeLessThan(massRadius(a) + massRadius(b) + 0.1);
    }
    expect(drift(hole(8, Y), hole(14, Y), 6000).masses.length).toBe(1);
  });

  const pair = () => binary(neutron, X, Y, 2, 3.5);
  it('쌍성계: 서로 마주 본 채 같은 거리로 돌고, 들러붙지 않는다. 한 바퀴는 자기 시간으로 period 초', () => {
    const s = mk(pair(), [1, 1], [far]);
    const k0 = s.masses[0].y;
    while (s.masses[0].clock < 3.5 && s.steps < 6000) {
      step(s, WAIT);
      const [a, b] = s.masses;
      expect(Math.hypot(a.x - X, a.y - Y)).toBeCloseTo(2, 6);
      expect(a.x + b.x).toBeCloseTo(2 * X, 6);
      expect(a.y + b.y).toBeCloseTo(2 * Y, 6);
    }
    expect(Math.abs(s.masses[0].y - k0)).toBeLessThan(0.1);
    expect(s.masses[0].x).toBeGreaterThan(X + 1.9);
  });

  it('한 별을 밀면 공전이 깨지고, 두 별은 서로 끌려 붙는다', () => {
    const s = mk(pair(), [X - 3.2, Y], [far]);
    step(s, DASH_R);
    for (let k = 0; k < 60 && s.masses[0].orbiting; k++) step(s, RIGHT);
    expect(s.masses.map((m) => m.orbiting)).toEqual([false, false]);
    s.hero.x = 1; // 멀리서 지켜본다
    s.hero.y = 1;
    s.hero.dash = 0;
    run(s, 600);
    const [a, b] = s.masses;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(a.def.radius + b.def.radius + 0.1);
  });

  it('공전하는 길이 균열에 막히면 공전이 깨진다', () => {
    const level = massLevel(pair(), [1, 1], [far]);
    const map = level.map.map((r, y) => (y >= Y - 1 && y < Y + 5 ? r.slice(0, X + 2) + '##' + r.slice(X + 4) : r));
    const s = run(createState({ ...level, hunger: { time: Infinity }, masses: binary(neutron, X, Y, 2, 3.5, -Math.PI / 2), map }), 900);
    expect(s.masses.some((m) => m.orbiting)).toBe(false);
  });

  it('블랙홀은 다른 질량체에 끌려가지 않고, 닿은 것을 삼킨다. 삼켜진 것의 장은 서서히 사라진다', () => {
    for (const make of [planet, star, neutron]) {
      const s = mk([hole(12, Y), make(15.5, Y)], [1, 1], [far]);
      let last = Infinity, shrank = false;
      for (let k = 0; k < 6000 && s.masses.length > 1; k++) {
        step(s, WAIT);
        const m = s.masses[1];
        if (!m) break;
        if (m.scale < 1) shrank = true;
        expect(m.scale).toBeLessThanOrEqual(last);
        last = m.scale;
      }
      expect(shrank).toBe(true);
      expect(last).toBeLessThan(0.1);
      expect(s.masses.map((m) => m.def.kind)).toEqual(['hole']);
      expect(s.masses[0].x).toBe(12);
      expect(s.status).toBe('playing');
    }
  });

  it('못 박힌 질량체는 끌려가지 않는다', () => {
    const s = drift(hole(12, Y), star(16, Y, { pinned: true }), 3000);
    expect(s.masses[1].x).toBe(16);
  });
});

describe('질량체가 받는 공간장', () => {
  it('혼자 있으면 크기도 모양도 그대로다. 자기 자신이 만든 장은 받지 않는다', () => {
    for (const make of [planet, star, neutron, hole]) {
      const s = mk([make(X, Y)], [1, 1]);
      expect(s.masses[0].fit).toBe(1);
      expect(new MassWarps().get(s, 0)).toBeNull();
    }
  });

  it('다른 질량체 곁에서는 주인공·사과와 같은 규칙(1 / S)으로 작아진다', () => {
    const s = mk([star(X - 3, Y), hole(X, Y)], [1, 1]), only = mk([hole(X, Y)], [1, 1]);
    expect(s.masses[0].fit).toBeCloseTo(1 / spaceAt(only, X - 3, Y), 12);
    expect(massRadius(s.masses[0])).toBeCloseTo(1.2 / spaceAt(only, X - 3, Y), 12);
  });

  it('무거운 쪽도 가벼운 쪽의 영향을 받지만 더 조금만 받는다. 블랙홀만은 크기가 변하지 않는다', () => {
    for (const [light, heavy] of [[planet, star], [star, neutron], [planet, neutron]] as const) {
      const [a, b] = mk([light(X - 2, Y), heavy(X, Y)], [1, 1]).masses;
      expect(b.fit).toBeLessThan(1);
      expect(a.fit).toBeLessThan(b.fit);
    }
    for (const light of [planet, star, neutron]) expect(mk([light(X - 2.5, Y), hole(X, Y)], [1, 1]).masses[1].fit).toBe(1);
    expect(mk([hole(X - 4, Y), hole(X, Y)], [1, 1]).masses[1].fit).toBeLessThan(1);
  });

  it('빽빽한 곳에서는 대시로 밀어도 좌표로 덜 간다', () => {
    const after = (extra: MassDef[]) => {
      const s = mk([neutron(8, Y, { pull: 0 }), ...extra], [7, Y], [far]);
      step(s, DASH_R);
      run(s, 30);
      return s.masses[0].x - 8;
    };
    // 시간과 중력은 없고 공간만 빽빽하게 하는 별을 곁에 둔다
    const crowded = after([neutron(9, Y + 3, { slow: 1, pull: 0, dense: 3, reach: 8, pinned: true })]);
    expect(crowded).toBeGreaterThan(0.05);
    expect(crowded).toBeLessThan(after([]) * 0.8);
  });

  it('그림은 사과·배경과 같은 격자 변환으로 휜다: 자기를 뺀 장의 격자 좌표 그대로이고, 중심의 크기는 판정과 같다', () => {
    const s = mk([star(X - 3, Y), hole(X, Y)], [X - 6, Y - 4]), warps = new MassWarps();
    s.masses.forEach((m, i) => {
      const w = warps.get(s, i)!, g = heroGrid({ ...s, masses: s.masses.filter((o) => o !== m) });
      const S = spaceAt({ ...s, masses: s.masses.filter((o) => o !== m) }, m.x, m.y), r = massRadius(m), [u0, v0] = coordsAt(g, m.x, m.y);
      expect(w(0, 0)).toEqual([0, 0]);
      let bent = 0;
      for (let k = 0; k < 24; k++) {
        const dx = Math.cos((k * Math.PI) / 12) * r, dy = Math.sin((k * Math.PI) / 12) * r, [u, v] = w(dx, dy), [gu, gv] = coordsAt(g, m.x + dx, m.y + dy);
        // 두 배 성긴 격자로 풀어도 배경 격자와 거의 같다
        expect(Math.abs(u - (gu - u0) / (r * S))).toBeLessThan(0.06);
        expect(Math.abs(v - (gv - v0) / (r * S))).toBeLessThan(0.06);
        bent = Math.max(bent, Math.abs(Math.hypot(u, v) - 1));
      }
      expect(bent).toBeGreaterThan(0.1); // 무거운 쪽도, 블랙홀도 휜다
    });
  });

  it('도트마다의 자리를 간격을 두고 계산해도 직접 계산한 것과 같고, 그림에 드는 도트를 빠뜨리지 않는다', () => {
    const s = mk([star(X - 3, Y), hole(X, Y)], [X - 6, Y - 4]), w = new MassWarps().get(s, 1)!, scale = 16, N = 100, got = new Set<number>();
    eachDot(w, scale, 1.38, -N / 2, -N / 2, N, N, (x, y, u, v) => {
      const [eu, ev] = w((x + 0.5 - N / 2) / scale, (y + 0.5 - N / 2) / scale);
      expect(Math.hypot(u - eu, v - ev)).toBeLessThan(0.05);
      got.add(y * N + x);
    });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(...w((x + 0.5 - N / 2) / scale, (y + 0.5 - N / 2) / scale)) < 1.38) expect(got.has(y * N + x)).toBe(true);
  });

  it('주인공이 움직이는 동안 그림이 튀지 않는다', () => {
    const s = mk([star(X - 3, Y), hole(X, Y)], [X - 6, Y - 4]), warps = new MassWarps();
    let was: number[] | null = null;
    for (let n = 0; n < 60; n++) {
      s.hero.x += 0.08;
      const now = [0, 1].flatMap((i) => { const w = warps.get(s, i)!, r = massRadius(s.masses[i]); return [w(r, 0), w(0, r), w(-r, 0), w(0, -r)].flat(); });
      if (was) now.forEach((v, k) => expect(Math.abs(v - was![k])).toBeLessThan(0.12));
      was = now;
    }
  });
});

describe('중성자별의 그림', () => {
  it('빛줄기는 언제나 자전축을 따라서만 뻗는다', () => {
    for (let t = 0; t < 6; t += 0.37) for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2, d = 2.8;
      const across = Math.abs(d * Math.cos(a) * Math.cos(NEUTRON_TILT) + d * Math.sin(a) * Math.sin(NEUTRON_TILT));
      if (across > 0.45) expect(massDot('neutron', d * Math.cos(a), d * Math.sin(a), t, 0.99)).toBeNull();
    }
    for (let t = 0; t < 6; t += 0.37) for (const s of [1, -1]) expect(massDot('neutron', -s * 2.8 * Math.sin(NEUTRON_TILT), s * 2.8 * Math.cos(NEUTRON_TILT), t, 0.5)).not.toBeNull();
  });
});

describe('불타는 사과의 불꽃', () => {
  it('붙는 순간에는 없고, 타오르다가 FLAME_TIME 에 꺼진다. 위로 더 길다', () => {
    const count = (t: number, up?: boolean) => {
      let n = 0;
      for (let v = -3.5; v <= 1.5; v += 0.1) for (let u = -2; u <= 2; u += 0.1) if ((up === undefined || up === v < 0) && flameDot(u, v, t, 0.5)) n++;
      return n;
    };
    expect(count(0)).toBe(0);
    expect(count(0.4)).toBeGreaterThan(100);
    expect(count(0.4, true)).toBeGreaterThan(count(0.4, false));
    expect(count(FLAME_TIME)).toBe(0);
  });
});

describe('레벨', () => {
  it('레벨 2: 가만히 있거나 똑바로 가면 사과가 불탄다. 여유는 1초 넘게 있다', () => {
    const burn = run(createState(LEVELS[1]), 3000);
    expect(burn.failReason).toBe('burned');
    expect(run(createState(LEVELS[1]), 3000, RIGHT).failReason).toBe('burned');
    expect(burn.time - decodeInputs(SOLUTIONS[2]).length / 60).toBeGreaterThan(1);
  });

  it('레벨 3: 행성을 밀지 않으면 어느 쪽으로도 균열을 지날 수 없다', () => {
    const s = createState(LEVELS[2]);
    for (let j = s.bounds.y0; j < s.bounds.y1; j++) expect(hitsWalls(s, rectAt(10, j + 0.5, 0.8)), `y=${j}`).toBe(j !== 4 && j !== 5);
    for (const dy of [-1, 0, 1]) {
      const t = createState({ ...LEVELS[2], hunger: { time: Infinity }, entities: [LEVELS[2].entities[0]] });
      run(t, 400, { dx: 1, dy });
      run(t, 400, { dx: 1, dy: -dy });
      expect(t.hero.x).toBeLessThan(9.2);
    }
  });

  it('레벨 4: 쌍성계의 두 별 사이는 걸어서 지날 수 있지만, 곧게 가면 대시를 세 번까지 언제 써도 돌아가는 것보다 사과가 훨씬 많이 늙는다', () => {
    const L4 = LEVELS[3];
    const long = { ...L4, entities: L4.entities.map((e) => (e.type === 'apple' ? { ...e, R: 100 } : e)) };
    const aged = (dashes: number[]) => {
      const s = createState(long);
      for (let k = 0; k < 900 && s.status === 'playing'; k++) {
        const off = 7.5 - s.hero.y; // 별 사이를 지난 뒤에는 사과의 높이로 맞춘다
        step(s, { dx: 1, dy: s.hero.x > 14 && Math.abs(off) > 0.1 ? Math.sign(off) : 0, dash: dashes.includes(k) });
      }
      return s.status === 'won' ? 100 - s.fruits[0].fresh : Infinity;
    };
    const R = L4.entities.find((e) => e.type === 'apple')!.R!;
    expect(aged([])).toBeLessThan(Infinity); // 갇히는 것이 아니라 늦는 것이다
    expect(aged([])).toBeGreaterThan(R * 1.5);
    for (let a = 60; a <= 180; a += 20) for (let b = a + 30; b <= 240; b += 20) for (let c = b + 30; c <= 270; c += 20) expect(aged([a, b, c])).toBeGreaterThan(R * 1.1);
    const s = createState(L4);
    for (const i of decodeInputs(SOLUTIONS[4])) step(s, i);
    expect(R - s.fruits[0].eatenRatio! * R).toBeLessThan(R * 0.75);
  });

  it('레벨 5: 첫 사과를 먹으면 걸어서는 어느 방향으로도 나올 수 없고, 별을 비켜 대시하면 나온다', () => {
    const dirs = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy }))).filter((d) => d.dx || d.dy);
    const limit = walkLimit(LEVELS[4].masses![0])!;
    // 먹은 뒤 dir 로 (dash 면 대시해서) 나아가, 걸어서 벗어날 수 있는 곳까지 나왔는가
    const escapes = (dir: { dx: number; dy: number }, dash: boolean) => {
      const s = createState({ ...LEVELS[4], hunger: { time: Infinity } });
      while (s.fruits[0].stage !== 'eaten' && s.steps < 400) step(s, RIGHT);
      expect(s.fruits[0].stage).toBe('eaten');
      for (let k = 0; k < 240 && s.status === 'playing'; k++) {
        step(s, { ...dir, dash: dash && k === 0 });
        if (Math.hypot(s.hero.x - s.masses[0].x, s.hero.y - s.masses[0].y) > limit) return true;
      }
      return false;
    };
    for (const d of dirs) expect(escapes(d, false), `걷기 ${d.dx},${d.dy}`).toBe(false);
    for (const d of dirs) if (d.dx === -1 || d.dx === 0) expect(escapes(d, true), `대시 ${d.dx},${d.dy}`).toBe(true);
  });

  it('레벨 6: 하나뿐인 틈은 중성자별을 균열 가까이 밀어야 지날 수 있다. 균열은 공간이 빽빽해져도 그대로다', () => {
    const L6 = LEVELS[5], star6 = L6.masses![0];
    const at = (x: number | null) => createState({ ...L6, masses: x === null ? [] : [{ ...star6, pos: [x, star6.pos[1]] }] });
    const open = (s: State) => {
      for (let x = 10.7; x <= 12.3; x += 0.1) if (!heroFreeAt(s, x, 4.75)) return false;
      return true;
    };
    expect(open(at(null))).toBe(false);
    expect(open(createState(L6))).toBe(false);
    expect(open(at(9))).toBe(false);
    expect(open(at(10.4))).toBe(true);
    // 틈의 폭은 별이 어디 있든 0.5타일이다
    for (const s of [at(null), at(10.4)]) expect([4.4, 4.51, 4.99, 5.1].map((y) => hitsWalls(s, rectAt(11.5, y, 0.001)))).toEqual([true, false, false, true]);
    // 별을 붙여도 균열을 지나는 다른 길은 없다
    const s = at(10.4);
    for (let y = s.bounds.y0 + 0.5; y < s.bounds.y1; y += 0.25) if (y < 4.5 || y > 5) expect(heroFreeAt(s, 11.5, y), `y=${y}`).toBe(false);
  });

  it('레벨 6: 별에 바짝 붙어 대시하면 한 번에, 멀리서 대시하면 한 번으로는 모자란다', () => {
    const push = (gap: number) => {
      const s = createState(LEVELS[5]);
      while (s.masses[0].x - s.hero.x > gap) step(s, RIGHT);
      step(s, DASH_R);
      return run(s, 120).masses[0].x;
    };
    expect(push(0.85)).toBeGreaterThan(9.9);
    expect(push(1.6)).toBeLessThan(9.3);
  });

  it('레벨 7: 안쪽 사과를 먹으면 대시로도 나올 수 없다. 바깥 사과를 먼저 먹는 순서만 남는다', () => {
    const L7 = LEVELS[6], h = L7.masses![0], inner = L7.entities.find((e) => e.type === 'apple' && e.pinned)!;
    const s0 = createState(L7), size = (heroSizeAt(s0, inner.x, inner.y) + fruitSizeAt(s0, inner.x, inner.y)) / 2;
    // 사과에 닿는 가장 바깥 자리(대각선)도 대시로 탈출 한계보다 한참 안쪽이다
    expect(Math.hypot(inner.x - h.pos[0], inner.y - h.pos[1]) + size * Math.SQRT2 * 1.2).toBeLessThan(dashLimit(h)! - 1);
    for (let k = 0; k < 8; k++) {
      const s = createState({ ...L7, hunger: { time: Infinity } });
      while (s.fruits[0].stage !== 'eaten' && s.steps < 400) step(s, RIGHT);
      expect(s.fruits[0].stage).toBe('eaten');
      const dir = { dx: Math.round(Math.cos((k * Math.PI) / 4)), dy: Math.round(Math.sin((k * Math.PI) / 4)) };
      for (let i = 0; i < 600 && s.status === 'playing'; i++) step(s, { ...dir, dash: true });
      expect(s.failReason, `${dir.dx},${dir.dy}`).toBe('swallowed');
    }
  });

  it('레벨 7: 안쪽 사과는 신선도가 3초뿐이지만 시간이 거의 멈춰 있어, 정답이 훨씬 오래 걸려도 썩지 않는다', () => {
    const L7 = LEVELS[6], s = createState(L7);
    for (const i of decodeInputs(SOLUTIONS[7])) step(s, i);
    expect(s.status).toBe('won');
    expect(s.time).toBeGreaterThan(3 * 3);
    expect(s.fruits[0].eatenRatio).toBeGreaterThan(0.3);
    expect(s.fruits[1].eatenRatio).toBeGreaterThan(0.3);
  });

  /** 레벨 8 에서 (x, y) 로부터 dir 로 대시하고 10초 기다린 뒤 */
  const shove8 = (x: number, y: number, dx: number, dy: number, extra: Partial<Level> = {}) => {
    const L8 = { ...LEVELS[7], hunger: { time: Infinity }, ...extra };
    const s = createState({ ...L8, entities: L8.entities.map((e) => (e.type === 'player' ? { ...e, x, y } : { ...e, R: 1e6 })) });
    step(s, { dx, dy, dash: true });
    for (let k = 0; k < 40; k++) step(s, { dx, dy });
    s.hero.x = 3; // 별을 따라가지 않게 비켜 둔다
    s.hero.y = 4.5;
    return run(s, 600);
  };
  const gapFree = (s: State) => {
    for (let x = 12.2; x <= 14.5; x += 0.1) if (![4.35, 4.5, 4.65].some((y) => heroFreeAt(s, x, y) && s.masses.every((m) => Math.hypot(m.x - x, m.y - y) >= m.def.radius + heroSizeAt(s, x, y) / 2))) return false;
    return true;
  };

  it('레벨 8: 항성은 가만히 두면 틈을 막은 채 그대로고, 블랙홀 쪽으로 밀 때만 삼켜져 길이 열린다', () => {
    const still = run(createState({ ...LEVELS[7], hunger: { time: Infinity }, entities: [LEVELS[7].entities[0]] }), 1200);
    expect(still.masses.map((m) => [m.x, m.y])).toEqual(LEVELS[7].masses!.map((m) => m.pos));
    expect(gapFree(still)).toBe(false);
    const down = shove8(9.5, 3, 1, 1);
    expect(down.masses.map((m) => m.def.kind)).toEqual(['hole']);
    expect(gapFree(down)).toBe(true);
    // 앞으로, 그리고 통로 안에서 위·왼쪽으로 미는 것으로는 열리지 않는다
    for (const [x, y, dx, dy] of [[9.8, 4.5, 1, 0], [10, 3.5, 1, 0], [11.79, 6.4, 0, -1], [11, 6.3, 1, -1], [12.6, 6, -1, -1]]) {
      const s = shove8(x, y, dx, dy);
      expect(s.masses.length, `${x},${y}`).toBe(2);
      expect(gapFree(s), `${x},${y}`).toBe(false);
    }
  });

  it('레벨 8: 틈에 살짝 파고든 항성도, 끼지 않고 다시 밀어낼 수 있다', () => {
    const s = createState({ ...LEVELS[7], hunger: { time: Infinity } });
    s.masses[0].x = 11.86; // 둥근 몸이 틈의 모서리 사이로 살짝 파고든 자리
    s.hero.x = 9.6;
    s.hero.y = 3.1;
    step(s, { dx: 1, dy: 1, dash: true });
    run(s, 60);
    expect(s.masses[0].y).toBeGreaterThan(5.5);
  });
});
