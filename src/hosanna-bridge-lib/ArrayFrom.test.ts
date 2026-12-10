import { describe, it, expect } from 'vitest';

/**
 * Tests for Array.from() behavior, specifically testing the pattern
 * Array.from({ length: N }) which is used throughout the codebase.
 *
 * This test verifies that Array.from works correctly with array-like objects
 * that have a numeric length property, which gets transpiled to BrightScript
 * code that must handle type checking correctly.
 *
 * Bug: The BrightScript transpiler generates code that compares hs_Number()
 * result (which can be Integer) directly to string "NaN", causing type mismatch.
 * See: platforms/roku/src/components/hs_bridge_core.brs:2748
 */
describe('Array.from with length property', () => {
  it('should create array from object with numeric length property', () => {
    const result = Array.from({ length: 3 }, (_, i) => i);
    expect(result).toEqual([0, 1, 2]);
    expect(result.length).toBe(3);
  });

  it('should handle length of 0', () => {
    const result = Array.from({ length: 0 }, (_, i) => i);
    expect(result).toEqual([]);
    expect(result.length).toBe(0);
  });

  it('should handle length of 1', () => {
    const result = Array.from({ length: 1 }, (_, i) => `item-${i}`);
    expect(result).toEqual(['item-0']);
  });

  it('should handle large length values', () => {
    const result = Array.from({ length: 10 }, (_, i) => i * 2);
    expect(result).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
    expect(result.length).toBe(10);
  });

  it('should work with map function that creates objects', () => {
    const result = Array.from({ length: 3 }, (_, i) => ({
      id: `item-${i}`,
      index: i,
      value: i * 10,
    }));

    expect(result).toEqual([
      { id: 'item-0', index: 0, value: 0 },
      { id: 'item-1', index: 1, value: 10 },
      { id: 'item-2', index: 2, value: 20 },
    ]);
    expect(result.length).toBe(3);
  });

  it('should handle VariableCellWidthRig pattern', () => {
    const itemCount = 5;
    const items = Array.from({ length: itemCount }, (_, i) => ({
      id: `item-${i}-test`,
      title: `Item ${i + 1}`,
      color: '#ffff00',
    }));

    expect(items.length).toBe(5);
    expect(items[0]).toEqual({
      id: 'item-0-test',
      title: 'Item 1',
      color: '#ffff00',
    });
    expect(items[4]).toEqual({
      id: 'item-4-test',
      title: 'Item 5',
      color: '#ffff00',
    });
  });

  it('should handle length as number variable', () => {
    const length = 7;
    const result = Array.from({ length }, (_, i) => i);
    expect(result.length).toBe(7);
    expect(result).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('should work without map function (sparse array)', () => {
    // Array.from({ length: N }) without mapFn creates array with undefined elements
    const result = Array.from({ length: 3 });
    expect(result.length).toBe(3);
    // In JavaScript, these are undefined, but the important thing is it doesn't crash
    expect(result).toHaveLength(3);
  });

  it('should handle dynamic length values from calculations', () => {
    const baseCount = 3;
    const multiplier = 2;
    const calculatedLength = baseCount * multiplier;
    const result = Array.from({ length: calculatedLength }, (_, i) => i);

    expect(result.length).toBe(6);
    expect(result).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('should handle length from function return value', () => {
    const getLength = () => 4;
    const result = Array.from({ length: getLength() }, (_, i) => `x${i}`);
    expect(result).toEqual(['x0', 'x1', 'x2', 'x3']);
  });
});
