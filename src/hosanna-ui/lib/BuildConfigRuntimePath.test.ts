import { describe, expect, it } from 'vitest';
import { getBuildConfigRuntimePath } from './BuildConfigRuntimePath';

describe('getBuildConfigRuntimePath', () => {
  it('returns the canonical package path when no query is present', () => {
    expect(getBuildConfigRuntimePath('')).toBe('pkg:/assets/meta/build-config.json');
  });

  it('preserves build config env and profile query params', () => {
    expect(getBuildConfigRuntimePath('?profile=no-spinner&env=dev&ignored=true')).toBe(
      'pkg:/assets/meta/build-config.json?env=dev&profile=no-spinner'
    );
  });

  it('preserves build config env and profile launch args', () => {
    expect(getBuildConfigRuntimePath({ launchArgs: { profile: 'no-spinner', env: 'dev', ignored: 'true' } })).toBe(
      'pkg:/assets/meta/build-config.json?env=dev&profile=no-spinner'
    );
  });

  it('does not read browser location by default on non-web platforms', () => {
    const originalWeb = (globalThis as { __WEB__?: boolean }).__WEB__;
    (globalThis as { __WEB__?: boolean }).__WEB__ = false;
    delete (globalThis as { location?: unknown }).location;

    expect(getBuildConfigRuntimePath()).toBe('pkg:/assets/meta/build-config.json');

    (globalThis as { __WEB__?: boolean }).__WEB__ = originalWeb;
  });
});
