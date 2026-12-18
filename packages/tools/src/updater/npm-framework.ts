import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { spawnSync } from 'child_process';
import { ensureProjectDependencies, type ProjectDependencyRunner } from '../lib/project-dependencies';
import { ensureHosannaSymlinks, prepareGitIgnore } from './sdk-manager';
import { planFrameworkScriptMigration } from './framework-script-migration';
import { beginProjectInstallTransaction, commitProjectInstallTransaction, rollbackProjectInstallTransaction } from './project-install-transaction';

export const FRAMEWORK_PACKAGE = '@tantawowa/hosanna-ui';
export const LEGACY_FRAMEWORK_FIELDS = [
  'git-url', 'sdk-version', 'branch', 'distribution', 'flavour', 'platforms', 'local-sdk-mode', 'local-sdk-path', 'source-path',
] as const;

export type InstalledFramework = { packageRoot: string; version: string };
export type InstallSdkOptions = {
  projectRoot?: string;
  skipConsumerDependencyReconciliation?: boolean;
  dependencyRunner?: ProjectDependencyRunner;
};
export type MigrateSdkOptions = InstallSdkOptions & { replaceExisting?: boolean };

function readObject(file: string): Record<string, unknown> {
  const value: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Expected a JSON object in ${file}.`);
  return value as Record<string, unknown>;
}

/** Detect package links routed through the compatibility path we replace. */
function assertIndependentPackagePath(packageRoot: string, compatibilityRoot: string): void {
  let target = path.resolve(packageRoot);
  for (let followed = 0; followed < 40; followed++) {
    const parsed = path.parse(target);
    const segments = target.slice(parsed.root.length).split(path.sep).filter(Boolean);
    let current = parsed.root;
    let redirected = false;
    for (const [index, segment] of segments.entries()) {
      current = path.join(current, segment);
      if (current === compatibilityRoot) {
        throw new Error('The npm framework resolves through the legacy hosanna-ui folder. Install or link a package outside that folder first.');
      }
      if (fs.lstatSync(current).isSymbolicLink()) {
        target = path.resolve(path.dirname(current), fs.readlinkSync(current), ...segments.slice(index + 1));
        redirected = true;
        break;
      }
    }
    if (!redirected) return;
  }
  throw new Error('The npm framework package has too many symbolic links.');
}

export function resolveInstalledFramework(projectRoot?: string): InstalledFramework;
export function resolveInstalledFramework(projectRoot: string, options: { optional: true }): InstalledFramework | undefined;
export function resolveInstalledFramework(projectRoot = process.cwd(), options?: { optional: true }): InstalledFramework | undefined {
  const root = path.resolve(projectRoot);
  const instruction = `Run npm install --save-dev --save-exact ${FRAMEWORK_PACKAGE} and retry.`;
  if (options?.optional && !fs.existsSync(path.join(root, 'package.json'))) return undefined;
  const appManifest = readObject(path.join(root, 'package.json'));
  const declarations = [appManifest.dependencies, appManifest.devDependencies, appManifest.optionalDependencies];
  if (!declarations.some(section => section && typeof section === 'object' && FRAMEWORK_PACKAGE in section)) {
    if (options?.optional) return undefined;
    throw new Error(`${FRAMEWORK_PACKAGE} must be declared in the app package.json. ${instruction}`);
  }
  const appRequire = createRequire(path.join(root, 'package.json'));
  let resolvedManifest: string;
  try {
    resolvedManifest = appRequire.resolve(`${FRAMEWORK_PACKAGE}/package.json`);
  } catch (error) {
    if (options?.optional && (error as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') return undefined;
    throw new Error(`${FRAMEWORK_PACKAGE} is not installed for ${root}. ${instruction}`);
  }
  // Preserve npm's logical package path even when npm link/file dependencies
  // resolve to a checkout. A later npm reinstall can replace that package.
  const candidate = appRequire.resolve.paths(FRAMEWORK_PACKAGE)?.map(directory => path.join(directory, FRAMEWORK_PACKAGE))
    .find(directory => {
      try { return fs.realpathSync(path.join(directory, 'package.json')) === fs.realpathSync(resolvedManifest); }
      catch { return false; }
    });
  const packageRoot = candidate ?? path.dirname(resolvedManifest);
  const manifest = readObject(resolvedManifest);
  if (manifest.name !== FRAMEWORK_PACKAGE || typeof manifest.version !== 'string' || !manifest.version) {
    throw new Error(`Invalid Hosanna framework package at ${packageRoot}.`);
  }
  for (const directory of ['src/hosanna-ui', 'src/hosanna-bridge-core']) {
    if (!fs.statSync(path.join(packageRoot, directory), { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(`Hosanna framework package is missing ${directory}: ${packageRoot}`);
    }
  }
  const destination = path.join(fs.realpathSync(root), 'hosanna-ui');
  assertIndependentPackagePath(packageRoot, destination);
  const relative = path.relative(destination, fs.realpathSync(packageRoot));
  if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) {
    throw new Error('The npm framework cannot point inside the legacy hosanna-ui folder. Install or link a package outside that folder first.');
  }
  return { packageRoot, version: manifest.version };
}

function legacyOverridePath(projectRoot: string): string {
  const dotGit = path.join(projectRoot, '.git');
  const stat = fs.lstatSync(dotGit, { throwIfNoEntry: false });
  if (stat?.isDirectory()) return path.join(dotGit, 'hosanna-source-override.json');
  if (stat?.isFile()) {
    const match = fs.readFileSync(dotGit, 'utf8').trim().match(/^gitdir:\s*(.+)$/i);
    if (match) return path.join(path.resolve(projectRoot, match[1]), 'hosanna-source-override.json');
  }
  return path.join(projectRoot, '.hosanna-tools', 'source.local.json');
}

export function hasLegacyFrameworkOverride(projectRoot: string): boolean {
  return fs.existsSync(legacyOverridePath(path.resolve(projectRoot)));
}

function readConfig(projectRoot: string): Record<string, unknown> {
  const file = path.join(projectRoot, 'hosanna.json');
  return fs.existsSync(file) ? readObject(file) : {};
}

function integrate(projectRoot: string, framework: InstalledFramework, options: InstallSdkOptions): void {
  const destination = path.join(projectRoot, 'hosanna-ui');
  const expected = path.relative(projectRoot, framework.packageRoot);
  const stat = fs.lstatSync(destination, { throwIfNoEntry: false });
  if (!stat?.isSymbolicLink() || fs.readlinkSync(destination) !== expected) {
    fs.rmSync(destination, { recursive: true, force: true });
    fs.symlinkSync(expected, destination, 'dir');
  }
  if (!options.skipConsumerDependencyReconciliation) {
    ensureProjectDependencies({ projectRoot, runner: options.dependencyRunner });
  }
  ensureHosannaSymlinks(destination, projectRoot);
  prepareGitIgnore(projectRoot);
}

async function install(options: MigrateSdkOptions, migration: boolean): Promise<InstalledFramework> {
  const projectRoot = path.resolve(options.projectRoot ?? process.cwd());
  const framework = resolveInstalledFramework(projectRoot);
  const config = readConfig(projectRoot);
  const packagePath = path.join(projectRoot, 'package.json');
  const appPackage = readObject(packagePath);
  const scriptMigration = planFrameworkScriptMigration(appPackage.scripts);
  if (!migration && scriptMigration.changed.length > 0) {
    throw new Error(`Legacy package.json scripts require hst sdk:migrate: ${scriptMigration.changed.join(', ')}.`);
  }
  const obsoleteFields = LEGACY_FRAMEWORK_FIELDS.filter(field => field in config);
  const overridePath = legacyOverridePath(projectRoot);
  if (!migration && (obsoleteFields.length > 0 || fs.existsSync(overridePath))) {
    throw new Error('Legacy Hosanna framework source configuration remains. Run hst sdk:migrate --replace-existing after installing the npm framework.');
  }
  const destination = path.join(projectRoot, 'hosanna-ui');
  const stat = fs.lstatSync(destination, { throwIfNoEntry: false });
  const compatible = stat?.isSymbolicLink() && path.resolve(projectRoot, fs.readlinkSync(destination)) === framework.packageRoot;
  if (stat && !compatible) {
    if (!migration || !options.replaceExisting) {
      throw new Error(`${destination} already exists. Run hst sdk:migrate --replace-existing to replace the old SDK.`);
    }
    // Unlinking an external checkout is safe. A real checkout must be clean,
    // even with --replace-existing, so migration never discards local work.
    if (!stat.isSymbolicLink() && fs.existsSync(path.join(destination, '.git'))) {
      const metadata = fs.lstatSync(path.join(destination, '.git'));
      if (!metadata.isDirectory()) throw new Error('Remove this Git worktree/submodule with Git before migrating the framework.');
      const status = spawnSync('git', ['-C', destination, 'status', '--porcelain'], { encoding: 'utf8' });
      if (status.error || status.status !== 0) throw new Error('Cannot inspect the legacy SDK checkout; migration aborted.');
      if (status.stdout.trim()) throw new Error('The legacy SDK checkout has uncommitted changes. Commit or move it before migrating.');
    }
  }
  const preservedRoot = stat && !stat.isSymbolicLink() ? path.join(projectRoot, 'hosanna-ui.before-npm') : undefined;
  if (preservedRoot && fs.lstatSync(preservedRoot, { throwIfNoEntry: false })) {
    throw new Error(`A previous SDK backup exists at ${preservedRoot}. Move it before migrating.`);
  }
  const transaction = beginProjectInstallTransaction(projectRoot, { externalPaths: migration ? [overridePath] : [] });
  let preserved = false;
  try {
    if (migration) {
      if (scriptMigration.changed.length > 0) {
        appPackage.scripts = scriptMigration.scripts;
        fs.writeFileSync(packagePath, `${JSON.stringify(appPackage, null, 2)}\n`);
      }
      for (const field of LEGACY_FRAMEWORK_FIELDS) delete config[field];
      if (obsoleteFields.length > 0) fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), `${JSON.stringify(config, null, 2)}\n`);
      fs.rmSync(overridePath, { force: true });
    }
    if (preservedRoot) {
      fs.renameSync(destination, preservedRoot);
      preserved = true;
    }
    integrate(projectRoot, framework, options);
    commitProjectInstallTransaction(transaction);
    if (preservedRoot) console.info(`Previous framework files and Git history preserved at ${preservedRoot}.`);
    console.info(`Hosanna framework ${framework.version} integrated from ${framework.packageRoot}. Update it with npm install ${FRAMEWORK_PACKAGE}@<version>.`);
    return framework;
  } catch (error) {
    try {
      rollbackProjectInstallTransaction(transaction);
      if (preserved && preservedRoot) fs.rmSync(preservedRoot, { recursive: true, force: true });
    }
    catch (rollbackError) { throw new AggregateError([error, rollbackError], 'Hosanna integration failed and rollback was incomplete.'); }
    throw error;
  }
}

export function installSdk(options: InstallSdkOptions = {}): Promise<InstalledFramework> {
  return install(options, false);
}

export function migrateSdk(options: MigrateSdkOptions = {}): Promise<InstalledFramework> {
  return install(options, true);
}
