/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
const DEFAULT_COLOR = 0xffffffff;

export type ColorInput = number | string | undefined | null;

export function colorToRgba(color: ColorInput, fallback = DEFAULT_COLOR): number {
  if (typeof color === 'number') {
    return color;
  }
  if (typeof color !== 'string' || color.length === 0) {
    return fallback;
  }
  const value = color.trim();
  if (isHexColor(value, 6)) {
    return hexToNumber(value.slice(1)) * 0x100 + 0xff;
  }
  if (isHexColor(value, 8)) {
    return hexToNumber(value.slice(1));
  }
  return fallback;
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

function hexToNumber(hex: string): number {
  let value = 0;
  for (let i = 0; i < hex.length; i++) {
    const code = hex.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      value = value * 16 + code - 48;
    } else if (code >= 65 && code <= 70) {
      value = value * 16 + code - 55;
    } else {
      value = value * 16 + code - 87;
    }
  }
  return value;
}
