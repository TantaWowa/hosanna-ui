/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ISGNFont, FontLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { FontManager } from './FontManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

describe('FontManager', () => {
  let fontManager: FontManager;
  let previousAppConfig: unknown;

  beforeAll(() => {
    prepareUITestEnv(
      {
        __hs_container: {
        },
      },
      {
        body: {
          appendChild: vi.fn(),
          removeChild: vi.fn(),
        },
      },
    );

    vi.mock('../../../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));

    global.FontFace = vi.fn().mockImplementation((family, source, descriptors) => ({
      family,
      source,
      descriptors,
      load: vi.fn().mockResolvedValue(this),
    }));

    // Mock document.fonts API to avoid font loading errors
    Object.defineProperty(document, 'fonts', {
      value: {
        add: vi.fn(),
        delete: vi.fn(),
        has: vi.fn().mockReturnValue(false),
        ready: Promise.resolve(),
      },
      writable: true,
    });

    vi.mock('./WebFontService', async () => {
      const originalModule = await vi.importActual<typeof import('../hosanna-bridge-targets/web/lib/WebFontService')>('./WebFontService');
      return {
        ...originalModule,
        isFontRegistered: vi.fn(),
        SystemDefaultRegularFontUri: 'default-uri',
      };
    });
  });

  beforeEach(() => {
    previousAppConfig = AppUtils.resolve('appConfig', false);
    fontManager = new FontManager();
  });

  afterEach(() => {
    AppUtils.register('appConfig', previousAppConfig);
  });

  it('should return undefined for an empty key', () => {
    const font = fontManager.getFontWithKey('');
    expect(font).toBeUndefined();
  });

  it('should return a cached font if it exists', () => {
    const mockFont: ISGNFont = { uri: 'mockUri', size: 12 } as ISGNFont;
    fontManager['cachedFonts']['mockFont,12'] = mockFont;
    const font = fontManager.getFontWithKey('mockFont,12');
    expect(font).toBe(mockFont);
  });

  it('keeps the newest font unique and refreshes older fonts for LRU eviction', () => {
    fontManager.setBounds({ maxEntries: 2 });
    const first = fontManager.getFontWithKey('first.ttf,12');
    const second = fontManager.getFontWithKey('second.ttf,12');
    expect(fontManager.getFontWithKey('second.ttf,12')).toBe(second);
    expect(fontManager.getFontWithKey('first.ttf,12')).toBe(first);
    fontManager.getFontWithKey('third.ttf,12');

    expect(fontManager.getFontWithKey('first.ttf,12')).toBe(first);
    expect(fontManager.getFontWithKey('second.ttf,12')).not.toBe(second);
    expect(fontManager.clear()).toBe(2);
  });

  it('replaces a theme alias without duplicating its position in the cache', () => {
    const get = vi.fn().mockReturnValue('first.ttf,12');
    AppUtils.register('appConfig', { get });
    fontManager.setBounds({ maxEntries: 3 });
    const first = fontManager.getFontWithKey('~theme.fonts.body');
    get.mockReturnValue('second.ttf,12');
    const second = fontManager.getFontWithKey('~theme.fonts.body');

    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(fontManager['cachedFonts']['~theme.fonts.body']).toBe(second);
    expect(fontManager.trim(2)).toBe(1);
    expect(fontManager['cachedFonts']['first.ttf,12']).toBeUndefined();
    expect(fontManager['cachedFonts']['second.ttf,12']).toBe(second);
    expect(fontManager.clear()).toBe(2);
  });

  it('should create and cache a new font if it does not exist', () => {
    const font = fontManager.getFontWithKey('assets/fonts/SomeFontFile.ttf,12');
    expect(font).toBeDefined();
    expect(fontManager['cachedFonts']['assets/fonts/SomeFontFile.ttf,12']).toBe(font);
  });

  it('should handle system fonts correctly', () => {
    const font = fontManager.getFontWithKey('Medium,12');
    expect(font).toBeDefined();
    expect(fontManager['cachedFonts']['Medium,12']).toBe(font);
  });

  it('should handle missing size by using default size', () => {
    const font = fontManager.getFontWithKey('Medium');
    expect(font).toBeDefined();
    expect(fontManager['cachedFonts']['Medium,-1']).toBe(font);
  });

  it('should resolve tilde theme font keys through app config', () => {
    AppUtils.register('appConfig', {
      get: vi.fn().mockReturnValue('assets/fonts/ThemeFont.ttf,16'),
    });

    const font = fontManager.getFontWithKey('~theme.fonts.text-bold-16');

    expect(font).toBeDefined();
    expect(font?.uri).toBe('assets/fonts/ThemeFont.ttf');
    expect(font?.size).toBe(16);
    expect(fontManager['cachedFonts']['~theme.fonts.text-bold-16']).toBe(font);
  });

  it('should resolve bare theme font keys through app config', () => {
    AppUtils.register('appConfig', {
      get: vi.fn().mockReturnValue('assets/fonts/ThemeFont.ttf,20'),
    });

    const font = fontManager.getFontWithKey('theme.fonts.text-regular-20');

    expect(font).toBeDefined();
    expect(font?.uri).toBe('assets/fonts/ThemeFont.ttf');
    expect(font?.size).toBe(20);
    expect(fontManager['cachedFonts']['theme.fonts.text-regular-20']).toBe(font);
  });

  it('should resolve and canonically cache object-valued theme fonts', () => {
    AppUtils.register('appConfig', {
      get: vi.fn().mockReturnValue({
        uri: 'cachefs:/hosanna-assets/theme/fonts/body.ttf',
        size: 24,
        delivery: 'bundled',
      }),
    });

    const font = fontManager.getFontWithKey('~theme.fonts.body');

    expect(font?.uri).toBe('cachefs:/hosanna-assets/theme/fonts/body.ttf');
    expect(font?.size).toBe(24);
    expect(fontManager['cachedFonts']['object:cachefs:/hosanna-assets/theme/fonts/body.ttf|24|bundled']).toBe(font);
    expect(fontManager.getFontWithKey('~theme.fonts.body')).toBe(font);
  });

  it.each(['theme.fonts.body', '~theme.fonts.body'])('should follow string font changes for %s', key => {
    const get = vi.fn().mockReturnValue('assets/fonts/Before.ttf,16');
    AppUtils.register('appConfig', { get });
    const before = fontManager.getFontWithKey(key);

    get.mockReturnValue('assets/fonts/After.ttf,24');
    const after = fontManager.getFontWithKey(key);

    expect(after?.uri).toBe('assets/fonts/After.ttf');
    expect(after?.size).toBe(24);
    expect(after).not.toBe(before);
    expect(fontManager.getFontWithKey(key)).toBe(after);
    expect(fontManager.getFontWithKey('assets/fonts/Before.ttf,16')).toBe(before);

    get.mockReturnValue('assets/fonts/Before.ttf,16');
    expect(fontManager.getFontWithKey(key)).toBe(before);
  });

  it.each(['theme.fonts.body', '~theme.fonts.body'])('should follow object font changes for %s', key => {
    const get = vi.fn().mockReturnValue({ uri: 'assets/fonts/Before.ttf', size: 16, delivery: 'bundled' });
    AppUtils.register('appConfig', { get });
    const before = fontManager.getFontWithKey(key);

    get.mockReturnValue({ uri: 'assets/fonts/After.ttf', size: 24, delivery: 'bundled' });
    const after = fontManager.getFontWithKey(key);

    expect(after?.uri).toBe('assets/fonts/After.ttf');
    expect(after?.size).toBe(24);
    expect(after).not.toBe(before);
    expect(fontManager.getFontWithKey(key)).toBe(after);

    get.mockReturnValue({ uri: 'assets/fonts/Before.ttf', size: 16, delivery: 'bundled' });
    expect(fontManager.getFontWithKey(key)).toBe(before);
  });

  it.each(['theme.fonts.body', '~theme.fonts.body'])('should not retain a removed or invalid theme font for %s', key => {
    const get = vi.fn().mockReturnValue('assets/fonts/Before.ttf,16');
    AppUtils.register('appConfig', { get });
    const before = fontManager.getFontWithKey(key);

    for (const value of [undefined, '', {}, { uri: 'assets/fonts/After.ttf', size: 0 }]) {
      get.mockReturnValue(value);
      expect(fontManager.getFontWithKey(key)).toBeUndefined();
    }
    expect(fontManager.getFontWithKey('assets/fonts/Before.ttf,16')).toBe(before);

    get.mockReturnValue('assets/fonts/After.ttf,24');
    expect(fontManager.getFontWithKey(key)?.uri).toBe('assets/fonts/After.ttf');
    expect(fontManager.getFontWithKey(key)?.size).toBe(24);
  });

  it.each(['theme.fonts.body', '~theme.fonts.body'])('should not retain a theme font when resolving %s fails', key => {
    const get = vi.fn().mockReturnValue('assets/fonts/Before.ttf,16');
    AppUtils.register('appConfig', { get });
    const before = fontManager.getFontWithKey(key);

    get.mockImplementation(() => { throw new Error('Configuration unavailable'); });
    expect(fontManager.getFontWithKey(key)).toBeUndefined();

    get.mockImplementation(() => 'assets/fonts/Before.ttf,16');
    expect(fontManager.getFontWithKey(key)).toBe(before);
  });

  describe('getFontStatus', () => {
    it('should return NotRegistered when webGetFontStatus is not set (non-web platform)', () => {
      // webGetFontStatus is undefined initially (async import not completed)
      const status = fontManager.getFontStatus('pkg:/assets/fonts/test.ttf');
      expect(status).toBe(FontLoadStatus.NotRegistered);
    });

    it('should delegate to webGetFontStatus when available', () => {
      const mockGetFontStatus = vi.fn().mockReturnValue(FontLoadStatus.Ready);
      (fontManager as any).webGetFontStatus = mockGetFontStatus;

      const status = fontManager.getFontStatus('pkg:/assets/fonts/test.ttf');

      expect(mockGetFontStatus).toHaveBeenCalledWith('pkg:/assets/fonts/test.ttf');
      expect(status).toBe(FontLoadStatus.Ready);
    });

    it('should return FailedToLoad when webGetFontStatus returns FailedToLoad', () => {
      const mockGetFontStatus = vi.fn().mockReturnValue(FontLoadStatus.FailedToLoad);
      (fontManager as any).webGetFontStatus = mockGetFontStatus;

      const status = fontManager.getFontStatus('pkg:/assets/fonts/broken.ttf');

      expect(status).toBe(FontLoadStatus.FailedToLoad);
    });
  });

  describe('onFontLoad / removeFontLoadListener', () => {
    it('should add callback to fontLoadCallbacks', () => {
      const callback = vi.fn();

      fontManager.onFontLoad(callback);

      expect((fontManager as any).fontLoadCallbacks).toContain(callback);
    });

    it('should remove callback from fontLoadCallbacks', () => {
      const callback = vi.fn();

      fontManager.onFontLoad(callback);
      fontManager.removeFontLoadListener(callback);

      expect((fontManager as any).fontLoadCallbacks).not.toContain(callback);
    });

    it('should not fail when removing non-existent callback', () => {
      const callback = vi.fn();

      // Should not throw
      expect(() => fontManager.removeFontLoadListener(callback)).not.toThrow();
    });
  });

  describe('Roku URI guard and cache invalidation', () => {
    afterEach(() => {
      (globalThis as any).__ROKU__ = false;
    });

    it('refuses remote http(s) URLs on Roku without poison-caching', () => {
      (globalThis as any).__ROKU__ = true;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      try {
        const font = fontManager.getFontWithKey('https://example.com/Tajawal-Regular.ttf,32');
        expect(font).toBeUndefined();
        expect(warn).toHaveBeenCalled();
        expect(Object.keys((fontManager as any).cachedFonts)).toHaveLength(0);
      } finally {
        warn.mockRestore();
      }
    });

    it('never instantiates roFileSystem on Roku render thread, refuses unavailable cachefs: URIs without poison-caching, and succeeds once ready', () => {
      (globalThis as any).__ROKU__ = true;
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const prevCreateObject = (globalThis as any).CreateObject;
      const createObjectSpy = vi.fn((type: string, subtype?: string) => {
        if (type === 'roFileSystem') {
          throw new Error('roFileSystem must not be created on the SceneGraph render thread');
        }
        return prevCreateObject(type, subtype);
      });
      (globalThis as any).CreateObject = createObjectSpy;

      try {
        const uri = 'cachefs:/demo-rtl-fonts/rtl/tajawal.ttf';
        fontManager.setLocalFontAvailable(uri, false);
        const missing = fontManager.getFontWithKey(`${uri},32`);
        expect(missing).toBeUndefined();
        expect(warn).toHaveBeenCalled();
        expect(Object.keys((fontManager as any).cachedFonts)).toHaveLength(0);

        fontManager.setLocalFontAvailable(uri, true);
        const ready = fontManager.getFontWithKey(`${uri},32`);
        expect(ready).toBeDefined();
        expect(ready?.uri).toBe(uri);
        expect(ready?.size).toBe(32);

        const direct = fontManager.getFontWithKey('cachefs:/custom-task/font.ttf,24');
        expect(direct).toBeDefined();
        expect(direct?.uri).toBe('cachefs:/custom-task/font.ttf');
        expect(direct?.size).toBe(24);
        expect(createObjectSpy).not.toHaveBeenCalledWith('roFileSystem');

        fontManager.setLocalFontAvailable(uri, false);
        expect((fontManager as any).cachedFonts[`${uri},32`]).toBeUndefined();
        expect(fontManager.getFontWithKey(`${uri},32`)).toBeUndefined();

        fontManager.clearLocalFontAvailability('cachefs:/demo-rtl-fonts');
        const restored = fontManager.getFontWithKey(`${uri},32`);
        expect(restored).toBeDefined();
        expect(restored?.uri).toBe(uri);
      } finally {
        (globalThis as any).CreateObject = prevCreateObject;
        warn.mockRestore();
      }
    });

    it('invalidates object-theme aliases by resolved key while preserving other sizes', () => {
      const uri = 'cachefs:/body.ttf';
      AppUtils.register('appConfig', { get: () => ({ uri, size: 24, delivery: 'bundled' }) });
      const themeKey = '~theme.fonts.body';
      const first = fontManager.getFontWithKey(themeKey);
      const otherSize = fontManager.getFontWithKey(`${uri},32`);
      expect(first).toBeDefined();
      expect(fontManager.invalidate(`${uri},24`)).toBe(3);
      expect(fontManager.getFontWithKey(themeKey)).not.toBe(first);
      expect(fontManager.getFontWithKey(`${uri},32`)).toBe(otherSize);
    });

    it('invalidates cached entries by theme key, URI, or full cache clear', () => {
      const get = vi.fn().mockReturnValue('pkg:/assets/fonts/Inter-Regular.ttf,24');
      AppUtils.register('appConfig', { get });

      const first = fontManager.getFontWithKey('~theme.fonts.body');
      const other = fontManager.getFontWithKey('pkg:/assets/fonts/Other.ttf,20');
      expect(first).toBeDefined();
      expect(other).toBeDefined();

      const evicted = fontManager.invalidate('theme.fonts.body');
      expect(evicted).toBeGreaterThanOrEqual(2);
      expect(fontManager.getFontWithKey('pkg:/assets/fonts/Other.ttf,20')).toBe(other);

      const recreated = fontManager.getFontWithKey('~theme.fonts.body');
      expect(recreated).toBeDefined();
      expect(recreated).not.toBe(first);

      const cleared = fontManager.invalidate();
      expect(cleared).toBeGreaterThanOrEqual(2);
      expect(Object.keys((fontManager as any).cachedFonts)).toHaveLength(0);
    });
  });
});
