// Canvas 2D 그리기 (픽셀 아트). 시뮬레이션 상태를 읽기만 하고 바꾸지 않는다.
// 화면 전체를 저해상도 캔버스(짧은 변 240픽셀 안팎)에 그리고, 페이지가 정수 배로 최근접 확대해 보여 준다 (main.ts, index.html).
// 타일·스프라이트·선·글자·UI 가 모두 같은 픽셀 격자 위에 놓인다: 좌표는 정수로 맞추고, 곡선과 글자도 1픽셀 단위로 찍는다.
// 색·크기 등 화면 표현 상수는 이 파일 위쪽과 sprites.ts 에서 고친다.
import { DT, FRUIT_RADIUS, PATROL_SIZE } from '../sim/constants';
import { spaceLog2At, timeLog2At } from '../sim/field';
import { lapseAt, lengthScale, metricAt } from '../sim/metric';
import type { Level, State } from '../sim/types';
import { boxSizeAt, heroSizeAt, isVoid, tileChar, tileSolid } from '../sim/world';
import { doorTimer, fruitTimers, routeInfo, timeRatioAt } from './analysis';
import { followCamera, toScreen, toWorld, type Camera } from './camera';
import { chainSegments, contours, type Region, type Segment } from './contours';
import { makeParticles, refreshRatios, stepParticles, type Particle } from './particles';
import { bayer, ditherLevel, pixelArc, pixelLine, TILE_PX } from './pixel';
import { newSlime, slimePose, stepSlime, type SlimeAnim } from './slime';
import {
  APPLE, APPLE_STAGES, appleStage, boxTile, decodeSprite, doorTile, floorTile, patrolSprite, SEEDS, seedStage, SLIME_BODY, SLIME_DEAD,
  switchTile, wallTile, type SpriteData,
} from './sprites';
import { makeStars, starAlpha, starPos, type Star } from './stars';
import { tintAlpha, WARM, COOL } from './tint';
import { hasSpaceField, lineAlpha, lineOrder, warpOffset } from './warp';

/** 시간 색조를 계산하는 블록 크기 (화면 픽셀). 블록마다 장을 한 번 샘플한다 (S = 1 에서 타일당 10칸). */
const TINT_BLOCK = 2;
/** 시간 색조의 농도 단계 수. 단계 사이는 디더링으로 잇는다 */
const TINT_LEVELS = 16;
/** 등고선 샘플 간격 (화면 픽셀). 확대해도 곡선이 각지지 않게 화면 기준으로 잡는다 */
const CONTOUR_PX = 4;
/** 등고선 값을 이만큼(log2) 안쪽으로 당겨, 중심 영역의 평탄한 가장자리에서 선이 흔들리지 않게 한다 */
const LEVEL_INSET = 0.03;
/** 휘어진 격자의 샘플 간격 (화면 픽셀) */
const WARP_PX = 4;
/** 레벨 시작 때 밝아지는 시간 (초) */
const INTRO_FADE = 0.22;
const COLOR_BG = '#060812';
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
  const c = followCamera(state, w, h);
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

/** 스프라이트·타일을 캔버스로 만들어 둔다 */
function buildArt() {
  return {
    floor: [0, 1, 2, 3].map((v) => toCanvas(floorTile(v))),
    wall: toCanvas(wallTile()),
    box: [toCanvas(boxTile(false)), toCanvas(boxTile(true))],
    patrol: [toCanvas(patrolSprite(0)), toCanvas(patrolSprite(1))],
    door: toCanvas(doorTile()),
    slime: toCanvas(decodeSprite(SLIME_BODY)),
    slimeDead: toCanvas(decodeSprite(SLIME_BODY, SLIME_DEAD)),
    apple: APPLE_STAGES.map((sw) => toCanvas(decodeSprite(APPLE, sw))),
    seed: SEEDS.map((rows) => toCanvas(decodeSprite(rows))),
    switches: new Map<string, HTMLCanvasElement>(),
  };
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private layer: HTMLCanvasElement;
  private lctx: CanvasRenderingContext2D;
  private tint: HTMLCanvasElement;
  private tctx: CanvasRenderingContext2D;
  private holeCv: HTMLCanvasElement;
  private hctx: CanvasRenderingContext2D;
  private heroCv: HTMLCanvasElement;
  private heroCtx: CanvasRenderingContext2D;
  private textCv: HTMLCanvasElement;
  private textCtx: CanvasRenderingContext2D;
  private textCache = new Map<string, HTMLCanvasElement>();
  private art = buildArt();
  private particles: Particle[] = [];
  private stars: Star[] = makeStars();
  private slime: SlimeAnim = newSlime();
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
    [this.layer, this.lctx] = make();
    [this.tint, this.tctx] = make();
    [this.holeCv, this.hctx] = make();
    [this.heroCv, this.heroCtx] = make();
    [this.textCv, this.textCtx] = make(true);
    this.heroCv.width = this.heroCv.height = 16;
  }

  /** 레벨을 새로 시작할 때 */
  reset(state: State) {
    this.particles = makeParticles(state);
    this.slime = newSlime();
    this.introAt = performance.now();
  }

  /** 시뮬레이션 한 스텝마다 호출 (정지 중에는 호출하지 않는다) */
  stepped(state: State) {
    stepParticles(this.particles, state);
    stepSlime(this.slime, state);
    this.animT += DT;
  }

  /** 레벨이 끝난 뒤(클리어·실패 표시 중) 슬라임 애니메이션만 이어 간다 */
  idle(state: State, dt: number) {
    for (let n = Math.min(6, Math.round(dt * 60)); n > 0; n--) stepSlime(this.slime, state);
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
      x0: Math.max(-margin, wx0),
      y0: Math.max(-margin, wy0),
      x1: Math.min(state.width + margin, wx1),
      y1: Math.min(state.height + margin, wy1),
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

  /** 스프라이트를 가운데 (cx, cy), 크기 (w, h) 화면 픽셀로 그린다 (정수 격자에 맞춤, 최근접 확대) */
  private sprite(img: HTMLCanvasElement, cx: number, cy: number, w: number, h = w) {
    const dw = Math.max(1, Math.round(w)), dh = Math.max(1, Math.round(h));
    this.ctx.drawImage(img, Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh);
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
    refreshRatios(this.particles, state);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, w, h);
    this.drawStars(this.animT, cam);

    this.drawGround(state, cam, view.paused);
    ctx.drawImage(this.layer, 0, 0);
    this.drawHoles(state, cam);

    const heroLogT = timeLog2At(state, state.hero.x, state.hero.y);
    // 등고선은 맵 안에서만 그린다 (허공 위에 선이 떠 있지 않게)
    const region = this.visible(cam, state, 0);
    const hasRegion = region.x1 > region.x0 && region.y1 > region.y0;
    const cell = Math.min(0.25, Math.max(0.04, CONTOUR_PX / cam.scale));
    const holes = (state.level.holes?.length ?? 0) > 0;

    // 공간 밀도 등고선 (항상 옅게, 정지 중에는 진하게 + 값)
    const sLevels: number[] = [];
    // 밀도 2배까지는 0.25(log2) 간격, 그 위(블랙홀)는 0.5 간격
    for (let k = -4; k <= 8; k++) if (k !== 0 && (k <= 4 || k % 2 === 0)) sLevels.push(k * 0.25 - Math.sign(k) * LEVEL_INSET);
    const sCont = hasRegion && hasSpaceField(state) ? contours((x, y) => spaceLog2At(state, x, y), region, cell, sLevels) : new Map<number, Segment[]>();
    this.strokeContours(cam, sCont, () => COLOR_SPACE, view.paused ? 0.7 : 0.22, [2, 3], () => 0);

    // 시간 등고선: 주인공 현재 위치 대비 비율. 평소에는 옅은 점선이 그 자리의 시간 빠르기만큼 흐르고, 정지 중에는 실선 + 값
    const tLevels: number[] = [];
    // ×1 선은 그리지 않는다 (주인공이 선 곳이 곧 ×1)
    for (let k = -10; k <= 10; k++) if (k !== 0) tLevels.push(k * 0.5 - Math.sign(k) * LEVEL_INSET);
    const tCont = hasRegion && (state.timeSrc.length || holes) ? contours((x, y) => timeLog2At(state, x, y) - heroLogT, region, cell, tLevels) : new Map<number, Segment[]>();
    const tColor = (lv: number) => (lv > 0.01 ? COLOR_WARM : lv < -0.01 ? COLOR_COOL : '#ffffff');
    if (!view.paused) this.strokeContours(cam, tCont, tColor, 0.5, [3, 4], (lv) => -this.animT * 14 * Math.pow(2, lv));

    this.drawParticles(state, cam);
    this.drawSwitches(state, cam);
    this.drawDoors(state, cam);
    this.drawFruits(state, cam);
    this.drawBoxes(state, cam);
    if (view.paused) this.drawPatrolPaths(state, cam);
    this.drawPatrols(state, cam, view);
    this.drawHero(state, cam);

    if (view.paused) {
      this.strokeContours(cam, tCont, tColor, 0.9, null, () => 0);
      // 라벨끼리 겹치지 않게: 먼저 놓은 것의 자리(가운데 x, y, 반너비)를 기억한다. 남은 시간 → 시간 비율 → 밀도 순.
      const placed: [number, number, number][] = [];
      this.drawTimers(state, cam, placed);
      this.labelContours(cam, tCont, (lv) => fmtRatio(Math.pow(2, Math.round(lv * 2) / 2)), tColor, placed, tCont.size > 4 ? 1 : 3);
      this.labelContours(cam, sCont, (lv) => '밀도 ' + Math.pow(2, Math.round(lv * 4) / 4).toFixed(2), () => COLOR_SPACE, placed, 1);
      this.drawMouseInfo(state, cam, view);
      this.drawPauseFrame(view);
    }
    // 레벨 시작: 뚝 끊겨 바뀌지 않도록 짧게 밝아지며 나타난다 (표시만, 게임은 바로 진행)
    const intro = 1 - (performance.now() - this.introAt) / (INTRO_FADE * 1000);
    if (intro > 0) this.rect(0, 0, w, h, COLOR_BG, Math.ceil(intro * intro * 5) / 5);
    this.drawOffscreenFruits(state, cam);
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

  /** 바닥·휘어진 격자·벽을 그리고 그 위에만 시간 색조를 입힌다 (허공은 배경 그대로). */
  private drawGround(state: State, cam: Camera, paused: boolean) {
    const { lctx, w, h, art } = this;
    if (this.layer.width !== w || this.layer.height !== h) {
      this.layer.width = w;
      this.layer.height = h;
    }
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.imageSmoothingEnabled = false;
    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = 1;
    lctx.clearRect(0, 0, w, h);
    const r = this.visible(cam, state, 0);
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return;
    const i0 = Math.max(0, Math.floor(r.x0)), i1 = Math.min(state.width - 1, Math.floor(r.x1));
    const j0 = Math.max(0, Math.floor(r.y0)), j1 = Math.min(state.height - 1, Math.floor(r.y1));

    // 바닥 타일: 타일 경계를 정수 픽셀로 맞춰 틈이 생기지 않게 한다. 타일 가장자리의 어두운 줄이 월드에 고정된 격자다.
    for (let j = j0; j <= j1; j++) {
      const y0 = this.sy(cam, j), y1 = this.sy(cam, j + 1);
      for (let i = i0; i <= i1; i++) {
        if (isVoid(tileChar(state, i, j))) continue;
        const x0 = this.sx(cam, i), x1 = this.sx(cam, i + 1);
        lctx.drawImage(art.floor[(i * 7 + j * 13) & 3], x0, y0, x1 - x0, y1 - y0);
      }
    }

    // 많이 축소했을 때는 선이 촘촘해지므로 옅게 한다
    this.drawWarp(state, cam, r, (paused ? 0.4 : 0.2) * Math.min(1, cam.scale / 16));

    // 벽 (반 칸짜리 벽은 텍스처의 해당 절반만)
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const s = tileSolid(tileChar(state, i, j), i, j);
        if (!s) continue;
        const x0 = this.sx(cam, s.x0), x1 = this.sx(cam, s.x1), y0 = this.sy(cam, s.y0), y1 = this.sy(cam, s.y1);
        lctx.drawImage(art.wall, (s.x0 - i) * TILE_PX, (s.y0 - j) * TILE_PX, (s.x1 - s.x0) * TILE_PX, (s.y1 - s.y0) * TILE_PX, x0, y0, x1 - x0, y1 - y0);
      }
    }

    // 시간 색조: 화면 블록마다 T(그 위치) / T(주인공) 을 샘플하고, 농도를 몇 단계로 줄여 디더링한다
    if (state.timeSrc.length === 0 && !state.level.holes?.length) return;
    if (this.tint.width !== w || this.tint.height !== h) {
      this.tint.width = w;
      this.tint.height = h;
    }
    const img = this.tctx.createImageData(w, h);
    const data = img.data;
    const heroLogT = timeLog2At(state, state.hero.x, state.hero.y);
    for (let by = 0; by < h; by += TINT_BLOCK) {
      const wy = (by + TINT_BLOCK / 2 - h / 2) / cam.scale + cam.cy;
      if (wy < 0 || wy >= state.height) continue;
      for (let bx = 0; bx < w; bx += TINT_BLOCK) {
        const wx = (bx + TINT_BLOCK / 2 - w / 2) / cam.scale + cam.cx;
        if (wx < 0 || wx >= state.width) continue;
        const l = timeLog2At(state, wx, wy) - heroLogT;
        const a = tintAlpha(l);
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
    lctx.globalCompositeOperation = 'source-atop';
    lctx.drawImage(this.tint, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
  }

  /**
   * 공간 계량의 휘어진 격자 (warp.ts). 격자선 위의 점을 일정 간격으로 샘플해, 밀도가 높은 쪽으로 끌려간 위치에 찍는다.
   * 밀도가 높은 곳에서는 더 촘촘한 선이 점의 밀도(디더링)로 서서히 나타난다. 바닥 위에만 그린다.
   */
  private drawWarp(state: State, cam: Camera, r: Region, alpha: number) {
    if (!hasSpaceField(state)) return;
    const { lctx, w, h } = this;
    lctx.globalCompositeOperation = 'source-atop';
    lctx.fillStyle = COLOR_SPACE;
    lctx.globalAlpha = alpha;
    const step = Math.max(0.03, WARP_PX / cam.scale), margin = 0.5;
    const line = (order: number, at: (t: number) => [number, number], t0: number, t1: number) => {
      let px = 0, py = 0, has = false;
      for (let t = t0; t <= t1 + 1e-9; t += step) {
        const [x, y] = at(t);
        const a = lineAlpha(order, spaceLog2At(state, x, y));
        if (a <= 0) {
          has = false;
          continue;
        }
        const [dx, dy] = warpOffset(state, x, y);
        const qx = (x + dx - cam.cx) * cam.scale + w / 2, qy = (y + dy - cam.cy) * cam.scale + h / 2;
        if (has) pixelLine(px, py, qx, qy, (u, v) => {
          if (u >= 0 && v >= 0 && u < w && v < h && (a >= 1 || a > bayer(u, v))) lctx.fillRect(u, v, 1, 1);
        });
        px = qx;
        py = qy;
        has = true;
      }
    };
    for (let n = Math.floor((r.x0 - margin) * 4); n <= Math.ceil((r.x1 + margin) * 4); n++) line(lineOrder(n / 4)!, (t) => [n / 4, t], r.y0 - margin, r.y1 + margin);
    for (let n = Math.floor((r.y0 - margin) * 4); n <= Math.ceil((r.y1 + margin) * 4); n++) line(lineOrder(n / 4)!, (t) => [t, n / 4], r.x0 - margin, r.x1 + margin);
    lctx.globalAlpha = 1;
    lctx.globalCompositeOperation = 'source-over';
  }

  /** 블랙홀: 지평선 안쪽은 검은 원, 그 둘레에 소용돌이치는 밝은 원반 (디더링) */
  private drawHoles(state: State, cam: Camera) {
    const holes = state.level.holes;
    if (!holes) return;
    const { ctx, hctx, w, h } = this;
    const COLORS = [[122, 44, 18], [224, 102, 28], [255, 179, 71], [255, 241, 192]];
    for (const hole of holes) {
      const a = hole.horizon * cam.scale;
      const R = Math.ceil(a * 1.38) + 1;
      const [cxf, cyf] = toScreen(cam, w, h, hole.pos[0], hole.pos[1]);
      const cx = Math.round(cxf), cy = Math.round(cyf);
      // 화면에 걸친 부분만 계산한다
      const x0 = Math.max(0, cx - R), y0 = Math.max(0, cy - R), x1 = Math.min(w, cx + R + 1), y1 = Math.min(h, cy + R + 1);
      const W = x1 - x0, H = y1 - y0;
      if (W <= 0 || H <= 0) continue;
      if (this.holeCv.width !== W || this.holeCv.height !== H) {
        this.holeCv.width = W;
        this.holeCv.height = H;
      }
      const img = hctx.createImageData(W, H);
      const d = img.data;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = x0 + x - cx, dy = y0 + y - cy;
        const rr = Math.hypot(dx, dy) / a;
        if (rr > 1.38) continue;
        const k = (y * W + x) * 4;
        d[k + 3] = 255;
        if (rr <= 1) continue; // 검은 원
        // 원반: 지평선에 가까울수록 밝고, 나선 무늬가 돈다
        const swirl = Math.sin(Math.atan2(dy, dx) * 3 + rr * 16 - this.animT * 1.7);
        const v = (1 - (rr - 1) / 0.38) * (0.62 + 0.38 * swirl) * 4.6;
        const idx = Math.floor(v + bayer(x0 + x, y0 + y));
        if (idx <= 0) {
          d[k + 3] = 0;
          continue;
        }
        const c = COLORS[Math.min(3, idx - 1)];
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
      }
      hctx.putImageData(img, 0, 0);
      ctx.drawImage(this.holeCv, x0, y0);
    }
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
    for (const p of this.particles) {
      const [fx, fy] = toScreen(cam, w, h, p.x, p.y);
      if (fx < -30 || fy < -30 || fx > w + 30 || fy > h + 30) continue;
      let tx = p.vx * 0.28 * p.ratio * cam.scale, ty = p.vy * 0.28 * p.ratio * cam.scale;
      const len = Math.hypot(tx, ty);
      if (len > 26) {
        tx *= 26 / len;
        ty *= 26 / len;
      }
      ctx.globalAlpha = Math.min(0.75, 0.3 + 0.12 * p.ratio);
      pixelLine(fx, fy, fx - tx, fy - ty, (x, y) => ctx.fillRect(x, y, 1, 1));
    }
    ctx.globalAlpha = 1;
  }

  private drawSwitches(state: State, cam: Camera) {
    const { ctx, art } = this;
    for (const sw of state.switches) {
      const isTime = sw.targets.some((t) => t.field === 'time');
      const key = `${sw.kind}${isTime ? 't' : 's'}${sw.on ? 1 : 0}`;
      let img = art.switches.get(key);
      if (!img) art.switches.set(key, (img = toCanvas(switchTile(sw.kind, isTime, sw.on))));
      const x0 = this.sx(cam, sw.x), y0 = this.sy(cam, sw.y);
      ctx.drawImage(img, x0, y0, this.sx(cam, sw.x + 1) - x0, this.sy(cam, sw.y + 1) - y0);
    }
  }

  private drawDoors(state: State, cam: Camera) {
    const { ctx, art } = this;
    for (const d of state.doors) {
      const x0 = this.sx(cam, d.x), y0 = this.sy(cam, d.y), x1 = this.sx(cam, d.x + d.w), y1 = this.sy(cam, d.y + d.h);
      const W = x1 - x0;
      if (!d.isOpen) {
        // 타일 하나짜리 창살 무늬를 문 크기만큼 이어 붙인다
        const tw = Math.max(1, Math.round(cam.scale));
        for (let y = y0; y < y1; y += tw) for (let x = x0; x < x1; x += tw) {
          const cw = Math.min(tw, x1 - x), ch = Math.min(tw, y1 - y);
          ctx.drawImage(art.door, 0, 0, (TILE_PX * cw) / tw, (TILE_PX * ch) / tw, x, y, cw, ch);
        }
      } else {
        // 열린 문: 점선 테두리 (닫힐 차례인데 무언가 있어 기다리는 중이면 붉게)
        ctx.fillStyle = d.holding ? '#ffb0b0' : '#8a78e6';
        ctx.globalAlpha = 0.8;
        this.polyline(ctx, [[x0 + 1, y0 + 1], [x1 - 2, y0 + 1], [x1 - 2, y1 - 2], [x0 + 1, y1 - 2], [x0 + 1, y0 + 1]], [2, 2]);
        ctx.globalAlpha = 1;
      }
      // 주기 진행 표시 막대: 열림 구간은 밝게, 흰 눈금이 현재 위치
      const period = d.open + d.closed;
      const ph = ((d.clock % period) + period) % period;
      const bw = W - 4, bx = x0 + 2, by = y1 - 4;
      if (bw >= 4) {
        this.rect(bx, by, bw, 2, '#000000', 0.6);
        this.rect(bx, by, Math.round((bw * d.open) / period), 2, '#c8beff');
        this.rect(bx + Math.round(((bw - 1) * ph) / period), by - 1, 1, 4, '#ffffff');
      }
    }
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
    const size = FRUIT_RADIUS * 2 * cam.scale, gr = (FRUIT_RADIUS + 0.12) * cam.scale;
    for (const f of state.fruits) {
      if (f.stage === 'eaten') continue;
      const [x, y] = toScreen(cam, w, h, f.x, f.y);
      if (x < -gr - 2 || y < -gr - 2 || x > w + gr + 2 || y > h + gr + 2) continue;
      if (f.stage === 'seed') {
        const g = 1 - f.growLeft / f.G;
        this.gauge(x, y, gr, g, '#9be870');
        this.sprite(art.seed[seedStage(g)], x, y, size);
        continue;
      }
      const fresh = f.stage === 'rotten' ? 0 : f.fresh / f.R;
      this.gauge(x, y, gr, fresh, Renderer.freshColor(fresh));
      this.sprite(art.apple[appleStage(fresh)], x, y, size);
    }
  }

  /**
   * 화면 밖에 있는 사과·씨앗을 화면 가장자리에 작은 게이지로 알려 준다.
   * 긴 맵에서는 사과가 보이지 않아, 어디로 가야 하는지와 얼마나 빨리 썩는지를 알 수 없기 때문이다.
   */
  private drawOffscreenFruits(state: State, cam: Camera) {
    const { ctx, w, h } = this;
    const m = 12;
    for (const f of state.fruits) {
      if (f.stage === 'eaten') continue;
      const [sx, sy] = toScreen(cam, w, h, f.x, f.y);
      const r = FRUIT_RADIUS * cam.scale;
      if (sx > -r && sx < w + r && sy > -r && sy < h + r) continue;
      const x = Math.round(Math.max(m, Math.min(w - m, sx))), y = Math.round(Math.max(m + 12, Math.min(h - m, sy)));
      const seed = f.stage === 'seed';
      const frac = seed ? 1 - f.growLeft / f.G : f.stage === 'rotten' ? 0 : f.fresh / f.R;
      this.disc(x, y, 8, '#04060e', 0.8);
      this.ring(x, y, 7, 1, '#ffffff', 0.2);
      if (frac > 0) this.ring(x, y, 7, frac, seed ? '#9be870' : Renderer.freshColor(frac));
      if (seed) this.rect(x - 1, y - 2, 3, 4, '#b08a55');
      else {
        this.rect(x - 2, y - 2, 5, 5, frac > 0.3 ? '#e83434' : '#8e5a30');
        this.rect(x, y - 4, 1, 2, '#6ec85a');
      }
      // 방향 화살촉 (8방향)
      const ang = Math.round(Math.atan2(sy - y, sx - x) / (Math.PI / 4));
      const ux = Math.round(Math.cos((ang * Math.PI) / 4)), uy = Math.round(Math.sin((ang * Math.PI) / 4));
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillRect(x + ux * 11, y + uy * 11, 1, 1);
      ctx.fillRect(x + ux * 10 - uy, y + uy * 10 + ux, 1, 1);
      ctx.fillRect(x + ux * 10 + uy, y + uy * 10 - ux, 1, 1);
      ctx.fillRect(x + ux * 10, y + uy * 10, 1, 1);
    }
  }

  private drawBoxes(state: State, cam: Camera) {
    const { art, w, h } = this;
    const heroSize = heroSizeAt(state, state.hero.x, state.hero.y);
    for (const b of state.boxes) {
      const s = boxSizeAt(state, b, b.x, b.y);
      const [x, y] = toScreen(cam, w, h, b.x, b.y);
      this.sprite(art.box[heroSize >= s ? 1 : 0], x, y, s * cam.scale);
    }
  }

  private drawPatrolPaths(state: State, cam: Camera) {
    const { ctx, w, h } = this;
    ctx.fillStyle = '#ff5a6e';
    ctx.globalAlpha = 0.9;
    for (const p of state.patrols) this.polyline(ctx, p.path.map(([x, y]) => toScreen(cam, w, h, x, y)), [3, 3]);
    ctx.globalAlpha = 1;
  }

  private drawPatrols(state: State, cam: Camera, view: ViewOpts) {
    const { art, w, h } = this;
    for (const p of state.patrols) {
      const [x, y] = toScreen(cam, w, h, p.x, p.y);
      const frame = view.paused ? 0 : Math.floor(p.dist * 5) & 1;
      this.sprite(art.patrol[frame], x, y, PATROL_SIZE * 1.25 * cam.scale);
    }
  }

  /** 슬라임: 16×16 그림에 표정을 그려 넣은 뒤, 찌그러짐(용수철)만큼 늘이거나 줄여 그린다 */
  private drawHero(state: State, cam: Camera) {
    const { heroCtx: c, art, w, h } = this;
    const hero = state.hero;
    const size = heroSizeAt(state, hero.x, hero.y) * cam.scale;
    const pose = slimePose(this.slime, state.status);
    c.clearRect(0, 0, 16, 16);
    c.drawImage(pose.mood === 'dead' ? art.slimeDead : art.slime, 0, 0);
    const lx = Math.round(pose.lookX * 1.2), ly = Math.round(pose.lookY * 1.2);
    const eyeY = 5 + ly;
    const dark = pose.mood === 'dead' ? '#2c3a2e' : '#16241a';
    for (const ex of [3 + lx, 10 + lx]) {
      c.fillStyle = dark;
      if (pose.mood === 'dead') {
        // 실패: × 눈
        for (const [x, y] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) c.fillRect(ex + x, eyeY + 1 + y, 1, 1);
      } else if (pose.mood === 'happy') {
        // 클리어: 웃는 눈
        for (const [x, y] of [[0, 1], [1, 0], [2, 1]]) c.fillRect(ex + x, eyeY + 1 + y, 1, 1);
      } else if (pose.eyeOpen < 0.35) {
        c.fillRect(ex, eyeY + 2, 3, 1); // 감은 눈
      } else {
        const half = pose.eyeOpen < 0.7;
        c.fillStyle = '#ffffff';
        c.fillRect(ex, eyeY + (half ? 1 : 0), 3, half ? 2 : 4);
        c.fillStyle = dark;
        const px = ex + (pose.lookX > 0.25 ? 1 : pose.lookX < -0.25 ? 0 : ex < 8 ? 1 : 0);
        const py = eyeY + 1 + (half ? 0 : pose.lookY > 0.25 ? 1 : pose.lookY < -0.25 ? -1 : 0);
        c.fillRect(px, py, 2, 2);
      }
    }
    c.fillStyle = dark;
    if (pose.mood === 'happy') {
      for (const [x, y] of [[6, 11], [7, 12], [8, 12], [9, 11]]) c.fillRect(x + lx, y, 1, 1); // 웃는 입
    } else if (pose.mouth > 0.15) {
      c.fillRect(6 + lx, 11 + ly, 4, 1 + Math.round(pose.mouth * 2)); // 먹을 때 벌어지는 입
    }
    const [x, y] = toScreen(cam, w, h, hero.x, hero.y);
    this.sprite(this.heroCv, x, y, size * pose.scaleX, size * pose.scaleY);
  }

  // ---------- 분석 모드 ----------

  /** 사과·씨앗·문의 남은 시간을 주인공 현재 위치 기준 초로 환산해 표시 */
  private drawTimers(state: State, cam: Camera, placed: [number, number, number][]) {
    const { w, h } = this;
    for (const f of state.fruits) {
      const t = fruitTimers(state, f);
      if (!t) continue;
      const [sx, sy] = toScreen(cam, w, h, f.x, f.y - FRUIT_RADIUS - 0.2);
      const label = t.grow !== undefined ? `자람 ${t.grow.toFixed(1)}초 → 신선 ${t.fresh.toFixed(1)}초` : `신선 ${t.fresh.toFixed(1)}초`;
      const tw = this.textWidth(label);
      // 화면 밖의 것은 가장자리 표시 옆에 적는다
      const x = Math.max(tw / 2 + 4, Math.min(w - tw / 2 - 4, sx)), y = Math.max(30, Math.min(h - 22, sy - 7));
      placed.push([x, y, tw / 2]);
      this.text(label, x, y, f.stage === 'seed' ? '#c4f0a0' : '#ffd0c0', 'center');
    }
    for (const d of state.doors) {
      const [sx, sy] = toScreen(cam, w, h, d.x + d.w / 2, d.y);
      const t = doorTimer(state, d);
      const label = `${t.opens ? '열림' : '닫힘'}까지 ${t.seconds.toFixed(1)}초`;
      placed.push([sx, sy - 8, this.textWidth(label) / 2]);
      this.text(label, sx, sy - 8, '#cfc6ff', 'center');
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
    this.text(`S ${s.toFixed(2)}`, x, 9);
  }

  private drawFlash(flash: NonNullable<ViewOpts['flash']>) {
    const { w, h } = this;
    const col = flash.kind === 'failed' ? '#ff5050' : '#78ff96';
    // 가장자리로 갈수록 진해지는 테두리 (농도 단계)
    for (let i = 0; i < 6; i++) this.frame(i * 2, i * 2, w - i * 4, h - i * 4, col, 0.36 - i * 0.06, 2);
    this.text(flash.text, w / 2, 26, col, 'center', 12);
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
    this.text('WASD 이동 · Space 정지(분석) · R 재시작 · Esc 레벨 선택 · M 소리', w / 2, last.y + last.h + 25, '#7d88ab', 'center', 12);
  }
}
