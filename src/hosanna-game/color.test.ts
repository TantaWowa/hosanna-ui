import { describe, expect, it } from 'vitest';
import { blendColors, colorToRgba, withAlpha } from './color';

// All numeric colors are RGBA (0xRRGGBBAA), the roScreen/roBitmap convention.
describe('hosanna-game color utilities', () => {
  it('parses six-digit hex strings as opaque RGBA', () => {
    expect(colorToRgba('#38bdf8')).toBe(0x38bdf8ff);
    expect(colorToRgba('#000000')).toBe(0x000000ff);
  });

  it('takes eight-digit hex strings literally as RGBA', () => {
    expect(colorToRgba('#38bdf880')).toBe(0x38bdf880);
  });

  it('blends halfway between opaque black and opaque white', () => {
    expect(blendColors('#000000', '#ffffff', 0.5)).toBe(0x808080ff);
  });

  it('blends toward red for damage flash effects', () => {
    expect(blendColors('#336699', '#ff0000', 0.25)).toBe(0x664d73ff);
  });

  it('clamps blend amounts outside the 0 to 1 range', () => {
    expect(blendColors('#000000', '#ffffff', -1)).toBe(0x000000ff);
    expect(blendColors('#000000', '#ffffff', 2)).toBe(0xffffffff);
  });

  it('blends alpha from eight-digit RGBA hex colors', () => {
    expect(blendColors('#00000080', '#ffffffff', 0.5)).toBe(0x808080c0);
  });

  it('accepts numeric colors unchanged through parsing', () => {
    expect(colorToRgba(0x11223344)).toBe(0x11223344);
    expect(blendColors(0x000000ff, 0xffffffff, 1)).toBe(0xffffffff);
  });

  it('normalizes signed Roku colors before blending', () => {
    expect(blendColors(0xf87171ff | 0, '#ffffff', 0)).toBe(0xf87171ff);
    expect(blendColors(0xf87171ff | 0, '#000000', 0.5)).toBe(0x7c3939ff);
  });

  it('replaces the alpha byte with withAlpha', () => {
    expect(withAlpha(0x38bdf8ff, 0.5)).toBe(0x38bdf880);
    expect(withAlpha(0x38bdf800, 1)).toBe(0x38bdf8ff);
    expect(withAlpha(0xf87171ff | 0, 1)).toBe(0xf87171ff);
  });

  it('uses fallback colors for invalid or undefined input', () => {
    expect(colorToRgba('not-a-color', 0x010203ff)).toBe(0x010203ff);
    expect(blendColors(undefined, '#ffffff', 0, 0x010203ff)).toBe(0x010203ff);
  });
});
