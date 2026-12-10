import { describe, it, expect } from 'vitest';
import { getElementType } from './elementTypeUtils';

describe('getElementType', () => {
  it('should return empty string for null or undefined element', () => {
    expect(getElementType(null)).toBe('');
    expect(getElementType(undefined)).toBe('');
  });

  it('should return the explicit type if element has type property', () => {
    const element = { type: 'fragment', id: 'test' };
    expect(getElementType(element)).toBe('fragment');

    const element2 = { type: 'row', id: 'test2' };
    expect(getElementType(element2)).toBe('row');

    const element3 = { type: 'cell', id: 'test3' };
    expect(getElementType(element3)).toBe('cell');
  });

  it('should return "fragment-view" for elements with isFragmentChild property set to true', () => {
    const element = {
      id: 'poster',
      hid: '_sg_472',
      label: 'WebSGPoster',
      isFragmentChild: true
    };
    expect(getElementType(element)).toBe('fragment-view');
  });

  it('should return explicit type even if isFragmentChild is true', () => {
    const element = {
      type: 'custom-type',
      id: 'test',
      isFragmentChild: true
    };
    expect(getElementType(element)).toBe('custom-type');
  });

  it('should return empty string for elements without type or isFragmentChild', () => {
    const element = {
      id: 'poster',
      hid: '_sg_472',
      label: 'WebSGPoster'
    };
    expect(getElementType(element)).toBe('');
  });

  it('should handle type as number (convert to string)', () => {
    const element = { type: 123, id: 'test' };
    expect(getElementType(element)).toBe('123');
  });

  it('should handle type as boolean (convert to string)', () => {
    const element = { type: true, id: 'test' };
    expect(getElementType(element)).toBe('true');
  });
});
