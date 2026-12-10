import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWebHosannaScreenInfo } from './WebDevice';
import { applyHosannaWebLaunchAfterAddWebGlobals, getHosannaWebLaunchSearch } from './hosanna-web-launch-bootstrap';
import { _resetCachedDpiScale } from './web-design-resolution';
import { setCurrentWebLaunchSearch } from './web-launch-state';

describe('WebDevice', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.stubGlobal('GetGlobalAA', () => globalAA);
  });

  let globalAA: Record<string, unknown> = {};
  afterEach(() => {
    globalAA = {};
    setCurrentWebLaunchSearch('');
    _resetCachedDpiScale();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports fixed Roku geometry independently of the host browser viewport', () => {
    expect(readWebHosannaScreenInfo()).toEqual({
      viewportWidth: 1920,
      viewportHeight: 1080,
      screenWidth: 1920,
      screenHeight: 1080,
      devicePixelRatio: 1,
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      interactionInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  });

  it.each([
    ['rokuhd', 2 / 3],
    ['rokufhd', 1],
    ['rokusd', 1 / 3],
  ])('uses the %s output density while retaining the FHD design surface', (device, scale) => {
    const params = getHosannaWebLaunchSearch(`device=${device}`);
    setCurrentWebLaunchSearch(params);
    applyHosannaWebLaunchAfterAddWebGlobals(params);

    expect(readWebHosannaScreenInfo()).toMatchObject({
      viewportWidth: 1920,
      viewportHeight: 1080,
      devicePixelRatio: scale,
    });
  });

  it('retains explicit simulator design dimensions and DPI', () => {
    const params = getHosannaWebLaunchSearch('designWidth=1280&designHeight=720&dpi=2560');
    applyHosannaWebLaunchAfterAddWebGlobals(params);

    expect(readWebHosannaScreenInfo()).toMatchObject({
      viewportWidth: 1280,
      viewportHeight: 720,
      screenWidth: 1280,
      screenHeight: 720,
      devicePixelRatio: 2,
    });
  });
});
