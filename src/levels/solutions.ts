// 자동 생성 파일 (npm run gen). 레벨별 정답/오답 입력열. 형식은 replay.ts 참고.

/** 레벨 번호 → 정답 입력열 */
export const SOLUTIONS: Record<number, string> = {
  1: 'R104',
  2: 'UR45 R8 UR1 R29 UR1 R7 UR1 R4 UR1 R3 UR1 R3 UR1 R2 UR1 R2 UR1 R2 UR1 R1 UR1 R1 UR1 R2 UR1 R1 UR1 R1 UR1 R2 UR1 R1 UR1 R1 UR1 R1 UR1 R2 UR1 R1 UR1 R2 UR1 R1 UR1 R2 UR1 R2 UR1 R2 UR1 R1 DR38',
  3: 'R49 R!1 R48 UR42 R63',
  4: 'UR93 R3 UR1 R19 UR1 R9 UR1 R6 UR1 R6 UR1 R4 UR1 R5 UR1 R5 UR1 R5 UR1 R5 UR1 R7 UR1 R6 DR90 R5 DR1 R10',
  5: 'R72 U!1 U35 UR7 U24 DR9 R3 UR1 R1 UR3 R1 UR3 R1 UR3 R1 UR3 R1 UR2 R1 UR2 R1 UR1 R1 UR2 R1 UR1 R1 UR1 R1 UR1 R2 UR1 R1 UR1 R2 UR1 R2 UR1 R2 UR1 R4 UR1 R6 UR1 R18 DR41 R1 DR1 R44',
  6: 'R87 R!1 R40 L70 U36 R!1 R132 UR4 R6 UR1 R73',
  7: 'UR93 U12 R42 UR1 R9 UR1 R5 UR1 R4 UR1 R4 UR1 R4 UR1 R4 UR1 R5 UR1 R10 UR1 R27 DR94 D11 UL92 U3 UL1 U8 L6 UL1 L41 UL1 L6 UL1 L5 UL1 L4 UL1 L3 UL1 L4 UL1 L5 UL1 L6 UL1 L34 DL51 D41 R47',
  8: 'UR25 R41 UR1 R14 UR1 R3 DR!1 W40 U4 UL1 R1 UR1 R1 UR1 R1 UR1 R1 UR1 R1 UR1 R1 UR1 R1 UR1 R2 UR1 R2 UR1 R3 UR1 R3 UR1 R5 UR1 R9 UR1 R85',
};

/** 의도된 틀린 경로 입력열 (실패해야 함) */
export const WRONG_PATHS: { level: number; name: string; inputs: string }[] = [
  { level: 2, name: '똑바로 감', inputs: 'R267' },
  { level: 2, name: '기다림', inputs: 'W311' },
  { level: 3, name: '걷기만 함', inputs: 'R647' },
  { level: 3, name: '균열을 돌아가려 함', inputs: 'UR67 U6 UR1 U41 R545' },
  { level: 4, name: '사이로 걸어감', inputs: 'R232' },
  { level: 4, name: '사이로 대시 두 번', inputs: 'R50 UR1 R6 UR1 R3 UR1 R3 UR1 R1 UR1 R2 UR2 R1 UR1 R1 UR3 R1 UR1 U1 UL14 L1 R!1 R40 R!1 R36' },
  { level: 5, name: '먹고 걸어 나오려 함', inputs: 'R72 UL201' },
  { level: 5, name: '별 쪽으로 대시', inputs: 'R72 R!1 R198' },
  { level: 5, name: '바깥 사과 먼저', inputs: 'UR50 R5 UR1 R25 UL1 R5 UR1 R3 UR1 R2 UR1 R2 UR1 R1 UR1 R2 UR1 R1 UR1 R1 UR2 R1 UR1 R1 UR1 R1 UR2 R1 UR1 R1 UR2 R1 UR1 R1 UR1 R1 UR1 R1 UR2 R1 UR1 R1 UR1 R1 UR1 R2 UR1 R1 UR1 R1 UR1 R2 UR1 R2 UR1 R3 UR1 R4 UR1 R4 DR49 R15' },
  { level: 6, name: '별을 두고 틈으로 곧장', inputs: 'UR44 R5 UR1 R5 DR17 R9 UR1 R3 UR1 R2 UR1 R1 UR1 R2 UR1 R1 UR1 R1 UR1 R1 UR2 R1 UR1 R1 UR2 R1 UR2 R1 UR2 R1 UR3 R1 UR3 R1 UR4 R1 UR4 R1 UR4 R1 UR3 R1 UR4 R1 UR3 R1 UR3 R1 UR2 R1 UR2 R1 UR2 R1 UR2 R1 UR2 R1 UR2 R1 UR1 R1 UR2 R1 UR1 R1 UR1 R1 U1 R1 U1 R!1 R1113' },
  { level: 6, name: '멀리서 한 번만 밀고 틈으로', inputs: 'R75 R!1 R40 UL181 R837' },
  { level: 7, name: '안쪽 사과 먼저', inputs: 'R83' },
  { level: 7, name: '안쪽 사과를 먹고 대시로 탈출하려 함', inputs: 'R78 L!1 L7' },
  { level: 7, name: '바깥 사과를 먹고 오른쪽에서 뛰어듦', inputs: 'UR93 U12 R42 UR1 R9 UR1 R5 UR1 R4 UR1 R4 UR1 R4 UR1 R4 UR1 R5 UR1 R10 UR1 R27 DR94 D11 L83' },
  { level: 8, name: '레벨 3 처럼 앞으로 밂', inputs: 'R71 R!1 R60 R!1 R569' },
  { level: 8, name: '걷기만 함', inputs: 'R703' },
  { level: 8, name: '민 별을 따라 내려감', inputs: 'UR25 R41 UR1 R14 UR1 R3 DR!1 DR85' },
];
