import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeWebPFrameCanvas } from './WebPBrowserFrameDecoder';

describe('browser-native WebP frame decoder', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('prefers createImageBitmap and releases the decoded bitmap', async () => {
    const fixture = installCanvasFixture();
    const bitmap = { width: 2, height: 1, close: vi.fn() } as unknown as ImageBitmap;
    const createImageBitmap = vi.fn(async () => bitmap);
    vi.stubGlobal('createImageBitmap', createImageBitmap);

    const canvas = await decodeWebPFrameCanvas(new Uint8Array([1, 2, 3]), 2, 1);

    expect(canvas).toBe(fixture.canvas);
    expect(createImageBitmap).toHaveBeenCalledOnce();
    expect(fixture.context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it('passes a full encoded frame buffer to Blob without another copy', async () => {
    installCanvasFixture();
    const encoded = new Uint8Array([1, 2, 3]);
    let blobPart: unknown;
    vi.stubGlobal('Blob', class {
      constructor(parts: unknown[]) {
        blobPart = parts[0];
      }
    });
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({
      width: 2,
      height: 1,
      close: vi.fn(),
    })));

    await decodeWebPFrameCanvas(encoded, 2, 1);

    expect(blobPart).toBe(encoded.buffer);
  });

  it('copies only the encoded bytes when the frame is an ArrayBuffer subview', async () => {
    installCanvasFixture();
    const backing = new Uint8Array([9, 1, 2, 3, 9]);
    const encoded = backing.subarray(1, 4);
    let blobPart: unknown;
    vi.stubGlobal('Blob', class {
      constructor(parts: unknown[]) {
        blobPart = parts[0];
      }
    });
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({
      width: 2,
      height: 1,
      close: vi.fn(),
    })));

    await decodeWebPFrameCanvas(encoded, 2, 1);

    expect(blobPart).toBeInstanceOf(ArrayBuffer);
    expect(blobPart).not.toBe(backing.buffer);
    expect(new Uint8Array(blobPart as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('falls back to an object-URL image on older TV browser engines', async () => {
    const fixture = installCanvasFixture();
    const image = {
      naturalWidth: 2,
      naturalHeight: 1,
      onload: null as ((event: Event) => void) | null,
      onerror: null as ((event: Event) => void) | null,
      removeAttribute: vi.fn(),
    };
    Object.defineProperty(image, 'src', {
      configurable: true,
      set: () => queueMicrotask(() => image.onload?.(new Event('load'))),
    });
    vi.mocked(document.createElement).mockImplementation(((tagName: string) =>
      tagName === 'canvas' ? fixture.canvas : image
    ) as typeof document.createElement);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => {
      throw new Error('unsupported');
    }));
    const createObjectURL = vi.fn(() => 'blob:test-frame');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const canvas = await decodeWebPFrameCanvas(new Uint8Array([1]), 2, 1);

    expect(canvas).toBe(fixture.canvas);
    expect(fixture.context.drawImage).toHaveBeenCalledWith(image, 0, 0);
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-frame');
  });

  it('preserves messages from DOMException-like object failures', async () => {
    const fixture = installCanvasFixture();
    const domLikeError = { name: 'EncodingError', message: 'native object failure' };
    vi.stubGlobal('createImageBitmap', undefined);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => {
        throw domLikeError;
      }),
      revokeObjectURL: vi.fn(),
    });

    await expect(decodeWebPFrameCanvas(new Uint8Array([1]), 2, 1)).rejects.toThrow(
      'The browser could not decode a WebP frame: native object failure',
    );
    expect(fixture.canvas.width).toBe(0);
    expect(fixture.canvas.height).toBe(0);
  });

  it('rejects mismatched native dimensions and releases the patch canvas', async () => {
    const fixture = installCanvasFixture();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({
      width: 1,
      height: 1,
      close: vi.fn(),
    })));

    await expect(decodeWebPFrameCanvas(new Uint8Array([1]), 2, 1)).rejects.toThrow(
      'Decoded WebP frame dimensions 1x1 do not match 2x1',
    );
    expect(fixture.canvas.width).toBe(0);
    expect(fixture.canvas.height).toBe(0);
  });

  it('cancels a pending image fallback and revokes its object URL', async () => {
    const fixture = installCanvasFixture();
    const image = {
      naturalWidth: 2,
      naturalHeight: 1,
      onload: null as ((event: Event) => void) | null,
      onerror: null as ((event: Event) => void) | null,
      removeAttribute: vi.fn(),
    };
    Object.defineProperty(image, 'src', { configurable: true, set: vi.fn() });
    vi.mocked(document.createElement).mockImplementation(((tagName: string) =>
      tagName === 'canvas' ? fixture.canvas : image
    ) as typeof document.createElement);
    vi.stubGlobal('createImageBitmap', undefined);
    const createObjectURL = vi.fn(() => 'blob:pending-frame');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const controller = new AbortController();

    const pending = decodeWebPFrameCanvas(new Uint8Array([1]), 2, 1, controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(image.removeAttribute).toHaveBeenCalledWith('src');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:pending-frame');
    expect(fixture.canvas.width).toBe(0);
    expect(fixture.canvas.height).toBe(0);
  });

  it('cancels a pending bitmap decode and closes a bitmap that resolves late', async () => {
    const fixture = installCanvasFixture();
    let resolveBitmap: ((bitmap: ImageBitmap) => void) | undefined;
    const bitmap = { width: 2, height: 1, close: vi.fn() } as unknown as ImageBitmap;
    vi.stubGlobal('createImageBitmap', vi.fn(() => new Promise<ImageBitmap>(resolve => {
      resolveBitmap = resolve;
    })));
    const controller = new AbortController();

    const pending = decodeWebPFrameCanvas(new Uint8Array([1]), 2, 1, controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fixture.canvas.width).toBe(0);
    expect(fixture.canvas.height).toBe(0);
    resolveBitmap?.(bitmap);
    await Promise.resolve();
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it('observes an abort that lands while the image fallback listener is installed', async () => {
    const fixture = installCanvasFixture();
    const image = {
      naturalWidth: 2,
      naturalHeight: 1,
      onload: null,
      onerror: null,
      removeAttribute: vi.fn(),
    };
    const srcSetter = vi.fn();
    Object.defineProperty(image, 'src', { configurable: true, set: srcSetter });
    vi.mocked(document.createElement).mockImplementation(((tagName: string) =>
      tagName === 'canvas' ? fixture.canvas : image
    ) as typeof document.createElement);
    vi.stubGlobal('createImageBitmap', undefined);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:racing-frame'),
      revokeObjectURL: vi.fn(),
    });
    let reads = 0;
    const signal = {
      get aborted() {
        reads++;
        return reads >= 3;
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as AbortSignal;

    await expect(decodeWebPFrameCanvas(new Uint8Array([1]), 2, 1, signal))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(srcSetter).not.toHaveBeenCalled();
    expect(fixture.canvas.width).toBe(0);
    expect(fixture.canvas.height).toBe(0);
  });
});

function installCanvasFixture(): {
  canvas: HTMLCanvasElement;
  context: { drawImage: ReturnType<typeof vi.fn> };
} {
  const context = { drawImage: vi.fn() };
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => context),
  } as unknown as HTMLCanvasElement;
  const originalCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) =>
    tagName === 'canvas' ? canvas : originalCreateElement(tagName)
  ) as typeof document.createElement);
  return { canvas, context };
}
