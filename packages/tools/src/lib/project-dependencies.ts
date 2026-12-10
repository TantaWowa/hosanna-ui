import * as childProcess from 'child_process';
import fs from 'fs';
import path from 'path';
import { minimatch } from 'minimatch';
import * as semver from 'semver';
import { assertMutableProjectFilesAreNotSymlinks } from './project-file-safety.js';
import { withSystemPathFallback } from './spawn-env.js';

export const HOSANNA_CONSUMER_DEPENDENCY_MANIFEST = 'hosanna-consumer-dependencies.json';

export type ProjectDependencySection = 'dependencies' | 'devDependencies';
export type ProjectDependencyDeclarationSection = ProjectDependencySection | 'optionalDependencies';
export type ProjectDependencyManifestStatus = 'missing' | 'valid' | 'invalid';

export interface ProjectDependencyRequirement {
  name: string;
  section: ProjectDependencySection;
  requiredRange: string;
}

export interface ProjectDependencyDeclarationIssue {
  kind: 'missing' | 'wrong-section' | 'conflict';
  name: string;
  requiredSection: ProjectDependencySection;
  requiredRange: string;
  declaredSection?: ProjectDependencyDeclarationSection;
  declaredRange?: string;
  message: string;
}

export interface ProjectDependencyInstalledIssue {
  kind: 'missing' | 'invalid-package' | 'incompatible-version';
  name: string;
  requiredRange: string;
  installedVersion?: string;
  packageJsonPath: string;
  message: string;
}

export interface ProjectDependencyAudit {
  schemaVersion: 1;
  projectRoot: string;
  frameworkRoot: string;
  manifestPath: string;
  manifestStatus: ProjectDependencyManifestStatus;
  requirements: ProjectDependencyRequirement[];
  declarationIssues: ProjectDependencyDeclarationIssue[];
  installedIssues: ProjectDependencyInstalledIssue[];
  errors: string[];
  foreignLockfiles: string[];
  packageManager?: string;
  /** Effective package-manager/workspace root; mutations are blocked when set. */
  packageManagerRoot?: string;
  ok: boolean;
  repairable: boolean;
}

export interface ProjectDependencyRunnerResult {
  status: number | null;
  error?: Error;
}

export type ProjectDependencyRunner = (
  command: string,
  args: string[],
  options: childProcess.SpawnSyncOptions,
) => ProjectDependencyRunnerResult;

export interface ReconcileProjectDependenciesOptions {
  projectRoot?: string;
  frameworkRoot?: string;
  runner?: ProjectDependencyRunner;
}

export interface ProjectDependencyReconcileResult {
  schemaVersion: 1;
  success: boolean;
  status: 'healthy' | 'no-requirements' | 'repaired' | 'blocked' | 'failed';
  auditBefore: ProjectDependencyAudit;
  auditAfter: ProjectDependencyAudit;
  packageJsonChanged: boolean;
  installRan: boolean;
  rolledBack: boolean;
  actions: string[];
  errors: string[];
}

interface ConsumerDependencyManifest {
  schemaVersion: 1;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}

interface AppPackageState {
  path: string;
  raw: string;
  value: Record<string, unknown>;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  optionalDependencies: Record<string, string>;
  packageManager?: string;
  indent: string | number;
  newline: '\n' | '\r\n';
  trailingNewline: boolean;
}

interface FileSnapshot {
  exists: boolean;
  content?: Buffer;
}

const FOREIGN_LOCKFILE_NAMES = [
  'yarn.lock',
  'pnpm-lock.yaml',
  'pnpm-lock.yml',
  'bun.lock',
  'bun.lockb',
  'deno.lock',
] as const;

const MANIFEST_KEYS = new Set(['schemaVersion', 'dependencies', 'devDependencies']);
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

export function auditProjectDependencies(
  projectRoot = process.cwd(),
  frameworkRoot = path.join(projectRoot, 'hosanna-ui'),
): ProjectDependencyAudit {
  const resolvedProjectRoot = path.resolve(projectRoot);
  const resolvedFrameworkRoot = path.resolve(frameworkRoot);
  const manifestPath = path.join(resolvedFrameworkRoot, HOSANNA_CONSUMER_DEPENDENCY_MANIFEST);
  const errors: string[] = [];
  const manifestResult = readConsumerDependencyManifest(manifestPath, errors);
  const requirements = manifestResult.manifest
    ? manifestRequirements(manifestResult.manifest)
    : [];
  const foreignLockfiles = FOREIGN_LOCKFILE_NAMES
    .filter(fileName => fs.existsSync(path.join(resolvedProjectRoot, fileName)));
  const packageManagerRoot = findAncestorPackageManagerRoot(resolvedProjectRoot);
  const declarationIssues: ProjectDependencyDeclarationIssue[] = [];
  const installedIssues: ProjectDependencyInstalledIssue[] = [];
  let packageManager: string | undefined;

  if (requirements.length > 0 && errors.length === 0) {
    const appPackage = readAppPackage(resolvedProjectRoot, errors);
    if (appPackage) {
      packageManager = appPackage.packageManager;
      for (const requirement of requirements) {
        auditDeclaration(requirement, appPackage, declarationIssues);
        auditInstalledPackage(resolvedProjectRoot, requirement, installedIssues);
      }
    }
  }

  const ok = errors.length === 0 && declarationIssues.length === 0 && installedIssues.length === 0;
  const repairable = !ok &&
    errors.length === 0 &&
    declarationIssues.every(issue => issue.kind !== 'conflict');

  return {
    schemaVersion: 1,
    projectRoot: resolvedProjectRoot,
    frameworkRoot: resolvedFrameworkRoot,
    manifestPath,
    manifestStatus: manifestResult.status,
    requirements,
    declarationIssues,
    installedIssues,
    errors,
    foreignLockfiles: [...foreignLockfiles],
    packageManager,
    packageManagerRoot,
    ok,
    repairable,
  };
}

export function reconcileProjectDependencies(
  options: ReconcileProjectDependenciesOptions = {},
): ProjectDependencyReconcileResult {
  const projectRoot = path.resolve(options.projectRoot ?? process.cwd());
  const frameworkRoot = path.resolve(options.frameworkRoot ?? path.join(projectRoot, 'hosanna-ui'));
  const auditBefore = auditProjectDependencies(projectRoot, frameworkRoot);
  const base = {
    schemaVersion: 1 as const,
    auditBefore,
    packageJsonChanged: false,
    installRan: false,
    rolledBack: false,
    actions: [] as string[],
    errors: [] as string[],
  };

  if (auditBefore.manifestStatus === 'missing') {
    return {
      ...base,
      success: true,
      status: 'no-requirements',
      auditAfter: auditBefore,
    };
  }
  if (auditBefore.ok) {
    return {
      ...base,
      success: true,
      status: 'healthy',
      auditAfter: auditBefore,
    };
  }
  if (!auditBefore.repairable) {
    return blockedResult(base, auditBefore, formatProjectDependencyProblems(auditBefore));
  }

  const mutationBlockers = dependencyMutationBlockers(auditBefore);
  if (mutationBlockers.length > 0) {
    return blockedResult(base, auditBefore, mutationBlockers);
  }

  const packageJsonPath = path.join(projectRoot, 'package.json');
  const packageLockPath = path.join(projectRoot, 'package-lock.json');
  const shrinkwrapPath = path.join(projectRoot, 'npm-shrinkwrap.json');
  const packageSnapshot = snapshotFile(packageJsonPath);
  const packageLockSnapshot = snapshotFile(packageLockPath);
  const shrinkwrapSnapshot = snapshotFile(shrinkwrapPath);
  const readErrors: string[] = [];
  const appPackage = readAppPackage(projectRoot, readErrors);
  if (!appPackage) {
    return blockedResult(base, auditBefore, readErrors);
  }

  const nextPackage = cloneJsonObject(appPackage.value);
  const nextDependencies = readPackageSection(nextPackage, 'dependencies', []);
  const nextDevDependencies = readPackageSection(nextPackage, 'devDependencies', []);
  const nextOptionalDependencies = readOptionalPackageSection(nextPackage, []);
  if (!nextDependencies || !nextDevDependencies || !nextOptionalDependencies) {
    return blockedResult(base, auditBefore, ['package.json dependency sections changed while reconciling.']);
  }
  let packageJsonChanged = false;
  const actions: string[] = [];

  for (const issue of auditBefore.declarationIssues) {
    if (issue.kind === 'conflict') continue;
    if (issue.requiredSection === 'dependencies') {
      const rangeToKeep = issue.declaredRange ?? issue.requiredRange;
      const alreadyInRuntime = Object.prototype.hasOwnProperty.call(nextDependencies, issue.name);
      nextDependencies[issue.name] = rangeToKeep;
      if (Object.prototype.hasOwnProperty.call(nextDevDependencies, issue.name)) {
        delete nextDevDependencies[issue.name];
      }
      if (Object.prototype.hasOwnProperty.call(nextOptionalDependencies, issue.name)) {
        delete nextOptionalDependencies[issue.name];
      }
      actions.push(alreadyInRuntime && issue.declaredSection === 'optionalDependencies'
        ? `Removed the duplicate optional declaration for ${issue.name}.`
        : issue.kind === 'wrong-section'
          ? `Moved ${issue.name}@${rangeToKeep} to dependencies.`
          : `Added ${issue.name}@${rangeToKeep} to dependencies.`);
    } else {
      const rangeToKeep = issue.declaredRange ?? issue.requiredRange;
      const alreadyInRuntime = Object.prototype.hasOwnProperty.call(nextDependencies, issue.name);
      if (!alreadyInRuntime) {
        nextDevDependencies[issue.name] = rangeToKeep;
      }
      if (Object.prototype.hasOwnProperty.call(nextOptionalDependencies, issue.name)) {
        delete nextOptionalDependencies[issue.name];
      }
      actions.push(alreadyInRuntime
        ? `Removed the duplicate optional declaration for ${issue.name}.`
        : issue.kind === 'wrong-section'
          ? `Moved ${issue.name}@${rangeToKeep} to devDependencies.`
          : `Added ${issue.name}@${rangeToKeep} to devDependencies.`);
    }
    packageJsonChanged = true;
  }

  if (packageJsonChanged) {
    if (Object.keys(nextDependencies).length > 0) nextPackage.dependencies = nextDependencies;
    else delete nextPackage.dependencies;
    if (Object.keys(nextDevDependencies).length > 0) nextPackage.devDependencies = nextDevDependencies;
    else delete nextPackage.devDependencies;
    if (Object.keys(nextOptionalDependencies).length > 0) nextPackage.optionalDependencies = nextOptionalDependencies;
    else delete nextPackage.optionalDependencies;
    writePackageJsonAtomic(appPackage, nextPackage);
  }

  const runner = options.runner ?? defaultProjectDependencyRunner;
  const installArgs = auditBefore.requirements.some(requirement => requirement.section === 'devDependencies')
    ? ['install', '--include=dev']
    : ['install'];
  let runnerResult: ProjectDependencyRunnerResult;
  try {
    runnerResult = runner('npm', installArgs, {
      cwd: projectRoot,
      stdio: 'inherit',
      env: withSystemPathFallback(process.env),
    });
  } catch (error) {
    runnerResult = { status: null, error: error instanceof Error ? error : new Error(String(error)) };
  }

  if (runnerResult.error || runnerResult.status !== 0) {
    restoreFile(packageJsonPath, packageSnapshot);
    restoreFile(packageLockPath, packageLockSnapshot);
    restoreFile(shrinkwrapPath, shrinkwrapSnapshot);
    const detail = runnerResult.error?.message ?? `exit code ${String(runnerResult.status)}`;
    const auditAfter = auditProjectDependencies(projectRoot, frameworkRoot);
    return {
      ...base,
      success: false,
      status: 'failed',
      auditAfter,
      packageJsonChanged,
      installRan: true,
      rolledBack: true,
      actions,
      errors: [`npm install failed (${detail}); restored package.json and npm lockfiles.`],
    };
  }

  const auditAfter = auditProjectDependencies(projectRoot, frameworkRoot);
  if (!auditAfter.ok) {
    restoreFile(packageJsonPath, packageSnapshot);
    restoreFile(packageLockPath, packageLockSnapshot);
    restoreFile(shrinkwrapPath, shrinkwrapSnapshot);
    return {
      ...base,
      success: false,
      status: 'failed',
      auditAfter: auditProjectDependencies(projectRoot, frameworkRoot),
      packageJsonChanged,
      installRan: true,
      rolledBack: true,
      actions,
      errors: [
        'npm install completed but the Hosanna consumer dependency audit still failed; restored package.json and npm lockfiles.',
        ...formatProjectDependencyProblems(auditAfter),
      ],
    };
  }

  if (auditBefore.installedIssues.length > 0) {
    actions.push(`Installed ${auditBefore.installedIssues.length} missing or incompatible package(s).`);
  }
  return {
    ...base,
    success: true,
    status: 'repaired',
    auditAfter,
    packageJsonChanged,
    installRan: true,
    actions,
  };
}

export function ensureProjectDependencies(
  options: ReconcileProjectDependenciesOptions = {},
): ProjectDependencyReconcileResult {
  const result = reconcileProjectDependencies(options);
  if (!result.success) {
    throw new Error([
      'Unable to reconcile Hosanna consumer dependencies.',
      ...result.errors,
      ...formatProjectDependencyProblems(result.auditAfter),
      'Resolve the conflicts above, then run `hst doctor --fix`.',
    ].filter((value, index, values) => values.indexOf(value) === index).join('\n'));
  }
  if (result.status === 'repaired') {
    console.info(`✅ Hosanna consumer dependencies repaired (${result.actions.join(' ')})`);
  }
  return result;
}

export function formatProjectDependencyProblems(audit: ProjectDependencyAudit): string[] {
  return [
    ...audit.errors,
    ...audit.declarationIssues.map(issue => issue.message),
    ...audit.installedIssues.map(issue => issue.message),
  ];
}

function readConsumerDependencyManifest(
  manifestPath: string,
  errors: string[],
): { status: ProjectDependencyManifestStatus; manifest?: ConsumerDependencyManifest } {
  if (!fs.existsSync(manifestPath)) return { status: 'missing' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
  } catch (error) {
    errors.push(`Invalid ${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST}: ${error instanceof Error ? error.message : String(error)}`);
    return { status: 'invalid' };
  }
  if (!isRecord(parsed)) {
    errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} must contain a JSON object.`);
    return { status: 'invalid' };
  }
  if (parsed.schemaVersion !== 1) {
    errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} must use schemaVersion 1; found ${JSON.stringify(parsed.schemaVersion)}.`);
  }
  const unknownKeys = Object.keys(parsed).filter(key => !MANIFEST_KEYS.has(key));
  if (unknownKeys.length > 0) {
    errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} has unknown field(s): ${unknownKeys.join(', ')}.`);
  }
  for (const requiredKey of MANIFEST_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(parsed, requiredKey)) {
      errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} schemaVersion 1 must declare ${requiredKey}.`);
    }
  }
  const dependencies = readManifestSection(parsed.dependencies, 'dependencies', errors);
  const devDependencies = readManifestSection(parsed.devDependencies, 'devDependencies', errors);
  if (!dependencies || !devDependencies || errors.length > 0) return { status: 'invalid' };
  const duplicates = Object.keys(dependencies).filter(name => Object.prototype.hasOwnProperty.call(devDependencies, name));
  if (duplicates.length > 0) {
    errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} declares package(s) in both sections: ${duplicates.join(', ')}.`);
    return { status: 'invalid' };
  }
  return {
    status: 'valid',
    manifest: { schemaVersion: 1, dependencies, devDependencies },
  };
}

function readManifestSection(
  value: unknown,
  section: ProjectDependencySection,
  errors: string[],
): Record<string, string> | undefined {
  if (!isRecord(value)) {
    errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} ${section} must be an object of package names to semver ranges.`);
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [name, range] of Object.entries(value)) {
    if (!PACKAGE_NAME_PATTERN.test(name)) {
      errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} contains invalid package name ${JSON.stringify(name)}.`);
      continue;
    }
    if (typeof range !== 'string' || !range.trim() || !isSatisfiableSemverRange(range)) {
      errors.push(`${HOSANNA_CONSUMER_DEPENDENCY_MANIFEST} has invalid semver range for ${name}: ${JSON.stringify(range)}.`);
      continue;
    }
    result[name] = range.trim();
  }
  return result;
}

function manifestRequirements(manifest: ConsumerDependencyManifest): ProjectDependencyRequirement[] {
  return (['dependencies', 'devDependencies'] as const).flatMap(section => (
    Object.entries(manifest[section]).map(([name, requiredRange]) => ({ name, section, requiredRange }))
  ));
}

function readAppPackage(projectRoot: string, errors: string[]): AppPackageState | undefined {
  const packagePath = path.join(projectRoot, 'package.json');
  if (!fs.existsSync(packagePath)) {
    errors.push(`Consumer package.json is missing at ${packagePath}.`);
    return undefined;
  }
  let raw: string;
  let parsed: unknown;
  try {
    raw = fs.readFileSync(packagePath, 'utf8');
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    errors.push(`Consumer package.json is invalid at ${packagePath}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
  if (!isRecord(parsed)) {
    errors.push(`Consumer package.json must contain a JSON object at ${packagePath}.`);
    return undefined;
  }
  const dependencies = readPackageSection(parsed, 'dependencies', errors);
  const devDependencies = readPackageSection(parsed, 'devDependencies', errors);
  const optionalDependencies = readOptionalPackageSection(parsed, errors);
  if (!dependencies || !devDependencies || !optionalDependencies) return undefined;
  const indentation = /\n([\t ]+)"/.exec(raw)?.[1] ?? 2;
  return {
    path: packagePath,
    raw,
    value: parsed,
    dependencies,
    devDependencies,
    optionalDependencies,
    packageManager: typeof parsed.packageManager === 'string' ? parsed.packageManager : undefined,
    indent: indentation,
    newline: raw.includes('\r\n') ? '\r\n' : '\n',
    trailingNewline: raw.endsWith('\n'),
  };
}

function readOptionalPackageSection(
  packageJson: Record<string, unknown>,
  errors: string[],
): Record<string, string> | undefined {
  const value = packageJson.optionalDependencies;
  if (value === undefined) return {};
  if (!isRecord(value)) {
    errors.push('Consumer package.json optionalDependencies must be an object.');
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [name, range] of Object.entries(value)) {
    if (typeof range !== 'string' || !range.trim()) {
      errors.push(`Consumer package.json optionalDependencies.${name} must be a non-empty string.`);
      continue;
    }
    result[name] = range;
  }
  return result;
}

function readPackageSection(
  packageJson: Record<string, unknown>,
  section: ProjectDependencySection,
  errors: string[],
): Record<string, string> | undefined {
  const value = packageJson[section];
  if (value === undefined) return {};
  if (!isRecord(value)) {
    errors.push(`Consumer package.json ${section} must be an object.`);
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [name, range] of Object.entries(value)) {
    if (typeof range !== 'string' || !range.trim()) {
      errors.push(`Consumer package.json ${section}.${name} must be a non-empty string.`);
      continue;
    }
    result[name] = range;
  }
  return result;
}

function auditDeclaration(
  requirement: ProjectDependencyRequirement,
  appPackage: AppPackageState,
  issues: ProjectDependencyDeclarationIssue[],
): void {
  const runtimeRange = appPackage.dependencies[requirement.name];
  const developmentRange = appPackage.devDependencies[requirement.name];
  const optionalRange = appPackage.optionalDependencies[requirement.name];
  if (optionalRange !== undefined && !isSafeDeclaredRange(optionalRange, requirement.requiredRange)) {
    issues.push(rangeConflictIssue(requirement, 'optionalDependencies', optionalRange));
    return;
  }
  if (runtimeRange !== undefined && developmentRange !== undefined) {
    issues.push(conflictIssue(
      requirement,
      requirement.section,
      `${runtimeRange} and ${developmentRange}`,
      `${requirement.name} is declared in both dependencies and devDependencies; keep one compatible direct declaration.`,
    ));
    return;
  }

  if (requirement.section === 'dependencies') {
    if (runtimeRange !== undefined) {
      if (!isSafeDeclaredRange(runtimeRange, requirement.requiredRange)) {
        issues.push(rangeConflictIssue(requirement, 'dependencies', runtimeRange));
      } else if (optionalRange !== undefined) {
        issues.push(optionalDependencyMoveIssue(requirement, runtimeRange, optionalRange));
      }
      return;
    }
    if (developmentRange !== undefined) {
      if (!isSafeDeclaredRange(developmentRange, requirement.requiredRange)) {
        issues.push(rangeConflictIssue(requirement, 'devDependencies', developmentRange));
        return;
      }
      issues.push({
        kind: 'wrong-section',
        name: requirement.name,
        requiredSection: requirement.section,
        requiredRange: requirement.requiredRange,
        declaredSection: 'devDependencies',
        declaredRange: developmentRange,
        message: `${requirement.name}@${developmentRange} must move from devDependencies to dependencies (Hosanna requires ${requirement.requiredRange} at runtime).`,
      });
      return;
    }
    if (optionalRange !== undefined) {
      issues.push(optionalDependencyMoveIssue(requirement, optionalRange));
      return;
    }
  } else {
    if (runtimeRange !== undefined) {
      if (!isSafeDeclaredRange(runtimeRange, requirement.requiredRange)) {
        issues.push(rangeConflictIssue(requirement, 'dependencies', runtimeRange));
      } else if (optionalRange !== undefined) {
        issues.push(optionalDependencyMoveIssue(requirement, runtimeRange, optionalRange));
      }
      return;
    }
    if (developmentRange !== undefined) {
      if (!isSafeDeclaredRange(developmentRange, requirement.requiredRange)) {
        issues.push(rangeConflictIssue(requirement, 'devDependencies', developmentRange));
      } else if (optionalRange !== undefined) {
        issues.push(optionalDependencyMoveIssue(requirement, developmentRange, optionalRange));
      }
      return;
    }
    if (optionalRange !== undefined) {
      issues.push(optionalDependencyMoveIssue(requirement, optionalRange));
      return;
    }
  }

  issues.push({
    kind: 'missing',
    name: requirement.name,
    requiredSection: requirement.section,
    requiredRange: requirement.requiredRange,
    message: `${requirement.name}@${requirement.requiredRange} is missing from consumer ${requirement.section}.`,
  });
}

function optionalDependencyMoveIssue(
  requirement: ProjectDependencyRequirement,
  declaredRange: string,
  optionalRange = declaredRange,
): ProjectDependencyDeclarationIssue {
  return {
    kind: 'wrong-section',
    name: requirement.name,
    requiredSection: requirement.section,
    requiredRange: requirement.requiredRange,
    declaredSection: 'optionalDependencies',
    declaredRange,
    message: `${requirement.name}@${optionalRange} must move from optionalDependencies to ${requirement.section}; Hosanna requires it to be installed.`,
  };
}

function rangeConflictIssue(
  requirement: ProjectDependencyRequirement,
  section: ProjectDependencyDeclarationSection,
  declaredRange: string,
): ProjectDependencyDeclarationIssue {
  return conflictIssue(
    requirement,
    section,
    declaredRange,
    `${requirement.name} declares ${declaredRange} in ${section}, which is not safely contained by Hosanna's required range ${requirement.requiredRange}.`,
  );
}

function conflictIssue(
  requirement: ProjectDependencyRequirement,
  section: ProjectDependencyDeclarationSection,
  declaredRange: string,
  message: string,
): ProjectDependencyDeclarationIssue {
  return {
    kind: 'conflict',
    name: requirement.name,
    requiredSection: requirement.section,
    requiredRange: requirement.requiredRange,
    declaredSection: section,
    declaredRange,
    message,
  };
}

function isSafeDeclaredRange(declaredRange: string, requiredRange: string): boolean {
  if (!isSatisfiableSemverRange(declaredRange) || !isSatisfiableSemverRange(requiredRange)) return false;
  try {
    return semver.subset(declaredRange, requiredRange);
  } catch {
    return false;
  }
}

function isSatisfiableSemverRange(range: string): boolean {
  return semver.validRange(range) !== null && semver.minVersion(range) !== null;
}

function auditInstalledPackage(
  projectRoot: string,
  requirement: ProjectDependencyRequirement,
  issues: ProjectDependencyInstalledIssue[],
): void {
  const packageJsonPath = resolveInstalledPackageJson(projectRoot, requirement.name);
  if (!fs.existsSync(packageJsonPath)) {
    issues.push({
      kind: 'missing',
      name: requirement.name,
      requiredRange: requirement.requiredRange,
      packageJsonPath,
      message: `${requirement.name}@${requirement.requiredRange} is declared but not installed in the consumer's Node resolution path.`,
    });
    return;
  }
  let version: unknown;
  try {
    const parsed = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as unknown;
    version = isRecord(parsed) ? parsed.version : undefined;
  } catch (error) {
    issues.push({
      kind: 'invalid-package',
      name: requirement.name,
      requiredRange: requirement.requiredRange,
      packageJsonPath,
      message: `Installed ${requirement.name} package.json is invalid: ${error instanceof Error ? error.message : String(error)}`,
    });
    return;
  }
  if (typeof version !== 'string' || semver.valid(version) === null) {
    issues.push({
      kind: 'invalid-package',
      name: requirement.name,
      requiredRange: requirement.requiredRange,
      installedVersion: typeof version === 'string' ? version : undefined,
      packageJsonPath,
      message: `Installed ${requirement.name} has no valid semantic version in ${packageJsonPath}.`,
    });
    return;
  }
  if (!semver.satisfies(version, requirement.requiredRange)) {
    issues.push({
      kind: 'incompatible-version',
      name: requirement.name,
      requiredRange: requirement.requiredRange,
      installedVersion: version,
      packageJsonPath,
      message: `Installed ${requirement.name}@${version} does not satisfy Hosanna's required range ${requirement.requiredRange}.`,
    });
  }
}

function resolveInstalledPackageJson(projectRoot: string, packageName: string): string {
  let current = projectRoot;
  const packageParts = packageName.split('/');
  while (true) {
    const candidate = path.join(current, 'node_modules', ...packageParts, 'package.json');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) {
      return path.join(projectRoot, 'node_modules', ...packageParts, 'package.json');
    }
    current = parent;
  }
}

function dependencyMutationBlockers(audit: ProjectDependencyAudit): string[] {
  const blockers: string[] = [];
  try {
    assertMutableProjectFilesAreNotSymlinks(audit.projectRoot, [
      'package.json',
      'package-lock.json',
      'npm-shrinkwrap.json',
    ]);
  } catch (error) {
    blockers.push(error instanceof Error ? error.message : String(error));
  }
  if (audit.packageManagerRoot) {
    blockers.push(
      `Refusing to run npm install because the consumer belongs to package-manager root ${audit.packageManagerRoot}. Run the workspace's package manager manually from that root.`,
    );
  }
  if (audit.foreignLockfiles.length > 0) {
    blockers.push(
      `Refusing to run npm install because the project has non-package-lock lockfile(s): ${audit.foreignLockfiles.join(', ')}. Use the project's package manager manually.`,
    );
  }
  if (audit.packageManager && !audit.packageManager.startsWith('npm@')) {
    blockers.push(`Refusing to run npm install because package.json selects ${audit.packageManager}. Use that package manager manually.`);
  }
  return blockers;
}

function findAncestorPackageManagerRoot(projectRoot: string): string | undefined {
  if (fs.existsSync(path.join(projectRoot, 'pnpm-workspace.yaml'))) return projectRoot;

  let current = path.dirname(projectRoot);
  while (current !== path.dirname(current)) {
    const packageJsonPath = path.join(current, 'package.json');
    const patterns: string[] = [];
    if (fs.existsSync(packageJsonPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as unknown;
        if (isRecord(parsed)) patterns.push(...readWorkspacePatterns(parsed.workspaces));
      } catch {
        // A malformed ancestor package.json is not enough evidence to own this
        // consumer; keep walking to the repository boundary.
      }
    }
    // pnpm owns every package selected from a directory containing this file.
    // Treat the ancestor conservatively even when its YAML uses inline arrays,
    // anchors, or other forms we should not partially parse ourselves.
    if (fs.existsSync(path.join(current, 'pnpm-workspace.yaml'))) return current;
    const relativeConsumer = path.relative(current, projectRoot).split(path.sep).join('/');
    if (workspacePatternsMatch(patterns, relativeConsumer)) return current;
    if (lstatExists(path.join(current, '.git'))) return undefined;
    current = path.dirname(current);
  }
  return undefined;
}

function readWorkspacePatterns(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (isRecord(value) && Array.isArray(value.packages)) {
    return value.packages.filter((item): item is string => typeof item === 'string');
  }
  return [];
}

function workspacePatternsMatch(patterns: string[], relativeConsumer: string): boolean {
  const normalized = relativeConsumer.replace(/^\.\//, '').replace(/\/$/, '');
  const positive = patterns.filter(pattern => !pattern.trim().startsWith('!'));
  const negative = patterns
    .filter(pattern => pattern.trim().startsWith('!'))
    .map(pattern => pattern.trim().slice(1));
  const matches = (rawPattern: string): boolean => {
    const pattern = rawPattern.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/^\.\//, '').replace(/\/$/, '');
    return minimatch(normalized, pattern, { dot: true });
  };
  return positive.some(matches) && !negative.some(matches);
}

function lstatExists(targetPath: string): boolean {
  return fs.lstatSync(targetPath, { throwIfNoEntry: false }) !== undefined;
}

function blockedResult(
  base: Omit<ProjectDependencyReconcileResult, 'success' | 'status' | 'auditAfter'>,
  audit: ProjectDependencyAudit,
  errors: string[],
): ProjectDependencyReconcileResult {
  return {
    ...base,
    success: false,
    status: 'blocked',
    auditAfter: audit,
    errors,
  };
}

function snapshotFile(filePath: string): FileSnapshot {
  return fs.existsSync(filePath)
    ? { exists: true, content: fs.readFileSync(filePath) }
    : { exists: false };
}

function restoreFile(filePath: string, snapshot: FileSnapshot): void {
  if (!snapshot.exists) {
    fs.rmSync(filePath, { force: true });
    return;
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, snapshot.content!);
}

function writePackageJsonAtomic(appPackage: AppPackageState, nextPackage: Record<string, unknown>): void {
  const json = JSON.stringify(nextPackage, null, appPackage.indent).replace(/\n/g, appPackage.newline);
  const content = `${json}${appPackage.trailingNewline ? appPackage.newline : ''}`;
  const temporaryPath = `${appPackage.path}.hst-${process.pid}-${Date.now()}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, content, 'utf8');
    fs.renameSync(temporaryPath, appPackage.path);
  } finally {
    fs.rmSync(temporaryPath, { force: true });
  }
}

function cloneJsonObject(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

function defaultProjectDependencyRunner(
  command: string,
  args: string[],
  options: childProcess.SpawnSyncOptions,
): ProjectDependencyRunnerResult {
  const result = childProcess.spawnSync(command, args, options);
  return { status: result.status, error: result.error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
