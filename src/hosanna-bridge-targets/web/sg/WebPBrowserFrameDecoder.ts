/**
 * Decode one still WebP frame through the host browser's image codec.
 *
 * createImageBitmap is the preferred path. The object-URL/image fallback keeps
 * the same code usable in browsers without createImageBitmap support.
 */
export async function decodeWebPFrameCanvas(
  encodedImage: Uint8Array,
  expectedWidth: number,
  expectedHeight: number,
  signal?: AbortSignal,
): Promise<HTMLCanvasElement> {
  assertNotAborted(signal);
  const blob = new Blob([webPBlobBuffer(encodedImage)], { type: 'image/webp' });
  const canvas = document.createElement('canvas');
  canvas.width = expectedWidth;
  canvas.height = expectedHeight;
  const context = canvas.getContext('2d');
  if (!context) {
    canvas.width = 0;
    canvas.height = 0;
    throw new Error('Animated WebP requires a 2D canvas context');
  }

  let imageSource: CanvasImageSource | undefined;
  let closeImageSource: (() => void) | undefined;
  let bitmapError: unknown;

  if (typeof globalThis.createImageBitmap === 'function') {
    try {
      const bitmap = await loadImageBitmap(blob, signal);
      imageSource = bitmap;
      closeImageSource = () => bitmap.close();
    } catch (error) {
      if (isAbortError(error)) {
        canvas.width = 0;
        canvas.height = 0;
        throw error;
      }
      bitmapError = error;
    }
  }

  if (!imageSource) {
    try {
      const image = await loadBlobImage(blob, signal);
      imageSource = image;
      closeImageSource = () => image.removeAttribute('src');
    } catch (imageError) {
      canvas.width = 0;
      canvas.height = 0;
      if (isAbortError(imageError)) throw imageError;
      const detail = errorMessage(imageError) || errorMessage(bitmapError);
      throw new Error(`The browser could not decode a WebP frame${detail ? `: ${detail}` : ''}`);
    }
  }

  try {
    assertNotAborted(signal);
    const [decodedWidth, decodedHeight] = sourceDimensions(imageSource);
    if (decodedWidth !== expectedWidth || decodedHeight !== expectedHeight) {
      throw new Error(
        `Decoded WebP frame dimensions ${decodedWidth}x${decodedHeight} do not match ` +
        `${expectedWidth}x${expectedHeight}`,
      );
    }
    context.drawImage(imageSource, 0, 0);
    assertNotAborted(signal);
    return canvas;
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  } finally {
    closeImageSource?.();
  }
}

function loadImageBitmap(blob: Blob, signal?: AbortSignal): Promise<ImageBitmap> {
  assertNotAborted(signal);
  const pending = globalThis.createImageBitmap(blob);
  if (!signal) return pending;

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => signal.removeEventListener('abort', handleAbort);
    const handleAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError());
    };
    signal.addEventListener('abort', handleAbort);
    if (signal.aborted) handleAbort();

    pending.then(
      bitmap => {
        if (settled) {
          bitmap.close();
          return;
        }
        settled = true;
        cleanup();
        resolve(bitmap);
      },
      error => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

function webPBlobBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function sourceDimensions(source: CanvasImageSource): readonly [number, number] {
  const image = source as { naturalWidth?: number; naturalHeight?: number };
  if (typeof image.naturalWidth === 'number' && typeof image.naturalHeight === 'number') {
    return [image.naturalWidth, image.naturalHeight];
  }
  const sized = source as { width?: number; height?: number };
  return [sized.width ?? 0, sized.height ?? 0];
}

function loadBlobImage(blob: Blob, signal?: AbortSignal): Promise<HTMLImageElement> {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof URL.revokeObjectURL !== 'function'
  ) {
    return Promise.reject(new Error('Object URLs are unavailable'));
  }

  return new Promise((resolve, reject) => {
    assertNotAborted(signal);
    const image = document.createElement('img');
    const objectUrl = URL.createObjectURL(blob);
    let settled = false;

    const cleanup = (): void => {
      image.onload = null;
      image.onerror = null;
      signal?.removeEventListener('abort', handleAbort);
      URL.revokeObjectURL(objectUrl);
    };
    const settle = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const handleAbort = (): void => {
      image.removeAttribute('src');
      settle(() => reject(createAbortError()));
    };

    image.onload = () => settle(() => resolve(image));
    image.onerror = () => settle(() => reject(new Error('Image element rejected the WebP frame')));
    signal?.addEventListener('abort', handleAbort);
    if (signal?.aborted) {
      handleAbort();
      return;
    }
    image.src = objectUrl;
  });
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError();
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('Animated WebP decoding was aborted', 'AbortError');
  }
  const error = new Error('Animated WebP decoding was aborted');
  error.name = 'AbortError';
  return error;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return typeof error === 'string' ? error : '';
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null &&
    'name' in error && error.name === 'AbortError';
}
