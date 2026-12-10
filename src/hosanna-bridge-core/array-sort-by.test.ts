import { describe, expect, it } from 'vitest';
import { installArraySortByPolyfill } from './array-sort-by';

installArraySortByPolyfill();

describe('Array.SortBy', () => {
  it('sorts number fields in place and returns void', () => {
    const items = [{ rank: 20 }, { rank: 3 }, { rank: 11 }];
    const result = items.SortBy('rank');

    expect(result).toBeUndefined();
    expect(items).toEqual([{ rank: 3 }, { rank: 11 }, { rank: 20 }]);
  });

  it('supports reverse and case-insensitive flags', () => {
    const items = [{ title: 'beta' }, { title: 'Alpha' }, { title: 'gamma' }];

    items.SortBy('title', 'ir');

    expect(items.map((item) => item.title)).toEqual(['gamma', 'beta', 'Alpha']);
  });

  it('is stable when field values compare equally', () => {
    const items = [
      { id: 'first', title: 'ALPHA' },
      { id: 'second', title: 'alpha' },
      { id: 'third', title: 'BETA' },
    ];

    items.SortBy('title', 'i');

    expect(items.map((item) => item.id)).toEqual(['first', 'second', 'third']);
  });

  it('leaves the array unchanged for invalid flags', () => {
    const items = [{ rank: 2 }, { rank: 1 }];

    items.SortBy('rank', 'ii' as never);

    expect(items).toEqual([{ rank: 2 }, { rank: 1 }]);
  });

  it('installs a non-enumerable method', () => {
    expect(Object.prototype.propertyIsEnumerable.call(Array.prototype, 'SortBy')).toBe(false);
    expect(Object.keys([])).not.toContain('SortBy');
  });
});
