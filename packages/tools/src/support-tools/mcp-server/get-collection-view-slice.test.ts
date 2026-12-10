import { describe, expect, it } from 'vitest';
import { enrichGetCollectionViewMcpResult } from './enrich-get-collection-view.js';
import { sliceCollectionViewPayload } from './get-collection-view-slice.js';

const sampleRow = (rowIndex: number, cells: Array<{ index: number; label: string }>) => ({
  index: rowIndex,
  id: `r${rowIndex}`,
  type: 'row',
  label: `Row ${rowIndex}`,
  cells: cells.map((c) => ({
    index: c.index,
    type: 'cell',
    label: c.label,
    _hid: `c${rowIndex}_${c.index}`,
  })),
});

function wireResult(cvs: unknown[]) {
  return enrichGetCollectionViewMcpResult({
    command: 'GetCollectionView',
    message: JSON.stringify(cvs),
  });
}

describe('sliceCollectionViewPayload', () => {
  it('returns row slice', () => {
    const enriched = wireResult([
      {
        _hid: 'cv1',
        id: 'cv1',
        type: 'collectionView',
        rows: [sampleRow(0, [{ index: 0, label: 'A' }, { index: 1, label: 'B' }])],
      },
    ]);
    const out = sliceCollectionViewPayload({
      getCollectionViewResult: enriched,
      scope: 'row',
      rowIndex: 0,
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.scope).toBe('row');
    expect(out.row?.cells).toHaveLength(2);
  });

  it('returns single cell', () => {
    const enriched = wireResult([
      {
        _hid: 'cv1',
        rows: [sampleRow(1, [{ index: 0, label: 'x' }, { index: 2, label: 'y' }])],
      },
    ]);
    const out = sliceCollectionViewPayload({
      getCollectionViewResult: enriched,
      scope: 'cell',
      rowIndex: 1,
      cellIndex: 2,
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.cell?.label).toBe('y');
  });

  it('returns multiple cells with null for missing', () => {
    const enriched = wireResult([
      {
        _hid: 'cv1',
        rows: [sampleRow(0, [{ index: 0, label: 'a' }, { index: 1, label: 'b' }])],
      },
    ]);
    const out = sliceCollectionViewPayload({
      getCollectionViewResult: enriched,
      scope: 'cells',
      rowIndex: 0,
      cellIndices: [1, 0, 99],
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.cells).toHaveLength(3);
    expect(out.cells?.[0].cell?.label).toBe('b');
    expect(out.cells?.[1].cell?.label).toBe('a');
    expect(out.cells?.[2].cell).toBeNull();
    expect(out.warnings?.some((w) => w.includes('99'))).toBe(true);
  });

  it('requires collection_view_hid when multiple CVs', () => {
    const enriched = wireResult([
      { _hid: 'a', rows: [sampleRow(0, [])] },
      { _hid: 'b', rows: [sampleRow(0, [])] },
    ]);
    const out = sliceCollectionViewPayload({
      getCollectionViewResult: enriched,
      scope: 'row',
      rowIndex: 0,
    });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.availableCollectionViewHids).toEqual(['a', 'b']);
  });

  it('selects CV by hid', () => {
    const enriched = wireResult([
      { _hid: 'first', rows: [sampleRow(0, [{ index: 0, label: 'wrong' }])] },
      { _hid: 'second', rows: [sampleRow(0, [{ index: 0, label: 'right' }])] },
    ]);
    const out = sliceCollectionViewPayload({
      getCollectionViewResult: enriched,
      scope: 'cell',
      rowIndex: 0,
      cellIndex: 0,
      collectionViewHid: 'second',
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.cell?.label).toBe('right');
  });
});
