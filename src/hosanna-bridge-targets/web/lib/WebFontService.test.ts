// CRITICAL: Mock platform modules before any other imports
import { vi, describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest';

// Mock platform modules
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

// Mock normalizePkgUri
vi.mock('@hs-src/hosanna-ui/lib/image-utils', () => ({
  normalizePkgUri: vi.fn((uri: string) => uri.replace('pkg:/', '')),
}));

import {
  onFontLoad,
  removeFontLoadListener,
  isFontRegistered,
  isFontFailed,
  SystemDefaultRegularFontUri,
  SystemDefaultBoldFontUri,
  SystemDefaultRegularFontName,
  SystemDefaultBoldFontName,
  registerFont,
  __test__
} from './WebFontService';

describe('WebFontService - Core Logic Tests', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    // Reset global state between tests
    __test__.registeredFonts.clear();
    __test__.failedFonts.clear();
    __test__.fontLoadCallbacks.length = 0;
  });

  describe('constants', () => {
    it('should export correct system default font URIs', () => {
      expect(SystemDefaultRegularFontUri).toBe('pkg:/assets/fonts-web/NotoSans_Condensed-Regular.ttf');
      expect(SystemDefaultBoldFontUri).toBe('pkg:/assets/fonts-web/NotoSans_Condensed-Bold.ttf');
      expect(SystemDefaultRegularFontName).toBe(SystemDefaultRegularFontUri);
      expect(SystemDefaultBoldFontName).toBe(SystemDefaultBoldFontUri);
    });
  });

  it('loads SDK system-font assets while preserving logical font identity and notifications', async () => {
    const sources: string[] = [];
    const families: string[] = [];
    const add = vi.fn();
    vi.stubGlobal('document', { fonts: { add } });
    vi.stubGlobal('FontFace', class {
      constructor(family: string, source: string) { families.push(family); sources.push(source); }
      load() { return Promise.resolve(this); }
    });
    const loaded = vi.fn();
    onFontLoad(loaded);

    await registerFont(SystemDefaultRegularFontUri, SystemDefaultRegularFontUri);
    await registerFont(SystemDefaultBoldFontUri, SystemDefaultBoldFontUri);
    await registerFont('pkg:/assets/fonts/custom.ttf', 'pkg:/assets/fonts/custom.ttf');

    expect(sources[0]).toContain('/web/assets/fonts/NotoSans_Condensed-Regular.ttf');
    expect(sources[1]).toContain('/web/assets/fonts/NotoSans_Condensed-Bold.ttf');
    expect(sources[2]).toBe('url(assets/fonts/custom.ttf)');
    expect(families[0]).toBe('assets/fonts-web/NotoSans_Condensed-Regular.ttf');
    expect(families[1]).toBe('assets/fonts-web/NotoSans_Condensed-Bold.ttf');
    expect(loaded).toHaveBeenCalledWith('assets/fonts-web/NotoSans_Condensed-Regular.ttf', true);
    expect(loaded).toHaveBeenCalledWith('assets/fonts-web/NotoSans_Condensed-Bold.ttf', true);
    expect(isFontRegistered(SystemDefaultRegularFontUri)).toBe(true);
    expect(isFontRegistered(SystemDefaultBoldFontUri)).toBe(true);
    expect(add).toHaveBeenCalledTimes(3);
  });

  describe('font status checking', () => {
    it('should return false for non-existent fonts', () => {
      expect(isFontRegistered('non-existent.ttf')).toBe(false);
      expect(isFontFailed('non-existent.ttf')).toBe(false);
    });

    it('should return true for registered fonts', () => {
      __test__.registeredFonts.add('test-font.ttf');
      expect(isFontRegistered('test-font.ttf')).toBe(true);
      expect(isFontFailed('test-font.ttf')).toBe(false);
    });

    it('should return true for failed fonts', () => {
      __test__.failedFonts.add('failed-font.ttf');
      expect(isFontRegistered('failed-font.ttf')).toBe(false);
      expect(isFontFailed('failed-font.ttf')).toBe(true);
    });
  });

  describe('font load callbacks', () => {
    it('should add and remove font load callbacks', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      onFontLoad(callback1);
      onFontLoad(callback2);

      expect(__test__.fontLoadCallbacks).toHaveLength(2);
      expect(__test__.fontLoadCallbacks).toContain(callback1);
      expect(__test__.fontLoadCallbacks).toContain(callback2);

      removeFontLoadListener(callback1);
      expect(__test__.fontLoadCallbacks).toHaveLength(1);
      expect(__test__.fontLoadCallbacks).toContain(callback2);

      removeFontLoadListener(callback2);
      expect(__test__.fontLoadCallbacks).toHaveLength(0);
    });

    it('should handle removing non-existent callback gracefully', () => {
      const callback = vi.fn();

      expect(() => removeFontLoadListener(callback)).not.toThrow();
      expect(__test__.fontLoadCallbacks).not.toContain(callback);
    });

    it('should call multiple callbacks when font events occur', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      onFontLoad(callback1);
      onFontLoad(callback2);

      // Simulate successful font registration callback
      __test__.fontLoadCallbacks.forEach(callback => callback('success.ttf', true));

      expect(callback1).toHaveBeenCalledWith('success.ttf', true);
      expect(callback2).toHaveBeenCalledWith('success.ttf', true);
    });

    it('should call callbacks with correct parameters for success and failure', () => {
      const callback = vi.fn();

      onFontLoad(callback);

      // Simulate success callback
      __test__.fontLoadCallbacks.forEach(cb => cb('success.ttf', true));
      expect(callback).toHaveBeenCalledWith('success.ttf', true);

      // Simulate failure callback
      __test__.fontLoadCallbacks.forEach(cb => cb('failure.ttf', false));
      expect(callback).toHaveBeenCalledWith('failure.ttf', false);
    });
  });

  describe('font state management', () => {
    it('should properly manage registered fonts set', () => {
      expect(__test__.registeredFonts.size).toBe(0);

      __test__.registeredFonts.add('font1.ttf');
      __test__.registeredFonts.add('font2.ttf');

      expect(__test__.registeredFonts.size).toBe(2);
      expect(__test__.registeredFonts.has('font1.ttf')).toBe(true);
      expect(__test__.registeredFonts.has('font2.ttf')).toBe(true);
      expect(__test__.registeredFonts.has('non-existent.ttf')).toBe(false);
    });

    it('should properly manage failed fonts set', () => {
      expect(__test__.failedFonts.size).toBe(0);

      __test__.failedFonts.add('failed1.ttf');
      __test__.failedFonts.add('failed2.ttf');

      expect(__test__.failedFonts.size).toBe(2);
      expect(__test__.failedFonts.has('failed1.ttf')).toBe(true);
      expect(__test__.failedFonts.has('failed2.ttf')).toBe(true);
      expect(__test__.failedFonts.has('working.ttf')).toBe(false);
    });

    it('should maintain separate state for registered and failed fonts', () => {
      __test__.registeredFonts.add('working.ttf');
      __test__.failedFonts.add('broken.ttf');

      expect(isFontRegistered('working.ttf')).toBe(true);
      expect(isFontFailed('working.ttf')).toBe(false);
      expect(isFontRegistered('broken.ttf')).toBe(false);
      expect(isFontFailed('broken.ttf')).toBe(true);
    });
  });

  describe('callback management edge cases', () => {
    it('should handle empty callback list', () => {
      expect(__test__.fontLoadCallbacks).toHaveLength(0);

      // Should not throw when calling callbacks on empty list
      expect(() => {
        __test__.fontLoadCallbacks.forEach(callback => callback('test.ttf', true));
      }).not.toThrow();
    });

    it('should handle callback removal during iteration', () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      const callback3 = vi.fn();

      onFontLoad(callback1);
      onFontLoad(callback2);
      onFontLoad(callback3);

      expect(__test__.fontLoadCallbacks).toHaveLength(3);

      // Remove callback2 during iteration (simulate callback removing itself)
      __test__.fontLoadCallbacks.forEach((callback, index) => {
        if (callback === callback2) {
          __test__.fontLoadCallbacks.splice(index, 1);
        }
      });

      expect(__test__.fontLoadCallbacks).toHaveLength(2);
      expect(__test__.fontLoadCallbacks).toContain(callback1);
      expect(__test__.fontLoadCallbacks).toContain(callback3);
    });

    it('should handle duplicate callback registration', () => {
      const callback = vi.fn();

      onFontLoad(callback);
      onFontLoad(callback); // Register same callback twice

      expect(__test__.fontLoadCallbacks).toHaveLength(2);
      expect(__test__.fontLoadCallbacks.filter(cb => cb === callback)).toHaveLength(2);

      // Removing once should leave one
      removeFontLoadListener(callback);
      expect(__test__.fontLoadCallbacks).toHaveLength(1);

      // Removing again should remove the last one
      removeFontLoadListener(callback);
      expect(__test__.fontLoadCallbacks).toHaveLength(0);
    });
  });

  describe('integration scenarios', () => {
    it('should handle complex font loading workflow simulation', () => {
      const callback = vi.fn();

      onFontLoad(callback);

      // Simulate successful font registration
      __test__.registeredFonts.add('success.ttf');
      __test__.fontLoadCallbacks.forEach(cb => cb('success.ttf', true));

      expect(isFontRegistered('success.ttf')).toBe(true);
      expect(callback).toHaveBeenCalledWith('success.ttf', true);

      // Simulate failed font registration
      __test__.failedFonts.add('failure.ttf');
      __test__.fontLoadCallbacks.forEach(cb => cb('failure.ttf', false));

      expect(isFontFailed('failure.ttf')).toBe(true);
      expect(callback).toHaveBeenCalledWith('failure.ttf', false);
    });

    it('should maintain state consistency across operations', () => {
      // Start with clean state
      expect(__test__.registeredFonts.size).toBe(0);
      expect(__test__.failedFonts.size).toBe(0);
      expect(__test__.fontLoadCallbacks.length).toBe(0);

      // Add some fonts to different states
      __test__.registeredFonts.add('registered1.ttf');
      __test__.registeredFonts.add('registered2.ttf');
      __test__.failedFonts.add('failed1.ttf');
      __test__.failedFonts.add('failed2.ttf');

      // Add callbacks
      const callback1 = vi.fn();
      const callback2 = vi.fn();
      onFontLoad(callback1);
      onFontLoad(callback2);

      // Verify all state is consistent
      expect(__test__.registeredFonts.size).toBe(2);
      expect(__test__.failedFonts.size).toBe(2);
      expect(__test__.fontLoadCallbacks.length).toBe(2);

      // Simulate callbacks
      __test__.fontLoadCallbacks.forEach(cb => cb('new-font.ttf', true));
      expect(callback1).toHaveBeenCalledWith('new-font.ttf', true);
      expect(callback2).toHaveBeenCalledWith('new-font.ttf', true);

      // Clean up
      removeFontLoadListener(callback1);
      removeFontLoadListener(callback2);
      expect(__test__.fontLoadCallbacks.length).toBe(0);
    });
  });
});
