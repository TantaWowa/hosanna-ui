import fs from 'fs';
import path from 'path';
import * as child_process from 'child_process';
import { satisfies, valid } from 'semver';
import { resolveCompilerProject, isCompilerDeveloperWrapper, type CompilerProject } from './compiler-project.js';
import { assertMutableProjectFilesAreNotSymlinks } from '../lib/project-file-safety.js';
import {
  BUNDLED_COMPILER_RELEASE_CHOICES,
  COMPILER_NPM_PACKAGE,
  COMPILER_NPM_REGISTRY,
  formatCompilerReleaseDate,
  loadCompilerReleaseChoices,
  type LoadCompilerReleaseChoicesOptions,
} from './compiler-release-catalog.js';

export type InstallResult = {
  status: 'up_to_date' | 'downloaded' | 'developer_install' | 'needs_manual_update' | 'skipped';
  message: string;
  installedPath?: string;
};

export type CompilerStatus = {
  configuredVersion?: string;
  installedPath: string;
  installed: boolean;
  installType: 'missing' | 'local' | 'npm' | 'developer-wrapper';
  configurationSource: CompilerProject['source'];
  declaredVersion?: string;
  configurationError?: string;
  installedVersion?: string;
  installedDisplay?: string;
  matchesConfigured?: boolean;
  cacheDir: string;
  cachedVersions: string[];
};

export type CompilerListEntry = {
  version: string;
  sources: Array<'configured' | 'installed' | 'cache' | 'catalog'>;
  releasedAt?: string;
};

export function getPlatformIdentifier(): { os: 'macos' | 'linux'; arch: 'x64' | 'arm64' | 'unknown' } {
  const nodePlatform = process.platform;
  const nodeArch = process.arch;
  let osId: 'macos' | 'linux';
  if (nodePlatform === 'darwin') {
    osId = 'macos';
  } else if (nodePlatform === 'linux') {
    osId = 'linux';
  } else {
    throw new Error(`Unsupported platform: ${nodePlatform}`);
  }
  const archId = nodeArch === 'arm64' ? 'arm64' : nodeArch === 'x64' ? 'x64' : 'unknown';
  return { os: osId, arch: archId };
}

function ensureDirExists(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}
type Platform = { os: 'macos' | 'linux'; arch: 'x64' | 'arm64' | 'unknown' };

function normalizeVersion(version: string | undefined): string | undefined {
  return version ? valid(version.trim().replace(/^v(?=\d+\.\d+\.\d+)/, '')) ?? undefined : undefined;
}

function npmPlatformPackage(platform: Platform): string {
  if (platform.arch === 'unknown') throw new Error(`Unsupported compiler architecture: ${process.arch}`);
  const os = platform.os === 'macos' ? 'darwin' : platform.os;
  return `${COMPILER_NPM_PACKAGE}-${os}-${platform.arch}`;
}

function downloadCompilerFromNpm(version: string, platform: Platform, cachePath: string): void {
  const packageName = npmPlatformPackage(platform);
  const stagingDir = fs.mkdtempSync(path.join(path.dirname(cachePath), '.npm-hsc-'));
  try {
    fs.writeFileSync(path.join(stagingDir, 'package.json'), JSON.stringify({ private: true }));
    const result = child_process.spawnSync('npm', [
      'install', `${COMPILER_NPM_PACKAGE}@${version}`,
      '--prefix', stagingDir, '--ignore-scripts', '--include=optional',
      '--no-package-lock', '--no-save', '--no-audit', '--no-fund',
      `--registry=${COMPILER_NPM_REGISTRY}`,
      `--@tantawowa:registry=${COMPILER_NPM_REGISTRY}`,
    ], { cwd: stagingDir, encoding: 'utf8', timeout: 180_000, maxBuffer: 4 * 1024 * 1024 });
    if (result.error || result.status !== 0) {
      const detail = result.error?.message || result.stderr?.trim() || `npm exited with status ${result.status}`;
      throw new Error(`Cannot install ${COMPILER_NPM_PACKAGE}@${version} from npm. ${detail}`);
    }

    const packageDir = path.join(stagingDir, 'node_modules', packageName);
    const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, 'package.json'), 'utf8')) as { name?: string; version?: string };
    if (manifest.name !== packageName || manifest.version !== version) {
      throw new Error(`npm installed an unexpected compiler package; expected ${packageName}@${version}`);
    }
    const binaryPath = path.join(packageDir, 'bin', 'hsc');
    if (!fs.lstatSync(binaryPath).isFile()) throw new Error(`Missing compiler executable in ${packageName}@${version}`);
    fs.chmodSync(binaryPath, 0o755);
    const binaryVersion = readHscVersionAtPath(binaryPath);
    if (!binaryVersion.ok || binaryVersion.semver !== version) {
      throw new Error(`Compiler executable version does not match ${version}: ${binaryVersion.display}`);
    }
    // Keep the previous cache entry intact until npm has verified and installed the package.
    const stagedBinary = path.join(stagingDir, 'hsc');
    fs.copyFileSync(binaryPath, stagedBinary);
    fs.chmodSync(stagedBinary, 0o755);
    fs.renameSync(stagedBinary, cachePath);
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

function tryRemoveQuarantineAttribute(filePath: string): void {
  if (process.platform === 'darwin') {
    try {
      child_process.spawnSync('xattr', ['-d', 'com.apple.quarantine', filePath], { stdio: 'ignore' });
    } catch {
      // ignore
    }
  }
}

// (No longer used) previously searched for first writable PATH dir

function readHscVersionAtPath(filePath: string): { ok: boolean; display: string; semver: string } {
  try {
    const res = child_process.spawnSync(filePath, ['--version'], { encoding: 'utf8' });
    const raw = (res.stdout || '').toString().trim() || (res.stderr || '').toString().trim();
    if (res.status === 0 && raw) {
      const firstLine = raw.split(/\r?\n/)[0];
      const m = raw.match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?=\s|$)/);
      return { ok: true, display: firstLine, semver: m ? m[1] : 'unknown' };
    }
  } catch {
    // ignore
  }
  return { ok: false, display: 'unknown', semver: 'unknown' };
}

function listCachedCompilerVersions(cacheDir: string, platform = getPlatformIdentifier()): string[] {
  if (!fs.existsSync(cacheDir)) return [];
  const prefix = 'hsc-';
  const suffix = `-${platform.os}-${platform.arch}`;
  const versions = new Set<string>();
  for (const entry of fs.readdirSync(cacheDir)) {
    if (!entry.startsWith(prefix) || !entry.endsWith(suffix)) continue;
    const version = entry.slice(prefix.length, entry.length - suffix.length);
    if (/^\d+\.\d+\.\d+/.test(version)) {
      versions.add(version);
    }
  }
  return Array.from(versions).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function getCompilerStatus(cwd = process.cwd()): CompilerStatus {
  const project = resolveCompilerProject(cwd);
  const configuredVersion = project.requiredVersion;
  const installedPath = project.executablePath;
  const configuration = { configurationSource: project.source, declaredVersion: project.declaredVersion, configurationError: project.error };
  const cacheDir = path.resolve(cwd, process.env.HSC_CACHE_DIR || '/tmp/hsc-cache');
  const cachedVersions = listCachedCompilerVersions(cacheDir);

  if (!fs.existsSync(installedPath)) {
    return {
      ...configuration,
      configuredVersion,
      installedPath,
      installed: false,
      installType: 'missing',
      matchesConfigured: false,
      cacheDir,
      cachedVersions,
    };
  }

  if (project.developerOverride) {
    const version = readHscVersionAtPath(installedPath);
    return {
      ...configuration, configuredVersion, installedPath, installed: version.ok,
      installedVersion: version.ok ? version.semver : undefined, installedDisplay: version.display,
      installType: 'developer-wrapper', matchesConfigured: undefined, cacheDir, cachedVersions,
    };
  }

  const version = readHscVersionAtPath(installedPath);
  const installedVersion = version.ok ? normalizeVersion(version.semver) : undefined;
  return {
    ...configuration,
    configuredVersion,
    installedPath,
    installed: version.ok,
    installType: version.ok ? project.source === 'npm' ? 'npm' : 'local' : 'missing',
    installedVersion,
    installedDisplay: version.ok ? version.display : undefined,
    matchesConfigured: !project.error && Boolean(installedVersion && (configuredVersion ? configuredVersion === installedVersion : project.declaredVersion && satisfies(installedVersion, project.declaredVersion)) && (project.source !== 'npm' || installedVersion === project.packageVersion)),
    cacheDir,
    cachedVersions,
  };
}

export function listCompilerVersions(cwd = process.cwd()): CompilerListEntry[] {
  const status = getCompilerStatus(cwd);
  const byVersion = new Map<string, CompilerListEntry>();
  const add = (version: string | undefined, source: CompilerListEntry['sources'][number], releasedAt?: string) => {
    if (!version) return;
    const entry = byVersion.get(version) ?? { version, sources: [] };
    if (!entry.sources.includes(source)) entry.sources.push(source);
    if (releasedAt && !entry.releasedAt) entry.releasedAt = releasedAt;
    byVersion.set(version, entry);
  };

  add(status.configuredVersion, 'configured');
  add(status.installedVersion, 'installed');
  for (const version of status.cachedVersions) {
    add(version, 'cache');
  }
  for (const choice of BUNDLED_COMPILER_RELEASE_CHOICES) {
    add(normalizeVersion(choice.value), 'catalog', choice.releasedAt);
  }

  return Array.from(byVersion.values()).sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
}

export async function listCompilerVersionsWithCatalog(
  cwd = process.cwd(),
  options: LoadCompilerReleaseChoicesOptions = {},
): Promise<CompilerListEntry[]> {
  const byVersion = new Map<string, CompilerListEntry>();
  const addEntry = (entry: CompilerListEntry) => {
    const existing = byVersion.get(entry.version) ?? { version: entry.version, sources: [] };
    for (const source of entry.sources) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
    }
    if (entry.releasedAt && !existing.releasedAt) existing.releasedAt = entry.releasedAt;
    byVersion.set(entry.version, existing);
  };

  for (const entry of listCompilerVersions(cwd)) {
    addEntry(entry);
  }

  const catalog = await loadCompilerReleaseChoices(options);
  for (const choice of catalog.choices) {
    const version = normalizeVersion(choice.value);
    if (!version) continue;
    addEntry({
      version,
      sources: ['catalog'],
      releasedAt: choice.releasedAt,
    });
  }

  return Array.from(byVersion.values()).sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true }));
}

export function formatCompilerListEntry(entry: CompilerListEntry): string {
  const releaseText = entry.releasedAt ? `, released ${formatCompilerReleaseDate(entry.releasedAt)}` : '';
  return `${entry.version} (${entry.sources.join(', ')})${releaseText}`;
}

async function installCachedCompiler(requiredVersion: string, options?: { force?: boolean; sudo?: boolean; cwd?: string }): Promise<InstallResult> {
  const version = normalizeVersion(requiredVersion);
  if (!version) return { status: 'skipped', message: `Invalid compiler version: ${requiredVersion}. Specify an exact npm release version.` };
  requiredVersion = version;
  const force = options?.force === true;

  // Always install to local bin folder
  const installDir = path.resolve(options?.cwd ?? process.cwd(), 'bin');
  const installPath = path.join(installDir, 'hsc');

  // Check if bin/hsc is a local developer wrapper (from install-local-hsc) - never overwrite it
  if (!force && fs.existsSync(installPath)) {
    try {
      if (isCompilerDeveloperWrapper(installPath)) {
        return { status: 'developer_install', message: `Using local hsc wrapper at ${installPath}`, installedPath: installPath };
      }
    } catch {
      // Continue with install if we can't read the file
    }
  }

  // Check if target version already exists at local install location
  if (!force && fs.existsSync(installPath)) {
    try {
      const existingVersion = readHscVersionAtPath(installPath);
      if (existingVersion.ok && existingVersion.semver === requiredVersion) {
        return { status: 'up_to_date', message: `hsc ${requiredVersion} already installed at ${installPath}`, installedPath: installPath };
      }
    } catch {
      // Continue with install if we can't read existing version
    }
  }

  // Get platform info for cache naming
  const platform = getPlatformIdentifier();
  const cacheFileName = `hsc-${requiredVersion}-${platform.os}-${platform.arch}`;
  const cacheDir = path.resolve(options?.cwd ?? process.cwd(), process.env.HSC_CACHE_DIR || '/tmp/hsc-cache');
  const cachePath = path.join(cacheDir, cacheFileName);

  // Check if version exists in cache
  let cachedVersionExists = false;
  if (!force && fs.existsSync(cachePath)) {
    try {
      const cachedVersion = readHscVersionAtPath(cachePath);
      if (cachedVersion.ok && cachedVersion.semver === requiredVersion) {
        cachedVersionExists = true;
        console.info(`Using cached hsc ${requiredVersion} from ${cachePath}`);
      }
    } catch {
      // Cache file exists but can't verify version, re-download
    }
  }

  // Download if not cached or force is true
  if (!cachedVersionExists) {
    ensureDirExists(cacheDir);

    console.info(`Installing ${COMPILER_NPM_PACKAGE}@${requiredVersion} from npm for ${platform.os}/${platform.arch}...`);
    try {
      downloadCompilerFromNpm(requiredVersion, platform, cachePath);
    } catch (error) {
      const message = `Cannot download compiler: ${error instanceof Error ? error.message : String(error)}. Choose a release shown by hst compiler:list; older Keygen-only releases are not available from npm.`;
      console.error(message);
      return { status: 'skipped', message };
    }
  }

  // Copy from cache to local bin directory
  try {
    ensureDirExists(installDir);
    const stagingDir = fs.mkdtempSync(path.join(installDir, '.hsc-install-'));
    try {
      const stagedBinary = path.join(stagingDir, 'hsc');
      fs.copyFileSync(cachePath, stagedBinary);
      fs.chmodSync(stagedBinary, 0o755);
      fs.renameSync(stagedBinary, installPath);
    } finally {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
    if (process.platform === 'darwin') {
      tryRemoveQuarantineAttribute(installPath);
    }

    const message = cachedVersionExists
      ? `hsc ${requiredVersion} copied from cache to ${installPath}`
      : `hsc ${requiredVersion} downloaded and installed to ${installPath}`;

    return { status: 'downloaded', message, installedPath: installPath };
  } catch (err) {
    const message = `Failed to install compiler to ${installPath}: ${(err as Error).message}`;
    console.error(message);
    return { status: 'skipped', message };
  }
}

function removeLegacyCompilerPin(cwd: string): void {
  const file = path.join(cwd, 'hosanna.json');
  if (!fs.existsSync(file)) return;
  const config = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid optional legacy hosanna.json.');
  if (!Object.prototype.hasOwnProperty.call(config, 'transpiler-version')) return;
  assertMutableProjectFilesAreNotSymlinks(cwd, ['hosanna.json']);
  delete config['transpiler-version'];
  if (Object.keys(config).length === 0) fs.unlinkSync(file);
  else fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
}

export async function installCompiler(
  requiredVersion?: string,
  options: { force?: boolean; sudo?: boolean; cwd?: string } = {},
): Promise<InstallResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const project = resolveCompilerProject(cwd);
  const requested = requiredVersion === undefined ? undefined : normalizeVersion(requiredVersion);
  if (requiredVersion !== undefined && !requested) {
    return { status: 'skipped', message: `Invalid compiler version: ${requiredVersion}. Specify an exact npm release version.` };
  }
  if (project.developerOverride && !options.force) {
    const status = getCompilerStatus(cwd);
    if (!status.installed) return { status: 'skipped', message: `The developer hsc wrapper at ${project.executablePath} cannot run. Repair it or use --force to replace it with the npm compiler.` };
    try {
      if (project.source === 'npm') removeLegacyCompilerPin(cwd);
      return { status: 'developer_install', message: `Using local hsc wrapper at ${project.executablePath}`, installedPath: project.executablePath };
    } catch (error) {
      return { status: 'skipped', message: `Cannot migrate the legacy compiler pin: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
  if (!requested && project.source === 'legacy' && project.requiredVersion) {
    return installCachedCompiler(project.requiredVersion, options);
  }
  if (!requested && project.source !== 'npm') {
    return { status: 'skipped', message: project.error ?? 'Declare @tantawowa/hsc in package.json with npm install --save-dev --save-exact @tantawowa/hsc, or run hst compiler:install <version>.' };
  }
  const current = getCompilerStatus(cwd);
  if (!options.force && current.installed && current.matchesConfigured && (!requested || requested === project.declaredVersion)) {
    try {
      removeLegacyCompilerPin(cwd);
      return { status: 'up_to_date', message: `hsc ${current.installedVersion} already installed by npm at ${current.installedPath}`, installedPath: current.installedPath };
    } catch (error) {
      return { status: 'skipped', message: `Cannot migrate the legacy compiler pin: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
  try {
    assertMutableProjectFilesAreNotSymlinks(cwd, ['package.json']);
    assertMutableProjectFilesAreNotSymlinks(project.npmRoot, ['package.json', 'package-lock.json', 'npm-shrinkwrap.json']);
    if (!fs.existsSync(path.join(cwd, 'package.json'))) throw new Error('package.json is required for npm compiler installation. Run npm init first.');
    const args = ['install', '--prefix', project.npmRoot, '--ignore-scripts', '--include=optional', '--include=dev', '--no-audit', '--no-fund',
      `--@tantawowa:registry=${COMPILER_NPM_REGISTRY}`];
    if (project.npmWorkspace) args.push('--workspace', project.npmWorkspace);
    if (requested) args.push(`${COMPILER_NPM_PACKAGE}@${requested}`, '--save-dev', '--save-exact');
    if (options.force) args.push('--force');
    const result = child_process.spawnSync('npm', args, { cwd: project.npmRoot, encoding: 'utf8', timeout: 180_000, maxBuffer: 4 * 1024 * 1024 });
    if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr?.trim() || `npm exited with status ${result.status}`);
    // Only the explicitly marked developer override may shadow an npm compiler.
    // --force replaces that override after npm has finished successfully.
    const backup = project.developerOverride && options.force ? fs.mkdtempSync(path.join(cwd, 'bin', '.hsc-override-')) : undefined;
    if (backup) fs.renameSync(project.executablePath, path.join(backup, 'hsc'));
    try {
      const installed = getCompilerStatus(cwd);
      if (installed.installType !== 'npm' || !installed.matchesConfigured || (requested && installed.installedVersion !== requested)) {
        throw new Error(installed.configurationError ?? `The installed compiler does not match package.json and its lockfile. Run npm ci --include=optional to restore the compiler and its native optional dependency.`);
      }
      removeLegacyCompilerPin(cwd);
      if (backup) fs.rmSync(backup, { recursive: true });
      return { status: 'downloaded', message: `hsc ${installed.installedVersion} installed by npm at ${installed.installedPath}`, installedPath: installed.installedPath };
    } catch (error) {
      if (backup) { fs.renameSync(path.join(backup, 'hsc'), project.executablePath); fs.rmdirSync(backup); }
      throw error;
    }
  } catch (error) {
    return { status: 'skipped', message: `Cannot install compiler: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export default installCompiler;
