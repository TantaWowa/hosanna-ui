import { describe, expect, it, vi } from 'vitest';
import { WebRoFont } from '../WebRoFont';
import { WebDraw2D } from './WebDraw2D';

function createContext() {
  return {
    canvas: { width: 320, height: 180 },
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    globalAlpha: 1,
    fillStyle: '',
    font: '',
    textBaseline: '',
  } as unknown as CanvasRenderingContext2D;
}

function createSource(width = 20, height = 10) {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    getDrawSource: () => ({
      image: { width, height } as CanvasImageSource,
      sx: 1,
      sy: 2,
      sw: width,
      sh: height,
    }),
  };
}

function createAnchoredSource(width = 20, height = 10, dx = -4, dy = -5) {
  return {
    GetWidth: () => width,
    GetHeight: () => height,
    getDrawSource: () => ({
      image: { width, height } as CanvasImageSource,
      sx: 1,
      sy: 2,
      sw: width,
      sh: height,
      dx,
      dy,
    }),
  };
}

describe('WebDraw2D', () => {
  it('clears with transparent black by default', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);

    draw2d.Clear();

    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 320, 180);
  });

  it('clears transparent color by removing old pixels instead of blending transparent fill', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context, 'rgba');

    draw2d.Clear(0x00000000);

    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 320, 180);
    expect(context.fillRect).not.toHaveBeenCalled();
  });

  it('fills opaque rgba colors using Roku Draw2D channel order', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context, 'rgba');

    draw2d.Clear(0x2f80edff);

    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 320, 180);
    expect(context.fillStyle).toBe('rgba(47, 128, 237, 1)');
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 320, 180);
  });

  it('replaces destination pixels for DrawRect when alpha blending is disabled', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context, 'rgba');

    draw2d.SetAlphaEnable(true);
    draw2d.DrawRect(10, 20, 30, 40, 0x00000000);
    expect(context.clearRect).not.toHaveBeenCalled();

    draw2d.SetAlphaEnable(false);
    draw2d.DrawRect(10, 20, 30, 40, 0x00000000);

    expect(context.clearRect).toHaveBeenCalledOnce();
    expect(context.clearRect).toHaveBeenCalledWith(10, 20, 30, 40);
    expect(context.fillRect).toHaveBeenCalledTimes(2);
  });

  it('clears bounded destinations before drawing objects when alpha blending is disabled', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);
    const source = createSource();

    draw2d.DrawObject(5, 6, source);
    draw2d.DrawScaledObject(7, 8, 2, 3, source);
    draw2d.DrawRotatedObject(9, 10, 45, source);

    expect(context.clearRect).toHaveBeenNthCalledWith(1, 5, 6, 20, 10);
    expect(context.clearRect).toHaveBeenNthCalledWith(2, 7, 8, 40, 30);
    expect(context.clearRect).toHaveBeenNthCalledWith(3, -10, -5, 20, 10);
    const firstClearOrder = vi.mocked(context.clearRect).mock.invocationCallOrder[0];
    const firstDrawOrder = vi.mocked(context.drawImage).mock.invocationCallOrder[0];
    expect(firstClearOrder).toBeLessThan(firstDrawOrder);

    vi.mocked(context.clearRect).mockClear();
    draw2d.SetAlphaEnable(true);
    draw2d.DrawObject(5, 6, source);
    expect(context.clearRect).not.toHaveBeenCalled();
  });

  it('removes old destination pixels beneath a transparent object source in replacement mode', () => {
    const context = createContext();
    let destinationPixel = 0xffffffff;
    vi.mocked(context.clearRect).mockImplementation(() => {
      destinationPixel = 0x00000000;
    });
    // This drawImage stub represents a fully transparent source pixel: a
    // source-over draw does not change the destination after the bounded clear.
    vi.mocked(context.drawImage).mockImplementation(() => undefined);
    const draw2d = new WebDraw2D(context);
    const transparentSource = createSource(1, 1);

    draw2d.DrawObject(0, 0, transparentSource);
    expect(destinationPixel).toBe(0x00000000);

    destinationPixel = 0xffffffff;
    draw2d.SetAlphaEnable(true);
    draw2d.DrawObject(0, 0, transparentSource);
    expect(destinationPixel).toBe(0xffffffff);
  });

  it('does not broadly erase text bounds when alpha blending is disabled', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);
    const font = new WebRoFont('Arial', 18, true, false);

    draw2d.DrawText('Hello', 11, 12, 0xffffffff, font);

    expect(context.clearRect).not.toHaveBeenCalled();
  });

  it('draws objects, scaled objects, rotated objects, and text', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);
    const source = createSource();
    const font = new WebRoFont('Arial', 18, true, false);

    expect(draw2d.DrawObject(5, 6, source)).toBe(true);
    expect(draw2d.DrawScaledObject(7, 8, 2, 3, source)).toBe(true);
    expect(draw2d.DrawRotatedObject(9, 10, 45, source)).toBe(true);
    expect(draw2d.DrawText('Hello', 11, 12, 0xffffffff, font)).toBe(true);

    expect(context.drawImage).toHaveBeenCalledWith(source.getDrawSource().image, 1, 2, 20, 10, 5, 6, 20, 10);
    expect(context.drawImage).toHaveBeenCalledWith(source.getDrawSource().image, 1, 2, 20, 10, 7, 8, 40, 30);
    expect(context.rotate).toHaveBeenCalledWith(Math.PI / 4);
    expect(context.textBaseline).toBe('alphabetic');
    expect(context.fillText).toHaveBeenCalledWith('Hello', 11, 25.5);
  });

  it('supports negative scaled draws for flipped sprites', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);
    const source = createSource();

    expect(draw2d.DrawScaledObject(27, 8, -2, 3, source)).toBe(true);

    expect(context.translate).toHaveBeenCalledWith(27, 8);
    expect(context.scale).toHaveBeenCalledWith(-1, 1);
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 40, 30);
    expect(context.drawImage).toHaveBeenCalledWith(source.getDrawSource().image, 1, 2, 20, 10, 0, 0, 40, 30);
  });

  it('applies region pretranslation as destination offset without changing the source crop', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);
    const source = createAnchoredSource();

    expect(draw2d.DrawObject(50, 60, source)).toBe(true);
    expect(draw2d.DrawScaledObject(50, 60, 2, 3, source)).toBe(true);

    expect(context.clearRect).toHaveBeenNthCalledWith(1, 46, 55, 20, 10);
    expect(context.clearRect).toHaveBeenNthCalledWith(2, 42, 45, 40, 30);
    expect(context.drawImage).toHaveBeenNthCalledWith(1, source.getDrawSource().image, 1, 2, 20, 10, 46, 55, 20, 10);
    expect(context.drawImage).toHaveBeenNthCalledWith(2, source.getDrawSource().image, 1, 2, 20, 10, 42, 45, 40, 30);
  });


  it('tracks dimensions and alpha-enabled state', () => {
    const context = createContext();
    const draw2d = new WebDraw2D(context);

    expect(draw2d.GetWidth()).toBe(320);
    expect(draw2d.GetHeight()).toBe(180);
    expect(draw2d.GetAlphaEnable()).toBe(false);

    draw2d.SetAlphaEnable(true);
    expect(draw2d.GetAlphaEnable()).toBe(true);
  });
});
