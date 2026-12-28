// 게임 규칙 상수. 속도·크기·범위를 바꾸려면 여기를 고친다.

/** 시뮬레이션 고정 스텝 (주인공 고유시간 기준, 초) */
export const DT = 1 / 60;

/** 시간 배율 T 범위 */
export const T_MIN = 0.25;
export const T_MAX = 4;
/** 공간 밀도 S 범위 */
export const S_MIN = 0.5;
export const S_MAX = 2;

/**
 * 블랙홀 퍼텐셜 u 의 상한 (수치 폭주 방지). u = 1 이 사건의 지평선(N = 0)이므로 그 바로 바깥에서 자른다.
 * u = 0.9 에서 N = 0.1 / 1.9 ≈ 0.053, S = 1.9² = 3.61.
 */
export const HOLE_U_MAX = 0.9;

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
export const HUNGER_TIME = 12;
/** 사과 하나를 먹었을 때 회복되는 몸의 양 (1 = 완전히 회복). 레벨의 hunger.restore 로 바꿀 수 있다. */
export const HUNGER_RESTORE = 1;

/** 대시 한 번에 즉시 분해되는 몸의 양 */
export const DASH_COST = 0.25;
/** 대시가 유지되는 시간 (주인공 고유시간, 초). 이 동안은 몸이 0 이하여도 죽지 않는다(유예). */
export const DASH_TIME = 0.6;
/** 대시 직후에 더해지는 고유 속력 = DASH_BOOST × HERO_SPEED. 이후 (남은 시간 / DASH_TIME)² 에 비례해 0 으로 줄어든다. */
export const DASH_BOOST = 3;

/** 균열 판정: 몸 면적 중 바닥 위에 있어야 하는 최소 비율 */
export const SUPPORT_FRACTION = 1 / 3;

/** 스위치로 원천 세기가 바뀔 때 걸리는 시간 (주인공 고유시간, 초) */
export const SWITCH_BLEND_TIME = 0.5;

/** 사과/씨앗 판정 반지름 (타일, 크기 변화 없음) */
export const FRUIT_RADIUS = 0.3;
/** 순찰 장애물 판정 크기 (타일, 크기 변화 없음) */
export const PATROL_SIZE = 0.6;

/** 모서리 보정: 막힌 축 이동을 수직으로 이만큼(주인공 크기 비율)까지 비켜서 통과시킨다 */
export const CORNER_NUDGE = 0.45;

/** 겹침 판정 여유 */
export const EPS = 1e-6;
