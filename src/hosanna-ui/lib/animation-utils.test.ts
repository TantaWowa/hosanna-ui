/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import {
  getDelta,
  interpolate,
  interpolateRectangle,
  interpolatePoint,
  interpolateNumber,
  interpolateString,
  interpolateAA,
  interpolateColors,
  interpolateHexColors,
  toColorNumber,
  isHexColor,
} from './animation-utils';

beforeEach(() => {
  (global as any).confirm = vi.fn().mockReturnValue(true);
});

describe('animation-utils', () => {
  describe('getDelta', () => {
    it('calculates absolute delta for numbers', () => {
      expect(getDelta(5, 10)).toBe(5);
      expect(getDelta(10, 5)).toBe(5);
      expect(getDelta(-2, 3)).toBe(5);
    });

    it('calculates delta for arrays using sum of first two elements', () => {
      // (1+2) vs (3+4) => |3 - 7| = 4
      expect(getDelta([1, 2, 99], [3, 4, 0])).toBe(4);
    });

    it('returns 0 for non-number and non-array types', () => {
      expect(getDelta('a' as any, 'b' as any)).toBe(0);
      expect(getDelta({} as any, {} as any)).toBe(0);
      expect(getDelta(undefined as any, undefined as any)).toBe(0);
    });

    it('returns 0 for arrays with insufficient length', () => {
      expect(getDelta([1], [2])).toBe(0);
      expect(getDelta([1, 2], [3])).toBe(0);
    });
  });

  describe('interpolate', () => {
    it('interpolates numbers', () => {
      expect(interpolate(0, 10, 0)).toBe(0);
      expect(interpolate(0, 10, 0.3)).toBeCloseTo(3);
      expect(interpolate(0, 10, 1)).toBe(10);
    });

    it('interpolates points (2-length arrays)', () => {
      expect(interpolate([0, 0], [10, 20], 0.5)).toEqual([5, 10]);
    });

    it('interpolates objects via interpolateAA (picks a/b based on fraction)', () => {
      const a = { x: 1 };
      const b = { x: 2 };
      expect(interpolate(a, b, 0.4)).toBe(a);
      expect(interpolate(a, b, 0.6)).toBe(b);
    });

    it('interpolates strings (non-hex) by picking a/b', () => {
      expect(interpolate('left', 'right', 0.4)).toBe('left');
      expect(interpolate('left', 'right', 0.6)).toBe('right');
    });

    it('interpolates hex color strings correctly', () => {
      expect(interpolate('#ff0000', '#00ff00', 0)).toBe('#ff0000');
      expect(interpolate('#ff0000', '#00ff00', 1)).toBe('#00ff00');
      expect(interpolate('#000000', '#ffffff', 0.25)).toBe('#404040');
      expect(interpolate('#ff0000', '#00ff00', 0.5)).toBe('#808000');
    });

    it('returns numeric colors when either endpoint is numeric', () => {
      const numericResult = interpolate(0xff0000, '#00ff00', 0.5);
      expect(typeof numericResult).toBe('number');
      const stringResult = interpolate('#ff0000', '#00ff00', 0.5);
      expect(numericResult).toBe(parseInt((stringResult as string).replace('#', ''), 16));
    });

    it('returns numeric colors for Roku AARRGGBB inputs', () => {
      const numericResult = interpolate(-367186433, '#999999', 0.25);
      expect(typeof numericResult).toBe('number');
      const startHex = `#${toColorNumber(-367186433)!.toString(16).padStart(6, '0')}`;
      const stringResult = interpolate(startHex, '#999999', 0.25);
      expect(numericResult).toBe(parseInt((stringResult as string).replace('#', ''), 16));
    });

    it('returns null for unsupported types (e.g., boolean)', () => {
      expect(interpolate(true as any, false as any, 0.5)).toBeNull();
    });

    describe('context-aware interpolation', () => {
      it('forces number interpolation when isColorProperty is false', () => {
        // Even negative numbers should be treated as regular numbers when context specifies non-color
        const result1 = interpolate(-100, 100, 0.5, { isColorProperty: false });
        expect(result1).toBe(0);

        const result2 = interpolate(-50, -25, 0.5, { isColorProperty: false });
        expect(result2).toBe(-37.5);

        const result3 = interpolate(0, -360, 0.5, { isColorProperty: false });
        expect(result3).toBe(-180);
      });

      it('allows color interpolation when isColorProperty is true', () => {
        // Explicitly enable color interpolation
        const result = interpolate(-100, 100, 0.5, { isColorProperty: true });
        expect(typeof result).toBe('number'); // Should be a color number
        expect(result).not.toBe(0); // Should not be regular number interpolation
      });

      it('falls back to automatic detection when context is undefined', () => {
        // Without context, negative numbers are treated as colors
        const result = interpolate(-100, 100, 0.5);
        expect(typeof result).toBe('number');
        expect(result).not.toBe(0); // Should not be regular number interpolation
      });

      it('handles positive numbers with explicit context', () => {
        const result1 = interpolate(100, 200, 0.5, { isColorProperty: false });
        expect(result1).toBe(150);

        const result2 = interpolate(0, 360, 0.25, { isColorProperty: false });
        expect(result2).toBe(90);
      });

      it('handles decimal numbers with explicit context', () => {
        const result1 = interpolate(10.5, 20.5, 0.5, { isColorProperty: false });
        expect(result1).toBeCloseTo(15.5);

        const result2 = interpolate(1.23, 4.56, 0.25, { isColorProperty: false });
        expect(result2).toBeCloseTo(2.0625);
      });
    });
  });

  describe('interpolateRectangle', () => {
    it('interpolates between rectangles', () => {
      const a = [0, 0, 100, 200];
      const b = [10, 20, 110, 210];
      expect(interpolateRectangle(a, b, 0.5)).toEqual([5, 10, 105, 205]);
    });

    it('returns zeros for invalid rectangle inputs', () => {
      // wrong length cases
      expect(interpolateRectangle([0, 0, 0] as any, [1, 1, 1] as any, 0.5)).toEqual([0, 0, 0, 0]);
    });
  });

  describe('interpolatePoint', () => {
    it('interpolates between points', () => {
      expect(interpolatePoint([0, 0], [10, 20], 0.25)).toEqual([2.5, 5]);
    });

    it('returns zeros for invalid point inputs', () => {
      expect(interpolatePoint([0] as any, [1] as any, 0.5)).toEqual([0, 0]);
    });
  });

  describe('interpolateNumber', () => {
    it('linearly interpolates numbers', () => {
      expect(interpolateNumber(0, 100, 0.2)).toBe(20);
    });

    it('returns 0 if a or b is undefined', () => {
      expect(interpolateNumber(undefined as any, 100 as any, 0.5)).toBe(0);
      expect(interpolateNumber(0 as any, undefined as any, 0.5)).toBe(0);
    });
  });

  describe('interpolateString', () => {
    it('returns empty string when either value is not a string', () => {
      expect(interpolateString('a', 123 as any, 0.5)).toBe('');
      expect(interpolateString(123 as any, 'b', 0.5)).toBe('');
    });

    it('picks a or b for non-hex strings', () => {
      expect(interpolateString('foo', 'bar', 0.4)).toBe('foo');
      expect(interpolateString('foo', 'bar', 0.6)).toBe('bar');
    });
  });

  describe('interpolateAA', () => {
    it('returns a for fraction <= 0.5 and b for > 0.5', () => {
      const a = { a: 1 };
      const b = { a: 2 };
      expect(interpolateAA(a, b, 0.5)).toBe(a);
      expect(interpolateAA(a, b, 0.51)).toBe(b);
    });
  });

  describe('interpolateHexColors', () => {
    it('interpolates numeric colors and returns hex string', () => {
      expect(interpolateHexColors('#000000', '#ffffff', 0)).toBe('#000000');
      expect(interpolateHexColors('#000000', '#ffffff', 1)).toBe('#ffffff');
      expect(interpolateHexColors('#000000', '#ffffff', 0.25)).toBe('#404040');
    });
  });

  describe('interpolateColors', () => {


    it('returns properly formatted hex strings without scientific notation', () => {
      // Problematic cases you logged that output scientific notation
      const problematicCases = [
        // These were logged as:
        // "interpolateColors 255 10066329 0.768 .454085e+07"
        { c1: 255, c2: 10066329, p: 0.768 },

        // "interpolateColors 16723229 10066329 0.768 .840998e+07"
        { c1: 16723229, c2: 10066329, p: 0.768 },

        // same pair with different p values
        { c1: 255, c2: 10066329, p: 0.8 },
        { c1: 16723229, c2: 10066329, p: 0.8 },

        { c1: 255, c2: 10066329, p: 0.832 },
        { c1: 16723229, c2: 10066329, p: 0.832 },

        { c1: 255, c2: 10066329, p: 0.864 },
        { c1: 16723229, c2: 10066329, p: 0.864 },

        { c1: 255, c2: 10066329, p: 0.896 },
        { c1: 16723229, c2: 10066329, p: 0.896 },

        { c1: 255, c2: 10066329, p: 0.928 },
        { c1: 16723229, c2: 10066329, p: 0.928 },

        { c1: 255, c2: 10066329, p: 0.96 },
        { c1: 16723229, c2: 10066329, p: 0.96 },

        { c1: 255, c2: 10066329, p: 0.992 },
        { c1: 16723229, c2: 10066329, p: 0.992 },

        { c1: 255, c2: 10066329, p: 1 },
        { c1: 16723229, c2: 10066329, p: 1 },

        { c1: 0, c2: 16711680, p: 0.032 },
        { c1: 16751001, c2: 16711680, p: 0.032 },

        { c1: 0, c2: 16711680, p: 0.064 },
        { c1: 16751001, c2: 16711680, p: 0.064 },

        { c1: 0, c2: 16711680, p: 0.096 },
        { c1: 16751001, c2: 16711680, p: 0.096 },

        { c1: 0, c2: 16711680, p: 0.128 },
        { c1: 16751001, c2: 16711680, p: 0.128 },

        { c1: 0, c2: 16711680, p: 0.16 },
        { c1: 16751001, c2: 16711680, p: 0.16 },

        { c1: 0, c2: 16711680, p: 0.192 },
        { c1: 16751001, c2: 16711680, p: 0.192 },

        { c1: 0, c2: 16711680, p: 0.224 },
        { c1: 16751001, c2: 16711680, p: 0.224 },

        { c1: 0, c2: 16711680, p: 0.256 },
        { c1: 16751001, c2: 16711680, p: 0.256 },

        { c1: 0, c2: 16711680, p: 0.288 },
        { c1: 16751001, c2: 16711680, p: 0.288 },

        { c1: 0, c2: 16711680, p: 0.32 },
        { c1: 16751001, c2: 16711680, p: 0.32 },

        { c1: -367186433, c2: -65536, p: 1 },
        { c1: 16723229, c2: 10066329, p: 1 },

      ];

      for (const { c1, c2, p } of problematicCases) {
        const result = interpolateColors(c1, c2, p);

        // Must be #RRGGBB
        expect(result).toMatch(/^#[0-9a-f]{6}$/);

        // Must NOT contain scientific notation like e+07 or e-03
        expect(result).not.toMatch(/e\+|e-|E\+|E-|\.\d+e/);
      }
    });

    it('handles edge cases with interpolation fractions 0 and 1', () => {
      // When p=0, should return first color
      expect(interpolateColors(0xff0000, 0x00ff00, 0)).toBe('#ff0000');
      // When p=1, should return second color
      expect(interpolateColors(0xff0000, 0x00ff00, 1)).toBe('#00ff00');
    });

    it('correctly interpolates between black and white', () => {
      // Black to white at 50%
      expect(interpolateColors(0x000000, 0xffffff, 0.5)).toBe('#808080');
      // Black to white at 25%
      expect(interpolateColors(0x000000, 0xffffff, 0.25)).toBe('#404040');
    });

    it('handles primary color transitions', () => {
      // Red to blue at 50%
      expect(interpolateColors(0xff0000, 0x0000ff, 0.5)).toBe('#800080');
      // Green to blue at 33%
      expect(interpolateColors(0x00ff00, 0x0000ff, 0.33)).toBe('#00ab54');
    });

    it('ensures all results are valid 6-digit hex colors', () => {
      const testCases = [
        { color1: 0xff0000, color2: 0x00ff00, p: 0.5 }, // Red to green
        { color1: 0x0000ff, color2: 0xffff00, p: 0.25 }, // Blue to yellow
        { color1: 0xff00ff, color2: 0x00ffff, p: 0.75 }, // Magenta to cyan
        { color1: 0x800000, color2: 0x008000, p: 0.6 }, // Dark red to dark green
        { color1: 0x000080, color2: 0x800080, p: 0.4 }, // Dark blue to purple
      ];

      testCases.forEach(({ color1, color2, p }) => {
        const result = interpolateColors(color1, color2, p);
        expect(result).toMatch(/^#[0-9a-f]{6}$/);
        expect(result.length).toBe(7); // # + 6 hex digits
      });
    });

    it('never produces scientific notation even with large intermediate values', () => {
      // Test cases that might produce large intermediate results
      const largeColorCases = [
        { color1: 0xffffff, color2: 0x000000, p: 0.999 },
        { color1: 0xff0000, color2: 0x00ff00, p: 0.001 },
        { color1: 0x123456, color2: 0xabcdef, p: 0.5 },
      ];

      largeColorCases.forEach(({ color1, color2, p }) => {
        const result = interpolateColors(color1, color2, p);
        expect(result).not.toMatch(/e\+/);
        expect(result).toMatch(/^#[0-9a-f]{6}$/);
      });
    });

    it('correctly interpolates from red to gray without producing green', () => {
      // Red (#FF0000) to Gray (#696969) should go red -> pinkish -> gray
      // Should NEVER produce green colors in between
      const red = 0xff0000; // RGB(255, 0, 0)
      const gray = 0x696969; // RGB(105, 105, 105)

      // Test various interpolation points
      const testPoints = [0.0, 0.25, 0.5, 0.75, 1.0];

      testPoints.forEach((p) => {
        const result = interpolateColors(red, gray, p);
        expect(result).toMatch(/^#[0-9a-f]{6}$/);

        // Parse the result to check RGB components
        const resultNum = parseInt(result.replace('#', ''), 16);
        const r = (resultNum >> 16) & 0xff;
        const g = (resultNum >> 8) & 0xff;
        const b = resultNum & 0xff;

        // When interpolating red to gray:
        // - Red component should decrease from 255 to 105
        // - Green component should increase from 0 to 105
        // - Blue component should increase from 0 to 105
        // - Green should NEVER exceed red (which would make it greenish)
        // - At p=0, should be pure red: RGB(255, 0, 0)
        // - At p=1, should be gray: RGB(105, 105, 105)
        // - At p=0.5, should be approximately RGB(180, 52, 52) - pinkish

        if (p === 0) {
          expect(r).toBe(255);
          expect(g).toBe(0);
          expect(b).toBe(0);
        } else if (p === 1) {
          expect(r).toBe(105);
          expect(g).toBe(105);
          expect(b).toBe(105);
        } else {
          // At intermediate points, red should always be >= green
          // (otherwise we'd see greenish colors, which is wrong)
          expect(r).toBeGreaterThanOrEqual(g);
          // Red should decrease as p increases
          expect(r).toBeLessThanOrEqual(255);
          expect(r).toBeGreaterThanOrEqual(105);
          // Green should increase as p increases
          expect(g).toBeGreaterThanOrEqual(0);
          expect(g).toBeLessThanOrEqual(105);
        }
      });
    });

    it('correctly interpolates from gray to red via hex strings', () => {
      // Test the full path through interpolateHexColors
      const result1 = interpolateHexColors('#696969', '#FF0000', 0);
      expect(result1).toBe('#696969'); // Should start at gray

      const result2 = interpolateHexColors('#696969', '#FF0000', 1);
      expect(result2).toBe('#ff0000'); // Should end at red

      const resultMid = interpolateHexColors('#696969', '#FF0000', 0.5);
      expect(resultMid).toMatch(/^#[0-9a-f]{6}$/);

      // Parse mid-point result
      const midNum = parseInt(resultMid.replace('#', ''), 16);
      const r = (midNum >> 16) & 0xff;
      const g = (midNum >> 8) & 0xff;
      const b = midNum & 0xff;

      // At 50%: gray(105,105,105) -> red(255,0,0)
      // Expected: RGB(180, 52, 52) - pinkish, NOT green
      // Red should be highest component
      expect(r).toBeGreaterThanOrEqual(g);
      expect(r).toBeGreaterThanOrEqual(b);
      // Should be pinkish, not greenish
      expect(g).toBeLessThan(r);
    });

    it('correctly interpolates from red to gray via hex strings', () => {
      // Test red to gray (the reported issue)
      const result1 = interpolateHexColors('#FF0000', '#696969', 0);
      expect(result1).toBe('#ff0000'); // Should start at red

      const result2 = interpolateHexColors('#FF0000', '#696969', 1);
      expect(result2).toBe('#696969'); // Should end at gray

      // Test intermediate points - should never produce green
      for (let p = 0.1; p < 1.0; p += 0.1) {
        const result = interpolateHexColors('#FF0000', '#696969', p);
        expect(result).toMatch(/^#[0-9a-f]{6}$/);

        const resultNum = parseInt(result.replace('#', ''), 16);
        const r = (resultNum >> 16) & 0xff;
        const g = (resultNum >> 8) & 0xff;
        const b = resultNum & 0xff;

        // Red should always be >= green (no greenish colors)
        expect(r).toBeGreaterThanOrEqual(g);
        // Should be pinkish/reddish, never greenish
        if (p < 0.5) {
          // Early in interpolation, red should dominate
          expect(r).toBeGreaterThan(g);
        }
      }
    });

    it('verifies RGB component extraction is correct for standard colors', () => {
      // Test that toRGBArray equivalent logic works correctly
      // Red: #FF0000 = 0xFF0000 = RGB(255, 0, 0)
      const red = 0xff0000;
      const redR = (red >> 16) & 0xff;
      const redG = (red >> 8) & 0xff;
      const redB = red & 0xff;
      expect(redR).toBe(255);
      expect(redG).toBe(0);
      expect(redB).toBe(0);

      // Gray: #696969 = 0x696969 = RGB(105, 105, 105)
      const gray = 0x696969;
      const grayR = (gray >> 16) & 0xff;
      const grayG = (gray >> 8) & 0xff;
      const grayB = gray & 0xff;
      expect(grayR).toBe(105);
      expect(grayG).toBe(105);
      expect(grayB).toBe(105);

      // Green: #00FF00 = 0x00FF00 = RGB(0, 255, 0)
      const green = 0x00ff00;
      const greenR = (green >> 16) & 0xff;
      const greenG = (green >> 8) & 0xff;
      const greenB = green & 0xff;
      expect(greenR).toBe(0);
      expect(greenG).toBe(255);
      expect(greenB).toBe(0);
    });

    it('verifies interpolation math produces expected intermediate colors', () => {
      // Red to Gray at 50%: RGB(255,0,0) -> RGB(105,105,105)
      // Expected: RGB(180, 52, 52) = #B43434
      const red = 0xff0000; // RGB(255, 0, 0)
      const gray = 0x696969; // RGB(105, 105, 105)
      const p = 0.5;
      const q = 1 - p;

      // Manual calculation
      const expectedR = Math.round(255 * q + 105 * p); // 127.5 + 52.5 = 180
      const expectedG = Math.round(0 * q + 105 * p);    // 0 + 52.5 = 52.5 -> 53
      const expectedB = Math.round(0 * q + 105 * p);     // 0 + 52.5 = 52.5 -> 53

      expect(expectedR).toBe(180);
      expect(expectedG).toBe(53);
      expect(expectedB).toBe(53);

      // Verify interpolateColors produces similar result
      const result = interpolateColors(red, gray, p);
      const resultNum = parseInt(result.replace('#', ''), 16);
      const r = (resultNum >> 16) & 0xff;
      const g = (resultNum >> 8) & 0xff;
      const b = resultNum & 0xff;

      // Should be close to expected (allowing for rounding differences)
      expect(r).toBeGreaterThanOrEqual(178);
      expect(r).toBeLessThanOrEqual(182);
      expect(g).toBeGreaterThanOrEqual(51);
      expect(g).toBeLessThanOrEqual(55);
      expect(b).toBeGreaterThanOrEqual(51);
      expect(b).toBeLessThanOrEqual(55);

      // Critical: red should be much higher than green (no green tint)
      expect(r).toBeGreaterThan(g + 100);
    });
  });

  describe('isHexColor', () => {
    it('returns true for valid 6-digit hex colors with # prefix', () => {
      expect(isHexColor('#ff0000')).toBe(true);
      expect(isHexColor('#00ff00')).toBe(true);
      expect(isHexColor('#0000ff')).toBe(true);
      expect(isHexColor('#ffffff')).toBe(true);
      expect(isHexColor('#000000')).toBe(true);
      expect(isHexColor('#808080')).toBe(true);
      expect(isHexColor('#abcdef')).toBe(true);
    });

    it('returns true for valid 6-digit hex colors without # prefix', () => {
      expect(isHexColor('ff0000')).toBe(true);
      expect(isHexColor('00ff00')).toBe(true);
      expect(isHexColor('0000ff')).toBe(true);
      expect(isHexColor('ffffff')).toBe(true);
      expect(isHexColor('000000')).toBe(true);
      expect(isHexColor('808080')).toBe(true);
      expect(isHexColor('abcdef')).toBe(true);
    });

    it('returns true for valid 8-digit hex colors with alpha channel', () => {
      expect(isHexColor('#ff000080')).toBe(true);
      expect(isHexColor('#00ff0080')).toBe(true);
      expect(isHexColor('#0000ff80')).toBe(true);
      expect(isHexColor('#ffffff80')).toBe(true);
      expect(isHexColor('#000000ff')).toBe(true);
      expect(isHexColor('#808080ff')).toBe(true);
    });

    it('returns true for valid 8-digit hex colors without # prefix', () => {
      expect(isHexColor('ff000080')).toBe(true);
      expect(isHexColor('00ff0080')).toBe(true);
      expect(isHexColor('0000ff80')).toBe(true);
      expect(isHexColor('ffffff80')).toBe(true);
      expect(isHexColor('000000ff')).toBe(true);
      expect(isHexColor('808080ff')).toBe(true);
    });

    it('handles case insensitive hex colors', () => {
      expect(isHexColor('#FF0000')).toBe(true);
      expect(isHexColor('#ff0000')).toBe(true);
      expect(isHexColor('#Ff0000')).toBe(true);
      expect(isHexColor('FF0000')).toBe(true);
      expect(isHexColor('abcdef')).toBe(true);
      expect(isHexColor('ABCDEF')).toBe(true);
      expect(isHexColor('AbCdEf')).toBe(true);
      expect(isHexColor('#AbCdEf')).toBe(true);
      expect(isHexColor('#FF000080')).toBe(true);
      expect(isHexColor('FF000080')).toBe(true);
    });

    it('returns false for invalid hex color strings', () => {
      expect(isHexColor('#ggg')).toBe(false); // invalid characters
      expect(isHexColor('#12345')).toBe(false); // too short
      expect(isHexColor('#1234567')).toBe(false); // 7 digits (not 6 or 8)
      expect(isHexColor('#123456789')).toBe(false); // too long
      expect(isHexColor('#12345g')).toBe(false); // invalid character
      expect(isHexColor('gggggg')).toBe(false); // invalid characters
      expect(isHexColor('#')).toBe(false); // just hash
      expect(isHexColor('')).toBe(false); // empty string
      expect(isHexColor('#1')).toBe(false); // too short
      expect(isHexColor('#12')).toBe(false); // too short
      expect(isHexColor('#123')).toBe(false); // too short
      expect(isHexColor('#1234')).toBe(false); // too short
      expect(isHexColor('#12345')).toBe(false); // too short
      expect(isHexColor('#1234567')).toBe(false); // 7 digits
      expect(isHexColor('#123456789')).toBe(false); // 9 digits
      expect(isHexColor('12345')).toBe(false); // 5 digits
      expect(isHexColor('1234567')).toBe(false); // 7 digits
      expect(isHexColor('123456789')).toBe(false); // 9 digits
    });

    it('returns false for non-string values', () => {
      expect(isHexColor(null)).toBe(false);
      expect(isHexColor(undefined)).toBe(false);
      expect(isHexColor(123456)).toBe(false);
      expect(isHexColor({})).toBe(false);
      expect(isHexColor([])).toBe(false);
      expect(isHexColor(true)).toBe(false);
      expect(isHexColor(false)).toBe(false);
      expect(isHexColor(0xff0000)).toBe(false);
    });

    it('returns false for strings that look like hex but are invalid', () => {
      expect(isHexColor('rgb(255, 0, 0)')).toBe(false);
      expect(isHexColor('hsl(0, 100%, 50%)')).toBe(false);
      expect(isHexColor('not-a-color')).toBe(false);
      expect(isHexColor('#gggggg')).toBe(false);
      expect(isHexColor('#GGGGGG')).toBe(false);
      expect(isHexColor('#123456 789')).toBe(false); // space in middle
      expect(isHexColor('#123456extra')).toBe(false); // extra characters
    });
  });

  describe('toColorNumber', () => {
    it('converts valid hex color strings to numbers', () => {
      expect(toColorNumber('#ff0000')).toBe(0xff0000);
      expect(toColorNumber('#00ff00')).toBe(0x00ff00);
      expect(toColorNumber('#0000ff')).toBe(0x0000ff);
      expect(toColorNumber('#ffffff')).toBe(0xffffff);
      expect(toColorNumber('#000000')).toBe(0x000000);
      expect(toColorNumber('#808080')).toBe(0x808080);
    });

    it('converts hex color strings without # prefix', () => {
      expect(toColorNumber('ff0000')).toBe(0xff0000);
      expect(toColorNumber('00ff00')).toBe(0x00ff00);
      expect(toColorNumber('0000ff')).toBe(0x0000ff);
      expect(toColorNumber('ffffff')).toBe(0xffffff);
      expect(toColorNumber('000000')).toBe(0x000000);
    });

    it('converts hex color strings with alpha channel (8 digits)', () => {
      expect(toColorNumber('#ff000080')).toBe(0xff000080);
      expect(toColorNumber('00ff0080')).toBe(0x00ff0080);
    });


    it('converts AARRGGBB integers to RGB values', () => {
      // AARRGGBB format: 0xAABBGGRR
      expect(toColorNumber(0xFF0000FF)).toBe(0xFF0000); // Red (255) with full alpha, blue ignored
      expect(toColorNumber(0xFFFF0000)).toBe(0x0000FF); // Blue (255) with full alpha, red ignored
      expect(toColorNumber(0xFF00FF00)).toBe(0x00FF00); // Green (255) with full alpha
      expect(toColorNumber(0xFFFFFFFF)).toBe(0xFFFFFF); // White with full alpha
      expect(toColorNumber(0x800000FF)).toBe(0xFF0000); // Red (255) with 50% alpha
      expect(toColorNumber(4278190335)).toBe(0xFF0000); // 0xFF0000FF = red:255, blue ignored
      expect(toColorNumber(-367186433)).toBe(0xFF2D1D); // 0xEA1D2DFF = red:255, green:45, blue:29
    });

    it('accepts valid numeric color values in range', () => {
      expect(toColorNumber(0)).toBe(0);
      expect(toColorNumber(0xffffff)).toBe(0xffffff);
      expect(toColorNumber(0xff0000)).toBe(0xff0000);
      expect(toColorNumber(0x808080)).toBe(0x808080);
      expect(toColorNumber(123456)).toBe(123456);
    });

    it('rejects invalid numeric values', () => {
      expect(toColorNumber(0x100000000)).toBeUndefined(); // Too large for AARRGGBB
    });

    it('rejects invalid hex color strings', () => {
      expect(toColorNumber('#ggg')).toBeUndefined();
      expect(toColorNumber('#12345')).toBeUndefined(); // too short
      expect(toColorNumber('#1234567')).toBeUndefined(); // too long
      expect(toColorNumber('#12345g')).toBeUndefined(); // invalid character
      expect(toColorNumber('gggggg')).toBeUndefined(); // invalid characters
      expect(toColorNumber('#')).toBeUndefined(); // just hash
      expect(toColorNumber('')).toBeUndefined(); // empty string
    });

    it('rejects unknown named colors and invalid values', () => {
      expect(toColorNumber('unknown')).toBeUndefined();
      expect(toColorNumber('purple')).toBeUndefined();
      expect(toColorNumber('orange')).toBeUndefined();
      expect(toColorNumber('rgb(255, 0, 0)')).toBeUndefined();
      expect(toColorNumber('hsl(0, 100%, 50%)')).toBeUndefined();
      expect(toColorNumber(null)).toBeUndefined();
      expect(toColorNumber(undefined)).toBeUndefined();
      expect(toColorNumber({})).toBeUndefined();
      expect(toColorNumber([])).toBeUndefined();
      expect(toColorNumber(true)).toBeUndefined();
      expect(toColorNumber(false)).toBeUndefined();
    });

    it('handles case insensitive hex colors', () => {
      expect(toColorNumber('#FF0000')).toBe(0xff0000);
      expect(toColorNumber('#ff0000')).toBe(0xff0000);
      expect(toColorNumber('#Ff0000')).toBe(0xff0000);
      expect(toColorNumber('FF0000')).toBe(0xff0000);
      expect(toColorNumber('abcdef')).toBe(0xabcdef);
      expect(toColorNumber('ABCDEF')).toBe(0xabcdef);
    });
  });
});