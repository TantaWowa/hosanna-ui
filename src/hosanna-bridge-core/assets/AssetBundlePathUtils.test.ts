import { describe, expect, it } from 'vitest';
import {
  getAssetBundleDir,
  getAssetBundlePath,
  getExtensionFromUrl,
  makeGeneratedFileName,
  sanitizeAssetBundleFileName,
  sanitizeAssetBundlePathPart,
  stableAssetBundleHash,
} from './AssetBundlePathUtils';

describe('AssetBundlePathUtils', () => {
  it('sanitizes bundle and asset path parts', () => {
    expect(sanitizeAssetBundlePathPart('locale/en hero', 'fallback')).toBe('locale-en-hero');
    expect(sanitizeAssetBundlePathPart('../', 'fallback')).toBe('fallback');
    expect(sanitizeAssetBundleFileName('../hero image.png')).toBe('hero-image.png');
  });

  it.each([
    ['  .-Hello--world_.png-.  ', 'Hello-world_.png'],
    ['a /\\:?*é😀 b', 'a-b'],
    ['A_0.z-9', 'A_0.z-9'],
    ['../..', 'fallback'],
    ['', 'fallback'],
  ])('preserves path sanitization for %j', (input, expected) => {
    expect(sanitizeAssetBundlePathPart(input, 'fallback')).toBe(expected);
  });

  it('generates deterministic filenames from key and url', () => {
    const url = 'https://cdn.example.com/assets/hero.png?language=en';
    expect(makeGeneratedFileName('home.hero', url)).toBe('home.hero-' + stableAssetBundleHash(url) + '.png');
    expect(makeGeneratedFileName('home.hero', url)).toBe(makeGeneratedFileName('home.hero', url));
  });

  it('builds bundle paths with defaults and custom filenames', () => {
    expect(getAssetBundleDir('locale en')).toBe('cachefs:/hosanna-assets/locale-en');
    expect(getAssetBundlePath('locale en', 'hero', 'https://example.com/image.jpg')).toMatch(
      /^cachefs:\/hosanna-assets\/locale-en\/hero-[a-z0-9]+\.jpg$/
    );
    expect(getAssetBundlePath('locale en', 'hero', 'https://example.com/image.jpg', 'hero final.png')).toBe(
      'cachefs:/hosanna-assets/locale-en/hero-final.png'
    );
    expect(getAssetBundlePath('core', 'menu.screenshot.hero', 'https://example.com/hero.png', 'menu/screenshots/hero.png')).toBe(
      'cachefs:/hosanna-assets/core/menu/screenshots/hero.png'
    );
  });

  it('extracts short extensions and ignores query strings', () => {
    expect(getExtensionFromUrl('https://example.com/image.9.png?x=1')).toBe('.9.png');
    expect(getExtensionFromUrl('https://example.com/image')).toBe('');
    expect(getExtensionFromUrl('https://example.com/image.extremelylongextension')).toBe('');
  });
});
