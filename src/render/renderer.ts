// Canvas 2D 그리기 (픽셀 아트). 시뮬레이션 상태를 읽기만 하고 바꾸지 않는다.
// 화면 전체를 저해상도 캔버스(짧은 변 240픽셀 안팎)에 그리고, 페이지가 정수 배로 최근접 확대해 보여 준다 (main.ts, index.html).
// 타일·스프라이트·선·글자·UI 가 모두 같은 픽셀 격자 위에 놓인다: 좌표는 정수로 맞추고, 곡선과 글자도 1픽셀 단위로 찍는다.
// 색·크기 등 화면 표현 상수는 이 파일 위쪽과 sprites.ts 에서 고친다.
import { DASH_COST, DT, FRUIT_RADIUS, HERO_BASE_SIZE } from '../sim/constants';
import { massRadius } from '../sim/field';
import { dashLimit, gravityAt, walkLimit } from '../sim/gravity';
import { starveTime } from '../sim/sim';
import { spaceLog2At, timeLog2At } from '../sim/field';
import { lapseAt, lengthScale, metricAt } from '../sim/metric';
import type { Fruit, Level, State } from '../sim/types';
import { fruitSizeAt, heroSizeAt } from '../sim/world';
import { fallOf, fruitTimers, routeInfo, timeRatioAt } from './analysis';
import { flameDot, MASS_EXTENT, massDot, riftTexture } from './bodies';
import { levelCamera, toScreen, toWorld, type Camera } from './camera';
import { drawCosmos, makeCosmos, makeView, tickCosmos } from './cosmos';
import { chainSegments, contours, type Region, type Segment } from './contours';
import { makeParticles, particleAlpha, refitParticles, refreshRatios, stepParticles, type Particles, type Rect } from './particles';
import { coordsAt, gridCell, HeroGridSolver, screenCoords, spaceIsFlat, type SpaceGrid } from './grid';
import { GULP_SIZE, gulpSprite } from './gulp';
import { eachDot, MASS_SPREAD, MassWarps } from './masswarp';
import { warpBox, warpDots, type Dots } from './objwarp';
import { edgeMark, type EdgeMark } from './offscreen';
import { bayer, ditherLevel, pixelArc, pixelLine, TILE_PX } from './pixel';
import { newSlime, slimePose, stepSlime, type SlimeAnim } from './slime';
import {
  APPLE, APPLE_STAGES, appleStage, decodeSprite, CHARRED, NAIL, NAIL_COLORS, SEEDS, seedStage, SLIME_DEAD, SLIME_FULL, SLIME_ORDER,
  SLIME_WARN, slimeCount, slimeFace, slimeMask, slimeSprite, type SpriteData,
  PALETTE,
  type RGBA,
} from './sprites';
import { makeStars, starAlpha, starPos, type Star } from './stars';
import { tintAlpha, WARM, COOL } from './tint';
import { alphaOver, ESCAPE_STRENGTH, GRID_STRENGTH, LINE_STRENGTH, luma, stepEmphasis, strengthAt, TINT_STRENGTH } from './emphasis';

/** 시간 색조를 계산하는 블록 크기 (화면 픽셀). 블록마다 장을 한 번 샘플한다 (S = 1 에서 타일당 10칸). */
const TINT_BLOCK = 2;
/** 시간 색조의 농도 단계 수. 단계 사이는 디더링으로 잇는다 */
const TINT_LEVELS = 16;
/** 등고선 샘플 간격 (화면 픽셀). 확대해도 곡선이 각지지 않게 화면 기준으로 잡는다 */
const CONTOUR_PX = 4;
/** 등고선 값을 이만큼(log2) 안쪽으로 당겨, 중심 영역의 평탄한 가장자리에서 선이 흔들리지 않게 한다 */
const LEVEL_INSET = 0.03;
/** 화면 밖 주인공 표시의 색 (슬라임의 몸 색) */
const COLOR_HERO_MARK = '#63e08a';
/** 탈출 한계선: 걸어서 벗어날 수 있는 한계 / 대시로 벗어날 수 있는 한계 */
const COLOR_WALK_LIMIT = '#ffd060';
const COLOR_DASH_LIMIT = '#ff5a6e';
/** 하늘의 새 그림(아직 만들지 않은 장)을 만드는 데 한 프레임에 쓰는 시간 (ms). 넘으면 다음 프레임에 이어서 한다 */
const SKY_BUDGET_MS = 2;
/** 한 프레임에 하늘의 시계가 가는 시간의 한도 (초, 주인공의 시간). 되감기·건너뛰기로 시간이 튀어도 하늘은 튀지 않는다 */
const SKY_DT_MAX = 0.25;
/** 공간 격자선의 색 [r, g, b] 과 농도 (평소 / 정지 중). 선은 이 한 종류뿐이다 */
const GRID_COLOR = [143, 240, 180];
/** 레벨 시작 때 밝아지는 시간 (초) */
const INTRO_FADE = 0.22;
/** 떨어져 나간 도트(부스러기)가 보이는 시간 (초) */
const CRUMB_LIFE = 0.55;
/** 대시 잔상: 몇 스텝마다 하나 남기고, 몇 초 동안 보이는가 */
const GHOST_EVERY = 2;
const GHOST_LIFE = 0.22;
/** 몸이 이 아래로 줄면 테두리와 게이지가 깜빡인다 */
const BODY_WARN = 0.25;
const COLOR_BG = '#060812';
/** 격자선과 빈 우주의 밝기 (0~255) */
const GRID_LUMA = luma(...(GRID_COLOR as [number, number, number]));
const BG_LUMA = luma(6, 8, 18);
const COLOR_TEXT = '#e6ecff';
const COLOR_SPACE = '#8ff0b4';
const COLOR_WARM = '#ffb768';
const COLOR_COOL = '#7db8ff';
/** 글자: 작은 크기에서 또렷한 글꼴을 고르고, 그린 뒤 1비트로 끊어 픽셀 글자로 만든다 */
const FONT = 'Gulim, "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
const FONT_PX = 12;
/** 글자를 1비트로 끊는 문턱 (0~255) */
const TEXT_THRESHOLD = 120;

export interface ViewOpts {
  paused: boolean;
  /** 정지 중 카메라 이동(타일)과 배율 */
  panX: number;
  panY: number;
  zoom: number;
  /** 캔버스 픽셀 좌표 */
  mouseX: number;
  mouseY: number;
  mouseInside: boolean;
  levelNumber: number;
  flash: { kind: 'failed' | 'won'; text: string } | null;
  /** 실제 경과 시간(초), 장식 애니메이션용 */
  clock: number;
}

export function viewCamera(state: State, w: number, h: number, view: Pick<ViewOpts, 'panX' | 'panY' | 'zoom'>): Camera {
  const c = levelCamera(state, w, h);
  c.cx += view.panX;
  c.cy += view.panY;
  c.scale *= view.zoom;
  return c;
}

const fmtRatio = (r: number) => '×' + (Math.abs(r - Math.round(r)) < 0.005 ? String(Math.round(r)) : r.toFixed(2));

/** 레벨 선택 화면의 한 줄 칸 수 */
export const selectCols = (count: number) => (count <= 8 ? 4 : 5);

function toCanvas(s: SpriteData): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = s.w;
  c.height = s.h;
  const img = new ImageData(s.w, s.h);
  img.data.set(s.data);
  c.getContext('2d')!.putImageData(img, 0, 0);
  return c;
}

const APPLE_SPRITES = APPLE_STAGES.map((sw) => decodeSprite(APPLE, sw));
const GHOST: RGBA = [184, 247, 200, 255];
/** 슬라임의 색: 보통 / 실패 / 경고 / 잔상 */
const SLIME_LOOK: Record<'normal' | 'dead' | 'warn' | 'ghost', Record<string, RGBA>> = { normal: {}, dead: SLIME_DEAD, warn: SLIME_WARN, ghost: { d: GHOST, g: GHOST, G: GHOST, h: GHOST } };

/** 스프라이트·타일을 캔버스로 만들어 둔다 */
function buildArt() {
  return {
    apple: APPLE_SPRITES.map(toCanvas),
    seed: SEEDS.map((rows) => toCanvas(decodeSprite(rows))),
    charred: toCanvas(decodeSprite(APPLE, CHARRED)),
    nail: toCanvas(decodeSprite(NAIL, NAIL_COLORS)),
  };
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  /** 레벨의 균열 그림 (균열이 없으면 null)과 그 왼쪽 위의 월드 좌표 */
  private rift: { cv: HTMLCanvasElement; x0: number; y0: number } | null = null;
  private tint: HTMLCanvasElement;
  private tctx: CanvasRenderingContext2D;
  /** 공간 격자의 거리 함수: 주인공의 지금 위치가 기준점 (주인공이 움직이거나 장이 바뀔 때만 다시 푼다) */
  private grid: SpaceGrid = { u: null, v: null };
  private solver = new HeroGridSolver();
  /** 화면 픽셀마다의 격자 좌표 (U, V). 격자선과 배경의 하늘이 함께 쓴다 */
  private uv = new Float32Array(0);
  /** 배경의 우주 (cosmos.ts): 깊이가 다른 겹의 천체들, 천체마다의 시계와 지금 모습을 합친 하늘 그림 */
  private cosmos = makeCosmos();
  private cosmosView = makeView(this.cosmos);
  private skyRates = new Float32Array(this.cosmos.bodies.length);
  /** 하늘의 시계를 마지막으로 보낸 때 (animT) */
  private skyT = 0;
  /** 장 표현의 강조 정도 (0 = 평상시의 옅은 표현, 1 = 정지 화면의 강조)와, 그것을 마지막으로 옮긴 때 (실제 시각, ms) */
  private emphasis = 0;
  private emphasisAt = -1;
  private skyImg: ImageData | null = null;
  private skyPix = new Uint32Array(0);
  private skyCv: HTMLCanvasElement;
  private skyCtx: CanvasRenderingContext2D;
  /** 물체를 변환된 좌표로 그릴 때 쓰는 작업 캔버스와, 도트 그림에서 읽어 둔 도트 (그림이 바뀌지 않는 것만) */
  private objCv: HTMLCanvasElement;
  private octx: CanvasRenderingContext2D;
  private dotsOf = new WeakMap<HTMLCanvasElement, Dots>();
  private spaceCv: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private holeCv: HTMLCanvasElement;
  private hctx: CanvasRenderingContext2D;
  private heroCv: HTMLCanvasElement;
  private heroCtx: CanvasRenderingContext2D;
  private textCv: HTMLCanvasElement;
  private textCtx: CanvasRenderingContext2D;
  private textCache = new Map<string, HTMLCanvasElement>();
  private art = buildArt();
  /** 떠다니는 입자. 화면에 보이는 범위를 알아야 놓을 수 있어서, 레벨을 시작한 뒤 처음 그릴 때 만든다 */
  private particles: Particles | null = null;
  private stars: Star[] = makeStars();
  private slime: SlimeAnim = newSlime();
  /** 도트 수·색별 슬라임 그림 */
  private slimeArt = new Map<string, HTMLCanvasElement>();
  /** 직전 스텝의 도트 수 (줄어든 만큼 부스러기를 떨군다) */
  private lastCount = SLIME_FULL;
  /** 떨어져 나간 도트. 위치·속도는 타일 좌표, life 는 남은 시간(초) */
  private crumbs: { x: number; y: number; vx: number; vy: number; life: number; dark: boolean }[] = [];
  /** 굶어서 실패했을 때 남은 몸이 모두 흩어졌는가 (그 뒤로는 몸을 그리지 않는다) */
  private scattered = false;
  /** 불타는 사과마다 불이 붙은 뒤 지난 시간 (초) */
  private burnT = new Map<Fruit, number>();
  /** 대시 잔상 */
  private ghosts: { x: number; y: number; size: number; count: number; life: number }[] = [];
  /** 시뮬레이션과 함께 가는 장식용 시계 (초). 정지 중에는 멈춘다: 별, 등고선의 흐름, 블랙홀의 원반 */
  private animT = 0;
  /** 레벨을 시작한 시각 (짧게 밝아지며 나타나는 데 사용) */
  private introAt = -1e9;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    const make = (read = false): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      return [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)!];
    };
    [this.tint, this.tctx] = make();
    [this.spaceCv, this.sctx] = make();
    [this.objCv, this.octx] = make();
    [this.skyCv, this.skyCtx] = make();
    [this.holeCv, this.hctx] = make();
    [this.heroCv, this.heroCtx] = make();
    [this.textCv, this.textCtx] = make(true);
    this.heroCv.width = this.heroCv.height = 16;
  }

  /** 레벨을 새로 시작할 때 */
  reset(state: State) {
    this.particles = null;
    const rift = riftTexture(state);
    this.rift = rift && { cv: toCanvas(rift), x0: rift.x0, y0: rift.y0 };
    this.slime = newSlime();
    this.lastCount = slimeCount(state.hero.body);
    this.crumbs = [];
    this.ghosts = [];
    this.scattered = false;
    this.burnT.clear();
    this.introAt = performance.now();
    this.emphasis = 0;
    this.emphasisAt = -1;
  }

  /** 시뮬레이션 한 스텝마다 호출 (게임 오버 뒤에도 이어지고, 정지 중에는 호출하지 않는다) */
  stepped(state: State) {
    for (const f of state.fruits) if (f.lostTo === 'star') this.burnT.set(f, (this.burnT.get(f) ?? -DT) + DT);
    if (this.particles) stepParticles(this.particles, state);
    stepSlime(this.slime, state);
    this.stepBody(state);
    this.animT += DT;
  }

  /** 분해 표시: 이번 스텝에 떨어져 나간 도트를 부스러기로 날리고, 대시 중이면 잔상을 남긴다 */
  private stepBody(state: State) {
    const hero = state.hero;
    const size = heroSizeAt(state, hero.x, hero.y);
    const count = slimeCount(hero.body);
    for (let k = SLIME_FULL - this.lastCount; k < SLIME_FULL - count; k++) {
      const i = SLIME_ORDER[k];
      const px = i % 16, py = (i - px) / 16;
      const ox = (px + 0.5) / 16 - 0.5, oy = (py + 0.5) / 16 - 0.5;
      const n = Math.hypot(ox, oy) || 1;
      // 바깥쪽으로 흩어진다. 대시 중에는 뒤쪽으로 길게 날린다. (도트 번호로 정한 불규칙함: 같은 입력에는 같은 모습)
      const r = ((i * 2654435761) >>> 0) / 4294967296;
      const sp = (0.8 + 1.6 * r) * size;
      const back = hero.dash > 0 ? 5 * size * (0.4 + r) : 0;
      this.crumbs.push({ x: hero.x + ox * size, y: hero.y + oy * size, vx: (ox / n) * sp - hero.dashX * back, vy: (oy / n) * sp - hero.dashY * back, life: CRUMB_LIFE * (0.6 + 0.4 * r), dark: (px + py) % 3 === 0 });
    }
    this.lastCount = count;
    // 굶거나 블랙홀에 삼켜져 실패: 남은 도트가 한꺼번에 흩어진다
    if (hero.gone && !this.scattered) {
      this.scattered = true;
      slimeMask(count).forEach((on, i) => {
        if (!on) return;
        const px = i % 16, py = (i - px) / 16;
        const ox = (px + 0.5) / 16 - 0.5, oy = (py + 0.5) / 16 - 0.5;
        const r = ((i * 2654435761) >>> 0) / 4294967296;
        const a = r * Math.PI * 2, sp = (1.5 + 3 * ((i * 40503) % 7) / 7) * size;
        this.crumbs.push({ x: hero.x + ox * size, y: hero.y + oy * size, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + 0.4 * r, dark: i % 3 === 0 });
      });
    }
    if (hero.dash > 0 && state.steps % GHOST_EVERY === 0) this.ghosts.push({ x: hero.x, y: hero.y, size, count, life: GHOST_LIFE });
    this.stepBits();
  }

  /** 부스러기와 잔상을 한 스텝(1/60초)만큼 진행 */
  private stepBits() {
    for (const c of this.crumbs) {
      c.x += c.vx * DT;
      c.y += c.vy * DT;
      c.vx *= 0.93;
      c.vy *= 0.93;
      c.life -= DT;
    }
    this.crumbs = this.crumbs.filter((c) => c.life > 0);
    for (const g of this.ghosts) g.life -= DT;
    this.ghosts = this.ghosts.filter((g) => g.life > 0);
  }

  /** 도트가 count 개 남은 슬라임 그림 (색: 보통 / 실패 / 경고 / 잔상) */
  private slimeCanvas(count: number, kind: 'normal' | 'dead' | 'warn' | 'ghost'): HTMLCanvasElement {
    const key = `${count}:${kind}`;
    let cv = this.slimeArt.get(key);
    if (!cv) {
      cv = toCanvas(slimeSprite(count, SLIME_LOOK[kind]));
      this.slimeArt.set(key, cv);
    }
    return cv;
  }

  /** 클리어한 뒤(다음 레벨로 넘어가기 전) 슬라임 애니메이션만 이어 간다 */
  idle(state: State, dt: number) {
    for (let n = Math.min(6, Math.round(dt * 60)); n > 0; n--) {
      stepSlime(this.slime, state);
      this.stepBits();
    }
    this.animT += dt;
  }

  private get w() {
    return this.canvas.width;
  }
  private get h() {
    return this.canvas.height;
  }

  private visible(cam: Camera, state: State, margin: number): Region {
    const [wx0, wy0] = toWorld(cam, this.w, this.h, 0, 0);
    const [wx1, wy1] = toWorld(cam, this.w, this.h, this.w, this.h);
    return {
      x0: Math.max(state.bounds.x0 - margin, wx0),
      y0: Math.max(state.bounds.y0 - margin, wy0),
      x1: Math.min(state.bounds.x1 + margin, wx1),
      y1: Math.min(state.bounds.y1 + margin, wy1),
    };
  }

  // ---------- 픽셀 도구 ----------

  /** 월드 좌표 → 화면 픽셀 (정수) */
  private sx(cam: Camera, x: number) {
    return Math.round((x - cam.cx) * cam.scale + this.w / 2);
  }
  private sy(cam: Camera, y: number) {
    return Math.round((y - cam.cy) * cam.scale + this.h / 2);
  }

  private rect(x: number, y: number, w: number, h: number, color: string, alpha = 1) {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    ctx.globalAlpha = 1;
  }

  /** t픽셀 두께의 테두리 */
  private frame(x: number, y: number, w: number, h: number, color: string, alpha = 1, t = 1) {
    this.rect(x, y, w, t, color, alpha);
    this.rect(x, y + h - t, w, t, color, alpha);
    this.rect(x, y + t, t, h - 2 * t, color, alpha);
    this.rect(x + w - t, y + t, t, h - 2 * t, color, alpha);
  }

  /**
   * 화면 좌표 꺾은선을 1픽셀 선으로 찍는다. dash = [켜짐, 꺼짐] 픽셀 수, phase 로 점선이 흐른다.
   * fillStyle 과 globalAlpha 는 부르는 쪽에서 정한다.
   */
  private polyline(ctx: CanvasRenderingContext2D, pts: [number, number][], dash: [number, number] | null = null, phase = 0) {
    const { w, h } = this;
    const period = dash ? dash[0] + dash[1] : 1;
    let n = Math.floor(phase), lastX = NaN, lastY = NaN;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      if ((ax < 0 && bx < 0) || (ay < 0 && by < 0) || (ax > w && bx > w) || (ay > h && by > h)) continue;
      pixelLine(ax, ay, bx, by, (x, y) => {
        if (x === lastX && y === lastY) return;
        lastX = x;
        lastY = y;
        n++;
        if (dash && ((n % period) + period) % period >= dash[0]) return;
        if (x >= 0 && y >= 0 && x < w && y < h) ctx.fillRect(x, y, 1, 1);
      });
    }
  }

  /** 꽉 찬 원 (가로줄로 채움) */
  private disc(cx: number, cy: number, r: number, color: string, alpha = 1) {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    cx = Math.round(cx);
    cy = Math.round(cy);
    for (let dy = -Math.floor(r); dy <= Math.floor(r); dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(cx - half, cy + dy, 2 * half + 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  /** 원 둘레의 픽셀 고리. frac 만큼만 (12시부터 시계 방향) */
  private ring(cx: number, cy: number, r: number, frac: number, color: string, alpha = 1, thick = 1) {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    cx = Math.round(cx);
    cy = Math.round(cy);
    for (let t = 0; t < thick; t++) for (const [x, y] of pixelArc(r - t, frac)) ctx.fillRect(cx + x, cy + y, 1, 1);
    ctx.globalAlpha = 1;
  }

  /**
   * 물체의 도트 그림을 격자·하늘과 같은 좌표 변환으로 그린다 (objwarp.ts).
   * 물체는 월드의 (wx, wy) 에 있고 고유 길이로 lw × lh 를 차지한다. 화면 픽셀마다 그 픽셀의 격자 좌표 (U, V) — 격자와 하늘이 쓰는
   * 바로 그 버퍼 — 가 가리키는 도트를 골라 온다. 그림을 늘이거나 줄여 붙이지 않으므로 도트가 섞이지 않고,
   * 평탄한 곳에서는 그림 그대로, 밀도 S 인 곳에서는 1 / S 로 눌려(격자가 비스듬하면 함께 기울어) 보인다.
   * changing: 프레임마다 내용이 바뀌는 그림(주인공)은 도트를 매번 다시 읽는다.
   */
  private warped(state: State, cam: Camera, img: HTMLCanvasElement, wx: number, wy: number, lw: number, lh = lw, changing = false) {
    const { ctx, octx, w, h } = this;
    const [sx, sy] = toScreen(cam, w, h, wx, wy);
    const box = warpBox(sx, sy, lw, lh, cam.scale, w, h);
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    if (bw <= 0 || bh <= 0) return;
    let dots = changing ? undefined : this.dotsOf.get(img);
    if (!dots) {
      dots = { w: img.width, h: img.height, data: img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data };
      if (!changing) this.dotsOf.set(img, dots);
    }
    const [u0, v0] = coordsAt(this.grid, wx, wy);
    const out = octx.createImageData(bw, bh);
    if (!warpDots(this.uv, w, dots, u0, v0, lw, lh, box, out.data)) return;
    if (this.objCv.width < bw || this.objCv.height < bh) {
      this.objCv.width = Math.max(this.objCv.width, bw);
      this.objCv.height = Math.max(this.objCv.height, bh);
    }
    octx.putImageData(out, 0, 0);
    ctx.drawImage(this.objCv, 0, 0, bw, bh, box.x0, box.y0, bw, bh);
  }

  /**
   * 픽셀 글자: 글꼴로 그린 뒤 문턱값으로 1비트로 끊고 어두운 테두리를 두른 비트맵을 만들어 캐시한다.
   * 화면의 다른 것들과 같은 픽셀 격자에 놓인다.
   */
  private textBitmap(s: string, color: string, size: number, bold: boolean): HTMLCanvasElement {
    const key = `${size}${bold ? 'b' : ''}|${color}|${s}`;
    const hit = this.textCache.get(key);
    if (hit) return hit;
    if (this.textCache.size > 600) this.textCache.clear();
    const t = this.textCtx;
    const font = `${bold ? 700 : 400} ${size}px ${FONT}`;
    t.font = font;
    const W = Math.max(1, Math.ceil(t.measureText(s).width)) + 4, H = size + 6;
    if (this.textCv.width < W || this.textCv.height < H) {
      this.textCv.width = Math.max(this.textCv.width, W);
      this.textCv.height = Math.max(this.textCv.height, H);
    }
    t.clearRect(0, 0, this.textCv.width, this.textCv.height);
    t.font = font;
    t.textAlign = 'left';
    t.textBaseline = 'middle';
    t.fillStyle = '#ffffff';
    t.fillText(s, 2, H / 2 + 0.5);
    const src = t.getImageData(0, 0, W, H).data;
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && src[(y * W + x) * 4 + 3] >= TEXT_THRESHOLD;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const octx = out.getContext('2d')!;
    octx.fillStyle = color;
    octx.fillRect(0, 0, 1, 1);
    const rgb = octx.getImageData(0, 0, 1, 1).data;
    const img = octx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      if (on(x, y)) {
        img.data[k] = rgb[0];
        img.data[k + 1] = rgb[1];
        img.data[k + 2] = rgb[2];
        img.data[k + 3] = 255;
      } else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1) || on(x - 1, y - 1) || on(x + 1, y - 1) || on(x - 1, y + 1) || on(x + 1, y + 1)) {
        img.data[k] = 5;
        img.data[k + 1] = 7;
        img.data[k + 2] = 16;
        img.data[k + 3] = 225;
      }
    }
    octx.putImageData(img, 0, 0);
    this.textCache.set(key, out);
    return out;
  }

  /** (x, y) 는 글자의 세로 중심, 가로는 align 기준. 그린 글자의 너비를 돌려준다. */
  private text(s: string, x: number, y: number, color: string = COLOR_TEXT, align: CanvasTextAlign = 'left', size = FONT_PX, bold = false): number {
    const bmp = this.textBitmap(s, color, size, bold);
    const tw = bmp.width - 4;
    const left = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
    this.ctx.globalAlpha = 1;
    this.ctx.drawImage(bmp, Math.round(left) - 2, Math.round(y - bmp.height / 2));
    return tw;
  }

  private textWidth(s: string, size = FONT_PX, bold = false): number {
    return this.textBitmap(s, COLOR_TEXT, size, bold).width - 4;
  }

  // ---------- 한 프레임 ----------

  draw(state: State, view: ViewOpts) {
    const { ctx, w, h } = this;
    const cam = viewCamera(state, w, h, view);
    // 입자가 생기는 범위 = 지금 화면에 보이는 범위. 멈춰 있는 동안 화면이 바뀌면(축소·이동) 입자를 새 화면에 그대로 옮겨 놓는다
    const [vx0, vy0] = toWorld(cam, w, h, 0, 0), [vx1, vy1] = toWorld(cam, w, h, w, h);
    const seen: Rect = { x0: vx0, y0: vy0, x1: vx1, y1: vy1 };
    if (!this.particles) this.particles = makeParticles(state, seen);
    else if (view.paused) refitParticles(this.particles, seen);
    else this.particles.rect = seen;
    refreshRatios(this.particles, state);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, w, h);

    // 겹치는 순서 (아래 → 위): 배경(하늘, 공간 왜곡대로 변형) → 공간장(격자) → 시간장(색조 → 등고선) → 그 밖의 모든 것(균열 → 질량체 → 물체 → 값·UI).
    // 두 장은 배경 바로 위, 다른 모든 요소의 아래에 있다. 바닥은 그리지 않는다(열린 공간): 장과 하늘이 그대로 보인다.
    this.updateCoords(state, cam);
    this.drawSky(state, cam);
    // 장의 표현은 평상시에는 옅고 정지(분석) 화면에서만 강조된다. 넘어갈 때는 짧게 이어서 바뀐다 (emphasis.ts)
    const nowMs = performance.now();
    this.emphasis = stepEmphasis(this.emphasis, view.paused, this.emphasisAt < 0 ? 0 : (nowMs - this.emphasisAt) / 1000);
    this.emphasisAt = nowMs;
    const e = this.emphasis;
    this.drawGrid(cam, strengthAt(GRID_STRENGTH, e));
    this.drawTimeTint(state, cam, strengthAt(TINT_STRENGTH, e));

    const heroLogT = timeLog2At(state, state.hero.x, state.hero.y);
    // 등고선은 맵 안에서만 그린다 (허공 위에 선이 떠 있지 않게)
    const region = this.visible(cam, state, 0);
    const hasRegion = region.x1 > region.x0 && region.y1 > region.y0;
    const cell = Math.min(0.25, Math.max(0.04, CONTOUR_PX / cam.scale));

    // 시간 등고선: 주인공 현재 위치 대비 비율. 평소에는 옅은 점선이 그 자리의 시간 빠르기만큼 흐르고, 정지 중에는 실선 (값은 맨 위에 적는다)
    const tLevels: number[] = [];
    // ×1 선은 그리지 않는다 (주인공이 선 곳이 곧 ×1)
    for (let k = -10; k <= 10; k++) if (k !== 0) tLevels.push(k * 0.5 - Math.sign(k) * LEVEL_INSET);
    const tCont = hasRegion && (state.timeSrc.length || state.masses.length) ? contours((x, y) => timeLog2At(state, x, y) - heroLogT, region, cell, tLevels) : new Map<number, Segment[]>();
    const tColor = (lv: number) => (lv > 0.01 ? COLOR_WARM : lv < -0.01 ? COLOR_COOL : '#ffffff');
    if (view.paused) this.strokeContours(cam, tCont, tColor, strengthAt(LINE_STRENGTH, e), null, () => 0);
    else this.strokeContours(cam, tCont, tColor, strengthAt(LINE_STRENGTH, e), [3, 4], (lv) => -this.animT * 14 * Math.pow(2, lv));

    // 밀도 등고선은 긋지 않고, 정지 중 값을 적을 자리를 찾는 데만 계산한다 (공간장의 선은 격자 하나).
    const sLevels: number[] = [];
    // 밀도 2배까지는 0.25(log2) 간격, 그 위(블랙홀)는 0.5 간격
    for (let k = -4; k <= 8; k++) if (k !== 0 && (k <= 4 || k % 2 === 0)) sLevels.push(k * 0.25 - Math.sign(k) * LEVEL_INSET);
    const sCont = view.paused && hasRegion && !spaceIsFlat(state) ? contours((x, y) => spaceLog2At(state, x, y), region, cell, sLevels) : new Map<number, Segment[]>();

    // 시간의 흐름을 보여 주는 입자도 시간장의 일부다: 균열과 물체 아래에 그린다
    this.drawParticles(state, cam);

    // 여기부터는 장보다 위: 균열, 질량체, 물체
    this.drawRifts(cam);
    this.drawMasses(state, cam);
    this.drawEscapeLimits(state, cam, strengthAt(ESCAPE_STRENGTH, e));
    if (view.paused) this.drawPull(state, cam);
    this.drawFruits(state, cam);
    this.drawBodyBits(state, cam);
    this.drawHero(state, cam);

    if (view.paused) {
      // 라벨끼리 겹치지 않게: 먼저 놓은 것의 자리(가운데 x, y, 반너비)를 기억한다. 남은 시간 → 시간 비율 → 밀도 순.
      const placed: [number, number, number][] = [];
      this.drawTimers(state, cam, placed);
      // 질량체의 몸 위에는 이름표를 놓지 않는다
      for (const m of state.masses) {
        const [x, y] = toScreen(cam, w, h, m.x, m.y), a = massRadius(m) * cam.scale;
        for (let dy = -a; dy <= a; dy += Math.max(4, a / 2)) placed.push([x, y + dy, a]);
      }
      this.labelLimits(state, cam, placed);
      this.labelContours(cam, tCont, (lv) => fmtRatio(Math.pow(2, Math.round(lv * 2) / 2)), tColor, placed, tCont.size > 4 ? 1 : 3);
      this.labelContours(cam, sCont, (lv) => '밀도 ' + Math.pow(2, Math.round(lv * 4) / 4).toFixed(2), () => COLOR_SPACE, placed, 1);
      this.drawMouseInfo(state, cam, view);
      this.drawPauseFrame(view);
    }
    // 레벨 시작: 뚝 끊겨 바뀌지 않도록 짧게 밝아지며 나타난다 (표시만, 게임은 바로 진행)
    const intro = 1 - (performance.now() - this.introAt) / (INTRO_FADE * 1000);
    if (intro > 0) this.rect(0, 0, w, h, COLOR_BG, Math.ceil(intro * intro * 5) / 5);
    this.drawOffscreenFruits(state, cam);
    this.drawOffscreenHero(state, cam);
    this.drawHud(state, view);
    if (view.flash) this.drawFlash(view.flash);
  }

  // ---------- 배경 ----------

  /** 별: 화면 아래쪽 바깥의 한 점을 중심으로 원호를 그리며 천천히 돈다. 카메라가 움직이면 아주 조금 밀린다(시차). */
  private drawStars(t: number, cam: Camera) {
    const { ctx, w, h } = this;
    const ox = Math.round(cam.cx * cam.scale * 0.04), oy = Math.round(cam.cy * cam.scale * 0.04);
    ctx.fillStyle = '#cfd8ff';
    for (const s of this.stars) {
      const [fx, fy] = starPos(s, t, w, h);
      const x = Math.round(fx) - ox, y = Math.round(fy) - oy;
      if (x < -1 || y < -1 || x > w || y > h) continue;
      const a = starAlpha(s, t);
      ctx.globalAlpha = a;
      ctx.fillRect(x, y, 1, 1);
      if (s.big) {
        ctx.globalAlpha = a * 0.55;
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 우주의 균열: 지나갈 수 없는 곳. 레벨을 시작할 때 만들어 둔 그림을 카메라 배율로 최근접 확대한다 */
  private drawRifts(cam: Camera) {
    if (!this.rift) return;
    const { cv, x0, y0 } = this.rift;
    const [sx, sy] = toScreen(cam, this.w, this.h, x0, y0);
    const k = cam.scale / TILE_PX;
    this.ctx.drawImage(cv, Math.round(sx), Math.round(sy), Math.round(cv.width * k), Math.round(cv.height * k));
  }

  /**
   * 시간장의 색조: 화면 블록마다 T(그 위치) / T(주인공) 을 샘플하고, 농도를 몇 단계로 줄여 디더링한다.
   * 하늘과 격자 바로 위, 다른 모든 요소(균열, 물체)의 아래에 칠한다.
   */
  private drawTimeTint(state: State, cam: Camera, strength: number) {
    const { ctx, w, h } = this;
    if (state.timeSrc.length === 0 && state.masses.length === 0) return;
    if (this.tint.width !== w || this.tint.height !== h) {
      this.tint.width = w;
      this.tint.height = h;
    }
    const img = this.tctx.createImageData(w, h);
    const data = img.data;
    const heroLogT = timeLog2At(state, state.hero.x, state.hero.y);
    for (let by = 0; by < h; by += TINT_BLOCK) {
      const wy = (by + TINT_BLOCK / 2 - h / 2) / cam.scale + cam.cy;
      for (let bx = 0; bx < w; bx += TINT_BLOCK) {
        const wx = (bx + TINT_BLOCK / 2 - w / 2) / cam.scale + cam.cx;
        const l = timeLog2At(state, wx, wy) - heroLogT;
        const a = tintAlpha(l) * strength;
        if (a < 0.5 / TINT_LEVELS / 16) continue;
        const c = l >= 0 ? WARM : COOL;
        for (let y = by; y < by + TINT_BLOCK && y < h; y++) for (let x = bx; x < bx + TINT_BLOCK && x < w; x++) {
          const q = ditherLevel(a, TINT_LEVELS, x, y);
          if (q <= 0) continue;
          const k = (y * w + x) * 4;
          data[k] = c[0];
          data[k + 1] = c[1];
          data[k + 2] = c[2];
          data[k + 3] = q * 255;
        }
      }
    }
    this.tctx.putImageData(img, 0, 0);
    ctx.drawImage(this.tint, 0, 0);
  }

  /**
   * 공간장: 고유 거리의 격자 (grid.ts). 화면 픽셀마다 그 자리의 격자 좌표 (U, V) = (주인공의 좌표 + 주인공을 지나는 세로선·가로선에서의 고유 거리)를 읽어,
   * 이웃 픽셀과 칸 번호가 달라지는 곳(격자선이 지나는 곳)에 한 픽셀을 찍는다. 이웃한 선 사이의 고유 거리는 어디서나 1 이라
   * 천체 위를 지나는 선은 그만큼 진하게 찍어(alphaOver) 빈 우주 위에서와 똑같이 읽힌다: 배경은 언제나 격자의 뒤에 있다.
   * 밀도가 높은 곳에서는 선이 촘촘해지고 휜다. 평탄한 레벨에서는 타일 경계와 겹치는 정사각 격자다. 화면 전체에 깔고, 벽과 물체는 그 위에 그려진다.
   */
  private drawGrid(cam: Camera, strength: number) {
    const { ctx, sctx, w, h, uv, skyPix } = this;
    if (this.spaceCv.width !== w || this.spaceCv.height !== h) {
      this.spaceCv.width = w;
      this.spaceCv.height = h;
    }
    const img = sctx.createImageData(w, h);
    const data = img.data;
    // 많이 축소하면 선이 빽빽해지므로 옅게 한다
    const alpha = strength * Math.min(1, cam.scale / 14);
    const plain = Math.round(255 * alpha);
    let any = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 2;
        const cu = gridCell(uv[p]), cv = gridCell(uv[p + 1]);
        // 왼쪽·위쪽 픽셀과 칸 번호가 다르면 그 사이로 격자선이 지난다
        const line = (x > 0 && (gridCell(uv[p - 2]) !== cu || gridCell(uv[p - 1]) !== cv)) || (y > 0 && (gridCell(uv[p - 2 * w]) !== cu || gridCell(uv[p - 2 * w + 1]) !== cv));
        if (!line) continue;
        const k = (y * w + x) * 4;
        data[k] = GRID_COLOR[0];
        data[k + 1] = GRID_COLOR[1];
        data[k + 2] = GRID_COLOR[2];
        const under = skyPix[y * w + x]; // 이 픽셀의 하늘 (0 = 빈 우주)
        data[k + 3] = under === 0 ? plain : Math.round(255 * alphaOver(alpha, GRID_LUMA, BG_LUMA, luma(under & 255, (under >>> 8) & 255, (under >>> 16) & 255)));
        any = true;
      }
    }
    if (!any) return;
    sctx.putImageData(img, 0, 0);
    ctx.drawImage(this.spaceCv, 0, 0);
  }

  /**
   * 화면 픽셀마다의 격자 좌표 (U, V) 를 구해 둔다. 기준점은 주인공의 지금 위치다: 주인공을 지나는 세로선·가로선에서 잰 고유 거리.
   * 주인공이 움직였거나 장이 바뀌었으면 거리 함수를 다시 풀고, 둘 다 그대로면(정지 중 등) 풀어 둔 것을 그대로 쓴다.
   */
  private updateCoords(state: State, cam: Camera) {
    const { w, h } = this;
    this.grid = this.solver.get(state);
    if (this.uv.length !== w * h * 2) this.uv = new Float32Array(w * h * 2);
    screenCoords(this.grid, cam, w, h, this.uv);
  }

  /**
   * 배경의 우주 (cosmos.ts): 먼 성운·은하군, 별, 은하, 성운, 행성, 항성계. 화면 픽셀마다 그 자리의 격자 좌표 (U, V) 에 있는 하늘 도트를 그대로 가져온다(최근접).
   * 격자와 같은 좌표라, 하늘 그림은 격자 칸과 똑같이 눌리고 휜다: 밀도가 높은 곳에서는 1 / S 로 작아 보이고 평탄한 곳에서는 그림 그대로다.
   * 천체는 저마다 자기 시계로 돈다(자전·공전·회전·반짝임). 그 시계는 주인공의 시간 dt 동안 dt × N(천체가 보이는 자리) / N(주인공 자리) 만큼 간다:
   * 시간이 느린 곳의 천체는 느리게 돌고, 블랙홀 가까이에서는 거의 멈춘다. 정지(분석) 중에는 주인공의 시간이 가지 않으므로 하늘도 멈춘다.
   * 하늘은 맨 아래의 배경이다: 화면 전체에 그리고, 격자·시간장·균열·물체가 모두 그 위에 온다.
   */
  private drawSky(state: State, cam: Camera) {
    const { ctx, skyCtx, w, h, uv } = this;
    if (this.skyCv.width !== w || this.skyCv.height !== h || !this.skyImg) {
      this.skyCv.width = w;
      this.skyCv.height = h;
      this.skyImg = skyCtx.createImageData(w, h);
      this.skyPix = new Uint32Array(this.skyImg.data.buffer);
    }
    const dt = Math.min(SKY_DT_MAX, Math.max(0, this.animT - this.skyT));
    this.skyT = this.animT;
    const lapse = (px: number, py: number) => {
      const [wx, wy] = toWorld(cam, w, h, px + 0.5, py + 0.5);
      return Math.max(0, lapseAt(state, wx, wy));
    };
    tickCosmos(this.cosmos, this.cosmosView, uv, w, h, lapse, Math.max(1e-3, lapseAt(state, state.hero.x, state.hero.y)), dt, this.skyRates, SKY_BUDGET_MS);
    drawCosmos(this.cosmosView.tex, uv, w, h, this.skyPix);
    skyCtx.putImageData(this.skyImg, 0, 0);
    ctx.drawImage(this.skyCv, 0, 0);
  }

  private readonly massWarps = new MassWarps();

  /**
   * 질량체 (bodies.ts): 항성, 중성자별, 블랙홀. 혼자 있으면 표면이 판정과 정확히 같은 자리에 오는 원이다. 다른 질량체가 있으면 사과·격자와 같은 변환으로 휜다 (masswarp.ts).
   * 표면 무늬는 자기 시계로 움직인다. 블랙홀의 원반만은 바깥에 있으므로 주인공의 시간으로 돈다.
   */
  private drawMasses(state: State, cam: Camera) {
    const { ctx, hctx, w, h } = this;
    for (const [i, m] of state.masses.entries()) {
      const { kind, pinned } = m.def, radius = massRadius(m);
      const a = radius * cam.scale, warp = this.massWarps.get(state, i), R = Math.ceil(a * MASS_EXTENT[kind] * (warp ? MASS_SPREAD : 1)) + 1;
      const [cx, cy] = toScreen(cam, w, h, m.x, m.y);
      // 화면에 걸친 부분만 계산한다
      const x0 = Math.max(0, Math.floor(cx - R)), y0 = Math.max(0, Math.floor(cy - R)), x1 = Math.min(w, Math.ceil(cx + R)), y1 = Math.min(h, Math.ceil(cy + R));
      const W = x1 - x0, H = y1 - y0;
      if (W <= 0 || H <= 0) continue;
      this.holeCv.width = W;
      this.holeCv.height = H;
      const img = hctx.createImageData(W, H), d = img.data;
      const t = kind === 'hole' ? this.animT : m.clock;
      const dot = (x: number, y: number, u: number, v: number) => {
        const c = massDot(kind, u, v, t, bayer(x0 + x, y0 + y));
        if (!c) return;
        const k = (y * W + x) * 4;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
        d[k + 3] = 255;
      };
      if (warp) eachDot(warp, cam.scale, MASS_EXTENT[kind], x0 - cx, y0 - cy, W, H, dot);
      else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dot(x, y, (x0 + x + 0.5 - cx) / a, (y0 + y + 0.5 - cy) / a);
      hctx.putImageData(img, 0, 0);
      ctx.drawImage(this.holeCv, x0, y0);
      if (pinned) this.drawNail(cx, cy, Math.max(13, a * 1.3));
    }
  }

  /** 균열의 못: 뾰족한 끝이 (x, y) 에 박혀 있다. size 는 화면 픽셀 */
  private drawNail(x: number, y: number, size: number) {
    const s = Math.round(size);
    this.ctx.drawImage(this.art.nail, Math.round(x - s * 0.2), Math.round(y - s * 0.82), s, s);
  }

  /** 질량체마다의 탈출 한계선들 [반지름(타일), 색, 이름] */
  private static limits(state: State): { x: number; y: number; r: number; color: string; name: string }[] {
    return state.masses.filter((m) => m.scale === 1).flatMap((m) => {
      const walk = walkLimit(m.def), dash = dashLimit(m.def);
      return [
        ...(walk === null ? [] : [{ x: m.x, y: m.y, r: walk, color: COLOR_WALK_LIMIT, name: '걸어서 탈출 한계' }]),
        ...(dash === null ? [] : [{ x: m.x, y: m.y, r: dash, color: COLOR_DASH_LIMIT, name: '대시로 탈출 한계' }]),
      ];
    });
  }

  /** 탈출 한계선: 안쪽으로 들어가면 걸어서는(노랑) / 대시로도(빨강) 벗어날 수 없다 */
  private drawEscapeLimits(state: State, cam: Camera, strength: number) {
    const { ctx, w, h } = this;
    // 공전하는 질량체가 지나는 길 (옅은 점선)
    const drawn = new Set<string>();
    for (const m of state.masses) {
      if (!m.orbiting) continue;
      const [cx, cy] = m.def.orbit!.center, r = Math.hypot(m.x - cx, m.y - cy), key = `${cx},${cy},${r.toFixed(3)}`;
      if (drawn.has(key)) continue;
      drawn.add(key);
      const pts: [number, number][] = [];
      for (let k = 0; k <= 72; k++) pts.push(toScreen(cam, w, h, cx + Math.cos((k / 36) * Math.PI) * r, cy + Math.sin((k / 36) * Math.PI) * r));
      ctx.globalAlpha = strength * 0.7;
      ctx.fillStyle = '#8fb4ff';
      this.polyline(ctx, pts, [2, 4]);
    }
    for (const l of Renderer.limits(state)) {
      const pts: [number, number][] = [];
      for (let k = 0; k <= 72; k++) {
        const a = (k / 72) * Math.PI * 2;
        pts.push(toScreen(cam, w, h, l.x + Math.cos(a) * l.r, l.y + Math.sin(a) * l.r));
      }
      ctx.globalAlpha = strength;
      ctx.fillStyle = l.color;
      this.polyline(ctx, pts, [4, 3]);
    }
    ctx.globalAlpha = 1;
  }

  private labelLimits(state: State, cam: Camera, placed: [number, number, number][]) {
    const { w, h } = this;
    const named = new Set<string>(); // 질량체가 여럿이어도 종류마다 이름은 하나면 된다 (선의 색이 같다)
    for (const l of Renderer.limits(state)) {
      if (named.has(l.name)) continue;
      const half = this.textWidth(l.name) / 2;
      // 원의 아래쪽, 겹치면 위쪽
      for (const s of [1, -1]) {
        const [x, y] = toScreen(cam, w, h, l.x, l.y + s * l.r);
        if (y < 20 || y > h - 10 || x < half || x > w - half || !this.claim(placed, x, y + s * 8, half)) continue;
        this.text(l.name, x, y + s * 8, l.color, 'center');
        named.add(l.name);
        break;
      }
    }
  }

  /** 정지 화면: 중력의 방향과 세기 (짧은 금, 길이가 세기에 비례), 끌려가는 사과가 지나갈 길 */
  private drawPull(state: State, cam: Camera) {
    if (state.masses.length === 0) return;
    const { ctx, w, h } = this;
    const r = this.visible(cam, state, 0);
    ctx.fillStyle = '#ffffff';
    for (let y = Math.floor(r.y0) + 0.5; y < r.y1; y++) for (let x = Math.floor(r.x0) + 0.5; x < r.x1; x++) {
      const [gx, gy] = gravityAt(state, x, y), g = Math.hypot(gx, gy);
      if (g < 0.12 || state.masses.some((m) => Math.hypot(x - m.x, y - m.y) < massRadius(m) * 1.2)) continue;
      const len = 0.75 * Math.min(1, 0.25 + g / 6) / g;
      const [ax, ay] = toScreen(cam, w, h, x - (gx * len) / 2, y - (gy * len) / 2), [bx, by] = toScreen(cam, w, h, x + (gx * len) / 2, y + (gy * len) / 2);
      ctx.globalAlpha = 0.35;
      this.polyline(ctx, [[ax, ay], [bx, by]]);
      ctx.globalAlpha = 0.95; // 끝점: 끌려가는 쪽
      ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
    }
    ctx.fillStyle = COLOR_DASH_LIMIT;
    ctx.globalAlpha = 0.9;
    for (const f of state.fruits) {
      const fall = fallOf(state, f);
      if (fall) ctx.fillStyle = fall.into === 'planet' ? '#c8d4e8' : COLOR_DASH_LIMIT; // 행성에는 얹힐 뿐이다
      if (fall) this.polyline(ctx, fall.path.map(([x, y]) => toScreen(cam, w, h, x, y)), [2, 2]);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- 등고선 ----------

  private strokeContours(cam: Camera, cont: Map<number, Segment[]>, color: (lv: number) => string, alpha: number, dash: [number, number] | null, phase: (lv: number) => number) {
    const { ctx, w, h } = this;
    ctx.globalAlpha = alpha;
    for (const [lv, segs] of cont) {
      ctx.fillStyle = color(lv);
      for (const line of chainSegments(segs)) {
        this.polyline(ctx, line.map(([x, y]) => toScreen(cam, w, h, x, y)), dash, phase(lv));
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 라벨 자리가 비어 있으면 차지하고 true */
  private claim(placed: [number, number, number][], x: number, y: number, half: number): boolean {
    if (placed.some((p) => Math.abs(p[1] - y) < 13 && Math.abs(p[0] - x) < p[2] + half + 5)) return false;
    placed.push([x, y, half]);
    return true;
  }

  private labelContours(cam: Camera, cont: Map<number, Segment[]>, text: (lv: number) => string, color: (lv: number) => string, placed: [number, number, number][], maxPerLevel: number) {
    const { w, h } = this;
    const m = 22;
    for (const [lv, segs] of cont) {
      let n = 0;
      const mine: [number, number][] = [];
      const label = text(lv), half = this.textWidth(label) / 2;
      for (let i = Math.floor(segs.length / 7); i < segs.length && n < maxPerLevel; i += 5) {
        const s = segs[i];
        const [x, y] = toScreen(cam, w, h, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2);
        if (x < m + half || y < m || x > w - m - half || y > h - m) continue;
        if (mine.some((p) => Math.hypot(p[0] - x, p[1] - y) < 130)) continue;
        if (!this.claim(placed, x, y, half)) continue;
        mine.push([x, y]);
        this.text(label, x, y, color(lv), 'center');
        n++;
      }
    }
  }

  // ---------- 엔티티 ----------

  private drawParticles(state: State, cam: Camera) {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#dfe8ff';
    // 꼬리 길이는 속도 비율에 비례: 빠른 곳은 길게, 느린 곳은 점처럼
    // 입자는 화면에 보이는 범위 전체에 드문드문 있고, 서서히 나타났다가 사라진다 (particles.ts)
    if (!this.particles) return;
    for (const p of this.particles.list) {
      const fade = particleAlpha(p.age, p.life);
      if (fade === 0) continue;
      const [fx, fy] = toScreen(cam, w, h, p.x, p.y);
      if (fx < -30 || fy < -30 || fx > w + 30 || fy > h + 30) continue;
      let tx = p.vx * 0.28 * p.ratio * cam.scale, ty = p.vy * 0.28 * p.ratio * cam.scale;
      const len = Math.hypot(tx, ty);
      if (len > 48) {
        tx *= 48 / len;
        ty *= 48 / len;
      }
      ctx.globalAlpha = Math.min(0.75, 0.3 + 0.12 * p.ratio) * fade;
      pixelLine(fx, fy, fx - tx, fy - ty, (x, y) => ctx.fillRect(x, y, 1, 1));
    }
    ctx.globalAlpha = 1;
  }

  /** 사과·씨앗 둘레의 게이지 */
  private gauge(cx: number, cy: number, r: number, frac: number, color: string) {
    const thick = r >= 14 ? 2 : 1;
    this.ring(cx, cy, r, 1, '#ffffff', 0.16, thick);
    if (frac > 0) this.ring(cx, cy, r, frac, color, 1, thick);
  }

  private static freshColor(frac: number): string {
    return frac > 0.6 ? '#78e678' : frac > 0.3 ? '#e6c84a' : '#f05a3c';
  }

  private drawFruits(state: State, cam: Camera) {
    const { art, w, h } = this;
    // 그림의 고유 크기 (시뮬레이션의 판정 크기와 같은 값). 게이지 고리는 표시라서 변환하지 않는다
    const size = FRUIT_RADIUS * 2;
    for (const f of state.fruits) {
      if (f.stage === 'lost' && f.lostTo === 'star') this.drawBurning(state, cam, f);
      if (f.stage === 'eaten' || f.stage === 'lost') continue;
      const gr = (fruitSizeAt(state, f.x, f.y) / 2 + 0.12) * cam.scale;
      const [x, y] = toScreen(cam, w, h, f.x, f.y);
      if (x < -gr - 2 || y < -gr - 2 || x > w + gr + 2 || y > h + gr + 2) continue;
      if (f.stage === 'seed') {
        const g = 1 - f.growLeft / f.G;
        this.gauge(x, y, gr, g, '#9be870');
        this.warped(state, cam, art.seed[seedStage(g)], f.x, f.y, size);
        if (f.pinned) this.drawNail(x + gr * 0.25, y - gr * 0.25, Math.max(13, gr * 1.3));
        continue;
      }
      const fresh = f.stage === 'rotten' ? 0 : f.fresh / f.R;
      this.gauge(x, y, gr, fresh, Renderer.freshColor(fresh));
      this.warped(state, cam, art.apple[appleStage(fresh)], f.x, f.y, size);
      if (f.pinned) this.drawNail(x + gr * 0.25, y - gr * 0.25, Math.max(13, gr * 1.3));
    }
  }

  /** 항성에 닿은 사과: 까맣게 타며 불꽃이 오른다 */
  private drawBurning(state: State, cam: Camera, f: Fruit) {
    const { ctx, w, h } = this, t = this.burnT.get(f) ?? 0;
    const [x, y] = toScreen(cam, w, h, f.x, f.y);
    const r = fruitSizeAt(state, f.x, f.y) * 0.95 * cam.scale; // 불꽃은 사과보다 크다
    for (let py = Math.floor(y - 3.6 * r); py <= y + 1.6 * r; py++) for (let px = Math.floor(x - 2 * r); px <= x + 2 * r; px++) {
      const c = flameDot((px + 0.5 - x) / r, (py + 0.5 - y) / r, t, bayer(px, py));
      if (!c) continue;
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      ctx.fillRect(px, py, 1, 1);
    }
    this.warped(state, cam, this.art.charred, f.x, f.y, FRUIT_RADIUS * 2);
  }

  /**
   * 화면 밖에 있는 사과·씨앗을 화면 가장자리에 작은 게이지로 알려 준다.
   * 긴 맵에서는 사과가 보이지 않아, 어디로 가야 하는지와 얼마나 빨리 썩는지를 알 수 없기 때문이다.
   */
  private drawOffscreenFruits(state: State, cam: Camera) {
    const { w, h } = this;
    for (const f of state.fruits) {
      if (f.stage === 'eaten' || f.stage === 'lost') continue;
      const [sx, sy] = toScreen(cam, w, h, f.x, f.y);
      const mark = edgeMark(sx, sy, FRUIT_RADIUS * cam.scale, w, h);
      if (!mark) continue;
      const { x, y } = mark;
      const seed = f.stage === 'seed';
      const frac = seed ? 1 - f.growLeft / f.G : f.stage === 'rotten' ? 0 : f.fresh / f.R;
      this.edgeBadge(mark, frac, seed ? '#9be870' : Renderer.freshColor(frac));
      if (seed) this.rect(x - 1, y - 2, 3, 4, '#b08a55');
      else {
        this.rect(x - 2, y - 2, 5, 5, frac > 0.3 ? '#e83434' : '#8e5a30');
        this.rect(x, y - 4, 1, 2, '#6ec85a');
      }
    }
  }

  /**
   * 주인공이 화면 밖으로 나가면, 화면 밖 사과와 같은 표시로 나간 방향을 화면 가장자리에 알려 준다.
   * 고리는 남은 몸(분해 게이지)을 보여 준다. 주인공은 무대 밖 조금 떨어진 보이지 않는 경계까지만 나갈 수 있다.
   */
  private drawOffscreenHero(state: State, cam: Camera) {
    if (this.scattered) return;
    const { w, h } = this;
    const hero = state.hero;
    const [sx, sy] = toScreen(cam, w, h, hero.x, hero.y);
    const mark = edgeMark(sx, sy, (heroSizeAt(state, hero.x, hero.y) / 2) * cam.scale, w, h);
    if (!mark) return;
    const { x, y } = mark;
    this.edgeBadge(mark, hero.body, hero.body < BODY_WARN ? '#ff5a6e' : COLOR_HERO_MARK);
    // 작은 슬라임: 초록 몸에 눈 둘
    this.rect(x - 2, y - 2, 5, 5, COLOR_HERO_MARK);
    this.rect(x - 1, y - 3, 3, 1, COLOR_HERO_MARK);
    this.rect(x - 1, y - 1, 1, 2, '#16241a');
    this.rect(x + 1, y - 1, 1, 2, '#16241a');
  }

  /** 화면 가장자리 표시의 공통 부분: 어두운 원판, 옅은 고리, 남은 양(frac)만큼의 색 고리, 방향 화살촉 */
  private edgeBadge(mark: EdgeMark, frac: number, color: string) {
    const { ctx } = this;
    const { x, y, ux, uy } = mark;
    this.disc(x, y, 8, '#04060e', 0.8);
    this.ring(x, y, 7, 1, '#ffffff', 0.2);
    if (frac > 0) this.ring(x, y, 7, frac, color);
    // 방향 화살촉 (8방향)
    ctx.fillStyle = COLOR_TEXT;
    ctx.fillRect(x + ux * 11, y + uy * 11, 1, 1);
    ctx.fillRect(x + ux * 10 - uy, y + uy * 10 + ux, 1, 1);
    ctx.fillRect(x + ux * 10 + uy, y + uy * 10 - ux, 1, 1);
    ctx.fillRect(x + ux * 10, y + uy * 10, 1, 1);
  }

  /** 대시 잔상과, 몸에서 떨어져 나간 도트(부스러기) */
  private drawBodyBits(state: State, cam: Camera) {
    const { ctx, w, h } = this;
    for (const g of this.ghosts) {
      ctx.globalAlpha = 0.45 * (g.life / GHOST_LIFE);
      // 잔상도 주인공과 같은 고유 크기의 그림이다 (그 자리의 밀도대로 눌린다)
      this.warped(state, cam, this.slimeCanvas(g.count, 'ghost'), g.x, g.y, HERO_BASE_SIZE);
    }
    ctx.globalAlpha = 1;
    for (const c of this.crumbs) {
      const [x, y] = toScreen(cam, w, h, c.x, c.y);
      // 사라지기 직전에는 한 프레임 걸러 깜빡인다
      if (c.life < 0.12 && Math.floor(c.life * 60) % 2 === 0) continue;
      ctx.fillStyle = c.dark ? '#1f6b3d' : '#63e08a';
      ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  }

  /**
   * 슬라임: 남은 몸에 맞는 도트 그림(도트가 하나씩 떨어져 나간 16×16)에 표정을 그려 넣는다.
   * 분해로 작아지는 것은 그림 자체가 바뀌는 것이고(확대·축소 아님), 그린 뒤의 늘이기는 공간 밀도에 따른 크기와 찌그러짐(용수철)뿐이다.
   */
  private drawHero(state: State, cam: Camera) {
    if (this.scattered) return;
    const { heroCtx: c, w, h } = this;
    const hero = state.hero;
    const pose = slimePose(this.slime, state.status);
    const count = slimeCount(hero.body);
    const f = slimeFace(count);
    const dead = pose.mood === 'dead';
    // 몸이 얼마 남지 않으면 테두리가 붉게 깜빡인다 (적을수록 빨리)
    const warn = !dead && state.status === 'playing' && hero.body < BODY_WARN && Math.floor(this.animT * (hero.body < BODY_WARN / 2 ? 10 : 5)) % 2 === 0;
    c.globalCompositeOperation = 'source-over';
    const look = dead ? 'dead' : warn ? 'warn' : 'normal';
    // 사과를 삼키는 동안은 사과를 감싼 몸까지 담을 만큼 큰 그림을 쓴다 (gulp.ts). 도트의 크기는 같다
    const size = this.slime.gulps.length > 0 ? GULP_SIZE : 16;
    if (this.heroCv.width !== size) this.heroCv.width = this.heroCv.height = size;
    c.clearRect(0, 0, size, size);
    if (size === 16) c.drawImage(this.slimeCanvas(count, look), 0, 0);
    else {
      const swap = SLIME_LOOK[look], color = { ...PALETTE, ...swap };
      const s = gulpSprite(slimeSprite(count, swap), this.slime.gulps.map((gulp) => ({ gulp, apple: APPLE_SPRITES[appleStage(gulp.fresh)] })), { edge: color.d, body: color.g, shade: color.G });
      const img = c.createImageData(size, size);
      img.data.set(s.data);
      c.putImageData(img, 0, 0);
    }
    c.setTransform(1, 0, 0, 1, (size - 16) / 2, (size - 16) / 2); // 얼굴의 자리는 몸의 16×16 안에서 잰다
    // 표정은 몸 안에만 그려진다
    c.globalCompositeOperation = 'source-atop';
    const big = f.eyeW >= 3;
    const lx = Math.round(pose.lookX * (big ? 1.2 : 0.6)), ly = Math.round(pose.lookY * (big ? 1.2 : 0.6));
    const eyeY = f.eyeY + ly;
    const dark = dead ? '#2c3a2e' : '#16241a';
    for (const ex of [f.leftX + lx, f.rightX + lx]) {
      c.fillStyle = dark;
      if (!big && (dead || pose.mood === 'happy')) {
        c.fillRect(ex, eyeY + (f.eyeH > 1 ? 1 : 0), f.eyeW, 1); // 작은 몸: 한 줄 눈
      } else if (dead) {
        // 실패: × 눈
        for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) c.fillRect(ex + x, eyeY + 1 + y, 1, 1);
      } else if (pose.mood === 'happy') {
        // 클리어: 웃는 눈
        for (const [x, y] of [[0, 1], [1, 0], [2, 1]]) c.fillRect(ex + x, eyeY + 1 + y, 1, 1);
      } else if (pose.eyeOpen < 0.35) {
        c.fillRect(ex, eyeY + Math.floor(f.eyeH / 2), f.eyeW, 1); // 감은 눈
      } else if (f.eyeW === 1) {
        c.fillRect(ex, eyeY, 1, f.eyeH); // 아주 작은 몸: 점 눈
      } else {
        const half = pose.eyeOpen < 0.7 && f.eyeH >= 3;
        c.fillStyle = '#ffffff';
        c.fillRect(ex, eyeY + (half ? 1 : 0), f.eyeW, half ? f.eyeH - 2 : f.eyeH);
        c.fillStyle = dark;
        const pw = big ? 2 : 1, ph = f.eyeH >= 3 ? 2 : 1;
        const px = ex + (pose.lookX > 0.25 ? f.eyeW - pw : pose.lookX < -0.25 ? 0 : ex < 8 ? f.eyeW - pw : 0);
        const py = eyeY + (f.eyeH >= 4 ? 1 : f.eyeH - ph) + (half || f.eyeH < 4 ? 0 : pose.lookY > 0.25 ? 1 : pose.lookY < -0.25 ? -1 : 0);
        c.fillRect(px, py, pw, ph);
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
    // 고유 크기 HERO_BASE_SIZE 의 그림을 변환된 좌표에서 그린다: 화면에서는 판정 크기(고유 크기 / S)가 되고, 찌그러짐(용수철)은 고유 크기에 곱한다
    this.warped(state, cam, this.heroCv, hero.x, hero.y, (HERO_BASE_SIZE * pose.scaleX * size) / 16, (HERO_BASE_SIZE * pose.scaleY * size) / 16, true);
  }

  // ---------- 분석 모드 ----------

  /** 사과·씨앗의 남은 시간을 주인공 현재 위치 기준 초로 환산해 표시 */
  private drawTimers(state: State, cam: Camera, placed: [number, number, number][]) {
    const { w, h } = this;
    for (const f of state.fruits) {
      const t = fruitTimers(state, f);
      if (!t) continue;
      const [sx, sy] = toScreen(cam, w, h, f.x, f.y - FRUIT_RADIUS - 0.2);
      const label = t.grow !== undefined ? `자람 ${t.grow.toFixed(1)}초 → 신선 ${t.fresh.toFixed(1)}초` : `신선 ${t.fresh.toFixed(1)}초`;
      const fall = fallOf(state, f);
      const tw = this.textWidth(label);
      // 화면 밖의 것은 가장자리 표시 옆에 적는다
      const x = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, sx)), y = Math.max(30, Math.min(h - 22, sy - 7));
      placed.push([x, y, tw / 2]);
      this.text(label, x, y, f.stage === 'seed' ? '#c4f0a0' : '#ffd0c0', 'center');
      if (fall && fall.into !== 'planet') {
        const s = `${fall.into === 'star' ? '불탐' : '추락'} ${fall.seconds.toFixed(1)}초`, fy = Math.min(h - 10, y + 34);
        placed.push([x, fy, this.textWidth(s) / 2]);
        this.text(s, x, fy, COLOR_DASH_LIMIT, 'center');
      }
    }
    // 주인공: 지금 몸으로 버틸 수 있는 시간 (주인공 자신의 시간이라 환산이 필요 없다)
    const left = starveTime(state);
    if (Number.isFinite(left)) {
      const [hx, hy] = toScreen(cam, w, h, state.hero.x, state.hero.y);
      const label = `굶기까지 ${left.toFixed(1)}초`;
      // 사과·씨앗의 라벨은 위쪽에 붙으므로, 겹치지 않게 주인공 아래쪽에 적는다
      const y = hy + heroSizeAt(state, state.hero.x, state.hero.y) * cam.scale * 0.5 + 9;
      placed.push([hx, y, this.textWidth(label) / 2]);
      this.text(label, hx, y, '#b8f7c8', 'center');
    }
  }

  /**
   * 마우스가 가리키는 곳의 정보. 첫 줄: 시간 비율(주인공 대비)과 공간 밀도.
   * 둘째 줄: 주인공 자리에서 거기까지 직선으로 잰 고유 길이와 걸어가는 데 드는 시간 (계량 텐서의 경로 적분).
   */
  private drawMouseInfo(state: State, cam: Camera, view: ViewOpts) {
    if (!view.mouseInside) return;
    const { ctx, w, h } = this;
    const mx = Math.round(view.mouseX), my = Math.round(view.mouseY);
    const [wx, wy] = toWorld(cam, w, h, view.mouseX, view.mouseY);
    const ratio = timeRatioAt(state, wx, wy);
    const s = lengthScale(metricAt(state, wx, wy));
    const route = routeInfo(state, wx, wy);
    // 주인공에서 커서까지의 직선 경로
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.55;
    this.polyline(ctx, [toScreen(cam, w, h, state.hero.x, state.hero.y), [mx, my]], [1, 3]);
    ctx.globalAlpha = 1;
    this.ring(mx, my, 3, 1, '#ffffff', 0.9);
    const lines = [`시간 ${fmtRatio(ratio)} · 밀도 ${s.toFixed(2)}`, `거리 ${route.length.toFixed(1)} · 걸어서 ${route.seconds.toFixed(1)}초`];
    const tw = Math.max(...lines.map((l) => this.textWidth(l)));
    const right = mx > w - tw - 24;
    const x = right ? mx - 8 - tw : mx + 8;
    const y = my > h - 44 ? my - 34 : my + 10;
    // 다른 라벨과 겹쳐도 읽히도록 어두운 바탕을 깐다
    this.rect(x - 3, y - 2, tw + 6, 28, '#04060e', 0.8);
    this.text(lines[0], x, y + 6, '#ffffff');
    this.text(lines[1], x, y + 19, '#c8d2f0');
  }

  /** 정지 표시: 화면을 가리지 않고 가장자리 테두리만 */
  private drawPauseFrame(view: ViewOpts) {
    const { w, h } = this;
    const a = Math.sin(view.clock * 3) > 0 ? 0.9 : 0.7;
    this.frame(0, 0, w, h, '#ebf0ff', a, 2);
    this.rect(w - 15, 7, 2, 7, '#ebf0ff', 0.9);
    this.rect(w - 11, 7, 2, 7, '#ebf0ff', 0.9);
  }

  private drawHud(state: State, view: ViewOpts) {
    const t = lapseAt(state, state.hero.x, state.hero.y);
    const s = lengthScale(metricAt(state, state.hero.x, state.hero.y));
    let x = 6;
    x += this.text(`레벨 ${view.levelNumber}`, x, 9) + 8;
    x += this.text(`T ${t.toFixed(2)}`, x, 9) + 8;
    x += this.text(`S ${s.toFixed(2)}`, x, 9) + 10;
    x += this.drawBodyGauge(state, x, 6) + 8;
    this.text('Shift 대시', x, 9, state.hero.dash > 0 ? '#b8f7c8' : '#7d88ab');
  }

  /** 몸 게이지 (보조 표시): 남은 몸의 양. 대시 한 번의 양마다 눈금이 있다. 그린 폭을 돌려준다. */
  private drawBodyGauge(state: State, x: number, y: number): number {
    const { hero } = state;
    const W = 42, H = 7;
    const low = hero.body < BODY_WARN;
    const blink = low && state.status === 'playing' && Math.floor(this.animT * (hero.body < BODY_WARN / 2 ? 10 : 5)) % 2 === 0;
    // 작은 슬라임 얼굴 표시
    this.rect(x, y, 5, 5, blink ? '#e0503c' : '#63e08a');
    this.rect(x + 1, y + 1, 1, 2, '#16241a');
    this.rect(x + 3, y + 1, 1, 2, '#16241a');
    const gx = x + 8;
    this.rect(gx, y - 1, W, H, '#04060e', 0.7);
    this.frame(gx, y - 1, W, H, blink ? '#ff5a4a' : '#e6ecff', 0.85);
    const fill = Math.round((W - 2) * hero.body);
    this.rect(gx + 1, y, fill, H - 2, low ? '#ff5a4a' : hero.body < 0.5 ? '#ffd060' : '#63e08a');
    for (let k = 1; k * DASH_COST < 1 - 1e-9; k++) this.rect(gx + 1 + Math.round((W - 2) * k * DASH_COST), y, 1, H - 2, '#04060e', 0.75);
    return 8 + W;
  }

  private drawFlash(flash: NonNullable<ViewOpts['flash']>) {
    const { w, h } = this;
    const col = flash.kind === 'failed' ? '#ff5050' : '#78ff96';
    // 가장자리로 갈수록 진해지는 테두리 (농도 단계)
    for (let i = 0; i < 6; i++) this.frame(i * 2, i * 2, w - i * 4, h - i * 4, col, 0.36 - i * 0.06, 2);
    this.text(flash.text, w / 2, 26, col, 'center', 12);
    if (flash.kind === 'failed') this.text('R 키로 다시 시작', w / 2, 44, '#e6ecff', 'center');
  }

  // ---------- 레벨 선택 ----------

  /** 레벨 선택 화면의 각 칸 위치 (캔버스 픽셀) */
  selectCells(count: number): { x: number; y: number; w: number; h: number }[] {
    const { w, h } = this;
    const cols = selectCols(count), rows = Math.ceil(count / cols);
    // 칸 크기는 가로·세로 어느 쪽으로도 화면을 넘지 않게 잡는다 (위아래로 제목과 안내문 자리를 남김)
    const cw = Math.floor(Math.min(w / (cols + 1), 90, (h * 0.68) / (rows * 0.62 + (rows - 1) * 0.14))), ch = Math.round(cw * 0.62), gap = Math.round(cw * 0.14);
    const tw = cols * cw + (cols - 1) * gap, th = rows * ch + (rows - 1) * gap;
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({ x: Math.round((w - tw) / 2) + (i % cols) * (cw + gap), y: Math.round((h - th) / 2) + Math.floor(i / cols) * (ch + gap), w: cw, h: ch });
    }
    return out;
  }

  drawSelect(levels: Level[], cleared: Set<number>, cursor: number, clock = 0) {
    const { ctx, w, h } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, w, h);
    this.drawStars(clock, { cx: 0, cy: 0, scale: 1 });
    const cells = this.selectCells(levels.length);
    this.text('레벨 선택', w / 2, cells[0].y - 16, COLOR_TEXT, 'center', 12);
    cells.forEach((c, i) => {
      const lv = levels[i];
      const done = cleared.has(lv.id);
      this.rect(c.x, c.y, c.w, c.h, i === cursor ? '#2b3554' : '#1c2233');
      this.frame(c.x, c.y, c.w, c.h, i === cursor ? '#ffffff' : done ? '#63e08a' : '#454e68', 1, i === cursor ? 2 : 1);
      this.text(String(lv.id), c.x + c.w / 2, c.y + c.h * 0.36, done ? '#63e08a' : COLOR_TEXT, 'center', 16);
      this.text(lv.name + (done ? ' ✓' : ''), c.x + c.w / 2, c.y + c.h * 0.76, '#aab4d4', 'center', 12);
    });
    const last = cells[cells.length - 1];
    this.text('방향키·Enter 또는 클릭', w / 2, last.y + last.h + 12, '#7d88ab', 'center', 12);
    // 한 줄로는 화면보다 넓어 양 끝이 잘린다
    this.text('WASD 이동 · Shift 대시 · Space 정지(분석)', w / 2, last.y + last.h + 27, '#7d88ab', 'center', 12);
    this.text('R 재시작 · Esc 레벨 선택 · M 소리', w / 2, last.y + last.h + 40, '#7d88ab', 'center', 12);
  }
}
