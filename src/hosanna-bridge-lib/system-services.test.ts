import { describe, expect, it } from 'vitest';
import { createServiceFailure, createServiceSuccess } from './system-services';

describe('system service result helpers', () => {
  it('creates stable success results', () => {
    expect(createServiceSuccess({ path: 'tmp:/core-system.txt' })).toEqual({
      ok: true,
      value: { path: 'tmp:/core-system.txt' },
    });
  });

  it('creates stable failure results', () => {
    expect(createServiceFailure('unsupported', 'Network events are not available')).toEqual({
      ok: false,
      reason: 'unsupported',
      message: 'Network events are not available',
    });
  });
});
