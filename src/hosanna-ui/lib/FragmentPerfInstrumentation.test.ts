/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ConstraintFunctionName, ConstraintProperty } from '../views/lib/AppConfig';
import {
  applyFragmentConstraints,
  applyFragmentConstraintsWithLayoutCache,
  clearFragmentConstraintLayoutCache,
} from './FragmentConstraints';
import {
  configureFragmentPerfInstrumentation,
  fragmentPerfInstrumentationActive,
  getFragmentPerfSnapshot,
  resetFragmentPerfInstrumentation,
} from './FragmentPerfInstrumentation';
import { applyDataMap } from './FragmentUtils';

function createParent(id: string) {
  return {
    id,
    isSameNode(other: unknown) {
      return other === this;
    },
  };
}

function createNode(id: string, bounds: { x?: number; y?: number; width?: number; height?: number }, parent: unknown) {
  const node: any = {
    id,
    translation: [bounds.x ?? 0, bounds.y ?? 0] as [number, number],
    width: bounds.width ?? 0,
    height: bounds.height ?? 0,
    visible: true,
    setField: vi.fn(),
    getParent: vi.fn(() => parent),
    localBoundingRect: vi.fn(() => ({ x: 0, y: 0, width: node.width, height: node.height })),
    boundingRect: vi.fn(() => ({ x: node.translation[0], y: node.translation[1], width: node.width, height: node.height })),
    update: vi.fn((fields: { translation?: [number, number]; width?: number; height?: number }) => {
      if (fields.translation) node.translation = fields.translation;
      if (fields.width !== undefined) node.width = fields.width;
      if (fields.height !== undefined) node.height = fields.height;
    }),
  };
  return node;
}

describe('FragmentPerfInstrumentation', () => {
  beforeEach(() => {
    configureFragmentPerfInstrumentation(undefined);
    resetFragmentPerfInstrumentation();
    clearFragmentConstraintLayoutCache();
  });

  it('is inactive unless fragmentPerf.instrumentation is true in debug flags', () => {
    expect(fragmentPerfInstrumentationActive()).toBe(false);
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: false } });
    expect(fragmentPerfInstrumentationActive()).toBe(false);
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
    expect(fragmentPerfInstrumentationActive()).toBe(true);
  });

  it('counts applyDataMap calls when instrumentation enabled', () => {
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
    const parent = createParent('p');
    const root = createNode('root', { width: 100, height: 50 }, parent);
    const child = createNode('child', { width: 10, height: 10 }, parent);
    const fragment = {
      view: root,
      dataMapViewsById: { child },
      dataMap: {
        view: {},
        data: { child: { opacity: 'data.flag' } },
        fn: {},
      },
    } as any;

    applyDataMap(fragment, { flag: 0.5 });
    applyDataMap(fragment, { flag: 1 });

    const snap = getFragmentPerfSnapshot();
    expect(snap.applyDataMapCalls).toBe(2);
    expect(snap.applyDataMapMs).toBeGreaterThanOrEqual(0);
  });

  it('counts constraint passes, rules applied, layout cache hit/miss, and node updates', () => {
    configureFragmentPerfInstrumentation({ fragmentPerf: { instrumentation: true } });
    resetFragmentPerfInstrumentation();

    const parent = createParent('parent');
    const nodes = {
      root: createNode('root', { width: 400, height: 240 }, parent),
      poster: createNode('poster', { width: 80, height: 40 }, parent),
      title: createNode('title', { width: 120, height: 20 }, parent),
    };
    const fragment = {
      id: 'frag',
      styleKey: 'cells.perf',
      view: nodes.root,
      viewStatus: 0,
      dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
          { viewId: 'title', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'bottom', 4] },
        ],
      },
      viewsById: nodes,
      dataMapViewsById: nodes,
    } as any;

    const cacheKey = 'cells.cache-key-test';
    const ctx = { cellWidth: 400, cellHeight: 240, computed: {} };

    applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);
    applyFragmentConstraintsWithLayoutCache(fragment, ctx, cacheKey);

    const snap = getFragmentPerfSnapshot();
    expect(snap.constraintLayoutCacheMisses).toBe(1);
    expect(snap.constraintLayoutCacheHits).toBe(1);
    expect(snap.applyFragmentConstraintsPasses).toBe(1);
    expect(snap.constraintRulesApplied).toBe(2);
    expect(snap.constraintNodeUpdates).toBeGreaterThan(0);
  });
});
