import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { satisfies, valid, validRange } from 'semver';
import { minimatch } from 'minimatch';
import { COMPILER_NPM_PACKAGE } from './compiler-release-catalog.js';

type JsonObject = Record<string, unknown>;

export type CompilerProject = {
  source: 'npm' | 'legacy' | 'missing';
  npmRoot: string;
  npmWorkspace?: string;
  declaredVersion?: string;
  requiredVersion?: string;
  packageVersion?: string;
  executablePath: string;
  developerOverride: boolean;
  error?: string;
};

function readObject(file: string): JsonObject | undefined {
  if (!fs.existsSync(file)) return undefined;
  const value: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Expected a JSON object in ${file}.`);
  return value as JsonObject;
}

export function isCompilerDeveloperWrapper(file: string): boolean {
  try {
    const descriptor = fs.openSync(file, 'r');
    try {
      const header = Buffer.alloc(1024);
      const length = fs.readSync(descriptor, header, 0, header.length, 0);
      return header.subarray(0, length).toString('utf8').includes('install-local-hsc: local wrapper');
    } finally { fs.closeSync(descriptor); }
  } catch { return false; }
}

function npmProjectOwner(cwd: string): { npmRoot: string; npmWorkspace?: string } {
  let directory = path.dirname(cwd);
  while (directory !== cwd) {
    const manifest = readObject(path.join(directory, 'package.json'));
    const workspaces = manifest?.workspaces;
    const patterns = Array.isArray(workspaces) ? workspaces : (workspaces as { packages?: unknown[] } | undefined)?.packages;
    const relative = path.relative(directory, cwd).split(path.sep).join('/');
    if (patterns?.some(pattern => typeof pattern === 'string' && minimatch(relative, pattern))) {
      return { npmRoot: directory, npmWorkspace: relative };
    }
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return { npmRoot: cwd };
}

function lockedCompilerVersion(cwd: string, npmRoot: string): string | undefined {
  const lock = readObject(path.join(npmRoot, 'npm-shrinkwrap.json')) ?? readObject(path.join(npmRoot, 'package-lock.json'));
  if (!lock) return undefined;
  const packages = lock.packages as Record<string, { version?: string }> | undefined;
  let location = cwd;
  while (true) {
    const key = path.relative(npmRoot, path.join(location, 'node_modules', COMPILER_NPM_PACKAGE)).split(path.sep).join('/');
    const version = packages?.[key]?.version;
    if (version) return version;
    if (location === npmRoot) break;
    location = path.dirname(location);
  }
  const dependencies = lock.dependencies as Record<string, { version?: string }> | undefined;
  return npmRoot === cwd ? dependencies?.[COMPILER_NPM_PACKAGE]?.version : undefined;
}

/** One compiler selection for doctor, installation, and build execution. */
export function resolveCompilerProject(cwd = process.cwd()): CompilerProject {
  cwd = path.resolve(cwd);
  const localBinary = path.join(cwd, 'bin', 'hsc');
  const developerOverride = isCompilerDeveloperWrapper(localBinary);
  const result: CompilerProject = { source: 'missing', npmRoot: cwd, executablePath: localBinary, developerOverride };
  try {
    const manifest = readObject(path.join(cwd, 'package.json'));
    Object.assign(result, npmProjectOwner(cwd));
    const declarations = ['devDependencies', 'dependencies', 'optionalDependencies']
      .map(section => (manifest?.[section] as Record<string, unknown> | undefined)?.[COMPILER_NPM_PACKAGE])
      .filter(value => value !== undefined);
    if (declarations.length) {
      result.source = 'npm';
      result.executablePath = path.join(cwd, 'node_modules', COMPILER_NPM_PACKAGE, 'bin', 'hsc.cjs');
      if (declarations.some(value => typeof value !== 'string') || new Set(declarations).size !== 1) {
        throw new Error(`Declare one consistent ${COMPILER_NPM_PACKAGE} version in package.json.`);
      }
      const declared = declarations[0] as string;
      result.declaredVersion = declared;
      if (!validRange(declared)) throw new Error(`${COMPILER_NPM_PACKAGE} must declare a semantic version or range in package.json.`);
      const appRequire = createRequire(path.join(cwd, 'package.json'));
      let packageManifest: string | undefined;
      try { packageManifest = appRequire.resolve(`${COMPILER_NPM_PACKAGE}/package.json`); } catch { /* npm install will repair a missing dependency. */ }
      if (packageManifest) {
        const installed = readObject(packageManifest);
        if (installed?.name !== COMPILER_NPM_PACKAGE || typeof installed.version !== 'string' || !valid(installed.version)) {
          throw new Error(`Invalid ${COMPILER_NPM_PACKAGE} package at ${packageManifest}. Run npm ci --include=optional.`);
        }
        result.packageVersion = installed.version;
        const bin = installed.bin as { hsc?: string } | undefined;
        const entry = bin?.hsc;
        if (typeof entry !== 'string') throw new Error(`${COMPILER_NPM_PACKAGE} does not provide its hsc executable. Run npm ci --include=optional.`);
        const packageRoot = path.dirname(packageManifest);
        const executable = path.resolve(packageRoot, entry);
        const relative = path.relative(packageRoot, executable);
        if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error(`Invalid ${COMPILER_NPM_PACKAGE} executable path.`);
        result.executablePath = executable;
      }
      const locked = lockedCompilerVersion(cwd, result.npmRoot);
      if (locked && (!valid(locked) || !satisfies(locked, declared))) {
        throw new Error(`The locked ${COMPILER_NPM_PACKAGE} version ${locked} does not satisfy package.json ${declared}. Run npm install.`);
      }
      result.requiredVersion = locked ?? valid(declared) ??
        (result.packageVersion && satisfies(result.packageVersion, declared) ? result.packageVersion : undefined);
    } else {
      const legacy = readObject(path.join(cwd, 'hosanna.json'));
      const version = legacy?.['transpiler-version'];
      if (typeof version === 'string' && valid(version)) {
        result.source = 'legacy';
        result.requiredVersion = valid(version) ?? undefined;
      } else if (version !== undefined) {
        throw new Error('Invalid transpiler-version in legacy hosanna.json. Install an exact @tantawowa/hsc npm dependency.');
      }
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  if (developerOverride) result.executablePath = localBinary;
  return result;
}

export function resolveCompilerCommand(cwd = process.cwd()): string {
  const compiler = resolveCompilerProject(cwd);
  const relative = path.relative(path.resolve(cwd), compiler.executablePath);
  return relative.split(path.sep).join('/');
}
