import fs from 'fs';
import os from 'os';
import path from 'path';
import * as semver from 'semver';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOSANNA_CONSUMER_DEPENDENCY_MANIFEST,
  auditProjectDependencies,
  reconcileProjectDependencies,
  type ProjectDependencyRunner,
} from './project-dependencies';

describe('Hosanna consumer dependency reconciliation', () => {
  let projectRoot: string;
  let frameworkRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-consumer-dependencies-'));
    frameworkRoot = path.join(projectRoot, 'hosanna-ui');
    fs.mkdirSync(frameworkRoot, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  function writeManifest(value: unknown): void {
    fs.writeFileSync(
      path.join(frameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
      `${JSON.stringify(value, null, 2)}\n`,
      'utf8',
    );
  }

  function writeRequirements(
    dependencies: Record<string, string> = {},
    devDependencies: Record<string, string> = {},
  ): void {
    writeManifest({ schemaVersion: 1, dependencies, devDependencies });
  }

  function writeAppPackage(value: Record<string, unknown>): void {
    fs.writeFileSync(path.join(projectRoot, 'package.json'), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  }

  function readAppPackage(): Record<string, unknown> {
    return JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as Record<string, unknown>;
  }

  function writeInstalledPackage(name: string, version: string): void {
    const packageRoot = path.join(projectRoot, 'node_modules', ...name.split('/'));
    fs.mkdirSync(packageRoot, { recursive: true });
    fs.writeFileSync(path.join(packageRoot, 'package.json'), JSON.stringify({ name, version }), 'utf8');
  }

  function successfulInstallRunner(calls: Array<{ command: string; args: string[]; cwd?: string }>): ProjectDependencyRunner {
    return (command, args, options) => {
      calls.push({ command, args, cwd: options.cwd?.toString() });
      const manifest = JSON.parse(fs.readFileSync(
        path.join(frameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
        'utf8',
      )) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      for (const [name, range] of Object.entries({
        ...(manifest.dependencies ?? {}),
        ...(manifest.devDependencies ?? {}),
      })) {
        writeInstalledPackage(name, semver.minVersion(range)!.version);
      }
      fs.writeFileSync(path.join(projectRoot, 'package-lock.json'), '{"lockfileVersion":3}\n', 'utf8');
      return { status: 0 };
    };
  }

  it('treats an old SDK without a consumer manifest as healthy and does not run npm', () => {
    const runner = vi.fn<ProjectDependencyRunner>();

    const audit = auditProjectDependencies(projectRoot, frameworkRoot);
    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(audit).toMatchObject({ manifestStatus: 'missing', requirements: [], ok: true });
    expect(result).toMatchObject({ success: true, status: 'no-requirements', installRan: false });
    expect(runner).not.toHaveBeenCalled();
  });

  it.each([
    [{ schemaVersion: 2, dependencies: {}, devDependencies: {} }, 'schemaVersion 1'],
    [{ schemaVersion: 1, dependencies: [], devDependencies: {} }, 'dependencies must be an object'],
    [{ schemaVersion: 1, dependencies: { lottie: 'not a range' }, devDependencies: {} }, 'invalid semver range'],
    [{ schemaVersion: 1, dependencies: { lottie: '>2 <1' }, devDependencies: {} }, 'invalid semver range'],
    [{ schemaVersion: 1, dependencies: {}, devDependencies: {}, extra: true }, 'unknown field'],
    [{ schemaVersion: 1, dependencies: { lottie: '^1.0.0' }, devDependencies: { lottie: '^1.0.0' } }, 'both sections'],
  ])('rejects malformed or unsupported SDK manifests', (manifest, message) => {
    writeManifest(manifest);

    const audit = auditProjectDependencies(projectRoot, frameworkRoot);

    expect(audit.manifestStatus).toBe('invalid');
    expect(audit.ok).toBe(false);
    expect(audit.errors.join('\n')).toContain(message);
  });

  it.each(['dependencies', 'devDependencies'])('requires the v1 %s field even when empty', missingSection => {
    const manifest: Record<string, unknown> = {
      schemaVersion: 1,
      dependencies: {},
      devDependencies: {},
    };
    delete manifest[missingSection];
    writeManifest(manifest);

    const audit = auditProjectDependencies(projectRoot, frameworkRoot);

    expect(audit.manifestStatus).toBe('invalid');
    expect(audit.errors.join('\n')).toContain(`must declare ${missingSection}`);
  });

  it('audits both the direct declaration and the root installation', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    writeAppPackage({ name: 'consumer' });

    const audit = auditProjectDependencies(projectRoot, frameworkRoot);

    expect(audit.declarationIssues).toEqual([
      expect.objectContaining({ kind: 'missing', name: 'lottie-web', requiredSection: 'dependencies' }),
    ]);
    expect(audit.installedIssues).toEqual([
      expect.objectContaining({ kind: 'missing', name: 'lottie-web' }),
    ]);
    expect(audit.repairable).toBe(true);
  });

  it('preserves only app ranges wholly contained by the framework range', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    writeAppPackage({ dependencies: { 'lottie-web': '^5.14.0' } });
    writeInstalledPackage('lottie-web', '5.14.2');
    expect(auditProjectDependencies(projectRoot, frameworkRoot).ok).toBe(true);

    writeAppPackage({ dependencies: { 'lottie-web': '^5.12.0' } });
    writeInstalledPackage('lottie-web', '5.13.2');
    const conflict = auditProjectDependencies(projectRoot, frameworkRoot);

    expect(conflict.declarationIssues).toEqual([
      expect.objectContaining({ kind: 'conflict', declaredRange: '^5.12.0', requiredRange: '^5.13.0' }),
    ]);
    expect(conflict.repairable).toBe(false);
  });

  it('rejects an empty app range even when semver subset reports it as contained', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    writeAppPackage({ dependencies: { 'lottie-web': '>2 <1' } });
    writeInstalledPackage('lottie-web', '5.13.2');

    const audit = auditProjectDependencies(projectRoot, frameworkRoot);

    expect(audit.declarationIssues).toEqual([
      expect.objectContaining({ kind: 'conflict', declaredRange: '>2 <1' }),
    ]);
    expect(audit.repairable).toBe(false);
  });

  it('fails when an installed root version is outside the SDK range even with a safe declaration', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ dependencies: { dayjs: '1.11.13' } });
    writeInstalledPackage('dayjs', '1.11.12');

    const audit = auditProjectDependencies(projectRoot, frameworkRoot);

    expect(audit.declarationIssues).toEqual([]);
    expect(audit.installedIssues).toEqual([
      expect.objectContaining({ kind: 'incompatible-version', installedVersion: '1.11.12' }),
    ]);
    expect(audit.ok).toBe(false);
  });

  it('accepts a compatible dev requirement declared in runtime dependencies', () => {
    writeRequirements({}, { '@types/example': '^2.0.0' });
    writeAppPackage({ dependencies: { '@types/example': '2.1.0' } });
    writeInstalledPackage('@types/example', '2.1.0');

    expect(auditProjectDependencies(projectRoot, frameworkRoot).ok).toBe(true);
  });

  it('moves a compatible runtime requirement out of optionalDependencies and preserves CRLF', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    fs.writeFileSync(
      path.join(projectRoot, 'package.json'),
      '{\r\n  "name": "consumer",\r\n  "optionalDependencies": {\r\n    "lottie-web": "^5.14.0"\r\n  }\r\n}\r\n',
      'utf8',
    );
    const calls: Array<{ command: string; args: string[]; cwd?: string }> = [];

    const result = reconcileProjectDependencies({
      projectRoot,
      frameworkRoot,
      runner: successfulInstallRunner(calls),
    });

    expect(result).toMatchObject({ success: true, status: 'repaired', installRan: true });
    expect(readAppPackage()).toMatchObject({ dependencies: { 'lottie-web': '^5.14.0' } });
    expect(readAppPackage()).not.toHaveProperty('optionalDependencies');
    const raw = fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8');
    expect(raw.replaceAll('\r\n', '')).not.toContain('\n');
    expect(raw.endsWith('\r\n')).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('removes a compatible duplicate optional declaration without replacing the direct range', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    writeAppPackage({
      dependencies: { 'lottie-web': '^5.14.0' },
      optionalDependencies: { 'lottie-web': '^5.15.0' },
    });
    const calls: Array<{ command: string; args: string[]; cwd?: string }> = [];

    const result = reconcileProjectDependencies({
      projectRoot,
      frameworkRoot,
      runner: successfulInstallRunner(calls),
    });

    expect(result.success).toBe(true);
    expect(readAppPackage()).toMatchObject({ dependencies: { 'lottie-web': '^5.14.0' } });
    expect(readAppPackage()).not.toHaveProperty('optionalDependencies');
  });

  it('blocks an incompatible optional declaration without changing files or running npm', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    writeAppPackage({ optionalDependencies: { 'lottie-web': '^5.12.0' } });
    const before = fs.readFileSync(path.join(projectRoot, 'package.json'));
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.errors.join('\n')).toContain('optionalDependencies');
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'))).toEqual(before);
    expect(runner).not.toHaveBeenCalled();
  });

  it('adds missing requirements, moves runtime requirements out of devDependencies, and runs one app-root npm install', () => {
    writeManifest({
      schemaVersion: 1,
      dependencies: { 'lottie-web': '^5.13.0', dayjs: '1.11.13' },
      devDependencies: { '@types/crypto-js': '^4.2.2' },
    });
    writeAppPackage({
      name: 'consumer',
      scripts: { build: 'keep-me' },
      dependencies: { existing: '^1.0.0' },
      devDependencies: { 'lottie-web': '^5.14.0' },
    });
    const calls: Array<{ command: string; args: string[]; cwd?: string }> = [];

    const result = reconcileProjectDependencies({
      projectRoot,
      frameworkRoot,
      runner: successfulInstallRunner(calls),
    });

    expect(result).toMatchObject({
      success: true,
      status: 'repaired',
      packageJsonChanged: true,
      installRan: true,
      rolledBack: false,
    });
    expect(calls).toEqual([{ command: 'npm', args: ['install', '--include=dev'], cwd: projectRoot }]);
    expect(readAppPackage()).toMatchObject({
      scripts: { build: 'keep-me' },
      dependencies: {
        existing: '^1.0.0',
        'lottie-web': '^5.14.0',
        dayjs: '1.11.13',
      },
      devDependencies: { '@types/crypto-js': '^4.2.2' },
    });
    expect(result.auditAfter.ok).toBe(true);
  });

  it('runs npm once without rewriting package.json when only installation is missing', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer', dependencies: { dayjs: '1.11.13' } });
    const before = fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8');
    const calls: Array<{ command: string; args: string[]; cwd?: string }> = [];

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner: successfulInstallRunner(calls) });

    expect(result).toMatchObject({ success: true, packageJsonChanged: false, installRan: true });
    expect(calls).toHaveLength(1);
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).toBe(before);
  });

  it('does not run npm when declarations and installed versions are healthy', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ dependencies: { dayjs: '1.11.13' } });
    writeInstalledPackage('dayjs', '1.11.13');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: true, status: 'healthy', installRan: false });
    expect(runner).not.toHaveBeenCalled();
  });

  it('does not overwrite incompatible app ranges or invoke npm', () => {
    writeRequirements({ 'lottie-web': '^5.13.0' });
    writeAppPackage({ dependencies: { 'lottie-web': '^5.12.0' } });
    writeInstalledPackage('lottie-web', '5.12.2');
    const before = fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.errors.join('\n')).toContain('not safely contained');
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).toBe(before);
    expect(runner).not.toHaveBeenCalled();
  });

  it.each(['yarn.lock', 'pnpm-lock.yaml', 'bun.lockb'])('blocks npm mutation when %s is present', lockfile => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer' });
    fs.writeFileSync(path.join(projectRoot, lockfile), 'foreign lock', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.errors.join('\n')).toContain(lockfile);
    expect(runner).not.toHaveBeenCalled();
  });

  it('blocks mutation in a nested workspace instead of touching an unsnapshotted ancestor lock', () => {
    const workspaceRoot = projectRoot;
    const nestedProjectRoot = path.join(workspaceRoot, 'packages', 'consumer');
    const nestedFrameworkRoot = path.join(nestedProjectRoot, 'hosanna-ui');
    fs.mkdirSync(nestedFrameworkRoot, { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, '.git'));
    fs.writeFileSync(
      path.join(workspaceRoot, 'package.json'),
      '{"private":true,"workspaces":["packages/*"],"packageManager":"npm@10.0.0"}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(workspaceRoot, 'package-lock.json'), '{"lockfileVersion":3}\n', 'utf8');
    fs.writeFileSync(
      path.join(nestedFrameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
      '{"schemaVersion":1,"dependencies":{"dayjs":"1.11.13"},"devDependencies":{}}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(nestedProjectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({
      projectRoot: nestedProjectRoot,
      frameworkRoot: nestedFrameworkRoot,
      runner,
    });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.auditBefore.packageManagerRoot).toBe(workspaceRoot);
    expect(result.errors.join('\n')).toContain('belongs to package-manager root');
    expect(runner).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(workspaceRoot, 'package-lock.json'), 'utf8')).toBe('{"lockfileVersion":3}\n');
  });

  it('does not treat a nested Git checkout as a package-manager boundary', () => {
    const workspaceRoot = projectRoot;
    const nestedProjectRoot = path.join(workspaceRoot, 'packages', 'consumer');
    const nestedFrameworkRoot = path.join(nestedProjectRoot, 'hosanna-ui');
    fs.mkdirSync(path.join(nestedProjectRoot, '.git'), { recursive: true });
    fs.mkdirSync(nestedFrameworkRoot, { recursive: true });
    fs.writeFileSync(
      path.join(workspaceRoot, 'package.json'),
      '{"private":true,"workspaces":["packages/*"],"packageManager":"npm@10.0.0"}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(workspaceRoot, 'package-lock.json'), '{"lockfileVersion":3}\n', 'utf8');
    fs.writeFileSync(
      path.join(nestedFrameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
      '{"schemaVersion":1,"dependencies":{"dayjs":"1.11.13"},"devDependencies":{}}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(nestedProjectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({
      projectRoot: nestedProjectRoot,
      frameworkRoot: nestedFrameworkRoot,
      runner,
    });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.auditBefore.packageManagerRoot).toBe(workspaceRoot);
    expect(runner).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(workspaceRoot, 'package-lock.json'), 'utf8')).toBe('{"lockfileVersion":3}\n');
  });

  it('blocks descendants of a pnpm workspace with an inline packages list', () => {
    const workspaceRoot = projectRoot;
    const nestedProjectRoot = path.join(workspaceRoot, 'packages', 'consumer');
    const nestedFrameworkRoot = path.join(nestedProjectRoot, 'hosanna-ui');
    fs.mkdirSync(nestedFrameworkRoot, { recursive: true });
    fs.writeFileSync(path.join(workspaceRoot, 'pnpm-workspace.yaml'), "packages: ['packages/*']\n", 'utf8');
    fs.writeFileSync(
      path.join(nestedFrameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
      '{"schemaVersion":1,"dependencies":{"dayjs":"1.11.13"},"devDependencies":{}}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(nestedProjectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({
      projectRoot: nestedProjectRoot,
      frameworkRoot: nestedFrameworkRoot,
      runner,
    });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.auditBefore.packageManagerRoot).toBe(workspaceRoot);
    expect(runner).not.toHaveBeenCalled();
  });

  it('does not treat an unrelated ancestor package lock as a workspace root', () => {
    const repositoryRoot = projectRoot;
    const nestedProjectRoot = path.join(repositoryRoot, 'examples', 'consumer');
    const nestedFrameworkRoot = path.join(nestedProjectRoot, 'hosanna-ui');
    fs.mkdirSync(nestedFrameworkRoot, { recursive: true });
    fs.mkdirSync(path.join(repositoryRoot, '.git'));
    fs.writeFileSync(
      path.join(repositoryRoot, 'package.json'),
      '{"name":"unrelated-root","packageManager":"npm@10.0.0"}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(repositoryRoot, 'package-lock.json'), '{"lockfileVersion":3}\n', 'utf8');
    fs.writeFileSync(
      path.join(nestedFrameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
      '{"schemaVersion":1,"dependencies":{"dayjs":"1.11.13"},"devDependencies":{}}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(nestedProjectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>((_command, _args, options) => {
      const installedRoot = path.join(String(options.cwd), 'node_modules', 'dayjs');
      fs.mkdirSync(installedRoot, { recursive: true });
      fs.writeFileSync(path.join(installedRoot, 'package.json'), '{"name":"dayjs","version":"1.11.13"}\n', 'utf8');
      return { status: 0 };
    });

    const result = reconcileProjectDependencies({
      projectRoot: nestedProjectRoot,
      frameworkRoot: nestedFrameworkRoot,
      runner,
    });

    expect(result).toMatchObject({ success: true, status: 'repaired', installRan: true });
    expect(result.auditBefore.packageManagerRoot).toBeUndefined();
    expect(runner).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(path.join(repositoryRoot, 'package-lock.json'), 'utf8')).toBe('{"lockfileVersion":3}\n');
  });

  it('accepts a manually installed dependency hoisted to the matching workspace root', () => {
    const workspaceRoot = projectRoot;
    const nestedProjectRoot = path.join(workspaceRoot, 'packages', 'consumer');
    const nestedFrameworkRoot = path.join(nestedProjectRoot, 'hosanna-ui');
    fs.mkdirSync(nestedFrameworkRoot, { recursive: true });
    fs.writeFileSync(
      path.join(workspaceRoot, 'package.json'),
      '{"private":true,"workspaces":["packages/*"]}\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(nestedFrameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST),
      '{"schemaVersion":1,"dependencies":{"dayjs":"1.11.13"},"devDependencies":{}}\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(nestedProjectRoot, 'package.json'),
      '{"name":"consumer","dependencies":{"dayjs":"1.11.13"}}\n',
      'utf8',
    );
    const hoistedPackage = path.join(workspaceRoot, 'node_modules', 'dayjs');
    fs.mkdirSync(hoistedPackage, { recursive: true });
    fs.writeFileSync(path.join(hoistedPackage, 'package.json'), '{"name":"dayjs","version":"1.11.13"}\n', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({
      projectRoot: nestedProjectRoot,
      frameworkRoot: nestedFrameworkRoot,
      runner,
    });

    expect(result).toMatchObject({ success: true, status: 'healthy', installRan: false });
    expect(result.auditBefore.packageManagerRoot).toBe(workspaceRoot);
    expect(result.auditBefore.installedIssues).toEqual([]);
    expect(runner).not.toHaveBeenCalled();
  });

  it('allows npm-shrinkwrap.json because it is owned by npm', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer' });
    fs.writeFileSync(path.join(projectRoot, 'npm-shrinkwrap.json'), '{"lockfileVersion":3}\n', 'utf8');
    const calls: Array<{ command: string; args: string[]; cwd?: string }> = [];

    const result = reconcileProjectDependencies({
      projectRoot,
      frameworkRoot,
      runner: successfulInstallRunner(calls),
    });

    expect(result.success).toBe(true);
    expect(result.auditBefore.foreignLockfiles).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it.each(['package-lock.json', 'npm-shrinkwrap.json'])(
    'blocks repair when %s is a symlink instead of mutating its target',
    lockfileName => {
      writeRequirements({ dayjs: '1.11.13' });
      writeAppPackage({ name: 'consumer' });
      const targetPath = path.join(projectRoot, `${lockfileName}.external-target`);
      fs.writeFileSync(targetPath, '{"original":true}\n', 'utf8');
      fs.symlinkSync(path.basename(targetPath), path.join(projectRoot, lockfileName));
      const runner = vi.fn<ProjectDependencyRunner>();

      const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

      expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
      expect(result.errors.join('\n')).toContain('symlinked project file');
      expect(fs.lstatSync(path.join(projectRoot, lockfileName)).isSymbolicLink()).toBe(true);
      expect(fs.readFileSync(targetPath, 'utf8')).toBe('{"original":true}\n');
      expect(runner).not.toHaveBeenCalled();
    },
  );

  it('blocks repair when package.json is a symlink instead of mutating its target', () => {
    writeRequirements({ dayjs: '1.11.13' });
    const targetPath = path.join(projectRoot, 'package.external-target.json');
    fs.writeFileSync(targetPath, '{"name":"consumer"}\n', 'utf8');
    fs.symlinkSync(path.basename(targetPath), path.join(projectRoot, 'package.json'));
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.errors.join('\n')).toContain('symlinked project file');
    expect(fs.lstatSync(path.join(projectRoot, 'package.json')).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(targetPath, 'utf8')).toBe('{"name":"consumer"}\n');
    expect(runner).not.toHaveBeenCalled();
  });

  it('allows a healthy foreign-package-manager project without mutating it', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ packageManager: 'pnpm@10.0.0', dependencies: { dayjs: '1.11.13' } });
    writeInstalledPackage('dayjs', '1.11.13');
    fs.writeFileSync(path.join(projectRoot, 'pnpm-lock.yaml'), 'lockfileVersion: 9', 'utf8');
    const runner = vi.fn<ProjectDependencyRunner>();

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: true, status: 'healthy', installRan: false });
    expect(runner).not.toHaveBeenCalled();
  });

  it('reports a missing or invalid consumer package without creating one', () => {
    writeRequirements({ dayjs: '1.11.13' });
    expect(auditProjectDependencies(projectRoot, frameworkRoot).errors.join('\n')).toContain('package.json is missing');

    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{broken', 'utf8');
    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner: vi.fn<ProjectDependencyRunner>() });

    expect(result).toMatchObject({ success: false, status: 'blocked', installRan: false });
    expect(result.errors.join('\n')).toContain('package.json is invalid');
  });

  it('rolls back package.json and an existing package-lock.json when npm fails', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer', scripts: { test: 'keep' } });
    const originalPackage = fs.readFileSync(path.join(projectRoot, 'package.json'));
    const originalLock = Buffer.from('{"original":true}\n');
    fs.writeFileSync(path.join(projectRoot, 'package-lock.json'), originalLock);
    const runner: ProjectDependencyRunner = (_command, _args, options) => {
      fs.writeFileSync(path.join(options.cwd!.toString(), 'package-lock.json'), '{"changed":true}\n');
      return { status: 42 };
    };

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result).toMatchObject({ success: false, status: 'failed', installRan: true, rolledBack: true });
    expect(result.errors.join('\n')).toContain('exit code 42');
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'))).toEqual(originalPackage);
    expect(fs.readFileSync(path.join(projectRoot, 'package-lock.json'))).toEqual(originalLock);
  });

  it('removes an npm-created package-lock during rollback when none existed before', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer' });
    const runner: ProjectDependencyRunner = (_command, _args, options) => {
      fs.writeFileSync(path.join(options.cwd!.toString(), 'package-lock.json'), '{}\n');
      return { status: null, error: new Error('spawn failed') };
    };

    const result = reconcileProjectDependencies({ projectRoot, frameworkRoot, runner });

    expect(result.rolledBack).toBe(true);
    expect(fs.existsSync(path.join(projectRoot, 'package-lock.json'))).toBe(false);
  });

  it('rolls files back if npm exits successfully without satisfying the installed audit', () => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer' });
    const before = fs.readFileSync(path.join(projectRoot, 'package.json'));

    const result = reconcileProjectDependencies({
      projectRoot,
      frameworkRoot,
      runner: () => ({ status: 0 }),
    });

    expect(result).toMatchObject({ success: false, status: 'failed', rolledBack: true });
    expect(result.errors.join('\n')).toContain('audit still failed');
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'))).toEqual(before);
  });

  it.each([
    { failure: 'runner', existing: true },
    { failure: 'runner', existing: false },
    { failure: 'post-audit', existing: true },
    { failure: 'post-audit', existing: false },
  ] as const)('restores npm-shrinkwrap.json on $failure failure (existing: $existing)', ({ failure, existing }) => {
    writeRequirements({ dayjs: '1.11.13' });
    writeAppPackage({ name: 'consumer' });
    const shrinkwrapPath = path.join(projectRoot, 'npm-shrinkwrap.json');
    const original = Buffer.from('{"lockfileVersion":3,"original":true}\n');
    if (existing) fs.writeFileSync(shrinkwrapPath, original);

    const result = reconcileProjectDependencies({
      projectRoot,
      frameworkRoot,
      runner: (_command, _args, options) => {
        fs.writeFileSync(path.join(String(options.cwd), 'npm-shrinkwrap.json'), '{"changed":true}\n');
        return failure === 'runner' ? { status: 23 } : { status: 0 };
      },
    });

    expect(result).toMatchObject({ success: false, status: 'failed', rolledBack: true });
    if (existing) expect(fs.readFileSync(shrinkwrapPath)).toEqual(original);
    else expect(fs.existsSync(shrinkwrapPath)).toBe(false);
  });
});
