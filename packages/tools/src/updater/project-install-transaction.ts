import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  assertMutableProjectFilesAreNotSymlinks,
  PROJECT_INSTALL_MUTABLE_FILES,
} from '../lib/project-file-safety';
import { getCombinedRegistryFolders, RETIRED_REGISTRY_FOLDERS } from './symlink-registry';

type PathSnapshot = {
  relativePath: string;
  backupPath?: string;
  symlinkTarget?: string;
  symlinkType?: RestorableSymlinkType;
};

type ExternalPathSnapshot = {
  targetPath: string;
  backupPath?: string;
  symlinkTarget?: string;
  symlinkType?: RestorableSymlinkType;
};

type RestorableSymlinkType = 'file' | 'dir';

type RecoveryManifestPathState =
  | { kind: 'absent' }
  | { kind: 'backup'; backupPath: string }
  | { kind: 'symlink'; symlinkTarget: string; symlinkType: RestorableSymlinkType };

export type ProjectInstallRecoveryManifest = {
  schemaVersion: 1;
  projectRoot: string;
  internalSnapshots: Array<{ relativePath: string } & RecoveryManifestPathState>;
  externalSnapshots: Array<{ targetPath: string } & RecoveryManifestPathState>;
  parentDirectories: Array<{ relativePath: string; existed: boolean }>;
  externalParentDirectories: Array<{ targetPath: string; existed: boolean }>;
  transientPaths: string[];
};

export type ProjectInstallTransactionOptions = {
  /** Files outside projectRoot that must participate in interruption rollback. */
  externalPaths?: string[];
  /** Set false for a no-op SDK path that can mutate only app files and links. */
  captureFrameworkRoot?: boolean;
};

export type ProjectInstallTransaction = {
  projectRoot: string;
  backupRoot: string;
  snapshots: PathSnapshot[];
  externalSnapshots: ExternalPathSnapshot[];
  transientPaths: Set<string>;
  parentDirectories: Map<string, boolean>;
  externalParentDirectories: Map<string, boolean>;
  nextSnapshotId: number;
  active: boolean;
};

const ACTIVE_TRANSACTIONS_KEY = Symbol.for(
  '@tantawowa/hosanna-tools.active-project-install-transactions',
);
export const PROJECT_INSTALL_RECOVERY_MANIFEST = 'recovery-manifest.json';
const transactionGlobals = globalThis as unknown as Record<symbol, ProjectInstallTransaction[]>;
const activeTransactions = transactionGlobals[ACTIVE_TRANSACTIONS_KEY] ??= [];

function unregisterTransaction(transaction: ProjectInstallTransaction): void {
  const index = activeTransactions.lastIndexOf(transaction);
  if (index >= 0) activeTransactions.splice(index, 1);
}

function lstatIfExists(targetPath: string): fs.Stats | undefined {
  try {
    return fs.lstatSync(targetPath);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined;
    throw error;
  }
}

function projectRelativePathSegments(relativePath: string): string[] {
  // Registry entries are deliberately serialized with forward slashes on
  // every platform. Accept either separator here so snapshot ancestry and
  // depth remain correct when this code runs on Windows.
  return relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
}

function isSameOrDescendant(candidate: string, ancestor: string): boolean {
  const normalizedCandidate = projectRelativePathSegments(candidate).join('/');
  const normalizedAncestor = projectRelativePathSegments(ancestor).join('/');
  return normalizedCandidate === normalizedAncestor ||
    normalizedCandidate.startsWith(`${normalizedAncestor}/`);
}

function recoveryManifestPathState(
  transaction: ProjectInstallTransaction,
  snapshot: Pick<PathSnapshot, 'backupPath' | 'symlinkTarget' | 'symlinkType'>,
): RecoveryManifestPathState {
  if (snapshot.symlinkTarget !== undefined) {
    if (!snapshot.symlinkType) {
      throw new Error(`Recovery symlink type is missing for target: ${snapshot.symlinkTarget}`);
    }
    return {
      kind: 'symlink',
      symlinkTarget: snapshot.symlinkTarget,
      symlinkType: snapshot.symlinkType,
    };
  }
  if (!snapshot.backupPath) return { kind: 'absent' };
  const backupPath = path.relative(transaction.backupRoot, snapshot.backupPath);
  if (!backupPath || backupPath === '..' || backupPath.startsWith(`..${path.sep}`) || path.isAbsolute(backupPath)) {
    throw new Error(`Recovery payload is outside its backup root: ${snapshot.backupPath}`);
  }
  return { kind: 'backup', backupPath: backupPath.split(path.sep).join('/') };
}

function detectRestorableSymlinkType(
  linkPath: string,
  fallback: RestorableSymlinkType,
): RestorableSymlinkType {
  try {
    return fs.statSync(linkPath).isDirectory() ? 'dir' : 'file';
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) {
      return fallback;
    }
    throw error;
  }
}

function persistRecoveryManifest(transaction: ProjectInstallTransaction): void {
  const manifest: ProjectInstallRecoveryManifest = {
    schemaVersion: 1,
    projectRoot: transaction.projectRoot,
    internalSnapshots: transaction.snapshots.map(snapshot => ({
      relativePath: snapshot.relativePath,
      ...recoveryManifestPathState(transaction, snapshot),
    })),
    externalSnapshots: transaction.externalSnapshots.map(snapshot => ({
      targetPath: snapshot.targetPath,
      ...recoveryManifestPathState(transaction, snapshot),
    })),
    parentDirectories: Array.from(transaction.parentDirectories, ([relativePath, existed]) => ({
      relativePath,
      existed,
    })),
    externalParentDirectories: Array.from(
      transaction.externalParentDirectories,
      ([targetPath, existed]) => ({ targetPath, existed }),
    ),
    transientPaths: Array.from(transaction.transientPaths),
  };
  const manifestPath = path.join(transaction.backupRoot, PROJECT_INSTALL_RECOVERY_MANIFEST);
  const temporaryPath = `${manifestPath}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(temporaryPath, manifestPath);
  } finally {
    fs.rmSync(temporaryPath, { force: true });
  }
}

function recordParentDirectories(transaction: ProjectInstallTransaction, relativePath: string): void {
  let parent = path.dirname(relativePath);
  while (parent !== '.' && parent !== path.parse(parent).root) {
    if (!transaction.parentDirectories.has(parent)) {
      transaction.parentDirectories.set(
        parent,
        lstatIfExists(path.join(transaction.projectRoot, parent)) !== undefined,
      );
    }
    parent = path.dirname(parent);
  }
}

function capturePath(transaction: ProjectInstallTransaction, relativePath: string): void {
  if (transaction.snapshots.some(snapshot => isSameOrDescendant(relativePath, snapshot.relativePath))) {
    return;
  }

  const descendants = transaction.snapshots.filter(snapshot =>
    isSameOrDescendant(snapshot.relativePath, relativePath),
  );
  const retainedSnapshots = transaction.snapshots.filter(snapshot =>
    !isSameOrDescendant(snapshot.relativePath, relativePath),
  );

  recordParentDirectories(transaction, relativePath);
  const sourcePath = path.join(transaction.projectRoot, relativePath);
  const stat = lstatIfExists(sourcePath);
  let snapshot: PathSnapshot;
  if (!stat) {
    snapshot = { relativePath };
  } else if (stat.isSymbolicLink()) {
    snapshot = {
      relativePath,
      symlinkTarget: fs.readlinkSync(sourcePath),
      // Project-owned symlinks captured here are framework directories. If a
      // dangling link cannot be inspected, preserve that directory intent so
      // Windows does not restore it as a file link.
      symlinkType: detectRestorableSymlinkType(sourcePath, 'dir'),
    };
  } else {
    const backupPath = path.join(
      transaction.backupRoot,
      'paths',
      String(transaction.nextSnapshotId++),
    );
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.cpSync(sourcePath, backupPath, {
      recursive: true,
      dereference: false,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    });
    snapshot = { relativePath, backupPath };
  }

  transaction.snapshots = [...retainedSnapshots, snapshot];
  // Publish the replacement mapping before deleting coalesced payloads. An
  // interrupted manifest update therefore always leaves either the old full
  // recovery set or the new full recovery set on disk.
  persistRecoveryManifest(transaction);
  for (const descendant of descendants) {
    if (descendant.backupPath) {
      fs.rmSync(descendant.backupPath, { recursive: true, force: true });
    }
  }
}

function recordExternalParentDirectories(
  transaction: ProjectInstallTransaction,
  targetPath: string,
): void {
  let parent = path.dirname(targetPath);
  while (parent !== path.parse(parent).root) {
    if (transaction.externalParentDirectories.has(parent)) return;
    const existed = lstatIfExists(parent) !== undefined;
    transaction.externalParentDirectories.set(parent, existed);
    if (existed) return;
    parent = path.dirname(parent);
  }
}

function captureExternalPath(transaction: ProjectInstallTransaction, rawTargetPath: string): void {
  const targetPath = path.resolve(rawTargetPath);
  if (transaction.externalSnapshots.some(snapshot => snapshot.targetPath === targetPath)) return;
  recordExternalParentDirectories(transaction, targetPath);
  const stat = lstatIfExists(targetPath);
  if (!stat) {
    transaction.externalSnapshots.push({ targetPath });
    persistRecoveryManifest(transaction);
    return;
  }
  if (stat.isSymbolicLink()) {
    transaction.externalSnapshots.push({
      targetPath,
      symlinkTarget: fs.readlinkSync(targetPath),
      // External snapshots are normally file-based local overrides, but use
      // the followed target when available so directory links also round-trip.
      symlinkType: detectRestorableSymlinkType(targetPath, 'file'),
    });
    persistRecoveryManifest(transaction);
    return;
  }

  const backupPath = path.join(
    transaction.backupRoot,
    'external-paths',
    String(transaction.nextSnapshotId++),
  );
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.cpSync(targetPath, backupPath, {
    recursive: true,
    dereference: false,
    preserveTimestamps: true,
    verbatimSymlinks: true,
  });
  transaction.externalSnapshots.push({ targetPath, backupPath });
  persistRecoveryManifest(transaction);
}

function frameworkProjectPaths(projectRoot: string): string[] {
  return Array.from(new Set([
    ...getCombinedRegistryFolders(projectRoot),
    ...RETIRED_REGISTRY_FOLDERS,
  ])).sort((a, b) =>
    projectRelativePathSegments(a).length - projectRelativePathSegments(b).length ||
    a.localeCompare(b)
  );
}

/**
 * Capture every project path an SDK install/update may mutate. The backup
 * lives outside the project so a Git clean of hosanna-ui cannot remove it.
 */
export function beginProjectInstallTransaction(
  projectRoot: string,
  options: ProjectInstallTransactionOptions = {},
): ProjectInstallTransaction {
  const resolvedRoot = path.resolve(projectRoot);
  assertMutableProjectFilesAreNotSymlinks(resolvedRoot);
  const backupRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-project-install-'));
  const transaction: ProjectInstallTransaction = {
    projectRoot: resolvedRoot,
    backupRoot,
    snapshots: [],
    externalSnapshots: [],
    transientPaths: new Set(),
    parentDirectories: new Map(),
    externalParentDirectories: new Map(),
    nextSnapshotId: 0,
    active: true,
  };

  try {
    persistRecoveryManifest(transaction);
    for (const relativePath of [
      ...(options.captureFrameworkRoot === false ? [] : ['hosanna-ui']),
      ...PROJECT_INSTALL_MUTABLE_FILES,
      ...frameworkProjectPaths(resolvedRoot),
    ]) {
      capturePath(transaction, relativePath);
    }
    for (const externalPath of options.externalPaths ?? []) {
      captureExternalPath(transaction, externalPath);
    }
    activeTransactions.push(transaction);
    return transaction;
  } catch (error) {
    transaction.active = false;
    fs.rmSync(backupRoot, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Capture framework paths introduced by a newly-written hosanna.json before
 * an installer starts mutating them. Existing snapshots are coalesced so
 * nested custom paths restore as one exact subtree.
 */
export function captureAdditionalFrameworkPaths(transaction: ProjectInstallTransaction): void {
  if (!transaction.active) throw new Error('Project install transaction is no longer active.');
  for (const relativePath of frameworkProjectPaths(transaction.projectRoot)) {
    capturePath(transaction, relativePath);
  }
}

/** Register installer-owned temporary paths so Ctrl-C cleanup removes them. */
export function registerProjectInstallTransientPath(
  transaction: ProjectInstallTransaction,
  targetPath: string,
): void {
  if (!transaction.active) throw new Error('Project install transaction is no longer active.');
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget === transaction.projectRoot || resolvedTarget === transaction.backupRoot) {
    throw new Error(`Refusing to register unsafe transient install path: ${resolvedTarget}`);
  }
  transaction.transientPaths.add(resolvedTarget);
  persistRecoveryManifest(transaction);
}

export function commitProjectInstallTransaction(transaction: ProjectInstallTransaction): void {
  if (!transaction.active) return;
  transaction.active = false;
  unregisterTransaction(transaction);
  for (const transientPath of transaction.transientPaths) {
    try {
      fs.rmSync(transientPath, { recursive: true, force: true });
    } catch (error) {
      console.warn(
        `Hosanna install committed, but its temporary path could not be removed at ${transientPath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  try {
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  } catch (error) {
    // The new install is already committed. Never try to roll it back from a
    // backup that may have been partially deleted by the failed cleanup.
    console.warn(
      `Hosanna install committed, but its recovery backup could not be removed at ${transaction.backupRoot}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function rollbackProjectInstallTransaction(transaction: ProjectInstallTransaction): void {
  if (!transaction.active) return;
  transaction.active = false;
  unregisterTransaction(transaction);
  try {
    const missingBackups = [
      ...transaction.snapshots
        .filter(snapshot => snapshot.backupPath && !lstatIfExists(snapshot.backupPath))
        .map(snapshot => snapshot.relativePath),
      ...transaction.externalSnapshots
        .filter(snapshot => snapshot.backupPath && !lstatIfExists(snapshot.backupPath))
        .map(snapshot => snapshot.targetPath),
    ];
    if (missingBackups.length > 0) {
      throw new Error(`recovery backup is incomplete for: ${missingBackups.join(', ')}`);
    }

    for (const snapshot of transaction.snapshots) {
      fs.rmSync(path.join(transaction.projectRoot, snapshot.relativePath), {
        recursive: true,
        force: true,
      });
    }
    for (const snapshot of transaction.externalSnapshots) {
      fs.rmSync(snapshot.targetPath, { recursive: true, force: true });
    }

    for (const snapshot of transaction.snapshots) {
      const targetPath = path.join(transaction.projectRoot, snapshot.relativePath);
      if (snapshot.symlinkTarget !== undefined) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.symlinkSync(snapshot.symlinkTarget, targetPath, snapshot.symlinkType ?? 'dir');
        continue;
      }
      if (!snapshot.backupPath || !lstatIfExists(snapshot.backupPath)) continue;
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.cpSync(snapshot.backupPath, targetPath, {
        recursive: true,
        dereference: false,
        preserveTimestamps: true,
        verbatimSymlinks: true,
      });
    }

    for (const snapshot of transaction.externalSnapshots) {
      if (snapshot.symlinkTarget !== undefined) {
        fs.mkdirSync(path.dirname(snapshot.targetPath), { recursive: true });
        fs.symlinkSync(snapshot.symlinkTarget, snapshot.targetPath, snapshot.symlinkType ?? 'file');
        continue;
      }
      if (!snapshot.backupPath || !lstatIfExists(snapshot.backupPath)) continue;
      fs.mkdirSync(path.dirname(snapshot.targetPath), { recursive: true });
      fs.cpSync(snapshot.backupPath, snapshot.targetPath, {
        recursive: true,
        dereference: false,
        preserveTimestamps: true,
        verbatimSymlinks: true,
      });
    }

    const absentParents = Array.from(transaction.parentDirectories.entries())
      .filter(([, existed]) => !existed)
      .map(([relativePath]) => relativePath)
      .sort((a, b) =>
        projectRelativePathSegments(b).length - projectRelativePathSegments(a).length ||
        b.localeCompare(a)
      );
    for (const relativePath of absentParents) {
      const targetPath = path.join(transaction.projectRoot, relativePath);
      try {
        fs.rmdirSync(targetPath);
      } catch (error) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) {
          throw error;
        }
      }
    }
    const absentExternalParents = Array.from(transaction.externalParentDirectories.entries())
      .filter(([, existed]) => !existed)
      .map(([targetPath]) => targetPath)
      .sort((a, b) => b.split(path.sep).length - a.split(path.sep).length || b.localeCompare(a));
    for (const targetPath of absentExternalParents) {
      try {
        fs.rmdirSync(targetPath);
      } catch (error) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) {
          throw error;
        }
      }
    }
    for (const transientPath of transaction.transientPaths) {
      fs.rmSync(transientPath, { recursive: true, force: true });
    }
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  } catch (error) {
    throw new Error(
      `Project install rollback failed; recovery backup retained at ${transaction.backupRoot}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

/** Roll back newest-first when the CLI is interrupted mid-install. */
export function rollbackActiveProjectInstallTransactions(): Error[] {
  const errors: Error[] = [];
  for (const transaction of [...activeTransactions].reverse()) {
    if (!transaction.active) continue;
    try {
      rollbackProjectInstallTransaction(transaction);
    } catch (error) {
      errors.push(error instanceof Error ? error : new Error(String(error)));
    }
  }
  return errors;
}
