import { describe, expect, it, vi } from 'vitest';
import { Hs2dTextCache } from './Hs2dTextCache';
import type { GameScreen } from './types';

interface TestBitmap {
  Clear: ReturnType<typeof vi.fn>;
  DrawText: ReturnType<typeof vi.fn>;
  GetWidth(): number;
  GetHeight(): number;
}

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

function font(width: number, height: number, ascent?: number) {
  return {
    GetOneLineWidth: vi.fn(() => width),
    GetOneLineHeight: vi.fn(() => height),
    GetAscent: ascent === undefined ? undefined : vi.fn(() => ascent),
  };
}

describe('Hs2dTextCache', () => {
  it('renders changed text into a bitmap once and reuses it for draws', () => {
    const bitmaps: TestBitmap[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number }) => {
      if (type === 'roBitmap') {
        const bitmap = {
          Clear: vi.fn(),
          DrawText: vi.fn(),
          GetWidth: () => options.width,
          GetHeight: () => options.height,
        };
        bitmaps.push(bitmap);
        return bitmap;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(120, 24);

    expect(cache.draw(target, 'score', 'Score 10', 12, 18, 0xffffffff, textFont)).toBe(true);
    expect(cache.draw(target, 'score', 'Score 10', 14, 20, 0xffffffff, textFont)).toBe(false);
    expect(cache.draw(target, 'score', 'Score 11', 16, 22, 0xffffffff, textFont)).toBe(true);

    expect(bitmaps).toHaveLength(1);
    expect(bitmaps[0].DrawText).toHaveBeenCalledWith('Score 10', 4, 4, 0xffffffff, textFont);
    expect(bitmaps[0].DrawText).toHaveBeenCalledWith('Score 11', 4, 4, 0xffffffff, textFont);
    expect(target.DrawObject).toHaveBeenNthCalledWith(1, 8, 14, bitmaps[0]);
    expect(target.DrawObject).toHaveBeenNthCalledWith(2, 10, 16, bitmaps[0]);
    expect(target.DrawObject).toHaveBeenNthCalledWith(3, 12, 18, bitmaps[0]);
  });

  it('returns one retained draw result across steady-state cache hits', () => {
    vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number }) => {
      if (type === 'roBitmap') {
        return {
          Clear: vi.fn(),
          DrawText: vi.fn(),
          GetWidth: () => options.width,
          GetHeight: () => options.height,
        };
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(120, 24);

    const first = cache.drawWithResult(target, 'fps', 'FPS 60', 12, 18, 0xffffffff, textFont);
    expect(first).toMatchObject({ didRedraw: true, didFallback: false, cacheHit: false });
    const second = cache.drawWithResult(target, 'fps', 'FPS 60', 14, 20, 0xffffffff, textFont);

    expect(second).toBe(first);
    expect(second).toMatchObject({ didRedraw: false, didFallback: false, cacheHit: true });
  });

  it('redraws changed text into the cached bitmap when the existing capacity is sufficient', () => {
    const bitmaps: TestBitmap[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number }) => {
      if (type === 'roBitmap') {
        const bitmap = {
          Clear: vi.fn(),
          DrawText: vi.fn(),
          GetWidth: () => options.width,
          GetHeight: () => options.height,
        };
        bitmaps.push(bitmap);
        return bitmap;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(120, 24);

    cache.draw(target, 'score', 'Score 10', 12, 18, 0xffffffff, textFont);
    cache.draw(target, 'score', 'Score 11', 16, 22, 0xffffffff, textFont);

    expect(bitmaps).toHaveLength(1);
    expect(bitmaps[0].Clear).toHaveBeenCalledTimes(2);
    expect(bitmaps[0].DrawText).toHaveBeenNthCalledWith(1, 'Score 10', 4, 4, 0xffffffff, textFont);
    expect(bitmaps[0].DrawText).toHaveBeenNthCalledWith(2, 'Score 11', 4, 4, 0xffffffff, textFont);
    expect(target.DrawObject).toHaveBeenNthCalledWith(2, 12, 18, bitmaps[0]);
  });

  it('pads bitmap text around font ascent to avoid clipping', () => {
    const bitmaps: TestBitmap[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number }) => {
      if (type === 'roBitmap') {
        const bitmap = {
          Clear: vi.fn(),
          DrawText: vi.fn(),
          GetWidth: () => options.width,
          GetHeight: () => options.height,
        };
        bitmaps.push(bitmap);
        return bitmap;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(120, 24, 18);

    cache.draw(target, 'score', 'Score 10', 12, 18, 0xffffffff, textFont);

    expect(bitmaps[0].GetWidth()).toBe(128);
    expect(bitmaps[0].GetHeight()).toBe(32);
    expect(bitmaps[0].DrawText).toHaveBeenCalledWith('Score 10', 4, 4, 0xffffffff, textFont);
    expect(target.DrawObject).toHaveBeenCalledWith(8, 14, bitmaps[0]);
  });

  it('does not measure font metrics again when cached text content is unchanged', () => {
    vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number }) => {
      if (type === 'roBitmap') {
        return {
          Clear: vi.fn(),
          DrawText: vi.fn(),
          GetWidth: () => options.width,
          GetHeight: () => options.height,
        };
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(120, 24, 18);

    cache.draw(target, 'score', 'Score 10', 12, 18, 0xffffffff, textFont);
    cache.draw(target, 'score', 'Score 10', 16, 22, 0xffffffff, textFont);

    expect(textFont.GetOneLineWidth).toHaveBeenCalledTimes(1);
    expect(textFont.GetOneLineHeight).toHaveBeenCalledTimes(1);
    expect(textFont.GetAscent).not.toHaveBeenCalled();
  });

  it('can reuse one bitmap entry across different sprite keys by content cache key', () => {
    const bitmaps: TestBitmap[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number }) => {
      if (type === 'roBitmap') {
        const bitmap = {
          Clear: vi.fn(),
          DrawText: vi.fn(),
          GetWidth: () => options.width,
          GetHeight: () => options.height,
        };
        bitmaps.push(bitmap);
        return bitmap;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(60, 18);

    cache.draw(target, 'slot-1', '+100', 10, 20, 0xfef08aff, textFont, 'score:+100:gold');
    cache.draw(target, 'slot-2', '+100', 30, 40, 0xfef08aff, textFont, 'score:+100:gold');

    expect(bitmaps).toHaveLength(1);
    expect(bitmaps[0].DrawText).toHaveBeenCalledTimes(1);
    expect(target.DrawObject).toHaveBeenCalledTimes(2);
  });

  it('falls back to direct text drawing when bitmap allocation fails', () => {
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roBitmap') {
        return undefined;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const cache = new Hs2dTextCache();
    const target = screen();
    const textFont = font(441, 44);

    expect(cache.draw(target, 'preview-title', 'Vertical Shooter Codex 2', 12.4, 18.6, 0xffffffff, textFont)).toBe(true);

    expect(target.DrawText).toHaveBeenCalledWith('Vertical Shooter Codex 2', 12, 19, 0xffffffff, textFont);
    expect(target.DrawObject).not.toHaveBeenCalled();
  });
});
