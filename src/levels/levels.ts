// 레벨 데이터. 맵 크기·원천 배치·R/G/문 주기 등 레벨 수치는 이 파일에서 고친다.
// 수치를 고치면 `npm run gen` 으로 정답/오답 입력열을 다시 만들고 `npm test` 로 확인한다.
import type { Level } from '../sim/types';

const wall = (n: number) => '#'.repeat(n);
const room = (n: number) => '#' + '.'.repeat(n - 2) + '#';

// ---------------- 1: 이동과 먹기 ----------------
const L1: Level = {
  id: 1,
  name: '사과',
  map: [wall(14), room(14), room(14), room(14), room(14), room(14), room(14), wall(14)],
  time: [],
  space: [],
  entities: [
    { type: 'player', x: 2.5, y: 4 },
    { type: 'apple', x: 11.5, y: 4, R: 20 },
  ],
};

// ---------------- 2: 시간이 빠른 곳의 이점 ----------------
// 위쪽 직선 통로(T=1)로 가면 사과가 먼저 썩는다. 아래 방(중심 ×2)을 깊이 지나는 우회로가 정답.
const L2: Level = {
  id: 2,
  name: '빠른 우회로',
  map: [
    wall(44),
    room(44),
    '#.' + wall(40) + '.#',
    room(44),
    room(44),
    room(44),
    room(44),
    wall(44),
  ],
  time: [{ shape: 'rect', pos: [22, 6.25], size: [44, 1.5], strength: 2, falloff: 3 }],
  space: [],
  // 분해: 정답에서 먹지 않고 버티는 가장 긴 구간(9.9초)의 약 1.4배
  hunger: { time: 14 },
  entities: [
    { type: 'player', x: 1.5, y: 1.5 },
    { type: 'apple', x: 42.5, y: 1.5, R: 7.4 },
  ],
};

// ---------------- 3: 시간이 느린 곳의 위험 ----------------
// 가운데 직선(중심 ×0.5)을 지나면 사과가 빨리 썩는다. 가장자리로 돌아가야 한다.
const L3: Level = {
  id: 3,
  name: '느린 지름길',
  map: [
    wall(36),
    room(36),
    room(36),
    room(36),
    room(36),
    room(36),
    room(36),
    room(36),
    room(36),
    room(36),
    wall(36),
  ],
  time: [{ shape: 'rect', pos: [18, 5.5], size: [18, 1], strength: 0.5, falloff: 3 }],
  space: [],
  entities: [
    { type: 'player', x: 1.5, y: 5.5 },
    { type: 'apple', x: 34.5, y: 5.5, R: 9.8 },
  ],
};

// ---------------- 4: 씨앗 기다리기 ----------------
// 왼쪽의 곧 썩을 사과를 먼저 먹고, 가운데 느린 영역(중심 ×0.5)의 중심에서 기다리면 세상이 2배로 흘러 씨앗이 빨리 자란다.
// 씨앗부터 기다리면 사과가 썩는다.
const L4: Level = {
  id: 4,
  name: '씨앗',
  map: [wall(23), room(23), room(23), room(23), room(23), room(23), room(23), room(23), wall(23)],
  time: [{ shape: 'circle', pos: [14.5, 4.5], size: 1, strength: 0.5, falloff: 3 }],
  space: [],
  // 분해: 정답에서 먹지 않고 버티는 가장 긴 구간(11.5초)의 약 1.4배
  hunger: { time: 16 },
  entities: [
    { type: 'player', x: 8.5, y: 4.5 },
    { type: 'apple', x: 2.5, y: 4.5, R: 3.5 },
    { type: 'seed', x: 20.5, y: 4.5, G: 20, R: 6 },
  ],
};

// ---------------- 5: 문과 세상의 속도 ----------------
// 두 문(둘 다 T=1)은 동시에 열렸다 닫힌다. 위쪽 직선(T=1)으로는 한 번 열린 동안 둘 다 지날 수 없고,
// 다음 열림까지 기다리면 사과가 썩는다. 통로 아래쪽 시간이 빠른 영역(중심 ×2)을 깊이 지나면 세상이 느려져 통과한다.
const L5_MID = '#...#' + '.'.repeat(30) + '#' + '.'.repeat(7) + '#';
const L5_DOOR = { open: 5.3, closed: 8.5, phase: 5.3 + 8.5 - 1.5 };
const L5: Level = {
  id: 5,
  name: '두 개의 문',
  map: [wall(44), room(44), L5_MID, L5_MID, L5_MID, L5_MID, L5_MID, wall(44)],
  time: [{ shape: 'rect', pos: [20, 6], size: [26, 2], strength: 2, falloff: 3 }],
  space: [],
  // 분해: 정답에서 먹지 않고 버티는 가장 긴 구간(10.9초)의 약 1.4배
  hunger: { time: 16 },
  entities: [
    { type: 'player', x: 2.5, y: 1.5 },
    { type: 'door', x: 4, y: 1, w: 1, h: 1, ...L5_DOOR },
    { type: 'door', x: 35, y: 1, w: 1, h: 1, ...L5_DOOR },
    { type: 'patrol', path: [[39.5, 1.5], [39.5, 6.5]], speed: 2.5 },
    { type: 'apple', x: 41.5, y: 5.5, R: 14.5 },
  ],
};

// ---------------- 6: 작아지기 ----------------
// 가운데 벽 맨 아래에 폭 0.5타일의 틈('T')이 있다. 틈을 중심으로 한 밀도 높은 영역(중심 ×2) 깊숙이 들어가
// 0.4타일로 작아져야 지난다. 작아진 만큼 길이 멀어져 시간이 더 든다.
const L6_ROW = '#' + '.'.repeat(9) + '#' + '.'.repeat(9) + '#';
const L6: Level = {
  id: 6,
  name: '좁은 틈',
  map: [wall(21), L6_ROW, L6_ROW, L6_ROW, L6_ROW, L6_ROW, L6_ROW, '#' + '.'.repeat(9) + 'T' + '.'.repeat(9) + '#', wall(21)],
  time: [],
  space: [{ shape: 'circle', pos: [10.5, 7.75], size: 1.5, strength: 2, falloff: 3 }],
  entities: [
    { type: 'player', x: 2.5, y: 3.5 },
    { type: 'apple', x: 18.5, y: 3.5, R: 8 },
  ],
};

// ---------------- 7: 커지기 ----------------
// 밀도 낮은 영역(중심 ×0.5)에서 1.6타일로 커져 첫 균열(x=8)을 건너고, 커진 몸으로 상자를 오른쪽 발판까지 민다.
// 발판이 눌린 동안 두 번째 균열(x=18) 주변의 밀도가 낮아져 다시 커져서 건널 수 있다.
const L7_ROW = '#' + '.'.repeat(7) + ' ' + '.'.repeat(9) + ' ' + '.'.repeat(3) + '#';
const L7: Level = {
  id: 7,
  name: '균열과 상자',
  map: [wall(23), L7_ROW, L7_ROW, L7_ROW, L7_ROW, L7_ROW, wall(23)],
  time: [],
  space: [
    { shape: 'rect', pos: [9, 3.5], size: [6, 7], strength: 0.5, falloff: 3 },
    { shape: 'rect', pos: [18.5, 3.5], size: [3, 7], strength: 1, falloff: 2 },
  ],
  entities: [
    { type: 'player', x: 1.8, y: 3.5 },
    { type: 'box', x: 13.3, y: 3.5, size: 1 },
    { type: 'plate', x: 14, y: 3, targets: [{ field: 'space', source: 1, value: 0.5 }] },
    { type: 'apple', x: 20.5, y: 3.5, R: 30 },
  ],
};

// ---------------- 8: 종합 ----------------
// 씨앗 주변은 시간이 느리다(×0.25). 토글 스위치를 밟아 ×4로 만들어 씨앗을 키우고,
// 사과가 되면 다시 밟아 느리게 되돌린 뒤 먼 길을 돌아 먹으러 간다. 되돌리지 않으면 가는 동안 썩는다.
// 길목(오른쪽)은 시간이 느린 구역이라, 지나는 동안 세상이 빨리 흐른다.
const L8_WALL = '#'.repeat(19) + '..#';
const L8: Level = {
  id: 8,
  name: '씨앗의 시간',
  map: [wall(22), room(22), room(22), L8_WALL, room(22), room(22), room(22), room(22), room(22), wall(22)],
  time: [
    { shape: 'circle', pos: [4.5, 6.5], size: 1, strength: 0.25, falloff: 2 },
    // 씨앗으로 가는 길목의 느린 구역. 여기를 지나는 동안 세상이 빨리 흘러서,
    // 빠르게 해 둔 채(×4) 먼저 건너가 씨앗 옆에서 기다리는 방법은 통하지 않는다.
    { shape: 'rect', pos: [17, 5], size: [12, 12], strength: 0.25, falloff: 3 },
  ],
  space: [],
  // 분해: 정답에서 먹지 않고 버티는 가장 긴 구간(19.3초)의 약 1.4배
  hunger: { time: 28 },
  entities: [
    { type: 'player', x: 2.5, y: 2.5 },
    { type: 'toggle', x: 4, y: 1, targets: [{ field: 'time', source: 0, value: 4 }] },
    { type: 'seed', x: 4.5, y: 6.5, G: 48, R: 14 },
  ],
};

// =====================================================================
// 레벨 9~14: 새 요소 없이, 위 8개에서 배운 것들의 새 조합.
// =====================================================================

// ---------------- 9: 두 사과의 순서 (시간 + 사과 둘) ----------------
// 가까운 왼쪽 사과(T=1)와 먼 오른쪽 사과(시간이 빠른 곳, 중심 ×2). 오른쪽 사과는 두 배로 빨리 썩는다.
// 가까운 것부터 먹으면 오른쪽이 썩는다. 먼 것부터 먹으러 가면, 빠른 곳에 있는 동안 세상이 느려져 왼쪽 사과도 버틴다.
const L9: Level = {
  id: 9,
  name: '두 사과',
  map: [wall(30), room(30), room(30), room(30), room(30), room(30), room(30), room(30), wall(30)],
  time: [{ shape: 'circle', pos: [24.5, 4.5], size: 1.5, strength: 2, falloff: 3 }],
  space: [],
  entities: [
    { type: 'player', x: 12.5, y: 4.5 },
    { type: 'apple', x: 5.5, y: 4.5, R: 8.5 },
    { type: 'apple', x: 24.5, y: 4.5, R: 6.4 },
  ],
};

// ---------------- 10: 상자로 눌러 두기 (상자 + 발판 + 시간) ----------------
// 긴 복도는 발판이 눌린 동안만 시간이 빠른 곳(×2)이 된다. 직접 밟고 있으면 걸어갈 수 없으니 상자를 밀어 올려 둔다.
// 그냥 달리면 사과가 먼저 썩는다. 상자를 올려 두고 가면 복도를 걷는 동안 세상이 느려진다.
const L10: Level = {
  id: 10,
  name: '눌러 두기',
  map: [wall(46), room(46), room(46), room(46), room(46), room(46), wall(46)],
  time: [{ shape: 'rect', pos: [24.5, 3.5], size: [33, 8], strength: 1, falloff: 2 }],
  space: [],
  entities: [
    { type: 'player', x: 2, y: 3.5 },
    { type: 'box', x: 3.3, y: 2.5, size: 0.7 },
    { type: 'plate', x: 4, y: 2, targets: [{ field: 'time', source: 0, value: 2 }] },
    { type: 'apple', x: 43.5, y: 3.5, R: 7.6 },
  ],
};

// ---------------- 11: 문에 끼운 상자 (문 + 상자 + 사과 둘) ----------------
// 문은 처음 2.5초만 열려 있고 그 뒤로 한참 닫힌다. 왼쪽 구석의 사과는 곧 썩으니 먼저 먹어야 하는데,
// 다녀오면 문이 닫혀 있다. 문 위에 무언가 있으면 닫히지 않으므로, 상자를 문턱에 밀어 넣어 두고 다녀온다.
const L11_ROW = '#' + '.'.repeat(12) + '#' + '.'.repeat(8) + '#';
const L11_DOOR_ROW = '#' + '.'.repeat(21) + '#';
const L11: Level = {
  id: 11,
  name: '문턱의 상자',
  map: [wall(23), L11_ROW, L11_ROW, L11_DOOR_ROW, L11_DOOR_ROW, L11_ROW, L11_ROW, wall(23)],
  time: [],
  space: [],
  entities: [
    { type: 'player', x: 8.5, y: 3.5 },
    { type: 'box', x: 10.5, y: 3.5, size: 0.7 },
    { type: 'door', x: 13, y: 3, w: 1, h: 2, open: 2.5, closed: 60 },
    { type: 'apple', x: 2.5, y: 5.5, R: 4.5 },
    { type: 'apple', x: 19.5, y: 4.5, R: 9 },
  ],
};

// ---------------- 12: 겹친 장 (시간 × 공간) ----------------
// 위쪽 길과 아래쪽 길 모두 시간이 빠른 곳(×2)이라 똑같이 따뜻한 색으로 보인다.
// 하지만 위쪽은 밀도가 높아(×2) 작아진 만큼 길이 멀어져 이득이 없고, 아래쪽은 밀도가 낮아(×0.5) 큰 걸음으로 간다.
// 가운데 직선으로도, 위쪽 길로도 사과가 먼저 썩는다. 시간과 공간을 함께 읽어야 한다.
const L12: Level = {
  id: 12,
  name: '겹친 장',
  map: [wall(40), ...Array.from({ length: 10 }, () => room(40)), wall(40)],
  time: [
    { shape: 'rect', pos: [20, 2], size: [26, 1], strength: 2, falloff: 2 },
    { shape: 'rect', pos: [20, 9], size: [26, 1], strength: 2, falloff: 2 },
  ],
  space: [
    { shape: 'rect', pos: [20, 2], size: [26, 1], strength: 2, falloff: 2 },
    { shape: 'rect', pos: [20, 9], size: [26, 1], strength: 0.5, falloff: 2 },
  ],
  entities: [
    { type: 'player', x: 1.5, y: 5.5 },
    { type: 'apple', x: 38.5, y: 5.5, R: 6.4 },
  ],
};

// ---------------- 13: 비켜 가기 (순찰 장애물 + 밀도) ----------------
// 높이 1.5타일의 복도 한가운데를 순찰 장애물이 왕복한다. 평소 크기(0.8)로는 옆으로 비켜 갈 자리가 없다.
// 복도는 밀도 높은 곳(중심 ×2)이라 들어갈수록 작아지고(0.4), 벽에 붙어 가면 장애물 옆으로 지나갈 수 있다.
// 작아진 만큼 복도가 길어져 시간이 든다.
const L13_SIDE = '#' + '.'.repeat(6) + '#'.repeat(16) + '.'.repeat(6) + '#';
const L13: Level = {
  id: 13,
  name: '비켜 가기',
  map: [wall(30), L13_SIDE, L13_SIDE, room(30), '#' + '.'.repeat(6) + 'B'.repeat(16) + '.'.repeat(6) + '#', L13_SIDE, wall(30)],
  time: [],
  space: [{ shape: 'rect', pos: [15, 3.75], size: [10, 2], strength: 2, falloff: 3 }],
  entities: [
    { type: 'player', x: 3.5, y: 3.5 },
    { type: 'patrol', path: [[11.5, 3.75], [18.5, 3.75]], speed: 3 },
    { type: 'apple', x: 26.5, y: 3.5, R: 16 },
  ],
};

// ---------------- 14: 왕복 (토글 + 좁은 틈 + 균열 + 씨앗) ----------------
// 가운데 방은 밀도가 높다(×2). 작아져서 좁은 틈으로 들어간 뒤, 토글을 밟아 밀도를 낮추고(×0.5) 커져서 균열을 건너 사과를 먹는다.
// 출발점의 씨앗은 그동안 자란다. 돌아올 때는 커진 채로 균열을 건너고, 토글을 다시 밟아 작아져야 틈을 지나 씨앗의 사과에 닿는다.
// 씨앗부터 기다리면 건너편 사과가 썩는다.
const L14_ROW = '#' + '.'.repeat(6) + '#' + '.'.repeat(7) + ' ' + '.'.repeat(5) + '#';
const L14: Level = {
  id: 14,
  name: '왕복',
  map: [wall(22), L14_ROW, L14_ROW, L14_ROW, L14_ROW, '#' + '.'.repeat(6) + 'T' + '.'.repeat(7) + ' ' + '.'.repeat(5) + '#', wall(22)],
  time: [],
  space: [{ shape: 'rect', pos: [11.5, 3.5], size: [9, 7], strength: 2, falloff: 2 }],
  entities: [
    { type: 'player', x: 3.5, y: 3.5 },
    { type: 'seed', x: 2.5, y: 3.5, G: 8, R: 6 },
    { type: 'toggle', x: 11, y: 2, targets: [{ field: 'space', source: 0, value: 0.5 }] },
    { type: 'apple', x: 19.5, y: 3.5, R: 9 },
  ],
};

// =====================================================================
// 레벨 15: 블랙홀 (계량 텐서 계산의 검증용)
// =====================================================================
// 가운데에 블랙홀이 있다 (등방 좌표의 슈바르츠실트 계량, u = 1.5 / ρ):
//   시간 N = (1−u)/(1+u) → 지평선(ρ = 1.5)에서 0,  공간 밀도 S = (1+u)² → 지평선에서 4.
// 가까이 갈수록 주인공은 작아지고(길이 멀어지고) 자기 시계가 느려져 바깥세상이 빨리 흐른다.
//  - 지평선 바로 앞(ρ = 2, N ≈ 0.14)의 사과는 신선도가 2.5초뿐이지만, 거기서는 시간이 느려 멀리서 보면 아주 천천히 썩는다.
//  - 멀리(N = 1) 있는 씨앗은 45초가 지나야 자란다. 멀리서 기다리면 그 전에 사과가 썩는다.
//    사과를 먹고 그 깊은 곳에 머물면 바깥세상이 7배로 흘러 씨앗이 금방 자란다.
//  - 씨앗이 사과가 되면 그 사과도 7배로 썩으니 곧바로 올라와야 한다. 머뭇거리면 올라오는 동안 썩는다.
//  - 몸은 주인공 자신의 시간으로 분해되므로, 사과를 먹고 바로 나와 씨앗 옆(N = 1)에서 30초 넘게 기다리면 굶는다.
//    깊은 곳에서는 자기 시간으로 6초만 기다리면 된다.
const L15_ROW = room(32);
const L15_HOLE_ROW = '#' + '.'.repeat(19) + '  ' + '.'.repeat(9) + '#';
const L15: Level = {
  id: 15,
  name: '블랙홀',
  map: [wall(32), ...Array.from({ length: 8 }, () => L15_ROW), L15_HOLE_ROW, L15_HOLE_ROW, ...Array.from({ length: 8 }, () => L15_ROW), wall(32)],
  time: [],
  space: [],
  holes: [{ pos: [21, 10], horizon: 1.5, inner: 6, outer: 12 }],
  // 분해: 정답에서 먹지 않고 버티는 가장 긴 구간(10.5초)의 약 1.4배
  hunger: { time: 15 },
  entities: [
    { type: 'player', x: 2.5, y: 10 },
    { type: 'apple', x: 19, y: 10, R: 2.5 },
    { type: 'seed', x: 3.5, y: 4.5, G: 45, R: 14 },
  ],
};

// =====================================================================
// 레벨 16~17: 대시 (Shift). 몸을 25% 떼어 내는 대신 0.6초 동안 빨라진다(처음 4배 → 원래 속도).
// =====================================================================

// ---------------- 16: 대시 ----------------
// 사과까지 걸어서 3.46초인데 신선도는 3초다. 걷기만 하면 닿기 직전에 썩는다.
// 대시 한 번에 0.6초쯤 벌 수 있다. 두 번 쓰면 넉넉하고, 그만큼 몸이 줄어든 채로 도착한다.
const L16: Level = {
  id: 16,
  name: '대시',
  map: [wall(23), room(23), room(23), room(23), room(23), room(23), wall(23)],
  time: [],
  space: [],
  dash: true,
  entities: [
    { type: 'player', x: 2.5, y: 3.5 },
    { type: 'apple', x: 20.5, y: 3.5, R: 3 },
  ],
};

// ---------------- 17: 마지막 한 입 ----------------
// 몸은 5초면 다 분해되는데(걸어서 25타일), 사과는 28.3타일 밖에 있다. 걷기만 하면 3타일 앞에서 굶는다.
// 대시는 몸을 25%(1.25초어치 = 6.25타일) 떼어 내고 3타일을 벌어 줄 뿐이라, 일찍 쓰면 오히려 덜 간다.
// 하지만 대시가 유지되는 0.6초 동안은 몸이 다해도 죽지 않는다. 몸이 거의 다했을 때(12% 아래) 대시하면
// 잃을 것은 없고 0.6초 동안 6타일을 더 가서, 그 유예 안에 사과를 먹고 살아난다.
const L17: Level = {
  id: 17,
  name: '마지막 한 입',
  map: [wall(34), room(34), room(34), room(34), room(34), room(34), wall(34)],
  time: [],
  space: [],
  hunger: { time: 5 },
  dash: true,
  entities: [
    { type: 'player', x: 2.5, y: 3.5 },
    { type: 'apple', x: 31.5, y: 3.5, R: 60 },
  ],
};

export const LEVELS: Level[] = [L1, L2, L3, L4, L5, L6, L7, L8, L9, L10, L11, L12, L13, L14, L15, L16, L17];
