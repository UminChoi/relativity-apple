// 자동 생성 파일 (npm run gen). 레벨별 정답/오답 입력열. 형식은 replay.ts 참고.

/** 레벨 번호 → 정답 입력열 */
export const SOLUTIONS: Record<number, string> = {
  1: 'R100',
  2: 'D54 R492 U46',
  3: 'UR68 R300 DR57',
  4: 'L67 R139 W483 R64',
  5: 'R13 W77 R23 DR68 R264 UR68 R23 DR24 D31 W30 R34',
  6: 'DR87 R104 UR91 R20',
  7: 'R82 UR2 U10 R32 DR4 D8 W30 R17',
  8: 'UR17 R12 D7 W724 U2 DR10 R173 D36 DL17 L160',
  9: 'R137 L213',
  10: 'UR8 U6 R15 D12 R469',
  11: 'R50 DL34 L91 UR17 R177',
  12: 'DR59 R181 UR57 R4',
  13: 'UR1 R45 UR1 R2 UR381 DR13 R66 UR1 R27',
  14: 'DR44 R59 UR99 U3 W30 DR7 R32 DR1 R17 L49 UL8 L1 W30 DL96 D8 L57 UL43 L10',
  15: 'R260 W341 UL162 L114',
};

/** 의도된 틀린 경로 입력열 (실패해야 함) */
export const WRONG_PATHS: { level: number; name: string; inputs: string }[] = [
  { level: 2, name: '직선 통로', inputs: 'R445' },
  { level: 2, name: '얕은 우회(y=3.5)', inputs: 'D24 R492 U11' },
  { level: 3, name: '가운데 직선', inputs: 'R340' },
  { level: 3, name: '가운데 옆줄(y=4.5)', inputs: 'UR17 R348' },
  { level: 4, name: '씨앗부터 기다림', inputs: 'R72 W55' },
  { level: 5, name: '위쪽 직선', inputs: 'R13 W77 R372 W408' },
  { level: 6, name: '틈으로 가지 않음', inputs: 'R117 W364' },
  { level: 7, name: '상자를 밀지 않음', inputs: 'UR27 R98 DR7 D14 R50 W1605' },
  { level: 8, name: '되돌리지 않고 출발', inputs: 'UR17 R12 D7 W724 DR7 R94' },
  { level: 8, name: '켜 둔 채 씨앗 옆으로', inputs: 'UR17 R12 DR17 R168 D36 DL17 L48' },
  { level: 9, name: '가까운 사과부터', inputs: 'L77 R116' },
  { level: 10, name: '상자 없이 달림', inputs: 'R457' },
  { level: 10, name: '발판을 직접 밟고 달림', inputs: 'UR17 R18 W40 DR17 R365' },
  { level: 11, name: '상자 없이 왼쪽 사과부터', inputs: 'D12 DL17 L53 UR17 R134 W307' },
  { level: 11, name: '문 너머 사과부터', inputs: 'D12 R125 L86 DL17 L31' },
  { level: 11, name: '상자를 끼우고 문 너머 사과부터', inputs: 'R50 DL1 D11 R76 L83 DL17 L33' },
  { level: 12, name: '가운데 직선', inputs: 'R385' },
  { level: 12, name: '위쪽 길(시간은 빠르지만 밀도가 높음)', inputs: 'UR59 R638' },
  { level: 13, name: '복도 가운데로', inputs: 'DR4 R203' },
  { level: 13, name: '벽에 붙지 않고 위쪽으로', inputs: 'UR1 R45 UR1 R160' },
  { level: 14, name: '씨앗부터 기다림', inputs: 'W481 L12 DR47' },
  { level: 14, name: '돌아올 때 토글을 다시 밟지 않음', inputs: 'DR44 R59 UR99 U3 W30 DR7 R32 DR1 R17 L49 DL14 L10 DL35 UL14 L31 W396' },
  { level: 15, name: '멀리서 씨앗을 기다림', inputs: 'UR32 U43 W976' },
  { level: 15, name: '싹이 튼 뒤에도 깊은 곳에 머묾', inputs: 'R260 W461 UL8' },
];
