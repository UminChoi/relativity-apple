// 실시간 진행 중 프레임마다 그려진 주인공 위치를 재서, 움직임이 고르게 이어지는지 확인한다.  node scripts/livecheck.mjs
// (시뮬레이션 위치는 1/60초 계단으로 변하고, 그려지는 위치는 그 사이를 보간한다)
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

const server = await createServer({ server: { port: 5196, strictPort: false }, logLevel: 'error' });
await server.listen();
let browser;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* 다음 브라우저 */ }
}
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(server.resolvedUrls.local[0] + '?level=3');
await page.waitForFunction(() => window.__game);
await page.keyboard.down('KeyD');
await page.waitForTimeout(300);
const samples = await page.evaluate(() => new Promise((resolve) => {
  const out = [];
  const tick = (t) => {
    out.push([t, window.__game.drawnHero[0], window.__game.state.hero.x]);
    if (out.length < 150) requestAnimationFrame(tick);
    else resolve(out);
  };
  requestAnimationFrame(tick);
}));
await page.keyboard.up('KeyD');
await browser.close();
await server.close();

// 프레임 사이 속도(타일/초): 고르면 모두 5에 가깝다
const stat = (col) => {
  const v = [];
  for (let i = 1; i < samples.length; i++) {
    const dt = (samples[i][0] - samples[i - 1][0]) / 1000;
    if (dt > 0) v.push((samples[i][col] - samples[i - 1][col]) / dt);
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  return { mean, sd, min: Math.min(...v), max: Math.max(...v) };
};
const f = (s) => `평균 ${s.mean.toFixed(2)} 표준편차 ${s.sd.toFixed(2)} 최소 ${s.min.toFixed(2)} 최대 ${s.max.toFixed(2)}`;
console.log(`프레임 사이 주인공 속도(타일/초, 기대값 5)`);
console.log(`  그려진 위치(보간): ${f(stat(1))}`);
console.log(`  시뮬레이션 위치   : ${f(stat(2))}`);
