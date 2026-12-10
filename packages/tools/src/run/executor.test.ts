import { describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('run plan executor', () => {
  it('maps browser plans to the existing web run executor', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const runHosanna = vi.fn(async () => ({
      status: 'started' as const,
      platform: 'browser' as const,
      target: 'web' as const,
      appName: 'fixture-app',
      url: 'http://localhost:5173/?device=rokufhd',
    }));
    const writeBuildConfig = vi.fn();
    const plan = createRunPlan({
      cwd: '/project',
      argv: ['web', 'dev', 'browser'],
      flags: { appName: 'fixture-app', nonInteractive: true },
      env: {},
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    await executeRunPlan(plan, { runHosanna, writeBuildConfig });

    expect(writeBuildConfig).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      env: 'dev',
      platform: 'web',
      out: 'assets/meta/build-config.json',
    }));
    expect(runHosanna).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      platform: 'browser',
      target: 'web',
      appName: 'fixture-app',
      vitePort: 5173,
      nonInteractive: true,
    }));
  });

  it('passes in-memory BuildConfig overlays to the resolver without storing them in the run plan', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const writeBuildConfig = vi.fn();
    const overlays = [{
      name: 'client3-artifact-builder',
      config: { services: { token: 'secret-value' } },
    }];
    const plan = createRunPlan({
      cwd: '/project',
      argv: ['web', 'prod', 'emulator'],
      flags: { buildOnly: true, nonInteractive: true },
      env: {},
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    await executeRunPlan(plan, { writeBuildConfig, buildConfigOverlays: overlays });

    expect(JSON.stringify(plan)).not.toContain('secret-value');
    expect(writeBuildConfig).toHaveBeenCalledWith(expect.objectContaining({ overlays }));
  });

  it('executes Roku build actions before deploying through the lower-level device runner', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const calls: string[] = [];
    const runHosanna = vi.fn(async () => {
      calls.push('runHosanna');
      return {
        status: 'started' as const,
        platform: 'roku' as const,
        target: 'device' as const,
        appName: 'fixture-app',
      };
    });
    const writeBuildConfig = vi.fn(() => calls.push('build-config'));
    const runCommand = vi.fn(async (command: string, args: string[]) => calls.push([command, ...args].join(' ')));
    const cleanRuntime = vi.fn(() => calls.push('clean-runtime'));
    const cleanHsconfigGeneratedOutputs = vi.fn(() => calls.push('clean-hsconfig-output'));
    const stageBuildConfigRuntime = vi.fn(() => calls.push('stage-build-config-runtime'));
    const plan = createRunPlan({
      cwd: '/project',
      argv: ['roku', 'dev', 'device'],
      flags: { sourceRoot: 'platforms/roku/src', nonInteractive: true },
      env: { ROKU_IP: '192.0.2.50' },
      loadConfig: () => ({ schemaVersion: 1, defaults: { vitePort: 5190 } }),
    });

    await executeRunPlan(plan, {
      runHosanna,
      writeBuildConfig,
      runCommand,
      cleanRuntime,
      cleanHsconfigGeneratedOutputs,
      stageBuildConfigRuntime,
    });

    expect(calls).toEqual([
      'clean-runtime',
      'build-config',
      'hst compiler:install',
      'clean-hsconfig-output',
      'bin/hsc --project platforms/hsconfig-roku.dev.json',
      'stage-build-config-runtime',
      'runHosanna',
    ]);
    expect(cleanRuntime).toHaveBeenCalledWith({
      cwd: '/project',
      paths: [
        'platforms/roku/src/assets/meta/*flags*.json',
      ],
    });
    expect(stageBuildConfigRuntime).toHaveBeenCalledWith({
      cwd: '/project',
      source: 'assets/meta/build-config.json',
      destination: 'platforms/roku/src/assets/meta/build-config.json',
    });
    expect(writeBuildConfig).toHaveBeenCalledWith(expect.objectContaining({
      processEnv: expect.objectContaining({
        HS_ASSET_SERVER_PORT: '5190',
      }),
    }));
    expect(runHosanna).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      platform: 'roku',
      target: 'device',
      device: '192.0.2.50',
      sourceRoot: 'platforms/roku/src',
      vitePort: 5190,
      noBuild: true,
      nonInteractive: true,
    }));
  });

  it('executes an isolated Roku build entirely beneath the planned output root', async () => {
    const { createBuildPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const cleanOutputRoot = vi.fn();
    const writeBuildConfig = vi.fn();
    const cleanHsconfigGeneratedOutputs = vi.fn();
    const runCommand = vi.fn(async () => undefined);
    const stageRokuShell = vi.fn();
    const stageBuildConfigRuntime = vi.fn();
    const plan = createBuildPlan({
      cwd: '/project',
      argv: ['roku', 'prod', 'device'],
      flags: {
        appName: 'fixture-app',
        outputRoot: '.hosanna-tools/build/parallel/roku-prod',
        nonInteractive: true,
      },
      env: {},
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    const result = await executeRunPlan(plan, {
      cleanOutputRoot,
      writeBuildConfig,
      cleanHsconfigGeneratedOutputs,
      runCommand,
      stageRokuShell,
      stageBuildConfigRuntime,
    });

    expect(cleanOutputRoot).toHaveBeenCalledWith({
      cwd: '/project',
      path: '.hosanna-tools/build/parallel/roku-prod',
    });
    expect(writeBuildConfig).toHaveBeenCalledWith(expect.objectContaining({
      out: '.hosanna-tools/build/parallel/roku-prod/build-config/assets/meta/build-config.json',
    }));
    expect(cleanHsconfigGeneratedOutputs).toHaveBeenCalledWith(expect.objectContaining({
      outDir: '.hosanna-tools/build/parallel/roku-prod/roku/src/components',
    }));
    expect(runCommand).toHaveBeenCalledWith('bin/hsc', [
      '--project', 'platforms/hsconfig-roku.prod.json',
      '--outDir', '.hosanna-tools/build/parallel/roku-prod/roku/src/components',
    ], expect.objectContaining({ cwd: '/project' }));
    expect(stageRokuShell).toHaveBeenCalledWith({
      cwd: '/project',
      source: 'platforms/roku/src',
      destination: '.hosanna-tools/build/parallel/roku-prod/roku/src',
    });
    expect(stageBuildConfigRuntime).toHaveBeenCalledWith({
      cwd: '/project',
      source: '.hosanna-tools/build/parallel/roku-prod/build-config/assets/meta/build-config.json',
      destination: '.hosanna-tools/build/parallel/roku-prod/roku/src/assets/meta/build-config.json',
    });
    expect(result.artifactPath).toBe('.hosanna-tools/build/parallel/roku-prod/roku/src');
  });

  it('stages and bundles an isolated browser build beneath the planned output root', async () => {
    const { createBuildPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const stageWebAssets = vi.fn();
    const bundleWebApp = vi.fn(async () => undefined);
    const plan = createBuildPlan({
      cwd: '/project',
      argv: ['web', 'dev', 'browser'],
      flags: {
        appName: 'fixture-app',
        outputRoot: '.hosanna-tools/build/parallel/web',
        nonInteractive: true,
      },
      env: {},
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    const result = await executeRunPlan(plan, {
      env: {},
      cleanOutputRoot: vi.fn(),
      stageWebAssets,
      writeBuildConfig: vi.fn(),
      bundleWebApp,
    });

    expect(stageWebAssets).toHaveBeenCalledWith({
      cwd: '/project',
      source: 'assets',
      destination: '.hosanna-tools/build/parallel/web/web-input/assets',
    });
    expect(bundleWebApp).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      assetsRoot: '.hosanna-tools/build/parallel/web/web-input/assets',
      outDir: '.hosanna-tools/build/parallel/web/web-dist',
      cacheDir: '.hosanna-tools/build/parallel/web/vite-cache',
      env: expect.objectContaining({
        HOSANNA_BUILD_ASSETS_ROOT: '/project/.hosanna-tools/build/parallel/web/web-input/assets',
        HOSANNA_BUILD_CACHE_DIR: '/project/.hosanna-tools/build/parallel/web/vite-cache',
      }),
    }));
    expect(result.artifactPath).toBe('.hosanna-tools/build/parallel/web/web-dist');
  });

  it('forwards Roku deploy timeout to the run controller', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const runHosanna = vi.fn(async () => ({
      status: 'started' as const,
      platform: 'roku' as const,
      target: 'device' as const,
      appName: 'fixture-app',
    }));
    const plan = createRunPlan({
      cwd: '/project',
      argv: ['roku', 'dev', 'device'],
      flags: {
        sourceRoot: 'platforms/roku/src',
        deployTimeoutMs: 120_000,
        nonInteractive: true,
      },
      env: { ROKU_IP: '192.0.2.50' },
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    await executeRunPlan(plan, {
      runHosanna,
      writeBuildConfig: vi.fn(),
      runCommand: vi.fn(),
      cleanHsconfigGeneratedOutputs: vi.fn(),
      stageBuildConfigRuntime: vi.fn(),
    });

    expect(runHosanna).toHaveBeenCalledWith(expect.objectContaining({
      platform: 'roku',
      target: 'device',
      deployTimeoutMs: 120_000,
    }));
  });

  it('does not stage Roku runtime build config when HSC fails', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const stageBuildConfigRuntime = vi.fn();
    const runCommand = vi.fn(async (command: string) => {
      if (command === 'bin/hsc') {
        throw new Error('hsc failed');
      }
    });
    const plan = createRunPlan({
      cwd: '/project',
      argv: ['roku', 'dev', 'device'],
      flags: { sourceRoot: 'platforms/roku/src', nonInteractive: true },
      env: { ROKU_IP: '192.0.2.50' },
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    await expect(executeRunPlan(plan, {
      runHosanna: vi.fn(),
      writeBuildConfig: vi.fn(),
      runCommand,
      cleanRuntime: vi.fn(),
      cleanHsconfigGeneratedOutputs: vi.fn(),
      stageBuildConfigRuntime,
    })).rejects.toThrow('hsc failed');

    expect(stageBuildConfigRuntime).not.toHaveBeenCalled();
  });

  it('does not call the run controller for non-native build-only plans', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const runHosanna = vi.fn();
    const writeBuildConfig = vi.fn();
    const runCommand = vi.fn(async () => undefined);
    const plan = createRunPlan({
      cwd: '/project',
      argv: ['roku', 'dev', 'device'],
      flags: { buildOnly: true, nonInteractive: true },
      env: {},
      loadConfig: () => ({ schemaVersion: 1 }),
    });

    const result = await executeRunPlan(plan, {
      runHosanna,
      writeBuildConfig,
      runCommand,
      cleanHsconfigGeneratedOutputs: vi.fn(),
      stageBuildConfigRuntime: vi.fn(),
    });

    expect(runHosanna).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: 'started',
      platform: 'roku',
      target: 'device',
      appName: 'project',
    });
  });

  it('keeps generated and staged Roku build config across repeated cache-hit builds', async () => {
    const { createRunPlan } = await import('./planner');
    const { executeRunPlan } = await import('./executor');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-roku-build-config-'));
    try {
      writeJson(tmpDir, 'package.json', { name: 'fixture-app' });
      writeJson(tmpDir, 'build-config/base.json', {
        services: { baseUrl: 'https://base.example.com' },
      });
      writeJson(tmpDir, 'build-config/dev.roku.json', {
        game: { assetBaseUrl: 'https://cdn.example.com/game-assets' },
      });

      const plan = createRunPlan({
        cwd: tmpDir,
        argv: ['roku', 'dev', 'device'],
        flags: { buildOnly: true, sourceRoot: 'platforms/roku/src', nonInteractive: true },
        env: {},
        loadConfig: () => ({ schemaVersion: 1 }),
      });
      const runCommand = vi.fn(async () => undefined);

      const cleanHsconfigGeneratedOutputs = vi.fn();
      await executeRunPlan(plan, { runCommand, cleanHsconfigGeneratedOutputs });

      const sourceBuildConfig = path.join(tmpDir, 'assets/meta/build-config.json');
      const stagedBuildConfig = path.join(tmpDir, 'platforms/roku/src/assets/meta/build-config.json');
      expect(JSON.parse(fs.readFileSync(sourceBuildConfig, 'utf8'))).toMatchObject({
        services: { baseUrl: 'https://base.example.com' },
      });
      expect(JSON.parse(fs.readFileSync(stagedBuildConfig, 'utf8'))).toMatchObject({
        services: { baseUrl: 'https://base.example.com' },
      });

      const past = new Date('2001-01-01T00:00:00.000Z');
      fs.utimesSync(sourceBuildConfig, past, past);
      fs.utimesSync(stagedBuildConfig, past, past);
      const sourceMtime = fs.statSync(sourceBuildConfig).mtimeMs;
      const stagedMtime = fs.statSync(stagedBuildConfig).mtimeMs;

      await executeRunPlan(plan, { runCommand, cleanHsconfigGeneratedOutputs });

      expect(fs.statSync(sourceBuildConfig).mtimeMs).toBe(sourceMtime);
      expect(fs.statSync(stagedBuildConfig).mtimeMs).toBe(stagedMtime);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

function writeJson(cwd: string, relativePath: string, value: unknown): void {
  const filePath = path.join(cwd, relativePath);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
}
