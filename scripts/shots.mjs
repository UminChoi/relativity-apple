// 개발용: 지정한 레벨·스텝의 화면을 찍는다.  node scripts/shots.mjs <폴더> <레벨:스텝[:p][:z]> ...
//   --inputs "W300 R20" 을 붙이면 저장된 정답 대신 그 입력열을 재생한다.
//   t = 레벨이 끝난 뒤 0.35초 (실패·클리어의 애니메이션).
//   p = 정지(분석) 화면, z = 정지 후 휠로 축소. 스텝 대신 a(시작) m(중간) e(끝 직전) 도 된다. 레벨 0 = 레벨 선택 화면, 레벨 g = 모든 요소를 모은 시험 레벨(tests/fixtures/space.ts).
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const argv = process.argv.slice(2);
const ii = argv.indexOf('--inputs');
const INPUTS = ii >= 0 ? argv.splice(ii, 2)[1] : undefined;
const [dir, ...specs] = argv;
mkdirSync(dir, { recursive: true });
const server = await createServer({ server: { port: 5197, strictPort: false }, logLevel: 'error' });
await server.listen();
let browser;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* 다음 브라우저 */ }
}
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(server.resolvedUrls.local[0] + '?level=1');
await page.waitForFunction(() => window.__game);
const g = (fn, arg) => page.evaluate(fn, arg);
for (const spec of specs) {
  const [lv, at, ...flags] = spec.split(':');
  const n = Number(lv);
  if (lv === 'g') {
    await g(async (k) => {
      const { GALLERY } = await import('/tests/fixtures/space.ts');
      window.__game.start(0, 'W2000');
      window.__game.load(GALLERY);
      window.__game.setAuto(false);
      window.__game.replay(k);
    }, Number(at) || 0);
    if (flags.includes('p')) { await g(() => window.__game.pause(true)); await page.mouse.move(820, 300); }
  } else if (n === 0) {
    await g(() => window.__game.select());
  } else {
    await g(([i, inputs]) => { window.__game.start(i - 1, inputs); window.__game.setAuto(false); }, [n, INPUTS]);
    const len = await g(() => window.__game.solutionLength());
    const k = at === 'a' ? 0 : at === 'm' ? Math.floor(len / 2) : at === 'e' ? len - 2 : Number(at);
    await g((k) => window.__game.replay(k), k);
    if (flags.includes('t')) await g(() => { for (let i = 0; i < 21; i++) window.__game.tick(1 / 60); });
    if (flags.includes('p') || flags.includes('z')) {
      await g(() => window.__game.pause(true));
      await page.mouse.move(820, 300);
      if (flags.includes('z')) { await page.mouse.move(640, 360); await page.mouse.wheel(0, 900); await page.mouse.move(820, 300); }
    }
  }
  await page.waitForTimeout(350);
  const name = `${dir}/L${lv}-${at ?? 'select'}${flags.length ? '-' + flags.join('') : ''}.png`;
  await page.screenshot({ path: name });
  console.log('saved', name);
}
await browser.close();
await server.close();
if (errors.length) { console.error('ERRORS:\n' + [...new Set(errors)].join('\n')); process.exit(1); }
