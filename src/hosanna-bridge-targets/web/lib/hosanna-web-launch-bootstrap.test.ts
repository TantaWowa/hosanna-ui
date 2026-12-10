/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  DeviceLayoutOrientation,
  Expression,
  HOSANNA_DEFAULT_DESIGN_HEIGHT,
  HOSANNA_DEFAULT_DESIGN_WIDTH,
} from '@hs-src/hosanna-bridge-core/api';
import {
  applyDesignResolutionFromUrl,
  applyDpiScaleFromUrl,
  applyExpressionFromUrl,
  getHosannaWebFrameworkQueryDisposition,
  getHosannaWebLaunchSearch,
  applyLoggingFromUrl,
} from './hosanna-web-launch-bootstrap';
import {
  _resetCachedDpiScale,
  getWebDpiScaleFromGlobalAa,
  getWebRendererDesignHeightFromGlobalAa,
  getWebRendererDesignWidthFromGlobalAa,
} from './web-design-resolution';

const originalWindowDescriptors = {
  innerWidth: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
  innerHeight: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
  devicePixelRatio: Object.getOwnPropertyDescriptor(window, 'devicePixelRatio'),
  matchMedia: Object.getOwnPropertyDescriptor(window, 'matchMedia'),
  orientation: Object.getOwnPropertyDescriptor(window, 'orientation'),
};
const originalScreenOrientationDescriptor = Object.getOwnPropertyDescriptor(window.screen, 'orientation');
const originalScreenWidthDescriptor = Object.getOwnPropertyDescriptor(window.screen, 'width');
const originalScreenHeightDescriptor = Object.getOwnPropertyDescriptor(window.screen, 'height');

function restoreWindowProperty(name: keyof typeof originalWindowDescriptors): void {
  const descriptor = originalWindowDescriptors[name];
  if (descriptor) {
    Object.defineProperty(window, name, descriptor);
  } else {
    Reflect.deleteProperty(window, name);
  }
}

describe('hosanna-web-launch-bootstrap', () => {
  let globalAA: Record<string, unknown>;

  beforeEach(() => {
    globalAA = {};
    (globalThis as any).GetGlobalAA = () => globalAA;
    vi.spyOn(console, 'info').mockImplementation(() => { });
  });

  afterEach(() => {
    delete (globalThis as any).GetGlobalAA;
    delete (globalThis as any).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD;
    restoreWindowProperty('innerWidth');
    restoreWindowProperty('innerHeight');
    restoreWindowProperty('devicePixelRatio');
    restoreWindowProperty('matchMedia');
    restoreWindowProperty('orientation');
    if (originalScreenOrientationDescriptor) {
      Object.defineProperty(window.screen, 'orientation', originalScreenOrientationDescriptor);
    } else {
      Reflect.deleteProperty(window.screen, 'orientation');
    }
    if (originalScreenWidthDescriptor) {
      Object.defineProperty(window.screen, 'width', originalScreenWidthDescriptor);
    } else {
      Reflect.deleteProperty(window.screen, 'width');
    }
    if (originalScreenHeightDescriptor) {
      Object.defineProperty(window.screen, 'height', originalScreenHeightDescriptor);
    } else {
      Reflect.deleteProperty(window.screen, 'height');
    }
    _resetCachedDpiScale();
    vi.restoreAllMocks();
  });

  describe('applyExpressionFromUrl', () => {
    it('uses Roku TV expression even when an old launch URL requests phone', () => {
      applyExpressionFromUrl(new URLSearchParams('expression=phone'));
      expect(globalAA.__hs_expression).toBe(Expression.TV);
    });

    it('warns and skips when GetGlobalAA is missing', () => {
      delete (globalThis as any).GetGlobalAA;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
      applyExpressionFromUrl(new URLSearchParams('expression=tablet'));
      expect(warn).toHaveBeenCalled();
    });
  });

  describe('getHosannaWebLaunchSearch', () => {
    it('preserves app parameters while selecting the Roku simulator', () => {
      const params = getHosannaWebLaunchSearch('contentId=abc');

      expect(params.get('contentId')).toBe('abc');
      expect(params.get('runtime')).toBeNull();
      expect(params.get('expression')).toBe('tv');
    });

    it('expands m=1 into minimal launch defaults', () => {
      const params = getHosannaWebLaunchSearch('m=1');

      expect(params.get('showRemoteOverlay')).toBe('1');
      expect(params.get('logLevel')).toBe('off');
      expect(params.get('defaultSpringboardRig')).toBe('f');
    });

    it('lets explicit params override m=1 defaults', () => {
      const params = getHosannaWebLaunchSearch('m=1&showRemoteOverlay=mini&logLevel=warn&defaultSpringboardRig=ButtonRig');

      expect(params.get('showRemoteOverlay')).toBe('mini');
      expect(params.get('logLevel')).toBe('warn');
      expect(params.get('defaultSpringboardRig')).toBe('ButtonRig');
    });

    it('expands TV device presets into landscape Roku adapter defaults', () => {
      const params = getHosannaWebLaunchSearch('device=rokuhd&orientation=portrait');

      expect(params.get('expression')).toBe('tv');
      expect(params.get('os')).toBe('roku');
      expect(params.get('orientation')).toBe('landscape');
      expect(params.get('designWidth')).toBe('1920');
      expect(params.get('designHeight')).toBe('1080');
      expect(params.get('dpi')).toBe('1280');
      expect(params.get('adapters')).toBe('roku');
      expect(params.get('touch')).toBeNull();
    });
  });

  describe('getHosannaWebFrameworkQueryDisposition', () => {
    it.each([
      'deviceChrome',
      'devicePreview',
      'x',
      'y',
      'env',
      'noDebugHover',
      'inputDebug',
      'inputAdapterDebug',
                  '__proto__',
      'constructor',
      'prototype',
    ])(
      'keeps %s inside the framework host',
      (key) => {
        expect(getHosannaWebFrameworkQueryDisposition(key)).toBe('internal');
      },
    );

    it.each(['device', 'designWidth', 'orientation', 'dpi', 'adapters', 'os'])(
      'forwards raw %s values to application launch args',
      (key) => {
        expect(getHosannaWebFrameworkQueryDisposition(key)).toBe('forward');
      },
    );

    it('leaves unknown application keys unclassified', () => {
      expect(getHosannaWebFrameworkQueryDisposition('defaultTabId')).toBeUndefined();
    });
  });

  describe('applyDesignResolutionFromUrl', () => {

    it('keeps explicit design geometry in Roku landscape orientation', () => {
      applyDesignResolutionFromUrl(
        new URLSearchParams('designWidth=1920&designHeight=1080&orientation=portrait')
      );
      expect(globalAA.__hs_design_width).toBe(1920);
      expect(globalAA.__hs_design_height).toBe(1080);
      expect(globalAA.__hs_device_orientation).toBe(DeviceLayoutOrientation.Landscape);
      expect(globalAA.__hs_web_cap_scene_scale_at_one).toBe(true);
    });

    it('uses legacy width/height when design* omitted', () => {
      applyDesignResolutionFromUrl(new URLSearchParams('width=1280&height=720'));
      expect(globalAA.__hs_design_width).toBe(1280);
      expect(globalAA.__hs_design_height).toBe(720);
      expect(globalAA.__hs_web_cap_scene_scale_at_one).toBe(true);
    });

    it('does not set scale cap when only one axis is explicit', () => {
      applyDesignResolutionFromUrl(new URLSearchParams('designWidth=1920'));
      expect(globalAA.__hs_design_width).toBe(1920);
      expect(globalAA.__hs_design_height).toBe(HOSANNA_DEFAULT_DESIGN_HEIGHT);
      expect(globalAA.__hs_web_cap_scene_scale_at_one).toBeUndefined();
    });

    it('defaults both dimensions when URL has none', () => {
      applyDesignResolutionFromUrl(new URLSearchParams('viewportMode=fixed'));
      expect(globalAA.__hs_design_width).toBe(HOSANNA_DEFAULT_DESIGN_WIDTH);
      expect(globalAA.__hs_design_height).toBe(HOSANNA_DEFAULT_DESIGN_HEIGHT);
    });

    it('applies stage offsets x and y', () => {
      applyDesignResolutionFromUrl(new URLSearchParams('x=12&y=-8'));
      expect(globalAA.__hs_design_offset_x).toBe(12);
      expect(globalAA.__hs_design_offset_y).toBe(-8);
    });

    it('warns and skips when GetGlobalAA is missing', () => {
      delete (globalThis as any).GetGlobalAA;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
      applyDesignResolutionFromUrl(new URLSearchParams('designWidth=100&designHeight=200'));
      expect(warn).toHaveBeenCalled();
    });
  });

  describe('applyDpiScaleFromUrl', () => {

    it('uses the default design width when no designWidth override has been applied', () => {
      applyDpiScaleFromUrl(new URLSearchParams('dpi=3840'));
      expect(globalAA.__hs_dpi_scale).toBe(2);
    });

    it('uses the current design width when computing dpi scale', () => {
      applyDesignResolutionFromUrl(new URLSearchParams('designWidth=1280&designHeight=720'));
      applyDpiScaleFromUrl(new URLSearchParams('dpi=2560'));
      expect(globalAA.__hs_dpi_scale).toBe(2);
      expect(globalAA.__hs_device_dpi).toBe(2560);
    });

    it('invalidates the cached DPI scale when Roku output changes update dpi', () => {
      globalAA.__hs_dpi_scale = 3;
      expect(getWebDpiScaleFromGlobalAa()).toBe(3);

      applyDesignResolutionFromUrl(new URLSearchParams('designWidth=1920&designHeight=1080'));
      applyDpiScaleFromUrl(new URLSearchParams('dpi=3840'));

      expect(getWebDpiScaleFromGlobalAa()).toBe(2);
    });

    it('ignores empty, non-numeric, and non-positive dpi values', () => {
      for (const raw of ['', 'abc', '0', '-1']) {
        globalAA.__hs_dpi_scale = 'unchanged';
        applyDpiScaleFromUrl(new URLSearchParams(`dpi=${raw}`));
        expect(globalAA.__hs_dpi_scale).toBe('unchanged');
      }
    });

    it('warns and skips when GetGlobalAA is missing', () => {
      delete (globalThis as any).GetGlobalAA;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
      applyDpiScaleFromUrl(new URLSearchParams('dpi=1920'));
      expect(warn).toHaveBeenCalled();
    });
  });

  describe('applyLoggingFromUrl', () => {
    it('sets remote console suppression when logLevel is off and option is enabled', () => {
      applyLoggingFromUrl(new URLSearchParams('logLevel=off'), {
        suppressRemoteConsoleForwardWhenLogLevelOff: true,
      });
      expect((globalThis as any).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD).toBe(true);
    });

    it('clears remote console suppression when logLevel is not off', () => {
      (globalThis as any).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD = true;
      applyLoggingFromUrl(new URLSearchParams('logLevel=warn'), {
        suppressRemoteConsoleForwardWhenLogLevelOff: true,
      });
      expect((globalThis as any).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD).toBeUndefined();
    });
  });
});
