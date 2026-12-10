import { describe, expect, it, vi } from 'vitest';
import { Hs2dCachedTextRenderer } from './Hs2dCachedTextRenderer';
import { Hs2dTextCache } from './Hs2dTextCache';
import type { GameScreen } from './types';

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

function font(width: number, height: number) {
  return {
    GetOneLineWidth: vi.fn(() => width),
    GetOneLineHeight: vi.fn(() => height),
  };
}

describe('Hs2dCachedTextRenderer', () => {
  it('tracks cached text draws and bitmap redraws', () => {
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
    const renderer = new Hs2dCachedTextRenderer({ cache });
    const target = screen();
    const textFont = font(120, 24);

    expect(renderer.draw(target, 'status', 'fps: 60', 10, 20, 0xffffffff, textFont)).toBe(true);
    expect(renderer.draw(target, 'status', 'fps: 60', 10, 20, 0xffffffff, textFont)).toBe(false);
    expect(renderer.draw(target, 'status', 'fps: 59', 10, 20, 0xffffffff, textFont)).toBe(true);

    expect(renderer.getDrawCount()).toBe(3);
    expect(renderer.getRedrawCount()).toBe(2);

    renderer.resetCounters();

    expect(renderer.getDrawCount()).toBe(0);
    expect(renderer.getRedrawCount()).toBe(0);
  });
});
