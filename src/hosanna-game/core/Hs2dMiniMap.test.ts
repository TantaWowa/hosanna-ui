import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hs2dMiniMap } from './Hs2dMiniMap';
import type { GameScreen } from './types';

interface TestSurface {
  Clear: ReturnType<typeof vi.fn>;
  DrawRect: ReturnType<typeof vi.fn>;
  width: number;
  height: number;
  alphaEnabled: boolean;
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

function stubSurfaces(): TestSurface[] {
  const surfaces: TestSurface[] = [];
  vi.stubGlobal('CreateObject', vi.fn((type: string, options: { width: number; height: number; AlphaEnable: boolean }) => {
    if (type === 'roBitmap') {
      const surface: TestSurface = {
        Clear: vi.fn(),
        DrawRect: vi.fn(),
        width: options.width,
        height: options.height,
        alphaEnabled: options.AlphaEnable,
      };
      surfaces.push(surface);
      return surface;
    }
    throw new Error(`Unexpected CreateObject type ${type}`);
  }));
  return surfaces;
}

// Map rect 10,20 200x100 over a 1000x500 world → 0.2 px per world unit on both axes.
function makeMap(): Hs2dMiniMap {
  return new Hs2dMiniMap({
    x: 10,
    y: 20,
    width: 200,
    height: 100,
    worldWidth: 1000,
    worldHeight: 500,
    backgroundColor: 0x11223344,
    borderColor: 0x556677ff,
    borderWidth: 2,
  });
}

describe('Hs2dMiniMap', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws the border frame and flat background fill when nothing is baked', () => {
    const map = makeMap();
    const target = screen();

    map.draw(target);

    expect(target.DrawRect).toHaveBeenNthCalledWith(1, 8, 18, 204, 104, 0x556677ff);
    expect(target.DrawRect).toHaveBeenNthCalledWith(2, 10, 20, 200, 100, 0x11223344);
    expect(target.DrawObject).not.toHaveBeenCalled();
  });

  it('maps world coordinates onto the map rect for markers', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xff0000ff, size: 4 });

    map.drawMarker(target, style, 500, 250);

    // Center of the world → center of the map (110, 70), minus half the 4px marker.
    expect(target.DrawRect).toHaveBeenCalledWith(108, 68, 4, 4, 0xff0000ff);
  });

  it('pins clampToEdge markers to the map bounds and skips non-clamping ones outside the world', () => {
    const map = makeMap();
    const target = screen();
    const waypoint = map.defineMarkerStyle({ color: 0xfacc15ff, size: 5 });
    const enemy = map.defineMarkerStyle({ color: 0xef4444ff, size: 3, clampToEdge: false });

    map.drawMarker(target, waypoint, -400, 9000);
    expect(target.DrawRect).toHaveBeenCalledWith(10, 115, 5, 5, 0xfacc15ff);

    map.drawMarker(target, enemy, -400, 9000);
    expect(target.DrawRect).toHaveBeenCalledTimes(1);
  });

  it('gates blinking markers on the update clock', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xfacc15ff, size: 4, blinkPeriodMs: 700 });

    map.drawMarker(target, style, 500, 250);
    expect(target.DrawRect).toHaveBeenCalledTimes(1);

    map.update(400);
    map.drawMarker(target, style, 500, 250);
    expect(target.DrawRect).toHaveBeenCalledTimes(1);

    map.update(400);
    map.drawMarker(target, style, 500, 250);
    expect(target.DrawRect).toHaveBeenCalledTimes(2);
  });

  it('applies the global opacity to frame, fill, and marker alpha bytes', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xff000080, size: 4 });

    map.setOpacity(0.5);
    map.draw(target);
    map.drawMarker(target, style, 500, 250);

    expect(target.DrawRect).toHaveBeenNthCalledWith(1, 8, 18, 204, 104, 0x55667780);
    expect(target.DrawRect).toHaveBeenNthCalledWith(2, 10, 20, 200, 100, 0x11223322);
    expect(target.DrawRect).toHaveBeenNthCalledWith(3, 108, 68, 4, 4, 0xff000040);
  });

  it('bakes world-space background rects into a surface and blits it on draw', () => {
    const surfaces = stubSurfaces();
    const map = makeMap();
    const target = screen();

    expect(map.beginBackgroundPaint(0x1c212bff)).toBe(true);
    map.paintBackgroundRect(0, 0, 100, 100, 0x334155ff);
    map.paintBackgroundRect(950, 450, 50, 50, 0x1d4ed8ff);
    map.draw(target);

    expect(surfaces).toHaveLength(1);
    expect(surfaces[0].width).toBe(200);
    expect(surfaces[0].height).toBe(100);
    expect(surfaces[0].alphaEnabled).toBe(false);
    expect(surfaces[0].Clear).toHaveBeenCalledWith(0x1c212bff);
    expect(surfaces[0].DrawRect).toHaveBeenNthCalledWith(1, 0, 0, 20, 20, 0x334155ff);
    expect(surfaces[0].DrawRect).toHaveBeenNthCalledWith(2, 190, 90, 10, 10, 0x1d4ed8ff);
    expect(target.DrawObject).toHaveBeenCalledWith(10, 20, surfaces[0]);
    // Frame still draws; the flat fill is replaced by the blit.
    expect(target.DrawRect).toHaveBeenCalledTimes(1);
  });

  it('falls back to the flat fill when the surface cannot be allocated', () => {
    vi.stubGlobal('CreateObject', vi.fn(() => undefined));
    const map = makeMap();
    const target = screen();

    expect(map.beginBackgroundPaint(0x1c212bff)).toBe(false);
    map.paintBackgroundRect(0, 0, 100, 100, 0x334155ff);
    map.draw(target);

    expect(target.DrawObject).not.toHaveBeenCalled();
    expect(target.DrawRect).toHaveBeenCalledWith(10, 20, 200, 100, 0x11223344);
  });

  it('outlines the camera viewport clamped to the map rect', () => {
    const map = makeMap();
    const target = screen();

    // 500x250 world view starting at 750,375 → right/bottom half clamps at the map edge.
    map.drawViewport(target, 750, 375, 500, 250, 0x94a3b8ff);

    expect(target.DrawRect).toHaveBeenNthCalledWith(1, 160, 95, 50, 1, 0x94a3b8ff);
    expect(target.DrawRect).toHaveBeenNthCalledWith(2, 160, 119, 50, 1, 0x94a3b8ff);
    expect(target.DrawRect).toHaveBeenNthCalledWith(3, 160, 95, 1, 25, 0x94a3b8ff);
    expect(target.DrawRect).toHaveBeenNthCalledWith(4, 209, 95, 1, 25, 0x94a3b8ff);
  });

  it('draws a heading nub offset from the marker center', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xffffffff, size: 4 });

    // Heading 0 = +X (east): nub sits to the right of the dot.
    map.drawHeadingMarker(target, style, 500, 250, 0);

    expect(target.DrawRect).toHaveBeenNthCalledWith(1, 108, 68, 4, 4, 0xffffffff);
    expect(target.DrawRect).toHaveBeenNthCalledWith(2, 113, 69, 2, 2, 0xffffffff);
  });

  it('suppresses all drawing while hidden', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xffffffff, size: 4 });

    map.setVisible(false);
    map.draw(target);
    map.drawMarker(target, style, 500, 250);
    map.drawHeadingMarker(target, style, 500, 250, 0);
    map.drawViewport(target, 0, 0, 100, 100, 0xffffffffff);

    expect(target.DrawRect).not.toHaveBeenCalled();
    expect(target.DrawObject).not.toHaveBeenCalled();
  });

  it('re-scales markers after setWorldSize without touching placement', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xff0000ff, size: 2 });

    map.setWorldSize(2000, 1000);
    map.drawMarker(target, style, 2000, 1000);

    // Far corner of the doubled world still lands at the map's far corner.
    expect(target.DrawRect).toHaveBeenCalledWith(208, 118, 2, 2, 0xff0000ff);
  });

  it('exposes world-to-map projection for custom overlays', () => {
    const map = makeMap();
    expect(map.toMapX(250)).toBe(60);
    expect(map.toMapY(250)).toBe(70);
  });

  it('scrolls a reusable crop across a larger baked map surface', () => {
    const surface = { Clear: vi.fn(), DrawRect: vi.fn() };
    const region = { Offset: vi.fn() };
    const createObject = vi.fn((type: string) => type === 'roBitmap' ? surface : region);
    vi.stubGlobal('CreateObject', createObject);
    const map = new Hs2dMiniMap({
      x: 10,
      y: 20,
      width: 200,
      height: 100,
      worldWidth: 1000,
      worldHeight: 500,
      viewportWorldWidth: 500,
      viewportWorldHeight: 250,
    });
    const target = screen();

    expect(map.beginBackgroundPaint(0x0f172aff)).toBe(true);
    expect(createObject).toHaveBeenNthCalledWith(1, 'roBitmap', { width: 400, height: 200, AlphaEnable: false });

    map.centerOn(750, 375);
    map.draw(target);
    expect(createObject).toHaveBeenNthCalledWith(2, 'roRegion', surface, 200, 100, 200, 100);
    expect(target.DrawObject).toHaveBeenLastCalledWith(10, 20, region);

    map.scrollTo(250, 125);
    map.draw(target);
    expect(region.Offset).toHaveBeenCalledWith(-100, -50, 0, 0);
    expect(map.scrollX).toBe(250);
    expect(map.scrollY).toBe(125);
  });

  it('projects isolated non-zero world bounds as their own map', () => {
    const map = makeMap();
    const target = screen();
    const style = map.defineMarkerStyle({ color: 0xffffffff, size: 4, clampToEdge: false });

    map.setWorldBounds(2000, 3000, 1000, 500);
    map.setViewportWorldSize(1000, 500);
    map.drawMarker(target, style, 2500, 3250);

    expect(target.DrawRect).toHaveBeenCalledWith(108, 68, 4, 4, 0xffffffff);
    expect(map.toMapX(2000)).toBe(10);
    expect(map.toMapY(3000)).toBe(20);
  });
});
