import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRAMEWORK_PACKAGE, installSdk, migrateSdk, resolveInstalledFramework } from './npm-framework';

let root: string;
let sdk: string;
const json = (file: string, value: unknown): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};
const read = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
function makePackage(directory: string, version = '2.0.0'): void {
  json(path.join(directory, 'package.json'), { name: FRAMEWORK_PACKAGE, version, exports: { './package.json': './package.json' } });
  for (const name of ['hosanna-ui', 'hosanna-bridge-core']) {
    fs.mkdirSync(path.join(directory, 'src', name), { recursive: true });
    fs.writeFileSync(path.join(directory, 'src', name, 'proof.ts'), 'export {};\n');
  }
}
beforeEach(() => {
  root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'npm-framework-'));
  sdk = path.join(root, 'node_modules', FRAMEWORK_PACKAGE);
  json(path.join(root, 'package.json'), { name: 'test-app', devDependencies: { [FRAMEWORK_PACKAGE]: '2.0.0' } });
  json(path.join(root, 'hosanna.json'), { 'transpiler-version': '1.50.0' });
  makePackage(sdk);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
});
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); vi.restoreAllMocks(); });

describe('npm SDK integration', () => {
  it('preserves public source paths and follows an npm reinstall', async () => {
    await installSdk({ projectRoot: root });
    expect(fs.readlinkSync(path.join(root, 'hosanna-ui'))).toBe('node_modules/@tantawowa/hosanna-ui');
    expect(fs.readlinkSync(path.join(root, 'src/hosanna-ui'))).toBe('../hosanna-ui/src/hosanna-ui');
    fs.rmSync(sdk, { recursive: true });
    makePackage(sdk, '2.1.0');
    expect((await installSdk({ projectRoot: root })).version).toBe('2.1.0');
    expect(fs.readFileSync(path.join(root, 'src/hosanna-ui/proof.ts'), 'utf8')).toBe('export {};\n');
  });

  it('resolves npm local/link packages through their stable installed path', async () => {
    const checkout = path.join(root, 'checkout');
    makePackage(checkout);
    fs.rmSync(sdk, { recursive: true });
    fs.symlinkSync(checkout, sdk, 'dir');
    json(path.join(root, 'package.json'), { devDependencies: { [FRAMEWORK_PACKAGE]: 'file:./checkout' } });
    expect(resolveInstalledFramework(root).packageRoot).toBe(sdk);
    await installSdk({ projectRoot: root });
    expect(fs.realpathSync(path.join(root, 'hosanna-ui'))).toBe(fs.realpathSync(checkout));
  });

  it('requires the npm dependency to be declared and installed without fetching it', async () => {
    json(path.join(root, 'package.json'), { name: 'app' });
    await expect(installSdk({ projectRoot: root })).rejects.toThrow('must be declared');
    json(path.join(root, 'package.json'), { devDependencies: { [FRAMEWORK_PACKAGE]: '2.0.0' } });
    fs.rmSync(sdk, { recursive: true });
    await expect(installSdk({ projectRoot: root })).rejects.toThrow('npm install --save-dev --save-exact');
    expect(fs.existsSync(path.join(root, 'hosanna-ui'))).toBe(false);
  });

  it('accepts an equivalent absolute compatibility link and normalizes it', async () => {
    fs.symlinkSync(sdk, path.join(root, 'hosanna-ui'), 'dir');
    await installSdk({ projectRoot: root });
    expect(fs.readlinkSync(path.join(root, 'hosanna-ui'))).toBe('node_modules/@tantawowa/hosanna-ui');
  });

  it('leaves valid current npm scripts unchanged during ordinary integration', async () => {
    const file = path.join(root, 'package.json');
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const scripts = { generate: 'npx hst generate:all --rootFolder ./src', clean: 'node node_modules/@tantawowa/hosanna-tools/dist/cli.js generate:clean --rootFolder ./src' };
    json(file, { ...manifest, scripts });
    const before = fs.readFileSync(file, 'utf8');
    await installSdk({ projectRoot: root });
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  it('requires migration for old configuration or an old source root', async () => {
    json(path.join(root, 'hosanna.json'), { 'sdk-version': 'v1.43.0', 'transpiler-version': '1.50.0' });
    await expect(installSdk({ projectRoot: root })).rejects.toThrow('sdk:migrate');
    json(path.join(root, 'hosanna.json'), { 'transpiler-version': '1.50.0' });
    fs.mkdirSync(path.join(root, 'hosanna-ui'));
    await expect(installSdk({ projectRoot: root })).rejects.toThrow('sdk:migrate --replace-existing');
  });

  it('never replaces app-owned files at framework source paths', async () => {
    fs.mkdirSync(path.join(root, 'src/hosanna-ui'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src/hosanna-ui/app.ts'), 'mine');
    await expect(installSdk({ projectRoot: root })).rejects.toThrow('app-owned files');
    expect(fs.readFileSync(path.join(root, 'src/hosanna-ui/app.ts'), 'utf8')).toBe('mine');
    expect(fs.lstatSync(path.join(root, 'hosanna-ui'), { throwIfNoEntry: false })).toBeUndefined();
  });

  it('rejects npm links routed through an external legacy SDK symlink', async () => {
    const checkout = path.join(root, 'checkout');
    makePackage(checkout);
    fs.symlinkSync(checkout, path.join(root, 'hosanna-ui'), 'dir');
    fs.rmSync(sdk, { recursive: true });
    fs.symlinkSync(path.join(root, 'hosanna-ui'), sdk, 'dir');
    await expect(migrateSdk({ projectRoot: root, replaceExisting: true })).rejects.toThrow('resolves through');
    expect(fs.realpathSync(path.join(root, 'hosanna-ui'))).toBe(checkout);
  });

  it('allows separate npm and legacy links pointing directly to the same checkout', async () => {
    const checkout = path.join(root, 'checkout');
    makePackage(checkout);
    fs.symlinkSync(checkout, path.join(root, 'hosanna-ui'), 'dir');
    fs.rmSync(sdk, { recursive: true });
    fs.symlinkSync(checkout, sdk, 'dir');
    await migrateSdk({ projectRoot: root, replaceExisting: true });
    expect(fs.realpathSync(path.join(root, 'hosanna-ui'))).toBe(checkout);
  });

  it('rejects a package link into the SDK folder that migration would remove', () => {
    const oldRoot = path.join(root, 'hosanna-ui');
    fs.renameSync(sdk, oldRoot);
    fs.symlinkSync(oldRoot, sdk, 'dir');
    expect(() => resolveInstalledFramework(root)).toThrow('outside that folder');
  });
});

describe('npm SDK migration', () => {
  it('removes framework selection and private overrides while preserving compiler and app config', async () => {
    json(path.join(root, 'hosanna.json'), {
      'sdk-version': 'v1.43.0', 'git-url': 'old', branch: 'main', distribution: 'git', flavour: 'fullSource', platforms: [],
      'transpiler-version': '1.50.0', 'symlink-extra-folders': [], custom: true,
    });
    const override = path.join(root, '.git/hosanna-source-override.json');
    json(override, { schemaVersion: 1, mode: 'shared' });
    fs.mkdirSync(path.join(root, 'hosanna-ui'));
    fs.writeFileSync(path.join(root, 'hosanna-ui/old.txt'), 'old');
    await expect(migrateSdk({ projectRoot: root })).rejects.toThrow('--replace-existing');
    await migrateSdk({ projectRoot: root, replaceExisting: true });
    expect(read(path.join(root, 'hosanna.json'))).toEqual({ 'transpiler-version': '1.50.0', 'symlink-extra-folders': [], custom: true });
    expect(fs.existsSync(override)).toBe(false);
    expect(fs.realpathSync(path.join(root, 'hosanna-ui'))).toBe(fs.realpathSync(sdk));
    expect(fs.readFileSync(path.join(root, 'hosanna-ui.before-npm/old.txt'), 'utf8')).toBe('old');
    await installSdk({ projectRoot: root });
  });

  it('restores config, SDK, dependency manifests and private override when integration fails', async () => {
    const config = { distribution: 'keygen', 'sdk-version': 'v1.43.0', 'transpiler-version': '1.50.0' };
    json(path.join(root, 'hosanna.json'), config);
    const override = path.join(root, '.hosanna-tools/source.local.json');
    json(override, { schemaVersion: 1, mode: 'embedded' });
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    json(path.join(root, 'package.json'), { ...manifest, scripts: { install: 'hst install' } });
    const originalPackage = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
    fs.mkdirSync(path.join(root, 'hosanna-ui'));
    fs.writeFileSync(path.join(root, 'hosanna-ui/old.txt'), 'old');
    json(path.join(sdk, 'hosanna-consumer-dependencies.json'), { schemaVersion: 1, dependencies: { fflate: '0.8.2' }, devDependencies: {} });
    await expect(migrateSdk({
      projectRoot: root, replaceExisting: true,
      dependencyRunner: () => ({ status: 1 }),
    })).rejects.toThrow();
    expect(read(path.join(root, 'hosanna.json'))).toEqual(config);
    expect(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).toBe(originalPackage);
    expect(fs.readFileSync(path.join(root, 'hosanna-ui/old.txt'), 'utf8')).toBe('old');
    expect(read(override)).toEqual({ schemaVersion: 1, mode: 'embedded' });
    expect(fs.existsSync(path.join(root, 'hosanna-ui.before-npm'))).toBe(false);
  });

  it('migrates known script forms and keeps generated output in the app', async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    json(path.join(root, 'package.json'), { ...manifest, scripts: {
      generate: 'npm run generate:build-info && cd hosanna-ui && hst generate --rootFolder ./src && cd .. && hst generate --rootFolder ./src',
      watch: 'cd hosanna-ui && hst generate:all --rootFolder ./src && cd .. && hst generate:all --rootFolder ./src --watch',
      clean: 'cd hosanna-ui && hst clean --rootFolder ./src && cd .. && hst clean --rootFolder ./src ',
      install: 'hst install', update: 'hst framework:update', custom: 'node scripts/custom.mjs',
    } });
    await expect(installSdk({ projectRoot: root })).rejects.toThrow('sdk:migrate');
    await migrateSdk({ projectRoot: root });
    expect((read(path.join(root, 'package.json')) as { scripts: unknown }).scripts).toEqual({
      generate: 'npm run generate:build-info && hst generate:all --rootFolder ./src',
      watch: 'hst generate:all --rootFolder ./src --watch', clean: 'hst generate:clean --rootFolder ./src',
      install: 'hst sdk:install', update: 'npm update @tantawowa/hosanna-ui && hst sdk:install', custom: 'node scripts/custom.mjs',
    });
  });

  it.each([
    'hst config source shared --source-path ../checkout --install',
    'hst framework:update --force',
    'cd hosanna-ui && npm run generate',
    'npm --prefix hosanna-ui run generate',
    'hst generate:all --rootFolder ./hosanna-ui/src',
    'hst config set --sdk-version latest',
    'node node_modules/@tantawowa/hosanna-tools/dist/cli.js config source git',
  ])('reports unsupported migration script before changing files: %s', async script => {
    const file = path.join(root, 'package.json');
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    json(file, { ...manifest, scripts: { legacy: script } });
    const before = fs.readFileSync(file, 'utf8');
    await expect(migrateSdk({ projectRoot: root, replaceExisting: true })).rejects.toThrow('Update package.json scripts before SDK migration: legacy');
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(fs.lstatSync(path.join(root, 'hosanna-ui'), { throwIfNoEntry: false })).toBeUndefined();
  });

  it('does not remove a dirty Git checkout even with explicit replacement', async () => {
    const old = path.join(root, 'hosanna-ui');
    fs.mkdirSync(old);
    expect(spawnSync('git', ['init', old]).status).toBe(0);
    fs.writeFileSync(path.join(old, 'work.ts'), 'uncommitted');
    await expect(migrateSdk({ projectRoot: root, replaceExisting: true })).rejects.toThrow('uncommitted changes');
    expect(fs.readFileSync(path.join(old, 'work.ts'), 'utf8')).toBe('uncommitted');
  });

  it('unlinks an external checkout without modifying that checkout', async () => {
    const checkout = path.join(root, 'old-checkout');
    fs.mkdirSync(checkout);
    fs.writeFileSync(path.join(checkout, 'work.ts'), 'uncommitted');
    fs.symlinkSync(checkout, path.join(root, 'hosanna-ui'), 'dir');
    await migrateSdk({ projectRoot: root, replaceExisting: true });
    expect(fs.readFileSync(path.join(checkout, 'work.ts'), 'utf8')).toBe('uncommitted');
  });
});
