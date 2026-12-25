import { describe, expect, it } from 'vitest';
import { SUPPORTED_ARRAY_INSTANCE_METHODS, SUPPORTED_OBJECT_STATIC_METHODS } from './api-allowlists';

describe('supported array API metadata', () => {
  it('exposes Roku native SortBy to compiler and lint consumers', () => {
    expect(SUPPORTED_ARRAY_INSTANCE_METHODS).toContain('SortBy');
  });
});

describe('supported Object statics', () => {
  it('allows direct identity comparisons and keeps unsupported methods out', () => {
    expect(SUPPORTED_OBJECT_STATIC_METHODS).toContain('is');
    expect(SUPPORTED_OBJECT_STATIC_METHODS).not.toContain('freeze');
  });
});
