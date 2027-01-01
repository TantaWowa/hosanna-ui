import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoBitmap } from './WebRoBitmap';
import { WebRoCompositor } from './WebRoCompositor';
import { WebRoRegion } from './WebRoRegion';
import { WebRoScreen } from './WebRoScreen';

interface MockCanvas {
  width: number;
  height: number;
  getContext: ReturnType<typeof vi.fn>;
}

function installCanvasMock() {
  Object.defineProperty(global.document, 'createElement', {
    value: vi.fn().mockImplementation(() => {
      const canvas = {
        width: 0,
        height: 0,
        getContext: vi.fn(),
      } as MockCanvas;
      const context = {
        canvas,
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        fillRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        fillText: vi.fn(),
      };
      canvas.getContext.mockReturnValue(context);
      return canvas;
    }),
    configurable: true,
  });
  Object.defineProperty(global.window, 'addEventListener', { value: vi.fn(), configurable: true });
  Object.defineProperty(global.window, 'removeEventListener', { value: vi.fn(), configurable: true });
}

describe('WebRoCompositor', () => {
  beforeEach(() => {
    installCanvasMock();
  });

  it('draws drawable sprites in z order and skips removed, hidden, and negative-z sprites', () => {
    const screen = new WebRoScreen(320, 180);
    const region = new WebRoRegion(new WebRoBitmap({ width: 16, height: 16 }), 0, 0, 16, 16);
    const compositor = new WebRoCompositor();
    compositor.SetDrawTo(screen, 0x000000ff);
    const drawObject = vi.spyOn(screen, 'DrawObject');
    const back = compositor.NewSprite(10, 20, region, 10);
    const front = compositor.NewSprite(30, 40, region, 30);
    const hidden = compositor.NewSprite(50, 60, region, 40);
    const negative = compositor.NewSprite(70, 80, region, -1);

    hidden.SetDrawableFlag(false);
    negative.Remove();

    compositor.DrawAll();

    expect(back.GetX()).toBe(10);
    expect(front.GetZ()).toBe(30);
    expect(drawObject).toHaveBeenNthCalledWith(1, 10, 20, region);
    expect(drawObject).toHaveBeenNthCalledWith(2, 30, 40, region);
    expect(drawObject).toHaveBeenCalledTimes(2);
  });

  it('animates sprites and replaces matching regions', () => {
    const screen = new WebRoScreen(320, 180);
    const bitmap = new WebRoBitmap({ width: 64, height: 16 });
    const frameA = new WebRoRegion(bitmap, 0, 0, 16, 16);
    const frameB = new WebRoRegion(bitmap, 16, 0, 16, 16);
    const replacement = new WebRoRegion(bitmap, 32, 0, 16, 16);
    const compositor = new WebRoCompositor();
    compositor.SetDrawTo(screen, 0x000000ff);
    const sprite = compositor.NewAnimatedSprite(0, 0, [frameA, frameB], 1);

    compositor.AnimationTick(17);
    expect(sprite.GetRegion()).toBe(frameB);

    compositor.ChangeMatchingRegions(frameB, replacement);
    expect(sprite.GetRegion()).toBe(replacement);
  });

  it('advances zero-time regions once per tick and observes the hold of each timed frame', () => {
    const bitmap = new WebRoBitmap({ width: 48, height: 16 });
    const frames = [0, 10, 30].map((hold, index) => {
      const region = new WebRoRegion(bitmap, index * 16, 0, 16, 16);
      region.SetTime(hold);
      return region;
    });
    const compositor = new WebRoCompositor();
    const sprite = compositor.NewAnimatedSprite(0, 0, frames);
    compositor.AnimationTick(1000);
    expect(sprite.GetRegion()).toBe(frames[1]);
    compositor.AnimationTick(25);
    expect(sprite.GetRegion()).toBe(frames[2]);
    compositor.AnimationTick(14);
    expect(sprite.GetRegion()).toBe(frames[2]);
    compositor.AnimationTick(1);
    expect(sprite.GetRegion()).toBe(frames[0]);
    compositor.AnimationTick(0);
    expect(sprite.GetRegion()).toBe(frames[1]);
  });

  it('carries partial frame time across skipped cycles without dirtying each intermediate frame', () => {
    const bitmap = new WebRoBitmap({ width: 32, height: 16 });
    const first = new WebRoRegion(bitmap, 0, 0, 16, 16);
    const second = new WebRoRegion(bitmap, 16, 0, 16, 16);
    first.SetTime(10);
    second.SetTime(30);
    const compositor = new WebRoCompositor();
    const sprite = compositor.NewAnimatedSprite(0, 0, [first, second]);
    const dirty = vi.spyOn(compositor, 'markDirty');
    compositor.AnimationTick(40025);
    expect(sprite.GetRegion()).toBe(second);
    expect(dirty).toHaveBeenCalledTimes(1);
    compositor.AnimationTick(15);
    expect(sprite.GetRegion()).toBe(first);
  });
});
