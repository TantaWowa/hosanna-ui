import { describe, expect, it } from 'vitest';
import { getImageCachePath, getImageCachePathForItem, getImageCacheScopeDir } from './ImageCachePathUtils';

describe('ImageCachePathUtils', () => {
  it('builds deterministic scoped tmp paths', () => {
    expect(getImageCachePath('fast stream', 'cell:1', 'https://example.com/poster.JPG?x=1')).toBe(
      'tmp:/hs-image-cache/fast-stream/cell-1-6dbbv2.jpg'
    );
  });

  it('falls back to img extension when url has none', () => {
    expect(getImageCachePath('scope', 'poster', 'https://example.com/image')).toBe(
      'tmp:/hs-image-cache/scope/poster-9s73z7.img'
    );
  });

  it('changes paths when the source url changes', () => {
    expect(getImageCachePath('scope', 'poster', 'https://example.com/poster.jpg')).not.toBe(
      getImageCachePath('scope', 'poster', 'https://cdn.example.com/poster.jpg')
    );
  });

  it('uses configured base directory for scope paths', () => {
    expect(getImageCacheScopeDir('scope', 'tmp:/custom/')).toBe('tmp:/custom/scope');
  });

  it('resolves a cache path directly from an item and json paths', () => {
    expect(getImageCachePathForItem({
      scope: 'fast-stream',
      item: {
        content: { id: 'cell:1' },
        images: { poster: 'https://example.com/poster.jpg?size=large' },
      },
      idPath: 'content.id',
      urlPath: 'images.poster',
    })).toBe('tmp:/hs-image-cache/fast-stream/cell-1-9famdo.jpg');
  });
});
