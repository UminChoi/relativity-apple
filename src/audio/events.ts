// 효과음을 낼 사건을 시뮬레이션 상태의 변화에서 찾아낸다 (순수 함수, 소리 재생과 분리).
import type { State } from '../sim/types';

export type SfxEvent = 'eat' | 'sprout' | 'rot' | 'burn' | 'lost' | 'devour' | 'swallow' | 'win' | 'shove' | 'dash' | 'hungry' | 'starve';

/** 배고픔 경고음을 내는 몸의 양 */
export const HUNGRY_AT = [0.3, 0.2, 0.1];

export interface Snapshot {
  status: State['status'];
  stages: string[];
  /** 질량체가 밀린 속력 */
  slides: number[];
  /** 삼켜지고 있는 질량체의 수 */
  sinking: number;
  body: number;
  dash: number;
  gone: boolean;
}

const slideOf = (m: State['masses'][number]) => Math.hypot(m.vx, m.vy);
const sinking = (s: State) => s.masses.filter((m) => m.scale < 1).length;

export function snapshot(s: State): Snapshot {
  return {
    status: s.status,
    stages: s.fruits.map((f) => f.stage),
    slides: s.masses.map((m) => slideOf(m)),
    sinking: sinking(s),
    body: s.hero.body,
    dash: s.hero.dash,
    gone: s.hero.gone,
  };
}

/** prev(스텝 전) → s(스텝 후) 사이에 일어난 사건들 */
export function diffEvents(prev: Snapshot, s: State): SfxEvent[] {
  const out: SfxEvent[] = [];
  if (prev.stages.length !== s.fruits.length) return out; // 다른 레벨의 스냅숏
  s.fruits.forEach((f, i) => {
    if (f.stage === prev.stages[i]) return;
    if (f.stage === 'eaten') out.push('eat');
    else if (f.stage === 'apple') out.push('sprout');
    else if (f.stage === 'rotten') out.push('rot');
    else if (f.stage === 'lost') out.push(f.lostTo === 'star' ? 'burn' : 'lost');
  });
  if (sinking(s) > prev.sinking) out.push('devour');
  if (s.masses.length === prev.slides.length && s.masses.some((m, i) => slideOf(m) > prev.slides[i])) out.push('shove');
  if (!prev.gone && s.hero.gone && s.hero.body > 0) out.push('swallow');
  if (!prev.gone && s.hero.gone && s.hero.body <= 0) out.push('starve');
  if (prev.status === 'playing' && s.status === 'won') out.push('win');
  if (s.hero.dash > prev.dash) out.push('dash');
  // 배고픔 경고: 몸이 30%, 20%, 10% 아래로 내려가는 순간마다
  if (s.status === 'playing' && HUNGRY_AT.some((v) => prev.body >= v && s.hero.body < v)) out.push('hungry');
  return out;
}
