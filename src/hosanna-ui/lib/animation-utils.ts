/* eslint-disable @typescript-eslint/no-explicit-any */
import type { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';

/**
 * Calculates the absolute difference (delta) between two values.
 * - For arrays, computes the difference between the sums of the first two elements.
 * - For numbers, computes the absolute difference.
 * - For other types, returns 0.
 * @param fromValue - The starting value (number or array).
 * @param toValue - The ending value (number or array).
 * @returns The absolute difference between the values.
 */
export function getDelta(fromValue: any, toValue: any): any {
  // hs:disable-next-line HS-1037
  if (Array.isArray(fromValue) && Array.isArray(toValue)) {
    // Ensure we have at least two numeric elements in both arrays
    const a0 = fromValue[0];
    const a1 = fromValue[1];
    const b0 = toValue[0];
    const b1 = toValue[1];
    if (
      typeof a0 === 'number' && typeof a1 === 'number' &&
      typeof b0 === 'number' && typeof b1 === 'number'
    ) {
      // hs:disable-next-line HS-1074
      return Math.abs((a0 + a1) - (b0 + b1));
    }
    return 0;
  } else if (typeof fromValue === 'number' && typeof toValue === 'number') {
    return Math.abs(fromValue - toValue);
  } else {
    return 0;
  }
}

/**
 * Interpolates between two values based on their type.
 * - Strings: uses interpolateString
 * - Numbers: uses interpolateNumber
 * - Arrays: uses interpolatePoint
 * - Objects: uses interpolateAA
 * - Colors: special handling when context.isColorProperty is true
 * @param a - The starting value.
 * @param b - The ending value.
 * @param fraction - The interpolation fraction (0 to 1).
 * @param context - Optional context for interpolation behavior.
 * @param context.isColorProperty - Whether this interpolation is for a color property.
 * @returns The interpolated value.
 */


export function interpolate(a: any, b: any, fraction: number, context?: { isColorProperty?: boolean }): any {
  // Fast path detection
  const isHexColorA = isHexColor(a);
  const isHexColorB = isHexColor(b);
  const isNumberA = typeof a === 'number';
  const isNumberB = typeof b === 'number';

  // FAST PATH 1: Both are hex color strings → interpolate hex to hex
  if (isHexColorA && isHexColorB) {
    return interpolateHexColors(a, b, fraction);
  }

  // FAST PATH 2: One is hex, one is number → interpolate as RGB colors
  if ((isHexColorA && isNumberB) || (isNumberA && isHexColorB)) {
    // Convert both to RGB numbers for interpolation (toColorNumber handles both hex strings and numbers including AABBGGRR)
    const rgbA = toColorNumber(a);
    const rgbB = toColorNumber(b);
    if (rgbA !== undefined && rgbB !== undefined) {
      // Interpolate RGB components and return RGB number
      const rgb1 = toRGBArray(rgbA);
      const rgb2 = toRGBArray(rgbB);
      const q = 1 - fraction;
      const rr = Math.round(rgb1[0] * q + rgb2[0] * fraction);
      const rg = Math.round(rgb1[1] * q + rgb2[1] * fraction);
      const rb = Math.round(rgb1[2] * q + rgb2[2] * fraction);
      return (rr << 16) | (rg << 8) | rb;
    }
  }

  // Detect AABBGGRR integers (negative or > 0xFFFFFF)
  const isColorA = isColorValue(a);
  const isColorB = isColorValue(b);

  // Use color interpolation if:
  // 1. isColorProperty is explicitly true (always use color interpolation for color properties)
  // 2. OR isColorProperty is undefined/falsy AND at least one value is detected as a color (AABBGGRR)
  // 3. Never use color interpolation if isColorProperty is explicitly false
  const shouldUseColorInterpolation = context?.isColorProperty === false
    ? false
    : (context?.isColorProperty === true || isColorA || isColorB);

  if (shouldUseColorInterpolation) {
    // Both are numbers in AABBGGRR format
    if (isNumberA && isNumberB) {
      const aabbggrrA = toAABBGGRR(a);
      const aabbggrrB = toAABBGGRR(b);
      if (aabbggrrA !== undefined && aabbggrrB !== undefined) {
        return interpolateAABBGGRR(aabbggrrA, aabbggrrB, fraction);
      }
    }
  }
  switch (typeof a) {
    case 'string':
      return interpolateString(a, b, fraction);
    case 'number': {
      // If b is a hex color string, convert it to a number for numeric interpolation
      // Numbers are never treated as colors, so we interpolate numerically
      if (typeof b === 'string' && isHexColor(b)) {
        // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
        const bAsNumber = parseInt(b.replace('#', ''), 16);
        return interpolateNumber(a, bAsNumber, fraction);
      }
      // If b is not a number, we can't interpolate - return a or b based on fraction
      if (typeof b !== 'number') {
        return fraction > 0.5 ? b : a;
      }
      return interpolateNumber(a, b, fraction);
    }
    case 'object':
      if (Array.isArray(a)) {
        return interpolatePoint(a, b, fraction);
      } else {
        return interpolateAA(a, b, fraction);
      }
    default:
      return null;
  }
}

/**
 * Interpolates between two rectangles represented as arrays of four numbers.
 * @param a - The starting rectangle [x, y, width, height].
 * @param b - The ending rectangle [x, y, width, height].
 * @param fraction - The interpolation fraction (0 to 1).
 * @returns The interpolated rectangle.
 */
export function interpolateRectangle(a: number[], b: number[], fraction: number): number[] {
  if (a.length === 4 && b.length === 4) {
    return [
      interpolateNumber(a[0], b[0], fraction),
      interpolateNumber(a[1], b[1], fraction),
      interpolateNumber(a[2], b[2], fraction),
      interpolateNumber(a[3], b[3], fraction),
    ];
  } else {
    return [0, 0, 0, 0];
  }
}

/**
 * Interpolates between two points represented as arrays of two numbers.
 * @param a - The starting point [x, y].
 * @param b - The ending point [x, y].
 * @param fraction - The interpolation fraction (0 to 1).
 * @returns The interpolated point.
 */
export function interpolatePoint(a: number[], b: number[], fraction: number): number[] {
  if (a.length === 2 && b.length === 2) {
    return [a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction];
  } else {
    return [0, 0];
  }
}
const HEX_COLOR = /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i;

export function isHexColor(value: unknown): value is string {
  const valueType = typeof value;
  if (valueType === 'string') {
    return HEX_COLOR.test(value as string);
  }
  return false;
}

/**
 * Determines if a value should be treated as a color for animation interpolation.
 * Detects hex color strings and AARRGGBB integers (including negative overflow values from Roku).
 * @param value - The value to check
 * @returns true if the value is a hex color string or AARRGGBB integer
 */
function isColorValue(value: any): boolean {
  // Check if it's a hex color string
  if (isHexColor(value)) {
    return true;
  }
  // Check if it's a number that could be a color
  if (typeof value === 'number') {
    // Negative numbers (AARRGGBB overflow from Roku)
    if (value < 0) {
      return true;
    }
    // Large positive numbers (AARRGGBB values > 0xFFFFFF)
    if (value > 0xffffff) {
      return true;
    }
  }
  return false;
}

/**
 * Converts a number to unsigned AABBGGRR format.
 * Handles both positive and negative (overflow) values from Roku.
 * @param value - Number in AABBGGRR format (possibly negative due to overflow)
 * @returns Unsigned AABBGGRR integer
 */
function toAABBGGRR(value: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  // Convert negative to unsigned
  return value < 0 ? value + (4294967296 as roLongInteger) : value;
}

/**
 * Interpolates between two AABBGGRR colors and returns signed AABBGGRR.
 * This is the fast path for Roku color interpolation.
 * @param aabbggrrA - Starting color in unsigned AABBGGRR format
 * @param aabbggrrB - Ending color in unsigned AABBGGRR format
 * @param fraction - Interpolation fraction (0 to 1)
 * @returns Interpolated color as signed AABBGGRR integer
 */
function interpolateAABBGGRR(aabbggrrA: number, aabbggrrB: number, fraction: number): number {
  // Extract RGB components from AABBGGRR format
  const rA = aabbggrrA & 0xFF;
  const gA = (aabbggrrA >> 8) & 0xFF;
  const bA = (aabbggrrA >> 16) & 0xFF;

  const rB = aabbggrrB & 0xFF;
  const gB = (aabbggrrB >> 8) & 0xFF;
  const bB = (aabbggrrB >> 16) & 0xFF;

  // Interpolate each component
  const r = Math.round(rA + (rB - rA) * fraction);
  const g = Math.round(gA + (gB - gA) * fraction);
  const b = Math.round(bA + (bB - bA) * fraction);

  // Reconstruct AABBGGRR (alpha = 0xFF)
  const result = (0xFF << 24) | (b << 16) | (g << 8) | r;

  // Convert to signed 32-bit integer
  return result > 2147483647 ? result - (4294967296 as roLongInteger) : result;
}

/**
 * Converts various color formats to a standard RGB number for animation interpolation.
 *
 * Handles multiple color input formats:
 * - Hex color strings: "#FF0000", "FF0000" → 0xFF0000
 * - Regular RGB numbers: 0xFF0000, 16711680 → 0xFF0000
 * - AARRGGBB integers from Roku: Both positive and negative values due to 32-bit overflow
 *
 * AARRGGBB format is a 32-bit color value (AABBGGRR) used by Roku/BrightScript.
 * Large values may appear negative in JavaScript due to signed integer overflow.
 *
 * @param value - The color value to convert (string, number, or unknown)
 * @returns RGB number (0xRRGGBB) or undefined if not a valid color
 *
 * @example
 * toColorNumber("#FF0000") // → 0xFF0000 (red)
 * toColorNumber("00FF00")  // → 0x00FF00 (green)
 * toColorNumber(0x0000FF)  // → 0x0000FF (blue)
 * toColorNumber(-65536)    // → 0xFFFF00 (yellow from AARRGGBB overflow)
 */
export function toColorNumber(value: unknown): number | undefined {
  if (isHexColor(value)) {
    // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
    return parseInt((value as string).replace('#', ''), 16);
  }
  if (typeof value === 'number') {
    // Handle regular RGB numbers first (0 to 0xFFFFFF)
    if (value >= 0 && value <= 0xffffff) {
      return value;
    }
    // Handle AARRGGBB integers from Roku (including negative values that overflow to signed)
    if (value < 0 || (value > 0xffffff && value <= (0xffffffff as roLongInteger))) {
      // Convert negative AARRGGBB to positive equivalent for bit operations
      let aarrggbb = value;
      if (value < 0) {
        aarrggbb = value + (4294967296 as roLongInteger); // Convert negative to positive AARRGGBB
      }
      // Only process valid AARRGGBB values (32-bit)
      if (aarrggbb >= 0 && aarrggbb <= (0xffffffff as roLongInteger)) {
        // Convert AARRGGBB to RGB: extract RRGGBB from AABBGGRR
        // Roku stores colors internally as AABBGGRR format (little-endian byte order) where:
        // - Bits 0-7: RR (Red)
        // - Bits 8-15: GG (Green)
        // - Bits 16-23: BB (Blue)
        // - Bits 24-31: AA (Alpha)
        // This is different from the API format (AARRGGBB) - when reading from Roku, we get AABBGGRR
        const r = aarrggbb & 0xFF;          // Red in bits 0-7
        const g = (aarrggbb >> 8) & 0xFF;   // Green in bits 8-15
        const b = (aarrggbb >> 16) & 0xFF;  // Blue in bits 16-23
        return (r << 16) | (g << 8) | b;
      }
    }
  }
  return undefined;
}




/**
 * Linearly interpolates between two numbers.
 * @param a - The starting number.
 * @param b - The ending number.
 * @param fraction - The interpolation fraction (0 to 1).
 * @returns The interpolated number.
 */
export function interpolateNumber(a: number, b: number, fraction: number): number {
  if (a !== undefined && b !== undefined) {
    return a + (b - a) * fraction;
  } else {
    return 0;
  }
}

/**
 * Interpolates between two strings.
 * - If both are hex colors, interpolates the color.
 * - Otherwise, returns a or b based on the fraction.
 * @param a - The starting string.
 * @param b - The ending string.
 * @param fraction - The interpolation fraction (0 to 1).
 * @returns The interpolated string.
 */
export function interpolateString(a: string, b: string, fraction: number): string {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return '';
  }
  // hs:disable-next-line HS-1037
  if (a.startsWith('#') && b.startsWith('#')) {
    return interpolateHexColors(a, b, fraction);
  }
  return fraction > 0.5 ? b : a;
}

/**
 * Interpolates between two objects.
 * - Returns a or b based on the fraction.
 * @param a - The starting object.
 * @param b - The ending object.
 * @param fraction - The interpolation fraction (0 to 1).
 * @returns The interpolated object.
 */
export function interpolateAA(a: Record<string, any>, b: Record<string, any>, fraction: number): Record<string, any> {
  return fraction > 0.5 ? b : a;
}

/**
 * Interpolates between two hex color strings.
 * @param hexColor1 - The starting hex color (e.g., "#ff0000").
 * @param hexColor2 - The ending hex color (e.g., "#00ff00").
 * @param fraction - The interpolation fraction (0 to 1).
 * @returns The interpolated hex color string.
 */
export function interpolateHexColors(hexColor1: string, hexColor2: string, fraction: number): string {
  const c1 = convertHexToNumber(hexColor1);
  const c2 = convertHexToNumber(hexColor2);
  return interpolateColors(c1, c2, fraction);
}

/**
 * Converts a hex color string to a number.
 * @param hex - The hex color string (e.g., "#ff0000").
 * @returns The numeric representation of the color.
 */
function convertHexToNumber(hex: string): number {
  // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
  return parseInt(hex.replace('#', ''), 16);
}

/**
 * Interpolates between two colors represented as numbers.
 * @param color1 - The starting color as a number.
 * @param color2 - The ending color as a number.
 * @param p - The interpolation fraction (0 to 1).
 * @returns The interpolated hex color string.
 */
export function interpolateColors(color1: number, color2: number, p: number): string {
  // Normalize colors to positive RGB format (handles negative AARRGGBB from Roku)
  const normalizedColor1 = toColorNumber(color1 as roLongInteger) ?? (color1 as roLongInteger);
  const normalizedColor2 = toColorNumber(color2 as roLongInteger) ?? (color2 as roLongInteger);
  const rgb1 = toRGBArray(normalizedColor1);
  const rgb2 = toRGBArray(normalizedColor2);
  const q = 1 - p;

  // p = 0.0 -> color1, p = 1.0 -> color2
  const rr = Math.round(rgb1[0] * q + rgb2[0] * p);
  const rg = Math.round(rgb1[1] * q + rgb2[1] * p);
  const rb = Math.round(rgb1[2] * q + rgb2[2] * p);
  const numericResult = ((rr << 16) + (rg << 8) + rb) as roLongInteger;
  return `#${numberToHex(numericResult)}`;
}

/**
 * Converts a number to a 6-digit hex string without scientific notation.
 * @param num - The number to convert.
 * @returns The 6-digit hex string.
 */
function numberToHex(num: number | roLongInteger): string {
  // BrightScript's toString(16) can produce scientific notation for large numbers
  // So we implement our own hex conversion
  const hexChars = '0123456789abcdef';
  let result = '';
  const value = num as number;
  for (let i = 5; i >= 0; i--) {
    const shift = i * 4;
    const digit = (value >> shift) & 0xf;
    result += hexChars[digit];
  }
  return result;
}

/**
 * Converts a numeric RGB color to an array of [r, g, b].
 * @param rgb - The color as a number.
 * @returns The [r, g, b] array.
 */
function toRGBArray(rgb: number | roLongInteger): number[] {
  const r = (rgb as roLongInteger) >> 16;
  const g = ((rgb as roLongInteger) >> 8) & 0xff;
  const b = (rgb as roLongInteger) & 0xff;
  return [r, g, b];
}