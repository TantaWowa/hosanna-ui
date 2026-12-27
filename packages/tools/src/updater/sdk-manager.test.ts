import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync, spawnSync } from 'child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('child_process', async importOriginal => ({ ...await importOriginal<typeof import('child_process')>(), spawnSync: vi.fn() }));
const prompt = vi.hoisted(() => ({ answer: '' }));
vi.mock('readline', () => ({
  default: { createInterface: () => ({ question: (_text: string, answer: (value: string) => void) => answer(prompt.answer), close: () => undefined }) },
}));
import { createTemplateApp } from './sdk-manager';

const originalCwd = process.cwd();
const originalTty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
let temporary: string;
const success = () => ({ status: 0, pid: 1, signal: null, output: [], stdout: '', stderr: '' });

beforeEach(() => {
  temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'hosanna-starter-'));
  vi.mocked(spawnSync).mockReset().mockImplementation(success);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: false });
});

afterEach(() => {
  process.chdir(originalCwd);
  fs.rmSync(temporary, { recursive: true, force: true });
  if (originalTty) Object.defineProperty(process.stdin, 'isTTY', originalTty);
  else Reflect.deleteProperty(process.stdin, 'isTTY');
  vi.restoreAllMocks();
});

function appManifest(directory: string) {
  return JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
}

function writeFakeInstalledFramework(directory: string) {
  const sdk = path.join(directory, 'node_modules/@tantawowa/hosanna-ui');
  fs.mkdirSync(path.join(sdk, 'src/hosanna-ui'), { recursive: true });
  fs.mkdirSync(path.join(sdk, 'src/hosanna-bridge-core'), { recursive: true });
  fs.writeFileSync(path.join(sdk, 'package.json'), JSON.stringify({ name: '@tantawowa/hosanna-ui', version: '2.0.2' }));
}

describe('bundled app creation', () => {
  it('defaults to the app starter at an absolute nested path with spaces and a usable workspace', async () => {
    const destination = path.join(temporary, 'nested folder', "Studio's Roku App");
    await createTemplateApp({ directory: destination, install: false, git: false });

    const app = appManifest(destination);
    const tools = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'));
    expect(app.name).toBe('studio-s-roku-app');
    expect(app.devDependencies['@tantawowa/hosanna-tools']).toBe(tools.version);
    expect(app.devDependencies['@tantawowa/hosanna-ui']).toBe('2.7.0');
    expect(app.devDependencies['@tantawowa/hosanna-eslint-plugin']).toBe('2.1.2');
    expect(app.devDependencies['@tantawowa/hsc']).toBe('2.4.0');
    expect(fs.statSync(path.join(destination, 'src/app/HomeScreen.ts')).isFile()).toBe(true);
    expect(fs.existsSync(path.join(destination, 'app.code-workspace'))).toBe(true);
    expect(fs.existsSync(path.join(destination, '.gitignore'))).toBe(true);
    expect(fs.existsSync(path.join(destination, '_gitignore'))).toBe(false);
    const workspace = JSON.parse(fs.readFileSync(path.join(destination, 'app.code-workspace'), 'utf8'));
    expect(workspace.folders).toContainEqual(expect.objectContaining({ path: '.' }));
    expect(fs.readFileSync(path.join(destination, 'package.json'), 'utf8')).not.toMatch(/__[A-Z_]+__/);
    expect(fs.existsSync(path.join(destination, 'platforms/apple'))).toBe(false);
    expect(fs.existsSync(path.join(destination, 'platforms/play'))).toBe(false);
    expect(spawnSync).not.toHaveBeenCalled();
    const messages = vi.mocked(console.info).mock.calls.flat().map(String);
    const cd = messages.find(message => message.startsWith('  cd '))!.trim();
    expect(execFileSync('/bin/sh', ['-c', `${cd} && pwd`], { encoding: 'utf8' }).trim()).toBe(fs.realpathSync(destination));
    expect(messages).toContain('  code app.code-workspace');
    expect(messages).toContain('  npm install');
    expect(messages).toContain('  npm run setup');
  });

  it('installs npm dependencies, integrates the SDK and generates without cloning or installing a compiler', async () => {
    const destination = path.join(temporary, 'installed-app');
    vi.mocked(spawnSync).mockImplementation((command, args, options) => {
      if (command === 'npm' && args?.[0] === 'install') {
        expect(args).toEqual(['install', '--no-audit', '--no-fund']);
        expect(options?.cwd).toBe(destination);
        writeFakeInstalledFramework(destination);
      }
      return success();
    });

    await createTemplateApp({ directory: destination });

    expect(vi.mocked(spawnSync).mock.calls.map(([command, args]) => [command, args])).toEqual([
      ['git', ['init']],
      ['npm', ['install', '--no-audit', '--no-fund']],
      ['npm', ['run', 'setup']],
    ]);
    expect(process.cwd()).toBe(originalCwd);
  });

  it.each([
    ['app-mvvm', 'src/app/HomeScreen.ts'],
    ['game', 'src/app/StarterGame.ts'],
    ['library', 'src/library/CounterService.ts'],
    ['component-library', 'src/library/StarterCounter.ts'],
  ] as const)('creates the explicitly selected %s starter from its bundled payload', async (template, entry) => {
    const destination = path.join(temporary, `${template} project`);
    await createTemplateApp({ directory: destination, template, install: false, git: false });

    const bundled = path.resolve(__dirname, '../../templates', template, entry);
    expect(fs.readFileSync(path.join(destination, entry))).toEqual(fs.readFileSync(bundled));
    const manifest = appManifest(destination);
    const tools = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'));
    expect(manifest.devDependencies['@tantawowa/hosanna-tools']).toBe(tools.version);
    expect(manifest.devDependencies['@tantawowa/hosanna-ui']).toBe('2.7.0');
    expect(manifest.devDependencies['@tantawowa/hosanna-eslint-plugin']).toBe('2.1.2');
    expect(manifest.devDependencies['@tantawowa/hsc']).toBe(template === 'library' ? undefined : '2.4.0');
    expect(fs.existsSync(path.join(destination, 'node_modules'))).toBe(false);
    expect(fs.existsSync(path.join(destination, 'app.code-workspace'))).toBe(true);
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it('initializes an empty Git repository without requiring an author or making a commit', async () => {
    const actual = await vi.importActual<typeof import('child_process')>('child_process');
    vi.mocked(spawnSync).mockImplementation((command, args, options) => actual.spawnSync(command, args, {
      ...options, stdio: 'pipe', env: { ...options?.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    }));
    const destination = path.join(temporary, 'git-app');
    await createTemplateApp({ directory: destination, install: false });
    expect(fs.statSync(path.join(destination, '.git')).isDirectory()).toBe(true);
    expect(actual.spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: destination }).status).not.toBe(0);
    expect(vi.mocked(spawnSync).mock.calls.map(([command, args]) => [command, args])).toEqual([['git', ['init']]]);
  });

  it('leaves existing user files untouched', async () => {
    const destination = path.join(temporary, 'existing');
    fs.mkdirSync(destination);
    fs.writeFileSync(path.join(destination, 'package.json'), '{"name":"existing-user-app"}\n');
    await expect(createTemplateApp({ directory: destination })).rejects.toThrow('existing files are never overwritten');
    expect(fs.readdirSync(destination)).toEqual(['package.json']);
    expect(fs.readFileSync(path.join(destination, 'package.json'), 'utf8')).toBe('{"name":"existing-user-app"}\n');
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it('refuses a broken destination symlink rather than following or replacing it', async () => {
    const destination = path.join(temporary, 'broken-link');
    fs.symlinkSync(path.join(temporary, 'missing'), destination);
    await expect(createTemplateApp({ directory: destination })).rejects.toThrow('Directory already exists');
    expect(fs.lstatSync(destination).isSymbolicLink()).toBe(true);
    expect(fs.existsSync(path.join(temporary, 'missing'))).toBe(false);
  });

  it('explains the required destination when stdin is not interactive', async () => {
    await expect(createTemplateApp()).rejects.toThrow('hst template:create my-hosanna-app');
    expect(fs.readdirSync(temporary)).toEqual([]);
    expect(spawnSync).not.toHaveBeenCalled();
  });

  it('supports prompting in an interactive terminal', async () => {
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: true });
    prompt.answer = path.join(temporary, 'prompted');
    await createTemplateApp({ install: false, git: false });
    expect(appManifest(prompt.answer).name).toBe('prompted');
  });

  it('preserves the caller directory and generated project when setup fails', async () => {
    const destination = path.join(temporary, 'generation-error');
    vi.mocked(spawnSync).mockImplementation((command, args) => {
      if (command === 'npm' && args?.[0] === 'run') return { ...success(), status: 1 };
      return success();
    });
    await expect(createTemplateApp({ directory: destination, git: false })).rejects.toThrow('npm exited with status 1');
    expect(process.cwd()).toBe(originalCwd);
    expect(appManifest(destination).name).toBe('generation-error');
  });
});
