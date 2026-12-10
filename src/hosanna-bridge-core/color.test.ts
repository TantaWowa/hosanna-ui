import { describe, expect, it } from 'vitest';
import { blendColors, colorsEqual, colorToHex } from './color';

describe('shared RGBA animation colors', () => {
  it('compares hex and signed native colors without discarding alpha', () => {
    expect(colorsEqual(-1, '#FFFFFFFF')).toBe(true);
    expect(colorsEqual(0x11223344, '#11223344')).toBe(true);
    expect(colorsEqual('#11223344', '#112233FF')).toBe(false);
  });

  it('formats every RGBA byte including signed native colors', () => {
    expect(colorToHex(-1)).toBe('#FFFFFFFF');
    expect(colorToHex(0x007e96ff)).toBe('#007E96FF');
    expect(colorToHex(0xd6ff8cff)).toBe('#D6FF8CFF');
  });

  it('blends native numeric and configured hex colors in RGBA channel order', () => {
    expect(blendColors(0x0000ff80, '#FF0000FF', 0.5)).toBe(0x800080c0);
    expect(blendColors(-1, '#000000FF', 0.5)).toBe(0x808080ff);
  });
});
