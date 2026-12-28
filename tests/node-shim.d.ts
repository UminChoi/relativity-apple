// @types/node 를 설치하지 않고 구조 테스트에서 파일을 읽기 위한 최소 선언.
declare module 'node:fs' {
  export function readdirSync(path: URL | string): string[];
  export function readFileSync(path: URL | string, encoding: 'utf8'): string;
}
