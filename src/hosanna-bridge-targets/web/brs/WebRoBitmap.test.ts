import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoBitmap } from './WebRoBitmap';
import { WebFileSystem } from '../device/WebFileSystem';

function installCanvasMock() {
  const contexts: CanvasRenderingContext2D[] = [];
  Object.defineProperty(global.document, 'createElement', {
    value: vi.fn().mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        const context = {
          canvas: { width: 0, height: 0 },
          clearRect: vi.fn(),
          drawImage: vi.fn(),
          fillRect: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          translate: vi.fn(),
          rotate: vi.fn(),
          scale: vi.fn(),
          fillText: vi.fn(),
          fillStyle: '',
        } as unknown as CanvasRenderingContext2D;
        contexts.push(context);
        return {
          width: 0,
          height: 0,
          getContext: vi.fn().mockReturnValue(context),
          toDataURL: vi.fn(() => 'data:image/png;base64,iVBORw0KGgo='),
        };
      }
      return { tagName };
    }),
    configurable: true,
  });
  return contexts;
}

describe('WebRoBitmap', () => {
  let contexts: CanvasRenderingContext2D[];

  beforeEach(() => {
    contexts = installCanvasMock();
    WebRoBitmap.clearPreloadedImages();
  });

  it('creates a blank bitmap with the requested size', () => {
    const bitmap = new WebRoBitmap({ width: 64, height: 32 });

    expect(bitmap.GetWidth()).toBe(64);
    expect(bitmap.GetHeight()).toBe(32);
    expect(bitmap.GetAlphaEnable()).toBe(false);
    const canvas = bitmap.getCanvas() as HTMLCanvasElement;
    expect(canvas.width).toBe(64);
    expect(canvas.height).toBe(32);
  });

  it('honors AlphaEnable for a blank bitmap destination', () => {
    const bitmap = new WebRoBitmap({ width: 64, height: 32, AlphaEnable: true });

    expect(bitmap.GetAlphaEnable()).toBe(true);
  });

  it('retains AlphaEnable when a drawable canvas context is unavailable', () => {
    vi.mocked(global.document.createElement).mockReturnValueOnce({
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue(null),
    } as unknown as HTMLCanvasElement);

    const bitmap = new WebRoBitmap({ width: 64, height: 32, AlphaEnable: true });

    expect(bitmap.GetAlphaEnable()).toBe(true);
  });

  it('creates a bitmap from a preloaded image uri synchronously', () => {
    const image = { width: 48, height: 24 } as CanvasImageSource;
    WebRoBitmap.setPreloadedImage('pkg:/assets/sprite.png', image, 48, 24);

    const bitmap = new WebRoBitmap('pkg:/assets/sprite.png');

    expect(bitmap.GetWidth()).toBe(48);
    expect(bitmap.GetHeight()).toBe(24);
    expect(bitmap.getCanvas()).toBe(image);
  });

  it('throws when a uri was not preloaded', () => {
    expect(() => new WebRoBitmap('pkg:/assets/missing.png')).toThrow('not preloaded');
  });

  it('draws Roku RGBA colors with the same channel order as device roBitmap', () => {
    const bitmap = new WebRoBitmap({ width: 64, height: 32 });
    const context = contexts[0];

    bitmap.Clear(0x07111fff);

    expect(context.fillStyle).toBe('rgba(7, 17, 31, 1)');
  });

  it('encodes the requested bitmap region as PNG bytes', () => {
    const bitmap = new WebRoBitmap({ width: 64, height: 32 });
    const fileSystem = new WebFileSystem();

    const png = bitmap.GetPng(4, 6, 20, 10);

    expect(contexts[1].drawImage).toHaveBeenCalledWith(bitmap.getCanvas(), 4, 6, 20, 10, 0, 0, 20, 10);
    expect(png.getByteArray()).toEqual(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(png.WriteFile('cachefs:/bitmap/crop.png')).toBe(true);
    expect(fileSystem.readBytes('cachefs:/bitmap/crop.png')).toEqual(png.getByteArray());
  });
});
