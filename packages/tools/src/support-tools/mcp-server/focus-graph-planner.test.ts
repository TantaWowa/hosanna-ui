/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { planKeyPath, findNodesInGraph } from './focus-graph-planner.js';
import type { FocusGraphNode, FocusGraphResponse } from './types.js';

function makeNode(overrides: Partial<FocusGraphNode> & { _hid: string }): FocusGraphNode {
  return {
    id: overrides._hid,
    type: 'generic',
    canReceiveFocus: true,
    visible: true,
    translation: [0, 0],
    width: 100,
    height: 50,
    focusableChildHids: [],
    layoutType: 'generic',
    ...overrides,
  };
}

describe('planKeyPath', () => {
  it('returns found=true with empty keys when already on target', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'root', focusableChildHids: ['a', 'b'], layoutType: 'vgroup' }),
        makeNode({ _hid: 'a', id: 'btnA', text: 'Alpha', parentHid: 'root', isFocused: true }),
        makeNode({ _hid: 'b', id: 'btnB', text: 'Beta', parentHid: 'root' }),
      ],
      focusedHid: 'a',
      rootHid: 'root',
      timestamp: Date.now(),
    };
    const result = planKeyPath(graph, { targetText: 'Alpha' });
    expect(result.found).toBe(true);
    expect(result.keys).toEqual([]);
  });

  it('plans Down key for VGroup with two children', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'root', focusableChildHids: ['a', 'b'], layoutType: 'vgroup' }),
        makeNode({ _hid: 'a', id: 'btnA', text: 'Alpha', parentHid: 'root' }),
        makeNode({ _hid: 'b', id: 'btnB', text: 'Beta', parentHid: 'root' }),
      ],
      focusedHid: 'a',
      rootHid: 'root',
      timestamp: Date.now(),
    };
    const result = planKeyPath(graph, { targetText: 'Beta' });
    expect(result.found).toBe(true);
    expect(result.keys).toEqual(['Down']);
  });

  it('plans Right key for HGroup with two children', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'root', focusableChildHids: ['a', 'b'], layoutType: 'hgroup' }),
        makeNode({ _hid: 'a', id: 'btnA', text: 'Left Btn', parentHid: 'root' }),
        makeNode({ _hid: 'b', id: 'btnB', text: 'Right Btn', parentHid: 'root' }),
      ],
      focusedHid: 'a',
      rootHid: 'root',
      timestamp: Date.now(),
    };
    const result = planKeyPath(graph, { targetText: 'Right Btn' });
    expect(result.found).toBe(true);
    expect(result.keys).toEqual(['Right']);
  });

  it('plans grid navigation for GridGroup (2 cols)', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({
          _hid: 'grid',
          focusableChildHids: ['c0', 'c1', 'c2', 'c3'],
          layoutType: 'gridgroup',
          gridColumns: 2,
        }),
        makeNode({ _hid: 'c0', text: 'Cell 0', parentHid: 'grid' }),
        makeNode({ _hid: 'c1', text: 'Cell 1', parentHid: 'grid' }),
        makeNode({ _hid: 'c2', text: 'Cell 2', parentHid: 'grid' }),
        makeNode({ _hid: 'c3', text: 'Cell 3', parentHid: 'grid' }),
      ],
      focusedHid: 'c0',
      rootHid: 'grid',
      timestamp: Date.now(),
    };

    // c0 → c3 requires 2 moves in a 2-col grid (row 0 col 0 → row 1 col 1)
    // BFS may find Right→Down or Down→Right — both are valid shortest paths
    const result = planKeyPath(graph, { targetText: 'Cell 3' });
    expect(result.found).toBe(true);
    expect(result.keys.length).toBe(2);
    expect(result.keys.sort()).toEqual(['Down', 'Right']);
  });

  it('navigates across parent boundaries (bubble-up)', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({
          _hid: 'screen',
          focusableChildHids: ['menu', 'content'],
          layoutType: 'hgroup',
        }),
        makeNode({
          _hid: 'menu',
          focusableChildHids: ['m0', 'm1'],
          layoutType: 'vgroup',
          parentHid: 'screen',
        }),
        makeNode({ _hid: 'm0', text: 'Section A', parentHid: 'menu' }),
        makeNode({ _hid: 'm1', text: 'Section B', parentHid: 'menu' }),
        makeNode({
          _hid: 'content',
          focusableChildHids: ['btn0'],
          layoutType: 'vgroup',
          parentHid: 'screen',
        }),
        makeNode({ _hid: 'btn0', text: 'Detail Button', parentHid: 'content' }),
      ],
      focusedHid: 'm0',
      rootHid: 'screen',
      timestamp: Date.now(),
    };

    // From m0 (in menu VGroup), Right should exit menu and land in content
    const result = planKeyPath(graph, { targetText: 'Detail Button' });
    expect(result.found).toBe(true);
    expect(result.keys).toContain('Right');
  });

  it('returns found=false when target is unreachable', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'root', focusableChildHids: ['a'], layoutType: 'vgroup' }),
        makeNode({ _hid: 'a', text: 'Only Button', parentHid: 'root' }),
      ],
      focusedHid: 'a',
      rootHid: 'root',
      timestamp: Date.now(),
    };
    const result = planKeyPath(graph, { targetText: 'Nonexistent' });
    expect(result.found).toBe(false);
  });

  it('matches by targetId', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'root', focusableChildHids: ['a', 'b'], layoutType: 'vgroup' }),
        makeNode({ _hid: 'a', id: 'first', text: 'First', parentHid: 'root' }),
        makeNode({ _hid: 'b', id: 'second', text: 'Second', parentHid: 'root' }),
      ],
      focusedHid: 'a',
      rootHid: 'root',
      timestamp: Date.now(),
    };
    const result = planKeyPath(graph, { targetId: 'second' });
    expect(result.found).toBe(true);
    expect(result.targetId).toBe('second');
  });

  it('matches by targetHid', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'root', focusableChildHids: ['a', 'b'], layoutType: 'hgroup' }),
        makeNode({ _hid: 'a', parentHid: 'root' }),
        makeNode({ _hid: 'b', parentHid: 'root' }),
      ],
      focusedHid: 'a',
      rootHid: 'root',
      timestamp: Date.now(),
    };
    const result = planKeyPath(graph, { targetHid: 'b' });
    expect(result.found).toBe(true);
    expect(result.targetHid).toBe('b');
  });
});

describe('findNodesInGraph', () => {
  it('finds nodes by text', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'a', text: 'Animation' }),
        makeNode({ _hid: 'b', text: 'Simple Move' }),
        makeNode({ _hid: 'c', text: 'Other' }),
      ],
      focusedHid: 'a',
      rootHid: 'a',
      timestamp: Date.now(),
    };
    const results = findNodesInGraph(graph, 'animation');
    expect(results.length).toBe(1);
    expect(results[0]._hid).toBe('a');
  });

  it('finds nodes by id', () => {
    const graph: FocusGraphResponse = {
      nodes: [
        makeNode({ _hid: 'a', id: 'sectionMenu' }),
        makeNode({ _hid: 'b', id: 'contentArea' }),
      ],
      focusedHid: 'a',
      rootHid: 'a',
      timestamp: Date.now(),
    };
    const results = findNodesInGraph(graph, 'section');
    expect(results.length).toBe(1);
    expect(results[0].id).toBe('sectionMenu');
  });

  it('respects maxResults', () => {
    const nodes = Array.from({ length: 30 }, (_, i) =>
      makeNode({ _hid: `n${i}`, text: `Item ${i}` })
    );
    const graph: FocusGraphResponse = {
      nodes,
      focusedHid: 'n0',
      rootHid: 'n0',
      timestamp: Date.now(),
    };
    const results = findNodesInGraph(graph, 'Item', 5);
    expect(results.length).toBe(5);
  });
});
