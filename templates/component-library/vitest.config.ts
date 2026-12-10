import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
import { hosannaInjectPlugin } from '@tantawowa/hosanna-tools/vite';

export default defineConfig({
  plugins: [hosannaInjectPlugin()],
  esbuild: { tsconfigRaw: { compilerOptions: { experimentalDecorators: true, useDefineForClassFields: false } } },
  define: {
    "__WEB__": true,
    "__ROKU__": false,
    "__DEV__": true,
    "__PROD__": false,
    "__REMOTE_LOGGING__": false,
    "__REMOTE_DEBUG_CV_RECORDING__": false,
    "__REMOTE_DEBUG_SCREEN_RECORDING__": false,
    "__SCROLL_JANK_TELEMETRY__": false,
    "__TELEMETRY__": false,
    "__PERF_TRACE_CV__": false,
    "__PERF_LOG_CV__": false,
    "__ROKU_RENDER_LOOP_EVENT__": false,
    "__ROKU_RENDER_LOOP_MAIN_THREAD__": false
},
  test: { include: ['src/library/**/*.test.ts'], environment: 'jsdom' },
  resolve: { alias: {
    '@hs-src': resolve(__dirname, './src'),
    '@hs-generated': resolve(__dirname, './src-generated/runtime'),
    '@hs-generated-async': resolve(__dirname, './src-generated/async'),
    '@hs-generated-reflection': resolve(__dirname, './src-generated/reflection'),
    '@hs-platform/PlatformAppInitializer': resolve(__dirname, './src/hosanna-ui/targets/browser/app/AppInitializer.browser.ts'),
    '@hs-platform/PlatformTaskAppInitializer': resolve(__dirname, './src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
    '@hs-platform/PlatformSGVideo': resolve(__dirname, './src/hosanna-bridge-targets/web/sg/WebSGVideo.ts'),
    '@hs-platform/PlatformVideoSlot': resolve(__dirname, './src/hosanna-bridge-targets/web/sg/WebVideoSlot.ts'),
    '@hs-platform/PlatformRoAudioGuide': resolve(__dirname, './src/hosanna-bridge-targets/web/brs/WebRoAudioGuide.ts'),
    '@hs-platform/PlatformRoDeviceInfo': resolve(__dirname, './src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts'),
    '@hs-platform/PlatformWebVideoRuntime': resolve(__dirname, './src/hosanna-bridge-targets/web/lib/video/WebVideoRuntime.browser.ts'),
  } },
});
