import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { GameBitmapSource } from '../core/types';

export interface GameBitmapLoader<TBitmap extends GameBitmapSource = GameBitmapSource> {
  getOrCreate(uri: string): TBitmap | undefined;
  preload(uri: string): HsPromise<TBitmap>;
}

class RokuGameBitmapLoader<TBitmap extends GameBitmapSource = GameBitmapSource> implements GameBitmapLoader<TBitmap> {
  getOrCreate(uri: string): TBitmap | undefined {
    try {
      return CreateObject<TBitmap>('roBitmap', uri);
    } catch {
      return undefined;
    }
  }

  preload(uri: string): HsPromise<TBitmap> {
    return new HsPromise<TBitmap>((resolve, reject) => {
      const bitmap = this.getOrCreate(uri);
      if (bitmap) {
        resolve(bitmap);
        return;
      }
      reject(new Error(`Failed to load bitmap ${uri}`));
    });
  }
}

export class GameBitmapCache<TBitmap extends GameBitmapSource = GameBitmapSource> {
  private static defaultLoader: GameBitmapLoader = new RokuGameBitmapLoader();

  static setDefaultLoader(loader: GameBitmapLoader): void {
    GameBitmapCache.defaultLoader = loader;
  }

  private bitmaps: Partial<Record<string, TBitmap>> = {};
  private loading: Partial<Record<string, HsPromise<TBitmap>>> = {};
  constructor(private readonly loader: GameBitmapLoader<TBitmap> = GameBitmapCache.defaultLoader as unknown as GameBitmapLoader<TBitmap>) {}

  /** Drop all cached bitmap references so Roku frees the backing roBitmaps. */
  dispose(): void {
    // Replace the records wholesale: `for..in` + `delete` over a transpiled record
    // does not reliably remove keys on device (the transpiler flags dynamic-key
    // for..in access), which left every bitmap referenced — measured as the texture
    // pool hitting 0 bytes free after three game<->menu cycles.
    this.bitmaps = {};
    this.loading = {};
  }

  get(uri: string): TBitmap | undefined {
    return this.bitmaps[uri];
  }

  // NOTE: failed loads are retried on every call by design (Hs2dAssetGate polls this
  // until assets land). Per-frame draw paths must add their OWN retry backoff —
  // unguarded, a draw loop referencing missing art attempts a file-open per call per
  // frame (measured at 5fps on device).
  getOrCreate(uri: string): TBitmap | undefined {
    if (this.bitmaps[uri]) {
      return this.bitmaps[uri];
    }
    const bitmap = this.loader.getOrCreate(uri);
    if (bitmap) {
      this.bitmaps[uri] = bitmap;
      return bitmap;
    }
    return undefined;
  }

  preload(uri: string): HsPromise<TBitmap> {
    const cached = this.bitmaps[uri];
    if (cached) {
      return HsPromise.resolve(cached);
    }
    const loading = this.loading[uri];
    if (loading) {
      return loading;
    }
    const promise = this.loader.preload(uri).then((bitmap) => {
      this.bitmaps[uri] = bitmap;
      delete this.loading[uri];
      return bitmap;
    }).catch((error) => {
      delete this.loading[uri];
      throw error;
    });
    this.loading[uri] = promise;
    return promise;
  }

  preloadAll(uris: string[]): HsPromise<TBitmap[]> {
    return HsPromise.all(uris.map((uri) => this.preload(uri))) as unknown as HsPromise<TBitmap[]>;
  }
}
