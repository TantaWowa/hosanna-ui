import { describe, expect, it } from 'vitest';
import { findMatchesInCollectionViewPayload } from './find-matches-in-collection-view.js';

describe('findMatchesInCollectionViewPayload', () => {
  it('matches row by rowLabel and returns first cell _hid', () => {
    const cv = {
      rows: [
        {
          index: 0,
          type: 'row',
          label: 'Other (0)',
          rowLabel: 'Other',
          cells: [{ index: 0, type: 'cell', _hid: 'c0', label: 'X (0)' }],
        },
        {
          index: 1,
          type: 'row',
          label: 'Documentaries (1)',
          rowLabel: 'Documentaries',
          cells: [
            { index: 0, type: 'cell', _hid: 'doc0', cellTitle: 'A', label: 'Cell (0)' },
            { index: 1, type: 'cell', _hid: 'doc1', cellTitle: 'B', label: 'Cell (1)' },
          ],
        },
      ],
    };
    const result = { message: JSON.stringify([cv]) };
    const matches = findMatchesInCollectionViewPayload(result, 'documentar', 10);
    expect(matches).toHaveLength(1);
    expect(matches[0]._hid).toBe('doc0');
    expect(matches[0].matchedOn).toBe('collectionView.rowLabel');
  });

  it('matches cell by cellTitle when row does not match', () => {
    const cv = {
      rows: [
        {
          index: 0,
          type: 'row',
          label: 'Row (0)',
          rowLabel: 'Row',
          cells: [{ index: 2, type: 'cell', _hid: 't2', cellTitle: 'Unique Movie Title', label: 'Cell (2)' }],
        },
      ],
    };
    const result = { message: JSON.stringify([cv]) };
    const matches = findMatchesInCollectionViewPayload(result, 'unique movie', 10);
    expect(matches).toHaveLength(1);
    expect(matches[0]._hid).toBe('t2');
    expect(matches[0].matchedOn).toBe('collectionView.cellTitle');
  });
});
