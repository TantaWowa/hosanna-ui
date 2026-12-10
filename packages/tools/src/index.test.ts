import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';

describe('programmatic package API', () => {
  const originalArgv = process.argv.slice();
  let tmpDir: string;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-tools-api-'));
  });

  afterEach(() => {
    process.argv = originalArgv.slice();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function writeJson(filePath: string, value: unknown): void {
    const fullPath = path.join(tmpDir, filePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, JSON.stringify(value, null, 2), 'utf8');
  }

  it('points package imports at the library entry point while preserving CLI bins', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));

    expect(pkg.main).toBe('dist/index.js');
    expect(pkg.types).toBe('dist/index.d.ts');
    expect(pkg.bin.hst).toBe('dist/cli.js');
    expect(pkg.bin['hosanna-mcp']).toBe('dist/support-tools/mcp-server/index.js');
    expect(pkg.exports['.'].require).toBe('./dist/index.js');
    expect(pkg.exports['.'].import).toBe('./dist/index.js');
    expect(pkg.exports['.'].default).toBe('./dist/index.js');
    expect(pkg.exports['.'].types).toBe('./dist/index.d.ts');
    expect(pkg.exports['./cli'].require).toBe('./dist/cli.js');
    expect(pkg.exports['./capture'].require).toBe('./dist/capture/index.js');
    expect(pkg.dependencies.typescript).toBeTruthy();
    expect(pkg.devDependencies.typescript).toBeUndefined();
    expect(pkg.dependencies.pixelmatch).toBeTruthy();
    expect(pkg.dependencies.pngjs).toBeTruthy();
    expect(pkg.devDependencies.pixelmatch).toBeUndefined();
    expect(pkg.devDependencies.pngjs).toBeUndefined();
  });

  it.runIf(fs.existsSync(path.resolve(__dirname, '../dist/index.js')))('compiled package import is safe and exposes command namespaces', () => {
    const script = [
      "process.argv = ['node', 'hst', 'version'];",
      "const originalExit = process.exit;",
      "process.exit = () => { throw new Error('exit called'); };",
      "const api = require('./');",
      "process.exit = originalExit;",
      "if (typeof api.generate.all !== 'function') throw new Error('missing generate.all');",
      "if (typeof api.buildConfig.resolve !== 'function') throw new Error('missing buildConfig.resolve');",
      "if (typeof api.roku.package !== 'function') throw new Error('missing roku.package');",
      "if (typeof api.capture.start !== 'function') throw new Error('missing capture.start');",
    ].join('');

    const result = spawnSync(process.execPath, ['-e', script], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it.runIf(fs.existsSync(path.resolve(__dirname, '../dist/index.js')))('compiled ESM package import resolves through exports map', () => {
    const script = [
      "import { generate, buildConfig } from '@tantawowa/hosanna-tools';",
      "if (typeof generate.all !== 'function') throw new Error('missing generate.all');",
      "if (typeof buildConfig.resolve !== 'function') throw new Error('missing buildConfig.resolve');",
    ].join('');

    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  });

  it.runIf(fs.existsSync(path.resolve(__dirname, '../dist/cli.js')))('compiled CLI version command still works', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8'));
    const result = spawnSync(process.execPath, ['dist/cli.js', 'version'], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(pkg.version);
  });

  it.runIf(fs.existsSync(path.resolve(__dirname, '../dist/cli.js')))('compiled CLI generate:all help still works', () => {
    const result = spawnSync(process.execPath, ['dist/cli.js', 'generate:all', '--help'], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('generate:all');
    expect(result.stdout).toContain('Generate structs');
    expect(result.stdout).toContain('command handler maps');
  });

  it.runIf(fs.existsSync(path.resolve(__dirname, '../dist/cli.js')))('compiled creator exposes MVVM as an option while keeping app the default', () => {
    const result = spawnSync(process.execPath, ['dist/cli.js', 'template:create', '--help'], {
      cwd: path.resolve(__dirname, '..'),
      encoding: 'utf8',
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('app-mvvm');
    expect(result.stdout).toContain('component-library');
    expect(result.stdout).toMatch(/default:\s*"app"/);
  });

  it('can be imported without running CLI argv parsing or exiting', async () => {
    process.argv = ['node', 'hst', 'version'];
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit should not be called during package import');
    }) as never);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    const api = await import('./index');

    expect(exitSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(api.generate.all).toBeTypeOf('function');
    expect(api.buildConfig.resolve).toBeTypeOf('function');
    expect(api.roku.package).toBeTypeOf('function');
    expect(api.env.check).toBeTypeOf('function');
    expect(api.compiler.install).toBeTypeOf('function');
    expect(api.compiler.status).toBeTypeOf('function');
    expect(api.compiler.list).toBeTypeOf('function');
    expect(api.run.plan).toBeTypeOf('function');
    expect(api.run.executePlan).toBeTypeOf('function');
    expect(api.run.start).toBeTypeOf('function');
    expect(api).not.toHaveProperty('nativeArtifacts');
    expect(api).not.toHaveProperty('buildNativeArtifact');
    expect(api).not.toHaveProperty('prepareNativeAppArtwork');
    expect(api.target.list).toBeTypeOf('function');
    expect('cloudAgentSetup' in api.env).toBe(false);
  });

  it('creates run plans through the package API', async () => {
    const { run, createRunPlan } = await import('./index');
    const options = {
      cwd: tmpDir,
      argv: ['web', 'dev', 'emulator'],
      env: {},
    };

    expect(run.plan(options)).toEqual(createRunPlan(options));
    expect(run.plan(options)).toMatchObject({
      schemaVersion: 1,
      resolved: {
        platform: 'browser',
        buildConfigPlatform: 'web',
        env: 'dev',
        target: 'emulator',
      },
    });
  });

  it('resolves and writes build config through the command-equivalent wrapper', async () => {
    writeJson('build-config/base.json', { services: { baseUrl: 'https://base.example.com' } });
    writeJson('build-config/dev.roku.json', { services: { platform: 'roku' } });

    const { buildConfig } = await import('./index');
    const result = await buildConfig.resolve({
      cwd: tmpDir,
      env: 'dev',
      platform: 'roku',
      out: 'assets/meta/build-config.json',
      manifestOut: '.build-config/resolved/manifest.json',
    });

    expect(result.config).toMatchObject({
      services: {
        baseUrl: 'https://base.example.com',
        platform: 'roku',
      },
      $buildConfig: {
        env: 'dev',
        platform: 'roku',
      },
    });
    expect(JSON.parse(fs.readFileSync(path.join(tmpDir, 'assets/meta/build-config.json'), 'utf8'))).toEqual(result.config);
    expect(fs.existsSync(path.join(tmpDir, '.build-config/resolved/manifest.json'))).toBe(true);
  });

  it('resolves inherited app config through the command-equivalent wrapper', async () => {
    writeJson('assets/meta/app.config.json', { app: { name: 'base', shared: true } });
    writeJson('assets/meta/app.config.roku.json', {
      $extendFile: './app.config.json',
      app: { platform: 'roku' },
    });

    const { appConfig } = await import('./index');
    const result = await appConfig.resolve({ cwd: tmpDir, input: 'roku' });

    expect(result.config).toEqual({ app: { name: 'base', shared: true, platform: 'roku' } });
    expect(result.selectedFile).toBe(path.join(tmpDir, 'assets/meta/app.config.roku.json'));
  });

  it('returns structured secrets and env results without CLI parsing', async () => {
    fs.writeFileSync(path.join(tmpDir, '.secrets.example'), 'A=\nB=\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, '.secrets'), 'A=1\nB=\n', 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'test-app' }), 'utf8');
    fs.mkdirSync(path.join(tmpDir, '.git'));

    const { secrets, env } = await import('./index');
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    expect(await secrets.list({ cwd: tmpDir })).toEqual(['A', 'B']);
    expect(await secrets.check({ cwd: tmpDir })).toMatchObject({
      empty: ['B'],
      missing: [],
      ok: false,
    });
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(await env.check({ cwd: tmpDir, fix: false })).toMatchObject({
      info: expect.any(Object),
      checks: expect.any(Array),
      ok: expect.any(Boolean),
    });
  });

  it('exposes Hosanna config helpers without CLI parsing', async () => {
    writeJson('hosanna.json', {
      'git-url': 'https://example.com/old/hosanna-ui.git',
      'sdk-version': 'v1.28.0',
      branch: 'main',
      'transpiler-version': '1.30.1',
    });

    const { config } = await import('./index');
    const result = await config.run({
      cwd: tmpDir,
      action: 'set',
      updates: {
        'transpiler-version': '1.50.0',
      },
    });

    expect(config.catalog.transpilerVersions).toEqual([]);
    expect(result).toMatchObject({ updated: true, runFix: false });
    expect(JSON.parse(fs.readFileSync(path.join(tmpDir, 'hosanna.json'), 'utf8'))).toMatchObject({
      'git-url': 'https://example.com/old/hosanna-ui.git',
      'sdk-version': 'v1.28.0',
      branch: 'main',
      'transpiler-version': '1.50.0',
    });
  });

  it('programmatic MCP startup does not force process exit when disabled', async () => {
    writeJson('assets/meta/debug-flags.dev.json', { mcp: { isEnabled: false } });
    const oldProjectPath = process.env.HOSANNA_PROJECT_PATH;
    process.env.HOSANNA_PROJECT_PATH = tmpDir;
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit should not be called by programmatic API wrappers');
    }) as never);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const { mcp } = await import('./index');

      await expect(mcp.start({})).resolves.toMatchObject({
        started: false,
        reason: expect.stringContaining('mcp.isEnabled=false'),
      });
      expect(exitSpy).not.toHaveBeenCalled();
    } finally {
      if (oldProjectPath === undefined) {
        delete process.env.HOSANNA_PROJECT_PATH;
      } else {
        process.env.HOSANNA_PROJECT_PATH = oldProjectPath;
      }
      errorSpy.mockRestore();
    }
  });

});
