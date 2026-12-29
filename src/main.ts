// 진입점: 입력 → 시뮬레이션 고정 스텝 → 그리기. 일시정지는 step을 호출하지 않는 것으로 구현한다.
import { diffEvents, snapshot } from './audio/events';
import { Sfx } from './audio/sfx';
import { InputState } from './input/input';
import { LEVELS } from './levels/levels';
import { decodeInputs } from './levels/replay';
import { SOLUTIONS } from './levels/solutions';
import { toScreen, toWorld } from './render/camera';
import { blendState, capturePose, type Pose } from './render/interp';
import { pixelScale } from './render/pixel';
import { Renderer, selectCols, viewCamera, type ViewOpts } from './render/renderer';
import { DT } from './sim/constants';
import { createState, step, stepAfterFail } from './sim/sim';
import type { Level, State } from './sim/types';

const SAVE_KEY = 'relativity-apple.cleared.v2';
/** 클리어 후 다음 레벨까지(초) */
const WIN_NEXT = 0.9;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const sfx = new Sfx();

function loadCleared(): Set<number> {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((n) => typeof n === 'number') : []);
  } catch {
    return new Set();
  }
}
function saveCleared() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify([...cleared].sort((a, b) => a - b)));
  } catch {
    /* 저장 불가 환경은 무시 */
  }
}

const cleared = loadCleared();
let mode: 'play' | 'select' = 'play';
let levelIndex = 0;
let cursor = 0;
let state: State = createState(LEVELS[0]);
let paused = false;
let panX = 0, panY = 0, zoom = 1;
let acc = 0;
let endTimer = 0;
let clock = 0;
/** 직전 스텝의 위치 (화면 보간용) */
let prevPose: Pose | null = null;
/** 마지막으로 그린 주인공 위치 (개발용 훅에서 확인) */
let drawnHero: [number, number] = [0, 0];
/** 재개 뒤 카메라가 원래 자리로 돌아가는 속도 (1/초) */
const CAMERA_RETURN = 16;
/** 개발용 훅의 정답 재생 위치 */
let replayPos = 0;
/** 개발용 훅: 정답 대신 재생할 입력열 (없으면 저장된 정답) */
let replayInputs: string | null = null;
const replaySource = () => decodeInputs(replayInputs ?? SOLUTIONS[LEVELS[levelIndex].id] ?? '');

function startLevel(i: number) {
  levelIndex = Math.max(0, Math.min(LEVELS.length - 1, i));
  cursor = levelIndex;
  state = createState(LEVELS[levelIndex]);
  renderer.reset(state);
  mode = 'play';
  acc = 0;
  endTimer = 0;
  replayPos = 0;
  replayInputs = null;
  prevPose = null;
  input?.clearDash();
  setPaused(false);
  panX = panY = 0;
  zoom = 1;
}

function setPaused(p: boolean) {
  paused = p;
  // 재개하면 카메라는 원래대로 돌아간다 (update 에서 짧게 미끄러지듯 복귀)
  acc = 0;
}

// 픽셀 아트: 캔버스 자체를 저해상도로 두고, 페이지가 정수 배(px)로 최근접 확대해 보여 준다 (index.html 의 image-rendering).
const px = () => pixelScale(window.innerWidth, window.innerHeight);
/** CSS 픽셀 → 캔버스 픽셀 */
const dpr = () => 1 / px();
function resize() {
  const k = px();
  canvas.width = Math.ceil(window.innerWidth / k);
  canvas.height = Math.ceil(window.innerHeight / k);
  canvas.style.width = `${canvas.width * k}px`;
  canvas.style.height = `${canvas.height * k}px`;
}
window.addEventListener('resize', resize);
resize();

const input = new InputState(canvas, {
  onKey(code) {
    sfx.unlock(); // 브라우저는 첫 입력 뒤에야 소리를 허용한다
    if (mode === 'select') {
      const n = LEVELS.length, cols = selectCols(n);
      if (code === 'ArrowRight' || code === 'KeyD') cursor = (cursor + 1) % n;
      else if (code === 'ArrowLeft' || code === 'KeyA') cursor = (cursor + n - 1) % n;
      else if (code === 'ArrowDown' || code === 'KeyS') cursor = cursor + cols < n ? cursor + cols : cursor % cols;
      else if (code === 'ArrowUp' || code === 'KeyW') {
        if (cursor - cols >= 0) cursor -= cols;
        else for (let c = cursor; c < n; c += cols) cursor = c; // 맨 윗줄에서는 같은 열의 맨 아래로
      }
      else if (code === 'Enter' || code === 'Space') startLevel(cursor);
      else if (/^Digit[1-9]$/.test(code) && Number(code.slice(5)) <= n) startLevel(Number(code.slice(5)) - 1);
      return;
    }
    if (code === 'KeyM') sfx.toggleMute();
    else if (code === 'Space') {
      setPaused(!paused);
      if (state.status !== 'won') sfx.play(paused ? 'pause' : 'resume');
    }
    else if (code === 'KeyR') startLevel(levelIndex);
    else if (code === 'Escape') {
      mode = 'select';
      cursor = levelIndex;
    } else if (code === 'BracketLeft') startLevel(levelIndex - 1);
    else if (code === 'BracketRight') startLevel(levelIndex + 1);
  },
  onDrag(dx, dy) {
    if (mode !== 'play' || !paused) return;
    const cam = viewCamera(state, canvas.width, canvas.height, { panX, panY, zoom });
    panX -= (dx * dpr()) / cam.scale;
    panY -= (dy * dpr()) / cam.scale;
  },
  onWheel(deltaY, x, y) {
    if (mode !== 'play' || !paused) return;
    // 커서 아래 지점을 고정한 채 확대·축소
    const w = canvas.width, h = canvas.height;
    const before = viewCamera(state, w, h, { panX, panY, zoom });
    const [wx, wy] = toWorld(before, w, h, x * dpr(), y * dpr());
    zoom = Math.max(0.2, Math.min(4, zoom * Math.exp(-deltaY * 0.0012)));
    const after = viewCamera(state, w, h, { panX, panY, zoom });
    const [nx, ny] = toWorld(after, w, h, x * dpr(), y * dpr());
    panX += wx - nx;
    panY += wy - ny;
  },
  onClick(x, y) {
    if (mode !== 'select') return;
    const px = x * dpr(), py = y * dpr();
    const i = renderer.selectCells(LEVELS.length).findIndex((c) => px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h);
    if (i >= 0) startLevel(i);
  },
});

function failText(s: State) {
  switch (s.failReason) {
    case 'swallowed': return '블랙홀에 삼켜졌다';
    case 'burned': return '사과가 불탔다';
    case 'crushed': return '사과가 부서졌다';
    case 'lost': return '사과가 블랙홀에 삼켜졌다';
    case 'starved': return '굶어서 흩어졌다';
    default: return '사과가 썩었다';
  }
}

/** 재개 뒤 정지 중에 옮긴 카메라를 미끄러지듯 원래 자리로 돌린다 */
function returnCamera(dt: number) {
  if (mode === 'play' && !paused && (panX !== 0 || panY !== 0 || zoom !== 1)) {
    const k = Math.exp(-dt * CAMERA_RETURN);
    panX *= k;
    panY *= k;
    zoom = Math.pow(zoom, k);
    if (Math.abs(panX) + Math.abs(panY) < 0.002 && Math.abs(zoom - 1) < 0.002) {
      panX = panY = 0;
      zoom = 1;
    }
  }
}

function update(dt: number) {
  clock += dt;
  if (mode !== 'play') return;
  returnCamera(dt);
  // 게임 오버 뒤에도 세계는 멈추지 않는다 (R 을 누를 때까지)
  if (state.status !== 'won') {
    if (paused) return;
    acc += Math.min(dt, 0.1);
    while (acc >= DT && (state.status as State['status']) !== 'won') {
      prevPose = capturePose(state);
      const before = snapshot(state);
      if (state.status === 'playing') step(state, input.take());
      else stepAfterFail(state, input.take());
      renderer.stepped(state);
      for (const e of diffEvents(before, state)) sfx.play(e);
      acc -= DT;
    }
    if ((state.status as State['status']) === 'won') {
      cleared.add(LEVELS[levelIndex].id);
      saveCleared();
    }
    return;
  }
  // 클리어: 잠시 뒤 다음 레벨
  endTimer += dt;
  renderer.idle(state, dt);
  if (endTimer >= WIN_NEXT) {
    if (levelIndex + 1 < LEVELS.length) startLevel(levelIndex + 1);
    else {
      mode = 'select';
      cursor = levelIndex;
    }
  }
}

function render() {
  if (mode === 'select') {
    renderer.drawSelect(LEVELS, cleared, cursor, clock);
    return;
  }
  const view: ViewOpts = {
    paused: paused && state.status !== 'won',
    panX,
    panY,
    zoom,
    mouseX: input.mouseX * dpr(),
    mouseY: input.mouseY * dpr(),
    mouseInside: input.mouseInside,
    levelNumber: LEVELS[levelIndex].id,
    flash: state.status === 'failed' ? { kind: 'failed', text: failText(state) } : state.status === 'won' ? { kind: 'won', text: '클리어!' } : null,
    clock,
  };
  // 실시간 진행 중에는 직전 스텝과 현재 스텝 사이를 섞어 그린다
  const smooth = auto && !paused && state.status !== 'won';
  const shown = smooth ? blendState(state, prevPose, acc / DT) : state;
  drawnHero = [shown.hero.x, shown.hero.y];
  renderer.draw(shown, view);
}

let last = performance.now();
let auto = true;
function frame(now: number) {
  if (auto) update((now - last) / 1000);
  last = now;
  render();
  requestAnimationFrame(frame);
}

// 주소 인자: ?level=3 으로 특정 레벨에서 시작. 처음이면 레벨 1, 클리어 기록이 있으면 레벨 선택부터.
const q = new URLSearchParams(location.search);
if (q.has('level')) startLevel(Number(q.get('level')) - 1);
else if (cleared.size > 0) {
  startLevel(Math.min(LEVELS.length - 1, Math.max(0, ...[...cleared].map((id) => LEVELS.findIndex((l) => l.id === id) + 1))));
  mode = 'select';
} else startLevel(0);
requestAnimationFrame(frame);

// 개발·스크린샷용 훅 (게임 진행에는 쓰이지 않는다)
(window as unknown as Record<string, unknown>).__game = {
  get state() {
    return state;
  },
  get mode() {
    return mode;
  },
  get paused() {
    return paused;
  },
  /** 마지막 프레임에 그린 주인공 위치 (보간 포함) */
  get drawnHero() {
    return drawnHero;
  },
  /** 주인공의 화면 위치 (CSS 픽셀). 근접 스크린샷용 */
  heroScreen() {
    const cam = viewCamera(state, canvas.width, canvas.height, { panX, panY, zoom });
    const [x, y] = toScreen(cam, canvas.width, canvas.height, state.hero.x, state.hero.y);
    return [x / dpr(), y / dpr()];
  },
  /** 정지 중 카메라 이동·배율 (재개하면 0, 0, 1로 돌아간다) */
  get view() {
    return { panX, panY, zoom };
  },
  start(i: number, inputs?: string) {
    startLevel(i);
    replayInputs = inputs ?? null;
  },
  /** 레벨 목록에 없는 레벨을 띄운다 (개발 중인 배치·그림 확인용) */
  load(level: Level) {
    startLevel(levelIndex);
    state = createState(level);
    renderer.reset(state);
  },
  pause: setPaused,
  select() {
    mode = 'select';
  },
  /** 실시간 진행을 끄고(false) 수동으로만 진행하게 한다 */
  setAuto(v: boolean) {
    auto = v;
  },
  /** 저장된 정답 입력열(또는 start 에 준 입력열)을 이어서 n번째 스텝까지 즉시 실행 */
  replay(n: number) {
    const ins = replaySource();
    for (; replayPos < n && replayPos < ins.length && state.status === 'playing'; replayPos++) {
      step(state, ins[replayPos]);
      renderer.stepped(state);
    }
    if (state.status === 'won') {
      cleared.add(LEVELS[levelIndex].id);
      saveCleared();
    }
    return state.status;
  },
  /** 영상 캡처용: 수동 진행 중 화면 시계와 카메라 복귀(레벨이 끝난 뒤에는 끝난 뒤의 모습)만 dt초 진행 */
  tick(dt: number) {
    clock += dt;
    returnCamera(dt);
    if (mode !== 'play') return;
    if (state.status === 'won') renderer.idle(state, dt);
    else if (state.status === 'failed') for (let n = Math.round(dt / DT); n > 0; n--) {
      stepAfterFail(state, { dx: 0, dy: 0 });
      renderer.stepped(state);
    }
  },
  solutionLength() {
    return replaySource().length;
  },
};
