import { IMargins } from '@hs-src/hosanna-bridge-core/brs-api';
import { parseColorToRGBA } from './colorUtils';
import { imageCache } from './imageCache';

/**
 * Modifies an image by blending it with a specified color.
 *
 * @param {string} imageSrc - The source URL of the image to be modified.
 * @param {string} blendColor - The color to blend with the image, in a format that can be parsed to RGBA.
 * @param {(dataUrl: string) => void} onSuccessCallback - A callback function that is called with the resulting data URL of the modified image.
 * @param {(message: string) => void} [onErrorCallback] - An optional callback function that is called with an error message if the color format is invalid or if there is an error during image manipulation.
 */
export function modifyImageByBlendColor(imageSrc: string, blendColor: string, onSuccessCallback: (dataUrl: string) => void, onErrorCallback?: (message: string) => void) {
  const parsedColor = parseColorToRGBA(blendColor);
  if (!parsedColor) {
    if (onErrorCallback) onErrorCallback('Invalid color format');
    return;
  }

  const cacheKey = JSON.stringify({ imageSrc, color: parsedColor });
  const cachedImage = imageCache.get(cacheKey);
  if (cachedImage) {
    onSuccessCallback(cachedImage.dataUrl);
    return;
  }

  manipulateImagePixels({
    imageSrc,
    redChannelHandler: (value) => Math.round(parsedColor.red * value / 255),
    greenChannelHandler: (value) => Math.round(parsedColor.green * value / 255),
    blueChannelHandler: (value) => Math.round(parsedColor.blue * value / 255),
    alphaChannelHandler: (value) => Math.round(parsedColor.alpha * value),
    onSuccessCallback,
    onErrorCallback,
    cacheKey,
  });
}

export interface IImageManipulationOptions {
  imageSrc: string,
  redChannelHandler: (value: number) => number,
  greenChannelHandler: (value: number) => number,
  blueChannelHandler: (value: number) => number,
  alphaChannelHandler: (value: number) => number,
  onSuccessCallback: (dataUrl: string) => void,
  onErrorCallback?: (message: string) => void,
  cacheKey?: string,
}

/**
 * Manipulates the pixels of an image based on the provided handlers for each color channel and alpha channel.
 *
 * @param {IImageManipulationOptions} options - The options for image manipulation.
 * @param {string} options.imageSrc - The source URL of the image to be manipulated.
 * @param {(value: number) => number} options.redChannelHandler - Function to handle the red channel values.
 * @param {(value: number) => number} options.greenChannelHandler - Function to handle the green channel values.
 * @param {(value: number) => number} options.blueChannelHandler - Function to handle the blue channel values.
 * @param {(value: number) => number} options.alphaChannelHandler - Function to handle the alpha channel values.
 * @param {(dataUrl: string) => void} options.onSuccessCallback - Callback function to handle the success case, receiving the manipulated image as a data URL.
 * @param {(message: string) => void} [options.onErrorCallback] - Optional callback function to handle errors.
 * @param {string} [options.cacheKey] - Optional cache key to store and retrieve the manipulated image.
 */
export function manipulateImagePixels(options: IImageManipulationOptions) {
  const { imageSrc, redChannelHandler, greenChannelHandler, blueChannelHandler, alphaChannelHandler, onErrorCallback, onSuccessCallback, cacheKey } = options;
  const image = new Image();
  image.src = imageSrc;
  image.onload = () => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
      if (onErrorCallback) onErrorCallback('Failed to get 2d context');
      return
    }
    canvas.width = image.width;
    canvas.height = image.height;
    context.drawImage(image, 0, 0);
    // Get the image data
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    // Manipulate the pixel data
    for (let i = 0; i < data.length; i += 4) {
      data[i] = redChannelHandler(data[i]);            // Red
      data[i + 1] = greenChannelHandler(data[i + 1]);  // Green
      data[i + 2] = blueChannelHandler(data[i + 2]);   // Blue
      data[i + 3] = alphaChannelHandler(data[i + 3]);  // Alpha
    }
    // Put the modified image data back on the canvas
    context.putImageData(imageData, 0, 0);
    const dataUrl = canvas.toDataURL()
    if (cacheKey) imageCache.add(cacheKey, { dataUrl });
    onSuccessCallback(dataUrl);
  };

  image.onerror = () => {
    if (onErrorCallback) onErrorCallback('Failed to get 2d context');
  };
}

/**
 * Parses a NinePatch image and extracts stretchable regions and content padding.
 *
 * @param {string} imageSrc - The source URL of the image to be parsed.
 * @param {(result: { dataUrl: string, contentPadding: IMargins, croppedImageWidth: number, croppedImageHeight: number, regions: IMargins }) => void} onSuccessCallback - A callback function that is called when the image is successfully parsed.
 * @param {() => void} [onErrorCallback] - An optional callback function that is called when an error occurs.
 */
export interface INinePatchParseResult {
  dataUrl: string,
  contentPadding: IMargins,
  croppedImageWidth: number,
  croppedImageHeight: number,
  regions: IMargins
}

type NinePatchParseCallbacks = {
  onSuccessCallbacks: Array<(result: INinePatchParseResult) => void>;
  onErrorCallbacks: Array<() => void>;
};

const ninePatchParseInflight = new Map<string, NinePatchParseCallbacks>();

export function parseNinePatch(imageSrc: string, onSuccessCallback: (result: INinePatchParseResult) => void, onErrorCallback?: () => void) {
  const cacheKey = JSON.stringify({ imageSrc });
  const cachedImage = imageCache.get(cacheKey);
  if (cachedImage) {
    onSuccessCallback({
      dataUrl: cachedImage.dataUrl,
      contentPadding: cachedImage.contentPadding,
      croppedImageWidth: cachedImage.croppedImageWidth,
      croppedImageHeight: cachedImage.croppedImageHeight,
      regions: cachedImage.regions,
    });
    return;
  }

  const inflight = ninePatchParseInflight.get(cacheKey);
  if (inflight) {
    inflight.onSuccessCallbacks.push(onSuccessCallback);
    if (onErrorCallback) {
      inflight.onErrorCallbacks.push(onErrorCallback);
    }
    return;
  }

  ninePatchParseInflight.set(cacheKey, {
    onSuccessCallbacks: [onSuccessCallback],
    onErrorCallbacks: onErrorCallback ? [onErrorCallback] : [],
  });

  const notifySuccess = (result: INinePatchParseResult): void => {
    const callbacks = ninePatchParseInflight.get(cacheKey);
    ninePatchParseInflight.delete(cacheKey);
    if (!callbacks) {
      onSuccessCallback(result);
      return;
    }
    for (const callback of callbacks.onSuccessCallbacks) {
      callback(result);
    }
  };

  const notifyError = (): void => {
    const callbacks = ninePatchParseInflight.get(cacheKey);
    ninePatchParseInflight.delete(cacheKey);
    if (!callbacks) {
      if (onErrorCallback) onErrorCallback();
      return;
    }
    for (const callback of callbacks.onErrorCallbacks) {
      callback();
    }
  };

  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = imageSrc;

  image.onload = () => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
      notifyError();
      return
    }
    canvas.width = image.width;
    canvas.height = image.height;
    context.drawImage(image, 0, 0);

    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    const stretchRegion: IMargins = {
      left: -1, right: -1, top: -1, bottom: -1,
    };

    const contentPadding: IMargins = {
      left: -1, right: -1, top: -1, bottom: -1,
    };

    // Parse top border for horizontal stretchable regions
    for (let x = 1; x < canvas.width - 1; x++) {
      const index = (x + 0 * canvas.width) * 4;
      if (data[index + 3] > 0) { // Check alpha channel
        if (stretchRegion.left === -1) {
          stretchRegion.left = x;
        }
        stretchRegion.right = x;
      }
    }

    // Parse left border for vertical stretchable regions
    for (let y = 1; y < canvas.height - 1; y++) {
      const index = (0 + y * canvas.width) * 4;
      if (data[index + 3] > 0) { // Check alpha channel
        if (stretchRegion.top === -1) {
          stretchRegion.top = y;
        }
        stretchRegion.bottom = y;
      }
    }

    // Parse right border for vertical content padding
    for (let y = 1; y < canvas.height - 1; y++) {
      const index = (canvas.width - 1 + y * canvas.width) * 4;
      if (data[index + 3] > 0) { // Check alpha channel
        if (contentPadding.top === -1) {
          contentPadding.top = y - 1;
        }
        contentPadding.bottom = canvas.height - 2 - y;
      }
    }

    // Parse bottom border for horizontal content padding
    for (let x = 1; x < canvas.width - 1; x++) {
      const index = (x + (canvas.height - 1) * canvas.width) * 4;
      if (data[index + 3] > 0) { // Check alpha channel
        if (contentPadding.left === -1) {
          contentPadding.left = x - 1;
        }
        contentPadding.right = canvas.width - 2 - x;
      }
    }

    const dataUrl = getCroppedImageUrl(canvas, { left: 1, right: 1, top: 1, bottom: 1 });
    const result = {
      dataUrl,
      contentPadding,
      croppedImageWidth: canvas.width - 2,
      croppedImageHeight: canvas.height - 2,
      regions: {
        left: stretchRegion.left - 1,
        right: canvas.width - 2 - stretchRegion.right,
        top: stretchRegion.top - 1,
        bottom: canvas.height - 2 - stretchRegion.bottom
      }
    };

    imageCache.add(cacheKey, result);
    notifySuccess(result);
  };

  image.onerror = () => {
    notifyError();
  };
}

/**
 * Crops an image from a given canvas element based on specified margins and returns the cropped image as a data URL.
 *
 * @param {HTMLCanvasElement} canvas - The canvas element containing the image to be cropped.
 * @param {IMargins} margins - The margins specifying the cropping boundaries.
 * @param {number} margins.left - The left margin for cropping.
 * @param {number} margins.right - The right margin for cropping.
 * @param {number} margins.top - The top margin for cropping.
 * @param {number} margins.bottom - The bottom margin for cropping.
 * @returns {string} The data URL of the cropped image.
 */
function getCroppedImageUrl(canvas: HTMLCanvasElement, margins: IMargins): string {
  const croppedCanvas = document.createElement('canvas');
  const croppedContext = croppedCanvas.getContext('2d');
  if (!croppedContext) {
    return '';
  }
  const { left, right, top, bottom } = margins;
  const newWidth = canvas.width - left - right;
  const newHeight = canvas.height - top - bottom;
  croppedCanvas.width = newWidth;
  croppedCanvas.height = newHeight;
  croppedContext.drawImage(canvas, left, top, newWidth, newHeight, 0, 0, newWidth, newHeight);
  return croppedCanvas.toDataURL();
}
