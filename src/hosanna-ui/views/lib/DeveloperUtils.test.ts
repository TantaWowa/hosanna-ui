/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Critical platform mocks
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { BuildConfig } from './BuildConfig';
import { DeveloperUtils } from './DeveloperUtils';
import { HttpMethod } from '../../async/http-commands-api';

describe('BuildConfig', () => {
  it('loads build config and resolves nested values', () => {
    const buildConfig = new BuildConfig();
    vi.spyOn(buildConfig as any, 'notifyConfigurationChange').mockImplementation(() => { });

    buildConfig.loadConfig({
      remoteDebug: { host: 'localhost' },
      services: { baseUrl: 'https://api.example.com' },
    });

    expect(buildConfig.getConfig('remoteDebug.host')).toBe('localhost');
    expect(buildConfig.getConfig('missing.path', 'default')).toBe('default');
  });

  it('keeps false, zero and empty HTTP mock fields while defaulting omitted fields', () => {
    const config = new BuildConfig();
    config.loadConfig({ hsFetch: { mockResponses: {
      'GET,/empty': { enabled: true, ok: false, status: 0, statusText: '' },
      'GET,/defaults': { enabled: true },
      'GET,/explicit-null': { enabled: true, ok: null },
      'GET,/legacy': { enabled: true, ok: 'false' },
      'GET,/disabled': { enabled: false },
      'GET,/missing': undefined,
    } } });
    expect(config.getMockResponseForHttpRequest(HttpMethod.GET, '/empty')).toMatchObject({ ok: false, status: 0, statusText: '' });
    expect(config.getMockResponseForHttpRequest(HttpMethod.GET, '/defaults')).toMatchObject({ ok: true, status: 200, statusText: 'OK', headers: {} });
    expect(config.getMockResponseForHttpRequest(HttpMethod.GET, '/explicit-null')?.ok).toBe(true);
    expect(config.getMockResponseForHttpRequest(HttpMethod.GET, '/legacy')?.ok).toBe('false');
    expect(config.getMockResponseForHttpRequest(HttpMethod.GET, '/disabled')).toBeUndefined();
    expect(config.getMockResponseForHttpRequest(HttpMethod.GET, '/missing')).toBeUndefined();
  });

  it('keeps deprecated flag methods as wrappers', () => {
    const buildConfig = new BuildConfig();
    vi.spyOn(buildConfig as any, 'notifyConfigurationChange').mockImplementation(() => { });

    buildConfig.loadFlags({ remoteDebug: { host: 'localhost' } });

    expect(buildConfig.getFlag('remoteDebug.host')).toBe('localhost');
  });

  it('resolves remote app config targets using local candidate order', () => {
    const buildConfig = new BuildConfig();
    vi.spyOn(buildConfig as any, 'notifyConfigurationChange').mockImplementation(() => { });
    buildConfig.loadConfig({
      config: {
        baseUrl: 'https://cdn.example.com/hosanna/config/',
      },
    });

    expect(buildConfig.resolveRemoteAppConfigTarget({
      expression: 'phone',
      platform: 'web',
    })).toEqual({
      fileName: 'app.config.tv.json',
      url: 'https://cdn.example.com/hosanna/config/app.config.tv.json',
      fallbackUrls: [
        'https://cdn.example.com/hosanna/config/app.config.web.json',
        'https://cdn.example.com/hosanna/config/app.config.json',
      ],
      urls: [
        'https://cdn.example.com/hosanna/config/app.config.tv.json',
        'https://cdn.example.com/hosanna/config/app.config.web.json',
        'https://cdn.example.com/hosanna/config/app.config.json',
      ],
    });
  });
});

describe('DeveloperUtils mock http parsing', () => {
  let devUtils: DeveloperUtils;

  beforeEach(() => {
    devUtils = new DeveloperUtils();
  });

  it('parses hsFetch.mockResponses (regex) and looks up by URL', () => {
    devUtils['buildConfig'] = {
      services: {
        baseUrl: 'https://api.example.com/v0/',
        baseAuthUrl: 'https://auth.example.com/v1/'
      },
      hsFetch: {
        mockResponses: {
          'GET,.*profile/avatars.*': {
            enabled: true,
            ok: true,
            status: 200,
            statusText: 'OK',
            json: { message: 'Hello, World!' }
          },
          'POST,.*auth/refresh.*': {
            enabled: true,
            ok: false,
            status: 403,
            statusText: 'Forbidden',
            headers: { 'Content-Type': 'application/json' }
          }
        }
      }
    } as any;

    devUtils.parseMockHttpMethods();

    const res1 = devUtils.getMockResponseForHttpRequest(HttpMethod.GET, 'https://api.example.com/v0/profile/avatars');
    expect(res1).toBeTruthy();
    expect(res1?.ok).toBe(true);
    expect(res1?.status).toBe(200);
    expect(res1?.json).toEqual({ message: 'Hello, World!' });

    const res2 = devUtils.getMockResponseForHttpRequest(HttpMethod.POST, 'https://auth.example.com/v1/auth/refresh');
    expect(res2).toBeTruthy();
    expect(res2?.ok).toBe(false);
    expect(res2?.status).toBe(403);
    expect(res2?.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('matches when url includes origin and base paths', () => {
    devUtils['buildConfig'] = {
      services: {
        baseUrl: 'https://api.example.com/v0/',
        baseAuthUrl: 'https://auth.example.com/v1/'
      },
      hsFetch: {
        mockResponses: {
          'GET,.*profile/avatars.*': { enabled: true, ok: true, status: 200 },
          'POST,.*auth/refresh.*': { enabled: true, ok: true, status: 200 }
        }
      }
    } as any;

    devUtils.parseMockHttpMethods();

    // With origin + baseUrl
    const u1 = 'https://api.example.com/v0/profile/avatars';
    const res1 = devUtils.getMockResponseForHttpRequest(HttpMethod.GET, u1);
    expect(res1).toBeTruthy();

    // With origin + baseAuthUrl
    const u2 = 'https://auth.example.com/v1/auth/refresh';
    const res2 = devUtils.getMockResponseForHttpRequest(HttpMethod.POST, u2);
    expect(res2).toBeTruthy();
  });

  it('returns undefined when no mock matches', () => {
    devUtils['buildConfig'] = { hsFetch: { mockResponses: {} } } as any;
    devUtils.parseMockHttpMethods();
    const res = devUtils.getMockResponseForHttpRequest(HttpMethod.GET, '/nope');
    expect(res).toBeUndefined();
  });
});

describe('DeveloperUtils', () => {
  let developerUtils: DeveloperUtils;

  beforeEach(() => {
    developerUtils = new DeveloperUtils();
  });

  // loadFlags tests removed as out-of-date

  describe('getMockResponseForHttpRequest', () => {
    // removed out-of-date test

    it('should return undefined if no mock response is found', () => {
      const response = developerUtils.getMockResponseForHttpRequest(HttpMethod.GET, '/non-existent-url');
      expect(response).toBeUndefined();
    });
  });

  describe('getMockResponse', () => {
    it('should return the correct mock response for a given path', () => {
      const json = {
        mockResponses: {
          'test-path': {
            enabled: true,
            response: { data: 'test' }
          }
        }
      };

      // 👇 mock notifyConfigurationChange to do nothing
      vi.spyOn(developerUtils as any, 'notifyConfigurationChange').mockImplementation(() => { });

      developerUtils.loadFlags(json);
      const response = developerUtils.getMockResponse<{ data: string }>('mockResponses.test-path');
      expect(response).toBeDefined();
      expect(response?.data).toEqual('test');
    });

    it('should return correct mock response for a NESTED mock, like store.getCommands.Get', () => {
      const json = {
        mockResponses: {
          store: {
            getCommands: {
              Get: {
                enabled: true,
                response: { data: 'test' }
              }
            }
          }
        }
      };

      vi.spyOn(developerUtils as any, 'notifyConfigurationChange').mockImplementation(() => { });
      developerUtils.loadFlags(json);
      const response = developerUtils.getMockResponse<{ data: string }>('mockResponses.store.getCommands.Get');
      expect(response).toBeDefined();
      expect(response?.data).toEqual('test');
    });

    it('should return undefined if the mock response is not enabled', () => {
      const json = {
        mockResponses: {
          'test-path': {
            enabled: false,
            response: { data: 'test' }
          }
        }
      };

      vi.spyOn(developerUtils as any, 'notifyConfigurationChange').mockImplementation(() => { });
      developerUtils.loadFlags(json);
      const response = developerUtils.getMockResponse<{ data: string }>('mockResponses.test-path');
      expect(response).toBeUndefined();
    });

    it('should return undefined if no mock response is found', () => {
      const response = developerUtils.getMockResponse<{ data: string }>('mockResponses.non-existent-path');
      expect(response).toBeUndefined();
    });
  });
});
