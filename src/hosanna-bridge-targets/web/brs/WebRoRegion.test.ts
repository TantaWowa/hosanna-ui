import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoBitmap } from './WebRoBitmap';
import { WebRoRegion } from './WebRoRegion';

function installCanvasMock() {
  Object.defineProperty(global.document, 'createElement', {
    value: vi.fn().mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: vi.fn().mockReturnValue({
            canvas: { width: 0, height: 0 },
            clearRect: vi.fn(),
            drawImage: vi.fn(),
          }),
        };
      }
      return { tagName };
    }),
    configurable: true,
  });
}

describe('WebRoRegion', () => {
  beforeEach(() => {
    installCanvasMock();
  });

  it('stores crop dimensions over a bitmap', () => {
    const bitmap = new WebRoBitmap({ width: 100, height: 80 });
    const region = new WebRoRegion(bitmap, 10, 12, 30, 24);

    expect(region.GetWidth()).toBe(30);
    expect(region.GetHeight()).toBe(24);
    expect(region.getSourceRect()).toEqual({ x: 10, y: 12, width: 30, height: 24 });
  });

  it('stores offset, pretranslation, and wrap flags', () => {
    const bitmap = new WebRoBitmap({ width: 100, height: 80 });
    const region = new WebRoRegion(bitmap, 0, 0, 30, 24);

    region.SetOffset(3, 4);
    region.Offset(5, 6);
    region.SetPretranslation(-2, -8);
    region.SetWrap(true);

    expect(region.GetOffset()).toEqual({ x: 8, y: 10 });
    expect(region.GetPretranslation()).toEqual({ x: -2, y: -8 });
    expect(region.GetWrap()).toBe(true);
  });

  it('resizes the source crop through the four-argument Roku Offset API', () => {
    const bitmap = new WebRoBitmap({ width: 100, height: 80 });
    const region = new WebRoRegion(bitmap, 0, 0, 1, 1);

    region.Offset(10, 12, 29, 23);

    expect(region.GetWidth()).toBe(30);
    expect(region.GetHeight()).toBe(24);
    expect(region.GetOffset()).toEqual({ x: 10, y: 12 });
    expect(region.getDrawSource()).toMatchObject({
      sx: 10,
      sy: 12,
      sw: 30,
      sh: 24,
    });
  });

  it('uses Roku pretranslation sign for the destination anchor', () => {
    const bitmap = new WebRoBitmap({ width: 100, height: 80 });
    const region = new WebRoRegion(bitmap, 10, 12, 30, 24);

    region.SetOffset(3, 4);
    region.SetPretranslation(15, 20);

    expect(region.getDrawSource()).toMatchObject({
      sx: 13,
      sy: 16,
      sw: 30,
      sh: 24,
      dx: 15,
      dy: 20,
    });
  });
});
