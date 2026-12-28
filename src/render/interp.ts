// 화면 보간: 시뮬레이션은 1/60초 고정 스텝이라 화면 주사율과 어긋나면 움직임이 미세하게 끊겨 보인다.
// 직전 스텝과 현재 스텝 사이를 섞은 "그리기용 상태"를 만들어 쓴다. 시뮬레이션 상태는 건드리지 않는다.
import type { State } from '../sim/types';

/** 한 스텝 전의 위치들 */
export interface Pose {
  hx: number;
  hy: number;
  patrols: [number, number][];
  boxes: [number, number][];
}

export function capturePose(s: State): Pose {
  return { hx: s.hero.x, hy: s.hero.y, patrols: s.patrols.map((p) => [p.x, p.y]), boxes: s.boxes.map((b) => [b.x, b.y]) };
}

const mixv = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * prev(직전 스텝)에서 state(현재 스텝)로 t(0~1)만큼 진행한 그리기용 상태.
 * 주인공·순찰 장애물·상자의 위치만 섞은 얕은 복사본이고, state 자체는 바뀌지 않는다.
 */
export function blendState(state: State, prev: Pose | null, t: number): State {
  if (!prev || t >= 1 || prev.patrols.length !== state.patrols.length || prev.boxes.length !== state.boxes.length) return state;
  const k = Math.max(0, t);
  return {
    ...state,
    hero: { ...state.hero, x: mixv(prev.hx, state.hero.x, k), y: mixv(prev.hy, state.hero.y, k) },
    patrols: state.patrols.map((p, i) => ({ ...p, x: mixv(prev.patrols[i][0], p.x, k), y: mixv(prev.patrols[i][1], p.y, k) })),
    boxes: state.boxes.map((b, i) => ({ ...b, x: mixv(prev.boxes[i][0], b.x, k), y: mixv(prev.boxes[i][1], b.y, k) })),
  };
}
