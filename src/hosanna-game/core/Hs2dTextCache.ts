import type { GameBitmapSource, GameScreen } from './types';

type TextBitmap = GameBitmapSource & {
  Clear(color?: number): void;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
};

type TextFont = {
  GetOneLineWidth(text: string, maxWidth: number): number;
  GetOneLineHeight(): number;
  GetAscent?(): number;
};

interface CachedTextEntry {
  text: string;
  color: number;
  font: unknown;
  bitmap: TextBitmap;
  width: number;
  height: number;
}

const TEXT_CACHE_PADDING = 4;

export interface Hs2dTextCacheDrawResult {
  didRedraw: boolean;
  didFallback: boolean;
  cacheHit: boolean;
}

export class Hs2dTextCache {
  private readonly entries: Record<string, CachedTextEntry> = {};
  private readonly drawResult: Hs2dTextCacheDrawResult = {
    didRedraw: false,
    didFallback: false,
    cacheHit: false,
  };
  private resolvedEntryDidRedraw = false;

/** @hotPath — per-frame cached text blit; must not allocate (C2). */
  draw(screen: GameScreen, key: string, text: string, x: number, y: number, color: number, font: unknown, cacheKey?: string): boolean {
    return this.drawWithResult(screen, key, text, x, y, color, font, cacheKey).didRedraw;
  }

/** @hotPath — returns one retained result object; callers must read it before the next draw. */
  drawWithResult(screen: GameScreen, key: string, text: string, x: number, y: number, color: number, font: unknown, cacheKey?: string): Hs2dTextCacheDrawResult {
    const entry = this.getOrCreateEntry(cacheKey ?? key, text, color, font);
    const result = this.drawResult;
    if (!entry) {
      screen.DrawText(text, Math.round(x), Math.round(y), color, font);
      result.didRedraw = true;
      result.didFallback = true;
      result.cacheHit = false;
      return result;
    }
    screen.DrawObject(Math.round(x - TEXT_CACHE_PADDING), Math.round(y - TEXT_CACHE_PADDING), entry.bitmap);
    result.didRedraw = this.resolvedEntryDidRedraw;
    result.didFallback = false;
    result.cacheHit = !this.resolvedEntryDidRedraw;
    return result;
  }

  clear(): void {
    for (const key of Object.keys(this.entries)) {
      delete this.entries[key];
    }
  }

  private getOrCreateEntry(key: string, text: string, color: number, font: unknown): CachedTextEntry | undefined {
    const cached = this.entries[key];
    if (cached && cached.text === text && cached.color === color && cached.font === font) {
      this.resolvedEntryDidRedraw = false;
      return cached;
    }
    const textFont = font as TextFont;
    const lineHeight = Math.max(1, Math.ceil(textFont.GetOneLineHeight()));
    const width = Math.max(1, Math.ceil(textFont.GetOneLineWidth(text, 10000)) + TEXT_CACHE_PADDING * 2);
    const height = Math.max(1, lineHeight + TEXT_CACHE_PADDING * 2);
    if (cached && cached.text === text && cached.color === color && cached.font === font && cached.width === width && cached.height === height) {
      this.resolvedEntryDidRedraw = false;
      return cached;
    }
    const canReuseBitmap = cached !== undefined && width <= cached.width && height <= cached.height;
    const bitmap = canReuseBitmap ? cached.bitmap : createRoBitmap(width, height);
    if (!bitmap) {
      this.resolvedEntryDidRedraw = true;
      return undefined;
    }
    bitmap.Clear(0x00000000);
    bitmap.DrawText(text, TEXT_CACHE_PADDING, TEXT_CACHE_PADDING, color, font);
    let entryWidth = width;
    let entryHeight = height;
    if (canReuseBitmap) {
      entryWidth = cached.width;
      entryHeight = cached.height;
    }
    const entry = {
      text,
      color,
      font,
      bitmap,
      width: entryWidth,
      height: entryHeight,
    };
    this.entries[key] = entry;
    this.resolvedEntryDidRedraw = true;
    return entry;
  }
}

function createRoBitmap(width: number, height: number): TextBitmap | undefined {
  if (width <= 0 || height <= 0) {
    return undefined;
  }
  return CreateObject<TextBitmap>('roBitmap', { width, height, AlphaEnable: true } as unknown as string);
}
