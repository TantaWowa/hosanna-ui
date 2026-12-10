import { describe, it, expect } from 'vitest';
import { expandPathToNode } from './treeExpander';
import type { ShortTreeNodeType } from '../types';

describe('expandPathToNode', () => {
  const mockTree: ShortTreeNodeType = {
    id: 'root',
    hid: 'root',
    label: 'Root',
    isCompositeView: false,
    children: [
      {
        id: 'child1',
        hid: 'child1',
        label: 'Child 1',
        isCompositeView: false,
        children: [
          {
            id: 'grandchild1',
            hid: 'grandchild1',
            label: 'Grandchild 1',
            isCompositeView: false,
            children: []
          }
        ]
      },
      {
        id: 'child2',
        hid: 'child2',
        label: 'Child 2',
        isCompositeView: false,
        children: []
      }
    ]
  };

  it('should expand path to target node at root level', () => {
    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: mockTree,
      targetId: 'root',
      currentExpanded: initialExpanded
    });

    expect(result.has('root')).toBe(true);
  });

  it('should expand path to direct child node', () => {
    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: mockTree,
      targetId: 'child1',
      currentExpanded: initialExpanded
    });

    expect(result.has('root')).toBe(true);
    expect(result.has('child1')).toBe(true);
    expect(result.has('child2')).toBe(false);
  });

  it('should expand path to nested grandchild node', () => {
    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: mockTree,
      targetId: 'grandchild1',
      currentExpanded: initialExpanded
    });

    expect(result.has('root')).toBe(true);
    expect(result.has('child1')).toBe(true);
    expect(result.has('grandchild1')).toBe(true);
    expect(result.has('child2')).toBe(false);
  });

  it('should preserve existing expanded nodes', () => {
    const initialExpanded = new Set(['child2']);
    const result = expandPathToNode({
      node: mockTree,
      targetId: 'grandchild1',
      currentExpanded: initialExpanded
    });

    expect(result.has('root')).toBe(true);
    expect(result.has('child1')).toBe(true);
    expect(result.has('grandchild1')).toBe(true);
    expect(result.has('child2')).toBe(true); // Should be preserved
  });

  it('should return new Set without modifying original', () => {
    const initialExpanded = new Set(['existing']);
    const result = expandPathToNode({
      node: mockTree,
      targetId: 'child1',
      currentExpanded: initialExpanded
    });

    expect(result).not.toBe(initialExpanded);
    expect(initialExpanded.has('existing')).toBe(true);
    expect(initialExpanded.has('root')).toBe(false);
    expect(initialExpanded.has('child1')).toBe(false);
  });

  it('should handle null tree node', () => {
    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: null,
      targetId: 'someId',
      currentExpanded: initialExpanded
    });

    expect(result.size).toBe(0);
  });

  it('should handle target node not found in tree', () => {
    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: mockTree,
      targetId: 'nonexistent',
      currentExpanded: initialExpanded
    });

    expect(result.size).toBe(0);
  });

  it('should handle nodes with undefined children', () => {
    const treeWithUndefinedChildren: ShortTreeNodeType = {
      id: 'root',
      hid: 'root',
      label: 'Root',
      isCompositeView: false,
      children: [
        {
          id: 'child1',
          hid: 'child1',
          label: 'Child 1',
          isCompositeView: false,
          children: undefined as unknown as ShortTreeNodeType[]
        }
      ]
    };

    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: treeWithUndefinedChildren,
      targetId: 'child1',
      currentExpanded: initialExpanded
    });

    expect(result.has('root')).toBe(true);
    expect(result.has('child1')).toBe(true);
  });

  it('should handle empty tree', () => {
    const emptyTree: ShortTreeNodeType = {
      id: 'empty',
      hid: 'empty',
      label: 'Empty',
      isCompositeView: false,
      children: []
    };

    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: emptyTree,
      targetId: 'empty',
      currentExpanded: initialExpanded
    });

    expect(result.has('empty')).toBe(true);
  });

  it('should handle deep nested structures', () => {
    const deepTree: ShortTreeNodeType = {
      id: 'level1',
      hid: 'level1',
      label: 'Level 1',
      isCompositeView: false,
      children: [
        {
          id: 'level2',
          hid: 'level2',
          label: 'Level 2',
          isCompositeView: false,
          children: [
            {
              id: 'level3',
              hid: 'level3',
              label: 'Level 3',
              isCompositeView: false,
              children: [
                {
                  id: 'level4',
                  hid: 'level4',
                  label: 'Level 4',
                  isCompositeView: false,
                  children: []
                }
              ]
            }
          ]
        }
      ]
    };

    const initialExpanded = new Set<string>();
    const result = expandPathToNode({
      node: deepTree,
      targetId: 'level4',
      currentExpanded: initialExpanded
    });

    expect(result.has('level1')).toBe(true);
    expect(result.has('level2')).toBe(true);
    expect(result.has('level3')).toBe(true);
    expect(result.has('level4')).toBe(true);
  });
});
