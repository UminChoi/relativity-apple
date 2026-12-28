// 효과음을 낼 사건을 시뮬레이션 상태의 변화에서 찾아낸다 (순수 함수, 소리 재생과 분리).
import type { State } from '../sim/types';

export type SfxEvent = 'eat' | 'sprout' | 'rot' | 'hit' | 'win' | 'switchOn' | 'switchOff' | 'doorOpen' | 'doorClose' | 'push' | 'dash' | 'hungry' | 'starve';

/** 배고픔 경고음을 내는 몸의 양 */
export const HUNGRY_AT = [0.3, 0.2, 0.1];

export interface Snapshot {
  status: State['status'];
  stages: string[];
  switches: boolean[];
  doors: boolean[];
  boxes: [number, number][];
  body: number;
  dash: number;
}

export function snapshot(s: State): Snapshot {
  return {
    status: s.status,
    stages: s.fruits.map((f) => f.stage),
    switches: s.switches.map((w) => w.on),
    doors: s.doors.map((d) => d.isOpen),
    boxes: s.boxes.map((b) => [b.x, b.y]),
    body: s.hero.body,
    dash: s.hero.dash,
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
  });
  s.switches.forEach((w, i) => {
    if (w.on !== prev.switches[i]) out.push(w.on ? 'switchOn' : 'switchOff');
  });
  s.doors.forEach((d, i) => {
    if (d.isOpen !== prev.doors[i]) out.push(d.isOpen ? 'doorOpen' : 'doorClose');
  });
  if (s.boxes.some((b, i) => Math.hypot(b.x - prev.boxes[i][0], b.y - prev.boxes[i][1]) > 1e-4)) out.push('push');
  if (prev.status === 'playing' && s.status === 'failed' && s.failReason === 'patrol') out.push('hit');
  if (prev.status === 'playing' && s.status === 'failed' && s.failReason === 'starved') out.push('starve');
  if (prev.status === 'playing' && s.status === 'won') out.push('win');
  if (s.hero.dash > prev.dash) out.push('dash');
  // 배고픔 경고: 몸이 30%, 20%, 10% 아래로 내려가는 순간마다
  if (s.status === 'playing' && HUNGRY_AT.some((v) => prev.body >= v && s.hero.body < v)) out.push('hungry');
  return out;
}
