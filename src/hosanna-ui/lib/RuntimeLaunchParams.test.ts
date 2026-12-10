import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getRuntimeLaunchParam,
  getRuntimeLaunchParams,
  resolveHosannaTestLaunchMetadata,
} from './RuntimeLaunchParams';

describe('RuntimeLaunchParams', () => {
  const originalWeb = (globalThis as { __WEB__?: boolean }).__WEB__;

  beforeEach(() => {
    vi.restoreAllMocks();
    delete (globalThis as { location?: unknown }).location;
    delete (globalThis as Record<string, unknown>)['__HS_WEB_LAUNCH_SEARCH'];
    delete (globalThis as Record<string, unknown>)['__VITE_HOSANNA_TEST_MODE'];
    delete (globalThis as Record<string, unknown>)['__VITE_HOSANNA_TEST_RUN_ID'];
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)['__VITE_HOSANNA_TEST_MODE'];
    delete (globalThis as Record<string, unknown>)['__VITE_HOSANNA_TEST_RUN_ID'];
    (globalThis as { __WEB__?: boolean }).__WEB__ = originalWeb;
  });

  it('returns launch arg values without reading browser location on non-web platforms', () => {
    (globalThis as { __WEB__?: boolean }).__WEB__ = false;

    expect(getRuntimeLaunchParam('profile', { profile: 'roku-dev' })).toBe('roku-dev');
    expect(getRuntimeLaunchParam('profile')).toBeUndefined();
  });

  it('ignores empty, object, and array values', () => {
    expect(getRuntimeLaunchParams(['empty', 'object', 'array', 'valid'], {
      empty: '',
      object: { value: 'ignored' },
      array: ['ignored'],
      valid: true,
    })).toEqual({ valid: 'true' });
  });

  it('falls back to web query params only on web', () => {
    (globalThis as { __WEB__?: boolean }).__WEB__ = true;
    (globalThis as { location?: { search: string } }).location = { search: '?env=dev&profile=no-spinner' };

    expect(getRuntimeLaunchParam('env')).toBe('dev');
    expect(getRuntimeLaunchParams(['env', 'profile'])).toEqual({
      env: 'dev',
      profile: 'no-spinner',
    });
  });

  it('uses the current web launch search before browser location', () => {
    (globalThis as { __WEB__?: boolean }).__WEB__ = true;
    (globalThis as Record<string, unknown>)['__HS_WEB_LAUNCH_SEARCH'] = 'env=qa';
    (globalThis as { location?: { search: string } }).location = { search: '?env=dev' };

    expect(getRuntimeLaunchParam('env')).toBe('qa');
  });

  it('resolves test metadata with launch args, query, then globals precedence', () => {
    (globalThis as { __WEB__?: boolean }).__WEB__ = true;
    (globalThis as Record<string, unknown>)['__HS_WEB_LAUNCH_SEARCH'] =
      '?hsTestMode=true&hsTestRunId=query-run';
    (globalThis as Record<string, unknown>)['__VITE_HOSANNA_TEST_MODE'] = 'true';
    (globalThis as Record<string, unknown>)['__VITE_HOSANNA_TEST_RUN_ID'] = 'global-run';

    expect(resolveHosannaTestLaunchMetadata()).toEqual({
      testMode: true,
      testRunId: 'query-run',
    });
    expect(resolveHosannaTestLaunchMetadata({
      hsTestMode: false,
      hsTestRunId: ' launch-run ',
    })).toEqual({
      testMode: false,
      testRunId: 'launch-run',
    });
  });

  it('resolves native launch metadata without reading browser globals', () => {
    (globalThis as { __WEB__?: boolean }).__WEB__ = false;
    Object.defineProperty(globalThis, '__VITE_HOSANNA_TEST_MODE', {
      configurable: true,
      get: () => {
        throw new Error('browser globals are unavailable');
      },
    });
    Object.defineProperty(globalThis, '__VITE_HOSANNA_TEST_RUN_ID', {
      configurable: true,
      get: () => {
        throw new Error('browser globals are unavailable');
      },
    });

    expect(resolveHosannaTestLaunchMetadata({
      hsTestMode: true,
      hsTestRunId: 'roku-device-run',
    })).toEqual({
      testMode: true,
      testRunId: 'roku-device-run',
    });
  });
});
