// 화면 보간: 시뮬레이션은 1/60초 고정 스텝이라 화면 주사율과 어긋나면 움직임이 미세하게 끊겨 보인다.
// 직전 스텝과 현재 스텝 사이를 섞은 "그리기용 상태"를 만들어 쓴다. 시뮬레이션 상태는 건드리지 않는다.
import type { State } from '../sim/types';

/** 한 스텝 전의 위치들 */
export interface Pose {
  hx: number;
  hy: number;
  /** 위치와 크기 배율 (Mass.fit) */
  masses: [number, number, number][];
  fruits: [number, number][];
}

export function capturePose(s: State): Pose {
  return { hx: s.hero.x, hy: s.hero.y, masses: s.masses.map((m) => [m.x, m.y, m.fit]), fruits: s.fruits.map((f) => [f.x, f.y]) };
}

const mixv = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * prev(직전 스텝)에서 state(현재 스텝)로 t(0~1)만큼 진행한 그리기용 상태.
 * 주인공·질량체·사과의 위치(와 질량체의 크기)만 섞은 얕은 복사본이고, state 자체는 바뀌지 않는다.
 */
export function blendState(state: State, prev: Pose | null, t: number): State {
  if (!prev || t >= 1 || prev.masses.length !== state.masses.length || prev.fruits.length !== state.fruits.length) return state;
  const k = Math.max(0, t);
  const at = <T extends { x: number; y: number }>(o: T, p: [number, number]): T => (o.x === p[0] && o.y === p[1] ? o : { ...o, x: mixv(p[0], o.x, k), y: mixv(p[1], o.y, k) });
  return {
    ...state,
    hero: { ...state.hero, x: mixv(prev.hx, state.hero.x, k), y: mixv(prev.hy, state.hero.y, k) },
    masses: state.masses.map((m, i) => {
      const [px, py, pf] = prev.masses[i];
      return m.fit === pf ? at(m, [px, py]) : { ...at(m, [px, py]), fit: mixv(pf, m.fit, k) };
    }),
    fruits: state.fruits.map((f, i) => at(f, prev.fruits[i])),
  };
}
