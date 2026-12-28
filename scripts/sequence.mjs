// 연속 스크린샷: 정답 리플레이의 한 구간을 일정 간격으로 찍어 한 장의 시트로 붙이고,
// 프레임 사이의 화면 변화량(축소한 화면의 평균 밝기 차)을 출력해 튀는 곳을 찾는다.
//   node scripts/sequence.mjs <이름> <레벨> <시작 스텝> <끝 스텝> <간격> [pause]
//   결과: $SHOT_DIR(기본 screenshots/seq)/<이름>.png, <이름>/NN.png
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const [name, levelS, fromS, toS, everyS, mode] = process.argv.slice(2);
const level = Number(levelS), from = Number(fromS), to = Number(toS), every = Number(everyS);
const OUT = process.env.SHOT_DIR || 'screenshots/seq';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
/** HERO_CLIP=픽셀 이면 주인공 주변 정사각형만 찍는다 */
const CLIP = Number(process.env.HERO_CLIP || 0);
const dir = `${OUT}/${name}`;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const server = await createServer({ server: { port: 5197, strictPort: false }, logLevel: 'error' });
await server.listen();
let browser;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* 다음 브라우저 */ }
}
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(server.resolvedUrls.local[0] + `?level=${level}`);
await page.waitForFunction(() => window.__game);
const g = (fn, arg) => page.evaluate(fn, arg);
const raf = () => g(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
await g((i) => { window.__game.setAuto(false); window.__game.start(i - 1); window.__game.tick(5); }, level);
await page.waitForTimeout(300);
await g((k) => window.__game.replay(k), from);
if (mode === 'pause') await g(() => window.__game.pause(true));

// 화면을 160×90 으로 줄여 직전 프레임과의 평균 차이를 잰다 (0~255)
const diff = () => g(() => {
  const src = document.getElementById('game');
  const c = (window.__small ??= Object.assign(document.createElement('canvas'), { width: 160, height: 90 }));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0, 160, 90);
  const d = x.getImageData(0, 0, 160, 90).data;
  const p = window.__prev;
  let sum = 0, max = 0;
  if (p) for (let i = 0; i < d.length; i += 4) {
    const v = (Math.abs(d[i] - p[i]) + Math.abs(d[i + 1] - p[i + 1]) + Math.abs(d[i + 2] - p[i + 2])) / 3;
    sum += v;
    if (v > max) max = v;
  }
  window.__prev = d;
  return p ? [sum / (d.length / 4), max] : null;
});

let n = 0;
const perStep = [];
for (let k = from; k <= to; k++) {
  if (k > from) await g((k) => { window.__game.tick(1 / 60); return window.__game.replay(k); }, k);
  await raf();
  const d = await diff();
  if (d) perStep.push(d[0]);
  if ((k - from) % every === 0) {
    const path = `${dir}/${String(n++).padStart(2, '0')}.png`;
    if (CLIP) {
      // 주인공 주변만 잘라 찍는다 (슬라임 애니메이션 확인용)
      const [hx, hy] = await g(() => window.__game.heroScreen());
      const x = Math.max(0, Math.min(1280 - CLIP, hx - CLIP / 2)), y = Math.max(0, Math.min(720 - CLIP, hy - CLIP / 2));
      await page.screenshot({ path, clip: { x, y, width: CLIP, height: CLIP } });
    } else await page.screenshot({ path });
  }
}
await browser.close();
await server.close();

const cols = Math.min(n, CLIP ? 10 : 5), rows = Math.ceil(n / cols);
spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', `${dir}/%02d.png`, '-vf', `scale=${CLIP ? CLIP : 512}:-1,tile=${cols}x${rows}:padding=4`, '-frames:v', '1', `${OUT}/${name}.png`], { stdio: 'inherit' });
const sorted = [...perStep].sort((a, b) => a - b);
const med = sorted[Math.floor(sorted.length / 2)] ?? 0, max = sorted[sorted.length - 1] ?? 0;
const at = perStep.indexOf(max) + from + 1;
console.log(`${name}: L${level} 스텝 ${from}~${to}, ${n}장 → ${OUT}/${name}.png`);
console.log(`  스텝 사이 화면 변화(평균 밝기 차): 중앙값 ${med.toFixed(2)}, 최대 ${max.toFixed(2)} (스텝 ${at}), 최대/중앙값 ${(max / (med || 1)).toFixed(1)}`);
if (process.env.SERIES) console.log('  ' + perStep.map((v) => v.toFixed(1)).join(' '));
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
