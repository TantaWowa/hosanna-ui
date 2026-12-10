import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('CLI config command', () => {
  const originalArgv = process.argv.slice();
  const originalCwd = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    vi.resetModules();
    process.env.VITEST = '1';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-config-'));
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'git-url': 'git@example.invalid:client1/hosanna-ui.git',
      'sdk-version': 'v1.28.0',
      branch: 'main',
      'transpiler-version': '1.30.1',
    }, null, 2), 'utf8');
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.argv = originalArgv.slice();
    process.chdir(originalCwd);
    delete process.env.VITEST;
    vi.doUnmock('./lib/env-info.js');
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  function readHosannaJson(): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(tmpDir, 'hosanna.json'), 'utf8')) as Record<string, unknown>;
  }

  it('prints current config with config show', async () => {
    process.argv = ['node', 'hst', 'config', 'show'];
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
    expect(printed).toContain('hosanna.json config:');
    expect(printed).toContain('framework: npm package.json and package-lock.json');
    expect(printed).toContain('transpiler-version: 1.30.1');
  });

  it('writes values with config set without entering the wizard', async () => {
    process.argv = [
      'node',
      'hst',
      'config',
      'set',
      '--transpiler-version',
      '1.35.0',
      '--config-catalog-url',
      'https://example.com/catalog.json',
    ];
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');

    expect(infoSpy.mock.calls.map(args => args.join(' ')).join('\n')).toContain('Updated hosanna.json config.');
    expect(readHosannaJson()).toMatchObject({
      'git-url': 'git@example.invalid:client1/hosanna-ui.git',
      'sdk-version': 'v1.28.0',
      branch: 'main',
      'transpiler-version': '1.35.0',
      'config-catalog-url': 'https://example.com/catalog.json',
    });
  });

  it('creates hosanna.json with config set when it is missing', async () => {
    fs.rmSync(path.join(tmpDir, 'hosanna.json'), { force: true });
    process.argv = [
      'node',
      'hst',
      'config',
      'set',
      '--transpiler-version',
      '1.35.0',
    ];
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');

    expect(infoSpy.mock.calls.map(args => args.join(' ')).join('\n')).toContain('Updated hosanna.json config.');
    expect(readHosannaJson()).toEqual({
      'transpiler-version': '1.35.0',
    });
  });

  it('prints unset values with config show when hosanna.json is missing', async () => {
    fs.rmSync(path.join(tmpDir, 'hosanna.json'), { force: true });
    process.argv = ['node', 'hst', 'config', 'show'];
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
    expect(printed).toContain('hosanna.json config:');
    expect(printed).toContain('transpiler-version: (unset)');
    expect(fs.existsSync(path.join(tmpDir, 'hosanna.json'))).toBe(false);
  });

  it('runs env fix with config set --fix even when values are already current', async () => {
    const fixAllEnvironmentIssues = vi.fn(async () => ({
      success: true,
      message: 'fixed',
      actionsTaken: [],
      remainingIssues: [],
    }));
    vi.doMock('./lib/env-info.js', async () => {
      const actual = await vi.importActual<typeof import('./lib/env-info.js')>('./lib/env-info.js');
      return {
        ...actual,
        fixAllEnvironmentIssues,
      };
    });

    process.argv = [
      'node',
      'hst',
      'config',
      'set',
      '--transpiler-version',
      '1.30.1',
      '--fix',
    ];
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');

    expect(path.resolve(fixAllEnvironmentIssues.mock.calls[0]?.[0] ?? '')).toBe(path.resolve(process.cwd()));
  });

});
