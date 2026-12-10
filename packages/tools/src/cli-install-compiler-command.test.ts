import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('CLI compiler:install command', () => {
  const originalArgv = process.argv.slice();
  const originalCwd = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    vi.resetModules();
    process.env.VITEST = '1';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-install-compiler-'));
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'transpiler-version': '1.33.0',
    }, null, 2), 'utf8');
    process.chdir(tmpDir);
  });

  afterEach(() => {
    process.argv = originalArgv.slice();
    process.chdir(originalCwd);
    delete process.env.VITEST;
    vi.doUnmock('./updater/compiler-installer.js');
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('uses the provided compiler version positional instead of falling back to hosanna.json', async () => {
    const installCompiler = vi.fn(async () => ({
      status: 'downloaded',
      message: 'installed',
      installedPath: path.join(tmpDir, 'bin', 'hsc'),
    }));
    vi.doMock('./updater/compiler-installer.js', () => ({
      installCompiler,
      default: installCompiler,
    }));

    process.argv = ['node', 'hst', 'compiler:install', 'v1.32.0', '--force'];
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    await import('./cli');

    expect(installCompiler).toHaveBeenCalledWith('1.32.0', { force: true, sudo: false });
  });
});
