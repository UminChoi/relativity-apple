// 레벨 데이터 형식과 시뮬레이션 상태 타입.

export type FieldKind = 'time' | 'space';

/** 원천: {모양, 위치, 크기, 세기, 감쇠 거리}. 위치는 중심점(타일 좌표). */
export interface SourceDef {
  shape: 'circle' | 'rect';
  /** 중심 [x, y] */
  pos: [number, number];
  /** circle: 반지름, rect: [폭, 높이] */
  size: number | [number, number];
  /** 중심 영역에서의 배율 */
  strength: number;
  /** 감쇠 거리 (타일, 최소 2) */
  falloff: number;
}

/**
 * 블랙홀: 등방 좌표의 슈바르츠실트 계량 ds² = −((1−u)/(1+u))² dt² + (1+u)⁴ (dx² + dy²), u = horizon / ρ.
 * ρ 는 중심까지의 좌표 거리. 시간과 공간을 한꺼번에 정한다: N = (1−u)/(1+u), S = (1+u)².
 */
export interface HoleDef {
  /** 중심 [x, y] */
  pos: [number, number];
  /** 사건의 지평선 반지름 (등방 좌표, 타일). 여기서 u = 1, N = 0 */
  horizon: number;
  /** 이 반지름 안쪽은 식 그대로 */
  inner: number;
  /** inner ~ outer 에 걸쳐 u 를 부드럽게(smoothstep) 0 으로 줄인다. 바깥은 평평한 공간(N = 1, S = 1) */
  outer: number;
}

export interface SwitchTarget {
  field: FieldKind;
  /** 해당 필드 원천 목록의 인덱스 */
  source: number;
  /** 스위치가 켜졌을 때의 세기 */
  value: number;
}

export type EntityDef =
  | { type: 'player'; x: number; y: number }
  | { type: 'apple'; x: number; y: number; R: number }
  | { type: 'seed'; x: number; y: number; G: number; R: number }
  /** 주기 문. x,y,w,h는 타일 단위 사각형. phase: 시작 시 주기 시계 값(초) */
  | { type: 'door'; x: number; y: number; w: number; h: number; open: number; closed: number; phase?: number }
  /** 순찰 장애물. path 꼭짓점을 왕복. speed: 고유시간 기준 타일/초 */
  | { type: 'patrol'; path: [number, number][]; speed: number }
  /** 상자. size: S=1에서의 크기 */
  | { type: 'box'; x: number; y: number; size: number }
  /** 발판/토글 스위치. x,y는 타일 좌표(정수), 그 타일 전체가 발판 */
  | { type: 'plate'; x: number; y: number; targets: SwitchTarget[] }
  | { type: 'toggle'; x: number; y: number; targets: SwitchTarget[] };

/** 분해(배고픔) 설정. 생략한 값은 constants.ts 의 기본값. */
export interface HungerDef {
  /** 온전한 몸이 다 분해되기까지의 주인공 고유시간 (초). Infinity 면 분해되지 않는다. */
  time?: number;
  /** 사과 하나의 회복량 (0~1) */
  restore?: number;
  /** 시작할 때의 몸 (0~1, 기본 1) */
  start?: number;
}

export interface Level {
  id: number;
  name: string;
  /**
   * ASCII 타일맵.
   * '#' 벽, '.' 바닥(열린 공간: 그리지 않는다), ' ' 허공(균열: 걸을 수 없다),
   * 'L' 'R' 'T' 'B' : 각각 왼쪽/오른쪽/위/아래 절반만 벽이고 나머지 절반은 바닥 (좁은 틈용),
   * 'W' : 벽. 맵의 가장자리에 있으면 맵 밖으로도 끝없이(보이지 않는 경계까지) 이어진다.
   * 맵 밖은 열린 공간이다(걸을 수 있다). 단, 가장자리 타일이 'W' 나 ' ' 이면 그 벽·균열이 맵 밖으로 이어진다.
   * 맵의 크기는 "화면에 다 보여야 하는 범위"를 정한다 (stage.ts).
   */
  map: string[];
  time: SourceDef[];
  space: SourceDef[];
  /** 블랙홀 (없으면 생략) */
  holes?: HoleDef[];
  /** 분해(배고픔) 수치 (없으면 기본값) */
  hunger?: HungerDef;
  /** 대시를 쓸 수 있는 레벨인가 (기본: 못 씀) */
  dash?: boolean;
  /** 카메라: 기본은 맵 전체가 보이는 고정 카메라. 'follow' 는 주인공을 따라가는 카메라 (일부러 거대하게 만든 레벨) */
  camera?: 'follow';
  entities: EntityDef[];
}

export interface SourceState {
  def: SourceDef;
  /** 현재 log2(세기) */
  cur: number;
  from: number;
  to: number;
  /** 전환 경과 시간 (주인공 시간) */
  t: number;
}

export interface Hero {
  x: number;
  y: number;
  /** 마지막 이동 방향 (표시용) */
  dirX: number;
  dirY: number;
  moving: boolean;
  /** 몸의 남은 양. 1 = 온전, 주인공 고유시간에 따라 줄고 사과를 먹으면 회복된다. 0 이하면(대시 중이 아닐 때) 게임 오버 */
  body: number;
  /** 대시의 남은 스텝 수 (0 = 대시 중 아님) */
  dash: number;
  /** 대시 방향 (단위 벡터) */
  dashX: number;
  dashY: number;
}

export interface Fruit {
  x: number;
  y: number;
  stage: 'seed' | 'apple' | 'eaten' | 'rotten';
  /** 씨앗 남은 성장 시간 (고유시간) */
  growLeft: number;
  G: number;
  R: number;
  /** 남은 신선도 (고유시간) */
  fresh: number;
  /** 먹었을 때의 신선도 비율 */
  eatenRatio?: number;
}

export interface Door {
  x: number;
  y: number;
  w: number;
  h: number;
  open: number;
  closed: number;
  /** 주기 시계 (문 고유시간) */
  clock: number;
  isOpen: boolean;
  /** 일정상 닫힐 때인데 무언가 있어서 기다리는 중 */
  holding: boolean;
}

export interface Patrol {
  path: [number, number][];
  speed: number;
  /** 왕복 경로 위 진행 거리 (0 ~ 2×경로길이) */
  dist: number;
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  base: number;
}

export interface Switch {
  kind: 'plate' | 'toggle';
  x: number;
  y: number;
  targets: SwitchTarget[];
  on: boolean;
  occupied: boolean;
}

export interface Input {
  dx: number;
  dy: number;
  /** 이 스텝에 대시 키를 눌렀다 */
  dash?: boolean;
}

export interface State {
  level: Level;
  width: number;
  height: number;
  tiles: string[];
  /** 주인공과 상자가 있을 수 있는 범위 (맵보다 넓다). 그 밖은 보이지 않는 벽 (stage.ts) */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  timeSrc: SourceState[];
  spaceSrc: SourceState[];
  hero: Hero;
  fruits: Fruit[];
  doors: Door[];
  patrols: Patrol[];
  boxes: Box[];
  switches: Switch[];
  status: 'playing' | 'won' | 'failed';
  failReason?: 'rotten' | 'patrol' | 'starved';
  /** 주인공 고유시간 경과 */
  time: number;
  steps: number;
}
