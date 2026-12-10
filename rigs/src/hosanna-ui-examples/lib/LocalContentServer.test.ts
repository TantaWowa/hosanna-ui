import { describe, expect, it } from 'vitest';
import {
  getLocalContentServerUrl,
  LOCAL_CONTENT_SERVER_PORT,
} from './LocalContentServer';

describe('LocalContentServer', () => {
  it('builds a device-reachable URL from the configured server IP', () => {
    expect(
      getLocalContentServerUrl('192.0.2.20', '/rive/demo.riv')
    ).toBe(`http://192.0.2.20:${LOCAL_CONTENT_SERVER_PORT}/rive/demo.riv`);
  });

  it('preserves an explicitly configured protocol and port', () => {
    expect(
      getLocalContentServerUrl('http://localhost:6170/', 'rive/demo.riv')
    ).toBe('http://localhost:6170/rive/demo.riv');
  });

  it('explains how to fix a missing server IP', () => {
    expect(() => getLocalContentServerUrl(undefined, 'rive/demo.riv')).toThrow(
      'build-config serverIp is required'
    );
  });
});
