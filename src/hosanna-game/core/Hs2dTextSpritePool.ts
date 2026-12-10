import type { Hs2dTextRenderer } from './Hs2dTextRenderer';
import type { Hs2dTextSprite } from './Hs2dTextSprite';

export interface Hs2dTextSpritePrewarmEntry {
  text: string;
  color: number;
}

export interface Hs2dTextSpritePoolOptions {
  id: string;
  capacity: number;
  font: unknown;
  /** Cache key prefix; defaults to the pool id. */
  cacheKeyPrefix?: string;
  /** Seed texts/colors so bitmap cache entries render before gameplay needs them (C2). */
  prewarm?: Hs2dTextSpritePrewarmEntry[];
}

/**
 * Fixed-capacity allocation of Hs2dTextSprite flyweights (C3 corollary: this
 * pool only allocates — motion, lifetime, and fade belong to a system such as
 * Hs2dFloatingTextSystem). All sprites are created invisible in the
 * constructor and never created or destroyed afterwards.
 */
export class Hs2dTextSpritePool {
  readonly id: string;
  readonly font: unknown;
  readonly sprites: Hs2dTextSprite[] = [];
  private readonly cacheKeyPrefix: string;

  constructor(renderer: Hs2dTextRenderer, options: Hs2dTextSpritePoolOptions) {
    this.id = options.id;
    this.font = options.font;
    this.cacheKeyPrefix = options.cacheKeyPrefix ?? options.id;
    const capacity = Math.max(0, Math.floor(options.capacity));
    const prewarm = options.prewarm ?? [];
    for (let i = 0; i < capacity; i++) {
      const seed = prewarm.length > 0 ? prewarm[i % prewarm.length] : undefined;
      const text = seed?.text ?? '';
      const color = seed?.color ?? 0xffffffff;
      this.sprites.push(renderer.createSpriteText({
        cacheKey: this.getCacheKey(text, color),
        text,
        x: 0,
        y: 0,
        color,
        font: this.font,
        visible: false,
      }));
    }
  }

  get capacity(): number {
    return this.sprites.length;
  }

  getSprite(index: number): Hs2dTextSprite {
    return this.sprites[index];
  }

  getCacheKey(text: string, color: number): string {
    return this.cacheKeyPrefix + ':' + text + ':' + color;
  }
}
