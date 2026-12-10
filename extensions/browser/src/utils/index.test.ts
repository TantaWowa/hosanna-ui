/* eslint-disable no-constant-binary-expression */
import { describe, it, expect } from 'vitest';
import {
  findNodeById,
  findNodeByField,
  findNodeByPath,
  findCVElementByHid,
  findSgNodeByHidOrId,
  findSgNodeHidForHsSelection,
  propsToArray,
  camelCaseToTitleCase,
  cn
} from './index';
import type { TreeNodeData, ShortTreeNodeType } from '../types';
import type { CollectionViewItem } from '../types/store';

describe('findNodeById', () => {
  const mockTree: TreeNodeData = {
    id: 'root',
    _hid: 'root',
    itemType: 'root',
    label: 'Root Node',
    children: [
      {
        id: 'child1',
        _hid: 'child1',
        itemType: 'child',
        label: 'Child 1',
        children: [
          {
            id: 'grandchild1',
            _hid: 'grandchild1',
            itemType: 'grandchild',
            label: 'Grandchild 1',
            children: [],
            item: {
              state: {},
              allClassFields: {},
              summaryInfo: {}
            },
            errors: []
          }
        ],
        item: {
          state: {},
          allClassFields: {},
          summaryInfo: {}
        },
        errors: []
      },
      {
        id: 'child2',
        _hid: 'child2',
        itemType: 'child',
        label: 'Child 2',
        children: [],
        item: {
          state: {},
          allClassFields: {},
          summaryInfo: {}
        },
        errors: []
      }
    ],
    item: {
      state: {},
      allClassFields: {},
      summaryInfo: {}
    },
    errors: []
  };

  it('should find root node', () => {
    const result = findNodeById(mockTree, 'root');
    expect(result).toBe(mockTree);
  });

  it('should find direct child node', () => {
    const result = findNodeById(mockTree, 'child1');
    expect(result?.id).toBe('child1');
    expect(result?.label).toBe('Child 1');
  });

  it('should find nested grandchild node', () => {
    const result = findNodeById(mockTree, 'grandchild1');
    expect(result?.id).toBe('grandchild1');
    expect(result?.label).toBe('Grandchild 1');
  });

  it('should return null for non-existent node', () => {
    const result = findNodeById(mockTree, 'nonexistent');
    expect(result).toBeNull();
  });

  it('should handle null input', () => {
    const result = findNodeById(null, 'root');
    expect(result).toBeNull();
  });

  it('should work with ShortTreeNodeType', () => {
    const shortTree: ShortTreeNodeType = {
      id: 'short',
      _hid: 'short',
      label: 'Short Node',
      isCompositeView: false,
      children: []
    };

    const result = findNodeById(shortTree, 'short');
    expect(result).toBe(shortTree);
  });
});

describe('findNodeByField', () => {
  const mockTree: ShortTreeNodeType = {
    id: 'root',
    _hid: 'root_hid',
    label: 'Root Node',
    isCompositeView: false,
    children: [
      {
        id: 'child1',
        _hid: 'child1_hid',
        label: 'Child 1',
        isCompositeView: false,
        children: [
          {
            id: 'grandchild1',
            _hid: 'grandchild1_hid',
            label: 'Grandchild 1',
            isCompositeView: false,
            children: []
          }
        ]
      }
    ]
  };

  it('should find node by id field', () => {
    const result = findNodeByField(mockTree, 'id', 'child1');
    expect(result?.id).toBe('child1');
    expect(result?._hid).toBe('child1_hid');
  });

  it('should find node by hid field', () => {
    const result = findNodeByField(mockTree, '_hid', 'grandchild1_hid');
    expect(result?.id).toBe('grandchild1');
    expect(result?._hid).toBe('grandchild1_hid');
  });

  it('should return null for non-existent value', () => {
    const result = findNodeByField(mockTree, 'id', 'nonexistent');
    expect(result).toBeNull();
  });

  it('should handle null tree', () => {
    const result = findNodeByField(null, 'id', 'root');
    expect(result).toBeNull();
  });

  it('should find root node', () => {
    const result = findNodeByField(mockTree, '_hid', 'root_hid');
    expect(result).toBe(mockTree);
  });
});

describe('findSgNodeByHidOrId', () => {
  const tree: ShortTreeNodeType = {
    id: 'rootId',
    _hid: 'rootHid',
    label: 'Root',
    children: [
      {
        id: 'domPosterId',
        _hid: 'virtualHid',
        label: 'Poster',
        children: [],
      },
    ],
  };

  it('finds node by _hid first', () => {
    expect(findSgNodeByHidOrId(tree, 'virtualHid')?.label).toBe('Poster');
  });

  it('finds node by id when _hid does not match hit string', () => {
    expect(findSgNodeByHidOrId(tree, 'domPosterId')?.label).toBe('Poster');
  });

  it('returns null when no match', () => {
    expect(findSgNodeByHidOrId(tree, 'nope')).toBeNull();
    expect(findSgNodeByHidOrId(null, 'rootHid')).toBeNull();
  });
});

describe('findSgNodeHidForHsSelection (HS->SG tab switch sync)', () => {
  // SG tree structure - _hid matches HS view _hid for same logical node
  const mockSGTree: ShortTreeNodeType = {
    id: 'mainScene',
    _hid: 'mainScene',
    label: 'mainScene',
    isCompositeView: false,
    children: [
      {
        id: 'group_0',
        _hid: '_sg_94',
        label: 'Group',
        isCompositeView: false,
        children: [
          {
            id: 'label_0_0',
            _hid: '_sg_101',
            label: 'Label',
            isCompositeView: false,
            children: [],
          },
        ],
      },
    ],
  };

  it('returns SG node _hid when HS selection exists in SG tree', () => {
    const result = findSgNodeHidForHsSelection(mockSGTree, '_sg_94');
    expect(result).toBe('_sg_94');
  });

  it('returns nested SG node _hid for HS selection', () => {
    const result = findSgNodeHidForHsSelection(mockSGTree, '_sg_101');
    expect(result).toBe('_sg_101');
  });

  it('returns null when hsHid is not in SG tree', () => {
    const result = findSgNodeHidForHsSelection(mockSGTree, 'nonexistent_hid');
    expect(result).toBeNull();
  });

  it('returns null when sgTreeData is null', () => {
    const result = findSgNodeHidForHsSelection(null, '_sg_94');
    expect(result).toBeNull();
  });

  it('returns null when hsHid is null or empty', () => {
    expect(findSgNodeHidForHsSelection(mockSGTree, null)).toBeNull();
    expect(findSgNodeHidForHsSelection(mockSGTree, '')).toBeNull();
  });

  it('finds mainScene when HS has mainScene selected', () => {
    const result = findSgNodeHidForHsSelection(mockSGTree, 'mainScene');
    expect(result).toBe('mainScene');
  });
});

describe('findCVElementByHid (CV tab tree selection)', () => {
  const mockFragmentNode = {
    id: 'frag_cell_0_0',
    _hid: 'fragment_5',
    label: 'Fragment',
    type: 'fragment',
  };
  const mockCell = {
    index: 0,
    id: 'cell_0_0',
    _hid: 'cell_0_0',
    label: 'Cell 0-0',
    type: 'cell',
    constructor: 'Cell',
    cacheKey: 'ck',
    rowIndex: 0,
    children: [mockFragmentNode],
  };
  const mockRow = {
    index: 0,
    id: 'row_0',
    _hid: 'row_0',
    label: 'Row 0',
    type: 'row',
    constructor: 'Row',
    cells: [mockCell],
  };
  const mockCollectionViews: CollectionViewItem[] = [
    {
      id: 'cv_1',
      _hid: 'cv_1',
      type: 'collectionView',
      label: 'CollectionView',
      focusedRowIndex: 0,
      focusedItemIndex: 0,
      rows: [mockRow],
      isCompositeView: false,
    },
  ];

  it('finds cell by cell _hid (cvTreeHid from app) so CV tab can highlight correct node', () => {
    const result = findCVElementByHid(mockCollectionViews, 'cell_0_0');
    expect(result).not.toBeNull();
    expect((result as { _hid?: string })._hid).toBe('cell_0_0');
  });

  it('returns null for SG node _hid so cvTreeHid is required for tree selection', () => {
    const result = findCVElementByHid(mockCollectionViews, '_sg_505');
    expect(result).toBeNull();
  });

  it('finds row by row _hid', () => {
    const result = findCVElementByHid(mockCollectionViews, 'row_0');
    expect(result).not.toBeNull();
    expect((result as { _hid?: string })._hid).toBe('row_0');
  });

  it('returns null when collectionViews is null', () => {
    expect(findCVElementByHid(null, 'cell_0_0')).toBeNull();
  });

  // Tests for fragment node lookup - ensures screen emulator click highlights correct tree node
  describe('fragment node lookup (frag_* tree node selection)', () => {
    it('finds fragment node by frag_* id (tree node format used by screen emulator click)', () => {
      const result = findCVElementByHid(mockCollectionViews, 'frag_cell_0_0');
      expect(result).not.toBeNull();
      expect((result as { id?: string }).id).toBe('frag_cell_0_0');
      expect((result as { _hid?: string })._hid).toBe('fragment_5');
    });

    it('finds fragment node by internal _hid (fragment_N format from ViewFragmentProvider)', () => {
      const result = findCVElementByHid(mockCollectionViews, 'fragment_5');
      expect(result).not.toBeNull();
      expect((result as { id?: string }).id).toBe('frag_cell_0_0');
      expect((result as { _hid?: string })._hid).toBe('fragment_5');
    });

    it('returns fragment node with both id and _hid for tree/properties panel consistency', () => {
      const result = findCVElementByHid(mockCollectionViews, 'frag_cell_0_0');
      expect(result).toHaveProperty('id');
      expect(result).toHaveProperty('_hid');
      // Tree uses id (frag_*), properties panel should show same id
      expect((result as { id?: string }).id?.startsWith('frag_')).toBe(true);
    });
  });
});

describe('findNodeByPath', () => {
  const mockTree: ShortTreeNodeType = {
    id: 'root',
    _hid: 'root_hid',
    label: 'Root',
    isCompositeView: false,
    children: [
      {
        id: 'c0',
        _hid: 'c0_hid',
        label: 'Child0',
        isCompositeView: false,
        children: [
          {
            id: 'c0_0',
            _hid: 'c0_0_hid',
            label: 'Grandchild',
            isCompositeView: false,
            children: [],
          },
        ],
      },
    ],
  };

  it('should find node by path', () => {
    expect(findNodeByPath(mockTree, '0')).toEqual(mockTree.children[0]);
    expect(findNodeByPath(mockTree, '0-0')).toEqual(mockTree.children[0].children[0]);
  });

  it('should return null for invalid path', () => {
    expect(findNodeByPath(mockTree, '99')).toBeNull();
    expect(findNodeByPath(mockTree, '0-99')).toBeNull();
    expect(findNodeByPath(null, '0')).toBeNull();
  });
});

describe('propsToArray', () => {
  it('should convert object to array of key-value pairs', () => {
    const props = { name: 'John', age: 30, active: true };
    const result = propsToArray(props);

    expect(result).toEqual([
      { key: 'name', value: 'John' },
      { key: 'age', value: 30 },
      { key: 'active', value: true }
    ]);
  });

  it('should handle empty object', () => {
    const result = propsToArray({});
    expect(result).toEqual([]);
  });

  it('should handle null input', () => {
    const result = propsToArray(undefined);
    expect(result).toEqual([]);
  });

  it('should handle undefined input', () => {
    const result = propsToArray(undefined);
    expect(result).toEqual([]);
  });

  it('should handle nested objects', () => {
    const props = { user: { name: 'John' }, settings: { theme: 'dark' } };
    const result = propsToArray(props);

    expect(result).toEqual([
      { key: 'user', value: { name: 'John' } },
      { key: 'settings', value: { theme: 'dark' } }
    ]);
  });

  it('should handle arrays as values', () => {
    const props = { items: [1, 2, 3], tags: ['a', 'b'] };
    const result = propsToArray(props);

    expect(result).toEqual([
      { key: 'items', value: [1, 2, 3] },
      { key: 'tags', value: ['a', 'b'] }
    ]);
  });
});

describe('camelCaseToTitleCase', () => {
  it('should convert camelCase to Title Case', () => {
    expect(camelCaseToTitleCase('camelCase')).toBe('Camel Case');
    expect(camelCaseToTitleCase('XMLHttpRequest')).toBe('X M L Http Request');
    expect(camelCaseToTitleCase('getUserName')).toBe('Get User Name');
  });

  it('should handle single word', () => {
    expect(camelCaseToTitleCase('word')).toBe('Word');
  });

  it('should handle empty string', () => {
    expect(camelCaseToTitleCase('')).toBe('');
  });

  it('should handle already capitalized words', () => {
    expect(camelCaseToTitleCase('API')).toBe('A P I');
    expect(camelCaseToTitleCase('URL')).toBe('U R L');
  });

  it('should handle consecutive capitals', () => {
    expect(camelCaseToTitleCase('HTTPSConnection')).toBe('H T T P S Connection');
  });

  it('should handle mixed case', () => {
    expect(camelCaseToTitleCase('userAPIKey')).toBe('User A P I Key');
  });

  it('should capitalize first letter of each word', () => {
    expect(camelCaseToTitleCase('helloWorldTest')).toBe('Hello World Test');
  });
});

describe('cn', () => {
  it('should merge class names using clsx and tailwind-merge', () => {
    expect(cn('class1', 'class2')).toBe('class1 class2');
  });

  it('should handle conditional classes', () => {
    expect(cn('class1', true && 'class2', false && 'class3')).toBe('class1 class2');
  });

  it('should handle null and undefined values', () => {
    expect(cn('class1', null, undefined, 'class2')).toBe('class1 class2');
  });

  it('should merge conflicting Tailwind classes', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4');
  });

  it('should handle empty inputs', () => {
    expect(cn()).toBe('');
  });

  it('should handle array inputs', () => {
    expect(cn(['class1', 'class2'])).toBe('class1 class2');
  });

  it('should handle object inputs', () => {
    expect(cn({ 'class1': true, 'class2': false })).toBe('class1');
  });

  it('should combine different input types', () => {
    expect(cn('base', ['conditional'], { 'active': true, 'inactive': false })).toBe('base conditional active');
  });
});
