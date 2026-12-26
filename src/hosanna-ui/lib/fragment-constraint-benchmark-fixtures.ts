/* eslint-disable @typescript-eslint/no-explicit-any */
import { compileConstraintPlan } from './FragmentConstraintPlan';
import { buildFullLayoutCacheKey } from './FragmentConstraintLayoutKey';
import { ConstraintFunctionName, ConstraintProperty, IViewFragment } from '../views/lib/AppConfig';

export const BENCHMARK_CELL_W = 400;
export const BENCHMARK_CELL_H = 240;
export const LAYOUT_CACHE_CELL_COUNT = 128;

export function createBenchmarkParent(id: string) {
  const isSameNode = (other: unknown): boolean => {
    if (typeof other !== 'object' || other === undefined) {
      return false;
    }
    return (other as { id?: string }).id === id;
  };
  return { id, isSameNode };
}

class SizedBenchmarkNode {
  id: string;
  translation: [number, number];
  width: number;
  height: number;
  visible = true;
  localBoundingRectCallCount = 0;
  private readonly parentNode: unknown;

  constructor(
    id: string,
    parent: unknown,
    bounds: { x?: number; y?: number; width: number; height: number },
  ) {
    this.id = id;
    this.parentNode = parent;
    this.translation = [bounds.x ?? 0, bounds.y ?? 0];
    this.width = bounds.width;
    this.height = bounds.height;
  }

  getParent(): unknown {
    return this.parentNode;
  }

  localBoundingRect(): { x: number; y: number; width: number; height: number } {
    this.localBoundingRectCallCount = this.localBoundingRectCallCount + 1;
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  boundingRect(): { x: number; y: number; width: number; height: number } {
    return {
      x: this.translation[0],
      y: this.translation[1],
      width: this.width,
      height: this.height,
    };
  }

  update(fields: { translation?: [number, number]; width?: number; height?: number }): void {
    if (fields.translation) {
      this.translation = fields.translation;
    }
    if (fields.width !== undefined) {
      this.width = fields.width;
    }
    if (fields.height !== undefined) {
      this.height = fields.height;
    }
  }
}

class ProbedBenchmarkNode {
  id: string;
  translation: [number, number] = [0, 0];
  width = 0;
  height = 0;
  visible = true;
  localBoundingRectCallCount = 0;
  private readonly parentNode: unknown;
  private readonly probedRect: { width: number; height: number };

  constructor(id: string, parent: unknown, rect: { width: number; height: number }) {
    this.id = id;
    this.parentNode = parent;
    this.probedRect = rect;
  }

  getParent(): unknown {
    return this.parentNode;
  }

  localBoundingRect(): { x: number; y: number; width: number; height: number } {
    this.localBoundingRectCallCount = this.localBoundingRectCallCount + 1;
    return { x: 0, y: 0, width: this.probedRect.width, height: this.probedRect.height };
  }

  boundingRect(): { x: number; y: number; width: number; height: number } {
    return {
      x: this.translation[0],
      y: this.translation[1],
      width: this.probedRect.width,
      height: this.probedRect.height,
    };
  }

  update(fields: { translation?: [number, number]; width?: number; height?: number }): void {
    if (fields.translation) {
      this.translation = fields.translation;
    }
    if (fields.width !== undefined) {
      this.width = fields.width;
    }
    if (fields.height !== undefined) {
      this.height = fields.height;
    }
  }
}

/** Explicit logical sizes — avoids measurement in constraint passes. */
export function createSizedBenchmarkNode(
  id: string,
  parent: unknown,
  bounds: { x?: number; y?: number; width: number; height: number },
): any {
  return new SizedBenchmarkNode(id, parent, bounds);
}

/** Width/height 0 forces measurement path (for layout-cache row scenario). */
export function createProbedBenchmarkNode(id: string, parent: unknown, rect: { width: number; height: number }): ProbedBenchmarkNode {
  return new ProbedBenchmarkNode(id, parent, rect);
}

const TITLE_PIN_RULES = [
  { viewId: 'title', property: ConstraintProperty.X, fn: ConstraintFunctionName.Pin, args: ['poster', 'left', 'right', 12] },
  { viewId: 'title', property: ConstraintProperty.Y, fn: ConstraintFunctionName.Pin, args: ['poster', 'top', 'bottom', 4] },
] as const;

export function createSingleFragmentBenchmark(attachPlan = true): IViewFragment {
  const parent = createBenchmarkParent('parent');
  const root = createSizedBenchmarkNode('root', parent, { width: BENCHMARK_CELL_W, height: BENCHMARK_CELL_H });
  const poster = createSizedBenchmarkNode('poster', parent, { x: 10, y: 20, width: 100, height: 50 });
  const title = createSizedBenchmarkNode('title', parent, { width: 120, height: 20 });
  const fragment = {
    id: 'frag-bench',
    styleKey: 'cells.perf',
    view: root,
    viewStatus: 0,
    dataMap: { view: {}, data: {}, fn: {}, constraints: [...TITLE_PIN_RULES] },
    viewsById: { root, poster, title },
    dataMapViewsById: { root, poster, title },
    $supportsDataMap: true,
  } as unknown as IViewFragment;
  if (attachPlan) {
    fragment.compiledConstraintPlan = compileConstraintPlan(fragment.dataMap.constraints!);
  }
  return fragment;
}

export function createFullCellFillPairBenchmark(useMatchFrame = false, attachPlan = true): IViewFragment {
  const parent = createBenchmarkParent('parent-full-cell');
  const root = createSizedBenchmarkNode('root', parent, { width: BENCHMARK_CELL_W, height: BENCHMARK_CELL_H });
  const bg = createSizedBenchmarkNode('bg', parent, { width: 1, height: 1 });
  const constraints = useMatchFrame
    ? [
      { viewId: 'bg', property: ConstraintProperty.X, fn: ConstraintFunctionName.MatchFrame, args: ['cell', 0, 0, 0, 0] },
    ]
    : [
      { viewId: 'bg', property: ConstraintProperty.Width, fn: ConstraintFunctionName.FillX, args: ['cell', 'left', 'cell', 'right', 0, 0] },
      { viewId: 'bg', property: ConstraintProperty.Height, fn: ConstraintFunctionName.FillY, args: ['cell', 'top', 'cell', 'bottom', 0, 0] },
    ];
  const fragment = {
    id: useMatchFrame ? 'frag-match-frame-bench' : 'frag-fill-pair-bench',
    styleKey: 'cells.perf',
    view: root,
    viewStatus: 0,
    dataMap: { view: {}, data: {}, fn: {}, constraints },
    viewsById: { root, bg },
    dataMapViewsById: { root, bg },
    $supportsDataMap: true,
  } as unknown as IViewFragment;
  if (attachPlan) {
    fragment.compiledConstraintPlan = compileConstraintPlan(fragment.dataMap.constraints!);
  }
  return fragment;
}

export function createLayoutCacheRowBenchmark(cellCount = LAYOUT_CACHE_CELL_COUNT): {
  fragments: IViewFragment[];
  posters: any[];
  cacheKey: string;
  ctx: { cellWidth: number; cellHeight: number; computed: Record<string, never> };
} {
  const parent = createBenchmarkParent('parent-row');
  const computed: Record<string, never> = {};
  const cacheKey = buildFullLayoutCacheKey({
    styleLayoutRevision: 0,
    styleKey: 'cells.perf-row',
    cellWidth: BENCHMARK_CELL_W,
    cellHeight: BENCHMARK_CELL_H,
    computed,
  });
  const ctx = { cellWidth: BENCHMARK_CELL_W, cellHeight: BENCHMARK_CELL_H, computed };
  const fragments: IViewFragment[] = [];
  const posters: any[] = [];

  for (let i = 0; i < cellCount; i++) {
    const root = createProbedBenchmarkNode(`root-${i}`, parent, { width: BENCHMARK_CELL_W, height: BENCHMARK_CELL_H });
    root.width = BENCHMARK_CELL_W;
    root.height = BENCHMARK_CELL_H;
    const poster = createProbedBenchmarkNode(`poster-${i}`, parent, { width: 80, height: 40 });
    const title = createProbedBenchmarkNode(`title-${i}`, parent, { width: 120, height: 20 });
    const fragment = {
      id: `frag-${i}`,
      styleKey: 'cells.perf-row',
      view: root,
      viewStatus: 0,
      dataMap: { view: {}, data: {}, fn: {}, constraints: [...TITLE_PIN_RULES] },
      viewsById: { root, poster, title },
      dataMapViewsById: { root, poster, title },
    } as unknown as IViewFragment;
    fragment.compiledConstraintPlan = compileConstraintPlan(fragment.dataMap.constraints!);
    fragments.push(fragment);
    posters.push(poster);
  }

  return { fragments, posters, cacheKey, ctx };
}
