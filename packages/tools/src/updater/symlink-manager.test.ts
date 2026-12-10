import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { auditProjectSymlinks, syncProjectSymlinks, expectedLinkTarget } from './symlink-manager';

let tmpDir = '';
let projectDir = '';
let repoDir = '';

function createRepo(version: string, folders: string[]) {
  fs.mkdirSync(repoDir, { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'package.json'), JSON.stringify({ version }), 'utf8');
  for (const folder of folders) {
    fs.mkdirSync(path.join(repoDir, folder), { recursive: true });
  }
}

const BASE_SRC_FOLDERS = [
  'src/hosanna-bridge-core',
  'src/hosanna-bridge-http',
  'src/hosanna-bridge-lib',
  'src/hosanna-bridge-targets',
  'src/hosanna-list',
  'src/hosanna-ui',
];

describe('symlink-manager', () => {
  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'symlink-manager-'));
    projectDir = path.join(tmpDir, 'project');
    repoDir = path.join(projectDir, 'hosanna-ui');
    fs.mkdirSync(projectDir, { recursive: true });
    vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    vi.spyOn(console, 'warn').mockImplementation(() => { /* silence */ });
  });
  afterEach(() => {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* noop */ }
    vi.restoreAllMocks();
  });

  describe('syncProjectSymlinks', () => {
    it('creates symlinks with correct relative targets for all present folders', () => {
      createRepo('1.2.3', BASE_SRC_FOLDERS);
      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      expect(result.created.sort()).toEqual(BASE_SRC_FOLDERS.slice().sort());
      expect(result.skippedMissingSource).toEqual([]);
      for (const folder of BASE_SRC_FOLDERS) {
        const linkPath = path.join(projectDir, folder);
        expect(fs.lstatSync(linkPath).isSymbolicLink()).toBe(true);
        expect(fs.readlinkSync(linkPath)).toBe(expectedLinkTarget(projectDir, repoDir, folder));
        // The link must resolve to the real folder in the checkout
        expect(fs.realpathSync(linkPath)).toBe(fs.realpathSync(path.join(repoDir, folder)));
      }
    });

    it('skips registry folders missing in the checkout with a warning, without error', () => {
      const present = ['src/hosanna-ui', 'src/hosanna-bridge-lib'];
      createRepo('1.2.3', present);
      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      expect(result.created.sort()).toEqual(present.slice().sort());
      expect(result.skippedMissingSource).toContain('src/hosanna-list');
      expect(fs.existsSync(path.join(projectDir, 'src/hosanna-list'))).toBe(false);
      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('src/hosanna-list'));
    });

    it('repairs a symlink pointing at a wrong target', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      fs.symlinkSync('../somewhere-else', path.join(projectDir, 'src/hosanna-ui'), 'dir');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.repaired).toEqual(['src/hosanna-ui']);
      expect(fs.readlinkSync(path.join(projectDir, 'src/hosanna-ui')))
        .toBe(expectedLinkTarget(projectDir, repoDir, 'src/hosanna-ui'));
    });

    it('leaves a correct symlink unchanged', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      const second = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(second.unchanged).toContain('src/hosanna-ui');
      expect(second.created).not.toContain('src/hosanna-ui');
    });

    // Regression: hosanna-ui tag v1.28.3 ships src/hosanna-bridge-core but its
    // package.json reads "1.28.1-next". With the old '1.31.0' registry gate,
    // sync skipped bridge-core AND removed a pre-existing symlink as obsolete,
    // leaving builds failing on @hs-src/hosanna-bridge-core imports.
    it('links hosanna-bridge-core when the checkout ships it, even if package.json lags the tag (v1.28.3 shape)', () => {
      createRepo('1.28.1-next', BASE_SRC_FOLDERS);

      const first = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(first.created.sort()).toEqual(BASE_SRC_FOLDERS.slice().sort());
      expect(first.created).toHaveLength(6);
      expect(first.created).toContain('src/hosanna-bridge-core');
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-bridge-core')).isSymbolicLink()).toBe(true);

      // A second sync must keep all 6 links — in particular it must NOT
      // classify bridge-core as obsolete and delete it.
      const second = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(second.unchanged.sort()).toEqual(BASE_SRC_FOLDERS.slice().sort());
      expect(second.removedObsolete).toEqual([]);
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-bridge-core')).isSymbolicLink()).toBe(true);
    });

    it('keeps baseline framework folders available for older package versions', () => {
      createRepo('1.28.0-next', BASE_SRC_FOLDERS);

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      const audit = auditProjectSymlinks(projectDir)!;

      expect(result.created).toContain('src/hosanna-bridge-core');
      expect(audit.matchedKey).toBe('1.0.0');
      expect(audit.inspections.find(i => i.folder === 'src/hosanna-bridge-core')?.status).toBe('ok');
    });

    it('reports a missing core folder without deleting the existing source link', () => {
      createRepo('1.28.0-next', BASE_SRC_FOLDERS.filter(f => f !== 'src/hosanna-bridge-core'));
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      fs.symlinkSync('../hosanna-ui/src/hosanna-bridge-core', path.join(projectDir, 'src/hosanna-bridge-core'), 'dir');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      const audit = auditProjectSymlinks(projectDir)!;

      expect(result.skippedMissingSource).toContain('src/hosanna-bridge-core');
      expect(result.removedObsolete).not.toContain('src/hosanna-bridge-core');
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-bridge-core')).isSymbolicLink()).toBe(true);
      expect(audit.inspections.find(i => i.folder === 'src/hosanna-bridge-core')?.status).toBe('source-missing');
    });

    it('never removes a pre-existing bridge-core symlink as obsolete, regardless of version', () => {
      // Old regression shape: version resolves below the removed '1.31.0' gate
      // and the checkout lacks bridge-core. The stray link is an ACTIVE folder
      // with a missing source -> preserved (source-missing), never obsolete.
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      fs.symlinkSync('../hosanna-ui/src/hosanna-bridge-core', path.join(projectDir, 'src/hosanna-bridge-core'), 'dir');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.removedObsolete).toEqual([]);
      expect(result.skippedMissingSource).toContain('src/hosanna-bridge-core');
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-bridge-core')).isSymbolicLink()).toBe(true);
    });

    it('removes an obsolete symlink', () => {
      // A stray symlink at a retired framework path is not in the active set
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      fs.symlinkSync('../hosanna-ui/src/hosanna-ui-examples', path.join(projectDir, 'src/hosanna-ui-examples'), 'dir');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.removedObsolete).toEqual(['src/hosanna-ui-examples']);
      expect(fs.existsSync(path.join(projectDir, 'src/hosanna-ui-examples'))).toBe(false);
    });

    it('preserves a real directory at an obsolete path, even when replaceNonSymlinks is true', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src/hosanna-ui-examples'), { recursive: true });
      fs.writeFileSync(path.join(projectDir, 'src/hosanna-ui-examples/mine.txt'), 'mine', 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.removedObsolete).toEqual([]);
      expect(fs.readFileSync(path.join(projectDir, 'src/hosanna-ui-examples/mine.txt'), 'utf8')).toBe('mine');
    });

    it('replaces a real directory at an active path when replaceNonSymlinks is true', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src/hosanna-ui'), { recursive: true });
      fs.writeFileSync(path.join(projectDir, 'src/hosanna-ui/old.txt'), 'old', 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.created).toContain('src/hosanna-ui');
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-ui')).isSymbolicLink()).toBe(true);
    });

    it('never deletes a real directory when replaceNonSymlinks is false', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src/hosanna-ui'), { recursive: true });
      fs.writeFileSync(path.join(projectDir, 'src/hosanna-ui/keep.txt'), 'keep', 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: false });
      expect(result.blockedNonSymlinks).toEqual(['src/hosanna-ui']);
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-ui')).isSymbolicLink()).toBe(false);
      expect(fs.readFileSync(path.join(projectDir, 'src/hosanna-ui/keep.txt'), 'utf8')).toBe('keep');
    });

    it('does not delete an existing symlink for an active folder whose source is missing', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      // dangling leftover for an ACTIVE folder (hosanna-list is in the base set)
      fs.symlinkSync('../hosanna-ui/src/hosanna-list', path.join(projectDir, 'src/hosanna-list'), 'dir');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.skippedMissingSource).toContain('src/hosanna-list');
      expect(result.removedObsolete).not.toContain('src/hosanna-list');
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-list')).isSymbolicLink()).toBe(true);
    });

    it('falls back to the latest entry with a warning when the version is unreadable', () => {
      fs.mkdirSync(repoDir, { recursive: true }); // no package.json
      fs.mkdirSync(path.join(repoDir, 'src/hosanna-ui'), { recursive: true });
      fs.mkdirSync(path.join(repoDir, 'src/hosanna-bridge-core'), { recursive: true });

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('Could not determine hosanna-ui version'));
      expect(result.created).toContain('src/hosanna-bridge-core');
    });
  });

  describe('hosanna.json symlink-registry override (hybrid)', () => {
    it('sync uses the override set instead of the built-in registry', () => {
      createRepo('1.2.3', ['src/hosanna-ui', 'src/hosanna-list', 'src/hosanna-bridge-lib']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-registry': { '1.0.0': ['hosanna-ui/', 'hosanna-list/'] },
      }), 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.created.sort()).toEqual(['src/hosanna-list', 'src/hosanna-ui']);
      // bridge-lib exists in the checkout but is NOT in the override -> not linked
      expect(fs.existsSync(path.join(projectDir, 'src/hosanna-bridge-lib'))).toBe(false);
      expect(result.skippedMissingSource).toEqual([]);
    });

    it('removes a built-in symlink that the override excludes (obsolete via combined union)', () => {
      createRepo('1.2.3', ['src/hosanna-ui', 'src/hosanna-bridge-lib']);
      // first sync with built-in registry creates bridge-lib
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-bridge-lib')).isSymbolicLink()).toBe(true);

      // then the project adds an override that excludes bridge-lib
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-registry': { '1.0.0': ['hosanna-ui/'] },
      }), 'utf8');
      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.removedObsolete).toContain('src/hosanna-bridge-lib');
      expect(fs.existsSync(path.join(projectDir, 'src/hosanna-bridge-lib'))).toBe(false);
    });

    it('audit reports the registry source and respects the override', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-registry': { '1.0.0': ['hosanna-ui/'] },
      }), 'utf8');
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      const audit = auditProjectSymlinks(projectDir)!;
      expect(audit.registrySource).toBe('hosanna.json');
      expect(audit.activeFolders).toEqual(['src/hosanna-ui']);
      expect(audit.inspections).toEqual([
        expect.objectContaining({ folder: 'src/hosanna-ui', status: 'ok' }),
      ]);
    });

    it('audit falls back to built-in with a registryWarning for an invalid override', () => {
      createRepo('1.2.3', ['src/hosanna-ui']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-registry': { 'bogus': ['hosanna-ui/'] },
      }), 'utf8');

      const audit = auditProjectSymlinks(projectDir)!;
      expect(audit.registrySource).toBe('built-in');
      expect(audit.registryWarning).toContain('symlink-registry');
      expect(audit.activeFolders.length).toBe(6); // built-in base entry
    });
  });

  describe('symlink-extra-folders (additive customization)', () => {
    it('sync creates default symlinks plus the declared extras', () => {
      createRepo('1.2.3', [...BASE_SRC_FOLDERS, 'src/hosanna-ui-examples']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['hosanna-ui-examples/'],
      }), 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.created.sort()).toEqual([...BASE_SRC_FOLDERS, 'src/hosanna-ui-examples'].sort());
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-ui-examples')).isSymbolicLink()).toBe(true);
    });

    it('removing the extras key makes the extra symlink obsolete (retired-folder cleanup)', () => {
      createRepo('1.2.3', [...BASE_SRC_FOLDERS, 'src/hosanna-ui-examples']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['hosanna-ui-examples/'],
      }), 'utf8');
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({}), 'utf8');
      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.removedObsolete).toContain('src/hosanna-ui-examples');
      expect(fs.existsSync(path.join(projectDir, 'src/hosanna-ui-examples'))).toBe(false);
    });

    it('cleans up a stray symlink at a retired framework path (e.g. src/hosanna-game)', () => {
      createRepo('1.2.3', BASE_SRC_FOLDERS);
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      fs.symlinkSync('../hosanna-ui/src/hosanna-game', path.join(projectDir, 'src/hosanna-game'), 'dir');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.removedObsolete).toContain('src/hosanna-game');
      expect(fs.existsSync(path.join(projectDir, 'src/hosanna-game'))).toBe(false);
    });

    it('a declared extra at a retired path is kept, not cleaned up', () => {
      createRepo('1.2.3', [...BASE_SRC_FOLDERS, 'src/hosanna-game']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['hosanna-game/'],
      }), 'utf8');
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      const second = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(second.removedObsolete).toEqual([]);
      expect(second.unchanged).toContain('src/hosanna-game');
      expect(fs.lstatSync(path.join(projectDir, 'src/hosanna-game')).isSymbolicLink()).toBe(true);
    });

    it('creates parent directories for nested extra folders', () => {
      createRepo('1.2.3', [...BASE_SRC_FOLDERS, 'src/vendor/widgets']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['vendor/widgets'],
      }), 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.created).toContain('src/vendor/widgets');
      expect(fs.lstatSync(path.join(projectDir, 'src/vendor/widgets')).isSymbolicLink()).toBe(true);
      expect(fs.realpathSync(path.join(projectDir, 'src/vendor/widgets')))
        .toBe(fs.realpathSync(path.join(repoDir, 'src/vendor/widgets')));
    });

    it('traversal entries in extras are rejected and never reach the filesystem', () => {
      createRepo('1.2.3', BASE_SRC_FOLDERS);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['../outside', 'src/../../outside'],
      }), 'utf8');

      const result = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(result.created.sort()).toEqual(BASE_SRC_FOLDERS.slice().sort());
      expect(fs.existsSync(path.join(tmpDir, 'outside'))).toBe(false);
      expect(fs.existsSync(path.join(projectDir, 'outside'))).toBe(false);
    });

    it('audit reports extras in activeFolders and extraFolders', () => {
      createRepo('1.2.3', [...BASE_SRC_FOLDERS, 'src/hosanna-ui-examples']);
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['hosanna-ui-examples/'],
      }), 'utf8');
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      const audit = auditProjectSymlinks(projectDir)!;
      expect(audit.extraFolders).toEqual(['src/hosanna-ui-examples']);
      expect(audit.activeFolders).toContain('src/hosanna-ui-examples');
      expect(audit.inspections.find(i => i.folder === 'src/hosanna-ui-examples')?.status).toBe('ok');
    });
  });

  describe('auditProjectSymlinks', () => {
    it('returns null when hosanna-ui is not installed', () => {
      expect(auditProjectSymlinks(projectDir)).toBeNull();
    });

    it('reports ok for correct symlinks', () => {
      createRepo('1.2.3', BASE_SRC_FOLDERS);
      syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });

      const audit = auditProjectSymlinks(projectDir);
      expect(audit).not.toBeNull();
      expect(audit!.matchedKey).toBe('1.0.0');
      expect(audit!.inspections.every(i => i.status === 'ok')).toBe(true);
      expect(audit!.inspections).toHaveLength(BASE_SRC_FOLDERS.length);
    });

    it('reports missing, wrong-target, not-a-symlink, source-missing and obsolete', () => {
      createRepo('1.2.3', ['src/hosanna-ui', 'src/hosanna-bridge-lib', 'src/hosanna-list']);
      fs.mkdirSync(path.join(projectDir, 'src'), { recursive: true });
      // wrong target
      fs.symlinkSync('../elsewhere', path.join(projectDir, 'src/hosanna-ui'), 'dir');
      // not a symlink
      fs.mkdirSync(path.join(projectDir, 'src/hosanna-bridge-lib'), { recursive: true });
      // src/hosanna-list -> missing (no link created)
      // obsolete: stray symlink at a retired framework path
      fs.symlinkSync('../hosanna-ui/src/hosanna-game', path.join(projectDir, 'src/hosanna-game'), 'dir');

      const audit = auditProjectSymlinks(projectDir)!;
      const byFolder = new Map(audit.inspections.map(i => [i.folder, i.status]));
      expect(byFolder.get('src/hosanna-ui')).toBe('wrong-target');
      expect(byFolder.get('src/hosanna-bridge-lib')).toBe('not-a-symlink');
      expect(byFolder.get('src/hosanna-list')).toBe('missing');
      expect(byFolder.get('src/hosanna-bridge-http')).toBe('source-missing');
      expect(byFolder.get('src/hosanna-game')).toBe('obsolete');
    });

    it('works when hosanna-ui itself is a symlink (LOCAL_SDK shape)', () => {
      // real framework checkout lives elsewhere; project/hosanna-ui is a symlink to it
      const realRepo = path.join(tmpDir, 'local-hosanna-ui');
      fs.mkdirSync(path.join(realRepo, 'src/hosanna-ui'), { recursive: true });
      fs.writeFileSync(path.join(realRepo, 'package.json'), JSON.stringify({ version: '1.2.3' }), 'utf8');
      fs.symlinkSync(realRepo, repoDir, 'dir');

      const sync = syncProjectSymlinks(projectDir, repoDir, { replaceNonSymlinks: true });
      expect(sync.created).toContain('src/hosanna-ui');

      const audit = auditProjectSymlinks(projectDir)!;
      const uiInspection = audit.inspections.find(i => i.folder === 'src/hosanna-ui');
      expect(uiInspection?.status).toBe('ok');
      // the link traverses the hosanna-ui symlink to reach the real checkout
      expect(fs.realpathSync(path.join(projectDir, 'src/hosanna-ui')))
        .toBe(fs.realpathSync(path.join(realRepo, 'src/hosanna-ui')));
    });
  });
});
