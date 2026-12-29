// 헤드리스 브라우저로 실제 화면을 띄워 screenshots/ 에 저장한다.  npm run shot
// SHOT_DIR=폴더 로 저장 위치를 바꿀 수 있다.
// 설치된 Chrome(없으면 Edge)을 쓴다. 브라우저를 내려받지 않는다.
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
let browser;
for (const channel of ['chrome', 'msedge']) {
  try {
    browser = await chromium.launch({ channel, headless: true });
    break;
  } catch (e) {
    console.log(`${channel} 실행 실패: ${String(e).split('\n')[0]}`);
  }
}
if (!browser) {
  await server.close();
  console.error('헤드리스 브라우저를 찾지 못했다');
  process.exit(1);
}
const OUT = process.env.SHOT_DIR || 'screenshots';
mkdirSync(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const shot = async (name) => {
  await page.waitForTimeout(320);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('saved', name);
};
const g = (fn, arg) => page.evaluate(fn, arg);

await page.goto(url + '?level=1');
await page.waitForFunction(() => window.__game);
const count = await g(() => window.__game.select() ?? 0).then(() => g(() => document.title && 0));
await shot('00-select');

const levels = await page.evaluate(async () => (await import('/src/levels/levels.ts')).LEVELS.length);
for (let n = 1; n <= levels; n++) {
  await g((i) => { window.__game.start(i - 1); window.__game.setAuto(false); }, n);
  await shot(`L${n}-a-start`);
  const len = await g(() => window.__game.solutionLength());
  await g((k) => window.__game.replay(k), Math.floor(len * 0.5));
  await shot(`L${n}-b-mid`);
  await g(() => window.__game.pause(true));
  await page.mouse.move(820, 300);
  await shot(`L${n}-c-mid-paused`);
  await g(() => window.__game.pause(false));
  const status = await g((k) => window.__game.replay(k), len);
  console.log(`L${n} replay in browser: ${status}`);
  if (status !== 'won') errors.push(`L${n} not won in browser: ${status}`);
}

// 실제 키 입력으로 이동·정지·재개 확인
await g(() => { window.__game.start(0); window.__game.setAuto(true); });
const x0 = await g(() => window.__game.state.hero.x);
await page.keyboard.down('KeyD');
await page.waitForTimeout(400);
const x1 = await g(() => window.__game.state.hero.x);
await page.keyboard.press('Space');
await page.waitForTimeout(300);
const x2 = await g(() => window.__game.state.hero.x);
await page.waitForTimeout(300);
const x3 = await g(() => window.__game.state.hero.x);
const pausedFlag = await g(() => window.__game.paused);
await page.mouse.move(640, 360);
await page.mouse.wheel(0, 600);
await shot('zz-paused-zoomed-out');
const zoomedView = await g(() => window.__game.view);
await page.keyboard.press('Space');
await page.waitForTimeout(60);
const returningView = await g(() => window.__game.view);
await page.waitForTimeout(540);
const settledView = await g(() => window.__game.view);
console.log(`camera zoom: paused ${zoomedView.zoom.toFixed(2)} -> 60ms after resume ${returningView.zoom.toFixed(2)} -> settled ${settledView.zoom}`);
if (!(zoomedView.zoom < 0.6 && returningView.zoom > zoomedView.zoom && settledView.zoom === 1 && settledView.panX === 0)) errors.push('camera did not ease back after resume');
const x4 = await g(() => window.__game.state.hero.x);
await page.keyboard.up('KeyD');
console.log(`keyboard: x ${x0.toFixed(2)} -> ${x1.toFixed(2)} (moving), paused=${pausedFlag} ${x2.toFixed(2)} == ${x3.toFixed(2)}, resumed with key held -> ${x4.toFixed(2)}`);
if (!(x1 > x0 + 0.5)) errors.push('hero did not move with KeyD');
if (!(pausedFlag && x2 === x3)) errors.push('pause did not freeze the hero');
if (!(x4 > x3 + 0.3)) errors.push('held key not applied on resume');

// 조작·진행 확인: R 재시작, [ ] 레벨 이동, Esc 레벨 선택, 실패하면 R 을 누를 때까지 멈춤, 저장 내용
const st = () => g(() => ({ mode: window.__game.mode, level: window.__game.state.level.id, steps: window.__game.state.steps, status: window.__game.state.status, x: window.__game.state.hero.x }));
const check = (ok, msg) => { if (!ok) errors.push(msg); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
await g(() => { window.__game.start(0); window.__game.setAuto(true); });
await page.keyboard.down('KeyD');
await page.waitForTimeout(300);
await page.keyboard.up('KeyD');
const moved = await st();
await page.keyboard.press('KeyR');
await page.waitForTimeout(50);
const restarted = await st();
check(moved.x > 3 && restarted.x < moved.x && restarted.steps < moved.steps, 'R: 레벨 즉시 재시작');
await page.keyboard.press('BracketRight');
check((await st()).level === 2, '] : 다음 레벨');
await page.keyboard.press('BracketLeft');
check((await st()).level === 1, '[ : 이전 레벨');
await page.keyboard.press('Escape');
check((await st()).mode === 'select', 'Esc: 레벨 선택 화면');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('Enter');
check((await st()).mode === 'play' && (await st()).level === 2, '레벨 선택: 방향키 + Enter');
await g(() => { window.__game.state.fruits[0].fresh = 0.05; });
await page.waitForTimeout(250);
const failed = await st();
await shot('zz-failed');
await page.waitForTimeout(1800);
const again = await st();
await page.keyboard.press('KeyR');
const revived = await st();
check(failed.status === 'failed' && again.status === 'failed' && again.steps > failed.steps + 60 && revived.status === 'playing' && revived.level === 2, `실패해도 세계는 계속 흐르고 R 로만 재시작 (${failed.status} → ${again.status} → R → ${revived.status})`);
const saved = await g(() => Object.fromEntries(Object.entries(localStorage)));
const savedKeys = Object.keys(saved);
let savedOk = savedKeys.length === 1;
try { const v = JSON.parse(saved[savedKeys[0]]); savedOk = savedOk && Array.isArray(v) && v.length === levels && v.every((n) => Number.isInteger(n)); } catch { savedOk = false; }
check(savedOk, `저장: 클리어한 레벨 번호만 (${JSON.stringify(saved)})`);

await browser.close();
await server.close();
if (errors.length) {
  console.error('ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('no page errors');
