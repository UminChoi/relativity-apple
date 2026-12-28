// 정답 입력열을 60fps로 재생하며 프레임을 캡처해 mp4 로 인코딩한다.
//   node scripts/record.mjs                                        → playtest.mp4 (레벨 1,3,5,6,8)
//   node scripts/record.mjs --out playtest2.mp4 --levels 3,8,9,11,13,14
//   node scripts/record.mjs --out playtest3.mp4 --levels 1,6,15          (블랙홀 레벨 중심)
//   node scripts/record.mjs --out playtest4.mp4 --levels 17@0,4,16,17@1,17   (분해·대시. 17@0 = 레벨 17의 첫 번째 오답 입력열: 실패 장면)
//   node scripts/record.mjs --out playtest6.mp4 --levels 6,15            (공간 격자 확인용)
//   node scripts/record.mjs --out playtest10.mp4 --levels 1=L80_W40_R180,6,15   (1=... : 레벨 1 을 그 입력열로. 화면 밖으로 나갔다 돌아온다)
//   --no-audio 를 붙이면 무음. 효과음은 게임의 Sfx 코드를 OfflineAudioContext 로 돌려 만든다.
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const W = 1280, H = 720, FPS = 60;
const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const OUT = arg('--out') ?? 'playtest.mp4';
const AUDIO = !process.argv.includes('--no-audio');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
// 레벨 → 정지(분석 화면) 시연 목록 { at: 스텝, frames: 정지 길이, zoom: 휠 축소 여부 }
const PAUSES = {
  3: [{ at: 190, frames: 300, zoom: true }],
  8: [{ at: 330, frames: 210, zoom: false }],
  // 블랙홀: 다가가는 도중에 한 번(축소해서 장 전체를 본다), 깊은 곳에서 씨앗을 기다리는 도중에 한 번
  15: [{ at: 150, frames: 330, zoom: true }, { at: 430, frames: 240, zoom: false }],
  // 좁은 틈: 밀도 높은 곳으로 들어가는 도중 (공간 격자가 촘촘해지는 곳)
  6: [{ at: 120, frames: 210, zoom: false }],
  // 분해: 느린 곳에서 씨앗을 기다리는 도중 (주인공 위에 "굶기까지 N초")
  4: [{ at: 560, frames: 170, zoom: false }],
  // 마지막 한 입: 대시 직후, 몸이 다한 채 유예 중일 때
  17: [{ at: 292, frames: 150, zoom: false }],
};
// 장면: "레벨" 은 저장된 정답, "레벨@k" 는 그 레벨의 k번째 오답 입력열(실패해야 한다), "레벨=입력열" 은 직접 준 입력열(_ 로 띄어 쓴다. 클리어해야 한다)
const PLAN = (arg('--levels') ?? '1,3,5,6,8').split(',').map((tok) => {
  if (tok.includes('=')) {
    const [n, inputs] = tok.split('=');
    return { n: Number(n), wrong: undefined, inputs: inputs.replace(/_/g, ' '), pauses: [] };
  }
  const [n, wrong] = tok.split('@').map(Number);
  return { n, wrong, pauses: wrong === undefined ? PAUSES[n] ?? [] : [] };
});

const server = await createServer({ server: { port: 5198, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
let browser;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch (e) { console.log(`${channel} 실패`); }
}
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const VIDEO = AUDIO ? join(tmpdir(), `record-${process.pid}.mp4`) : OUT;
const WAV = join(tmpdir(), `record-${process.pid}.wav`);
/** 효과음 사건 [초, 이름] (영상 시간 기준) */
const sounds = [];
const sound = (name) => sounds.push([frames / FPS, name]);
const ff = spawn(FFMPEG, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', VIDEO],
  { stdio: ['pipe', 'inherit', 'inherit'] });
let frames = 0;
async function write(buf, repeat = 1) {
  for (let i = 0; i < repeat; i++) {
    frames++;
    if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');
  }
}
const raf = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
async function grab(repeat = 1) {
  await raf();
  await write(await page.screenshot({ type: 'png' }), repeat);
}
const g = (fn, arg) => page.evaluate(fn, arg);

await page.goto(url + '?level=1');
await page.waitForFunction(() => window.__game);
await g(async () => {
  window.__game.setAuto(false);
  window.__game.select();
  window.__sfxEvents = await import('/src/audio/events.ts');
  window.__wrong = (await import('/src/levels/solutions.ts')).WRONG_PATHS;
});
await grab(90);

for (const { n, wrong, inputs, pauses } of PLAN) {
  const want = wrong === undefined ? 'won' : 'failed';
  await g(([i, k, inputs]) => window.__game.start(i - 1, inputs ?? (k === undefined || k === null ? undefined : window.__wrong.filter((w) => w.level === i)[k].inputs)), [n, wrong ?? null, inputs ?? null]);
  await page.waitForTimeout(300); // 레벨 시작 때 밝아지는 효과가 끝난 뒤부터 찍는다
  await grab(45);
  const len = await g(() => window.__game.solutionLength());
  let status = 'playing';
  for (let k = 1; k <= len && status === 'playing'; k++) {
    // 게임 본체와 같은 방식(스텝 전후 비교)으로 효과음 사건을 찾는다
    const r = await g((k) => {
      const G = window.__game, E = window.__sfxEvents;
      G.tick(1 / 60);
      const before = E.snapshot(G.state);
      const status = G.replay(k);
      return { status, events: E.diffEvents(before, G.state) };
    }, k);
    status = r.status;
    r.events.forEach(sound);
    await grab();
    const pause = pauses.find((p) => p.at === k);
    if (pause && status === 'playing') {
      await page.keyboard.press('Space');
      sound('pause');
      const F = pause.frames;
      for (let f = 0; f < F; f++) {
        const t = f / F;
        // 주인공(화면 중앙) 근처에서 시작해 화면을 한 바퀴 훑는다
        const a = t * Math.PI * 2;
        const x = W / 2 + Math.cos(a) * W * 0.3 * Math.min(1, t * 4 + 0.2);
        const y = H / 2 - Math.sin(a) * H * 0.3 * Math.min(1, t * 4 + 0.2);
        await page.mouse.move(x, y);
        if (pause.zoom && f >= 60 && f < 90) await page.mouse.wheel(0, 25);
        await g(() => window.__game.tick(1 / 60));
        await grab();
      }
      await page.keyboard.press('Space');
      sound('resume');
    }
  }
  console.log(`L${n}${wrong === undefined ? '' : '@' + wrong}: ${status}, frames so far ${frames}`);
  if (status !== want) errors.push(`L${n} ${status} (expected ${want})`);
  // 끝난 뒤의 애니메이션(클리어의 들썩임, 굶어서 흩어지는 도트)도 찍는다
  for (let f = 0; f < 60; f++) {
    await g(() => window.__game.tick(1 / 60));
    await grab();
  }
}
await g(() => window.__game.select());
await grab(90);

ff.stdin.end();
await once(ff, 'close');
if (AUDIO) {
  // 게임의 Sfx 를 그대로 쓰되, 실시간 AudioContext 대신 영상 길이만큼의 OfflineAudioContext 에 사건 시각대로 그린다
  const b64 = await g(async ({ sounds, dur }) => {
    const { Sfx } = await import('/src/audio/sfx.ts');
    const SR = 44100;
    const off = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
    const fake = {
      state: 'running', currentTime: 0, sampleRate: SR,
      createOscillator: () => off.createOscillator(),
      createGain: () => off.createGain(),
      createBuffer: (...a) => off.createBuffer(...a),
      createBufferSource: () => off.createBufferSource(),
      createBiquadFilter: () => off.createBiquadFilter(),
    };
    const sfx = new Sfx();
    sfx.ctx = fake;
    sfx.master = off.createGain();
    sfx.master.gain.value = 0.22; // Sfx.unlock 과 같은 값
    sfx.master.connect(off.destination);
    for (const [t, name] of sounds) { fake.currentTime = t; sfx.play(name); }
    const data = (await off.startRendering()).getChannelData(0);
    const wav = new DataView(new ArrayBuffer(44 + data.length * 2));
    const str = (o, s) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); wav.setUint32(4, 36 + data.length * 2, true); str(8, 'WAVEfmt ');
    wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true);
    wav.setUint32(24, SR, true); wav.setUint32(28, SR * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true);
    str(36, 'data'); wav.setUint32(40, data.length * 2, true);
    for (let i = 0; i < data.length; i++) wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
    const bytes = new Uint8Array(wav.buffer);
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  }, { sounds, dur: frames / FPS });
  writeFileSync(WAV, Buffer.from(b64, 'base64'));
  const mux = spawn(FFMPEG, ['-y', '-i', VIDEO, '-i', WAV, '-c:v', 'copy', '-af', 'volume=2', '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-movflags', '+faststart', OUT], { stdio: ['ignore', 'inherit', 'inherit'] });
  const [code] = await once(mux, 'close');
  rmSync(VIDEO, { force: true });
  rmSync(WAV, { force: true });
  if (code !== 0) errors.push(`ffmpeg mux ${code}`);
  console.log(`sounds ${sounds.length}: ${[...new Set(sounds.map((s) => s[1]))].join(', ')}`);
}
await browser.close();
await server.close();
console.log(`frames ${frames} = ${(frames / FPS).toFixed(1)}s`);
if (errors.length) { console.error('ERRORS:\n' + errors.join('\n')); process.exit(1); }
