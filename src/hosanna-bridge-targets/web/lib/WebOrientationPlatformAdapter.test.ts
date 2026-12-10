import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import { IOrientationController } from '@hs-src/hosanna-ui/lib/orientation/orientation-api';
import { applyWebPreviewDisplay, WebOrientationPlatformAdapter } from './WebOrientationPlatformAdapter';
import { getCurrentWebLaunchSearch, setCurrentWebLaunchSearch } from './web-launch-state';
import { _resetCachedDpiScale } from './web-design-resolution';

let search = '';
let globalAA: Record<string, unknown>;
function createAdapter(): WebOrientationPlatformAdapter {
  return new WebOrientationPlatformAdapter({
    getSearch: () => search,
    replaceSearch: (params) => { search = `?${params.toString()}`; },
  });
}

describe('WebOrientationPlatformAdapter', () => {
  beforeEach(() => {
    search = '?device=rokufhd&orientation=landscape&expression=tv';
    globalAA = {
      __hs_device_orientation: DeviceLayoutOrientation.Landscape,
      __hs_design_width: 1920,
      __hs_design_height: 1080,
      __hs_device_dpi: 1920,
      __hs_device_preset: 'rokufhd',
      __hs_expression: Expression.TV,
    };
    vi.stubGlobal('GetGlobalAA', () => globalAA);
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    setCurrentWebLaunchSearch('');
    _resetCachedDpiScale();
    delete (globalThis as { __hosannaOrientation?: unknown }).__hosannaOrientation;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects rotation for the Roku simulator', () => {
    const adapter = createAdapter();
    expect(adapter.supportsOrientationChange(DeviceLayoutOrientation.Portrait)).toBe(false);
    expect(adapter.supportsOrientationChange(DeviceLayoutOrientation.Landscape)).toBe(false);
  });

  it('does not intercept browser keyboard events for orientation', () => {
    const listener = vi.spyOn(window, 'addEventListener');
    createAdapter().start({ requestOrientationChange: vi.fn() } as unknown as IOrientationController);
    expect(listener.mock.calls.some(([event]) => event === 'keydown')).toBe(false);
  });

  it('keeps the rig device picker connected to Roku output changes', () => {
    createAdapter().start({ requestOrientationChange: vi.fn() } as unknown as IOrientationController);
    const api = (globalThis as { __hosannaOrientation?: { applyDevice: (device: string) => void } }).__hosannaOrientation!;
    api.applyDevice('rokuhd');
    expect(search).toContain('device=rokuhd');
    expect(globalAA.__hs_dpi_scale).toBe(2 / 3);
    expect(Object.keys(api)).toEqual(['applyDevice']);
  });

  it('refreshes globals and scene descendants when switching Roku output resolution', () => {
    const render = vi.fn();
    const refreshWebDesignSurfaceFromGlobalAa = vi.fn();
    const scene = {
      currentDesignResolution: undefined as unknown,
      refreshWebDesignSurfaceFromGlobalAa,
      getChildCount: () => 1,
      getChild: () => ({ render, getChildCount: () => 0 }),
    };
    globalAA.scene = scene;
    createAdapter().applyDevicePreset('rokusd', DeviceLayoutOrientation.Portrait);

    expect(search).toContain('orientation=landscape');
    expect(search).toContain('device=rokusd');
    expect(globalAA.__hs_design_width).toBe(1920);
    expect(globalAA.__hs_design_height).toBe(1080);
    expect(globalAA.__hs_dpi_scale).toBe(1 / 3);
    expect(refreshWebDesignSurfaceFromGlobalAa).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledOnce();
    expect(scene.currentDesignResolution).toMatchObject({
      reason: 'device', source: 'web-emulation', orientation: DeviceLayoutOrientation.Landscape,
    });
  });

  it('publishes fixed Roku metrics on browser resize', () => {
    const scene = { currentDesignResolution: undefined as unknown };
    globalAA.scene = scene;
    const callbacks: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callbacks.push(callback);
      return callbacks.length;
    });
    const adapter = createAdapter();
    adapter.start({ requestOrientationChange: vi.fn() } as unknown as IOrientationController);
    window.dispatchEvent(new Event('resize'));
    callbacks.forEach((callback) => callback(0));

    expect(scene.currentDesignResolution).toMatchObject({
      reason: 'viewport', source: 'system', orientation: DeviceLayoutOrientation.Landscape,
      devicePreset: 'rokufhd', designWidth: 1920, designHeight: 1080,
      screenInfo: { viewportWidth: 1920, viewportHeight: 1080 },
    });
  });

  it('keeps device changes in internal launch state without rewriting the browser URL', () => {
    const replaceState = vi.spyOn(window.history, 'replaceState');
    setCurrentWebLaunchSearch('?device=rokufhd');
    new WebOrientationPlatformAdapter().applyDevicePreset('rokuhd');
    expect(replaceState).not.toHaveBeenCalled();
    expect(getCurrentWebLaunchSearch()).toContain('device=rokuhd');
    expect(getCurrentWebLaunchSearch()).toContain('designWidth=1920');
    expect(globalAA.__hs_dpi_scale).toBe(2 / 3);
  });

  it('retains explicit fixed simulator display settings', () => {
    applyWebPreviewDisplay(new URLSearchParams('designWidth=1280&designHeight=720&dpi=1280'));
    expect(globalAA.__hs_design_width).toBe(1280);
    expect(globalAA.__hs_design_height).toBe(720);
    expect(globalAA.__hs_expression).toBe(Expression.TV);
  });
});
