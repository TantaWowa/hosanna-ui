import type { roLongInteger } from './brs-api';

const DEFAULT_COLOR = -1;
const UINT32_RANGE = 4294967296 as roLongInteger;

export type ColorInput = number | string | undefined | null;

// All numeric colors are RGBA (0xRRGGBBAA) — the roScreen/roBitmap convention
// used device-wide. '#rrggbb' strings gain an opaque alpha; '#rrggbbaa'
// strings are taken literally.
export function colorToRgba(color: ColorInput, fallback = DEFAULT_COLOR): number {
  if (typeof color === 'number') {
    return color;
  }
  if (typeof color !== 'string' || color.length === 0) {
    return fallback;
  }
  const value = color.trim();
  if (isHexColor(value, 6)) {
    return toColor(hexToNumber(value.slice(1)), 0xff);
  }
  if (isHexColor(value, 8)) {
    return hexToNumber(value.slice(1));
  }
  return fallback;
}

/** Format all four RGBA bytes without large-number string conversion. */
export function colorToHex(color: number): string {
  const packed = normalizeColor(color);
  const digits = '0123456789ABCDEF';
  let result = '#';
  for (let shift = 24; shift >= 0; shift -= 8) {
    const value = channel(packed, shift);
    result += digits.charAt(Math.floor(value / 16)) + digits.charAt(value % 16);
  }
  return result;
}

/** Compare canonical RGBA values, including signed native integers. */
export function colorsEqual(left: ColorInput, right: ColorInput): boolean {
  return normalizeColor(colorToRgba(left)) === normalizeColor(colorToRgba(right));
}

/** @deprecated The stack is RGBA end-to-end; nothing produces ARGB anymore. */
export function argbToRgba(color: number): number {
  const normalized = normalizeColor(color);
  const alpha = Math.floor(normalized / 0x1000000) % 0x100;
  const rgb = normalized % 0x1000000;
  const signedRgb = rgb >= 0x800000 ? rgb - 0x1000000 : rgb;
  return signedRgb * 0x100 + alpha;
}

/** Replace an RGBA color's alpha (low byte) with opacity 0..1. */
export function withAlpha(color: number, alpha: number): number {
  const a = clamp(Math.round(alpha * 255), 0, 255);
  const normalized = normalizeColor(color);
  return toColor(Math.floor(normalized / 0x100), a);
}

export function blendColors(
  from: ColorInput,
  target: ColorInput,
  amount: number,
  fallback = DEFAULT_COLOR,
): number {
  const fromColor = normalizeColor(colorToRgba(from, fallback));
  const targetColor = normalizeColor(colorToRgba(target, fallback));
  const t = clamp(amount, 0, 1);

  const red = blendChannel(channel(fromColor, 24), channel(targetColor, 24), t);
  const green = blendChannel(channel(fromColor, 16), channel(targetColor, 16), t);
  const blue = blendChannel(channel(fromColor, 8), channel(targetColor, 8), t);
  const alpha = blendChannel(channel(fromColor, 0), channel(targetColor, 0), t);

  return toColor(red * 0x10000 + green * 0x100 + blue, alpha);
}

function blendChannel(from: number, target: number, amount: number): number {
  return Math.round(from + (target - from) * amount);
}

// Keep channel extraction in integer arithmetic. The native generic bitwise helper
// passes through floating-point conversion and can lose the low RGBA byte.
function channel(color: number, shift: number): number {
  const packedColor = color as roLongInteger;
  const shiftedColor = (packedColor >> shift) as roLongInteger;
  const higherChannels = (shiftedColor >> 8) as roLongInteger;
  return shiftedColor - higherChannels * 0x100;
}

function hexToNumber(hex: string): number {
  let value = 0 as roLongInteger;
  for (let i = 0; i < hex.length; i++) {
    const code = hex.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      value = (value * 16 + code - 48) as roLongInteger;
    } else if (code >= 65 && code <= 70) {
      value = (value * 16 + code - 55) as roLongInteger;
    } else {
      value = (value * 16 + code - 87) as roLongInteger;
    }
  }
  return value;
}

function normalizeColor(color: number): number {
  if (color < 0) {
    return color + UINT32_RANGE;
  }
  return color;
}

function toColor(rgb: number, alpha: number): number {
  const packedRgb = rgb as roLongInteger;
  const packedAlpha = alpha as roLongInteger;
  return packedRgb * 0x100 + packedAlpha;
}

function isHexColor(value: string, hexLength: number): boolean {
  if (value.length !== hexLength + 1 || value.charAt(0) !== '#') {
    return false;
  }
  for (let i = 1; i < value.length; i++) {
    if (!isHexDigit(value.charCodeAt(i))) {
      return false;
    }
  }
  return true;
}

function isHexDigit(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
