import { describe, expect, it, vi } from 'vitest';
import { Hs2dTextRenderer } from './Hs2dTextRenderer';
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

function font(width: number, height: number, ascent = 0) {
  return {
    GetOneLineWidth: vi.fn(() => width),
    GetOneLineHeight: vi.fn(() => height),
    GetAscent: vi.fn(() => ascent),
  };
}

describe('Hs2dTextRenderer', () => {
  it('draws direct text by default and tracks direct draw stats', () => {
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const textFont = font(96, 20);

    renderer.drawText(target, {
      text: 'HP 100',
      x: 20.4,
      y: 30.6,
      color: 0xffffffff,
      font: textFont,
    });

    expect(target.DrawText).toHaveBeenCalledWith('HP 100', 20, 31, 0xffffffff, textFont);
    expect(target.DrawObject).not.toHaveBeenCalled();
    expect(renderer.getStats()).toMatchObject({
      directDraws: 1,
      bitmapDraws: 0,
      cacheHits: 0,
      cacheRedraws: 0,
    });
  });

  it('draws bitmap text through the cache and tracks cache hits', () => {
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
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const textFont = font(70, 18);

    renderer.drawBitmapText(target, {
      cacheKey: 'score:+100:gold',
      text: '+100',
      x: 100,
      y: 200,
      color: 0xfef08aff,
      font: textFont,
    });
    renderer.drawBitmapText(target, {
      cacheKey: 'score:+100:gold',
      text: '+100',
      x: 120,
      y: 180,
      color: 0xfef08aff,
      font: textFont,
    });

    expect(bitmaps).toHaveLength(1);
    expect(bitmaps[0].DrawText).toHaveBeenCalledTimes(1);
    expect(target.DrawObject).toHaveBeenCalledTimes(2);
    expect(renderer.getStats()).toMatchObject({
      directDraws: 0,
      bitmapDraws: 2,
      cacheHits: 1,
      cacheRedraws: 1,
    });
  });

  it('moves sprite text without redrawing the cached bitmap', () => {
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
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const textFont = font(80, 20);
    const sprite = renderer.createSpriteText({
      cacheKey: 'popup:good:green',
      text: 'GOOD',
      x: 30,
      y: 90,
      color: 0x55ff99ff,
      font: textFont,
    });

    sprite.draw(target);
    sprite.setPosition(42, 72);
    sprite.draw(target);

    expect(bitmaps).toHaveLength(1);
    expect(bitmaps[0].DrawText).toHaveBeenCalledTimes(1);
    expect(target.DrawObject).toHaveBeenCalledTimes(2);
    expect(renderer.getStats()).toMatchObject({
      bitmapDraws: 2,
      cacheHits: 1,
      cacheRedraws: 1,
    });
  });

  it('transforms sprite world position through the supplied camera', () => {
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
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const sprite = renderer.createSpriteText({
      cacheKey: 'popup:500:gold',
      text: '+500',
      x: 0,
      y: 0,
      color: 0xfef08aff,
      font: font(82, 20),
    });
    sprite.setWorldPosition(160, 240);

    sprite.draw(target, { x: 100, y: 200 });

    expect(target.DrawObject).toHaveBeenCalledWith(56, 36, expect.anything());
  });

  it('updates sprite text options while keeping the same sprite object', () => {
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
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const textFont = font(80, 20);
    const sprite = renderer.createSpriteText({
      cacheKey: 'floating-score:0',
      text: '+100',
      x: 30,
      y: 90,
      color: 0xfef08aff,
      font: textFont,
    });

    sprite.draw(target);
    sprite.setText('+500');
    sprite.setColor(0x67e8f9ff);
    sprite.setPosition(42, 72);
    sprite.draw(target);

    expect(bitmaps).toHaveLength(1);
    expect(bitmaps[0].DrawText).toHaveBeenCalledWith('+100', 4, 4, 0xfef08aff, textFont);
    expect(bitmaps[0].DrawText).toHaveBeenCalledWith('+500', 4, 4, 0x67e8f9ff, textFont);
    expect(target.DrawObject).toHaveBeenCalledTimes(2);
  });
});
