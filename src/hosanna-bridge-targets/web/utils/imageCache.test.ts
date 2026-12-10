import { describe, it, expect, beforeEach } from 'vitest';
import { imageCache } from './imageCache';

describe('ImageCache', () => {
  beforeEach(() => {
    imageCache.clear();
  });

  describe('add', () => {
    it('should add an image to the cache', () => {
      const imageData = { dataUrl: 'data:image/png;base64,xyz', description: 'Test Image' };
      imageCache.add('image1', imageData);
      expect(imageCache.has('image1')).toBe(true);
    });
  });

  describe('get', () => {
    it('should retrieve an image from the cache', () => {
      const imageData = { dataUrl: 'data:image/png;base64,xyz', description: 'Test Image' };
      imageCache.add('image1', imageData);
      const retrievedData = imageCache.get('image1');
      expect(retrievedData).toEqual(imageData);
    });

    it('should return undefined for a non-existent image', () => {
      const data = imageCache.get('nonExistentImage');
      expect(data).toBeUndefined();
    });
  });

  describe('has', () => {
    it('should check if an image is in the cache', () => {
      const imageData = { dataUrl: 'data:image/png;base64,xyz', description: 'Test Image' };
      imageCache.add('image1', imageData);
      expect(imageCache.has('image1')).toBe(true);
      expect(imageCache.has('nonExistentImage')).toBe(false);
    });
  });

  describe('remove', () => {
    it('should remove an image from the cache', () => {
      const imageData = { dataUrl: 'data:image/png;base64,xyz', description: 'Test Image' };
      imageCache.add('image1', imageData);
      imageCache.remove('image1');
      expect(imageCache.has('image1')).toBe(false);
    });
  });

  describe('clear', () => {
    it('should clear the entire cache', () => {
      const imageData1 = { dataUrl: 'data:image/png;base64,xyz', description: 'Test Image 1' };
      const imageData2 = { dataUrl: 'data:image/png;base64,abc', description: 'Test Image 2' };
      imageCache.add('image1', imageData1);
      imageCache.add('image2', imageData2);
      imageCache.clear();
      expect(imageCache.has('image1')).toBe(false);
      expect(imageCache.has('image2')).toBe(false);
    });
  });
});
