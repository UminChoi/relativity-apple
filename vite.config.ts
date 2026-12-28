import { defineConfig } from 'vite';

// GitHub Pages 하위 경로(/relativity-apple/)에서도 동작하도록 상대 경로로 빌드한다.
export default defineConfig({ base: './' });
