import { describe, expect, it, vi } from 'vitest';
import { Hs2dTextRenderer } from '../../core/Hs2dTextRenderer';
import type { GameScreen } from '../../core/types';
import { Hs2dHud } from './Hs2dHud';

function createScreen(): GameScreen {
  return {
    DrawText: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawRect: vi.fn(),
  } as unknown as GameScreen;
}

describe('Hs2dHud', () => {
  it('falls back to raw DrawText before a text renderer is attached', () => {
    const hud = new Hs2dHud();
    const screen = createScreen();

    const didRedraw = hud.drawCachedText(screen, 'title', 'Hello', 10.4, 20.6, 0xffffffff, 'font');

    expect(didRedraw).toBe(false);
    expect(screen.DrawText).toHaveBeenCalledWith('Hello', 10, 21, 0xffffffff, 'font');
  });

  it('draws through the cached bitmap text renderer when attached', () => {
    const hud = new Hs2dHud();
    const renderer = new Hs2dTextRenderer();
    const drawCachedBitmapText = vi.spyOn(renderer, 'drawCachedBitmapText').mockReturnValue({ didRedraw: true, didFallback: false, cacheHit: false });
    hud.setTextRenderer(renderer);
    const screen = createScreen();

    const didRedraw = hud.drawCachedText(screen, 'status', 'FPS 60', 36, 58, 0x55ff99ff, 'font');

    expect(didRedraw).toBe(true);
    expect(drawCachedBitmapText).toHaveBeenCalledWith(screen, 'status', 'FPS 60', 36, 58, 0x55ff99ff, 'font', 'status');
    expect(screen.DrawText).not.toHaveBeenCalled();
  });

  it('draws raw text helpers with rounded coordinates', () => {
    const hud = new Hs2dHud();
    const screen = createScreen();

    hud.drawText(screen, 'loading', 36.5, 71.2, 0xcbd5e1ff, 'font');

    expect(screen.DrawText).toHaveBeenCalledWith('loading', 37, 71, 0xcbd5e1ff, 'font');
  });
});
