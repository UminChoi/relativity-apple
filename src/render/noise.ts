// 절차적 그림에 쓰는 난수와 잡음. 같은 자리에는 언제나 같은 값이다.
export const hash = (x: number, y: number, k: number): number => {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 2147483647)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);

/** 부드러운 잡음 (0~1) */
export function noise2(x: number, y: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const sx = smooth(x - i), sy = smooth(y - j);
  const a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}
/** 두 겹을 더한 잡음 (0~1) */
export const fbm = (x: number, y: number, k: number) => 0.65 * noise2(x, y, k) + 0.35 * noise2(x * 2.3 + 11, y * 2.3 - 7, k + 31);
/** 3차원 잡음 (0~1): 공 표면의 무늬에 쓴다 (경도를 한 바퀴 돌면 이어진다) */
export function noise3(x: number, y: number, z: number, k: number): number {
  const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z);
  const sx = smooth(x - i), sy = smooth(y - j), sz = smooth(z - l);
  const h = (a: number, b: number, c: number) => hash(a + c * 57, b + c * 113, k);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(
    lerp(lerp(h(i, j, l), h(i + 1, j, l), sx), lerp(h(i, j + 1, l), h(i + 1, j + 1, l), sx), sy),
    lerp(lerp(h(i, j, l + 1), h(i + 1, j, l + 1), sx), lerp(h(i, j + 1, l + 1), h(i + 1, j + 1, l + 1), sx), sy),
    sz,
  );
}
