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

function stubBitmaps(): TestBitmap[] {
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
  return bitmaps;
}

describe('Hs2dFloatingTextSystem', () => {
  it('preallocates text sprite flyweights and reuses them on emit', () => {
    stubBitmaps();
    const renderer = new Hs2dTextRenderer();
    const createSpriteText = vi.spyOn(renderer, 'createSpriteText');
    const pool = renderer.createFloatingTextSystem({
      id: 'score',
      capacity: 2,
      font: font(80, 20),
      prewarm: [{ text: '+100', color: 0xfef08aff }],
    });

    expect(createSpriteText).toHaveBeenCalledTimes(2);

    pool.emitText({ text: '+100', x: 10, y: 20, color: 0xfef08aff, velocityY: -100, lifetimeMs: 900 });
    pool.emitText({ text: '+500', x: 30, y: 40, color: 0x67e8f9ff, velocityY: -120, lifetimeMs: 900 });
    pool.emitText({ text: '+20', x: 50, y: 60, color: 0xfef08aff, velocityY: -90, lifetimeMs: 900 });

    expect(createSpriteText).toHaveBeenCalledTimes(2);
    expect(pool.getActiveCount()).toBe(2);
  });

  it('updates, fades, draws, and clears active text', () => {
    const bitmaps = stubBitmaps();
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const textFont = font(80, 20);
    const pool = renderer.createFloatingTextSystem({
      id: 'diagnostic',
      capacity: 4,
      font: textFont,
      coordinateSpace: 'screen',
    });

    pool.emitText({
      text: 'GOOD',
      x: 100,
      y: 200,
      color: 0x55ff99ff,
      velocityY: -60,
      lifetimeMs: 1000,
      fadeAfterMs: 500,
      fadeColor: 0x55ff9999,
    });

    pool.update(250);
    pool.draw(target);
    pool.update(300);
    pool.draw(target);

    expect(pool.getActiveCount()).toBe(1);
    expect(bitmaps.length).toBeGreaterThanOrEqual(2);
    expect(bitmaps.some((bitmap) => bitmap.DrawText.mock.calls.some((call) => call[0] === 'GOOD' && call[3] === 0x55ff99ff))).toBe(true);
    expect(bitmaps.some((bitmap) => bitmap.DrawText.mock.calls.some((call) => call[0] === 'GOOD' && call[3] === 0x55ff9999))).toBe(true);
    expect(target.DrawObject).toHaveBeenCalledTimes(2);

    pool.clearAllText();
    pool.draw(target);

    expect(pool.getActiveCount()).toBe(0);
    expect(target.DrawObject).toHaveBeenCalledTimes(2);
  });

  it('draws world-space text through the supplied camera', () => {
    stubBitmaps();
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const pool = renderer.createFloatingTextSystem({
      id: 'world-score',
      capacity: 1,
      font: font(80, 20),
      coordinateSpace: 'world',
    });

    pool.emitText({ text: '+500', x: 160, y: 240, color: 0x67e8f9ff, lifetimeMs: 900 });
    pool.draw(target, { x: 100, y: 200 });

    expect(target.DrawObject).toHaveBeenCalledWith(56, 36, expect.anything());
  });

  it('floors world projections and culls entries outside the cull bounds', () => {
    stubBitmaps();
    const renderer = new Hs2dTextRenderer();
    const target = screen();
    const pool = renderer.createFloatingTextSystem({
      id: 'world-score',
      capacity: 4,
      font: font(80, 20),
      coordinateSpace: 'world',
      cullBounds: { width: 1280, height: 720, paddingX: 120, paddingY: 80 },
    });

    const camera = {
      x: 0,
      y: 0,
      toScreenX: (worldX: number) => worldX / 2,
      toScreenY: (worldY: number) => worldY / 2,
    };
    pool.emitText({ text: 'on', x: 201, y: 401, color: 0xffffffff, lifetimeMs: 900 });
    pool.emitText({ text: 'off-right', x: 3000, y: 400, color: 0xffffffff, lifetimeMs: 900 });
    pool.emitText({ text: 'off-top', x: 200, y: -400, color: 0xffffffff, lifetimeMs: 900 });
    pool.draw(target, camera);

    expect(target.DrawObject).toHaveBeenCalledTimes(1);
    // 201/2 floors to 100, 401/2 floors to 200; the cached-text blit applies a -4 padding offset.
    expect(target.DrawObject).toHaveBeenCalledWith(96, 196, expect.anything());
  });
});
