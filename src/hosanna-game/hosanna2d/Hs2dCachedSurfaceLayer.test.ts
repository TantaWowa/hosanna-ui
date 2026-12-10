import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameBitmapSource, GameScreen } from '../core/types';
import { CachedWorldViewportRenderer } from '../scene/CachedWorldViewportRenderer';
import { Hs2dCachedSurfaceLayer, Hs2dCustomLayer } from './Hs2dCachedSurfaceLayer';

function fakeSurface(width: number, height: number) {
  return {
    GetWidth: (): number => width,
    GetHeight: (): number => height,
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
    Finish: vi.fn(),
  };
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

describe('Hs2dCachedSurfaceLayer (Tier 3, C7)', () => {
  let bitmaps = 0;
  let regions = 0;
  let createdSurfaces: ReturnType<typeof fakeSurface>[] = [];
  let createdRegionArgs: unknown[][] = [];

  beforeEach(() => {
    bitmaps = 0;
    regions = 0;
    createdSurfaces = [];
    createdRegionArgs = [];
    vi.stubGlobal('CreateObject', vi.fn((kind: string, ...args: unknown[]) => {
      if (kind === 'roBitmap') {
        bitmaps++;
        const options = args[0] as { width?: number; height?: number } | undefined;
        const surface = fakeSurface(options?.width ?? 64, options?.height ?? 64);
        createdSurfaces.push(surface);
        return surface;
      }
      if (kind === 'roRegion') {
        regions++;
        createdRegionArgs.push(args);
        return { GetWidth: (): number => 64, GetHeight: (): number => 64, Offset: vi.fn() };
      }
      throw new Error('no platform object in tests: ' + kind);
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('paints exactly once and then only blits the cached viewport', () => {
    const paint = vi.fn(() => true);
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 640, worldHeight: 480, paint });
    const target = screen();

    for (let frame = 0; frame < 5; frame++) {
      expect(layer.drawViewport(target, 0, 0, 320, 240, 320, 240, 1)).toBe(true);
    }

    expect(paint).toHaveBeenCalledTimes(1);
    expect(layer.isReady()).toBe(true);
    // world surface + viewport surface only — no per-frame surfaces (C2/C7)
    expect(bitmaps).toBe(2);
    // static camera: the viewport redraws once, later frames reuse it
    expect(layer.getViewportRedraws()).toBe(1);
  });

  it('retries painting until the painter reports ready (e.g. atlas still loading)', () => {
    let atlasReady = false;
    const paint = vi.fn(() => atlasReady);
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 64, worldHeight: 64, paint });
    const target = screen();

    expect(layer.drawViewport(target, 0, 0, 64, 64, 64, 64, 1)).toBe(false);
    expect(layer.isReady()).toBe(false);

    atlasReady = true;
    expect(layer.drawViewport(target, 0, 0, 64, 64, 64, 64, 1)).toBe(true);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(layer.isReady()).toBe(true);
  });

  it('redraws the viewport when the camera moves', () => {
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 640, worldHeight: 480, paint: () => true });
    const target = screen();

    layer.drawViewport(target, 0, 0, 320, 240, 320, 240, 1);
    layer.drawViewport(target, 64, 0, 320, 240, 320, 240, 1);
    layer.drawViewport(target, 64, 0, 320, 240, 320, 240, 1);

    expect(layer.getViewportRedraws()).toBe(2);
  });

  it('reuses one crop region while scrolling (no per-pan roRegion alloc)', () => {
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 2048, worldHeight: 480, paint: () => true });
    const target = screen();

    for (let x = 0; x <= 320; x += 8) {
      layer.drawViewport(target, x, 0, 320, 240, 320, 240, 1);
    }

    // world surface + viewport surface, and exactly one crop region for the whole pan.
    expect(bitmaps).toBe(2);
    expect(regions).toBe(1);
    // one redraw per distinct camera position (41 pan steps).
    expect(layer.getViewportRedraws()).toBe(41);
  });

  it('does not clear the viewport surface on a pure camera pan', () => {
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 2048, worldHeight: 480, paint: () => true });
    const target = screen();

    layer.drawViewport(target, 0, 0, 320, 240, 320, 240, 1);
    // createdSurfaces[0] is the world surface, [1] is the viewport surface.
    const viewportSurface = createdSurfaces[1];
    const clearsAfterFirstDraw = viewportSurface.Clear.mock.calls.length;

    layer.drawViewport(target, 64, 0, 320, 240, 320, 240, 1);
    layer.drawViewport(target, 128, 0, 320, 240, 320, 240, 1);

    // panning the camera must not re-clear the full-screen viewport surface.
    expect(viewportSurface.Clear.mock.calls.length).toBe(clearsAfterFirstDraw);
  });

  it('scrolls at screen-pixel precision without reallocating or exposing a trailing edge', () => {
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 640, worldHeight: 480, paint: () => true });
    const target = screen();

    // At 2x scale, half a world pixel is one screen pixel. The integer crop
    // origin remains unchanged, so the fractional remainder must drive redraw.
    layer.drawViewport(target, 100, 0, 320, 240, 640, 480, 2);
    const viewportSurface = createdSurfaces[1];
    const firstBlitCalls = viewportSurface.DrawScaledObject.mock.calls;
    const firstBlit = firstBlitCalls[firstBlitCalls.length - 1] as unknown as number[];
    const clearsAfterFirstDraw = viewportSurface.Clear.mock.calls.length;
    const redrawsAtStart = layer.getViewportRedraws();

    layer.drawViewport(target, 100.5, 0, 320, 240, 640, 480, 2);
    const secondBlitCalls = viewportSurface.DrawScaledObject.mock.calls;
    const secondBlit = secondBlitCalls[secondBlitCalls.length - 1] as unknown as number[];

    expect(layer.getViewportRedraws()).toBe(redrawsAtStart + 1);
    expect(firstBlit[0]).toBe(-0);
    expect(secondBlit[0]).toBe(-1);
    // The retained crop gains one source pixel in each dimension so its
    // negative fractional offset still paints the full destination viewport.
    expect(createdRegionArgs[0]?.[3]).toBe(321);
    expect(createdRegionArgs[0]?.[4]).toBe(241);
    expect(regions).toBe(1);
    expect(viewportSurface.Clear.mock.calls.length).toBe(clearsAfterFirstDraw);
  });

  it('redraws for continuous zoom changes instead of quantizing scale', () => {
    const layer = new Hs2dCachedSurfaceLayer({ id: 'map', worldWidth: 640, worldHeight: 480, paint: () => true });
    const target = screen();

    layer.drawViewport(target, 0, 0, 320, 240, 320, 240, 1.0001);
    layer.drawViewport(target, 0, 0, 320, 240, 320, 240, 1.0002);

    const viewportSurface = createdSurfaces[1];
    expect(layer.getViewportRedraws()).toBe(2);
    expect(viewportSurface.DrawScaledObject).toHaveBeenNthCalledWith(1, -0, -0, 1.0001, 1.0001, expect.anything());
    expect(viewportSurface.DrawScaledObject).toHaveBeenNthCalledWith(2, -0, -0, 1.0002, 1.0002, expect.anything());
  });

  it('clears partial-coverage margins while retaining the clear-free full-coverage path', () => {
    const layer = new Hs2dCachedSurfaceLayer({ id: 'small-map', worldWidth: 100, worldHeight: 80, paint: () => true });
    const target = screen();

    layer.drawViewport(target, 0, 0, 160, 120, 320, 240, 2);
    const viewportSurface = createdSurfaces[1];
    const clearsAfterFirstDraw = viewportSurface.Clear.mock.calls.length;

    // The source only covers 200x160 of a 320x240 destination. A shifted
    // redraw must clear the uncovered margins rather than retain old pixels.
    layer.drawViewport(target, 0.5, 0, 160, 120, 320, 240, 2);

    expect(layer.getViewportRedraws()).toBe(2);
    expect(viewportSurface.Clear.mock.calls.length).toBe(clearsAfterFirstDraw + 1);
  });

  it('rebuilds a retained crop when a same-size source bitmap instance changes', () => {
    const renderer = new CachedWorldViewportRenderer({ id: 'viewport', viewportClearColor: 0xff000000 });
    const target = screen();
    const firstSource = fakeSurface(640, 480) as unknown as GameBitmapSource;
    const replacementSource = fakeSurface(640, 480) as unknown as GameBitmapSource;

    renderer.draw(target, firstSource, 0, 0, 320, 240, 320, 240, 1);
    renderer.draw(target, replacementSource, 0, 0, 320, 240, 320, 240, 1);

    expect(renderer.getViewportRedraws()).toBe(2);
    expect(regions).toBe(2);
    expect(createdRegionArgs[0]?.[0]).toBe(firstSource);
    expect(createdRegionArgs[1]?.[0]).toBe(replacementSource);
  });
});

describe('Hs2dCustomLayer', () => {
  it('delegates compose to the callback', () => {
    const compose = vi.fn();
    const layer = new Hs2dCustomLayer({ id: 'fx', compose });
    const target = screen();

    layer.compose(target);
    layer.compose(target);

    expect(compose).toHaveBeenCalledTimes(2);
    expect(compose).toHaveBeenCalledWith(target);
  });
});
