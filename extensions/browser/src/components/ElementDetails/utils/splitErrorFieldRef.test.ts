import { describe, it, expect } from 'vitest';
import { splitErrorFieldRef } from './splitErrorFieldRef';

describe('splitErrorFieldRef', () => {
  it('splits comma-separated Hosanna field refs', () => {
    expect(splitErrorFieldRef('styleKey,fontStyleKey')).toEqual(['styleKey', 'fontStyleKey']);
  });

  it('trims segments and drops empties', () => {
    expect(splitErrorFieldRef(' a , b , ')).toEqual(['a', 'b']);
  });

  it('returns empty for undefined or empty', () => {
    expect(splitErrorFieldRef(undefined)).toEqual([]);
    expect(splitErrorFieldRef('')).toEqual([]);
  });

  it('handles single field', () => {
    expect(splitErrorFieldRef('text')).toEqual(['text']);
  });
});
