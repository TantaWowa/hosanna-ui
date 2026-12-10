import fs from 'fs';
import path from 'path';
import {
  getCombinedRegistryFolders,
  loadEffectiveRegistry,
  readFrameworkVersion,
  resolveSymlinkFolders,
  RETIRED_REGISTRY_FOLDERS,
  type ResolvedSymlinkFolders,
  type RegistrySource,
  type SymlinkRegistry,
} from './symlink-registry';

export type SymlinkStatus = 'ok' | 'missing' | 'wrong-target' | 'not-a-symlink' | 'source-missing' | 'obsolete';

export type SymlinkInspection = {
  folder: string; // e.g. 'src/hosanna-game'
  status: SymlinkStatus;
  expectedTarget?: string; // relative, e.g. '../hosanna-ui/src/hosanna-game'
  foundTarget?: string; // readlink result when applicable
};

export type SymlinkAudit = {
  activeFolders: string[];
  matchedKey: string | null;
  registrySource: RegistrySource; // built-in registry or hosanna.json "symlink-registry" override
  extraFolders: string[]; // from hosanna.json "symlink-extra-folders"
  registryWarning?: string; // set when a hosanna.json override/extras key exists but is invalid
  versionWarning?: string;
  inspections: SymlinkInspection[];
};

export type SyncOptions = {
  // true: a real dir/file at an active path is removed and replaced.
  // false (env fix): real dirs/files are never deleted; reported in blockedNonSymlinks.
  replaceNonSymlinks: boolean;
  verbose?: boolean;
};

export type SyncResult = {
  created: string[];
  repaired: string[];
  unchanged: string[];
  skippedMissingSource: string[]; // registry folder absent in the checkout
  removedObsolete: string[]; // symlink at a union-but-not-active path
  blockedNonSymlinks: string[]; // only populated when replaceNonSymlinks === false
};

// Relative link target from the project folder to the framework checkout folder.
export function expectedLinkTarget(projectDir: string, repoDir: string, folder: string): string {
  const targetDir = path.join(projectDir, folder);
  return path.relative(path.dirname(targetDir), path.join(repoDir, folder));
}

function lstatIfExists(p: string): fs.Stats | null {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

function resolveProjectSymlinkFolders(_projectDir: string, repoDir: string, registry: SymlinkRegistry): ResolvedSymlinkFolders {
  return resolveSymlinkFolders(readFrameworkVersion(repoDir), registry);
}

// Read-only audit for `hst env`. Returns null when the hosanna-ui checkout is
// absent entirely (other env checks cover that case).
export function auditProjectSymlinks(projectDir: string, repoDir = path.join(projectDir, 'hosanna-ui')): SymlinkAudit | null {
  if (!fs.existsSync(repoDir)) {
    return null;
  }

  const effective = loadEffectiveRegistry(projectDir);
  const resolved = resolveProjectSymlinkFolders(projectDir, repoDir, effective.registry);
  const activeFolders = mergeActiveFolders(resolved.folders, effective.extraFolders);
  const activeSet = new Set(activeFolders);
  const inspections: SymlinkInspection[] = [];

  for (const folder of activeFolders) {
    const targetDir = path.join(projectDir, folder);
    const expected = expectedLinkTarget(projectDir, repoDir, folder);
    const sourceExists = fs.existsSync(path.join(repoDir, folder));
    const stat = lstatIfExists(targetDir);

    if (!sourceExists) {
      inspections.push({ folder, status: 'source-missing', expectedTarget: expected });
      continue;
    }
    if (stat == null) {
      inspections.push({ folder, status: 'missing', expectedTarget: expected });
      continue;
    }
    if (!stat.isSymbolicLink()) {
      inspections.push({ folder, status: 'not-a-symlink', expectedTarget: expected });
      continue;
    }
    const found = fs.readlinkSync(targetDir);
    if (path.normalize(found) === path.normalize(expected)) {
      inspections.push({ folder, status: 'ok', expectedTarget: expected, foundTarget: found });
    } else {
      inspections.push({ folder, status: 'wrong-target', expectedTarget: expected, foundTarget: found });
    }
  }

  // Obsolete: a symlink exists at a known framework path (registry union,
  // extras, or retired folders) that is not in the active set. Real dirs/files
  // at such paths are the user's own content.
  for (const folder of obsoleteCandidates(projectDir)) {
    if (activeSet.has(folder)) {
      continue;
    }
    const targetDir = path.join(projectDir, folder);
    const stat = lstatIfExists(targetDir);
    if (stat?.isSymbolicLink()) {
      inspections.push({ folder, status: 'obsolete', foundTarget: fs.readlinkSync(targetDir) });
    }
  }

  return {
    activeFolders,
    matchedKey: resolved.matchedKey,
    registrySource: effective.source,
    extraFolders: effective.extraFolders,
    registryWarning: effective.warning,
    versionWarning: resolved.warning,
    inspections,
  };
}

// Resolved set plus extras, deduplicated, order preserved.
function mergeActiveFolders(resolved: string[], extras: string[]): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const folder of [...resolved, ...extras]) {
    if (!seen.has(folder)) {
      seen.add(folder);
      merged.push(folder);
    }
  }
  return merged;
}

// Paths eligible for obsolete-symlink cleanup: everything the tooling knows
// about (registry union + extras + retired folders). Retired folders are
// included so strays like src/hosanna-game are cleaned up even though they are
// no longer in the defaults; they are NOT used for .gitignore or creation.
function obsoleteCandidates(projectDir: string): string[] {
  const all = new Set<string>(getCombinedRegistryFolders(projectDir));
  for (const folder of RETIRED_REGISTRY_FOLDERS) {
    all.add(folder);
  }
  return Array.from(all).sort();
}

// Mutating sync shared by SDK integration and `hst env fix`.
export function syncProjectSymlinks(projectDir: string, repoDir: string, opts: SyncOptions): SyncResult {
  const { replaceNonSymlinks, verbose } = opts;
  const result: SyncResult = {
    created: [],
    repaired: [],
    unchanged: [],
    skippedMissingSource: [],
    removedObsolete: [],
    blockedNonSymlinks: [],
  };

  // Ensure the project src folder exists
  const srcFolder = path.join(projectDir, 'src');
  if (!fs.existsSync(srcFolder)) {
    if (verbose) console.info(`Creating src folder at ${srcFolder}...`);
    fs.mkdirSync(srcFolder, { recursive: true });
  }

  const effective = loadEffectiveRegistry(projectDir);
  if (effective.warning) {
    console.warn(`⚠️  ${effective.warning}`);
  }
  if (effective.source === 'hosanna.json' && verbose) {
    console.info('Using "symlink-registry" override from hosanna.json');
  }
  const resolved = resolveProjectSymlinkFolders(projectDir, repoDir, effective.registry);
  if (resolved.warning) {
    console.warn(`⚠️  ${resolved.warning}`);
  }
  const activeFolders = mergeActiveFolders(resolved.folders, effective.extraFolders);
  const activeSet = new Set(activeFolders);

  for (const folder of activeFolders) {
    const targetDir = path.join(projectDir, folder);
    const sourceDir = expectedLinkTarget(projectDir, repoDir, folder);

    // Skip-if-missing safeguard: a registry folder absent in the checkout is
    // never an error (older framework versions predate some folders).
    if (!fs.existsSync(path.join(repoDir, folder))) {
      console.warn(`⚠️  Skipping ${folder}: not present in hosanna-ui checkout`);
      result.skippedMissingSource.push(folder);
      continue;
    }

    const stat = lstatIfExists(targetDir);
    if (stat != null) {
      if (stat.isSymbolicLink()) {
        const existingLink = fs.readlinkSync(targetDir);
        if (path.normalize(existingLink) === path.normalize(sourceDir)) {
          if (verbose) console.info(`Symlink already exists and points to the correct target: ${targetDir}`);
          result.unchanged.push(folder);
          continue;
        }
        if (verbose) console.info(`Removing incorrect symlink: ${targetDir}`);
        fs.unlinkSync(targetDir);
        fs.symlinkSync(sourceDir, targetDir, 'dir');
        result.repaired.push(folder);
        continue;
      }
      if (!replaceNonSymlinks) {
        result.blockedNonSymlinks.push(folder);
        continue;
      }
      if (verbose) console.info(`Removing existing directory or file: ${targetDir}`);
      fs.rmSync(targetDir, { recursive: true, force: true });
    }

    if (verbose) console.info(`Creating symlink from ${sourceDir} to ${targetDir}`);
    // Nested override/extra entries (e.g. src/foo/bar) need their parent dir
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.symlinkSync(sourceDir, targetDir, 'dir');
    result.created.push(folder);
  }

  // Remove obsolete symlinks: known framework paths (registry union, extras,
  // retired folders) not in the active set. Only ever delete symlinks, never
  // real dirs/files.
  for (const folder of obsoleteCandidates(projectDir)) {
    if (activeSet.has(folder)) {
      continue;
    }
    const targetDir = path.join(projectDir, folder);
    const stat = lstatIfExists(targetDir);
    if (stat?.isSymbolicLink()) {
      if (verbose) console.info(`Removing obsolete symlink: ${targetDir}`);
      fs.unlinkSync(targetDir);
      result.removedObsolete.push(folder);
    }
  }

  return result;
}

export function formatSyncSummary(result: SyncResult): string {
  const parts: string[] = [];
  if (result.created.length) parts.push(`${result.created.length} created`);
  if (result.repaired.length) parts.push(`${result.repaired.length} repaired`);
  if (result.unchanged.length) parts.push(`${result.unchanged.length} unchanged`);
  if (result.skippedMissingSource.length) parts.push(`${result.skippedMissingSource.length} skipped (missing in checkout)`);
  if (result.removedObsolete.length) parts.push(`${result.removedObsolete.length} obsolete removed`);
  if (result.blockedNonSymlinks.length) parts.push(`${result.blockedNonSymlinks.length} blocked (not a symlink)`);
  return parts.length ? `Framework symlinks: ${parts.join(', ')}.` : 'Framework symlinks: nothing to do.';
}
