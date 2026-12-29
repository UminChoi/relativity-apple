// 게임 규칙 상수. 속도·크기·범위를 바꾸려면 여기를 고친다.

/** 시뮬레이션 고정 스텝 (주인공 고유시간 기준, 초) */
export const DT = 1 / 60;

/** 시간 배율 T 범위 */
export const T_MIN = 0.25;
export const T_MAX = 4;
/** 공간 밀도 S 범위 */
export const S_MIN = 0.5;
export const S_MAX = 2;

/** 질량체까지 더한 뒤의 log2 T 아래 한도, log2 S 위 한도 (수치 폭주 방지) */
export const MASS_LOG_T_MIN = -5;
export const MASS_LOG_S_MAX = 2;

/** 원천 감쇠 거리 최소값 (타일) */
export const MIN_FALLOFF = 2;

/** 주인공 기준 크기 (타일, S=1일 때) */
export const HERO_BASE_SIZE = 0.8;
/** 주인공 기준 이동 속도 (타일/초, S=1일 때). 실제 월드 속도 = HERO_SPEED / S */
export const HERO_SPEED = 5;

/**
 * 빛의 속력 (고유 길이/초). 고유시간 dτ² = N² dt² − g_ij dx^i dx^j / c² 의 속도 항에 쓰인다.
 * 기획서의 시간 규칙은 움직임과 무관하게 "자기 위치의 T"만 따르므로 ∞ 로 둔다 (속도 항 없음).
 */
export const LIGHT_SPEED = Infinity;

/**
 * 분해(배고픔): 주인공의 몸(body, 1 = 온전)이 주인공 고유시간으로 이만큼(초) 지나면 0 이 된다. 0 이하면 게임 오버.
 * 레벨의 hunger.time 으로 레벨마다 바꿀 수 있다.
 */
export const HUNGER_TIME = 24;
/** 사과 하나를 먹었을 때 회복되는 몸의 양 (1 = 완전히 회복). 레벨의 hunger.restore 로 바꿀 수 있다. */
export const HUNGER_RESTORE = 1;

/** 대시 한 번에 즉시 분해되는 몸의 양 */
export const DASH_COST = 0.1;
/** 대시가 유지되는 시간 (주인공 고유시간, 초). 이 동안은 몸이 0 이하여도 죽지 않는다(유예). */
export const DASH_TIME = 0.6;
/** 대시 직후에 더해지는 고유 속력 = DASH_BOOST × HERO_SPEED. 이후 (남은 시간 / DASH_TIME)² 에 비례해 0 으로 줄어든다. */
export const DASH_BOOST = 3;

/**
 * 걷기의 관성 (초): 걷는 속도가 누른 방향의 속도로 다가가는 시간 상수. 손을 떼면 약 HERO_SPEED × 이 값만큼 미끄러지다 멈춘다.
 * 끌려가는 속도와 대시의 속도는 여기에 따로 더해진다.
 */
export const HERO_INERTIA = 0.08;

/**
 * 대시가 막 시작된 순간에 부딪혔을 때 질량체가 얻는 속력 (타일/초, 질량체 자신의 시간). 가벼울수록 빠르다. 블랙홀은 밀리지 않는다.
 * 실제로 얻는 속력은 여기에 (부딪힌 순간의 대시 속력 / 처음의 대시 속력)을 곱한 값이라, 대시의 막바지에는 거의 밀리지 않는다.
 * 이미 움직이는 것을 또 밀면 속도가 더해진다. 속력 v 로 밀린 것은 v² / (2 × SHOVE_DECEL) 만큼 미끄러지다 멈춘다.
 */
export const SHOVE_SPEED = { planet: 16, star: 9, neutron: 5, hole: 0 } as const;
/** 밀린 질량체가 느려지는 정도 (타일/초²). 작을수록 오래 미끄러진다 */
export const SHOVE_DECEL = 4;
/** 무게의 순서. 더 무거운 것은 가벼운 것에 끌리지 않는다. 같은 종류끼리는 서로 끌어당긴다 */
export const MASS_RANK = { planet: 0, star: 1, neutron: 2, hole: 3 } as const;
/** 블랙홀에 닿은 질량체가 삼켜져 사라지는 데 걸리는 시간 (초, 주인공 기준) */
export const DEVOUR_TIME = 0.6;
/** 대시 방향이 질량체 쪽을 이만큼(코사인) 이상 향할 때만 밀린다. 스치는 대시로는 밀리지 않는다 */
export const SHOVE_COS = 0.3;

/** 사과/씨앗의 고유 반지름 (타일, S = 1 일 때). 좌표 반지름 = 이 값 / S: 그림과 판정이 같다 */
export const FRUIT_RADIUS = 0.3;

/** 모서리 보정: 막힌 축 이동을 수직으로 이만큼(주인공 크기 비율)까지 비켜서 통과시킨다 */
export const CORNER_NUDGE = 0.45;

/** 겹침 판정 여유 */
export const EPS = 1e-6;
