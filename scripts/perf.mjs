// 개발용: 프레임 한 장(진행 + 그리기)에 드는 시간을 잰다.  node scripts/perf.mjs
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const server = await createServer({ server: { port: 5195, strictPort: false }, logLevel: 'error' });
await server.listen();
let browser;
for (const channel of ['chrome', 'msedge']) { try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* 다음 */ } }
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(server.resolvedUrls.local[0] + '?level=1');
await page.waitForFunction(() => window.__game);
const run = (name, level, key) => page.evaluate(async ([name, level, key]) => {
  const { LEVELS } = await import('/src/levels/levels.ts');
  const { GALLERY } = await import('/tests/fixtures/space.ts');
  const g = window.__game;
  g.start(0); g.setAuto(true);
  g.load(level === 'g' ? { ...GALLERY, hunger: { time: Infinity } } : { ...LEVELS[level - 1], hunger: { time: Infinity } });
  window.dispatchEvent(new KeyboardEvent('keydown', { code: key }));
  const t = [];
  await new Promise((done) => {
    let last = performance.now();
    const f = (now) => { t.push(now - last); last = now; t.length < 150 ? requestAnimationFrame(f) : done(); };
    requestAnimationFrame(f);
  });
  window.dispatchEvent(new KeyboardEvent('keyup', { code: key }));
  const s = t.slice(20).sort((a, b) => a - b);
  return `${name}: 프레임 간격 중앙 ${s[s.length >> 1].toFixed(1)}ms, 95% ${s[Math.floor(s.length * 0.95)].toFixed(1)}ms`;
}, [name, level, key]);
console.log(await run('레벨 1 걷기', 1, 'KeyD'));
console.log(await run('레벨 2 걷기', 2, 'KeyD'));
console.log(await run('레벨 3 걷기', 3, 'KeyD'));
console.log(await run('레벨 4 걷기', 4, 'KeyD'));
console.log(await run('레벨 5 걷기', 5, 'KeyD'));
console.log(await run('레벨 6 걷기', 6, 'KeyS'));
console.log(await run('모음 걷기', 'g', 'KeyS'));
await browser.close();
await server.close();
