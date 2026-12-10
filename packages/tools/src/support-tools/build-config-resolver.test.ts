import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('build-config-resolver', () => {
  const cwd = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    vi.restoreAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-config-resolver-'));
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function writeJson(filePath: string, value: unknown): void {
    const fullPath = path.join(tmpDir, filePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, JSON.stringify(value, null, 2), 'utf8');
  }

  function setPastMtime(filePath: string): number {
    const past = new Date('2001-01-01T00:00:00.000Z');
    fs.utimesSync(filePath, past, past);
    return fs.statSync(filePath).mtimeMs;
  }

  it('resolves command args from CLI flags before environment fallbacks', async () => {
    const { resolveBuildConfigCommandArgs } = await import('./build-config-resolver');

    expect(resolveBuildConfigCommandArgs(
      {
        env: 'qa',
        platform: 'web',
        profile: 'alex',
        allowProfileInProd: true,
      },
      {
        HS_ENV: 'dev',
        HS_PLATFORM: 'roku',
        HS_BUILD_PROFILE: 'studio',
      },
    )).toEqual({
      env: 'qa',
      platform: 'web',
      profile: 'alex',
      allowProfileInProd: true,
    });
  });

  it('resolves command args from shell environment variables', async () => {
    const { resolveBuildConfigCommandArgs } = await import('./build-config-resolver');

    expect(resolveBuildConfigCommandArgs(
      {},
      {
        HS_ENV: 'dev',
        HS_PLATFORM: 'roku',
        HS_BUILD_PROFILE: 'studio',
        HS_ALLOW_PROFILE_IN_PROD: 'true',
      },
    )).toEqual({
      env: 'dev',
      platform: 'roku',
      profile: 'studio',
      allowProfileInProd: true,
    });
  });

  it('supports long-form build config environment variable names', async () => {
    const { resolveBuildConfigCommandArgs } = await import('./build-config-resolver');

    expect(resolveBuildConfigCommandArgs(
      {},
      {
        HOSANNA_BUILD_ENV: 'prod',
        HOSANNA_BUILD_PLATFORM: 'web',
      },
    )).toEqual({
      env: 'prod',
      platform: 'web',
      profile: undefined,
      allowProfileInProd: false,
    });
  });

  it('requires env and platform from either flags or environment variables', async () => {
    const { resolveBuildConfigCommandArgs } = await import('./build-config-resolver');

    expect(() => resolveBuildConfigCommandArgs({}, {})).toThrow('Missing build config env');
    expect(() => resolveBuildConfigCommandArgs({ env: 'dev' }, {})).toThrow('Missing build config platform');
  });

  it('merges source files in canonical order and records non-secret source names', async () => {
    writeJson('build-config/base.json', {
      env: 'base',
      services: { baseUrl: 'https://base.example.com', timeoutMs: 1000 },
      remoteDebug: { isEnabled: false, host: 'base-host' },
      list: ['base'],
    });
    writeJson('build-config/dev.json', {
      env: 'dev',
      services: { timeoutMs: 2000 },
      remoteDebug: { isEnabled: true },
      list: ['dev'],
    });
    writeJson('build-config/dev.web.json', {
      services: { webOnly: true },
      remoteDebug: { webAppServerPort: 59151 },
    });
    writeJson('secrets/dev.json', {
      services: { token: 'secret-token' },
    });
    writeJson('build-config/profiles/studio.json', {
      profileName: 'studio',
      remoteDebug: { host: '10.0.0.5' },
    });
    writeJson('secrets/profiles/studio.json', {
      services: { profileToken: 'profile-secret' },
    });

    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      profile: 'studio',
    });

    expect(result.config).toMatchObject({
      build: { stripLogs: false },
      env: 'dev',
      profileName: 'studio',
      services: {
        baseUrl: 'https://base.example.com',
        timeoutMs: 2000,
        webOnly: true,
        token: 'secret-token',
        profileToken: 'profile-secret',
      },
      remoteDebug: {
        isEnabled: true,
        host: '10.0.0.5',
        webAppServerPort: 59151,
      },
      list: ['dev'],
      $buildConfig: {
        env: 'dev',
        platform: 'web',
        profile: 'studio',
        sources: [
          'build-config/base.json',
          'build-config/dev.json',
          'build-config/dev.web.json',
          'secrets/dev.json',
          'build-config/profiles/studio.json',
          'secrets/profiles/studio.json',
        ],
      },
    });
    expect(result.sources.map(source => source.path)).toEqual([
      'build-config/base.json',
      'build-config/dev.json',
      'build-config/dev.web.json',
      'secrets/dev.json',
      'build-config/profiles/studio.json',
      'secrets/profiles/studio.json',
    ]);
    expect(result.sources.filter(source => source.isSecret).map(source => source.path)).toEqual([
      'secrets/dev.json',
      'secrets/profiles/studio.json',
    ]);
  });

  it('applies named production overlays after file and profile inputs without exposing their values', async () => {
    writeJson('build-config/prod.json', {
      appController: { appId: 'file-app' },
      services: { appReleases: { enabled: false }, token: 'file-secret' },
    });
    writeJson('build-config/profiles/release.json', {
      appController: { appId: 'profile-app' },
    });

    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'web',
      profile: 'release',
      allowProfileInProd: true,
      overlays: [{
        name: 'client3-artifact-builder',
        config: {
          appController: { appId: 'client3-kids' },
          client3Sdk: { configId: 'client3Kids' },
          services: {
            appReleases: { enabled: true, baseUrl: 'https://releases.example.com' },
            token: 'overlay-secret',
          },
        },
      }],
    });

    expect(result.config).toMatchObject({
      appController: { appId: 'client3-kids' },
      client3Sdk: { configId: 'client3Kids' },
      services: {
        appReleases: { enabled: true, baseUrl: 'https://releases.example.com' },
        token: 'overlay-secret',
      },
      $buildConfig: {
        overlays: [{
          name: 'client3-artifact-builder',
          sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        }],
      },
    });
    expect(JSON.stringify(result.config.$buildConfig)).not.toContain('overlay-secret');
    expect(JSON.stringify(result.config.$buildConfig)).not.toContain('releases.example.com');
  });

  it('produces the same overlay digest regardless of object key order', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const first = resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'web',
      overlays: [{ name: 'release', config: { z: 1, nested: { b: 2, a: 1 } } }],
    });
    const second = resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'web',
      overlays: [{ name: 'release', config: { nested: { a: 1, b: 2 }, z: 1 } }],
    });

    expect(first.config.$buildConfig).toMatchObject(second.config.$buildConfig as Record<string, unknown>);
  });

  it('rejects unsafe overlay names', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    expect(() => resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'web',
      overlays: [{ name: '../secret', config: {} }],
    })).toThrow('Invalid build config overlay name');
  });

  it('strips logs by default only for prod builds', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');

    expect(resolveBuildConfig({ cwd: tmpDir, env: 'prod', platform: 'web' }).config)
      .toMatchObject({ build: { stripLogs: true } });
    expect(resolveBuildConfig({ cwd: tmpDir, env: 'dev', platform: 'web' }).config)
      .toMatchObject({ build: { stripLogs: false } });
    expect(resolveBuildConfig({ cwd: tmpDir, env: 'debug', platform: 'web' }).config)
      .toMatchObject({ build: { stripLogs: false } });
  });

  it('allows environment and platform overlays to restore prod logs', async () => {
    writeJson('build-config/prod.json', { build: { stripLogs: true } });
    writeJson('build-config/prod.web.json', { build: { stripLogs: false } });

    const { resolveBuildConfig } = await import('./build-config-resolver');

    expect(resolveBuildConfig({ cwd: tmpDir, env: 'prod', platform: 'roku' }).config)
      .toMatchObject({ build: { stripLogs: true } });
    expect(resolveBuildConfig({ cwd: tmpDir, env: 'prod', platform: 'web' }).config)
      .toMatchObject({ build: { stripLogs: false } });
  });

  it('adds a Roku game asset base URL from explicit environment', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HS_GAME_ASSET_BASE_URL: 'http://10.0.0.5:5171/',
      },
    });

    expect(result.config).toMatchObject({
      game: {
        assetBaseUrl: 'http://10.0.0.5:5171',
      },
    });
  });

  it('adds a generic Roku asset server URL from explicit environment', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HS_ASSET_SERVER_BASE_URL: 'http://10.0.0.5:5190/',
        HOSANNA_ASSET_SERVER_BASE_URL: 'http://10.0.0.6:5190/',
      },
    });

    expect(result.config).toMatchObject({
      assetServer: {
        baseUrl: 'http://10.0.0.5:5190',
      },
    });
  });

  it('derives the generic Roku asset server URL from host and port environment', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HOSANNA_ASSET_SERVER_HOST: '192.0.2.20',
        HOSANNA_ASSET_SERVER_PORT: '5180',
      },
    });

    expect(result.config).toMatchObject({
      assetServer: {
        baseUrl: 'http://192.0.2.20:5180',
      },
    });
  });

  it('does not add a generic asset server URL to non-Roku builds', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      processEnv: {
        HS_ASSET_SERVER_BASE_URL: 'http://10.0.0.5:5190',
      },
    });

    expect(result.config.assetServer).toBeUndefined();
  });

  it('derives the Roku game asset base URL from host and port environment', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HS_GAME_ASSET_HOST: '192.0.2.20',
        HS_GAME_ASSET_PORT: '5180',
      },
    });

    expect(result.config).toMatchObject({
      game: {
        assetBaseUrl: 'http://192.0.2.20:5180',
      },
    });
  });

  it('falls back to a LAN address and Vite port for the Roku game asset base URL', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HS_VITE_PORT: '5170',
      },
      networkInterfaces: () => ({
        en0: [
          {
            address: '192.0.2.30',
            family: 'IPv4',
            internal: false,
          } as os.NetworkInterfaceInfo,
        ],
      }),
    });

    expect(result.config).toMatchObject({
      assetServer: {
        baseUrl: 'http://192.0.2.30:5170',
      },
      game: {
        assetBaseUrl: 'http://192.0.2.30:5170',
      },
    });
  });

  it('keeps an explicit Roku game asset base URL from config overlays', async () => {
    writeJson('build-config/dev.roku.json', {
      game: {
        assetBaseUrl: 'https://cdn.example.com/game-assets',
      },
    });

    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HS_GAME_ASSET_BASE_URL: 'http://10.0.0.5:5171',
      },
      networkInterfaces: () => ({
        en0: [
          {
            address: '192.0.2.30',
            family: 'IPv4',
            internal: false,
          } as os.NetworkInterfaceInfo,
        ],
      }),
    });

    expect(result.config).toMatchObject({
      assetServer: {
        baseUrl: 'http://192.0.2.30:5173',
      },
      game: {
        assetBaseUrl: 'https://cdn.example.com/game-assets',
      },
    });
  });

  it('keeps an explicit generic Roku asset server URL from config overlays', async () => {
    writeJson('build-config/dev.roku.json', {
      assetServer: {
        baseUrl: 'https://cdn.example.com/sample-assets',
      },
    });

    const { resolveBuildConfig } = await import('./build-config-resolver');
    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      processEnv: {
        HS_ASSET_SERVER_BASE_URL: 'http://10.0.0.5:5170',
      },
    });

    expect(result.config).toMatchObject({
      assetServer: {
        baseUrl: 'https://cdn.example.com/sample-assets',
      },
    });
  });

  it('requires explicit opt-in before applying a profile to prod', async () => {
    writeJson('build-config/base.json', { remoteDebug: { isEnabled: false } });
    writeJson('build-config/profiles/studio.json', { remoteDebug: { isEnabled: true } });

    const { resolveBuildConfig } = await import('./build-config-resolver');

    expect(() => resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'roku',
      profile: 'studio',
    })).toThrow('Refusing to apply profile "studio" to prod');

    expect(() => resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'roku',
      profile: 'studio',
      allowProfileInProd: true,
    })).not.toThrow();
  });

  it('merges a test-only build-config overlay last', async () => {
    writeJson('build-config/base.json', {
      purchases: { provider: 'real', result: 'pending' },
    });
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const overlay = Buffer.from(JSON.stringify({
      purchases: { provider: 'mock', result: 'cancelled' },
    })).toString('base64');

    const result = resolveBuildConfig({
      cwd: tmpDir,
      env: 'test',
      platform: 'web',
      processEnv: {
        HS_TEST_MODE: 'true',
        HS_TEST_BUILD_CONFIG_OVERLAY_BASE64: overlay,
      },
    });

    expect(result.config).toMatchObject({
      purchases: { provider: 'mock', result: 'cancelled' },
      $buildConfig: { testOverlay: true },
    });
  });

  it('rejects test overlays outside test mode and in prod', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');
    const overlay = Buffer.from(JSON.stringify({ purchases: { provider: 'mock' } })).toString('base64');

    expect(() => resolveBuildConfig({
      cwd: tmpDir,
      env: 'test',
      platform: 'web',
      processEnv: { HS_TEST_BUILD_CONFIG_OVERLAY_BASE64: overlay },
    })).toThrow('only accepted when HS_TEST_MODE=true');
    expect(() => resolveBuildConfig({
      cwd: tmpDir,
      env: 'prod',
      platform: 'web',
      processEnv: {
        HS_TEST_MODE: 'true',
        HS_TEST_BUILD_CONFIG_OVERLAY_BASE64: overlay,
      },
    })).toThrow('forbidden for prod');
  });

  it('rejects unsafe env platform and profile names', async () => {
    const { resolveBuildConfig } = await import('./build-config-resolver');

    expect(() => resolveBuildConfig({ cwd: tmpDir, env: '../prod', platform: 'web' })).toThrow('Invalid env');
    expect(() => resolveBuildConfig({ cwd: tmpDir, env: 'dev', platform: 'web/../../x' })).toThrow('Invalid platform');
    expect(() => resolveBuildConfig({ cwd: tmpDir, env: 'dev', platform: 'web', profile: '../studio' })).toThrow('Invalid profile');
  });

  it('writes output files and sanitized manifests without secret values', async () => {
    writeJson('build-config/base.json', { services: { baseUrl: 'https://base.example.com' } });
    writeJson('secrets/dev.json', { services: { token: 'secret-token' } });

    const { writeResolvedBuildConfig } = await import('./build-config-resolver');
    const outPath = path.join(tmpDir, 'assets/meta/build-config.json');
    const manifestPath = path.join(tmpDir, '.build-config/resolved/manifest.json');

    const result = writeResolvedBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      out: outPath,
      manifestOut: manifestPath,
    });

    expect(JSON.parse(fs.readFileSync(outPath, 'utf8'))).toEqual(result.config);
    const manifestText = fs.readFileSync(manifestPath, 'utf8');
    expect(manifestText).toContain('secrets/dev.json');
    expect(manifestText).not.toContain('secret-token');
  });

  it('does not rewrite output or manifest files when resolved content is unchanged', async () => {
    writeJson('build-config/base.json', { services: { baseUrl: 'https://base.example.com' } });
    writeJson('secrets/dev.json', { services: { token: 'secret-token' } });

    const { writeResolvedBuildConfig } = await import('./build-config-resolver');
    const outPath = path.join(tmpDir, 'assets/meta/build-config.json');
    const manifestPath = path.join(tmpDir, '.build-config/resolved/manifest.json');

    writeResolvedBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      out: outPath,
      manifestOut: manifestPath,
    });
    const outputMtime = setPastMtime(outPath);
    const manifestMtime = setPastMtime(manifestPath);

    writeResolvedBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      out: outPath,
      manifestOut: manifestPath,
    });

    expect(fs.statSync(outPath).mtimeMs).toBe(outputMtime);
    expect(fs.statSync(manifestPath).mtimeMs).toBe(manifestMtime);
  });

  it('rewrites output files when resolved content changes', async () => {
    writeJson('build-config/base.json', { services: { baseUrl: 'https://base.example.com' } });

    const { writeResolvedBuildConfig } = await import('./build-config-resolver');
    const outPath = path.join(tmpDir, 'assets/meta/build-config.json');

    writeResolvedBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      out: outPath,
    });
    const outputMtime = setPastMtime(outPath);

    writeJson('build-config/base.json', { services: { baseUrl: 'https://changed.example.com' } });
    writeResolvedBuildConfig({
      cwd: tmpDir,
      env: 'dev',
      platform: 'web',
      out: outPath,
    });

    expect(fs.statSync(outPath).mtimeMs).toBeGreaterThan(outputMtime);
    expect(JSON.parse(fs.readFileSync(outPath, 'utf8'))).toMatchObject({
      services: { baseUrl: 'https://changed.example.com' },
    });
  });
});
