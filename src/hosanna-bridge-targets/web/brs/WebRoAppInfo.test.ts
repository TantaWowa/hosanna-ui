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

// Ultra 4850X, OS 16.0.4. Numeric GetVersion is independent of the
// case-sensitive, untrimmed strings GetValue reads from the same ZIP.
it('keeps sideload identity separate from arbitrary manifest entries', () => {
  const info = new WebRoAppInfo(
    [
      'title=MiXeD Test',
      'major_version=02',
      'minor_version=03',
      'build_version=0016',
      'id=custom',
      'version=5.0.0',
      'MiXeD_Key=  A=b-Cd  ',
      'Space =before',
      ' leading=left',
      'repeat=First',
      'repeat=Second',
      'MixedTest=Alpha',
      'mixedtest=Beta',
    ].join('\r\n')
  );
  expect(info.GetTitle()).toBe('MiXeD Test');
  expect(info.GetVersion()).toBe('2.3.16');
  expect(info.GetValue('major_version')).toBe('02');
  expect(info.GetValue('version')).toBe('5.0.0');
  expect(info.GetValue('MiXeD_Key')).toBe('  A=b-Cd  ');
  expect(info.GetValue('mixed_key')).toBe('');
  expect(info.GetValue('Space ')).toBe('before');
  expect(info.GetValue(' leading')).toBe('left');
  expect(info.GetValue('repeat')).toBe('Second');
  expect(info.GetValue('MixedTest')).toBe('Alpha');
  expect(info.GetValue('mixedtest')).toBe('Beta');
  expect(info.GetValue('constructor')).toBe('');
  expect(info.GetValue('id')).toBe('custom');
  expect(info.GetID()).toBe('dev');
  expect(info.IsDev()).toBe(true);
  expect(info.GetDevID()).toBe('dev');
});
