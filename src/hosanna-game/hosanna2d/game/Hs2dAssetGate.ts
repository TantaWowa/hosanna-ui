import { GameBitmapCache } from '../../assets/GameBitmapCache';
import type { GameBitmapSource } from '../../core/types';

export interface Hs2dAssetGateOptions {
  bitmapCache?: GameBitmapCache;
}

/**
 * Build-time readiness gate for bitmap assets. Register named URIs once, then
 * poll each frame until every bitmap resolves; the owning scene builds its
 * world only after the gate reports ready. Polling only re-checks assets that
 * are still missing, and the status text is rebuilt only when the missing set
 * changes.
 */
export class Hs2dAssetGate {
  private readonly bitmapCache: GameBitmapCache;
  private readonly names: string[] = [];
  private readonly urisByName: Record<string, string> = {};
  private readonly bitmapsByName: Record<string, GameBitmapSource> = {};
  private readonly missingNames: string[] = [];
  private ready = false;
  private statusText = 'loading assets';
  private lastMissingKey = '';

  constructor(options: Hs2dAssetGateOptions = {}) {
    this.bitmapCache = options.bitmapCache ?? new GameBitmapCache();
  }

  get cache(): GameBitmapCache {
    return this.bitmapCache;
  }

  get isReady(): boolean {
    return this.ready;
  }

  add(name: string, uri: string): this {
    this.names.push(name);
    this.urisByName[name] = uri;
    this.ready = false;
    return this;
  }

  addAll(urisByName: Record<string, string>): this {
    for (const name of Object.keys(urisByName)) {
      this.add(name, urisByName[name]);
    }
    return this;
  }

  poll(): boolean {
    if (this.ready) {
      return true;
    }
    this.missingNames.length = 0;
    for (let i = 0; i < this.names.length; i++) {
      const name = this.names[i];
      if (this.bitmapsByName[name]) {
        continue;
      }
      const bitmap = this.bitmapCache.getOrCreate(this.urisByName[name]);
      if (bitmap) {
        this.bitmapsByName[name] = bitmap;
      } else {
        this.missingNames.push(name);
      }
    }
    this.ready = this.missingNames.length === 0;
    this.updateStatusText();
    return this.ready;
  }

  getBitmap(name: string): GameBitmapSource | undefined {
    return this.bitmapsByName[name];
  }

  requireBitmap(name: string): GameBitmapSource {
    const bitmap = this.bitmapsByName[name];
    if (!bitmap) {
      throw new Error('Hs2dAssetGate asset not ready: ' + name);
    }
    return bitmap;
  }

  getMissingNames(): readonly string[] {
    return this.missingNames;
  }

  getStatusText(): string {
    return this.statusText;
  }

  private updateStatusText(): void {
    const missingKey = this.missingNames.join(',');
    if (missingKey === this.lastMissingKey) {
      return;
    }
    this.lastMissingKey = missingKey;
    this.statusText = this.missingNames.length > 0 ? 'loading assets: ' + missingKey.split(',').join(', ') : 'loading assets';
  }
}
