/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * A class to manage caching of images using a Map.
 *
 * @class ImageCache
 * @classdesc This class provides methods to add, retrieve, check, remove, and clear images in the cache.
 *
 * @method constructor
 * @description Creates an instance of ImageCache.
 *
 * @method add
 * @description Adds an image to the cache.
 * @param {string} imageKey - The key to identify the image.
 * @param {ImageData} imageData - The data of the image.
 *
 * @method get
 * @description Retrieves an image from the cache.
 * @param {string} imageKey - The key to identify the image.
 * @returns {ImageData | undefined} The data of the image, or undefined if the image is not in the cache.
 *
 * @method has
 * @description Checks if an image is in the cache.
 * @param {string} imageKey - The key to identify the image.
 * @returns {boolean} True if the image is in the cache, false otherwise.
 *
 * @method remove
 * @description Removes an image from the cache.
 * @param {string} imageKey - The key to identify the image.
 *
 * @method clear
 * @description Clears the entire cache.
 */

export interface CachedImageData {
  dataUrl: string;
  [key: string]: any;
}

class ImageCache {
  private cache: Map<string, CachedImageData>;

  constructor() {
    this.cache = new Map<string, CachedImageData>();
  }

  add(imageKey: string, imageData: CachedImageData): void {
    if (!this.cache.has(imageKey)) {
      this.cache.set(imageKey, imageData);
    }
  }

  get(imageKey: string): CachedImageData | undefined {
    return this.cache.get(imageKey);
  }

  has(imageKey: string): boolean {
    return this.cache.has(imageKey);
  }

  remove(imageKey: string): void {
    this.cache.delete(imageKey);
  }

  clear(): void {
    this.cache.clear();
  }
}

export const imageCache = new ImageCache();
