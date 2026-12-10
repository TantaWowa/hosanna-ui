import { RGBAColor, IColor } from '@hs-src/hosanna-bridge-core/brs-api';

/**
 * Parses a color string in hexadecimal format to an RGBA color object.
 *
 * The input color string can be in the format `#RRGGBB` or `#RRGGBBAA`, or
 * `0xRRGGBB` or `0xRRGGBBAA`. If the alpha value is not provided, it defaults to `FF` (opaque).
 *
 * @param color - The color string to parse. It should start with `#` or `0x`.
 * @returns An object representing the RGBA color, or `null` if the input color string is invalid.
 *
 * @example
 * ```typescript
 * const rgba = parseColorToRGBA('#FF5733');
 * // rgba = { red: 255, green: 87, blue: 51, alpha: 1 }
 *
 * const rgbaWithAlpha = parseColorToRGBA('#FF573380');
 * // rgbaWithAlpha = { red: 255, green: 87, blue: 51, alpha: 0.5 }
 *
 * const invalidColor = parseColorToRGBA('invalid');
 * // invalidColor = null
 * ```
 */
export function parseColorToRGBA(color: string): RGBAColor | null {
  // Validate the color format
  let hexMatch;
  if (color.startsWith('#')) {
    hexMatch = color.match(/^#([A-Fa-f0-9]{6})([A-Fa-f0-9]{2})?$/);
  } else if (color.startsWith('0x')) {
    hexMatch = color.match(/^0x([A-Fa-f0-9]{6})([A-Fa-f0-9]{2})?$/);
  }
  if (!hexMatch) {
    return null;
  }

  // Extract the hex values
  const hex = hexMatch[1];
  const alphaHex = hexMatch[2] || 'FF';

  // Convert hex to integer values
  const red = parseInt(hex.substring(0, 2), 16);
  const green = parseInt(hex.substring(2, 4), 16);
  const blue = parseInt(hex.substring(4, 6), 16);
  const alpha = parseInt(alphaHex, 16) / 255;

  return { red, green, blue, alpha };
}

/**
 * Converts an RGBA color object to a hexadecimal color string.
 *
 * @param color - An object representing the RGBA color with properties:
 *   - red: The red component (0-255).
 *   - green: The green component (0-255).
 *   - blue: The blue component (0-255).
 *   - alpha: The alpha component (0-1).
 * @returns The hexadecimal color string in the format `#RRGGBBAA`.
 */
export function RGBAColorToHex(color: RGBAColor): string {
  const red = color.red.toString(16).padStart(2, '0');
  const green = color.green.toString(16).padStart(2, '0');
  const blue = color.blue.toString(16).padStart(2, '0');
  const alpha = Math.round(color.alpha * 255).toString(16).padStart(2, '0');

  return `#${red}${green}${blue}${alpha}`;
}

/**
 * Multiplies two RGBA colors component-wise.
 *
 * @param color1 - The first RGBA color.
 * @param color2 - The second RGBA color.
 * @returns The resulting RGBA color after multiplication.
 *
 * @example
 * ```typescript
 * const color1 = { red: 255, green: 100, blue: 50, alpha: 0.5 };
 * const color2 = { red: 100, green: 150, blue: 200, alpha: 0.8 };
 * const result = multiplyRGBAColors(color1, color2);
 * // result: { red: 100, green: 59, blue: 39, alpha: 0.4 }
 * ```
 */
export function multiplyRGBAColors(color1: RGBAColor, color2: RGBAColor): RGBAColor {
  const red = Math.round(color1.red * color2.red / 255);
  const green = Math.round(color1.green * color2.green / 255);
  const blue = Math.round(color1.blue * color2.blue / 255);
  const alpha = color1.alpha * color2.alpha;

  return { red, green, blue, alpha };
}

/**
 * Converts an IColor (string | number) to a CSS rgba color string.
 *
 * @param color - The color as a string (hex format like '#RRGGBB' or '#RRGGBBAA') or number (RGB integer).
 * @returns The CSS rgba color string in the format 'rgba(r, g, b, a)'.
 *
 * @example
 * ```typescript
 * const rgba1 = colorToCSSRGBA('#FF5733');
 * // rgba1 = 'rgba(255, 87, 51, 1)'
 *
 * const rgba2 = colorToCSSRGBA('#FF573380');
 * // rgba2 = 'rgba(255, 87, 51, 0.5)'
 *
 * const rgba3 = colorToCSSRGBA(0xFF5733);
 * // rgba3 = 'rgba(255, 87, 51, 1)'
 * ```
 */
export function colorToCSSRGBA(color: IColor): string {
  let rgba: RGBAColor;

  if (typeof color === 'string') {
    const parsed = parseColorToRGBA(color);
    if (!parsed) {
      // Fallback: try to use the string directly if it's already a CSS color
      return color;
    }
    rgba = parsed;
  } else {
    // Number format: RGB as integer (0xRRGGBB)
    const red = (color >> 16) & 0xFF;
    const green = (color >> 8) & 0xFF;
    const blue = color & 0xFF;
    rgba = { red, green, blue, alpha: 1 };
  }

  return `rgba(${rgba.red}, ${rgba.green}, ${rgba.blue}, ${rgba.alpha})`;
}
