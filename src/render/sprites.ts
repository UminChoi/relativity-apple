// 픽셀 아트 스프라이트 데이터. 글자 하나가 픽셀 하나이고 PALETTE 의 색으로 바뀐다 ('.' 은 투명).
// 크기는 S = 1 일 때의 화면 크기(타일 = 20픽셀)에 맞췄다: 슬라임 0.8타일 = 16픽셀, 사과·씨앗 0.6타일 = 12픽셀.
// DOM 에 의존하지 않는다. 캔버스로 바꾸는 일은 renderer.ts 가 한다.

import { hash } from './noise';

export type RGBA = [number, number, number, number];

const hex = (s: string, a = 255): RGBA => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), a];

export const PALETTE: Record<string, RGBA> = {
  k: hex('#10131f'),
  w: hex('#ffffff'),
  p: hex('#16241a'),
  // 슬라임
  d: hex('#1f6b3d'),
  g: hex('#63e08a'),
  G: hex('#3fae68'),
  h: hex('#b8f7c8'),
  // 사과
  r: hex('#e83434'),
  R: hex('#a81e2c'),
  o: hex('#ff8a7a'),
  s: hex('#5a3d20'),
  l: hex('#6ec85a'),
  // 씨앗
  n: hex('#b08a55'),
  N: hex('#7a5a30'),
};

export interface SpriteData {
  w: number;
  h: number;
  /** RGBA, 행 우선 */
  data: Uint8ClampedArray;
}

/** 글자 그림을 RGBA 로 바꾼다. swap 으로 일부 글자의 색을 바꿀 수 있다. */
export function decodeSprite(rows: string[], swap: Record<string, RGBA> = {}): SpriteData {
  const h = rows.length, w = rows[0].length;
  const data = new Uint8ClampedArray(w * h * 4);
  rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`sprite row ${y} has width ${row.length}, expected ${w}`);
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const c = swap[ch] ?? PALETTE[ch];
      if (!c) throw new Error(`sprite uses unknown palette letter '${ch}'`);
      data.set(c, (y * w + x) * 4);
    }
  });
  return { w, h, data };
}

/** 함수로 그리는 텍스처: f(x, y) 가 색(또는 null = 투명)을 돌려준다 */
export function makeTexture(w: number, h: number, f: (x: number, y: number) => RGBA | null): SpriteData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = f(x, y);
    if (c) data.set(c, (y * w + x) * 4);
  }
  return { w, h, data };
}

// ---------- 슬라임 (16×16) ----------

export const SLIME_BODY = [
  '...dddddddddd...',
  '..dhhhhggggggd..',
  '.dhhhgggggggggd.',
  'dghhggggggggggGd',
  'dghgggggggggggGd',
  'dgggggggggggggGd',
  'dgggggggggggggGd',
  'dgggggggggggggGd',
  'dgggggggggggggGd',
  'dgggggggggggggGd',
  'dgggggggggggggGd',
  'dgggggggggggggGd',
  'dggggggggggggGGd',
  '.dgggggggggGGGd.',
  '..dGGGGGGGGGGd..',
  '...dddddddddd...',
];
/** 실패했을 때의 몸 색 */
export const SLIME_DEAD: Record<string, RGBA> = { d: hex('#4a5a4c'), g: hex('#8aa08a'), G: hex('#6c806e'), h: hex('#b4c4b4') };

// ---------- 사과 (12×12) ----------

export const APPLE = [
  '......s.ll..',
  '.....s.ll...',
  '..RRrsrrRR..',
  '.RrrrrrrrrR.',
  'RrorrrrrrrrR',
  'RroorrrrrrRR',
  'RrorrrrrrrRR',
  'RrrrrrrrrrRR',
  'RrrrrrrrrRRR',
  '.RrrrrrrRRR.',
  '.RRrrrrRRRR.',
  '..RRR..RRR..',
];
/** 신선도 단계별 색: 싱싱함 → 시들어 감 → 거의 썩음 → 썩음(곰팡이) */
export const APPLE_STAGES: Record<string, RGBA>[] = [
  {},
  { r: hex('#c4472e'), R: hex('#8a2a22'), o: hex('#e08a6a'), l: hex('#8aa84a') },
  { r: hex('#8e5a30'), R: hex('#5e3c20'), o: hex('#aa7a4a'), l: hex('#8a8040') },
  { r: hex('#62462a'), R: hex('#3e2c18'), o: hex('#5aa04a'), l: hex('#5a5a30'), s: hex('#3a2a18') },
];
/** 항성에 불탄 사과: 숯 */
export const CHARRED: Record<string, RGBA> = { r: hex('#2a1c1a'), R: hex('#140d0e'), o: hex('#7a3418'), s: hex('#0c0808'), l: hex('#241612') };
/** 신선도 비율(0~1) → APPLE_STAGES 인덱스 */
export const appleStage = (fresh: number): number => (fresh <= 0 ? 3 : fresh < 0.3 ? 2 : fresh < 0.6 ? 1 : 0);

// ---------- 씨앗 (12×12), 자라는 3단계 ----------

export const SEEDS = [
  [
    '............',
    '............',
    '............',
    '............',
    '.....l......',
    '.....nn.....',
    '....nnnn....',
    '....nNnn....',
    '....nNNn....',
    '.....NN.....',
    '............',
    '............',
  ],
  [
    '............',
    '............',
    '......ll....',
    '.....ll.....',
    '.....l......',
    '....nnnn....',
    '...nnnnnn...',
    '...nNnnnn...',
    '...nNNnnn...',
    '....NNNn....',
    '.....NN.....',
    '............',
  ],
  [
    '............',
    '...ll..ll...',
    '..llll.lll..',
    '...lllll....',
    '.....l......',
    '....nnnn....',
    '...nnnnnn...',
    '..nnNnnnnn..',
    '..nnNNnnnn..',
    '...nNNNnn...',
    '....NNNN....',
    '............',
  ],
];
/** 성장 비율(0~1) → SEEDS 인덱스 */
export const seedStage = (grown: number): number => (grown < 0.34 ? 0 : grown < 0.67 ? 1 : 2);

// ---------- 균열의 못 (13×13) ----------
// 우주의 균열과 같은 색(검은 속, 보라 테두리)의 못. 오른쪽 위에서 비스듬히 박혀 있고, 뾰족한 끝 둘레의 공간이 조금 갈라져 있다.

export const NAIL_COLORS: Record<string, RGBA> = { V: hex('#b46cff'), v: hex('#6a2ba8'), B: hex('#07030d'), H: hex('#ecd4ff') };
export const NAIL = [
  '.........VV..',
  '........VBHV.',
  '.......VBBBHV',
  '......VBBBBBV',
  '.......VBBBV.',
  '......VBVBV..',
  '.....VBV.V...',
  '....VBV......',
  '...VBV.......',
  'v.VBV..v.....',
  '.vVV.v.......',
  '..Vv.........',
  '.v..v........',
];

// ---------- 분해(배고픔): 도트가 하나씩 떨어져 나가는 슬라임 ----------
// 확대·축소로 줄이지 않는다. 16×16 그림에서 가장자리 도트를 하나씩 떼어 낸 그림을 도트 수마다 따로 만든다.
// 중심에서 먼 도트(모서리)부터 떨어지므로 처음에는 둥글어지고, 그 뒤로는 둥근 채 작아진다.

const SLIME_W = 16;
/** 온전한 몸의 도트 수 */
export const SLIME_FULL = SLIME_BODY.join('').replace(/\./g, '').length;
/** 게임 오버 직전(몸 0)의 도트 수 */
export const SLIME_MIN = 21;
/** 떼어 낼 도트를 고를 때 섞는 불규칙함 (도트 단위). 0 이면 완전한 원으로 줄어든다 */
const ERODE_NOISE = 0.75;

const inMask = (m: Uint8Array, x: number, y: number) => x >= 0 && y >= 0 && x < SLIME_W && y < SLIME_W && m[y * SLIME_W + x] === 1;
const isEdge = (m: Uint8Array, x: number, y: number) => !inMask(m, x - 1, y) || !inMask(m, x + 1, y) || !inMask(m, x, y - 1) || !inMask(m, x, y + 1);

/** 한 덩어리인가 (상하좌우로 이어짐) */
export function maskConnected(m: Uint8Array): boolean {
  const start = m.indexOf(1);
  if (start < 0) return false;
  const seen = new Uint8Array(m.length);
  const stack = [start];
  seen[start] = 1;
  let n = 0;
  while (stack.length) {
    const i = stack.pop()!;
    n++;
    const x = i % SLIME_W, y = (i - x) / SLIME_W;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      const j = ny * SLIME_W + nx;
      if (inMask(m, nx, ny) && !seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  return n === m.reduce((a, b) => a + b, 0);
}

/**
 * 도트가 떨어져 나가는 순서 (도트 번호 = y × 16 + x). 길이는 SLIME_FULL − SLIME_MIN.
 * 매번 가장자리 도트 가운데 중심에서 가장 먼 것을 뗀다(약간의 불규칙함을 섞음). 떼면 몸이 둘로 갈라지는 도트는 건너뛴다.
 */
export const SLIME_ORDER: number[] = (() => {
  const m = new Uint8Array(SLIME_W * SLIME_W);
  SLIME_BODY.forEach((row, y) => [...row].forEach((ch, x) => (m[y * SLIME_W + x] = ch === '.' ? 0 : 1)));
  const score = (i: number) => {
    const x = i % SLIME_W, y = (i - x) / SLIME_W;
    return Math.hypot(x - 7.5, y - 7.5) + ERODE_NOISE * hash(x, y, 31);
  };
  const order: number[] = [];
  for (let left = SLIME_FULL; left > SLIME_MIN; left--) {
    const edge: number[] = [];
    for (let i = 0; i < m.length; i++) if (m[i] && isEdge(m, i % SLIME_W, Math.floor(i / SLIME_W))) edge.push(i);
    edge.sort((a, b) => score(b) - score(a));
    const pick = edge.find((i) => {
      m[i] = 0;
      const ok = maskConnected(m);
      m[i] = 1;
      return ok;
    })!;
    m[pick] = 0;
    order.push(pick);
  }
  return order;
})();

/** 몸의 남은 양(0~1) → 도트 수. 도트 수는 몸에 비례해 줄어든다 (일정한 빠르기로 하나씩 떨어진다) */
export const slimeCount = (body: number): number => Math.round(SLIME_MIN + (SLIME_FULL - SLIME_MIN) * Math.max(0, Math.min(1, body)));

/** 도트가 count 개 남은 몸의 마스크 (16×16, 1 = 몸) */
export function slimeMask(count: number): Uint8Array {
  const m = new Uint8Array(SLIME_W * SLIME_W);
  SLIME_BODY.forEach((row, y) => [...row].forEach((ch, x) => (m[y * SLIME_W + x] = ch === '.' ? 0 : 1)));
  const gone = Math.max(0, Math.min(SLIME_ORDER.length, SLIME_FULL - count));
  for (let k = 0; k < gone; k++) m[SLIME_ORDER[k]] = 0;
  return m;
}

/** 도트가 count 개 남은 슬라임의 글자 그림. 새로 가장자리가 된 도트는 테두리 색(d)이 된다 */
export function slimeRows(count: number): string[] {
  const m = slimeMask(count);
  return SLIME_BODY.map((row, y) => [...row].map((ch, x) => (!m[y * SLIME_W + x] ? '.' : isEdge(m, x, y) ? 'd' : ch === 'd' ? 'g' : ch)).join(''));
}

export const slimeSprite = (count: number, swap: Record<string, RGBA> = {}): SpriteData => decodeSprite(slimeRows(count), swap);

/** 몸이 거의 다 분해됐을 때 깜빡이는 테두리 색 */
export const SLIME_WARN: Record<string, RGBA> = { d: hex('#e0503c') };

export interface SlimeFace {
  /** 왼쪽·오른쪽 눈의 왼쪽 위 x, 눈의 y, 눈의 폭·높이 (도트) */
  leftX: number;
  rightX: number;
  eyeY: number;
  eyeW: number;
  eyeH: number;
}

/** 도트 수에 맞는 얼굴 자리. 몸이 작아지면 눈이 가운데로 모이고 작아진다 (온전할 때는 원래 그림과 같다) */
export function slimeFace(count: number): SlimeFace {
  const r = Math.sqrt(count / Math.PI);
  const eyeW = r >= 7 ? 3 : r >= 4.6 ? 2 : 1;
  const eyeH = r >= 7 ? 4 : r >= 5.6 ? 3 : r >= 3.6 ? 2 : 1;
  const off = Math.max(2, Math.round(0.58 * r));
  // 눈이 테두리에 걸리면 한 칸 안쪽으로 당긴다
  const m = slimeMask(count);
  // 눈은 몸의 위아래 한가운데에 놓는다
  const rows = Array.from({ length: SLIME_W }, (_, y) => y).filter((y) => m.subarray(y * SLIME_W, (y + 1) * SLIME_W).includes(1));
  const eyeY = Math.floor((rows[0] + rows[rows.length - 1] + 1 - eyeH) / 2);
  const inside = (x0: number) => {
    for (let y = eyeY; y < eyeY + eyeH; y++) for (let x = x0; x < x0 + eyeW; x++) if (!inMask(m, x, y) || isEdge(m, x, y)) return false;
    return true;
  };
  let leftX = 8 - off, rightX = 8 + off - eyeW;
  if (!inside(leftX) && inside(leftX + 1)) leftX++;
  if (!inside(rightX) && rightX - 1 > leftX + eyeW && inside(rightX - 1)) rightX--;
  return { leftX, rightX, eyeY, eyeW, eyeH };
}
