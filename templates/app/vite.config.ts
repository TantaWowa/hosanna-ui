import path from 'node:path';
import { defineConfig } from 'vite';
import { hosannaBuildConfigPlugin, hosannaBuildConfigHotReloadPlugin, hosannaInjectPlugin, pkgAssetsManifestPlugin, webFileSystemServerPlugin } from '@tantawowa/hosanna-tools/vite';

export default defineConfig(({ mode }) => {
  const production = (process.env.HOSANNA_BUILD_ENV ?? mode) === 'prod' || mode === 'production';
  return {
    plugins: [hosannaInjectPlugin(), hosannaBuildConfigPlugin({ platform: 'web' }), hosannaBuildConfigHotReloadPlugin(), pkgAssetsManifestPlugin(), webFileSystemServerPlugin()],
    resolve: {
      preserveSymlinks: true,
      alias: {
        '@hs-src': path.resolve(__dirname, 'src'),
        '@hs-generated': path.resolve(__dirname, 'src-generated/runtime'),
        '@hs-generated-async': path.resolve(__dirname, 'src-generated/async'),
        '@hs-generated-reflection': path.resolve(__dirname, 'src-generated/reflection'),
        '@hs-platform/PlatformAppInitializer': path.resolve(__dirname, 'src/hosanna-ui/targets/browser/app/AppInitializer.browser.ts'),
        '@hs-platform/PlatformTaskAppInitializer': path.resolve(__dirname, 'src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
        '@hs-platform/PlatformSGVideo': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/sg/WebSGVideo.ts'),
        '@hs-platform/PlatformVideoSlot': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/sg/WebVideoSlot.ts'),
        '@hs-platform/PlatformRoAudioGuide': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/brs/WebRoAudioGuide.ts'),
        '@hs-platform/PlatformRoDeviceInfo': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts'),
        '@hs-platform/PlatformWebVideoRuntime': path.resolve(__dirname, 'src/hosanna-bridge-targets/web/lib/video/WebVideoRuntime.browser.ts')
      },
    },
    server: { host: '127.0.0.1', port: Number(process.env.HS_VITE_PORT ?? 5170), strictPort: true },
    // BaseView matches generated view names against constructor.name during reconciliation.
    esbuild: { keepNames: true },
    build: { outDir: 'dist', sourcemap: true },
    define: {
      'process.env.SRC_PATH': JSON.stringify(path.resolve(__dirname, 'src')),
      'process.env.ABS_PROJECT_PATH': JSON.stringify(__dirname),
      IS_WEB: true,
      IS_PRODUCTION: production,
      IS_QA: false,
      __DEV__: !production,
      __PROD__: production,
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
  };
});
