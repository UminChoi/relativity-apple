// 슬라임 애니메이션과 효과음 사건 감지 (표시·소리용 순수 로직). 시뮬레이션에는 영향을 주지 않는다.
import { describe, expect, it } from 'vitest';
import { diffEvents, snapshot, type SfxEvent } from '../src/audio/events';
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS, WRONG_PATHS } from '../src/levels/solutions';
import { newSlime, slimePose, stepSlime } from '../src/render/slime';
import { createState, step } from '../src/sim/sim';

function eventsOf(levelId: number, rle: string, extraWait = 0): SfxEvent[] {
  const s = createState(LEVELS.find((l) => l.id === levelId)!);
  const out: SfxEvent[] = [];
  const run = (i: { dx: number; dy: number }) => {
    const before = snapshot(s);
    step(s, i);
    out.push(...diffEvents(before, s));
  };
  for (const i of decodeInputs(rle)) if (s.status === 'playing') run(i);
  for (let k = 0; k < extraWait && s.status === 'playing'; k++) run({ dx: 0, dy: 0 });
  return out;
}
const count = (ev: SfxEvent[], e: SfxEvent) => ev.filter((x) => x === e).length;
const wrong = (level: number) => WRONG_PATHS.find((w) => w.level === level)!.inputs;

describe('효과음 사건', () => {
  it('레벨 1: 먹기와 클리어가 한 번씩', () => {
    expect(eventsOf(1, SOLUTIONS[1])).toEqual(['eat', 'win']);
  });

  it('레벨 4: 사과 먹기 → 씨앗이 사과가 됨 → 먹기 → 클리어', () => {
    expect(eventsOf(4, SOLUTIONS[4])).toEqual(['eat', 'sprout', 'hungry', 'eat', 'win']);
  });

  it('레벨 5: 문이 열리고 닫히는 소리가 나고, 오답 경로에서는 썩는 소리가 난다', () => {
    const ev = eventsOf(5, SOLUTIONS[5]);
    expect(count(ev, 'doorOpen')).toBeGreaterThanOrEqual(2);
    expect(count(ev, 'doorClose')).toBeGreaterThanOrEqual(1);
    expect(ev[ev.length - 1]).toBe('win');
    expect(eventsOf(5, wrong(5), 3600)).toContain('rot');
  });

  it('레벨 7: 상자를 미는 소리와 발판 소리', () => {
    const ev = eventsOf(7, SOLUTIONS[7]);
    expect(count(ev, 'push')).toBeGreaterThan(5);
    expect(count(ev, 'switchOn')).toBe(1);
  });

  it('레벨 8·14: 토글을 켜고 끄는 소리가 한 번씩', () => {
    for (const id of [8, 14]) {
      const ev = eventsOf(id, SOLUTIONS[id]);
      expect(count(ev, 'switchOn')).toBe(1);
      expect(count(ev, 'switchOff')).toBe(1);
    }
  });

  it('레벨 13: 순찰 장애물에 닿으면 부딪히는 소리', () => {
    expect(eventsOf(13, wrong(13))).toContain('hit');
  });

  it('아무 일도 없으면 사건도 없다', () => {
    const s = createState(LEVELS[0]);
    const before = snapshot(s);
    step(s, { dx: 0, dy: 0 });
    expect(diffEvents(before, s)).toEqual([]);
  });
});

describe('슬라임 애니메이션', () => {
  const play = (levelId: number) => {
    const s = createState(LEVELS.find((l) => l.id === levelId)!);
    const a = newSlime();
    const poses = [];
    for (const i of decodeInputs(SOLUTIONS[levelId])) {
      step(s, i);
      stepSlime(a, s);
      poses.push(slimePose(a, s.status));
    }
    return { s, a, poses };
  };

  it('찌그러짐은 작게 유지되고(판정 크기와 크게 어긋나지 않게) 연속적으로 변한다', () => {
    for (const id of [1, 4, 7, 14]) {
      const { poses } = play(id);
      let prev = poses[0];
      for (const p of poses) {
        for (const v of [p.scaleX, p.scaleY]) {
          expect(v).toBeGreaterThan(0.8);
          expect(v).toBeLessThan(1.4);
        }
        expect(Math.abs(p.scaleX - prev.scaleX)).toBeLessThan(0.08);
        expect(Math.abs(p.scaleY - prev.scaleY)).toBeLessThan(0.08);
        expect(p.eyeOpen).toBeGreaterThanOrEqual(0);
        expect(p.eyeOpen).toBeLessThanOrEqual(1);
        prev = p;
      }
    }
  });

  it('이동 방향으로 늘어나고, 멈추면 출렁이다 원래대로 돌아온다', () => {
    const s = createState(LEVELS[0]);
    const a = newSlime();
    for (let i = 0; i < 30; i++) {
      step(s, { dx: 1, dy: 0 });
      stepSlime(a, s);
    }
    expect(a.sx).toBeGreaterThan(1.05);
    expect(a.sy).toBeLessThan(0.97);
    let under = false;
    for (let i = 0; i < 90; i++) {
      step(s, { dx: 0, dy: 0 });
      stepSlime(a, s);
      if (a.sx < 0.995) under = true; // 용수철이라 한 번 지나쳤다 돌아온다
    }
    expect(under).toBe(true);
    expect(a.sx).toBeCloseTo(1, 3);
    expect(a.sy).toBeCloseTo(1, 3);
  });

  it('먹는 순간 꿀꺽(입이 벌어지고 몸이 부풂)이 시작되고, 실패·클리어에 따라 표정이 바뀐다', () => {
    const { a, s, poses } = play(1);
    expect(s.status).toBe('won');
    expect(a.gulp).toBe(1);
    expect(poses[poses.length - 1].mood).toBe('happy');
    expect(poses[poses.length - 2].mouth).toBe(0);
    stepSlime(a, s);
    stepSlime(a, s);
    expect(slimePose(a, 'playing').mouth).toBeGreaterThan(0);
    expect(slimePose(a, 'failed').mood).toBe('dead');
  });

  it('같은 입력열에는 같은 애니메이션이 나오고, 시뮬레이션 상태는 건드리지 않는다', () => {
    const one = play(7), two = play(7);
    expect(JSON.stringify(one.poses)).toBe(JSON.stringify(two.poses));
    const s = createState(LEVELS[6]);
    const frozen = JSON.stringify(s);
    stepSlime(newSlime(), s);
    expect(JSON.stringify(s)).toBe(frozen);
  });
});
