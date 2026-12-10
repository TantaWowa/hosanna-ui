/**
 * Fragment constraint performance regression tests (behavior + call counts).
 * The test runner records timing per test; no manual timers here.
 * Optional focused run: `npm run test:perf` (same tests as included in `npm test`).
 * Layout-cache scenario uses `LAYOUT_CACHE_CELL_COUNT` synthetic cells (>100).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  applyFragmentConstraints,
  applyFragmentConstraintsWithLayoutCache,
  clearFragmentConstraintLayoutCache,
} from './FragmentConstraints';
import { compileConstraintPlan } from './FragmentConstraintPlan';
import { buildFullLayoutCacheKey } from './FragmentConstraintLayoutKey';
import { ConstraintFunctionName, ConstraintProperty, IViewFragment } from '../views/lib/AppConfig';

function createParent(id: string) {
  return {
    id,
    isSameNode(other: unknown) {
      return other === this;
    },
  };
}

/** Forces `getMeasuredBounds` → `localBoundingRect` by keeping logical width/height at 0. */
function createProbedNode(id: string, parent: unknown, rect: { width: number; height: number }) {
  const node: any = {
    id,
    translation: [0, 0] as [number, number],
    width: 0,
    height: 0,
    visible: true,
    getParent: vi.fn(() => parent),
    localBoundingRect: vi.fn(() => ({ x: 0, y: 0, width: rect.width, height: rect.height })),
    boundingRect: vi.fn(() => ({ x: 0, y: 0, width: rect.width, height: rect.height })),
    update: vi.fn((fields: { translation?: [number, number]; width?: number; height?: number }) => {
      if (fields.translation) node.translation = fields.translation;
      if (fields.width !== undefined) node.width = fields.width;
      if (fields.height !== undefined) node.height = fields.height;
    }),
  };
  return node;
}

/** Synthetic CollectionView-style row size for layout-cache perf tests (must stay > 100 for regression signal). */
const LAYOUT_CACHE_CELL_COUNT = 128;

function attachCompiledPlan(fragment: IViewFragment): void {
  const list = fragment.dataMap.constraints;
  if (list?.length) {
    fragment.compiledConstraintPlan = compileConstraintPlan(list);
  }
}

describe('Fragment constraint measurement', () => {
  beforeEach(() => {
    clearFragmentConstraintLayoutCache();
  });

  it('reuses per-pass bounds cache so repeated refs do not re-query localBoundingRect', () => {
    const parent = createParent('parent');
    const root = createProbedNode('root', parent, { width: 400, height: 240 });
    root.width = 400;
    root.height = 240;
    const poster = createProbedNode('poster', parent, { width: 80, height: 40 });
    const t1 = createProbedNode('t1', parent, { width: 10, height: 10 });
    const t2 = createProbedNode('t2', parent, { width: 10, height: 10 });
    const t3 = createProbedNode('t3', parent, { width: 10, height: 10 });

    const fragment = {
      id: 'frag',
      styleKey: 'cells.perf',
      view: root,
      viewStatus: 0,
      dataMap: {
        view: {},
        data: {},
        fn: {},
        constraints: [
          { viewId: 't1', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 4] },
          { viewId: 't2', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 8] },
          { viewId: 't3', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
        ],
      },
      viewsById: { root, poster, t1, t2, t3 },
      dataMapViewsById: { root, poster, t1, t2, t3 },
    } as unknown as IViewFragment;

    attachCompiledPlan(fragment);

    applyFragmentConstraints(fragment, { cellWidth: 400, cellHeight: 240 });

    expect(poster.localBoundingRect).toHaveBeenCalledTimes(1);
  });

  /**
   * Synthetic “row” of pooled-style fragment instances: first cell misses layout cache and measures refs;
   * subsequent cells hit cache and skip bounds reads on peers (e.g. poster).
   * Uses {@link LAYOUT_CACHE_CELL_COUNT} instances (>100) so the test runner times realistic batch cost.
   */
  it(`layout cache baseline: one poster measurement across ${LAYOUT_CACHE_CELL_COUNT} fragment instances`, () => {
    const cellCount = LAYOUT_CACHE_CELL_COUNT;
    const parent = createParent('parent');
    const computed: Record<string, never> = {};
    const cacheKey = buildFullLayoutCacheKey({
      styleLayoutRevision: 0,
      styleKey: 'cells.perf-row',
      cellWidth: 400,
      cellHeight: 240,
      computed,
    });
    const ctx = { cellWidth: 400, cellHeight: 240, computed };

    const fragments: { fragment: IViewFragment; poster: ReturnType<typeof createProbedNode> }[] = [];
    for (let i = 0; i < cellCount; i++) {
      const root = createProbedNode(`root-${i}`, parent, { width: 400, height: 240 });
      root.width = 400;
      root.height = 240;
      const poster = createProbedNode(`poster-${i}`, parent, { width: 80, height: 40 });
      const title = createProbedNode(`title-${i}`, parent, { width: 120, height: 20 });
      const fragment = {
        id: `frag-${i}`,
        styleKey: 'cells.perf-row',
        view: root,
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
        viewsById: { root, poster, title },
        dataMapViewsById: { root, poster, title },
      } as unknown as IViewFragment;
      attachCompiledPlan(fragment);
      fragments.push({ fragment, poster });
    }

    for (let i = 0; i < cellCount; i++) {
      applyFragmentConstraintsWithLayoutCache(fragments[i].fragment, ctx, cacheKey);
    }

    expect(fragments[0].poster.localBoundingRect).toHaveBeenCalledTimes(1);
    for (let i = 1; i < cellCount; i++) {
      expect(fragments[i].poster.localBoundingRect).toHaveBeenCalledTimes(0);
    }
  });

  /**
   * Hot-path workload for runner timing only — no manual timers; duration shows up as test runtime.
   */
  it('repeated constraint application workload', () => {
    const parent = createParent('parent');
    const root = createProbedNode('root', parent, { width: 400, height: 240 });
    root.width = 400;
    root.height = 240;
    const poster = createProbedNode('poster', parent, { width: 80, height: 40 });
    const title = createProbedNode('title', parent, { width: 120, height: 20 });

    const fragment = {
      id: 'frag',
      styleKey: 'cells.perf',
      view: root,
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
      viewsById: { root, poster, title },
      dataMapViewsById: { root, poster, title },
    } as unknown as IViewFragment;

    attachCompiledPlan(fragment);

    const ctx = { cellWidth: 400, cellHeight: 240 };
    const iterations = 3000;
    for (let i = 0; i < iterations; i++) {
      applyFragmentConstraints(fragment, ctx);
    }
    expect(title.translation[0]).toBeGreaterThanOrEqual(0);
    expect(title.translation[1]).toBeGreaterThanOrEqual(0);
  });
});
