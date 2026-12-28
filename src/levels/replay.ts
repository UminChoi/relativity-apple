// 입력열 형식: 공백으로 구분한 "방향×스텝수" 토큰. 방향은 U D L R UL UR DL DR, W(대기).
// 예: "R30 UR12 W60" = 오른쪽 30스텝, 오른쪽위 12스텝, 60스텝 대기. 1스텝 = 1/60초.
// 방향 뒤에 '!' 가 붙으면 그 스텝에 대시 키를 누른 것이다. 예: "R!1" = 오른쪽으로 대시.
import type { Input } from '../sim/types';

const DIRS: Record<string, Input> = {
  W: { dx: 0, dy: 0 },
  U: { dx: 0, dy: -1 },
  D: { dx: 0, dy: 1 },
  L: { dx: -1, dy: 0 },
  R: { dx: 1, dy: 0 },
  UL: { dx: -1, dy: -1 },
  UR: { dx: 1, dy: -1 },
  DL: { dx: -1, dy: 1 },
  DR: { dx: 1, dy: 1 },
};

export function decodeInputs(rle: string): Input[] {
  const out: Input[] = [];
  for (const tok of rle.trim().split(/\s+/)) {
    if (!tok) continue;
    const m = /^([A-Z]+)(!?)(\d+)$/.exec(tok);
    if (!m || !DIRS[m[1]]) throw new Error(`bad input token: ${tok}`);
    const d = m[2] ? { ...DIRS[m[1]], dash: true } : DIRS[m[1]];
    for (let i = 0; i < Number(m[3]); i++) out.push(d);
  }
  return out;
}

export function dirName(i: Input): string {
  const v = (i.dy < 0 ? 'U' : i.dy > 0 ? 'D' : '') + (i.dx < 0 ? 'L' : i.dx > 0 ? 'R' : '');
  return (v || 'W') + (i.dash ? '!' : '');
}

export function encodeInputs(inputs: Input[]): string {
  const toks: string[] = [];
  let prev = '';
  let n = 0;
  for (const i of inputs) {
    const d = dirName(i);
    if (d === prev) n++;
    else {
      if (n) toks.push(prev + n);
      prev = d;
      n = 1;
    }
  }
  if (n) toks.push(prev + n);
  return toks.join(' ');
}
