// 개발용: 정답 리플레이 동안 스텝마다 색조·입자 비율·카메라가 얼마나 변하는지 잰다.  npx tsx scripts/smooth.ts
import { LEVELS } from '../src/levels/levels';
import { decodeInputs } from '../src/levels/replay';
import { SOLUTIONS } from '../src/levels/solutions';
import { followCamera } from '../src/render/camera';
import { tintAlpha } from '../src/render/tint';
import { timeLog2At } from '../src/sim/field';
import { createState, step } from '../src/sim/sim';

for (const level of LEVELS) {
  const s = createState(level);
  const pts: [number, number][] = [];
  for (let y = 0.5; y < s.height; y += 1) for (let x = 0.5; x < s.width; x += 1) pts.push([x, y]);
  const sample = () => {
    const h = timeLog2At(s, s.hero.x, s.hero.y);
    return pts.map(([x, y]) => timeLog2At(s, x, y) - h);
  };
  let prev = sample();
  let cam = followCamera(s, 1280, 720);
  let dA = 0, dL = 0, dZ = 0, dP = 0;
  for (const i of decodeInputs(SOLUTIONS[level.id])) {
    const hx = s.hero.x, hy = s.hero.y;
    step(s, i);
    const cur = sample();
    cur.forEach((l, k) => {
      dA = Math.max(dA, Math.abs(tintAlpha(l) - tintAlpha(prev[k])));
      dL = Math.max(dL, Math.abs(l - prev[k]));
    });
    prev = cur;
    const c = followCamera(s, 1280, 720);
    dZ = Math.max(dZ, Math.abs(Math.log2(c.scale / cam.scale)));
    // 주인공의 화면 위치 변화(px)
    dP = Math.max(dP, Math.hypot((s.hero.x - c.cx) * c.scale - (hx - cam.cx) * cam.scale, (s.hero.y - c.cy) * c.scale - (hy - cam.cy) * cam.scale));
    cam = c;
  }
  console.log(`L${level.id}: 스텝당 최대 변화  색조 알파 ${dA.toFixed(3)}  log2 비율 ${dL.toFixed(3)}  카메라 배율 log2 ${dZ.toFixed(3)}  주인공 화면 위치 ${dP.toFixed(1)}px`);
}
