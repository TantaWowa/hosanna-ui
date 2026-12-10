import { describe, expect, it } from 'vitest';
import { getDisplayLayoutMetrics, getDisplayContentBounds, placeDisplayOverlay, resolveDisplayArrangement, intersectDisplayRects } from './display-layout';

function screen(designWidth = 1920, designHeight = 1080) {
  return {
    designWidth,
    designHeight,
    safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    interactionInsets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

describe('display arrangement', () => {
  it.each([640, 1280, 1920])('uses the Roku scene dimensions when the browser viewport is %s pixels wide', viewportWidth => {
    const display = {
      ...screen(), viewportWidth, viewportHeight: 720,
      screenWidth: viewportWidth, screenHeight: 720, devicePixelRatio: viewportWidth / 1920,
    };
    const metrics = getDisplayLayoutMetrics({
      screenInfo: display, resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: '' },
    });
    expect(getDisplayContentBounds(metrics)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    const layout = resolveDisplayArrangement(metrics);
    expect(layout.axis).toBe('horizontal');
    expect(layout.primary).toEqual({ x: 0, y: 0, width: 952, height: 1080 });
    expect(layout.secondary).toEqual({ x: 968, y: 0, width: 952, height: 1080 });
    const overlay = placeDisplayOverlay(metrics, 336, 240)!;
    expect(overlay.x + overlay.width).toBeLessThanOrEqual(1920);
    expect(overlay.y + overlay.height).toBeLessThanOrEqual(1080);
  });

  it('honors an explicit vertical axis when both panes fit', () => {
    const layout = resolveDisplayArrangement(screen(), { axis: 'vertical' });
    expect(layout.axis).toBe('vertical');
    expect(layout.primary).toEqual({ x: 0, y: 0, width: 1920, height: 532 });
    expect(layout.secondary).toEqual({ x: 0, y: 548, width: 1920, height: 532 });
  });

  it('keeps a selected pane when the application bounds cannot fit two panes', () => {
    const options = { bounds: { x: 40, y: 60, width: 400, height: 300 }, compact: 'secondary' as const };
    const layout = resolveDisplayArrangement(screen(), options);
    expect(layout.primary).toBeUndefined();
    expect(layout.secondary).toEqual(options.bounds);
  });

  it('respects insets and bounds already inside the safe area', () => {
    const display = { ...screen(), interactionInsets: { top: 20, right: 20, bottom: 20, left: 20 } };
    const layout = resolveDisplayArrangement(display, { bounds: { x: 100, y: 100, width: 500, height: 500 } });
    expect(layout.primary).toEqual({ x: 100, y: 100, width: 500, height: 500 });
  });

  it('honors minimum pane sizes even with an extreme preferred fraction', () => {
    const horizontal = resolveDisplayArrangement(screen(), { primaryFraction: 0.9, minimumPaneWidth: 280 });
    expect(horizontal.primary!.width).toBeGreaterThanOrEqual(280);
    expect(horizontal.secondary!.width).toBeGreaterThanOrEqual(280);
    const vertical = resolveDisplayArrangement(screen(), { axis: 'vertical', primaryFraction: 0.1, minimumPaneHeight: 200 });
    expect(vertical.primary!.height).toBeGreaterThanOrEqual(200);
    expect(vertical.secondary!.height).toBeGreaterThanOrEqual(200);
  });

  it('places an overlay inside the requested bounds and padding', () => {
    const bounds = { x: 800, y: 400, width: 600, height: 500 };
    const overlay = placeDisplayOverlay(screen(), 336, 240, { bounds, padding: 16 })!;
    expect(intersectDisplayRects(overlay, bounds)).toEqual(overlay);
    expect(overlay.x).toBeGreaterThanOrEqual(816);
    expect(overlay.y).toBeGreaterThanOrEqual(416);
    expect(overlay.x + overlay.width).toBeLessThanOrEqual(1384);
    expect(overlay.y + overlay.height).toBeLessThanOrEqual(884);
  });
});
