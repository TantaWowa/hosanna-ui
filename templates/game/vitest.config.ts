import { defineConfig } from 'vitest/config';
import { hosannaInjectPlugin } from '@tantawowa/hosanna-tools/vite';

export default defineConfig({
  plugins: [hosannaInjectPlugin()],
  test: { include: ['src/app/**/*.test.ts'], environment: 'node' },
});
