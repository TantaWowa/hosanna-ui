import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bundleWebApp } from './web-build';

describe('isolated web build', () => {
  let cwd: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-web-build-'));
    fs.mkdirSync(path.join(cwd, '.hosanna-tools/build/web/web-input/assets'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'vite.config.ts'), 'export default {}');
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('invokes app-local Vite with explicit input and output boundaries', async () => {
    const runCommand = vi.fn(async () => undefined);

    await bundleWebApp({
      cwd,
      env: { HOSANNA_BUILD_ENV: 'dev' },
      assetsRoot: '.hosanna-tools/build/web/web-input/assets',
      outDir: '.hosanna-tools/build/web/web-dist',
      cacheDir: '.hosanna-tools/build/web/vite-cache',
      runCommand,
      resolveViteExecutable: () => '/project/node_modules/vite/bin/vite.js',
    });

    expect(runCommand).toHaveBeenCalledWith(process.execPath, [
      '/project/node_modules/vite/bin/vite.js',
      'build',
      '--config', 'vite.config.ts',
      '--outDir', '.hosanna-tools/build/web/web-dist',
      '--emptyOutDir',
    ], {
      cwd,
      env: {
        HOSANNA_BUILD_ENV: 'dev',
        HOSANNA_BUILD_ASSETS_ROOT: path.join(cwd, '.hosanna-tools/build/web/web-input/assets'),
        HOSANNA_BUILD_CACHE_DIR: path.join(cwd, '.hosanna-tools/build/web/vite-cache'),
      },
    });
  });

  it('rejects an output directory outside the project', async () => {
    await expect(bundleWebApp({
      cwd,
      env: {},
      assetsRoot: '.hosanna-tools/build/web/web-input/assets',
      outDir: '../outside',
      cacheDir: '.hosanna-tools/build/web/vite-cache',
      runCommand: vi.fn(),
      resolveViteExecutable: () => '/vite.js',
    })).rejects.toThrow('must be inside the project root');
  });
});
