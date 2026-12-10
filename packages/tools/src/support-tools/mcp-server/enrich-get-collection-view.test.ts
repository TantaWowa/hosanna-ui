import { describe, expect, it } from 'vitest';
import { enrichGetCollectionViewMcpResult } from './enrich-get-collection-view.js';

describe('enrichGetCollectionViewMcpResult', () => {
  it('adds mcpSerializedRowCount and truncation flag per CollectionView', () => {
    const cv = {
      id: 'collectionView',
      _hid: '524',
      focusedRowIndex: 0,
      focusedItemIndex: 2,
      rows: [
        { index: 0, id: 'r0', type: 'row', label: 'HorizontalRow (0)' },
        { index: 1, id: 'r1', type: 'row', label: 'HorizontalRow (1)' },
        {
          index: 2,
          id: '__truncated__',
          type: 'row',
          label: '[3 more rows — device limit]',
        },
      ],
    };
    const result = {
      command: 'GetCollectionView',
      message: JSON.stringify([cv]),
    };
    const out = enrichGetCollectionViewMcpResult(result) as Record<string, unknown>;
    expect(out.command).toBe('GetCollectionView');
    const parsed = JSON.parse(out.message as string) as Record<string, unknown>[];
    expect(parsed).toHaveLength(1);
    expect(parsed[0].mcpSerializedRowCount).toBe(2);
    expect(parsed[0].mcpRowsTruncatedInPayload).toBe(true);
  });

  it('passes through non-object messages', () => {
    expect(enrichGetCollectionViewMcpResult(null)).toBe(null);
    expect(enrichGetCollectionViewMcpResult({ message: 1 })).toEqual({ message: 1 });
  });
});
