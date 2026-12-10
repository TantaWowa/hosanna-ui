/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, afterEach, expect, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ISGNSimpleLabel } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewManager } from './ViewManager';
import { prepareUITestEnv } from './test-utils';
import { MeasurementUtils } from './MeasurementUtils';
import { AppConfig } from '../views/lib/AppConfig';

declare function GetGlobalAA(): Record<string, unknown>;

describe('MeasurementUtils', () => {
  let consoleInfoSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleDebugSpy: ReturnType<typeof vi.spyOn>;

  const appConfig = {
    get: vi.fn((key: string) => (key === 'rig.measurement.font' ? 'Medium,36' : undefined)),
  } as unknown as AppConfig;

  let fontManager: FontManager;

  beforeAll(() => {
    global.FontFace = vi.fn().mockImplementation((_family: string, _source: string) => {
      const face = { load: vi.fn() };
      face.load.mockResolvedValue(face);
      return face;
    }) as unknown as typeof FontFace;

    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
      },
      __hs_ioc: {
        resolve: vi.fn(),
      },
    });
    global.document = window.document;
    if (!global.document.fonts) {
      Object.defineProperty(global.document, 'fonts', {
        value: {
          add: vi.fn().mockResolvedValue(undefined),
          delete: vi.fn(),
          has: vi.fn().mockReturnValue(false),
          ready: Promise.resolve(),
        },
        configurable: true,
      });
    }
    fontManager = new FontManager();
    const aa = GetGlobalAA() as any;
    aa.__hs_container.fontManager = fontManager;
    aa.__hs_container.appConfig = appConfig;
    aa.__hs_ioc.resolve.mockImplementation((key: string) => {
      if (key === 'fontManager') {
        return fontManager;
      }
      if (key === 'appConfig') {
        return appConfig;
      }
      if (aa.__hs_container[key]) {
        return aa.__hs_container[key];
      }
      return undefined;
    });
  });

  beforeEach(() => {
    (GetGlobalAA() as any).__hs_measurement_utils_count = 0;
    consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleDebugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.mocked(appConfig.get).mockClear();
  });

  afterEach(() => {
    consoleInfoSpy.mockRestore();
    consoleErrorSpy.mockRestore();
    consoleDebugSpy.mockRestore();
  });

  function createUtils(): MeasurementUtils {
    return new MeasurementUtils();
  }

  const baseTextParams = {
    text: 'Hello',
    wrap: false,
    maxLines: 0,
    numLines: 0,
    size: [800, 200],
    lineSpacing: 12,
    monospacedDigits: false,
  };

  describe('getTextSize', () => {
    it('returns width and height for a resolved font key', () => {
      const utils = createUtils();
      const size = utils.getTextSize({
        ...baseTextParams,
        fontKey: 'Medium,36',
        fontStyleKey: '',
      });
      expect(size).toEqual(
        expect.objectContaining({
          width: expect.any(Number),
          height: expect.any(Number),
        }),
      );
      expect(Number.isFinite(size.width)).toBe(true);
      expect(Number.isFinite(size.height)).toBe(true);
    });

    it('returns zero size when font cannot be resolved', () => {
      const utils = createUtils();
      vi.spyOn(FontManager.prototype, 'getFontWithKey').mockReturnValue(undefined);
      try {
        const size = utils.getTextSize({
          ...baseTextParams,
          fontKey: '__missing_font_key__',
          fontStyleKey: '',
        });
        expect(size).toEqual({ width: 0, height: 0 });
      } finally {
        vi.mocked(FontManager.prototype.getFontWithKey).mockRestore();
      }
    });

    it('resolves font from style key when fontKey is empty', () => {
      const utils = createUtils();
      utils.getTextSize({
        ...baseTextParams,
        fontKey: '',
        fontStyleKey: 'rig.measurement.font',
      });
      expect(appConfig.get).toHaveBeenCalledWith('rig.measurement.font');
    });
  });

  describe('getSimpleTextSize', () => {
    it('measures with explicit fontUri and fontSize', () => {
      const utils = createUtils();
      const size = utils.getSimpleTextSize({
        text: 'Hi',
        fontUri: 'font:System',
        fontSize: 24,
        size: [400, 100],
      });
      expect(size).toEqual(
        expect.objectContaining({
          width: expect.any(Number),
          height: expect.any(Number),
        }),
      );
    });

    it('resolves font from fontKey when fontUri is empty', () => {
      const utils = createUtils();
      const size = utils.getSimpleTextSize({
        text: 'Key',
        fontUri: '',
        fontSize: 0,
        fontKey: 'Medium,36',
        size: [300, 80],
      });
      expect(Number.isFinite(size.width)).toBe(true);
      expect(Number.isFinite(size.height)).toBe(true);
    });

    it('resolves font from style key when fontUri and fontKey are empty', () => {
      const utils = createUtils();
      utils.getSimpleTextSize({
        text: 'Styled',
        fontUri: '',
        fontSize: 0,
        fontKey: '',
        fontStyleKey: 'rig.measurement.font',
        size: [300, 80],
      });
      expect(appConfig.get).toHaveBeenCalledWith('rig.measurement.font');
    });

    it('returns zero size when no font uri can be resolved', () => {
      const utils = createUtils();
      vi.spyOn(FontManager.prototype, 'getFontWithKey').mockReturnValue(undefined);
      try {
        const size = utils.getSimpleTextSize({
          text: 'X',
          fontUri: '',
          fontSize: 0,
          fontKey: '__none__',
          size: [100, 50],
        });
        expect(size).toEqual({ width: 0, height: 0 });
      } finally {
        vi.mocked(FontManager.prototype.getFontWithKey).mockRestore();
      }
    });

    it('applies optional color and origins to cache key and measures', () => {
      const utils = createUtils();
      const size = utils.getSimpleTextSize({
        text: 'Origin',
        fontUri: 'font:System',
        fontSize: 20,
        color: '#112233',
        horizOrigin: SGSimpleLabelHorizOrigin.Center,
        vertOrigin: SGSimpleLabelVertOrigin.Center,
        size: [200, 60],
      });
      expect(Number.isFinite(size.width)).toBe(true);
      expect(Number.isFinite(size.height)).toBe(true);
    });
  });

  describe('getTextSizeBySimpleLabelRenderer', () => {
    it('returns zero size when renderer has no fontUri', () => {
      const utils = createUtils();
      const renderer = { fontUri: '' } as ISGNSimpleLabel;
      expect(utils.getTextSizeBySimpleLabelRenderer(renderer)).toEqual({ width: 0, height: 0 });
    });

    it('measures using renderer fields when fontUri is set', () => {
      const utils = createUtils();
      const renderer = {
        fontUri: 'font:System',
        fontSize: 22,
        horizOrigin: SGSimpleLabelHorizOrigin.Left,
        vertOrigin: SGSimpleLabelVertOrigin.Top,
        text: 'Renderer text',
        color: '#ffffff',
        width: 180,
        height: 40,
      } as ISGNSimpleLabel;
      const size = utils.getTextSizeBySimpleLabelRenderer(renderer);
      expect(size).toEqual(
        expect.objectContaining({
          width: expect.any(Number),
          height: expect.any(Number),
        }),
      );
    });
  });

  describe('getTextSizeByRenderer', () => {
    it('returns zero size for Label renderer without font', () => {
      const utils = createUtils();
      const renderer = {
        subtype: () => 'Label',
        font: undefined,
      } as any;
      expect(utils.getTextSizeByRenderer(renderer)).toEqual({ width: 0, height: 0 });
    });

    it('delegates to SimpleLabel path when subtype is SimpleLabel', () => {
      const utils = createUtils();
      const renderer = {
        subtype: () => 'SimpleLabel',
        fontUri: 'font:System',
        fontSize: 18,
        horizOrigin: SGSimpleLabelHorizOrigin.Left,
        vertOrigin: SGSimpleLabelVertOrigin.Top,
        text: 'Simple via renderer',
        color: '#000000',
        width: 120,
        height: 30,
      } as any;
      const size = utils.getTextSizeByRenderer(renderer);
      expect(size).toEqual(
        expect.objectContaining({
          width: expect.any(Number),
          height: expect.any(Number),
        }),
      );
    });
  });
});
