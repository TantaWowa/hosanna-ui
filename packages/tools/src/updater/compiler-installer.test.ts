import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import * as childProcess from 'child_process';
import { getCompilerStatus, getPlatformIdentifier, installCompiler, listCompilerVersions } from './compiler-installer';

vi.mock('child_process', async () => ({
  ...await vi.importActual<typeof childProcess>('child_process'),
  spawnSync: vi.fn(),
}));

describe('npm compiler installation', () => {
  let root: string;
  const cwd = process.cwd();
  const platform = getPlatformIdentifier();
  const packageName = `@tantawowa/hsc-${platform.os === 'macos' ? 'darwin' : platform.os}-${platform.arch}`;
  const cachePath = (version = '1.54.1'): string => path.join(root, 'cache', `hsc-${version}-${platform.os}-${platform.arch}`);
  const installPath = (): string => path.join(root, 'bin', 'hsc');
  const write = (file: string, value: string): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, value);
  };
  const installLegacy = (version: string, options?: { force?: boolean }): ReturnType<typeof installCompiler> => {
    write(path.join(root, 'hosanna.json'), JSON.stringify({ 'transpiler-version': version }));
    return installCompiler(undefined, options);
  };
  const result = (status: number, stdout = '', stderr = ''): childProcess.SpawnSyncReturns<string> => ({
    pid: 1, output: [null, stdout, stderr], stdout, stderr, status, signal: null,
  });
  let npmVersion: string;
  let binaryVersion: string;
  let npmFailure: string | undefined;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'hsc-npm-install-'));
    process.chdir(root);
    vi.stubEnv('HSC_CACHE_DIR', path.join(root, 'cache'));
    vi.stubEnv('HSC_LICENSE_KEY', '');
    vi.resetAllMocks();
    npmVersion = '1.54.1';
    binaryVersion = '1.54.1';
    npmFailure = undefined;
    vi.mocked(childProcess.spawnSync).mockImplementation((command, args, options) => {
      if (command === 'npm') {
        if (npmFailure) return result(1, '', npmFailure);
        const prefix = path.resolve(String(options?.cwd ?? process.cwd()), args![args!.indexOf('--prefix') + 1]);
        const packageDir = path.join(prefix, 'node_modules', packageName);
        write(path.join(packageDir, 'package.json'), JSON.stringify({ name: packageName, version: npmVersion }));
        write(path.join(packageDir, 'bin', 'hsc'), `binary ${binaryVersion}`);
        return result(0);
      }
      if (args?.[0] === '--version' && fs.existsSync(command)) {
        const version = fs.readFileSync(command, 'utf8').replace('binary ', '');
        return result(0, `hosanna-transpiler: Version: ${version}\n`);
      }
      return result(0);
    });
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('installs the matching executable from public npm without a license or project manifest changes', async () => {
    write(path.join(root, 'package.json'), '{"name":"consumer"}');
    const installed = await installLegacy('1.54.1');
    expect(installed.status).toBe('downloaded');
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.1');
    expect(fs.readFileSync(cachePath(), 'utf8')).toBe('binary 1.54.1');
    expect(fs.statSync(installPath()).mode & 0o111).toBe(0o111);
    expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).toBe('{"name":"consumer"}');
    expect(fs.existsSync(path.join(root, 'package-lock.json'))).toBe(false);
    expect(childProcess.spawnSync).toHaveBeenCalledWith('npm', expect.arrayContaining([
      'install', '@tantawowa/hsc@1.54.1', '--ignore-scripts', '--include=optional',
      '--no-package-lock', '--no-save', '--registry=https://registry.npmjs.org',
    ]), expect.objectContaining({ encoding: 'utf8' }));
    expect(fs.readdirSync(path.dirname(cachePath()))).toEqual([path.basename(cachePath())]);
  });

  it('installs correctly with a project-relative HSC_CACHE_DIR', async () => {
    vi.stubEnv('HSC_CACHE_DIR', 'cache');
    expect((await installLegacy('1.54.1')).status).toBe('downloaded');
    expect(fs.readFileSync(cachePath(), 'utf8')).toBe('binary 1.54.1');
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.1');
  });

  it('keeps a matching local compiler without accessing npm', async () => {
    write(installPath(), 'binary 1.54.1');
    expect((await installLegacy('1.54.1')).status).toBe('up_to_date');
    expect(childProcess.spawnSync).not.toHaveBeenCalledWith('npm', expect.anything(), expect.anything());
  });

  it('preserves developer wrappers unless force is requested', async () => {
    write(installPath(), '#!/bin/sh\n# install-local-hsc: local wrapper\n');
    expect((await installLegacy('1.54.1')).status).toBe('developer_install');
    expect((await installLegacy('1.54.1', { force: true })).status).toBe('downloaded');
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.1');
  });

  it('copies an existing cache entry without npm access', async () => {
    write(cachePath(), 'binary 1.54.1');
    expect((await installLegacy('v1.54.1')).message).toContain('copied from cache');
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.1');
    expect(childProcess.spawnSync).not.toHaveBeenCalledWith('npm', expect.anything(), expect.anything());
  });

  it('forces a fresh npm install even when the local compiler and cache match', async () => {
    write(installPath(), 'binary 1.54.1');
    write(cachePath(), 'binary 1.54.1');
    expect((await installLegacy('1.54.1', { force: true })).status).toBe('downloaded');
    expect(childProcess.spawnSync).toHaveBeenCalledWith('npm', expect.anything(), expect.anything());
  });

  it('retains the installed compiler and cache if npm fails', async () => {
    write(installPath(), 'binary 1.54.0');
    write(cachePath(), 'binary 1.54.1');
    npmFailure = 'E404 package version not found';
    const installed = await installLegacy('1.54.1', { force: true });
    expect(installed.status).toBe('skipped');
    expect(installed.message).toContain('E404');
    expect(installed.message).toContain('older Keygen-only releases');
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.0');
    expect(fs.readFileSync(cachePath(), 'utf8')).toBe('binary 1.54.1');
    expect(fs.readdirSync(path.dirname(cachePath()))).toEqual([path.basename(cachePath())]);
  });

  it('rejects a package whose metadata has the wrong version before caching it', async () => {
    npmVersion = '1.54.0';
    const installed = await installLegacy('1.54.1');
    expect(installed.status).toBe('skipped');
    expect(installed.message).toContain('unexpected compiler package');
    expect(fs.existsSync(cachePath())).toBe(false);
    expect(fs.existsSync(installPath())).toBe(false);
  });

  it('rejects an executable whose reported version differs from its package', async () => {
    write(installPath(), 'binary 1.54.0');
    binaryVersion = '1.53.0';
    const installed = await installLegacy('1.54.1');
    expect(installed.status).toBe('skipped');
    expect(installed.message).toContain('Compiler executable version does not match');
    expect(fs.existsSync(cachePath())).toBe(false);
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.0');
  });

  it.each(['latest', '^1.54.1', '../../evil', 'file:/tmp/compiler', 'https://example.com/pkg.tgz'])(
    'rejects non-exact versions before invoking npm: %s', async version => {
      expect((await installCompiler(version)).message).toContain('Invalid compiler version');
      expect(childProcess.spawnSync).not.toHaveBeenCalled();
      expect(fs.readdirSync(root)).toEqual([]);
    },
  );

  it('supports exact prerelease versions without accepting the stable version as a match', async () => {
    write(installPath(), 'binary 1.54.1');
    npmVersion = binaryVersion = '1.54.1-rc.1';
    expect((await installLegacy('1.54.1-rc.1')).status).toBe('downloaded');
    expect(fs.readFileSync(installPath(), 'utf8')).toBe('binary 1.54.1-rc.1');
  });

  it('reports configured, installed and cached versions without inventing npm releases', () => {
    write(path.join(root, 'hosanna.json'), JSON.stringify({ 'transpiler-version': 'v1.54.1' }));
    write(installPath(), 'binary 1.54.1');
    write(cachePath('1.54.0'), 'binary 1.54.0');
    expect(getCompilerStatus()).toMatchObject({ installed: true, installedVersion: '1.54.1', matchesConfigured: true });
    expect(listCompilerVersions()).toEqual([
      { version: '1.54.0', sources: ['cache'] },
      { version: '1.54.1', sources: ['configured', 'installed'] },
    ]);
  });
});

describe('npm-managed project compiler installation', () => {
  let root: string;
  const packageName = '@tantawowa/hsc';
  const writeJson = (file: string, value: unknown): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value));
  };
  const putCompiler = (version: string): string => {
    const packageRoot = path.join(root, 'node_modules', packageName);
    writeJson(path.join(packageRoot, 'package.json'), { name: packageName, version, bin: { hsc: 'bin/hsc.cjs' } });
    fs.mkdirSync(path.join(packageRoot, 'bin'), { recursive: true });
    const binary = path.join(packageRoot, 'bin/hsc.cjs');
    fs.writeFileSync(binary, version);
    return binary;
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'npm-managed-hsc-'));
    writeJson(path.join(root, 'package.json'), { devDependencies: { [packageName]: '^1.54.0' } });
    writeJson(path.join(root, 'package-lock.json'), { lockfileVersion: 3, packages: { [`node_modules/${packageName}`]: { version: '1.54.1' } } });
    vi.resetAllMocks();
    vi.mocked(childProcess.spawnSync).mockImplementation((command, args) => {
      const result = (status: number, stdout = ''): childProcess.SpawnSyncReturns<string> => ({ pid: 1, status, stdout, stderr: '', signal: null, output: [null, stdout, ''] });
      if (command === 'npm') {
        const explicit = args?.find(value => value.startsWith(`${packageName}@`))?.slice(packageName.length + 1);
        const version = explicit ?? '1.54.1';
        putCompiler(version);
        if (explicit) {
          writeJson(path.join(root, 'package.json'), { devDependencies: { [packageName]: explicit } });
          writeJson(path.join(root, 'package-lock.json'), { lockfileVersion: 3, packages: { [`node_modules/${packageName}`]: { version } } });
        }
        return result(0);
      }
      if (args?.[0] === '--version' && fs.existsSync(command)) return result(0, `Banner\nVersion: ${fs.readFileSync(command, 'utf8')}\n`);
      return result(1);
    });
  });
  afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(root, { recursive: true, force: true }); });

  it('repairs a missing compiler using the existing lock without selecting latest or creating bin/hsc', async () => {
    const result = await installCompiler(undefined, { cwd: root });
    expect(result.status).toBe('downloaded');
    expect(getCompilerStatus(root)).toMatchObject({ installType: 'npm', configuredVersion: '1.54.1', installedVersion: '1.54.1', matchesConfigured: true });
    expect(fs.existsSync(path.join(root, 'bin/hsc'))).toBe(false);
    const args = vi.mocked(childProcess.spawnSync).mock.calls.find(([command]) => command === 'npm')?.[1];
    expect(args).toEqual(expect.arrayContaining(['--include=optional', '--include=dev']));
    expect(args?.some(arg => arg.startsWith('@tantawowa/hsc@'))).toBe(false);
  });

  it('detects and repairs an installed version that satisfies the range but differs from the lock', async () => {
    putCompiler('1.54.2');
    expect(getCompilerStatus(root).matchesConfigured).toBe(false);
    expect((await installCompiler(undefined, { cwd: root })).status).toBe('downloaded');
    expect(getCompilerStatus(root).installedVersion).toBe('1.54.1');
  });

  it('saves an explicit exact version to npm and safely removes only the obsolete legacy pin', async () => {
    writeJson(path.join(root, 'hosanna.json'), { 'transpiler-version': '1.53.0', 'symlink-extra-folders': ['hosanna-game'] });
    expect((await installCompiler('1.54.2', { cwd: root })).status).toBe('downloaded');
    expect(getCompilerStatus(root)).toMatchObject({ declaredVersion: '1.54.2', configuredVersion: '1.54.2', installedVersion: '1.54.2' });
    expect(JSON.parse(fs.readFileSync(path.join(root, 'hosanna.json'), 'utf8'))).toEqual({ 'symlink-extra-folders': ['hosanna-game'] });
    expect(childProcess.spawnSync).toHaveBeenCalledWith('npm', expect.arrayContaining(['@tantawowa/hsc@1.54.2', '--save-dev', '--save-exact']), expect.objectContaining({ cwd: root }));
  });

  it('migrates a version-only legacy file even when the correct npm package is already installed', async () => {
    putCompiler('1.54.1');
    writeJson(path.join(root, 'hosanna.json'), { 'transpiler-version': '1.53.0' });
    expect((await installCompiler(undefined, { cwd: root })).status).toBe('up_to_date');
    expect(fs.existsSync(path.join(root, 'hosanna.json'))).toBe(false);
    expect(childProcess.spawnSync).not.toHaveBeenCalledWith('npm', expect.anything(), expect.anything());
  });

  it('does not rewrite a symlinked legacy configuration during migration', async () => {
    putCompiler('1.54.1');
    const external = path.join(root, 'outside.json');
    writeJson(external, { 'transpiler-version': '1.53.0' });
    fs.symlinkSync(external, path.join(root, 'hosanna.json'));
    expect((await installCompiler(undefined, { cwd: root })).status).toBe('skipped');
    expect(JSON.parse(fs.readFileSync(external, 'utf8'))['transpiler-version']).toBe('1.53.0');
  });

  it('migrates a stale npm legacy pin while preserving a runnable developer wrapper and other settings', async () => {
    const wrapper = '#!/bin/sh\n# install-local-hsc: local wrapper\n# 1.54.1\n';
    fs.mkdirSync(path.join(root, 'bin'));
    fs.writeFileSync(path.join(root, 'bin/hsc'), wrapper);
    writeJson(path.join(root, 'hosanna.json'), { 'transpiler-version': '1.53.0', custom: true });
    expect((await installCompiler(undefined, { cwd: root })).status).toBe('developer_install');
    expect(fs.readFileSync(path.join(root, 'bin/hsc'), 'utf8')).toBe(wrapper);
    expect(JSON.parse(fs.readFileSync(path.join(root, 'hosanna.json'), 'utf8'))).toEqual({ custom: true });
    expect(childProcess.spawnSync).not.toHaveBeenCalledWith('npm', expect.anything(), expect.anything());
  });

  it('repairs a hoisted workspace compiler through its owner without creating a child lockfile', async () => {
    writeJson(path.join(root, 'package.json'), { private: true, workspaces: ['apps/*'] });
    const app = path.join(root, 'apps/example');
    writeJson(path.join(app, 'package.json'), { name: 'workspace-app', devDependencies: { [packageName]: '^1.54.0' } });
    const result = await installCompiler(undefined, { cwd: app });
    expect(result.status).toBe('downloaded');
    expect(getCompilerStatus(app)).toMatchObject({ installedVersion: '1.54.1', matchesConfigured: true });
    expect(childProcess.spawnSync).toHaveBeenCalledWith('npm', expect.arrayContaining(['--prefix', root, '--workspace', 'apps/example']), expect.objectContaining({ cwd: root }));
    expect(fs.existsSync(path.join(app, 'package-lock.json'))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).devDependencies[packageName]).toBe('^1.54.0');
  });

  it('resolves a relative compiler cache from the target project cwd', () => {
    vi.stubEnv('HSC_CACHE_DIR', 'cache');
    expect(getCompilerStatus(root).cacheDir).toBe(path.join(root, 'cache'));
  });
});
