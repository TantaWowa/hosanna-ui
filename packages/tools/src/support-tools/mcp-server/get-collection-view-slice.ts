/**
 * Slice GetCollectionView wire payloads for MCP: one row, one cell, or several cells.
 */

export type CollectionViewSliceScope = 'row' | 'cell' | 'cells';

export interface GetCollectionViewSliceSuccess {
  ok: true;
  collectionViewId?: string;
  collectionViewHid?: string;
  scope: CollectionViewSliceScope;
  rowIndex: number;
  /** Present when scope is `row` */
  row?: Record<string, unknown>;
  /** Present when scope is `cell` */
  cell?: Record<string, unknown>;
  /** Present when scope is `cells` */
  cells?: Array<{ cellIndex: number; cell: Record<string, unknown> | null }>;
  warnings?: string[];
}

export interface GetCollectionViewSliceError {
  ok: false;
  error: string;
  availableCollectionViewHids?: string[];
}

export type GetCollectionViewSliceResult = GetCollectionViewSliceSuccess | GetCollectionViewSliceError;

function parseCollectionViewsFromResult(result: unknown): Record<string, unknown>[] | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return null;
  }
  const msg = (result as Record<string, unknown>).message;
  if (typeof msg !== 'string') {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(msg);
    return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}

function isRealDataRow(row: Record<string, unknown>): boolean {
  if (row.type !== 'row') return false;
  if (row.id === '__truncated__') return false;
  const label = row.label;
  if (typeof label === 'string' && label.includes('more rows')) {
    return false;
  }
  return true;
}

function findRowByIndex(rows: unknown[], rowIndex: number): Record<string, unknown> | undefined {
  if (!Array.isArray(rows)) return undefined;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const row = r as Record<string, unknown>;
    if (!isRealDataRow(row)) continue;
    if (row.index === rowIndex) {
      return row;
    }
  }
  return undefined;
}

function findCellByIndex(row: Record<string, unknown>, cellIndex: number): Record<string, unknown> | undefined {
  const cells = row.cells;
  if (!Array.isArray(cells)) return undefined;
  for (const c of cells) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    const cell = c as Record<string, unknown>;
    if (cell.type === 'cell' && cell.index === cellIndex) {
      return cell;
    }
  }
  return undefined;
}

function pickCollectionView(
  views: Record<string, unknown>[],
  collectionViewHid?: string
): { cv: Record<string, unknown>; error?: GetCollectionViewSliceError } {
  if (views.length === 0) {
    return {
      cv: {},
      error: { ok: false, error: 'GetCollectionView returned no CollectionViews' },
    };
  }
  if (collectionViewHid != null && collectionViewHid.length > 0) {
    const hid = collectionViewHid.trim();
    const found = views.find((v) => v._hid === hid || v.id === hid);
    if (!found) {
      return {
        cv: {},
        error: {
          ok: false,
          error: `No CollectionView matched collection_view_hid "${hid}"`,
          availableCollectionViewHids: views.map((v) => String(v._hid ?? v.id ?? '')).filter(Boolean),
        },
      };
    }
    return { cv: found };
  }
  if (views.length > 1) {
    return {
      cv: {},
      error: {
        ok: false,
        error:
          'Multiple CollectionViews in the hierarchy; pass collection_view_hid to choose one (use get_collection_view or health).',
        availableCollectionViewHids: views.map((v) => String(v._hid ?? v.id ?? '')).filter(Boolean),
      },
    };
  }
  return { cv: views[0] };
}

export interface SliceCollectionViewPayloadArgs {
  getCollectionViewResult: unknown;
  scope: CollectionViewSliceScope;
  rowIndex: number;
  cellIndex?: number;
  cellIndices?: number[];
  collectionViewHid?: string;
  /** Max cells when scope is `cells` */
  maxCells?: number;
}

/**
 * Reads a GetCollectionView response (same shape as {@link enrichGetCollectionViewMcpResult} output)
 * and returns the requested row / cell / cells.
 */
export function sliceCollectionViewPayload(args: SliceCollectionViewPayloadArgs): GetCollectionViewSliceResult {
  const maxCells = args.maxCells ?? 50;
  const views = parseCollectionViewsFromResult(args.getCollectionViewResult);
  if (!views) {
    return { ok: false, error: 'Could not parse GetCollectionView message (expected JSON array in message)' };
  }

  const { cv, error } = pickCollectionView(views, args.collectionViewHid);
  if (error) {
    return error;
  }

  const rows = cv.rows;
  if (!Array.isArray(rows)) {
    return { ok: false, error: 'CollectionView has no rows array' };
  }

  const row = findRowByIndex(rows, args.rowIndex);
  if (!row) {
    return {
      ok: false,
      error: `Row index ${args.rowIndex} not found in serialized payload (truncation or invalid index)`,
    };
  }

  const base: Omit<GetCollectionViewSliceSuccess, 'scope' | 'row' | 'cell' | 'cells'> = {
    ok: true,
    collectionViewId: typeof cv.id === 'string' ? cv.id : undefined,
    collectionViewHid: typeof cv._hid === 'string' ? cv._hid : undefined,
    rowIndex: args.rowIndex,
  };

  if (args.scope === 'row') {
    return { ...base, scope: 'row', row: { ...row } };
  }

  if (args.scope === 'cell') {
    if (args.cellIndex === undefined) {
      return { ok: false, error: 'cell_index is required when scope is cell' };
    }
    const cell = findCellByIndex(row, args.cellIndex);
    if (!cell) {
      return {
        ok: false,
        error: `Cell index ${args.cellIndex} not found under row ${args.rowIndex} (truncation or invalid index)`,
      };
    }
    return { ...base, scope: 'cell', cell: { ...cell } };
  }

  // cells
  const indices = args.cellIndices;
  if (!indices || indices.length === 0) {
    return { ok: false, error: 'cell_indices is required when scope is cells (non-empty array)' };
  }
  if (indices.length > maxCells) {
    return { ok: false, error: `At most ${maxCells} cells per request; got ${indices.length}` };
  }

  const warnings: string[] = [];
  const cells: Array<{ cellIndex: number; cell: Record<string, unknown> | null }> = [];
  for (const idx of indices) {
    const cell = findCellByIndex(row, idx);
    if (!cell) {
      warnings.push(`Cell index ${idx} not found under row ${args.rowIndex}`);
      cells.push({ cellIndex: idx, cell: null });
    } else {
      cells.push({ cellIndex: idx, cell: { ...cell } });
    }
  }

  return {
    ...base,
    scope: 'cells',
    cells,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
