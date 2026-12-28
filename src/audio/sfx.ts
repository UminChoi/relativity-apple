// WebAudio 로 만든 단순한 효과음. 외부 파일 없이 오실레이터와 잡음만 쓴다.
// 브라우저는 사용자 입력 전에는 소리를 막으므로 첫 키 입력 때 unlock() 으로 켠다.
import type { SfxEvent } from './events';

export type SfxName = SfxEvent | 'pause' | 'resume';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private lastPush = 0;
  muted = false;

  /** 사용자 입력 시점에 호출: 오디오를 켠다 (지원하지 않는 환경에서는 조용히 넘어감) */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.22;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  /** 주파수가 f0 → f1 로 변하는 짧은 음 */
  private tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** 걸러 낸 잡음 */
  private noise(dur: number, vol: number, freq: number, delay = 0) {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const n = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }

  play(name: SfxName) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    switch (name) {
      case 'eat': // 꿀꺽: 내려갔다 올라가는 두 음
        this.tone(520, 380, 0.07, 'triangle', 0.7);
        this.tone(420, 880, 0.12, 'triangle', 0.7, 0.06);
        break;
      case 'sprout': // 씨앗이 사과가 됨
        this.tone(660, 990, 0.1, 'sine', 0.5);
        this.tone(990, 1320, 0.14, 'sine', 0.4, 0.09);
        break;
      case 'rot': // 썩음: 낮게 꺼지는 음
        this.tone(220, 70, 0.5, 'sawtooth', 0.45);
        this.noise(0.3, 0.25, 500, 0.05);
        break;
      case 'hit': // 순찰 장애물에 부딪힘
        this.noise(0.22, 0.8, 1800);
        this.tone(300, 60, 0.3, 'square', 0.4);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.16, 'triangle', 0.55, i * 0.08));
        break;
      case 'switchOn':
        this.tone(440, 660, 0.08, 'square', 0.3);
        break;
      case 'switchOff':
        this.tone(660, 440, 0.08, 'square', 0.3);
        break;
      case 'doorOpen':
        this.tone(180, 320, 0.12, 'triangle', 0.5);
        break;
      case 'doorClose':
        this.tone(260, 110, 0.14, 'triangle', 0.6);
        this.noise(0.08, 0.3, 900, 0.1);
        break;
      case 'push': {
        // 상자 끄는 소리: 너무 촘촘히 나지 않게 간격을 둔다
        const now = this.ctx.currentTime;
        if (now - this.lastPush < 0.11) return;
        this.lastPush = now;
        this.noise(0.09, 0.35, 420);
        break;
      }
      case 'dash': // 대시: 휙 하고 올라가는 바람 소리
        this.noise(0.16, 0.55, 2600);
        this.tone(240, 900, 0.13, 'sawtooth', 0.28);
        break;
      case 'hungry': // 배고픔 경고: 낮은 두 번의 꼬르륵
        this.tone(150, 110, 0.09, 'square', 0.3);
        this.tone(130, 95, 0.11, 'square', 0.3, 0.11);
        break;
      case 'starve': // 굶어서 흩어짐: 잘게 부서지며 내려가는 음
        [440, 330, 247, 165].forEach((f, i) => this.tone(f, f * 0.8, 0.09, 'triangle', 0.45, i * 0.07));
        this.noise(0.35, 0.3, 1400, 0.05);
        break;
      case 'pause':
        this.tone(700, 500, 0.06, 'sine', 0.35);
        break;
      case 'resume':
        this.tone(500, 700, 0.06, 'sine', 0.35);
        break;
    }
  }
}
