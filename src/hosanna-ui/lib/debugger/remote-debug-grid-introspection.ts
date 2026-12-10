/**
 * Walks the mounted view tree to discover GridGroup column counts for remote navigation planning.
 * Avoids hardcoding SpringboardScreen layout rules — any screen that uses GridGroup exposes real `columns`.
 */
import { BaseView } from '../../views/lib/BaseView';
import { ViewState } from '../../views/lib/view-api';

export type GridNavigationMetaSource = 'introspected' | 'override' | 'heuristic';

/** Optional return from `SpringboardScreen.getRemoteDebugGridNavigationMeta()` — no `source` field. */
export interface IGridNavigationOverride {
  primaryGridColumns: number;
  secondaryGridColumns: number;
  secondaryEntryRightCount?: number;
}

export interface IResolvedGridNavigationMeta {
  primaryGridColumns: number;
  secondaryGridColumns: number;
  secondaryEntryRightCount: number;
  source: GridNavigationMetaSource;
}

/**
 * Roku / BrightScript: `view.children` can be sparse or indexed oddly; iterating with for-of or
 * accessing entries without checking can trigger "Use of uninitialized variable" (233).
 */
export function getSafeChildViews(v: BaseView<ViewState>): BaseView<ViewState>[] {
  const ch = v.children as BaseView<ViewState>[] | undefined;
  if (ch == null || typeof ch.length !== 'number') {
    return [];
  }
  const out: BaseView<ViewState>[] = [];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (c != null) {
      out.push(c);
    }
  }
  return out;
}

function normalizeGridColumns(columns: number | number[] | undefined): number | undefined {
  if (typeof columns === 'number' && columns > 0) {
    return columns;
  }
  if (Array.isArray(columns) && columns.length > 0) {
    const c0 = columns[0];
    if (typeof c0 === 'number' && c0 > 0) {
      return c0;
    }
  }
  return undefined;
}

function walkGridGroupColumnCounts(
  v: BaseView<ViewState> | undefined,
  depth: number,
  maxDepth: number,
  out: number[]
): void {
  if (!v || depth > maxDepth) {
    return;
  }
  const ck = (v as unknown as { _cacheKey?: string })._cacheKey;
  if (ck === 'GridGroupView') {
    const cols = normalizeGridColumns(
      (v as unknown as { state?: { columns?: number | number[] } }).state?.columns
    );
    if (cols != null) {
      out.push(cols);
    }
  }
  for (const child of getSafeChildViews(v)) {
    walkGridGroupColumnCounts(child, depth + 1, maxDepth, out);
  }
}

/**
 * Depth-first walk; appends one entry per GridGroupView in visit order (typically section strip first, then content grid).
 */
export function collectGridGroupColumnCounts(root: BaseView<ViewState>, maxDepth = 30): number[] {
  const out: number[] = [];
  walkGridGroupColumnCounts(root, 0, maxDepth, out);
  return out;
}

/**
 * Default GridGroup column count when `.columns()` was never set (see GridGroupView @state columns = 3).
 */
const DEFAULT_SECONDARY_GRID_COLUMNS = 3;

/**
 * Fallback when no GridGroup is found (e.g. structure not mounted yet).
 */
function heuristicPrimaryColumns(sectionCount: number): number {
  return sectionCount > 7 ? 2 : 1;
}

function heuristicSecondaryEntryRights(primaryCols: number): number {
  return primaryCols >= 2 ? 2 : 1;
}

/**
 * Merge introspection, optional screen override, and last-resort heuristics.
 */
export function resolveGridNavigationMeta(
  springboardRoot: BaseView<ViewState>,
  sectionCount: number,
  override?: IGridNavigationOverride | null
): IResolvedGridNavigationMeta {
  if (override && override.primaryGridColumns > 0 && override.secondaryGridColumns > 0) {
    return {
      primaryGridColumns: override.primaryGridColumns,
      secondaryGridColumns: override.secondaryGridColumns,
      secondaryEntryRightCount:
        override.secondaryEntryRightCount ?? heuristicSecondaryEntryRights(override.primaryGridColumns),
      source: 'override',
    };
  }

  let found: number[] = [];
  try {
    found = collectGridGroupColumnCounts(springboardRoot);
  } catch {
    found = [];
  }
  if (found.length >= 2) {
    return {
      primaryGridColumns: found[0]!,
      secondaryGridColumns: found[1]!,
      secondaryEntryRightCount: heuristicSecondaryEntryRights(found[0]!),
      source: 'introspected',
    };
  }
  if (found.length === 1) {
    return {
      primaryGridColumns: found[0]!,
      secondaryGridColumns: DEFAULT_SECONDARY_GRID_COLUMNS,
      secondaryEntryRightCount: heuristicSecondaryEntryRights(found[0]!),
      source: 'introspected',
    };
  }

  const primary = heuristicPrimaryColumns(sectionCount);
  return {
    primaryGridColumns: primary,
    secondaryGridColumns: DEFAULT_SECONDARY_GRID_COLUMNS,
    secondaryEntryRightCount: heuristicSecondaryEntryRights(primary),
    source: 'heuristic',
  };
}
