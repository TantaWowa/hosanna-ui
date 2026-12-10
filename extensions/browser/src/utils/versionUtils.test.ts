import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  normalizeVersion,
  compareVersions,
} from './versionUtils';

// Import the actual package.json for real version testing
import packageJson from '../../package.json';

describe('normalizeVersion', () => {
  it('should strip -next tag', () => {
    expect(normalizeVersion('1.1.0-next')).toBe('1.1.0');
  });

  it('should strip -rc tag', () => {
    expect(normalizeVersion('1.1.0-rc')).toBe('1.1.0');
  });

  it('should strip -rc.1 tag', () => {
    expect(normalizeVersion('1.1.0-rc.1')).toBe('1.1.0');
  });

  it('should strip -beta tag', () => {
    expect(normalizeVersion('1.1.0-beta')).toBe('1.1.0');
  });

  it('should strip -alpha tag', () => {
    expect(normalizeVersion('1.1.0-alpha')).toBe('1.1.0');
  });

  it('should strip -dev tag', () => {
    expect(normalizeVersion('1.1.0-dev')).toBe('1.1.0');
  });

  it('should strip complex tags', () => {
    expect(normalizeVersion('2.3.4-rc.5')).toBe('2.3.4');
    expect(normalizeVersion('1.0.0-beta.2')).toBe('1.0.0');
  });

  it('should return version unchanged if no tag', () => {
    expect(normalizeVersion('1.1.0')).toBe('1.1.0');
    expect(normalizeVersion('2.3.4')).toBe('2.3.4');
  });

  it('should handle versions with multiple segments', () => {
    expect(normalizeVersion('1.2.3.4-next')).toBe('1.2.3.4');
  });

  it('should handle single digit versions', () => {
    expect(normalizeVersion('1-next')).toBe('1');
  });

  it('should handle empty string', () => {
    expect(normalizeVersion('')).toBe('');
  });
});

describe('compareVersions', () => {
  it('should return 0 for equal versions', () => {
    expect(compareVersions('1.1.0', '1.1.0')).toBe(0);
    expect(compareVersions('2.3.4', '2.3.4')).toBe(0);
  });

  it('should return -1 when first version is less than second', () => {
    expect(compareVersions('1.1.0', '1.2.0')).toBe(-1);
    expect(compareVersions('1.0.0', '2.0.0')).toBe(-1);
    expect(compareVersions('1.1.0', '1.1.1')).toBe(-1);
  });

  it('should return 1 when first version is greater than second', () => {
    expect(compareVersions('1.2.0', '1.1.0')).toBe(1);
    expect(compareVersions('2.0.0', '1.0.0')).toBe(1);
    expect(compareVersions('1.1.1', '1.1.0')).toBe(1);
  });

  it('should handle versions with different segment counts', () => {
    expect(compareVersions('1.1.0', '1.1')).toBe(0);
    expect(compareVersions('1.1.1', '1.1')).toBe(1);
    expect(compareVersions('1.1', '1.1.1')).toBe(-1);
  });

  it('should compare major versions correctly', () => {
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.9.9', '2.0.0')).toBe(-1);
  });

  it('should compare minor versions correctly', () => {
    expect(compareVersions('1.2.0', '1.1.9')).toBe(1);
    expect(compareVersions('1.1.9', '1.2.0')).toBe(-1);
  });

  it('should compare patch versions correctly', () => {
    expect(compareVersions('1.1.2', '1.1.1')).toBe(1);
    expect(compareVersions('1.1.1', '1.1.2')).toBe(-1);
  });

  it('should handle single digit versions', () => {
    expect(compareVersions('2', '1')).toBe(1);
    expect(compareVersions('1', '2')).toBe(-1);
    expect(compareVersions('1', '1')).toBe(0);
  });

  it('should handle versions with more than 3 segments', () => {
    expect(compareVersions('1.1.0.1', '1.1.0.0')).toBe(1);
    expect(compareVersions('1.1.0.0', '1.1.0.1')).toBe(-1);
    expect(compareVersions('1.1.0.0', '1.1.0.0')).toBe(0);
  });
});

describe('getNormalizedPackageVersion', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('should return normalized version from package.json', async () => {
    const { getNormalizedPackageVersion } = await import('./versionUtils');
    const version = getNormalizedPackageVersion();
    const expectedVersion = normalizeVersion(packageJson.version);
    expect(version).toBe(expectedVersion);
  });

  it('should cache the normalized version', async () => {
    const { getNormalizedPackageVersion } = await import('./versionUtils');
    const version1 = getNormalizedPackageVersion();
    const version2 = getNormalizedPackageVersion();
    expect(version1).toBe(version2);
  });

  it('should normalize version with tags from package.json', async () => {
    // Mock package.json with a tagged version
    vi.doMock('../../package.json', () => ({
      default: {
        version: '1.1.0-next',
      },
    }));

    // Re-import to get the new mock
    const { getNormalizedPackageVersion } = await import('./versionUtils');
    const version = getNormalizedPackageVersion();
    expect(version).toBe('1.1.0');
  });
});

describe('isVersionCompatible', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('should return true when current version equals required version', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.1.0' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    expect(isVersionCompatible('1.1.0')).toBe(true);
  });

  it('should return true when current version is greater than required version', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.2.0' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    expect(isVersionCompatible('1.1.0')).toBe(true);
    expect(isVersionCompatible('1.1.9')).toBe(true);
  });

  it('should return false when current version is less than required version', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.1.0' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    expect(isVersionCompatible('1.2.0')).toBe(false);
    expect(isVersionCompatible('2.0.0')).toBe(false);
  });

  it('should normalize required version before comparison', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.1.0' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    // Should normalize '1.1.0-next' to '1.1.0' and compare
    expect(isVersionCompatible('1.1.0-next')).toBe(true);
  });

  it('should normalize current version before comparison', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.1.0-next' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    // Should normalize '1.1.0-next' to '1.1.0' and compare
    expect(isVersionCompatible('1.1.0')).toBe(true);
  });

  it('should handle both versions with tags', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.2.0-rc' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    expect(isVersionCompatible('1.1.0-beta')).toBe(true);
    expect(isVersionCompatible('1.3.0-alpha')).toBe(false);
  });

  it('should handle edge cases', async () => {
    vi.doMock('../../package.json', () => ({
      default: { version: '1.0.0' },
    }));
    const { isVersionCompatible } = await import('./versionUtils');
    expect(isVersionCompatible('0.9.9')).toBe(true);
    expect(isVersionCompatible('1.0.1')).toBe(false);
  });
});
