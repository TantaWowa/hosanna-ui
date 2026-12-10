// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { normalizePkgUri, isNinePatch, resolveImageUri, isLocalUri } from './image-utils';

describe('image-utils', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('normalizePkgUri', () => {
    it('should replace pkg:/ with /', () => {
      const uri = 'pkg:/images/test.png';
      const result = normalizePkgUri(uri);
      expect(result).toBe('/images/test.png');
    });

    it('should return the same URI if pkg:/ is not present', () => {
      const uri = '/images/test.png';
      const result = normalizePkgUri(uri);
      expect(result).toBe(uri);
    });

    it('should handle undefined URI', () => {
      const result = normalizePkgUri(undefined);
      expect(result).toBe('');
    });

    it('should resolve web file system URIs through the web resolver', () => {
      vi.stubGlobal('__hosannaResolveWebFileSystemUri', (uri: string) => `blob:${uri}`);

      const result = normalizePkgUri('tmp:/hosanna-assets/font.ttf');

      expect(result).toBe('blob:tmp:/hosanna-assets/font.ttf');
    });

    it('should resolve web absolute tmp URIs through the web resolver', () => {
      vi.stubGlobal('__hosannaResolveWebFileSystemUri', (uri: string) => `blob:${uri}`);

      const result = normalizePkgUri('/tmp/hs-image-cache/scope/poster.jpg');

      expect(result).toBe('blob:/tmp/hs-image-cache/scope/poster.jpg');
    });
  });

  describe('isNinePatch', () => {
    it('should return true for a nine-patch image URI', () => {
      const uri = 'image.9.png';
      const result = isNinePatch(uri);
      expect(result).toBe(true);
    });

    it('should return false for a non-nine-patch image URI', () => {
      const uri = 'image.png';
      const result = isNinePatch(uri);
      expect(result).toBe(false);
    });
  });

  describe('resolveImageUri', () => {
    it('should replace pkg:/ with / and @res with -fhd', () => {
      const uri = 'pkg:/@res/images/test.png';
      const result = resolveImageUri(uri);
      expect(result).toBe('/-fhd/images/test.png');
    });

    it('should replace @res with -fhd', () => {
      const uri = '@res/images/test.png';
      const result = resolveImageUri(uri);
      expect(result).toBe('-fhd/images/test.png');
    });

    it('should return the same URI if @res is not present', () => {
      const uri = '/images/test.png';
      const result = resolveImageUri(uri);
      expect(result).toBe(uri);
    });
  });

  describe('isLocalUri', () => {
    it('should return true for a localhost URI', () => {
      const uri = 'http://localhost/image.png';
      const result = isLocalUri(uri);
      expect(result).toBe(true);
    });

    it('should return true for a relative URI', () => {
      const uri = '/image.png';
      const result = isLocalUri(uri);
      expect(result).toBe(true);
    });

    it('should return false for an external URI', () => {
      const uri = 'http://example.com/image.png';
      const result = isLocalUri(uri);
      expect(result).toBe(false);
    });

    it('should return true for a URI with the same origin as the current document', () => {
      const uri = window.location.origin + '/image.png';
      const result = isLocalUri(uri);
      expect(result).toBe(true);
    });
  });
});
