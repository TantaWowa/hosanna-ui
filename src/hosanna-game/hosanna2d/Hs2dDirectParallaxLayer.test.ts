import { describe, expect, it } from 'vitest';
import type { GameCamera } from '../camera/GameCamera';
import type { GameBitmapSource, GameScreen } from '../core/types';
import { Hs2dDirectParallaxLayer } from './Hs2dDirectParallaxLayer';

function createSource(width: number, height: number): GameBitmapSource {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
  } as GameBitmapSource;
}

function createScreen(calls: Array<{ x: number; y: number; scaleY?: number }>): GameScreen {
  return {
    DrawObject: (x: number, y: number) => {
      calls.push({ x, y });
      return true;
    },
    DrawScaledObject: (x: number, y: number, _scaleX: number, scaleY: number) => {
      calls.push({ x, y, scaleY });
      return true;
    },
  } as unknown as GameScreen;
}

function createCamera(x: number, y: number, scale: number): GameCamera {
  return { x, y, scale, viewportWidth: 1280, viewportHeight: 720 } as GameCamera;
}

describe('Hs2dDirectParallaxLayer', () => {
  it('applies parallaxY relative to the camera origin when no anchor is set', () => {
    const layer = new Hs2dDirectParallaxLayer({
      id: 'strip',
      source: createSource(1280, 180),
      parallaxY: 0.5,
      drawY: 40,
    });
    layer.update(createCamera(0, 200, 1));
    const calls: Array<{ x: number; y: number }> = [];
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(40 - 100);
  });

  it('rests the anchored strip flush with the screen bottom while the camera bottom sits on the anchor line', () => {
    const layer = new Hs2dDirectParallaxLayer({
      id: 'water',
      source: createSource(1280, 180),
      parallaxY: 0.5,
      anchorBottomWorldY: 2176,
    });
    // Bottom-clamped camera: camera bottom edge = 1816 + 720/2 = 2176 = anchor.
    layer.update(createCamera(0, 1816, 2));
    const calls: Array<{ x: number; y: number }> = [];
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(720 - 180);
  });

  it('recedes below the screen at parallaxY times the world rate as the camera rises', () => {
    const layer = new Hs2dDirectParallaxLayer({
      id: 'water',
      source: createSource(1280, 180),
      parallaxY: 0.5,
      anchorBottomWorldY: 2176,
    });
    // Camera bottom edge 200 world px above the anchor: drop = 200 * 2 * 0.5.
    layer.update(createCamera(0, 1616, 2));
    const calls: Array<{ x: number; y: number }> = [];
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(720 + 200 - 180);
  });

  it('never lifts the anchored strip above its rest when zooming out', () => {
    const layer = new Hs2dDirectParallaxLayer({
      id: 'water',
      source: createSource(1280, 180),
      parallaxY: 0.5,
      anchorBottomWorldY: 2176,
    });
    // Zoomed way out: the visible bottom edge (1616 + 720/0.25 = 4496) is far
    // below the anchor, so the rise clamps to zero and the strip stays put.
    layer.update(createCamera(0, 1616, 0.25));
    const calls: Array<{ x: number; y: number }> = [];
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(720 - 180);
  });

  it('scales the anchored band with the camera zoom when anchorWorldHeight is set', () => {
    const layer = new Hs2dDirectParallaxLayer({
      id: 'water',
      source: createSource(1280, 180),
      parallaxY: 0.5,
      anchorBottomWorldY: 2176,
      anchorWorldHeight: 60,
    });
    // Bottom-clamped camera at 2x zoom: band is 60 world px = 120 screen px
    // tall, resting on the screen bottom.
    layer.update(createCamera(0, 1816, 2));
    const calls: Array<{ x: number; y: number; scaleY?: number }> = [];
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(720 - 120);
    expect(calls[0].scaleY).toBeCloseTo(120 / 180);
    // Zoomed out to 0.5x (camera bottom-clamped: 2176 - 720/0.5 would be
    // negative, so clamp keeps rise at zero): the band shrinks with the zoom
    // instead of swallowing more of the world.
    layer.update(createCamera(0, 736, 0.5));
    calls.length = 0;
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(720 - 30);
    expect(calls[0].scaleY).toBeCloseTo(30 / 180);
  });

  it('applies drawY as a screen-space nudge on top of the anchor rest position', () => {
    const layer = new Hs2dDirectParallaxLayer({
      id: 'water',
      source: createSource(1280, 180),
      parallaxY: 0.5,
      drawY: 94,
      anchorBottomWorldY: 2176,
    });
    layer.update(createCamera(0, 1816, 2));
    const calls: Array<{ x: number; y: number }> = [];
    layer.compose(createScreen(calls));
    expect(calls[0].y).toBe(720 - 180 + 94);
  });
});
