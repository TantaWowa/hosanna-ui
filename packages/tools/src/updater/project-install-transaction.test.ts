import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginProjectInstallTransaction,
  captureAdditionalFrameworkPaths,
  commitProjectInstallTransaction,
  PROJECT_INSTALL_RECOVERY_MANIFEST,
  rollbackActiveProjectInstallTransactions,
  rollbackProjectInstallTransaction,
  type ProjectInstallRecoveryManifest,
} from './project-install-transaction';

describe('project install transaction', () => {
  let projectRoot: string;
  let externalSdk: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-project-transaction-'));
    externalSdk = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-project-transaction-sdk-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(projectRoot, { recursive: true, force: true });
    fs.rmSync(externalSdk, { recursive: true, force: true });
  });

  it.each([
    '.gitignore',
    'hosanna.json',
    'package.json',
    'package-lock.json',
    'npm-shrinkwrap.json',
  ])('rejects a symlinked mutable project file before capturing %s', relativePath => {
    const externalTarget = path.join(externalSdk, relativePath.replaceAll('/', '-'));
    fs.writeFileSync(externalTarget, 'external original\n', 'utf8');
    fs.symlinkSync(externalTarget, path.join(projectRoot, relativePath));

    expect(() => beginProjectInstallTransaction(projectRoot)).toThrow(/symlinked project file/);

    expect(fs.lstatSync(path.join(projectRoot, relativePath)).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(externalTarget, 'utf8')).toBe('external original\n');
  });

  it('restores symlinks, files, and newly introduced registry paths with cross-filesystem-safe copies', () => {
    fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), JSON.stringify({
      'symlink-registry': { '1.0.0': ['src/old-framework'] },
    }), 'utf8');
    fs.writeFileSync(path.join(externalSdk, 'keep.txt'), 'external sdk', 'utf8');
    fs.symlinkSync(externalSdk, path.join(projectRoot, 'hosanna-ui'), 'dir');
    const oldFrameworkPath = path.join(projectRoot, 'src', 'old-framework');
    fs.mkdirSync(oldFrameworkPath, { recursive: true });
    fs.writeFileSync(path.join(oldFrameworkPath, 'consumer.ts'), 'original framework path', 'utf8');
    fs.writeFileSync(path.join(projectRoot, '.gitignore'), 'original ignore\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package-lock.json'), '{"original":true}\n', 'utf8');

    const transaction = beginProjectInstallTransaction(projectRoot);
    const backupRoot = transaction.backupRoot;
    fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), JSON.stringify({
      'symlink-registry': { '2.0.0': ['src/new/nested-framework'] },
    }), 'utf8');
    captureAdditionalFrameworkPaths(transaction);

    fs.rmSync(path.join(projectRoot, 'hosanna-ui'), { recursive: true, force: true });
    fs.mkdirSync(path.join(projectRoot, 'hosanna-ui'), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, 'hosanna-ui', 'new.txt'), 'new sdk', 'utf8');
    fs.rmSync(oldFrameworkPath, { recursive: true, force: true });
    const newFrameworkPath = path.join(projectRoot, 'src', 'new', 'nested-framework');
    fs.mkdirSync(newFrameworkPath, { recursive: true });
    fs.writeFileSync(path.join(newFrameworkPath, 'new.ts'), 'new framework path', 'utf8');
    fs.writeFileSync(path.join(projectRoot, '.gitignore'), 'changed ignore\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"changed":true}\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package-lock.json'), '{"changed":true}\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'npm-shrinkwrap.json'), '{"created":true}\n', 'utf8');

    const originalCpSync = fs.cpSync.bind(fs);
    const restoreCopies: string[] = [];
    vi.spyOn(fs, 'cpSync').mockImplementation((source, destination, options) => {
      restoreCopies.push(String(source));
      originalCpSync(source, destination, options);
    });

    rollbackProjectInstallTransaction(transaction);

    expect(fs.lstatSync(path.join(projectRoot, 'hosanna-ui')).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(path.join(projectRoot, 'hosanna-ui'))).toBe(externalSdk);
    expect(fs.readFileSync(path.join(oldFrameworkPath, 'consumer.ts'), 'utf8')).toBe('original framework path');
    expect(fs.existsSync(path.join(projectRoot, 'src', 'new'))).toBe(false);
    expect(fs.readFileSync(path.join(projectRoot, '.gitignore'), 'utf8')).toBe('original ignore\n');
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).toBe('{"name":"consumer"}\n');
    expect(fs.readFileSync(path.join(projectRoot, 'package-lock.json'), 'utf8')).toBe('{"original":true}\n');
    expect(fs.existsSync(path.join(projectRoot, 'npm-shrinkwrap.json'))).toBe(false);
    expect(restoreCopies.some(source => source.startsWith(backupRoot))).toBe(true);
    expect(fs.existsSync(backupRoot)).toBe(false);
  });

  it('restores dangling internal and external symlinks with explicit Windows-safe types', () => {
    const frameworkLink = path.join(projectRoot, 'hosanna-ui');
    const externalLink = path.join(externalSdk, 'source.local.json');
    const externalDirectoryTarget = path.join(externalSdk, 'shared-config');
    const externalDirectoryLink = path.join(externalSdk, 'shared-config-link');
    fs.mkdirSync(externalDirectoryTarget);
    fs.symlinkSync('missing-sdk', frameworkLink, 'dir');
    fs.symlinkSync('missing-source.local.json', externalLink, 'file');
    fs.symlinkSync(path.basename(externalDirectoryTarget), externalDirectoryLink, 'dir');
    const transaction = beginProjectInstallTransaction(projectRoot, {
      externalPaths: [externalLink, externalDirectoryLink],
    });
    fs.rmSync(frameworkLink);
    fs.rmSync(externalLink);
    fs.rmSync(externalDirectoryLink);
    fs.rmSync(externalDirectoryTarget, { recursive: true });

    const originalSymlinkSync = fs.symlinkSync.bind(fs);
    const restoredSymlinks: Array<{ targetPath: string; type: string | undefined }> = [];
    const symlinkSpy = vi.spyOn(fs, 'symlinkSync').mockImplementation((target, targetPath, type) => {
      restoredSymlinks.push({ targetPath: String(targetPath), type });
      return originalSymlinkSync(target, targetPath, type);
    });

    rollbackProjectInstallTransaction(transaction);

    expect(restoredSymlinks).toContainEqual({ targetPath: frameworkLink, type: 'dir' });
    expect(restoredSymlinks).toContainEqual({ targetPath: externalLink, type: 'file' });
    expect(restoredSymlinks).toContainEqual({ targetPath: externalDirectoryLink, type: 'dir' });
    expect(fs.readlinkSync(frameworkLink)).toBe('missing-sdk');
    expect(fs.readlinkSync(externalLink)).toBe('missing-source.local.json');
    expect(fs.readlinkSync(externalDirectoryLink)).toBe(path.basename(externalDirectoryTarget));
    symlinkSpy.mockRestore();
  });

  it('orders slash-based registry paths by depth with Windows separators', () => {
    fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), JSON.stringify({
      'symlink-registry': { '1.0.0': ['src/a/deep', 'src/z'] },
    }), 'utf8');
    const originalPathSeparator = path.sep;
    Object.defineProperty(path, 'sep', { configurable: true, value: '\\' });
    const transaction = (() => {
      try {
        return beginProjectInstallTransaction(projectRoot);
      } finally {
        Object.defineProperty(path, 'sep', { configurable: true, value: originalPathSeparator });
      }
    })();

    const shallowIndex = transaction.snapshots.findIndex(snapshot => snapshot.relativePath === 'src/z');
    const deepIndex = transaction.snapshots.findIndex(snapshot => snapshot.relativePath === 'src/a/deep');
    expect(shallowIndex).toBeGreaterThanOrEqual(0);
    expect(deepIndex).toBeGreaterThanOrEqual(0);
    expect(shallowIndex).toBeLessThan(deepIndex);
    commitProjectInstallTransaction(transaction);
  });

  it('removes slash-based absent parents deepest-first with Windows separators', () => {
    fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), JSON.stringify({
      'symlink-registry': { '1.0.0': ['src/z/item', 'src/a/deep/item'] },
    }), 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot);
    const originalRmdirSync = fs.rmdirSync.bind(fs);
    const removedParents: string[] = [];
    const rmdirSpy = vi.spyOn(fs, 'rmdirSync').mockImplementation((targetPath, options) => {
      removedParents.push(String(targetPath));
      return originalRmdirSync(targetPath, options);
    });
    const originalPathSeparator = path.sep;
    Object.defineProperty(path, 'sep', { configurable: true, value: '\\' });
    try {
      rollbackProjectInstallTransaction(transaction);
    } finally {
      Object.defineProperty(path, 'sep', { configurable: true, value: originalPathSeparator });
      rmdirSpy.mockRestore();
    }

    const deepParentIndex = removedParents.indexOf(path.join(projectRoot, 'src', 'a', 'deep'));
    const shallowParentIndex = removedParents.indexOf(path.join(projectRoot, 'src', 'z'));
    expect(deepParentIndex).toBeGreaterThanOrEqual(0);
    expect(shallowParentIndex).toBeGreaterThanOrEqual(0);
    expect(deepParentIndex).toBeLessThan(shallowParentIndex);
  });

  it('cleans its temporary backup after commit', () => {
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot);
    const backupRoot = transaction.backupRoot;

    commitProjectInstallTransaction(transaction);

    expect(transaction.active).toBe(false);
    expect(fs.existsSync(backupRoot)).toBe(false);
  });

  it('keeps the successful install committed when backup cleanup fails partway', () => {
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot);
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"changed":true}\n', 'utf8');
    const originalRmSync = fs.rmSync.bind(fs);
    const packageBackup = transaction.snapshots.find(snapshot => snapshot.relativePath === 'package.json')?.backupPath;
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rmSync = vi.spyOn(fs, 'rmSync').mockImplementation((target, options) => {
      if (String(target) === transaction.backupRoot) {
        if (packageBackup) originalRmSync(packageBackup, { recursive: true, force: true });
        throw new Error('simulated backup cleanup failure');
      }
      originalRmSync(target, options);
    });

    expect(() => commitProjectInstallTransaction(transaction)).not.toThrow();
    expect(transaction.active).toBe(false);
    expect(fs.existsSync(transaction.backupRoot)).toBe(true);
    expect(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).toBe('{"changed":true}\n');
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('simulated backup cleanup failure'));

    rmSync.mockRestore();
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  });

  it('does not delete live paths when a required rollback backup is incomplete', () => {
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot);
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"changed":true}\n', 'utf8');
    const packageBackup = transaction.snapshots.find(snapshot => snapshot.relativePath === 'package.json')?.backupPath;
    expect(packageBackup).toBeTruthy();
    fs.rmSync(packageBackup!, { recursive: true, force: true });

    expect(() => rollbackProjectInstallTransaction(transaction)).toThrow('recovery backup is incomplete for: package.json');

    expect(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).toBe('{"changed":true}\n');
    expect(fs.existsSync(transaction.backupRoot)).toBe(true);
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  });

  it('rolls active nested transactions back newest-first for CLI interruption', () => {
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"state":"outer"}\n', 'utf8');
    const outer = beginProjectInstallTransaction(projectRoot);
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"state":"inner"}\n', 'utf8');
    const inner = beginProjectInstallTransaction(projectRoot);
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"state":"mutated"}\n', 'utf8');

    expect(rollbackActiveProjectInstallTransactions()).toEqual([]);

    expect(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).toBe('{"state":"outer"}\n');
    expect(fs.existsSync(inner.backupRoot)).toBe(false);
    expect(fs.existsSync(outer.backupRoot)).toBe(false);
  });

  it('retains the recovery backup and reports its path when rollback itself fails', () => {
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot);
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"changed":true}\n', 'utf8');
    const originalCpSync = fs.cpSync.bind(fs);
    vi.spyOn(fs, 'cpSync').mockImplementation((source, destination, options) => {
      if (String(source).startsWith(transaction.backupRoot)) {
        throw new Error('simulated restore failure');
      }
      originalCpSync(source, destination, options);
    });

    expect(() => rollbackProjectInstallTransaction(transaction)).toThrow(
      `Project install rollback failed; recovery backup retained at ${transaction.backupRoot}: simulated restore failure`,
    );
    expect(transaction.active).toBe(false);
    expect(fs.existsSync(transaction.backupRoot)).toBe(true);
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  });

  it('retains every internal backup when a later internal restore copy fails', () => {
    fs.writeFileSync(path.join(projectRoot, '.gitignore'), 'original ignore\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot);
    const gitignoreBackup = transaction.snapshots.find(snapshot => snapshot.relativePath === '.gitignore')?.backupPath;
    const packageBackup = transaction.snapshots.find(snapshot => snapshot.relativePath === 'package.json')?.backupPath;
    expect(gitignoreBackup).toBeTruthy();
    expect(packageBackup).toBeTruthy();
    fs.writeFileSync(path.join(projectRoot, '.gitignore'), 'changed ignore\n', 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"changed":true}\n', 'utf8');
    const originalCpSync = fs.cpSync.bind(fs);
    const copySpy = vi.spyOn(fs, 'cpSync').mockImplementation((source, destination, options) => {
      if (String(source) === packageBackup) throw new Error('simulated later internal restore failure');
      originalCpSync(source, destination, options);
    });

    expect(() => rollbackProjectInstallTransaction(transaction)).toThrow('simulated later internal restore failure');

    expect(fs.readFileSync(gitignoreBackup!, 'utf8')).toBe('original ignore\n');
    expect(fs.readFileSync(packageBackup!, 'utf8')).toBe('{"name":"consumer"}\n');
    copySpy.mockRestore();
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  });

  it('retains a self-describing mixed recovery set when a later external restore copy fails', () => {
    const linkedSdkTarget = path.join(externalSdk, 'linked-sdk');
    const externalLinkTarget = path.join(externalSdk, 'source-link-target.json');
    const externalLink = path.join(externalSdk, 'source-link.json');
    const externalConfig = path.join(externalSdk, 'source.local.json');
    const oldFrameworkPath = path.join(projectRoot, 'src', 'framework', 'old');
    fs.mkdirSync(linkedSdkTarget, { recursive: true });
    fs.mkdirSync(oldFrameworkPath, { recursive: true });
    fs.writeFileSync(path.join(oldFrameworkPath, 'original.ts'), 'original framework\n', 'utf8');
    fs.symlinkSync(linkedSdkTarget, path.join(projectRoot, 'hosanna-ui'), 'dir');
    fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), JSON.stringify({
      'symlink-registry': { '1.0.0': ['src/framework/old'] },
    }), 'utf8');
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"name":"consumer"}\n', 'utf8');
    fs.writeFileSync(externalLinkTarget, '{"linked":true}\n', 'utf8');
    fs.symlinkSync(path.basename(externalLinkTarget), externalLink);
    fs.writeFileSync(externalConfig, '{"mode":"local"}\n', 'utf8');
    const transaction = beginProjectInstallTransaction(projectRoot, {
      externalPaths: [externalLink, externalConfig],
    });

    fs.writeFileSync(path.join(projectRoot, 'hosanna.json'), JSON.stringify({
      'symlink-registry': { '2.0.0': ['src/framework'] },
    }), 'utf8');
    // Registry paths remain slash-based on Windows. Emulate its separator so
    // the transaction must normalize ancestry before coalescing old into its
    // newly declared parent snapshot.
    const originalPathSeparator = path.sep;
    Object.defineProperty(path, 'sep', { configurable: true, value: '\\' });
    try {
      captureAdditionalFrameworkPaths(transaction);
    } finally {
      Object.defineProperty(path, 'sep', { configurable: true, value: originalPathSeparator });
    }

    const packageBackup = transaction.snapshots.find(snapshot => snapshot.relativePath === 'package.json')?.backupPath;
    const externalBackup = transaction.externalSnapshots.find(snapshot => snapshot.targetPath === externalConfig)?.backupPath;
    expect(packageBackup).toBeTruthy();
    expect(externalBackup).toBeTruthy();
    expect(transaction.snapshots.some(snapshot => snapshot.relativePath === 'src/framework/old')).toBe(false);
    expect(transaction.snapshots.some(snapshot => snapshot.relativePath === 'src/framework')).toBe(true);

    fs.rmSync(path.join(projectRoot, 'hosanna-ui'));
    fs.mkdirSync(path.join(projectRoot, 'hosanna-ui'));
    fs.writeFileSync(path.join(projectRoot, 'package.json'), '{"changed":true}\n', 'utf8');
    fs.rmSync(externalLink);
    fs.writeFileSync(externalLink, '{"changed":true}\n', 'utf8');
    fs.writeFileSync(externalConfig, '{"changed":true}\n', 'utf8');
    const originalCpSync = fs.cpSync.bind(fs);
    const originalSymlinkSync = fs.symlinkSync.bind(fs);
    const copySpy = vi.spyOn(fs, 'cpSync').mockImplementation((source, destination, options) => {
      if (String(source) === externalBackup) throw new Error('simulated external restore failure');
      originalCpSync(source, destination, options);
    });
    const restoredSymlinks: Array<{ targetPath: string; type: string | undefined }> = [];
    const symlinkSpy = vi.spyOn(fs, 'symlinkSync').mockImplementation((target, targetPath, type) => {
      restoredSymlinks.push({ targetPath: String(targetPath), type });
      return originalSymlinkSync(target, targetPath, type);
    });

    expect(() => rollbackProjectInstallTransaction(transaction)).toThrow('simulated external restore failure');

    const manifest = JSON.parse(fs.readFileSync(
      path.join(transaction.backupRoot, PROJECT_INSTALL_RECOVERY_MANIFEST),
      'utf8',
    )) as ProjectInstallRecoveryManifest;
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.projectRoot).toBe(projectRoot);
    expect(manifest.internalSnapshots.map(snapshot => snapshot.relativePath).sort()).toEqual(
      transaction.snapshots.map(snapshot => snapshot.relativePath).sort(),
    );
    expect(manifest.externalSnapshots.map(snapshot => snapshot.targetPath).sort()).toEqual(
      transaction.externalSnapshots.map(snapshot => snapshot.targetPath).sort(),
    );

    const internalLinkEntry = manifest.internalSnapshots.find(snapshot => snapshot.relativePath === 'hosanna-ui');
    expect(internalLinkEntry).toEqual({
      relativePath: 'hosanna-ui',
      kind: 'symlink',
      symlinkTarget: linkedSdkTarget,
      symlinkType: 'dir',
    });
    const externalLinkEntry = manifest.externalSnapshots.find(snapshot => snapshot.targetPath === externalLink);
    expect(externalLinkEntry).toEqual({
      targetPath: externalLink,
      kind: 'symlink',
      symlinkTarget: path.basename(externalLinkTarget),
      symlinkType: 'file',
    });

    const packageEntry = manifest.internalSnapshots.find(snapshot => snapshot.relativePath === 'package.json');
    expect(packageEntry?.kind).toBe('backup');
    if (!packageEntry || packageEntry.kind !== 'backup') throw new Error('package backup missing from recovery manifest');
    expect(path.isAbsolute(packageEntry.backupPath)).toBe(false);
    expect(fs.readFileSync(path.join(transaction.backupRoot, packageEntry.backupPath), 'utf8'))
      .toBe('{"name":"consumer"}\n');

    const frameworkEntry = manifest.internalSnapshots.find(snapshot => snapshot.relativePath === 'src/framework');
    expect(frameworkEntry?.kind).toBe('backup');
    if (!frameworkEntry || frameworkEntry.kind !== 'backup') throw new Error('framework backup missing from recovery manifest');
    expect(fs.readFileSync(
      path.join(transaction.backupRoot, frameworkEntry.backupPath, 'old', 'original.ts'),
      'utf8',
    )).toBe('original framework\n');

    const externalEntry = manifest.externalSnapshots.find(snapshot => snapshot.targetPath === externalConfig);
    expect(externalEntry?.kind).toBe('backup');
    if (!externalEntry || externalEntry.kind !== 'backup') throw new Error('external backup missing from recovery manifest');
    expect(path.isAbsolute(externalEntry.backupPath)).toBe(false);
    expect(fs.readFileSync(path.join(transaction.backupRoot, externalEntry.backupPath), 'utf8'))
      .toBe('{"mode":"local"}\n');

    expect(fs.lstatSync(path.join(projectRoot, 'hosanna-ui')).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(path.join(projectRoot, 'hosanna-ui'))).toBe(linkedSdkTarget);
    expect(fs.lstatSync(externalLink).isSymbolicLink()).toBe(true);
    expect(fs.readlinkSync(externalLink)).toBe(path.basename(externalLinkTarget));
    expect(restoredSymlinks).toContainEqual({
      targetPath: path.join(projectRoot, 'hosanna-ui'),
      type: 'dir',
    });
    expect(restoredSymlinks).toContainEqual({ targetPath: externalLink, type: 'file' });
    symlinkSpy.mockRestore();
    copySpy.mockRestore();
    fs.rmSync(transaction.backupRoot, { recursive: true, force: true });
  });
});
