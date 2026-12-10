import { describe, it, expect, beforeAll, vi } from 'vitest';
import { WebRoAppInfo } from './WebRoAppInfo';

describe('WebRoAppInfo', () => {
  const manifest = {
    id: 'test-id',
    version: '1.2.3',
    title: 'Test Title',
    subtitle: 'Test Subtitle',
  };
  const developerId = 'test-dev-id';
  const appInfo = new WebRoAppInfo(manifest, developerId);

  beforeAll(() => {
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('GetID', () => {
    it('should return the correct ID', () => {
      expect(appInfo.GetID()).toBe('test-id');
    });
  });

  describe('IsDev', () => {
    it('should return true if the app is sideloaded', () => {
      const devAppInfo = new WebRoAppInfo({}, 'dev');
      expect(devAppInfo.IsDev()).toBe(true);
    });

    it('should return false if the app is not sideloaded', () => {
      expect(appInfo.IsDev()).toBe(false);
    });
  });

  describe('GetDevID', () => {
    it('should return the correct developer ID', () => {
      expect(appInfo.GetDevID()).toBe('test-dev-id');
    });
  });

  describe('GetVersion', () => {
    it('should return the correct version', () => {
      expect(appInfo.GetVersion()).toBe('1.2.3');
    });
  });

  describe('GetTitle', () => {
    it('should return the correct title', () => {
      expect(appInfo.GetTitle()).toBe('Test Title');
    });
  });

  describe('GetSubtitle', () => {
    it('should return the correct subtitle', () => {
      expect(appInfo.GetSubtitle()).toBe('Test Subtitle');
    });
  });

  describe('GetValue', () => {
    it('should return the correct value for a given key', () => {
      expect(appInfo.GetValue('title')).toBe('Test Title');
    });

    it('should return an empty string for a non-existent key', () => {
      expect(appInfo.GetValue('nonExistentKey')).toBe('');
    });
  });
});
