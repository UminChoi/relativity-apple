// 레벨 데이터 형식과 시뮬레이션 상태 타입.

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

/** 가벼운 것부터: 행성 < 항성 < 중성자별 < 블랙홀 (MASS_RANK) */
export type MassKind = 'planet' | 'star' | 'neutron' | 'hole';

/**
 * 질량체: 행성, 항성, 중성자별, 블랙홀. 질량이 있는 곳에만 느린 시간·빽빽한 공간·중력이 생긴다.
 * 셋의 세기는 따로 정한다 (현실의 값이 아니라 퍼즐에 맞는 값). 표면에서 가장 세고, 표면에서 reach 만큼 떨어진 곳에서 0 이 된다.
 */
export interface MassDef {
  kind: MassKind;
  /** 중심 [x, y] */
  pos: [number, number];
  /** 표면(블랙홀은 사건의 지평선)의 반지름 (타일) */
  radius: number;
  /** 표면에서 바깥으로 영향이 닿는 거리 (타일) */
  reach: number;
  /** 표면에서의 시간 배율 (1 미만: 느리다) */
  slow: number;
  /** 표면에서의 공간 밀도 (1 초과: 빽빽하다) */
  dense: number;
  /** 표면에서 끌어당기는 고유 속력 (타일/초). 걷는 속력 HERO_SPEED 보다 작으면 어디서든 걸어서 벗어날 수 있다 */
  pull: number;
  /** 균열의 못으로 고정되어 밀리지도, 끌려가지도 않는다 (블랙홀에 닿으면 삼켜진다) */
  pinned?: boolean;
  /**
   * 공전: pos 에서 시작해 center 둘레를 돈다 (한 바퀴에 자기 시간으로 period 초, 양수면 화면에서 시계 방향).
   * center 가 같은 것들은 한 무리로 함께 돈다. 공전하는 동안에는 서로의 중력에 끌려 떨어지지 않는다.
   * 하나라도 밀리거나, 막히거나, 삼켜지면 무리의 공전이 모두 깨진다.
   */
  orbit?: { center: [number, number]; period: number };
}

export type EntityDef =
  | { type: 'player'; x: number; y: number }
  /** pinned: 균열의 못이 박혀 중력에 끌려가지 않는다 */
  | { type: 'apple'; x: number; y: number; R: number; pinned?: boolean }
  | { type: 'seed'; x: number; y: number; G: number; R: number; pinned?: boolean };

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
   * '#' 우주의 균열(지나갈 수 없다), '.' 열린 공간(그리지 않는다),
   * 'L' 'R' 'T' 'B' : 각각 왼쪽/오른쪽/위/아래 절반만 균열이고 나머지 절반은 열려 있다 (좁은 틈용),
   * 'W' : 균열. 맵의 가장자리에 있으면 맵 밖으로도 끝없이(보이지 않는 경계까지) 이어진다.
   * 맵 밖은 열린 공간이다. 맵의 크기는 "화면에 다 보여야 하는 범위"를 정한다 (stage.ts).
   */
  map: string[];
  /** 질량체 (없으면 생략) */
  masses?: MassDef[];
  /** 질량과 상관없는 장의 원천: 텐서를 직접 다루는 저수준 도구. 지금 레벨에서는 쓰지 않는다 */
  time?: SourceDef[];
  space?: SourceDef[];
  /** 분해(배고픔) 수치 (없으면 기본값) */
  hunger?: HungerDef;
  /** 카메라: 기본은 맵 전체가 보이는 고정 카메라. 'follow' 는 주인공을 따라가는 카메라 (일부러 거대하게 만든 레벨) */
  camera?: 'follow';
  entities: EntityDef[];
}

export interface SourceState {
  def: SourceDef;
  /** 현재 log2(세기) */
  cur: number;
}

/** 질량체의 지금 상태 */
export interface Mass {
  def: MassDef;
  x: number;
  y: number;
  /** 밀려서 미끄러지는 속도 (타일/초, 자기 시간). 끌려가는 움직임은 들어 있지 않다 */
  vx: number;
  vy: number;
  /** 온전하면 1. 블랙홀에 삼켜지는 동안 0 으로 줄며(크기와 장이 함께 약해진다), 0 이 되면 목록에서 빠진다 */
  scale: number;
  /** 공간장 때문에 달라진 크기: 1 / (다른 질량체들이 만든 공간 밀도). 자기 자신이 만든 장은 들어가지 않는다. 블랙홀은 다른 블랙홀의 장만 받는다 */
  fit: number;
  /** 공전하는 중인가 */
  orbiting: boolean;
  /** 자기 고유시간 (표시용: 표면 무늬의 움직임) */
  clock: number;
}

export interface Hero {
  x: number;
  y: number;
  /** 마지막 이동 방향 (표시용) */
  dirX: number;
  dirY: number;
  moving: boolean;
  /** 걷는 고유 속도 (타일/초). 관성 때문에 누른 방향의 속도로 서서히 다가간다. 대시와 중력은 들어 있지 않다 */
  vx: number;
  vy: number;
  /** 몸의 남은 양. 1 = 온전, 주인공 고유시간에 따라 줄고 사과를 먹으면 회복된다. 0 이하면(대시 중이 아닐 때) 게임 오버 */
  body: number;
  /** 몸이 흩어졌거나 블랙홀에 삼켜져 더는 없다 (게임 오버 뒤에도 세계는 이어지지만 움직이지도 먹지도 못한다) */
  gone: boolean;
  /** 대시의 남은 스텝 수 (0 = 대시 중 아님) */
  dash: number;
  /** 대시 방향 (단위 벡터) */
  dashX: number;
  dashY: number;
}

export interface Fruit {
  x: number;
  y: number;
  /** lost: 질량체에 닿아 사라졌다 (무엇에 닿았는지는 lostTo) */
  stage: 'seed' | 'apple' | 'eaten' | 'rotten' | 'lost';
  lostTo?: MassKind;
  /** 균열의 못으로 고정되어 있다 */
  pinned: boolean;
  /** 씨앗 남은 성장 시간 (고유시간) */
  growLeft: number;
  G: number;
  R: number;
  /** 남은 신선도 (고유시간) */
  fresh: number;
  /** 먹었을 때의 신선도 비율 */
  eatenRatio?: number;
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
  /** 주인공과 질량체가 있을 수 있는 범위 (맵보다 넓다). 그 밖은 보이지 않는 벽 (stage.ts) */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  timeSrc: SourceState[];
  spaceSrc: SourceState[];
  hero: Hero;
  fruits: Fruit[];
  masses: Mass[];
  status: 'playing' | 'won' | 'failed';
  /** rotten: 사과가 썩음, burned: 사과가 항성에 불탐, crushed: 사과가 중성자별에 부서짐, lost: 사과가 블랙홀에 삼켜짐, swallowed: 주인공이 블랙홀에 빨려 듦, starved: 굶음 */
  failReason?: 'rotten' | 'burned' | 'crushed' | 'lost' | 'swallowed' | 'starved';
  /** 주인공 고유시간 경과 */
  time: number;
  steps: number;
}
