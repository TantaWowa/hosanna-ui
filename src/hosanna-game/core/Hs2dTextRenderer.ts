import { Hs2dTextCache, type Hs2dTextCacheDrawResult } from './Hs2dTextCache';
import { Hs2dFloatingTextSystem, type Hs2dFloatingTextSystemOptions } from './Hs2dFloatingTextSystem';
import { Hs2dTextSprite, type Hs2dTextSpriteOptions } from './Hs2dTextSprite';
import type { GameScreen } from './types';

export interface Hs2dTextDrawOptions {
  text: string;
  x: number;
  y: number;
  color: number;
  font: unknown;
}

export interface Hs2dBitmapTextDrawOptions extends Hs2dTextDrawOptions {
  key?: string;
  cacheKey?: string;
}

export interface Hs2dTextRendererStats {
  directDraws: number;
  bitmapDraws: number;
  cacheHits: number;
  cacheRedraws: number;
  fallbackDraws: number;
}

export type Hs2dTextTarget = GameScreen;

export interface Hs2dTextPrewarmItem {
  text: string;
  color: number;
  font: unknown;
  cacheKey?: string;
}

export class Hs2dTextRenderer {
  private readonly cache: Hs2dTextCache;
  private readonly stats: Hs2dTextRendererStats = {
    directDraws: 0,
    bitmapDraws: 0,
    cacheHits: 0,
    cacheRedraws: 0,
    fallbackDraws: 0,
  };

  constructor(cache = new Hs2dTextCache()) {
    this.cache = cache;
  }

  drawText(target: Hs2dTextTarget, options: Hs2dTextDrawOptions): void {
    target.DrawText(options.text, Math.round(options.x), Math.round(options.y), options.color, options.font);
    this.stats.directDraws++;
  }

  drawBitmapText(target: Hs2dTextTarget, options: Hs2dBitmapTextDrawOptions): Hs2dTextCacheDrawResult {
    const key = options.cacheKey ?? options.key ?? options.text;
    return this.drawCachedBitmapText(
      target,
      key,
      options.text,
      options.x,
      options.y,
      options.color,
      options.font,
      options.cacheKey ?? key
    );
  }

  drawCachedBitmapText(target: Hs2dTextTarget, key: string, text: string, x: number, y: number, color: number, font: unknown, cacheKey?: string): Hs2dTextCacheDrawResult {
    const result = this.cache.drawWithResult(
      target,
      key,
      text,
      x,
      y,
      color,
      font,
      cacheKey ?? key
    );
    this.stats.bitmapDraws++;
    if (result.cacheHit) {
      this.stats.cacheHits++;
    }
    if (result.didRedraw && !result.didFallback) {
      this.stats.cacheRedraws++;
    }
    if (result.didFallback) {
      this.stats.fallbackDraws++;
    }
    return result;
  }

  createSpriteText(options: Hs2dTextSpriteOptions): Hs2dTextSprite {
    return new Hs2dTextSprite(this, options);
  }

  /**
   * Renders each item once at an off-screen position so its cached bitmap
   * exists before gameplay needs it (C2: allocate and rasterize at build
   * time, not mid-combo).
   */
  prewarmBitmapText(target: Hs2dTextTarget, items: Hs2dTextPrewarmItem[], offscreenX = -1000, offscreenY = -1000): void {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      this.drawBitmapText(target, {
        cacheKey: item.cacheKey,
        text: item.text,
        x: offscreenX,
        y: offscreenY,
        color: item.color,
        font: item.font,
      });
    }
  }

  createFloatingTextSystem(options: Hs2dFloatingTextSystemOptions): Hs2dFloatingTextSystem {
    return new Hs2dFloatingTextSystem(this, options);
  }

  getStats(): Hs2dTextRendererStats {
    return { ...this.stats };
  }

  resetStats(): void {
    this.stats.directDraws = 0;
    this.stats.bitmapDraws = 0;
    this.stats.cacheHits = 0;
    this.stats.cacheRedraws = 0;
    this.stats.fallbackDraws = 0;
  }

  clearCache(): void {
    this.cache.clear();
  }
}
