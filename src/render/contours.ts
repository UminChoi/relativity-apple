// 등고선 (marching squares). 연속 장 f(x, y)에서 값이 level인 선분들을 구한다.

export interface Segment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Region {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * 영역을 cell 간격 격자로 샘플링해 각 level의 선분 목록을 돌려준다.
 * 값이 level과 정확히 같은 평탄한 곳에서는 선이 생기지 않는다 (v > level 로만 판정).
 */
export function contours(f: (x: number, y: number) => number, region: Region, cell: number, levels: number[]): Map<number, Segment[]> {
  const nx = Math.max(1, Math.ceil((region.x1 - region.x0) / cell));
  const ny = Math.max(1, Math.ceil((region.y1 - region.y0) / cell));
  const vals = new Float64Array((nx + 1) * (ny + 1));
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const v = f(region.x0 + i * cell, region.y0 + j * cell);
      vals[j * (nx + 1) + i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const out = new Map<number, Segment[]>();
  for (const level of levels) {
    if (level < lo || level >= hi) continue;
    const segs: Segment[] = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = vals[j * (nx + 1) + i]; // 좌상
        const b = vals[j * (nx + 1) + i + 1]; // 우상
        const c = vals[(j + 1) * (nx + 1) + i + 1]; // 우하
        const d = vals[(j + 1) * (nx + 1) + i]; // 좌하
        const code = (a > level ? 1 : 0) | (b > level ? 2 : 0) | (c > level ? 4 : 0) | (d > level ? 8 : 0);
        if (code === 0 || code === 15) continue;
        const x = region.x0 + i * cell, y = region.y0 + j * cell;
        const t = (p: number, q: number) => (level - p) / (q - p);
        const top: [number, number] = [x + cell * t(a, b), y];
        const right: [number, number] = [x + cell, y + cell * t(b, c)];
        const bottom: [number, number] = [x + cell * t(d, c), y + cell];
        const left: [number, number] = [x, y + cell * t(a, d)];
        const add = (p: [number, number], q: [number, number]) => segs.push({ x0: p[0], y0: p[1], x1: q[0], y1: q[1] });
        switch (code) {
          case 1: case 14: add(left, top); break;
          case 2: case 13: add(top, right); break;
          case 4: case 11: add(right, bottom); break;
          case 8: case 7: add(bottom, left); break;
          case 3: case 12: add(left, right); break;
          case 6: case 9: add(top, bottom); break;
          case 5: add(left, top); add(right, bottom); break;
          case 10: add(top, right); add(bottom, left); break;
        }
      }
    }
    if (segs.length) out.set(level, segs);
  }
  return out;
}

/**
 * 선분들을 끝점이 이어지는 꺾은선으로 묶는다. 점선이 선분마다 다시 시작하지 않게 하기 위한 것.
 * marching squares 가 이웃 칸의 공유 변에서 같은 좌표를 내므로 끝점은 정확히 일치한다.
 */
export function chainSegments(segs: Segment[]): [number, number][][] {
  const key = (x: number, y: number) => x + ',' + y;
  const at = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (const k of [key(s.x0, s.y0), key(s.x1, s.y1)]) {
      const l = at.get(k);
      if (l) l.push(i);
      else at.set(k, [i]);
    }
  });
  const used = new Uint8Array(segs.length);
  const extend = (line: [number, number][]) => {
    for (;;) {
      const [x, y] = line[line.length - 1];
      const next = at.get(key(x, y))?.find((i) => !used[i]);
      if (next === undefined) return;
      used[next] = 1;
      const s = segs[next];
      line.push(s.x0 === x && s.y0 === y ? [s.x1, s.y1] : [s.x0, s.y0]);
    }
  };
  const out: [number, number][][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line: [number, number][] = [[segs[i].x0, segs[i].y0], [segs[i].x1, segs[i].y1]];
    extend(line);
    line.reverse();
    extend(line);
    out.push(line);
  }
  return out;
}
