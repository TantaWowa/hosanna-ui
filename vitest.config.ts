import { defineConfig } from 'vitest/config';
import { resolve } from 'path';
import { hosannaInjectPlugin } from '@tantawowa/hosanna-tools/vite';

export default defineConfig({
  plugins: [hosannaInjectPlugin()],
  /** Match vite.config.ts `define` for code that uses `__REMOTE_LOGGING__` (e.g. remote-debug-*). Vitest uses this file, not vite.config.ts, when present. */
  define: {
    '__REMOTE_LOGGING__': false,
    '__TELEMETRY__': true,
    '__SCROLL_JANK_TELEMETRY__': false
  },
  test: {
    environment: 'jsdom',
    globalSetup: [resolve(__dirname, 'scripts/vitest-global-setup.ts')],
    setupFiles: [resolve(__dirname, 'setupTests.ts')],
    include: [
      '**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
      'src/hosanna-bridge-targets/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'
    ],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/worktrees/**', // Exclude worktree directories from test runs
      '**/.hosanna-tools/**', // Exclude materialized deterministic validation hosts
      'hosanna-ui/**', // Untracked nested copy; stale sources break import resolution
      'rigs/**', // Standalone app owns its own unit suite
      'packages/**', // Monorepo packages retain their own test runtimes
      'extensions/**', // Extensions retain their own test runtimes
      'website/**', // Docusaurus owns its source verification and build checks
      'templates/**', // Instantiated starters own their dependencies and test runtimes
      'artifacts/**', // Built package previews are not framework tests
      'test/rigs/**', // Disposable app automation owns its own suite
    ],
  },
  resolve: {
    alias: {
      '@hs-platform/PlatformAppInitializer': resolve(__dirname, './src/hosanna-ui/targets/web/app/AppInitializer.web.ts'),
      '@hs-platform/PlatformTaskAppInitializer': resolve(__dirname, './src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
      '@hs-platform/PlatformSGVideo': resolve(__dirname, './src/hosanna-bridge-targets/web/sg/WebSGVideo.ts'),
      '@hs-platform/PlatformVideoSlot': resolve(__dirname, './src/hosanna-bridge-targets/web/sg/WebVideoSlot.ts'),
      '@hs-platform/PlatformRoAudioGuide': resolve(__dirname, './src/hosanna-bridge-targets/web/brs/WebRoAudioGuide.ts'),
      '@hs-platform/PlatformRoDeviceInfo': resolve(__dirname, './src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts'),
      '@hs-platform/PlatformWebVideoRuntime': resolve(__dirname, './src/hosanna-bridge-targets/web/lib/video/WebVideoRuntime.browser.ts'),
      '@hs-generated-async': resolve(__dirname, './src-generated/async'),
      '@hs-generated': resolve(__dirname, './src-generated/runtime'),
      '@hs-generated-reflection': resolve(__dirname, './src-generated/reflection'),
      '@hs-src': resolve(__dirname, './src'),
    },
  },
});
