import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  coerceVersion,
  compareVersions,
  resolveSymlinkFolders,
  resolveLatestSymlinkFolders,
  getAllRegistryFolders,
  getCombinedRegistryFolders,
  loadEffectiveRegistry,
  normalizeFolderEntry,
  readFrameworkVersion,
  SYMLINK_FOLDER_REGISTRY,
} from './symlink-registry';

describe('symlink-registry', () => {
  describe('coerceVersion', () => {
    it('parses a plain x.y.z version', () => {
      expect(coerceVersion('1.31.0')).toEqual({ major: 1, minor: 31, patch: 0 });
    });

    it('strips prerelease suffixes', () => {
      expect(coerceVersion('1.31.0-next')).toEqual({ major: 1, minor: 31, patch: 0 });
      expect(coerceVersion('2.0.0-rc.1+build5')).toEqual({ major: 2, minor: 0, patch: 0 });
    });

    it('strips a v prefix', () => {
      expect(coerceVersion('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3 });
    });

    it('returns null for unparseable input', () => {
      expect(coerceVersion('garbage')).toBeNull();
      expect(coerceVersion('')).toBeNull();
      expect(coerceVersion(null)).toBeNull();
      expect(coerceVersion(undefined)).toBeNull();
      expect(coerceVersion('1.2')).toBeNull();
    });
  });

  describe('compareVersions', () => {
    it('compares major, minor, patch in order', () => {
      expect(compareVersions({ major: 1, minor: 0, patch: 0 }, { major: 2, minor: 0, patch: 0 })).toBe(-1);
      expect(compareVersions({ major: 1, minor: 31, patch: 0 }, { major: 1, minor: 30, patch: 9 })).toBe(1);
      expect(compareVersions({ major: 1, minor: 2, patch: 3 }, { major: 1, minor: 2, patch: 3 })).toBe(0);
      expect(compareVersions({ major: 1, minor: 2, patch: 3 }, { major: 1, minor: 2, patch: 4 })).toBe(-1);
    });
  });

  describe('resolveSymlinkFolders', () => {
    it('includes hosanna-bridge-core for every version (with prerelease coercion)', () => {
      for (const version of ['1.0.0', '1.28.0-next', '1.30.9', '1.31.0', '1.31.0-next', '1.32.5', '2.0.0']) {
        const resolved = resolveSymlinkFolders(version);
        expect(resolved.matchedKey).toBe('1.0.0');
        expect(resolved.folders).toContain('src/hosanna-bridge-core');
        expect(resolved.folders).toContain('src/hosanna-ui');
        expect(resolved.warning).toBeUndefined();
      }
    });

    // Regression: hosanna-ui tag v1.28.3 ships src/hosanna-bridge-core but its
    // package.json version field reads "1.28.1-next". When bridge-core was
    // gated behind a '1.31.0' registry key, this resolved below the gate, the
    // folder was not linked, and the obsolete-symlink cleanup removed any
    // pre-existing link — breaking @hs-src/hosanna-bridge-core imports.
    it('includes hosanna-bridge-core for a tag whose package.json version lags (v1.28.3 -> "1.28.1-next")', () => {
      const resolved = resolveSymlinkFolders('1.28.1-next');
      expect(resolved.matchedKey).toBe('1.0.0');
      expect(resolved.folders).toContain('src/hosanna-bridge-core');
    });

    it('falls back to the lowest entry for versions below the lowest key', () => {
      const resolved = resolveSymlinkFolders('0.9.0');
      expect(resolved.matchedKey).toBe('1.0.0');
      expect(resolved.folders).toContain('src/hosanna-bridge-core');
    });

    it('falls back to the latest entry with a warning when version is unknown', () => {
      for (const version of [null, undefined, 'garbage']) {
        const resolved = resolveSymlinkFolders(version);
        expect(resolved.matchedKey).toBeNull();
        expect(resolved.warning).toBeTruthy();
        expect(resolved.folders).toContain('src/hosanna-bridge-core');
      }
    });

    it('can resolve the latest entry explicitly without a warning', () => {
      const resolved = resolveLatestSymlinkFolders();
      expect(resolved.matchedKey).toBe('1.0.0');
      expect(resolved.warning).toBeUndefined();
      expect(resolved.folders).toContain('src/hosanna-bridge-core');
    });
  });

  describe('getAllRegistryFolders', () => {
    it('returns the sorted union of all entries', () => {
      const all = getAllRegistryFolders();
      const expected = new Set<string>();
      for (const folders of Object.values(SYMLINK_FOLDER_REGISTRY)) {
        folders.forEach(f => expected.add(f));
      }
      expect(all).toEqual(Array.from(expected).sort());
      expect(all).toContain('src/hosanna-bridge-core');
      expect(all).not.toContain('src/hosanna-game'); // game folders are opt-in via override
    });
  });

  describe('normalizeFolderEntry', () => {
    it('normalizes forgiving forms to src/<name>', () => {
      expect(normalizeFolderEntry('hosanna-ui/')).toBe('src/hosanna-ui');
      expect(normalizeFolderEntry('hosanna-bridge-http')).toBe('src/hosanna-bridge-http');
      expect(normalizeFolderEntry('/src/hosanna-list')).toBe('src/hosanna-list');
      expect(normalizeFolderEntry('src/hosanna-game')).toBe('src/hosanna-game');
      expect(normalizeFolderEntry('  ')).toBeNull();
      expect(normalizeFolderEntry('/')).toBeNull();
    });

    it('rejects path traversal and malformed segments', () => {
      expect(normalizeFolderEntry('../outside')).toBeNull();
      expect(normalizeFolderEntry('src/../../outside')).toBeNull();
      expect(normalizeFolderEntry('hosanna-ui/../outside')).toBeNull();
      expect(normalizeFolderEntry('..\\outside')).toBeNull(); // Windows separators
      expect(normalizeFolderEntry('src\\..\\outside')).toBeNull();
      expect(normalizeFolderEntry('foo/./bar')).toBeNull();
      expect(normalizeFolderEntry('foo//bar')).toBeNull();
      expect(normalizeFolderEntry('..')).toBeNull();
    });

    it('allows nested folders under src/', () => {
      expect(normalizeFolderEntry('foo/bar')).toBe('src/foo/bar');
      expect(normalizeFolderEntry('src/foo/bar/')).toBe('src/foo/bar');
    });
  });

  describe('loadEffectiveRegistry / getCombinedRegistryFolders', () => {
    let projectDir = '';
    beforeEach(() => {
      projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'symlink-registry-proj-'));
    });
    afterEach(() => {
      try { fs.rmSync(projectDir, { recursive: true, force: true }); } catch { /* noop */ }
    });

    it('uses the built-in registry when hosanna.json is absent or has no override', () => {
      expect(loadEffectiveRegistry(projectDir).source).toBe('built-in');
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({ 'sdk-version': 'v1.0.0' }), 'utf8');
      const effective = loadEffectiveRegistry(projectDir);
      expect(effective.source).toBe('built-in');
      expect(effective.registry).toBe(SYMLINK_FOLDER_REGISTRY);
      expect(effective.warning).toBeUndefined();
    });

    it('uses a valid hosanna.json override and normalizes folder entries', () => {
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'sdk-version': 'v1.0.0',
        'symlink-registry': {
          '1.0.0': ['hosanna-ui/', 'hosanna-list'],
          '1.31.0': ['hosanna-ui/', 'hosanna-list', 'hosanna-bridge-core/'],
        },
      }), 'utf8');

      const effective = loadEffectiveRegistry(projectDir);
      expect(effective.source).toBe('hosanna.json');
      expect(effective.registry['1.0.0']).toEqual(['src/hosanna-ui', 'src/hosanna-list']);

      const resolved = resolveSymlinkFolders('1.31.0', effective.registry);
      expect(resolved.matchedKey).toBe('1.31.0');
      expect(resolved.folders).toEqual(['src/hosanna-ui', 'src/hosanna-list', 'src/hosanna-bridge-core']);
    });

    it('falls back to built-in with a warning for an invalid override', () => {
      for (const invalid of [
        { 'not-a-version': ['hosanna-ui'] },
        { '1.0.0': 'not-an-array' },
        { '1.0.0': [42] },
        {},
        ['hosanna-ui'],
      ]) {
        fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({ 'symlink-registry': invalid }), 'utf8');
        const effective = loadEffectiveRegistry(projectDir);
        expect(effective.source).toBe('built-in');
        expect(effective.warning).toContain('symlink-registry');
      }
    });

    it('parses and normalizes symlink-extra-folders', () => {
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['hosanna-ui-examples/', 'src/hosanna-game'],
      }), 'utf8');
      const effective = loadEffectiveRegistry(projectDir);
      expect(effective.source).toBe('built-in'); // extras do not replace the registry
      expect(effective.extraFolders).toEqual(['src/hosanna-ui-examples', 'src/hosanna-game']);
      expect(effective.warning).toBeUndefined();
    });

    it('ignores invalid symlink-extra-folders with a warning', () => {
      for (const invalid of ['not-an-array', { folder: 'x' }, [42]]) {
        fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({ 'symlink-extra-folders': invalid }), 'utf8');
        const effective = loadEffectiveRegistry(projectDir);
        expect(effective.extraFolders).toEqual([]);
        expect(effective.warning).toContain('symlink-extra-folders');
      }
    });

    it('extras append on top of a symlink-registry override when both are present', () => {
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-registry': { '1.0.0': ['hosanna-ui/'] },
        'symlink-extra-folders': ['hosanna-list/'],
      }), 'utf8');
      const effective = loadEffectiveRegistry(projectDir);
      expect(effective.source).toBe('hosanna.json');
      expect(effective.registry['1.0.0']).toEqual(['src/hosanna-ui']);
      expect(effective.extraFolders).toEqual(['src/hosanna-list']);
    });

    it('getCombinedRegistryFolders includes extra folders', () => {
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-extra-folders': ['hosanna-ui-examples/'],
      }), 'utf8');
      expect(getCombinedRegistryFolders(projectDir)).toContain('src/hosanna-ui-examples');
    });

    it('getCombinedRegistryFolders unions the built-in registry and the override', () => {
      fs.writeFileSync(path.join(projectDir, 'hosanna.json'), JSON.stringify({
        'symlink-registry': { '1.0.0': ['hosanna-ui', 'my-custom-folder'] },
      }), 'utf8');
      const combined = getCombinedRegistryFolders(projectDir);
      expect(combined).toContain('src/my-custom-folder'); // from the override
      expect(combined).toContain('src/hosanna-bridge-core'); // from the built-in
      expect(combined).toContain('src/hosanna-list'); // from the built-in
    });
  });

  describe('readFrameworkVersion', () => {
    let tmpDir = '';
    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'symlink-registry-'));
    });
    afterEach(() => {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* noop */ }
    });

    it('reads the version from package.json', () => {
      fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ version: '1.28.0-next' }), 'utf8');
      expect(readFrameworkVersion(tmpDir)).toBe('1.28.0-next');
    });

    it('returns null when package.json is missing or invalid', () => {
      expect(readFrameworkVersion(tmpDir)).toBeNull();
      fs.writeFileSync(path.join(tmpDir, 'package.json'), 'not json', 'utf8');
      expect(readFrameworkVersion(tmpDir)).toBeNull();
      fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({}), 'utf8');
      expect(readFrameworkVersion(tmpDir)).toBeNull();
    });
  });
});
