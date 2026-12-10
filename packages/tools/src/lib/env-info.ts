import fs from 'fs';
import path from 'path';
import * as child_process from 'child_process';
import { installSdk, resolveInstalledFramework, FRAMEWORK_PACKAGE, LEGACY_FRAMEWORK_FIELDS, hasLegacyFrameworkOverride } from '../updater/npm-framework.js';
import { getCompilerStatus, installCompiler, type CompilerStatus } from '../updater/compiler-installer.js';
import { auditProjectSymlinks, syncProjectSymlinks, type SymlinkAudit } from '../updater/symlink-manager.js';
import { withSystemPathFallback } from './spawn-env.js';
import {
  auditProjectDependencies,
  formatProjectDependencyProblems,
  reconcileProjectDependencies,
  type ProjectDependencyAudit,
  type ProjectDependencyRunner,
} from './project-dependencies.js';

export type EnvInfo = {
  hstVersion: string;
  hscVersion: string; // display text
  hscSemver: string; // normalized x.y.z if available
  hscInstallType: 'local' | 'npm' | 'developer-wrapper' | 'global' | 'none';
  compiler: CompilerStatus;
  compilerRequired: boolean;
  hosannaFrameworkVersion: string;
  hosannaJson: unknown | null;
  issues: string[];
  hstInstallType: 'global' | 'local' | 'unknown';
  localHstVersion: string | null; // version of locally installed hosanna-tools, if any
  globalHstVersion: string | null; // version of globally installed hosanna-tools, if any
  symlinkAudit: SymlinkAudit | null;
  consumerDependencies: ProjectDependencyAudit;
  hosannaUiRootIsSymlink: boolean;
  hosannaUiRootLinkTarget?: string;
  frameworkDistribution: 'npm' | 'source' | 'missing';
  frameworkRoot?: string;
  frameworkInstallError?: string;
  frameworkRootLinkValid: boolean;
  removedFrameworkSettings: string[];
  legacySourceOverridePresent: boolean;
};

function readJsonIfExists(filePath: string): unknown | null {
  try {
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function spawnSyncWithSystemPath(command: string, args: string[], options: child_process.SpawnSyncOptionsWithStringEncoding): child_process.SpawnSyncReturns<string>;
function spawnSyncWithSystemPath(command: string, args: string[], options?: child_process.SpawnSyncOptions): child_process.SpawnSyncReturns<Buffer>;
function spawnSyncWithSystemPath(
  command: string,
  args: string[],
  options: child_process.SpawnSyncOptions = {}
): child_process.SpawnSyncReturns<string | Buffer> {
  return child_process.spawnSync(command, args, {
    ...options,
    env: withSystemPathFallback(options.env as NodeJS.ProcessEnv | undefined),
  });
}

function isFrameworkSourceRoot(cwd: string): boolean {
  const manifest = readJsonIfExists(path.join(cwd, 'package.json')) as { name?: string } | null;
  return manifest?.name === FRAMEWORK_PACKAGE && ['src/hosanna-ui', 'src/hosanna-bridge-core'].every(directory => {
    try { return fs.lstatSync(path.join(cwd, directory)).isDirectory(); }
    catch { return false; }
  });
}

// A missing declaration is only optional for a demonstrably source-only library.
// Roku projects with an accidentally deleted dependency must still fail doctor.
function requiresCompiler(cwd: string, compiler: CompilerStatus): boolean {
  if (compiler.configurationSource !== 'missing' || compiler.configurationError || compiler.installType === 'developer-wrapper') return true;
  const manifest = readJsonIfExists(path.join(cwd, 'package.json')) as {
    types?: string; exports?: Record<string, unknown>; scripts?: Record<string, string>;
  } | null;
  const scripts = Object.values(manifest?.scripts ?? {});
  const rokuConfig = ['tsconfig.roku.json', 'platforms/hsconfig-roku.json', 'build-config/dev.roku.json']
    .some(file => fs.existsSync(path.join(cwd, file)));
  if (rokuConfig || scripts.some(script => /(?:\bhsc\b|\broku\b)/.test(script))) return true;
  return !(typeof manifest?.types === 'string' && typeof manifest.exports?.['./source'] === 'string' &&
    /\.tsx?$/.test(manifest.exports['./source']) && scripts.some(script => /(?:^|\s)tsc(?:\s|$)/.test(script)));
}

function resolvePackageJsonForSelf(currentDirname: string): string | null {
  // Works in both src/ (dev) and dist/ (published) layouts
  const candidates = [
    path.resolve(currentDirname, '../../package.json'),
    path.resolve(currentDirname, '../package.json'),
    path.resolve(currentDirname, '../../../package.json')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function isGlobalInstall(): boolean {
  const execPath = __dirname;
  // Common global install paths across platforms
  const globalPaths = [
    '/usr/local/lib/node_modules',
    '/usr/lib/node_modules',
    '/opt/homebrew/lib/node_modules', // macOS with homebrew
    '/opt/local/lib/node_modules', // macOS with macports
    path.join(process.env.APPDATA || '', 'npm', 'node_modules'), // Windows npm
    path.join(process.env.APPDATA || '', 'npm-cache', '_npx'), // Windows npx cache
  ];
  return globalPaths.some(globalPath => execPath.includes(globalPath));
}

function getLocalToolsVersion(cwd: string): string | null {
  const localPkgPath = path.join(cwd, 'node_modules', '@tantawowa', 'hosanna-tools', 'package.json');
  const pkg = readJsonIfExists(localPkgPath) as { version?: string } | null;
  return pkg?.version || null;
}

function getGlobalToolsVersion(): string | null {
  try {
    // Try to find global @tantawowa/hosanna-tools package.json
    const npmRoot = spawnSyncWithSystemPath('npm', ['root', '-g'], { encoding: 'utf8' });
    if (npmRoot.status === 0) {
      const globalRoot = npmRoot.stdout.trim();
      const globalPkgPath = path.join(globalRoot, '@tantawowa', 'hosanna-tools', 'package.json');
      const pkg = readJsonIfExists(globalPkgPath) as { version?: string } | null;
      return pkg?.version || null;
    }
  } catch {
    // ignore errors
  }
  return null;
}

function parseHscVersionOutput(rawOutput: string): { display: string; semver: string } {
  const raw = rawOutput.trim();
  const semverMatch = raw.match(/(\d+\.\d+\.\d+)/);
  if (semverMatch) {
    return { display: semverMatch[1], semver: semverMatch[1] };
  }

  const firstLine = raw.split(/\r?\n/).find(line => line.trim().length > 0)?.trim();
  return { display: firstLine || 'unknown', semver: 'unknown' };
}

export function collectEnvInfo(cwd = process.cwd()): EnvInfo {
  const issues: string[] = [];

  // hst version from this package's package.json
  let hstVersion = 'unknown';
  const selfPkgPath = resolvePackageJsonForSelf(__dirname);
  if (selfPkgPath) {
    const pkg = readJsonIfExists(selfPkgPath) as { version?: string } | null;
    hstVersion = (pkg?.version ?? 'unknown');
  } else {
    issues.push('Could not locate package.json for hst to determine version.');
  }

  const compiler = getCompilerStatus(cwd);
  let hscVersion = compiler.installedVersion ?? compiler.installedDisplay ?? 'unknown';
  let hscSemver = compiler.installedVersion ?? 'unknown';
  let hscInstallType: EnvInfo['hscInstallType'] = compiler.installType === 'missing' ? 'none' : compiler.installType;
  // An npm declaration must never silently fall back to an old bin/hsc or PATH compiler.
  if (!compiler.installed && compiler.configurationSource !== 'npm') {
    try {
      const result = spawnSyncWithSystemPath('hsc', ['--version'], { encoding: 'utf8' });
      const raw = (result.stdout || '').toString().trim() || (result.stderr || '').toString().trim();
      if (result.status === 0 && raw) {
        const version = parseHscVersionOutput(raw);
        hscVersion = version.display;
        hscSemver = version.semver;
        hscInstallType = 'global';
      }
    } catch { /* The compiler check reports a missing executable. */ }
  }

  const parsedHosannaJson = readJsonIfExists(path.join(cwd, 'hosanna.json'));
  const hosannaJson = parsedHosannaJson && typeof parsedHosannaJson === 'object' && !Array.isArray(parsedHosannaJson)
    ? parsedHosannaJson : null;
  if (hosannaJson == null && fs.existsSync(path.join(cwd, 'hosanna.json'))) issues.push('Optional legacy hosanna.json is invalid JSON.');
  const cfg = hosannaJson as Record<string, unknown> | null;
  const removedFrameworkSettings = LEGACY_FRAMEWORK_FIELDS.filter(field => cfg && field in cfg);
  let frameworkDistribution: EnvInfo['frameworkDistribution'] = 'missing';
  let frameworkRoot: string | undefined;
  let frameworkInstallError: string | undefined;
  let hosannaFrameworkVersion = 'unknown';
  if (isFrameworkSourceRoot(cwd)) {
    frameworkDistribution = 'source';
    frameworkRoot = path.resolve(cwd);
    const manifest = readJsonIfExists(path.join(cwd, 'package.json')) as { version?: string } | null;
    hosannaFrameworkVersion = manifest?.version ?? 'unknown';
  } else {
    try {
      const framework = resolveInstalledFramework(cwd);
      frameworkDistribution = 'npm';
      frameworkRoot = framework.packageRoot;
      hosannaFrameworkVersion = framework.version;
    } catch (error) {
      frameworkInstallError = error instanceof Error ? error.message : String(error);
      issues.push(frameworkInstallError);
    }
  }
  const hosannaUiDir = path.join(cwd, 'hosanna-ui');
  let hosannaUiRootIsSymlink = false;
  let hosannaUiRootLinkTarget: string | undefined;
  let frameworkRootLinkValid = frameworkDistribution === 'source';
  try {
    hosannaUiRootIsSymlink = fs.lstatSync(hosannaUiDir).isSymbolicLink();
    if (hosannaUiRootIsSymlink) {
      hosannaUiRootLinkTarget = fs.readlinkSync(hosannaUiDir);
      frameworkRootLinkValid = frameworkRoot !== undefined &&
        path.resolve(cwd, hosannaUiRootLinkTarget) === path.resolve(frameworkRoot);
    }
  } catch {
    // The root-install check explains how to repair a missing link.
  }

  // Determine install type and available versions
  const hstInstallType = isGlobalInstall() ? 'global' : 'local';
  const localHstVersion = getLocalToolsVersion(cwd);
  const globalHstVersion = getGlobalToolsVersion();

  // Framework source symlink audit (null when hosanna-ui is not installed)
  const symlinkAudit = frameworkDistribution === 'npm' && frameworkRootLinkValid
    ? auditProjectSymlinks(cwd, hosannaUiDir) : null;
  const consumerDependencies = auditProjectDependencies(cwd, frameworkRoot ?? hosannaUiDir);
  if (symlinkAudit?.versionWarning) {
    issues.push(symlinkAudit.versionWarning);
  }
  if (symlinkAudit?.registryWarning) {
    issues.push(symlinkAudit.registryWarning);
  }
  if (symlinkAudit) {
    for (const inspection of symlinkAudit.inspections) {
      if (inspection.status === 'source-missing') {
        issues.push(`Framework folder ${inspection.folder} is not present in the installed Hosanna package; its symlink is skipped.`);
      }
    }
  }

  return {
    hstVersion,
    hscVersion,
    hscSemver,
    hscInstallType,
    compiler,
    compilerRequired: requiresCompiler(cwd, compiler),
    hosannaFrameworkVersion,
    hosannaJson,
    issues,
    hstInstallType,
    localHstVersion,
    globalHstVersion,
    symlinkAudit,
    consumerDependencies,
    hosannaUiRootIsSymlink,
    hosannaUiRootLinkTarget,
    frameworkDistribution,
    frameworkRoot,
    frameworkInstallError,
    frameworkRootLinkValid,
    removedFrameworkSettings,
    legacySourceOverridePresent: hasLegacyFrameworkOverride(cwd),
  };
}

export function formatEnvReport(info: EnvInfo): string {
  const lines: string[] = [];
  lines.push(`Hosanna Framework (hosanna-ui) version: ${info.hosannaFrameworkVersion}`);
  lines.push(`hst (Hosanna Tools) version: ${info.hstVersion}`);
  const hscDisplayVersion = info.hscSemver !== 'unknown' ? info.hscSemver : info.hscVersion;
  lines.push(`hsc (Hosanna Compiler) version: ${hscDisplayVersion}`);
  lines.push('');
  lines.push('hosanna.json:');
  lines.push(
    info.hosannaJson != null
      ? JSON.stringify(info.hosannaJson, null, 2)
      : '(not found)'
  );
  lines.push(`Framework source: ${info.frameworkDistribution}`);
  if (info.frameworkRoot) lines.push(`Framework package: ${info.frameworkRoot}`);
  if (info.issues.length > 0) {
    lines.push('');
    lines.push('Problems detected:');
    for (const issue of info.issues) {
      lines.push(`- ${issue}`);
    }
  }
  return lines.join('\n');
}

export type EnvCheck = {
  name: string; // human-readable label
  ok: boolean;
  expected?: string; // expected semantic version or status
  found?: string; // discovered version or status
};

export function evaluateEnv(info: EnvInfo): EnvCheck[] {
  const checks: EnvCheck[] = [];

  const transpilerVersionCfg = info.compiler.configurationSource === 'legacy' ? info.compiler.configuredVersion ?? '' : '';
  const npmCompiler = info.compiler.configurationSource === 'npm';
  checks.push({
    name: 'framework npm package',
    ok: info.frameworkDistribution !== 'missing',
    expected: FRAMEWORK_PACKAGE,
    found: info.frameworkInstallError ?? `${info.hosannaFrameworkVersion} (${info.frameworkDistribution})`,
  });
  if (info.removedFrameworkSettings.length > 0 || info.legacySourceOverridePresent) {
    checks.push({
      name: 'framework configuration',
      ok: false,
      expected: 'framework versions managed by package.json and package-lock.json',
      found: `${info.removedFrameworkSettings.length > 0 ? `removed hosanna.json fields: ${info.removedFrameworkSettings.join(', ')}; ` : ''}${info.legacySourceOverridePresent ? 'private source override remains; ' : ''}run hst sdk:migrate --replace-existing`,
    });
  }
  if (info.frameworkDistribution === 'npm') {
    checks.push({
      name: 'hosanna-ui root install',
      ok: info.frameworkRootLinkValid,
      expected: `symlink to ${info.frameworkRoot}`,
      found: info.hosannaUiRootLinkTarget ?? 'missing or not a symlink; run hst sdk:install',
    });
  }
  checks.push({ name: 'hosanna-ui version', ok: info.hosannaFrameworkVersion !== 'unknown', found: info.hosannaFrameworkVersion });
  checks.push({ name: 'hst version', ok: info.hstVersion !== 'unknown', found: info.hstVersion });
  if (info.compilerRequired && !transpilerVersionCfg && !npmCompiler) {
    checks.push({ name: 'hsc version', ok: info.hscVersion !== 'unknown', found: info.hscSemver !== 'unknown' ? info.hscSemver : info.hscVersion });
  }

  // Check for global hsc usage (only when no version is specified in hosanna.json)
  if (info.compilerRequired && !transpilerVersionCfg && info.hscInstallType === 'global') {
    checks.push({ name: 'hsc installation type', ok: false, found: 'global hsc found - please remove and use local hsc via "npx hst env fix"' });
  }

  // Check for global hst installation (always an error condition)
  if (info.hstInstallType === 'global') {
    checks.push({ name: 'hst installation type', ok: false, found: 'global hst found - please uninstall globally and use local installation via "npx hst env fix"' });
  }

  if (info.issues.includes('Optional legacy hosanna.json is invalid JSON.')) {
    checks.push({ name: 'hosanna.json present', ok: false, found: 'invalid optional legacy configuration' });
  }
  if (npmCompiler) {
    const legacyPin = info.hosannaJson != null && Object.prototype.hasOwnProperty.call(info.hosannaJson, 'transpiler-version');
    checks.push({
      name: 'compiler npm package',
      ok: !legacyPin && ((info.compiler.installType === 'developer-wrapper' && info.compiler.installed) || Boolean(info.compiler.installed && info.compiler.matchesConfigured)),
      expected: info.compiler.configuredVersion ?? info.compiler.declaredVersion,
      found: legacyPin ? 'Obsolete hosanna.json transpiler-version can conflict with the npm compiler; run hst doctor --fix to remove only that field.' : info.compiler.installType === 'developer-wrapper'
        ? `explicit developer override: ${info.compiler.installedPath}`
        : info.compiler.configurationError ?? `${info.hscVersion} at ${info.compiler.installedPath}; run hst doctor --fix or npm ci --include=optional`,
    });
  } else if (info.compilerRequired && !transpilerVersionCfg && info.compiler.installType !== 'developer-wrapper') {
    checks.push({ name: 'compiler configuration', ok: false, found: info.compiler.configurationError ?? 'Declare @tantawowa/hsc in package.json with npm install --save-dev --save-exact @tantawowa/hsc.' });
  }

  // Framework source symlink checks (only when hosanna-ui is installed).
  // 'source-missing' is informational (reported via issues), never a failed check.
  if (info.symlinkAudit) {
    const problems = info.symlinkAudit.inspections.filter(i => i.status !== 'ok' && i.status !== 'source-missing');
    if (problems.length === 0) {
      const okCount = info.symlinkAudit.inspections.filter(i => i.status === 'ok').length;
      checks.push({ name: 'framework symlinks', ok: true, found: `${okCount} symlink(s) OK` });
    } else {
      for (const problem of problems) {
        let found: string;
        switch (problem.status) {
          case 'missing':
            found = 'missing';
            break;
          case 'wrong-target':
            found = `points to ${problem.foundTarget}`;
            break;
          case 'not-a-symlink':
            found = 'exists but is not a symlink';
            break;
          default: // obsolete
            found = 'obsolete symlink (no longer in this framework version)';
            break;
        }
        checks.push({
          name: `framework symlink: ${problem.folder}`,
          ok: false,
          expected: problem.expectedTarget ?? '(removed)',
          found,
        });
      }
    }
  }

  const dependencyAudit = info.consumerDependencies;
  if (dependencyAudit.manifestStatus === 'missing') {
    checks.push({
      name: 'consumer dependencies',
      ok: false,
      expected: 'hosanna-consumer-dependencies.json in the framework package',
      found: 'missing',
    });
  } else if (dependencyAudit.ok) {
    checks.push({
      name: 'consumer dependencies',
      ok: true,
      found: `${dependencyAudit.requirements.length} required package(s) declared and installed`,
    });
  } else {
    checks.push({
      name: 'consumer dependencies',
      ok: false,
      expected: 'all hosanna-ui consumer requirements declared and installed',
      found: formatProjectDependencyProblems(dependencyAudit).join('; '),
    });
  }

  if (transpilerVersionCfg && info.compiler.installType !== 'developer-wrapper') {
    if (info.hscInstallType === 'global') {
      checks.push({ name: 'transpiler-version matches hsc', ok: false, expected: transpilerVersionCfg, found: 'global hsc found - please remove and use local hsc via "npx hst env fix"' });
    } else {
      const found = info.hscSemver !== 'unknown' ? info.hscSemver : info.hscVersion;
      const match = found !== 'unknown' && transpilerVersionCfg === found;
      checks.push({ name: 'transpiler-version matches hsc', ok: !!match, expected: transpilerVersionCfg, found });
    }
  }
  return checks;
}

export function formatEnvReportWithChecks(info: EnvInfo): string {
  const checks = evaluateEnv(info);
  const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
  const red = (s: string) => `\x1b[31m${s}\x1b[0m`;
  const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
  const lines: string[] = [];

  lines.push(`Framework source: ${info.frameworkDistribution}`);
  if (info.frameworkRoot) lines.push(`Framework package: ${info.frameworkRoot}`);
  lines.push('');

  // Summary info
  const totalChecks = checks.length;
  const passedChecks = checks.filter(c => c.ok).length;

  lines.push(`Environment checks: ${passedChecks}/${totalChecks} passed`);

  // Group passed and failed checks separately
  const passedChecksList = checks.filter(c => c.ok);
  const failedChecksList = checks.filter(c => !c.ok);

  // Show passed checks
  if (passedChecksList.length > 0) {
    lines.push('');
    for (const c of passedChecksList) {
      if (c.expected && c.found && c.ok) {
        lines.push(`${green('✓')} ${c.name} - expected ${c.expected}, found ${c.found}`);
      } else if (c.found) {
        lines.push(`${green('✓')} ${c.name} - ${c.found}`);
      } else {
        lines.push(`${green('✓')} ${c.name}`);
      }
    }
  }

  // Show failed checks
  if (failedChecksList.length > 0) {
    lines.push('');
    lines.push('Mismatches:');
    for (const c of failedChecksList) {
      if (c.expected && c.found && !c.ok) {
        lines.push(`${red('✗')} ${c.name} - expected ${c.expected}, found ${c.found}`);
      } else if (c.found) {
        lines.push(`${red('✗')} ${c.name} - ${c.found}`);
      } else {
        lines.push(`${red('✗')} ${c.name}`);
      }
    }
    lines.push('');
    lines.push(red('❌ Some checks failed. Run `hst env fix` to repair integration, or follow the npm/migration guidance above.'));
  } else {
    lines.push('');
    lines.push(green('✅ All environment checks passed!'));
  }
  lines.push('');

  // Always show the active framework symlink set and where it came from
  if (info.symlinkAudit) {
    const audit = info.symlinkAudit;
    const sourceLabel = audit.registrySource === 'hosanna.json' ? 'hosanna.json override' : 'built-in';
    const extrasLabel = audit.extraFolders.length > 0 ? ` + ${audit.extraFolders.length} extra` : '';
    const keyLabel = audit.matchedKey != null ? `registry ${audit.matchedKey}` : 'registry fallback (version unknown)';
    lines.push(`Framework symlinks (${keyLabel}, ${sourceLabel}${extrasLabel}):`);
    for (const inspection of audit.inspections) {
      switch (inspection.status) {
        case 'ok':
          lines.push(`  ${green('✓')} ${inspection.folder} → ${inspection.foundTarget}`);
          break;
        case 'missing':
          lines.push(`  ${red('✗')} ${inspection.folder} — missing (expected ${inspection.expectedTarget})`);
          break;
        case 'wrong-target':
          lines.push(`  ${red('✗')} ${inspection.folder} — points to ${inspection.foundTarget}, expected ${inspection.expectedTarget}`);
          break;
        case 'not-a-symlink':
          lines.push(`  ${red('✗')} ${inspection.folder} — exists but is not a symlink`);
          break;
        case 'source-missing':
          lines.push(`  ${yellow('-')} ${inspection.folder} — skipped (not in the installed Hosanna package)`);
          break;
        case 'obsolete':
          lines.push(`  ${red('✗')} ${inspection.folder} — obsolete symlink, will be removed by --fix`);
          break;
      }
    }
    lines.push('');
  }

  // Add guidance about available versions
  const hasLocalVersion = info.localHstVersion !== null;
  const hasGlobalVersion = info.globalHstVersion !== null;

  if (hasLocalVersion || hasGlobalVersion) {
    lines.push('Available versions:');
    if (hasLocalVersion) {
      const isRunning = info.hstInstallType === 'local' && info.localHstVersion === info.hstVersion;
      lines.push(`  Local:  ${info.localHstVersion}${isRunning ? ' (currently running)' : ''}`);
    }
    if (hasGlobalVersion) {
      const isRunning = info.hstInstallType === 'global' && info.globalHstVersion === info.hstVersion;
      lines.push(`  Global: ${info.globalHstVersion}${isRunning ? ' (currently running)' : ''}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function allEnvChecksPass(info: EnvInfo): boolean {
  return evaluateEnv(info).every(c => c.ok);
}

export type FixAction = {
  type: 'sdk' | 'transpiler' | 'tools' | 'setup' | 'symlinks' | 'dependencies';
  description: string;
  expectedVersion?: string;
  currentVersion?: string;
};

export type ComprehensiveFixResult = {
  success: boolean;
  message: string;
  actionsTaken: FixAction[];
  remainingIssues: string[];
};

export type EnvironmentFixOptions = {
  dependencyRunner?: ProjectDependencyRunner;
  sdkInstaller?: typeof installSdk;
};

export async function fixAllEnvironmentIssues(
  cwd: string,
  options: EnvironmentFixOptions = {},
): Promise<ComprehensiveFixResult> {
  const actionsTaken: FixAction[] = [];
  const remainingIssues: string[] = [];
  const info = collectEnvInfo(cwd);
  const checks = evaluateEnv(info);
  const plannedActions: FixAction[] = [];
  for (const check of checks) {
    if (check.ok) continue;
    if (check.name === 'framework npm package') {
      remainingIssues.push(`Install the framework dependency with npm ci, or npm install --save-dev --save-exact ${FRAMEWORK_PACKAGE}. ${check.found}`);
    } else if (check.name === 'framework configuration') {
      remainingIssues.push(check.found ?? 'Run hst sdk:migrate --replace-existing.');
    } else if (check.name === 'hosanna.json present') {
      remainingIssues.push('The optional legacy hosanna.json is invalid. Repair it, or remove it after migrating its compiler pin to package.json.');
    } else if (check.name === 'compiler configuration') {
      remainingIssues.push(check.found ?? 'Declare @tantawowa/hsc in package.json.');
    } else if (check.name === 'hosanna-ui root install') {
      plannedActions.push({ type: 'sdk', description: 'Link the installed npm framework into the app' });
    } else if (check.name === 'transpiler-version matches hsc' || check.name === 'compiler npm package') {
      plannedActions.push({
        type: 'transpiler',
        description: 'Install correct Hosanna compiler (hsc) version',
        expectedVersion: check.expected,
        currentVersion: check.found,
      });
    } else if (check.name === 'hst installation type') {
      plannedActions.push({
        type: 'tools', description: 'Uninstall global hosanna-tools installation',
        currentVersion: 'global', expectedVersion: 'none',
      });
    }
  }

  // Symlink fixes (planned from the audit, not from check names). Skipped when
  // an sdk action is already planned because npm integration re-syncs symlinks itself.
  const sdkActionPlanned = plannedActions.some(a => a.type === 'sdk');
  if (!sdkActionPlanned && info.symlinkAudit) {
    const fixable = info.symlinkAudit.inspections.filter(
      i => i.status === 'missing' || i.status === 'wrong-target' || i.status === 'obsolete' || i.status === 'not-a-symlink'
    );
    if (fixable.length > 0) {
      plannedActions.push({
        type: 'symlinks',
        description: 'Create/repair/remove framework source symlinks',
        currentVersion: `${fixable.length} symlink issue(s)`,
        expectedVersion: 'all symlinks valid'
      });
    }
  }

  if (info.frameworkRoot && info.consumerDependencies.manifestStatus === 'missing') {
    remainingIssues.push('The installed framework is missing hosanna-consumer-dependencies.json. Reinstall it with npm.');
  } else if (!sdkActionPlanned && info.frameworkRoot && !info.consumerDependencies.ok) {
    plannedActions.push({
      type: 'dependencies',
      description: 'Reconcile required hosanna-ui consumer dependencies',
      currentVersion: 'missing or incompatible',
      expectedVersion: 'declared and installed',
    });
  }

  console.info(`🔧 Found ${plannedActions.length} environment issue(s) to fix:`);
  for (const action of plannedActions) {
    const versionInfo = action.expectedVersion ? ` (${action.currentVersion} → ${action.expectedVersion})` : '';
    console.info(`   • ${action.description}${versionInfo}`);
  }
  console.info('');

  // Execute fixes in order: setup first, then SDK, then transpiler, then tools
  const orderedActions = plannedActions.sort((a, b) => {
    const order = { setup: 0, sdk: 1, symlinks: 2, dependencies: 3, transpiler: 4, tools: 5 };
    return order[a.type] - order[b.type];
  });

  for (const action of orderedActions) {
    console.info(`📦 Fixing ${action.type}: ${action.description}...`);

    try {
      switch (action.type) {
        case 'tools':
          // Uninstall global hosanna-tools
          {
            const uninstallResult = spawnSyncWithSystemPath('npm', ['uninstall', '-g', '@tantawowa/hosanna-tools'], {
              encoding: 'utf8',
              stdio: 'inherit'
            });
            if (uninstallResult.status === 0) {
              actionsTaken.push(action);
              console.info(`✅ Global hosanna-tools uninstalled successfully`);
            } else {
              remainingIssues.push('Failed to uninstall global hosanna-tools');
              console.info(`❌ Failed to uninstall global hosanna-tools`);
            }
          }
          break;

        case 'sdk':
          await (options.sdkInstaller ?? installSdk)({
            projectRoot: cwd,
            dependencyRunner: options.dependencyRunner,
          });
          actionsTaken.push(action);
          console.info('Npm framework integration repaired.');
          break;

        case 'dependencies':
          {
            // Re-audit now: an SDK action earlier in this run may have changed
            // the exact consumer requirements manifest.
            const dependencyResult = reconcileProjectDependencies({
              projectRoot: cwd,
              frameworkRoot: info.frameworkRoot,
              runner: options.dependencyRunner,
            });
            if (dependencyResult.success) {
              actionsTaken.push(action);
              if (dependencyResult.status === 'repaired') {
                console.info(`✅ Consumer dependencies repaired (${dependencyResult.actions.join(' ')})`);
              } else if (dependencyResult.status === 'no-requirements') {
                console.info('✅ Installed SDK does not declare consumer dependencies.');
              } else {
                console.info('✅ Consumer dependencies are already healthy.');
              }
            } else {
              const problems = [
                ...dependencyResult.errors,
                ...formatProjectDependencyProblems(dependencyResult.auditAfter),
              ].filter((value, index, values) => values.indexOf(value) === index);
              remainingIssues.push(...problems);
              console.info(`❌ Consumer dependencies could not be repaired: ${problems.join(' ')}`);
            }
          }
          break;

        case 'symlinks':
          {
            // Repair only generated source links; npm owns the framework package.
            // Real dirs/files are never deleted here — only symlinks.
            const res = syncProjectSymlinks(cwd, path.join(cwd, 'hosanna-ui'), { replaceNonSymlinks: false });
            if (res.blockedNonSymlinks.length > 0) {
              const blocked = res.blockedNonSymlinks.join(', ');
              remainingIssues.push(`Refusing to delete real directories at: ${blocked} — move the app-owned files before retrying`);
              console.info(`❌ Some paths exist but are not symlinks: ${blocked}`);
            } else {
              actionsTaken.push(action);
              const fixedCount = res.created.length + res.repaired.length + res.removedObsolete.length;
              console.info(`✅ Framework symlinks fixed (${fixedCount} change(s))`);
            }
          }
          break;

        case 'transpiler':
          if (!action.expectedVersion) {
            remainingIssues.push('Cannot fix transpiler version: expected version not specified');
            console.info(`❌ Cannot fix transpiler version: expected version not specified`);
            break;
          }
          {
            const compilerResult = await installCompiler(undefined, { force: false, sudo: false, cwd });
            if (compilerResult.status === 'up_to_date' || compilerResult.status === 'downloaded' || compilerResult.status === 'developer_install') {
              actionsTaken.push(action);
              console.info(`✅ Compiler installed: ${compilerResult.message}`);
            } else {
              remainingIssues.push(`Failed to install compiler: ${compilerResult.message}`);
              console.info(`❌ Compiler installation failed: ${compilerResult.message}`);
            }
          }
          break;
      }
    } catch (error) {
      const errorMsg = `Failed to fix ${action.type}: ${error instanceof Error ? error.message : 'Unknown error'}`;
      remainingIssues.push(errorMsg);
      console.info(`❌ ${errorMsg}`);
    }
  }

  // For setup actions, we provide guidance but don't count them as "fixed" actions
  // since they require manual intervention
  const setupActions = plannedActions.filter(a => a.type === 'setup');
  const fixableActions = plannedActions.filter(a => a.type !== 'setup');

  const success = remainingIssues.length === 0 && fixableActions.length === actionsTaken.length;
  let message = '';

  if (success && setupActions.length === 0) {
    message = `🎉 All environment issues fixed successfully! ${actionsTaken.length} action(s) completed.`;
  } else if (success && setupActions.length > 0) {
    message = `ℹ️  Provided guidance for ${setupActions.length} setup issue(s). ${actionsTaken.length} automatic fix(es) completed.`;
  } else if (remainingIssues.length === 0 && setupActions.length > 0) {
    message = `ℹ️  Provided guidance for ${setupActions.length} setup issue(s) that require manual intervention.`;
  } else {
    message = `⚠️  Some issues could not be fixed automatically. ${actionsTaken.length} action(s) completed, ${remainingIssues.length} issue(s) need manual attention.`;
  }

  return {
    success,
    message,
    actionsTaken,
    remainingIssues
  };
}
