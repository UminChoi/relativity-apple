// 시간 색조 색. log2(T / T주인공) → 색. 화면과 테스트가 같은 함수를 쓴다.

export const WARM: [number, number, number] = [255, 132, 32];
export const COOL: [number, number, number] = [40, 120, 255];

/** 색조의 진하기(0~1). 비율 1(l = 0)이면 0이고, 1에서 멀수록 커진다. */
export function tintAlpha(l: number): number {
  return 0.62 * Math.tanh(Math.abs(l) * 0.85);
}

/** log2(T/T주인공) → 색조 RGBA(0~255). 0이면 완전 투명(평범한 색), 멀수록 진하다. */
export function tintColor(l: number): [number, number, number, number] {
  const c = l >= 0 ? WARM : COOL;
  return [c[0], c[1], c[2], tintAlpha(l) * 255];
}
