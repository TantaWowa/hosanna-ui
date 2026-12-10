import { describe, expect, it } from 'vitest';
import { colorToRgba } from './color';

describe('hosanna-game/ui color utilities', () => {
  it('converts six-digit hex colors to Roku Draw2D RGBA order', () => {
    expect(colorToRgba('#07111f')).toBe(0x07111fff);
    expect(colorToRgba('#facc15')).toBe(0xfacc15ff);
  });

  it('keeps numeric colors unchanged', () => {
    expect(colorToRgba(0x11223344)).toBe(0x11223344);
  });
});
