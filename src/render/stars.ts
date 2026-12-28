// 배경의 별. 하늘 전체가 화면 밖의 한 점을 중심으로 천천히 도는 것처럼, 별마다 원호를 그리며 움직인다.
// DOM 에 의존하지 않는다. 위치는 저해상도 화면 높이를 1로 하는 좌표로 계산한다.
import { mulberry32 } from './particles';

export interface Star {
  /** 회전 중심까지의 거리 (화면 높이 = 1) */
  r: number;
  /** 시작 각도 */
  theta: number;
  /** 각속도 (rad/초). 먼 층일수록 느리다 */
  omega: number;
  /** 밝기 0~1 */
  a: number;
  /** 큰 별(십자 모양)인가 */
  big: boolean;
  /** 반짝임의 빠르기와 위상 */
  twRate: number;
  twPhase: number;
}

/** 전체 별의 수. 한 번에 화면에 보이는 것은 이 가운데 1/8쯤(40개 안팎)이다. 이전에는 화면에 260개였다. */
export const STAR_TOTAL = 360;
/** 회전 중심 (화면 너비·높이 대비). 화면 아래쪽 바깥이다. */
export const STAR_PIVOT: [number, number] = [0.3, 1.25];
const R_MIN = 0.25, R_MAX = 2.2;
/** 기준 각속도 (rad/초): 한 바퀴에 5분쯤 */
const OMEGA = 0.02;

export function makeStars(seed = 42): Star[] {
  const rnd = mulberry32(seed);
  const out: Star[] = [];
  for (let i = 0; i < STAR_TOTAL; i++) {
    const depth = rnd(); // 0 = 가까운 층, 1 = 먼 층
    out.push({
      r: Math.sqrt(R_MIN * R_MIN + rnd() * (R_MAX * R_MAX - R_MIN * R_MIN)), // 넓이에 고르게
      theta: rnd() * Math.PI * 2,
      omega: OMEGA * (1.25 - 0.6 * depth),
      a: 0.35 + 0.65 * (1 - depth) * rnd() + 0.2 * rnd(),
      big: depth < 0.12,
      twRate: 0.6 + rnd() * 1.6,
      twPhase: rnd() * Math.PI * 2,
    });
  }
  return out;
}

/** 시각 t(초)에서 별의 화면 위치 (저해상도 픽셀, 반올림하지 않은 값) */
export function starPos(s: Star, t: number, w: number, h: number): [number, number] {
  const a = s.theta + s.omega * t;
  return [STAR_PIVOT[0] * w + Math.cos(a) * s.r * h, STAR_PIVOT[1] * h + Math.sin(a) * s.r * h];
}

/** 반짝임을 넣은 밝기 (3단계로 끊어서 픽셀 아트답게) */
export function starAlpha(s: Star, t: number): number {
  const tw = Math.sin(t * s.twRate + s.twPhase);
  return Math.min(1, s.a) * (tw > 0.6 ? 1 : tw < -0.7 ? 0.45 : 0.75);
}
