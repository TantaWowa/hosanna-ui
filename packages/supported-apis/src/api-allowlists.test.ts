import { describe, expect, it } from 'vitest';
import { SUPPORTED_ARRAY_INSTANCE_METHODS } from './api-allowlists';

describe('supported array API metadata', () => {
  it('exposes Roku native SortBy to compiler and lint consumers', () => {
    expect(SUPPORTED_ARRAY_INSTANCE_METHODS).toContain('SortBy');
  });
});
