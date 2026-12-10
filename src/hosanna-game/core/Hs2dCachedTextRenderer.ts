import { Hs2dTextCache } from './Hs2dTextCache';
import type { GameScreen } from './types';

export interface Hs2dCachedTextRendererOptions {
  cache?: Hs2dTextCache;
}

export class Hs2dCachedTextRenderer {
  private readonly cache: Hs2dTextCache;
  private redrawCount = 0;
  private drawCount = 0;

  constructor(options: Hs2dCachedTextRendererOptions = {}) {
    this.cache = options.cache ?? new Hs2dTextCache();
  }

  draw(screen: GameScreen, key: string, text: string, x: number, y: number, color: number, font: unknown): boolean {
    const didRedraw = this.cache.draw(screen, key, text, x, y, color, font);
    if (didRedraw) {
      this.redrawCount++;
    }
    this.drawCount++;
    return didRedraw;
  }

  getDrawCount(): number {
    return this.drawCount;
  }

  getRedrawCount(): number {
    return this.redrawCount;
  }

  resetCounters(): void {
    this.drawCount = 0;
    this.redrawCount = 0;
  }

  clear(): void {
    this.cache.clear();
    this.resetCounters();
  }
}
