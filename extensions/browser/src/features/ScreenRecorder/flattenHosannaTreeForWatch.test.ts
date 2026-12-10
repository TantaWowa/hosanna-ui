import { describe, it, expect } from 'vitest';
import type { ShortTreeNodeType } from '../../types';
import {
  flattenHosannaTreeForWatch,
  filterWatchPickRows,
  filterHosannaShortTreeForQuery,
  collectShortTreePathKeys,
  defaultExpandedPathKeys,
  countShortTreeNodes,
  hosannaTreeNodeSegment,
  hosannaTreeBreadcrumbPath,
} from './flattenHosannaTreeForWatch';

describe('flattenHosannaTreeForWatch', () => {
  it('returns empty for null root', () => {
    expect(flattenHosannaTreeForWatch(null)).toEqual([]);
  });

  it('dedupes by _hid and walks children', () => {
    const tree: ShortTreeNodeType = {
      id: 'root',
      _hid: '1',
      label: 'Root',
      isCompositeView: false,
      children: [
        {
          id: 'a',
          _hid: '2',
          label: 'Btn A',
          isCompositeView: false,
          children: [],
        },
        {
          id: 'b',
          _hid: '2',
          label: 'Dup hid',
          isCompositeView: false,
          children: [],
        },
        {
          id: 'c',
          _hid: '3',
          label: '',
          isCompositeView: false,
          children: [],
        },
      ],
    };
    const rows = flattenHosannaTreeForWatch(tree);
    expect(rows.map((r) => r._hid)).toEqual(['1', '2', '3']);
    expect(rows.find((r) => r._hid === '3')?.label).toBe('c');
  });
});

describe('filterWatchPickRows', () => {
  const rows = [
    { _hid: '10', id: 'saveBtn', label: 'Save' },
    { _hid: '20', id: 'hero', label: 'heroImage' },
  ];

  it('returns all when query empty', () => {
    expect(filterWatchPickRows(rows, '')).toEqual(rows);
    expect(filterWatchPickRows(rows, '   ')).toEqual(rows);
  });

  it('filters case-insensitively', () => {
    expect(filterWatchPickRows(rows, 'save').map((r) => r._hid)).toEqual(['10']);
    expect(filterWatchPickRows(rows, '20').map((r) => r.id)).toEqual(['hero']);
  });
});

describe('filterHosannaShortTreeForQuery', () => {
  const tree: ShortTreeNodeType = {
    id: 'app',
    _hid: '1',
    label: 'App',
    isCompositeView: false,
    children: [
      {
        id: 'home',
        _hid: '2',
        label: 'HomeScreen',
        isCompositeView: false,
        children: [
          { id: 'btnA', _hid: '10', label: 'Play', isCompositeView: false, children: [] },
        ],
      },
      {
        id: 'details',
        _hid: '3',
        label: 'DetailsScreen',
        isCompositeView: false,
        children: [
          { id: 'saveBtn', _hid: '20', label: 'Save', isCompositeView: false, children: [] },
        ],
      },
    ],
  };

  it('returns same root reference when query empty', () => {
    expect(filterHosannaShortTreeForQuery(tree, '')).toBe(tree);
    expect(filterHosannaShortTreeForQuery(tree, '   ')).toBe(tree);
  });

  it('keeps ancestor chain for descendant match', () => {
    const f = filterHosannaShortTreeForQuery(tree, 'saveBtn');
    expect(f).not.toBeNull();
    expect(f!.id).toBe('app');
    expect(f!.children).toHaveLength(1);
    expect(f!.children[0].id).toBe('details');
    expect(f!.children[0].children).toHaveLength(1);
    expect(f!.children[0].children[0].id).toBe('saveBtn');
  });

  it('returns null when nothing matches', () => {
    expect(filterHosannaShortTreeForQuery(tree, 'zzz')).toBeNull();
  });
});

describe('collectShortTreePathKeys / defaultExpandedPathKeys', () => {
  const tree: ShortTreeNodeType = {
    id: 'r',
    _hid: '1',
    label: 'R',
    isCompositeView: false,
    children: [
      { id: 'a', _hid: '2', label: 'A', isCompositeView: false, children: [] },
      {
        id: 'b',
        _hid: '3',
        label: 'B',
        isCompositeView: false,
        children: [{ id: 'c', _hid: '4', label: 'C', isCompositeView: false, children: [] }],
      },
    ],
  };

  it('collects all path keys', () => {
    const keys = collectShortTreePathKeys(tree);
    expect(keys).toContain('r');
    expect(keys).toContain('r.c0');
    expect(keys).toContain('r.c1');
    expect(keys).toContain('r.c1.c0');
    expect(keys.length).toBe(4);
  });

  it('default expanded is root plus direct children', () => {
    const s = defaultExpandedPathKeys(tree);
    expect(s.has('r')).toBe(true);
    expect(s.has('r.c0')).toBe(true);
    expect(s.has('r.c1')).toBe(true);
    expect(s.has('r.c1.c0')).toBe(false);
  });

  it('countShortTreeNodes', () => {
    expect(countShortTreeNodes(tree)).toBe(4);
  });
});

describe('hosannaTreeNodeSegment / hosannaTreeBreadcrumbPath', () => {
  it('prefers label over id', () => {
    const n: ShortTreeNodeType = {
      id: 'saveBtn',
      _hid: '20',
      label: 'Save',
      isCompositeView: false,
      children: [],
    };
    expect(hosannaTreeNodeSegment(n)).toBe('Save');
  });

  it('falls back to id', () => {
    const n: ShortTreeNodeType = {
      id: 'heroImage',
      _hid: '1',
      label: '',
      isCompositeView: false,
      children: [],
    };
    expect(hosannaTreeNodeSegment(n)).toBe('heroImage');
  });

  it('joins ancestors with separator', () => {
    const leaf: ShortTreeNodeType = {
      id: 'saveBtn',
      _hid: '20',
      label: 'Save',
      isCompositeView: false,
      children: [],
    };
    expect(hosannaTreeBreadcrumbPath(['App', 'DetailsScreen'], leaf)).toBe('App › DetailsScreen › Save');
  });
});
