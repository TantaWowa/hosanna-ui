import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoFontRegistry } from './WebRoFontRegistry';
import { WebRoFont } from './WebRoFont';

describe('WebRoFontRegistry', () => {
  let fontRegistry: WebRoFontRegistry;

  beforeEach(() => {
    fontRegistry = new WebRoFontRegistry();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Register', () => {
    it('should register a new font', () => {
      const result = fontRegistry.Register('path/to/font');
      expect(result).toBe(true);
      expect(fontRegistry.GetFamilies()).toContain('Arial');
    });
  });

  describe('Get', () => {
    it('should get a registered font', () => {
      fontRegistry.Register('path/to/font');
      const font = fontRegistry.Get('Arial', 40, false, false);
      expect(font).toBeInstanceOf(WebRoFont);
      expect(font?.family).toBe('Arial');
    });

    it('should create registered-family fonts at the requested size', () => {
      const font = fontRegistry.Get('Arial', 22, false, false);

      expect(font).toBeInstanceOf(WebRoFont);
      expect(font?.toFontString()).toContain('22px');
    });

    it('should return undefined for unregistered font family', () => {
      const font = fontRegistry.Get('NonExistentFamily', 40, false, false);
      expect(font).toBeUndefined();
    });
  });

  describe('GetDefaultFont', () => {
    it('should get the default font', () => {
      const defaultFont = fontRegistry.GetDefaultFont();
      expect(defaultFont).toBeInstanceOf(WebRoFont);
      expect(defaultFont?.['family']).toBe('Arial');
    });

    it('should get the default font at the requested size', () => {
      const defaultFont = fontRegistry.GetDefaultFont(18, false, false);

      expect(defaultFont?.toFontString()).toContain('18px');
    });
  });

  describe('GetDefaultFontSize', () => {
    it('should return the default font size', () => {
      const defaultFontSize = fontRegistry.GetDefaultFontSize();
      expect(defaultFontSize).toBe(40);
    });
  });

  describe('GetFamilies', () => {
    it('should return the list of registered font families', () => {
      fontRegistry.Register('path/to/font');
      const families = fontRegistry.GetFamilies();
      expect(families).toContain('Arial');
    });
  });
});
