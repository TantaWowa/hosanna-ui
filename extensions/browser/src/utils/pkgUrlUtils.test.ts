/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { pkgToAssetUrl, isPkgAssetPath } from './pkgUrlUtils';

describe('pkgToAssetUrl', () => {
  it('maps checked@res.png to -fhd, -hd, -sd candidates (settings-checkbox style)', () => {
    const pkgPath =
      'pkg:/assets/images/controls/settings-checkbox/checked@res.png';
    const base = 'http://localhost:5170';
    expect(pkgToAssetUrl(pkgPath, base)).toEqual([
      'http://localhost:5170/assets/images/controls/settings-checkbox/checked-fhd.png',
      'http://localhost:5170/assets/images/controls/settings-checkbox/checked-hd.png',
      'http://localhost:5170/assets/images/controls/settings-checkbox/checked-sd.png',
    ]);
  });

  it('maps unchecked-focused@res.png with hyphen before @res', () => {
    const pkgPath =
      'pkg:/assets/images/controls/settings-checkbox/unchecked-focused@res.png';
    const base = 'http://localhost:5170';
    expect(pkgToAssetUrl(pkgPath, base)).toEqual([
      'http://localhost:5170/assets/images/controls/settings-checkbox/unchecked-focused-fhd.png',
      'http://localhost:5170/assets/images/controls/settings-checkbox/unchecked-focused-hd.png',
      'http://localhost:5170/assets/images/controls/settings-checkbox/unchecked-focused-sd.png',
    ]);
  });

  it('passes through non-@res paths as a single URL', () => {
    expect(pkgToAssetUrl('pkg:/assets/foo.png', 'http://localhost:1')).toEqual([
      'http://localhost:1/assets/foo.png',
    ]);
  });

  it('returns [] without baseOrigin', () => {
    expect(pkgToAssetUrl('pkg:/assets/foo.png', null)).toEqual([]);
    expect(pkgToAssetUrl('pkg:/assets/foo.png', undefined)).toEqual([]);
  });

  it('returns [] for non-pkg paths', () => {
    expect(pkgToAssetUrl('http://x/y', 'http://localhost:1')).toEqual([]);
  });

  it('strips trailing slash from baseOrigin', () => {
    expect(pkgToAssetUrl('pkg:/a.png', 'http://localhost:1/')).toEqual([
      'http://localhost:1/a.png',
    ]);
  });
});

describe('isPkgAssetPath', () => {
  it('detects pkg prefix', () => {
    expect(isPkgAssetPath('pkg:/a')).toBe(true);
    expect(isPkgAssetPath('')).toBe(false);
    expect(isPkgAssetPath(null as any)).toBe(false);
  });
});
