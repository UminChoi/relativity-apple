// 슬라임 애니메이션: 젤리처럼 출렁이는 찌그러짐, 걸을 때 통통 튐, 숨쉬기, 눈 깜빡임, 먹을 때 꿀꺽 (삼키는 그림은 gulp.ts).
// 표시용 상태만 다루고 시뮬레이션 상태는 읽기만 한다. 시뮬레이션 스텝마다 한 번씩 진행하므로
// 일시정지 중에는 함께 멈추고, 같은 입력열에는 같은 모습이 나온다.
import { DT } from '../sim/constants';
import type { State } from '../sim/types';
import { heroSizeAt } from '../sim/world';
import { GULP_FAR, GULP_TIME, type Gulp } from './gulp';

export interface SlimeAnim {
  /** 애니메이션 시간 (초) */
  t: number;
  /** 찌그러짐 (용수철) */
  sx: number;
  sy: number;
  vx: number;
  vy: number;
  /** 걷는 정도 0~1 (부드럽게 변함) */
  move: number;
  /** 눈이 향하는 쪽 */
  lookX: number;
  lookY: number;
  /** 꿀꺽 진행 1 → 0 */
  gulp: number;
  /** 삼키는 중인 사과들 (gulp.ts) */
  gulps: Gulp[];
  /** 사과마다 이미 먹었는가 */
  eaten: boolean[];
  /** 레벨이 끝난 뒤 0 → 1 로 올라간다 (클리어의 들썩임, 실패의 처짐이 서서히 나타나게) */
  end: number;
}

export interface SlimePose {
  scaleX: number;
  scaleY: number;
  /** 눈 뜬 정도 0~1 */
  eyeOpen: number;
  lookX: number;
  lookY: number;
  mood: 'normal' | 'happy' | 'dead';
}

const BLINK_EVERY = 3.6;
const BLINK_TIME = 0.14;

export function newSlime(): SlimeAnim {
  return { t: 0, sx: 1, sy: 1, vx: 0, vy: 0, move: 0, lookX: 0, lookY: 0, gulp: 0, gulps: [], eaten: [], end: 0 };
}

/** 시뮬레이션 한 스텝(또는 끝난 뒤의 1/60초)만큼 진행 */
export function stepSlime(a: SlimeAnim, state: State) {
  const h = state.hero;
  const moving = h.moving && state.status !== 'won';
  a.t += DT;
  // 이동 방향으로 늘어나고 수직으로 줄어든다. 용수철이라 멈출 때 출렁인다.
  const tx = moving ? 1 + 0.1 * Math.abs(h.dirX) - 0.07 * Math.abs(h.dirY) : 1;
  const ty = moving ? 1 + 0.1 * Math.abs(h.dirY) - 0.07 * Math.abs(h.dirX) : 1;
  a.vx = a.vx * 0.7 + (tx - a.sx) * 0.25;
  a.vy = a.vy * 0.7 + (ty - a.sy) * 0.25;
  a.sx += a.vx;
  a.sy += a.vy;
  a.move += ((moving ? 1 : 0) - a.move) * 0.2;
  a.lookX += ((moving ? h.dirX : 0) - a.lookX) * 0.3;
  a.lookY += ((moving ? h.dirY : 0) - a.lookY) * 0.3;
  a.gulp = Math.max(0, a.gulp - DT / GULP_TIME);
  for (const g of a.gulps) g.t += DT / GULP_TIME;
  a.gulps = a.gulps.filter((g) => g.t < 1);
  const dot = heroSizeAt(state, h.x, h.y) / 16; // 몸의 도트 하나 (타일)
  const reach = (v: number) => Math.max(-GULP_FAR, Math.min(GULP_FAR, v / dot));
  state.fruits.forEach((f, i) => {
    if (f.stage === 'eaten' && !a.eaten[i]) {
      a.gulp = 1;
      a.gulps.push({ x: reach(f.x - h.x), y: reach(f.y - h.y), t: 0, fresh: f.eatenRatio ?? 1 });
    }
    a.eaten[i] = f.stage === 'eaten';
  });
  a.end += ((state.status === 'playing' ? 0 : 1) - a.end) * 0.15;
}

export function slimePose(a: SlimeAnim, status: State['status']): SlimePose {
  const hop = Math.sin(a.t * Math.PI * 2 * 3.2);
  const breath = Math.sin(a.t * 2.2);
  let wob = a.move * 0.045 * hop + (1 - a.move) * 0.018 * breath;
  if (status === 'won') wob += a.end * 0.07 * Math.abs(Math.sin(a.t * 9));
  if (status === 'failed') wob -= a.end * 0.06; // 축 처짐
  const bulge = 1 + 0.12 * Math.sin(Math.PI * a.gulp);
  const phase = (a.t + 1.4) % BLINK_EVERY; // 시작하자마자 깜빡이지 않게 어긋나게 둔다
  let eyeOpen = phase < BLINK_TIME ? Math.abs(phase / (BLINK_TIME / 2) - 1) : 1;
  if (a.gulp > 0) eyeOpen = Math.min(eyeOpen, 0.3 + 0.7 * (1 - Math.sin(Math.PI * a.gulp)));
  return {
    scaleX: a.sx * (1 - wob) * bulge,
    scaleY: a.sy * (1 + wob) * bulge,
    eyeOpen,
    lookX: a.lookX,
    lookY: a.lookY,
    mood: status === 'failed' ? 'dead' : status === 'won' ? 'happy' : 'normal',
  };
}
