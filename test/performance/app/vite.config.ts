import path from 'node:path';
import { defineConfig } from 'vite';
import { hosannaBuildConfigPlugin, hosannaInjectPlugin, pkgAssetsManifestPlugin, webFileSystemServerPlugin } from '@tantawowa/hosanna-tools/vite';

export default defineConfig({
  plugins: [hosannaInjectPlugin(), hosannaBuildConfigPlugin({ platform: 'web' }), pkgAssetsManifestPlugin(), webFileSystemServerPlugin()],
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@hs-generated-async': path.resolve(__dirname, 'src-generated/async'),
      '@hs-generated': path.resolve(__dirname, 'src-generated/runtime'),
      '@hs-generated-reflection': path.resolve(__dirname, 'src-generated/reflection'),
      '@hs-src': path.resolve(__dirname, 'src'),
      '@hs-platform/PlatformAppInitializer': path.resolve(__dirname, 'src/hosanna-ui/targets/web/app/AppInitializer.web.ts'),
      '@hs-platform/PlatformTaskAppInitializer': path.resolve(__dirname, 'src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
      '@hs-platform/PlatformSGVideo': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/sg/WebSGVideo.ts'),
      '@hs-platform/PlatformVideoSlot': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/sg/WebVideoSlot.ts'),
      '@hs-platform/PlatformRoAudioGuide': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/brs/WebRoAudioGuide.ts'),
      '@hs-platform/PlatformRoDeviceInfo': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts'),
      '@hs-platform/PlatformWebVideoRuntime': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/lib/video/WebVideoRuntime.browser.ts'),
    },
  },
  server: { host: '0.0.0.0', strictPort: true },
  define: {
    'process.env.SRC_PATH': JSON.stringify(path.resolve(__dirname, 'src')),
    'process.env.ABS_PROJECT_PATH': JSON.stringify(__dirname),
    IS_WEB: true,
    IS_PRODUCTION: true,
    IS_QA: false,
    __DEV__: false,
    __PROD__: true,
    __WEB__: true,
    __ROKU__: false,
    __TELEMETRY__: false,
    __ROKU_RENDER_LOOP_EVENT__: false,
    __ROKU_RENDER_LOOP_MAIN_THREAD__: false,
    __PERF_TRACE_CV__: false,
    __PERF_LOG_CV__: false,
    __REMOTE_DEBUG_CV_RECORDING__: false,
    __REMOTE_DEBUG_SCREEN_RECORDING__: false,
    __REMOTE_LOGGING__: false,
    __SCROLL_JANK_TELEMETRY__: false,
  },
});
