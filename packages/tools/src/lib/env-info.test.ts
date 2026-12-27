import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import * as child_process from 'child_process';
import {
  allEnvChecksPass, collectEnvInfo, evaluateEnv, fixAllEnvironmentIssues,
  formatEnvReport, formatEnvReportWithChecks,
} from './env-info';
import { installCompiler } from '../updater/compiler-installer';

vi.mock('child_process', async () => {
  const actual = await vi.importActual<typeof child_process>('child_process');
  return { ...actual, spawnSync: vi.fn() };
});
vi.mock('../updater/compiler-installer', async () => ({ ...await vi.importActual('../updater/compiler-installer'), installCompiler: vi.fn() }));

const FRAMEWORK = '@tantawowa/hosanna-ui';
const sourceFolders = ['hosanna-ui', 'hosanna-bridge-core', 'hosanna-bridge-http', 'hosanna-bridge-lib', 'hosanna-bridge-targets', 'hosanna-list'];
function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

describe('env-info', () => {
  const tmpDir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'env-info-'));
  const packageRoot = path.join(tmpDir, 'node_modules', FRAMEWORK);
  const hosannaUiDir = path.join(tmpDir, 'hosanna-ui');
  const hosannaJsonPath = path.join(tmpDir, 'hosanna.json');

  beforeEach(() => {
    writeJson(path.join(tmpDir, 'package.json'), { name: 'consumer', devDependencies: { [FRAMEWORK]: '2.0.0' } });
    writeJson(path.join(packageRoot, 'package.json'), { name: FRAMEWORK, version: '2.0.0' });
    writeJson(path.join(packageRoot, 'hosanna-consumer-dependencies.json'), { schemaVersion: 1, dependencies: {}, devDependencies: {} });
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    for (const folder of sourceFolders) {
      fs.mkdirSync(path.join(packageRoot, 'src', folder), { recursive: true });
      fs.symlinkSync(`../hosanna-ui/src/${folder}`, path.join(tmpDir, 'src', folder), 'dir');
    }
    fs.symlinkSync(path.relative(tmpDir, packageRoot), hosannaUiDir, 'dir');
    writeJson(hosannaJsonPath, { 'transpiler-version': '0.21.2' });
    fs.mkdirSync(path.join(tmpDir, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'bin/hsc'), 'test executable');
    vi.mocked(child_process.spawnSync).mockImplementation((command: string) => ({
      status: command === 'npm' ? 1 : 0,
      stdout: command === 'npm' ? '' : 'hosanna-transpiler: Version: 0.21.2\n',
      stderr: '',
    } as ReturnType<typeof child_process.spawnSync>));
  });

  afterEach(() => {
    vi.resetAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('collects the framework from the app npm dependency and passes healthy checks', () => {
    const info = collectEnvInfo(tmpDir);
    expect(info.frameworkDistribution).toBe('npm');
    expect(info.frameworkRoot).toBe(packageRoot);
    expect(info.hosannaFrameworkVersion).toBe('2.0.0');
    expect(info.frameworkRootLinkValid).toBe(true);
    expect(info.hscVersion).toBe('0.21.2');
    expect(allEnvChecksPass(info)).toBe(true);
    expect(formatEnvReport(info)).toContain(`Framework package: ${packageRoot}`);
    expect(formatEnvReportWithChecks(info)).toContain('Framework source: npm');
  });

  it('passes npm compiler checks without hosanna.json and ignores a stale local binary', () => {
    fs.rmSync(hosannaJsonPath);
    writeJson(path.join(tmpDir, 'package.json'), { devDependencies: { [FRAMEWORK]: '2.0.0', '@tantawowa/hsc': '0.21.2' } });
    const compilerRoot = path.join(tmpDir, 'node_modules/@tantawowa/hsc');
    writeJson(path.join(compilerRoot, 'package.json'), { name: '@tantawowa/hsc', version: '0.21.2', bin: { hsc: 'bin/hsc.cjs' } });
    fs.mkdirSync(path.join(compilerRoot, 'bin'));
    fs.writeFileSync(path.join(compilerRoot, 'bin/hsc.cjs'), 'launcher');
    const info = collectEnvInfo(tmpDir);
    expect(info.hscInstallType).toBe('npm');
    expect(info.compiler.installedPath).toBe(path.join(compilerRoot, 'bin/hsc.cjs'));
    expect(allEnvChecksPass(info)).toBe(true);
    writeJson(hosannaJsonPath, { 'transpiler-version': '0.20.0', 'symlink-extra-folders': [] });
    expect(evaluateEnv(collectEnvInfo(tmpDir)).find(check => check.name === 'compiler npm package')).toMatchObject({ ok: false, found: expect.stringContaining('Obsolete hosanna.json') });
  });

  it('requires the compiler declaration for a Roku host even if an old binary runs', () => {
    fs.rmSync(hosannaJsonPath);
    writeJson(path.join(tmpDir, 'platforms/hsconfig-roku.json'), {});
    const info = collectEnvInfo(tmpDir);
    expect(evaluateEnv(info).find(check => check.name === 'compiler configuration')).toMatchObject({ ok: false });
    expect(allEnvChecksPass(info)).toBe(false);
  });

  it('allows a source-only TypeScript library without a compiler or hosanna.json', () => {
    fs.rmSync(hosannaJsonPath);
    fs.rmSync(path.join(tmpDir, 'bin'), { recursive: true });
    writeJson(path.join(tmpDir, 'package.json'), { types: './dist/index.d.ts', exports: { './source': './src/index.ts' }, scripts: { build: 'tsc --project tsconfig.json' }, devDependencies: { [FRAMEWORK]: '2.0.0' } });
    vi.mocked(child_process.spawnSync).mockReturnValue({ status: 1, stdout: '', stderr: '' } as ReturnType<typeof child_process.spawnSync>);
    const info = collectEnvInfo(tmpDir);
    expect(info.compilerRequired).toBe(false);
    expect(allEnvChecksPass(info)).toBe(true);
  });

  it('does not accept a global compiler when an npm compiler is missing', () => {
    fs.rmSync(hosannaJsonPath);
    writeJson(path.join(tmpDir, 'package.json'), { devDependencies: { [FRAMEWORK]: '2.0.0', '@tantawowa/hsc': '0.21.2' } });
    const info = collectEnvInfo(tmpDir);
    expect(info.hscInstallType).toBe('none');
    expect(evaluateEnv(info).find(check => check.name === 'compiler npm package')).toMatchObject({ ok: false });
    expect(vi.mocked(child_process.spawnSync).mock.calls.some(([command]) => command === 'hsc')).toBe(false);
  });

  it('reports invalid hosanna.json shapes without crashing diagnostics', () => {
    writeJson(hosannaJsonPath, 'invalid configuration');
    const info = collectEnvInfo(tmpDir);
    expect(info.hosannaJson).toBeNull();
    expect(evaluateEnv(info).find(check => check.name === 'hosanna.json present')).toMatchObject({ ok: false });
  });

  it('reports missing npm installation instead of accepting a legacy SDK directory', () => {
    fs.unlinkSync(hosannaUiDir);
    fs.renameSync(packageRoot, hosannaUiDir);
    const info = collectEnvInfo(tmpDir);
    expect(info.frameworkDistribution).toBe('missing');
    expect(info.hosannaFrameworkVersion).toBe('unknown');
    expect(evaluateEnv(info).find(check => check.name === 'framework npm package')).toMatchObject({ ok: false });
    expect(info.frameworkInstallError).toContain(FRAMEWORK);
  });

  it('requires an app package declaration even when a package is present', () => {
    writeJson(path.join(tmpDir, 'package.json'), { name: 'consumer' });
    const info = collectEnvInfo(tmpDir);
    expect(info.frameworkDistribution).toBe('missing');
    expect(info.frameworkInstallError).toContain('must be declared');
  });

  it('reports npm guidance without downloading a missing framework during env fix', async () => {
    fs.rmSync(packageRoot, { recursive: true });
    const sdkInstaller = vi.fn();
    const result = await fixAllEnvironmentIssues(tmpDir, { sdkInstaller });
    expect(result.success).toBe(false);
    expect(result.remainingIssues.join(' ')).toContain('npm ci');
    expect(sdkInstaller).not.toHaveBeenCalled();
    expect(vi.mocked(child_process.spawnSync).mock.calls.some(([command]) => command === 'git')).toBe(false);
  });

  it('checks the compatibility link against the logical npm package path', () => {
    fs.unlinkSync(hosannaUiDir);
    fs.symlinkSync('node_modules/wrong-package', hosannaUiDir, 'dir');
    const info = collectEnvInfo(tmpDir);
    expect(info.hosannaFrameworkVersion).toBe('2.0.0');
    expect(info.frameworkRootLinkValid).toBe(false);
    expect(evaluateEnv(info).find(check => check.name === 'hosanna-ui root install')).toMatchObject({ ok: false });
  });

  it('repairs a missing compatibility link using the installed npm package', async () => {
    fs.unlinkSync(hosannaUiDir);
    const result = await fixAllEnvironmentIssues(tmpDir);
    expect(result.success).toBe(true);
    expect(result.actionsTaken.map(action => action.type)).toEqual(['sdk']);
    expect(fs.readlinkSync(hosannaUiDir)).toBe(path.relative(tmpDir, packageRoot));
    expect(allEnvChecksPass(collectEnvInfo(tmpDir))).toBe(true);
  });

  it('does not overwrite an existing legacy checkout during automatic repair', async () => {
    fs.unlinkSync(hosannaUiDir);
    fs.mkdirSync(hosannaUiDir);
    fs.writeFileSync(path.join(hosannaUiDir, 'local-work.ts'), 'retained');
    const result = await fixAllEnvironmentIssues(tmpDir);
    expect(result.success).toBe(false);
    expect(result.remainingIssues.join(' ')).toContain('sdk:migrate');
    expect(fs.readFileSync(path.join(hosannaUiDir, 'local-work.ts'), 'utf8')).toBe('retained');
  });

  it('reports removed framework fields as migration work without checking Git or Keygen', async () => {
    writeJson(hosannaJsonPath, { 'sdk-version': 'LOCAL_SDK', branch: 'main', distribution: 'keygen', 'transpiler-version': '0.21.2' });
    const info = collectEnvInfo(tmpDir);
    expect(info.frameworkDistribution).toBe('npm');
    const checks = evaluateEnv(info);
    expect(checks.find(check => check.name === 'framework configuration')).toMatchObject({ ok: false });
    expect(checks.some(check => /branch|keygen|sdk-version/.test(check.name))).toBe(false);
    expect(formatEnvReportWithChecks(info)).not.toContain('takes precedence');
    const result = await fixAllEnvironmentIssues(tmpDir);
    expect(result.remainingIssues.join(' ')).toContain('sdk:migrate');
    expect(vi.mocked(child_process.spawnSync).mock.calls.some(([command]) => command === 'git')).toBe(false);
  });

  it('requires migration when a private source override remains', () => {
    writeJson(path.join(tmpDir, '.hosanna-tools/source.local.json'), { mode: 'shared', sourcePath: '../source' });
    const info = collectEnvInfo(tmpDir);
    expect(info.legacySourceOverridePresent).toBe(true);
    expect(evaluateEnv(info).find(check => check.name === 'framework configuration')).toMatchObject({ ok: false });
  });

  it('recognizes a framework source checkout by its own package and source layout', () => {
    fs.unlinkSync(hosannaUiDir);
    fs.rmSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.renameSync(path.join(packageRoot, 'src'), path.join(tmpDir, 'src'));
    fs.copyFileSync(path.join(packageRoot, 'hosanna-consumer-dependencies.json'), path.join(tmpDir, 'hosanna-consumer-dependencies.json'));
    writeJson(path.join(tmpDir, 'package.json'), { name: FRAMEWORK, private: true, version: '2.0.0' });
    const info = collectEnvInfo(tmpDir);
    expect(info.frameworkDistribution).toBe('source');
    expect(info.frameworkRoot).toBe(tmpDir);
    expect(info.symlinkAudit).toBeNull();
    expect(allEnvChecksPass(info)).toBe(true);
  });

  it('does not mistake an app with framework source links for a source checkout', () => {
    writeJson(path.join(tmpDir, 'package.json'), { name: FRAMEWORK, devDependencies: { [FRAMEWORK]: '2.0.0' } });
    expect(collectEnvInfo(tmpDir).frameworkDistribution).toBe('npm');
  });

  it('supports a locally linked npm package through the same compatibility link', () => {
    const localPackage = path.join(tmpDir, 'local-package');
    fs.renameSync(packageRoot, localPackage);
    fs.symlinkSync(path.relative(path.dirname(packageRoot), localPackage), packageRoot, 'dir');
    const info = collectEnvInfo(tmpDir);
    expect(info.frameworkDistribution).toBe('npm');
    expect(info.frameworkRoot).toBe(packageRoot);
    expect(info.frameworkRootLinkValid).toBe(true);
  });

  it('requires consumer dependency metadata in the npm package', () => {
    fs.unlinkSync(path.join(packageRoot, 'hosanna-consumer-dependencies.json'));
    expect(evaluateEnv(collectEnvInfo(tmpDir)).find(check => check.name === 'consumer dependencies')).toMatchObject({ ok: false, found: 'missing' });
  });

  it('does not report successful repair for a package missing dependency metadata', async () => {
    fs.unlinkSync(path.join(packageRoot, 'hosanna-consumer-dependencies.json'));
    const result = await fixAllEnvironmentIssues(tmpDir);
    expect(result.success).toBe(false);
    expect(result.remainingIssues.join(' ')).toContain('Reinstall it with npm');
  });

  it('audits and repairs consumer dependencies in the app', async () => {
    writeJson(path.join(packageRoot, 'hosanna-consumer-dependencies.json'), { schemaVersion: 1, dependencies: { dayjs: '1.11.13' }, devDependencies: {} });
    expect(evaluateEnv(collectEnvInfo(tmpDir)).find(check => check.name === 'consumer dependencies')).toMatchObject({ ok: false });
    const calls: Array<{ command: string; args: string[]; cwd?: string }> = [];
    const result = await fixAllEnvironmentIssues(tmpDir, {
      dependencyRunner: (command, args, options) => {
        calls.push({ command, args, cwd: options.cwd?.toString() });
        writeJson(path.join(tmpDir, 'node_modules/dayjs/package.json'), { version: '1.11.13' });
        return { status: 0 };
      },
    });
    expect(result.success).toBe(true);
    expect(calls).toEqual([{ command: 'npm', args: ['install'], cwd: tmpDir }]);
    expect(allEnvChecksPass(collectEnvInfo(tmpDir))).toBe(true);
  });

  it('repairs generated source links without reinstalling the framework', async () => {
    fs.unlinkSync(path.join(tmpDir, 'src/hosanna-ui'));
    const sdkInstaller = vi.fn();
    const result = await fixAllEnvironmentIssues(tmpDir, { sdkInstaller });
    expect(result.success).toBe(true);
    expect(result.actionsTaken.map(action => action.type)).toEqual(['symlinks']);
    expect(sdkInstaller).not.toHaveBeenCalled();
    expect(fs.readlinkSync(path.join(tmpDir, 'src/hosanna-ui'))).toBe('../hosanna-ui/src/hosanna-ui');
  });

  it('preserves app-owned directories that block framework source links', async () => {
    fs.unlinkSync(path.join(tmpDir, 'src/hosanna-ui'));
    fs.mkdirSync(path.join(tmpDir, 'src/hosanna-ui'));
    fs.writeFileSync(path.join(tmpDir, 'src/hosanna-ui/local.ts'), 'retained');
    const result = await fixAllEnvironmentIssues(tmpDir);
    expect(result.success).toBe(false);
    expect(fs.readFileSync(path.join(tmpDir, 'src/hosanna-ui/local.ts'), 'utf8')).toBe('retained');
  });

  it('reports missing source folders and the active symlink registry', () => {
    fs.rmSync(path.join(packageRoot, 'src/hosanna-list'), { recursive: true });
    const info = collectEnvInfo(tmpDir);
    expect(info.issues.some(issue => issue.includes('src/hosanna-list'))).toBe(true);
    expect(formatEnvReportWithChecks(info)).toContain('Framework symlinks (registry 1.0.0, built-in)');
  });

  it('retains configured compiler installation behavior', async () => {
    writeJson(hosannaJsonPath, { 'transpiler-version': '0.22.3' });
    vi.mocked(installCompiler).mockResolvedValue({ status: 'downloaded', message: 'compiler installed' });
    const result = await fixAllEnvironmentIssues(tmpDir);
    expect(installCompiler).toHaveBeenCalledWith(undefined, { force: false, sudo: false, cwd: tmpDir });
    expect(result.actionsTaken.map(action => action.type)).toEqual(['transpiler']);
  });

  it('retains global hst installation diagnostics', () => {
    const info = { ...collectEnvInfo(tmpDir), hstInstallType: 'global' as const };
    expect(evaluateEnv(info).find(check => check.name === 'hst installation type')).toMatchObject({ ok: false });
  });

  describe('hsc detection and installation type enforcement', () => {
    const binDir = path.join(tmpDir, 'bin');
    const localHscPath = path.join(binDir, 'hsc');

    beforeEach(() => {
      fs.mkdirSync(binDir, { recursive: true });
    });

    it('prefers local hsc over global hsc when both exist', () => {
      // Create local hsc that works
      fs.writeFileSync(localHscPath, '#!/bin/bash\necho "hosanna-transpiler: Version: 0.22.3"', 'utf8');
      fs.chmodSync(localHscPath, 0o755);

      // Mock global hsc also working
      vi.mocked(child_process.spawnSync)
        .mockImplementation((command: string, args?: readonly string[]) => {
          if (command === localHscPath) {
            return { status: 0, stdout: 'hosanna-transpiler: Version: 0.22.3\n' } as unknown as ReturnType<typeof child_process.spawnSync>;
          } else if (command === 'hsc') {
            return { status: 0, stdout: 'hosanna-transpiler: Version: 0.21.2\n' } as unknown as ReturnType<typeof child_process.spawnSync>;
          }
          return { status: 1, stdout: '', stderr: '' } as unknown as ReturnType<typeof child_process.spawnSync>;
        });

      const info = collectEnvInfo(tmpDir);
      expect(info.hscInstallType).toBe('local');
      expect(info.hscSemver).toBe('0.22.3');
    });

    it('parses local hsc version from wrapper output with a banner', () => {
      vi.mocked(child_process.spawnSync)
        .mockImplementation((command: string) => {
          if (command === localHscPath) {
            return {
              status: 0,
              stdout: [
                '################################################################################',
                '##                    >>>>>  U S I N G   L O C A L   H S C  <<<<<             ##',
                '################################################################################',
                'hosanna-transpiler: Version: 1.33.0',
              ].join('\n'),
            } as unknown as ReturnType<typeof child_process.spawnSync>;
          }
          return { status: 1, stdout: '', stderr: '' } as unknown as ReturnType<typeof child_process.spawnSync>;
        });

      const info = collectEnvInfo(tmpDir);
      expect(info.hscInstallType).toBe('local');
      expect(info.hscVersion).toBe('1.33.0');
      expect(info.hscSemver).toBe('1.33.0');
    });

    it('detects and rejects global hsc when no transpiler-version is specified in hosanna.json', () => {
      // Write hosanna.json with no transpiler-version
      fs.writeFileSync(hosannaJsonPath, JSON.stringify({}, null, 2), 'utf8');

      // Mock global hsc working, no local hsc
      vi.mocked(child_process.spawnSync)
        .mockImplementation((command: string) => {
          if (command === localHscPath) {
            return { status: 1, stdout: '', stderr: 'command not found' } as unknown as ReturnType<typeof child_process.spawnSync>;
          } else if (command === 'hsc') {
            return { status: 0, stdout: 'hosanna-transpiler: Version: 0.21.2\n' } as unknown as ReturnType<typeof child_process.spawnSync>;
          }
          return { status: 1, stdout: '', stderr: '' } as unknown as ReturnType<typeof child_process.spawnSync>;
        });

      const info = collectEnvInfo(tmpDir);
      expect(info.hscInstallType).toBe('global');
      expect(info.hscSemver).toBe('0.21.2');

      const checks = evaluateEnv(info);
      const hscTypeCheck = checks.find(c => c.name === 'hsc installation type');
      expect(hscTypeCheck).toBeDefined();
      expect(hscTypeCheck?.ok).toBe(false);
      expect(hscTypeCheck?.found).toContain('global hsc found - please remove and use local hsc via "npx hst env fix"');
    });

    it('detects and rejects global hsc when transpiler-version is specified in hosanna.json', () => {
      // Write hosanna.json with transpiler-version
      fs.writeFileSync(hosannaJsonPath, JSON.stringify({ 'transpiler-version': '1.1.0' }, null, 2), 'utf8');

      // Mock global hsc working, no local hsc
      vi.mocked(child_process.spawnSync)
        .mockImplementation((command: string) => {
          if (command === localHscPath) {
            return { status: 1, stdout: '', stderr: 'command not found' } as unknown as ReturnType<typeof child_process.spawnSync>;
          } else if (command === 'hsc') {
            return { status: 0, stdout: 'hosanna-transpiler: Version: 0.21.2\n' } as unknown as ReturnType<typeof child_process.spawnSync>;
          }
          return { status: 1, stdout: '', stderr: '' } as unknown as ReturnType<typeof child_process.spawnSync>;
        });

      const info = collectEnvInfo(tmpDir);
      expect(info.hscInstallType).toBe('global');
      expect(info.hscSemver).toBe('0.21.2');

      const checks = evaluateEnv(info);
      const transpilerCheck = checks.find(c => c.name.includes('transpiler-version'));
      expect(transpilerCheck).toBeDefined();
      expect(transpilerCheck?.ok).toBe(false);
      expect(transpilerCheck?.expected).toBe('1.1.0');
      expect(transpilerCheck?.found).toContain('global hsc found - please remove and use local hsc via "npx hst env fix"');
    });

    it('accepts local hsc even when transpiler-version mismatch exists', () => {
      // Create local hsc
      fs.writeFileSync(localHscPath, '#!/bin/bash\necho "hosanna-transpiler: Version: 0.22.3"', 'utf8');
      fs.chmodSync(localHscPath, 0o755);

      // Write hosanna.json expecting different version
      fs.writeFileSync(hosannaJsonPath, JSON.stringify({ 'transpiler-version': '1.1.0' }, null, 2), 'utf8');

      vi.mocked(child_process.spawnSync)
        .mockImplementation((command: string) => {
          if (command === localHscPath) {
            return { status: 0, stdout: 'hosanna-transpiler: Version: 0.22.3\n' } as unknown as ReturnType<typeof child_process.spawnSync>;
          }
          return { status: 1, stdout: '', stderr: '' } as unknown as ReturnType<typeof child_process.spawnSync>;
        });

      const info = collectEnvInfo(tmpDir);
      expect(info.hscInstallType).toBe('local');
      expect(info.hscSemver).toBe('0.22.3');

      const checks = evaluateEnv(info);
      const transpilerCheck = checks.find(c => c.name.includes('transpiler-version'));
      expect(transpilerCheck).toBeDefined();
      expect(transpilerCheck?.ok).toBe(false); // Version mismatch, but no global hsc issue
      expect(transpilerCheck?.expected).toBe('1.1.0');
      expect(transpilerCheck?.found).toBe('0.22.3');
    });

    it('detects when no hsc is available anywhere', () => {
      // Write hosanna.json with no transpiler-version
      fs.writeFileSync(hosannaJsonPath, JSON.stringify({}, null, 2), 'utf8');

      // Mock both local and global hsc failing
      vi.mocked(child_process.spawnSync)
        .mockReturnValue({ status: 1, stdout: '', stderr: 'command not found' } as unknown as ReturnType<typeof child_process.spawnSync>);

      const info = collectEnvInfo(tmpDir);
      expect(info.hscInstallType).toBe('none');
      expect(info.hscVersion).toBe('unknown');
      expect(info.hscSemver).toBe('unknown');

      const checks = evaluateEnv(info);
      const hscCheck = checks.find(c => c.name === 'hsc version');
      expect(hscCheck).toBeDefined();
      expect(hscCheck?.ok).toBe(false);
      expect(hscCheck?.found).toBe('unknown');
    });
  });

});
