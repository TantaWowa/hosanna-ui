import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { WebRoBitmap } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoBitmap';
import type { GameBitmapSource } from '../../core/types';
import type { GameBitmapLoader } from '../GameBitmapCache';

type RoFactory = <T = unknown>(objectType: string, ...args: unknown[]) => T;

export class WebGameBitmapLoader<TBitmap extends GameBitmapSource = GameBitmapSource> implements GameBitmapLoader<TBitmap> {
  private readonly pendingLoads: Partial<Record<string, HsPromise<TBitmap>>> = {};

  getOrCreate(uri: string): TBitmap | undefined {
    try {
      return this.createBitmap(uri);
    } catch {
      void this.preload(uri).catch(() => undefined as unknown as TBitmap);
      return undefined;
    }
  }

  preload(uri: string): HsPromise<TBitmap> {
    const pending = this.pendingLoads[uri];
    if (pending) {
      return pending;
    }
    const promise = new HsPromise<TBitmap>((resolve, reject) => {
      const preloaded = this.createPreloadedBitmap(uri);
      if (preloaded) {
        resolve(preloaded);
        return;
      }

      const image = new Image();
      image.onload = () => {
        try {
          this.setPreloadedImage(uri, image);
          resolve(this.createBitmap(uri));
        } catch (error) {
          reject(error);
        }
      };
      image.onerror = () => reject(new Error(`Failed to load bitmap ${uri}`));
      image.src = this.toBrowserUrl(uri);
    }).then((bitmap) => {
      delete this.pendingLoads[uri];
      return bitmap;
    }).catch((error) => {
      delete this.pendingLoads[uri];
      throw error;
    });
    this.pendingLoads[uri] = promise;
    return promise;
  }

  private createBitmap(uri: string): TBitmap {
    const createObject = (globalThis as unknown as { CreateObject: RoFactory }).CreateObject;
    return createObject<TBitmap>('roBitmap', uri);
  }

  private createPreloadedBitmap(uri: string): TBitmap | undefined {
    try {
      return this.createBitmap(uri);
    } catch {
      return undefined;
    }
  }

  private toBrowserUrl(uri: string): string {
    if (/^https?:\/\//.test(uri) || uri.startsWith('/')) {
      return uri;
    }
    if (/^(tmp|cachefs|common):\//.test(uri)) {
      const resolver = (globalThis as { __hosannaResolveWebFileSystemUri?: (path?: string) => string }).__hosannaResolveWebFileSystemUri;
      return resolver ? resolver(uri) : uri;
    }
    if (uri.startsWith('pkg:/')) {
      return '/' + uri.slice('pkg:/'.length);
    }
    return uri;
  }

  private setPreloadedImage(uri: string, image: HTMLImageElement): void {
    WebRoBitmap.setPreloadedImage(uri, image, image.width, image.height);
  }
}
