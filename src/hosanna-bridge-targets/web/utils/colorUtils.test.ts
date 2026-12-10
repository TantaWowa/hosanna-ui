import { describe, it, expect } from 'vitest';
import { parseColorToRGBA, RGBAColorToHex, multiplyRGBAColors } from './colorUtils';

describe('colorUtils', () => {
  describe('parseColorToRGBA', () => {
    it('should parse a valid hex color without alpha', () => {
      const result = parseColorToRGBA('#FF5733');
      expect(result).toEqual({ red: 255, green: 87, blue: 51, alpha: 1 });
    });

    it('should parse a valid hex color with alpha', () => {
      const result = parseColorToRGBA('#FF573380');
      expect(result!.red).toBeCloseTo(255);
      expect(result!.green).toBeCloseTo(87);
      expect(result!.blue).toBeCloseTo(51);
      expect(result!.alpha).toBeCloseTo(0.50);
    });

    it('should return null for an invalid color string', () => {
      const result = parseColorToRGBA('invalid');
      expect(result).toBeNull();
    });
  });

  describe('RGBAColorToHex', () => {
    it('should convert an RGBA color to a hex string', () => {
      const color = { red: 255, green: 87, blue: 51, alpha: 0.5 };
      const result = RGBAColorToHex(color);
      expect(result).toBe('#ff573380');
    });
  });

  describe('multiplyRGBAColors', () => {
    it('should multiply two RGBA colors component-wise', () => {
      const color1 = { red: 255, green: 100, blue: 50, alpha: 0.5 };
      const color2 = { red: 100, green: 150, blue: 200, alpha: 0.8 };
      const result = multiplyRGBAColors(color1, color2);
      expect(result).toEqual({ red: 100, green: 59, blue: 39, alpha: 0.4 });
    });
  });
});
