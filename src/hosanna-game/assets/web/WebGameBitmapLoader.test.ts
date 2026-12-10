import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoBitmap } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoBitmap';
import { WebGameBitmapLoader } from './WebGameBitmapLoader';

class MockImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  width = 32;
  height = 24;
  src = '';
}

describe('WebGameBitmapLoader', () => {
  let images: MockImage[];

  beforeEach(() => {
    images = [];
    WebRoBitmap.clearPreloadedImages();
    vi.stubGlobal('CreateObject', vi.fn((objectType: string, uriOrSize: string | { width: number; height: number }) => {
      if (objectType === 'roBitmap') {
        return new WebRoBitmap(uriOrSize);
      }
      throw new Error(`Unsupported object type ${objectType}`);
    }));
    vi.stubGlobal('Image', class extends MockImage {
      constructor() {
        super();
        images.push(this);
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    WebRoBitmap.clearPreloadedImages();
    delete (globalThis as { __hosannaResolveWebFileSystemUri?: unknown }).__hosannaResolveWebFileSystemUri;
  });

  it('starts a browser preload from getOrCreate and returns the bitmap after it is ready', async () => {
    const loader = new WebGameBitmapLoader();

    expect(loader.getOrCreate('/asset-bundles/native-shoot-em-up/images/ship.png')).toBeUndefined();
    expect(images).toHaveLength(1);

    const pending = loader.preload('/asset-bundles/native-shoot-em-up/images/ship.png');
    expect(images).toHaveLength(1);

    images[0].onload?.();
    const bitmap = await pending;

    expect(bitmap.GetWidth()).toBe(32);
    expect(bitmap.GetHeight()).toBe(24);
    expect(loader.getOrCreate('/asset-bundles/native-shoot-em-up/images/ship.png')?.GetWidth()).toBe(32);
  });

  it('resolves cachefs bitmap URIs before browser preload', () => {
    (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri = (path?: string) => (
      path === 'cachefs:/hosanna-assets/hosanario/tile-floor.png' ? 'blob:tile-floor' : path ?? ''
    );
    const loader = new WebGameBitmapLoader();

    expect(loader.getOrCreate('cachefs:/hosanna-assets/hosanario/tile-floor.png')).toBeUndefined();

    expect(images).toHaveLength(1);
    expect(images[0].src).toBe('blob:tile-floor');
  });
});
