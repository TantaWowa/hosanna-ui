import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { modifyImageByBlendColor, manipulateImagePixels, parseNinePatch } from './imageManipulationUtils';
import { imageCache } from './imageCache';

//FIX THIS TEST
describe.skip('imageManipulationUtils', () => {
  describe('modifyImageByBlendColor', () => {
    it('should call onSuccessCallback with a data URL when the color is valid', () => {
      const onSuccessCallback = vi.fn();
      const onErrorCallback = vi.fn();
      const imageSrc = 'test-image.png';
      const blendColor = '#ff0000';

      modifyImageByBlendColor(imageSrc, blendColor, onSuccessCallback, onErrorCallback);

      // Simulate image load
      const image = new Image();
      image.src = imageSrc;
      image.onload = () => {
        expect(onSuccessCallback).toHaveBeenCalled();
        expect(onErrorCallback).not.toHaveBeenCalled();
      };
    });

    it('should call onErrorCallback with an error message when the color is invalid', () => {
      const onSuccessCallback = vi.fn();
      const onErrorCallback = vi.fn();
      const imageSrc = 'test-image.png';
      const blendColor = 'invalid-color';

      modifyImageByBlendColor(imageSrc, blendColor, onSuccessCallback, onErrorCallback);

      expect(onErrorCallback).toHaveBeenCalledWith('Invalid color format');
      expect(onSuccessCallback).not.toHaveBeenCalled();
    });

    it('should call onSuccessCallback with cached image if available', () => {
      const imageSrc = 'test-image-src';
      const blendColor = '#FF0000';
      const cachedDataUrl = 'cached-data-url';
      const cacheKey = JSON.stringify({ imageSrc, color: { red: 255, green: 0, blue: 0, alpha: 1 } });
      imageCache.add(cacheKey, { dataUrl: cachedDataUrl });

      const onSuccessCallback = vi.fn();
      modifyImageByBlendColor(imageSrc, blendColor, onSuccessCallback);

      expect(onSuccessCallback).toHaveBeenCalledWith(cachedDataUrl);
    });
  });

  describe('manipulateImagePixels', () => {
    it('should manipulate image pixels and call onSuccessCallback with a data URL', () => {
      const onSuccessCallback = vi.fn();
      const onErrorCallback = vi.fn();
      const imageSrc = 'test-image.png';

      manipulateImagePixels({
        imageSrc,
        redChannelHandler: (value) => value,
        greenChannelHandler: (value) => value,
        blueChannelHandler: (value) => value,
        alphaChannelHandler: (value) => value,
        onSuccessCallback,
        onErrorCallback,
      });

      // Simulate image load
      const image = new Image();
      image.src = imageSrc;
      image.onload = () => {
        expect(onSuccessCallback).toHaveBeenCalled();
        expect(onErrorCallback).not.toHaveBeenCalled();
      };
    });

    it('should call onErrorCallback when failing to get 2d context', () => {
      const onSuccessCallback = vi.fn();
      const onErrorCallback = vi.fn();
      const imageSrc = 'test-image.png';

      manipulateImagePixels({
        imageSrc,
        redChannelHandler: (value) => value,
        greenChannelHandler: (value) => value,
        blueChannelHandler: (value) => value,
        alphaChannelHandler: (value) => value,
        onSuccessCallback,
        onErrorCallback,
      });

      // Simulate image error
      const image = new Image();
      image.src = imageSrc;
      image.onerror = () => {
        expect(onErrorCallback).toHaveBeenCalledWith('Failed to get 2d context');
        expect(onSuccessCallback).not.toHaveBeenCalled();
      };
    });
  });

  describe('parseNinePatch', () => {
    it('should parse NinePatch image and call onSuccessCallback with the result', () => {
      const onSuccessCallback = vi.fn();
      const onErrorCallback = vi.fn();
      const imageSrc = 'test-image.png';

      parseNinePatch(imageSrc, onSuccessCallback, onErrorCallback);

      // Simulate image load
      const image = new Image();
      image.src = imageSrc;
      image.onload = () => {
        expect(onSuccessCallback).toHaveBeenCalled();
        expect(onErrorCallback).not.toHaveBeenCalled();
      };
    });

    it('should call onErrorCallback when failing to get 2d context', () => {
      const onSuccessCallback = vi.fn();
      const onErrorCallback = vi.fn();
      const imageSrc = 'test-image.png';

      parseNinePatch(imageSrc, onSuccessCallback, onErrorCallback);

      // Simulate image error
      const image = new Image();
      image.src = imageSrc;
      image.onerror = () => {
        expect(onErrorCallback).toHaveBeenCalled();
        expect(onSuccessCallback).not.toHaveBeenCalled();
      };
    });

    it('should call onSuccessCallback with cached image if available', () => {
      const imageSrc = 'test-image-src';
      const cachedResult = {
        dataUrl: 'cached-data-url',
        contentPadding: { left: 1, right: 1, top: 1, bottom: 1 },
        croppedImageWidth: 100,
        croppedImageHeight: 100,
        regions: { left: 1, right: 1, top: 1, bottom: 1 },
      };
      const cacheKey = JSON.stringify({ imageSrc });
      imageCache.add(cacheKey, cachedResult);

      const onSuccessCallback = vi.fn();
      parseNinePatch(imageSrc, onSuccessCallback);

      expect(onSuccessCallback).toHaveBeenCalledWith(cachedResult);
    });
  });
});

describe('parseNinePatch in-flight cache', () => {
  const originalImage = global.Image;
  const originalCreateElement = document.createElement.bind(document);
  let imageInstances: Array<{
    width: number;
    height: number;
    crossOrigin: string;
    src: string;
    onload: (() => void) | null;
    onerror: (() => void) | null;
  }>;

  beforeEach(() => {
    imageCache.clear();
    imageInstances = [];

    global.Image = vi.fn(() => {
      const image = {
        width: 4,
        height: 4,
        crossOrigin: '',
        src: '',
        onload: null,
        onerror: null,
      };
      imageInstances.push(image);
      return image as unknown as HTMLImageElement;
    }) as unknown as typeof Image;

    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() !== 'canvas') {
        return originalCreateElement(tagName);
      }

      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: vi.fn(),
          getImageData: () => {
            const data = new Uint8ClampedArray(4 * 4 * 4);
            for (let i = 3; i < data.length; i += 4) {
              data[i] = 255;
            }
            return { data };
          },
          putImageData: vi.fn(),
        }),
        toDataURL: () => 'data:image/png;base64,cropped',
      };

      return canvas as unknown as HTMLCanvasElement;
    });
  });

  afterEach(() => {
    global.Image = originalImage;
    vi.restoreAllMocks();
  });

  it('parses a shared nine-patch URI once and notifies every waiter', () => {
    const firstSuccess = vi.fn();
    const secondSuccess = vi.fn();

    parseNinePatch('/assets/button.9.png', firstSuccess);
    parseNinePatch('/assets/button.9.png', secondSuccess);

    expect(global.Image).toHaveBeenCalledTimes(1);

    imageInstances[0].onload?.();

    expect(firstSuccess).toHaveBeenCalledTimes(1);
    expect(secondSuccess).toHaveBeenCalledTimes(1);
    expect(firstSuccess.mock.calls[0][0]).toEqual(secondSuccess.mock.calls[0][0]);

    const cachedSuccess = vi.fn();
    parseNinePatch('/assets/button.9.png', cachedSuccess);

    expect(global.Image).toHaveBeenCalledTimes(1);
    expect(cachedSuccess).toHaveBeenCalledWith(firstSuccess.mock.calls[0][0]);
  });

  it('shares nine-patch load errors with every waiter', () => {
    const firstError = vi.fn();
    const secondError = vi.fn();

    parseNinePatch('/assets/missing.9.png', vi.fn(), firstError);
    parseNinePatch('/assets/missing.9.png', vi.fn(), secondError);

    expect(global.Image).toHaveBeenCalledTimes(1);

    imageInstances[0].onerror?.();

    expect(firstError).toHaveBeenCalledTimes(1);
    expect(secondError).toHaveBeenCalledTimes(1);
  });
});
