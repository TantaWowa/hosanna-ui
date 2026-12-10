import { describe, it, expect, vi } from 'vitest';
import { isNoDebugHoverQueryParamSet, removeRegistry, updateRegistry } from './remote-debug-utils';

describe('isNoDebugHoverQueryParamSet', () => {
  it('returns true for noDebugHover=1 and noDebugHover=true', () => {
    expect(isNoDebugHoverQueryParamSet('?noDebugHover=1')).toBe(true);
    expect(isNoDebugHoverQueryParamSet('?foo=1&noDebugHover=true')).toBe(true);
  });

  it('returns false when absent or other values', () => {
    expect(isNoDebugHoverQueryParamSet('')).toBe(false);
    expect(isNoDebugHoverQueryParamSet('?other=1')).toBe(false);
    expect(isNoDebugHoverQueryParamSet('?noDebugHover=0')).toBe(false);
    expect(isNoDebugHoverQueryParamSet('?noDebugHover=no')).toBe(false);
  });
});

describe('remote registry keys', () => {
  it('preserves every character after the section separator when writing', () => {
    const registry = { write: vi.fn() };

    updateRegistry('sample-app.hosannaTest.minimumSupportedVersion', '99.0.0', registry as never);

    expect(registry.write).toHaveBeenCalledWith(
      'sample-app',
      'hosannaTest.minimumSupportedVersion',
      '99.0.0',
    );
  });

  it('preserves every character after the section separator when deleting', () => {
    const registry = { delete: vi.fn() };

    removeRegistry('sample-app.profile.settings.language', registry as never);

    expect(registry.delete).toHaveBeenCalledWith('sample-app', 'profile.settings.language');
  });
});
