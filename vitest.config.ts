// 테스트 설정. 무거운 테스트(모든 레벨의 카메라·격자 검사)는 여러 파일이 함께 돌 때 5초를 넘기도 한다:
// 틀려서가 아니라 느려서 실패하지 않도록 시간 한도를 넉넉히 준다.
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { testTimeout: 30000 } });
