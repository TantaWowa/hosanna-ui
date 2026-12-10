 
import { describe, it, expect } from 'vitest';
import {
  getEffectiveCvPendingSelectHid,
  getEffectiveHsTargetHidForHighlight,
} from './highlightSelectionUtils';
import type { ShortTreeNodeType } from '../types';

describe('getEffectiveCvPendingSelectHid (CV tab)', () => {
  it('returns cvTreeHid when present so tree selection matches GetCollectionView nodes', () => {
    expect(
      getEffectiveCvPendingSelectHid({ _hid: '_sg_505', cvTreeHid: 'cell_0_0' })
    ).toBe('cell_0_0');
    expect(
      getEffectiveCvPendingSelectHid({ _hid: '_sg_511', cvTreeHid: 'cell_1_0' })
    ).toBe('cell_1_0');
  });

  it('falls back to _hid when cvTreeHid is undefined', () => {
    expect(getEffectiveCvPendingSelectHid({ _hid: 'view_123' })).toBe('view_123');
    expect(getEffectiveCvPendingSelectHid({ _hid: 'cell_0_0' })).toBe('cell_0_0');
  });

  it('returns null when both _hid and cvTreeHid are missing', () => {
    expect(getEffectiveCvPendingSelectHid({})).toBeNull();
    expect(getEffectiveCvPendingSelectHid({ _hid: undefined, cvTreeHid: undefined })).toBeNull();
  });

  it('prefers cvTreeHid over _hid when both present (e.g. click on SG node in cell)', () => {
    const result = getEffectiveCvPendingSelectHid({
      _hid: '_sg_505',
      cvTreeHid: 'cell_0_0',
    });
    expect(result).toBe('cell_0_0');
  });
});

describe('getEffectiveHsTargetHidForHighlight (HS tab)', () => {
  const hsTreeWithCell: ShortTreeNodeType = {
    id: 'root',
    _hid: 'root',
    label: 'Root',
    isCompositeView: false,
    children: [
      {
        id: 'cv1',
        _hid: 'cv_1',
        label: 'CollectionViewView',
        isCompositeView: false,
        children: [
          {
            id: 'row0',
            _hid: 'row_0',
            label: 'Row 0',
            isCompositeView: false,
            children: [
              {
                id: 'cell00',
                _hid: 'cell_0_0',
                label: 'Cell 0-0',
                isCompositeView: false,
                children: [],
              },
            ],
          },
        ],
      },
    ],
  };

  it('returns cvTreeHid when it matches a node in the HS tree (cell click)', () => {
    const result = getEffectiveHsTargetHidForHighlight(
      { _hid: '_sg_505', cvTreeHid: 'cell_0_0' },
      hsTreeWithCell
    );
    expect(result).toBe('cell_0_0');
  });

  it('returns elementHid when it matches a node and cvTreeHid is absent', () => {
    const result = getEffectiveHsTargetHidForHighlight(
      { _hid: 'cell_0_0' },
      hsTreeWithCell
    );
    expect(result).toBe('cell_0_0');
  });

  it('prefers cvTreeHid over elementHid when both match (e.g. SG node _hid not in tree)', () => {
    const result = getEffectiveHsTargetHidForHighlight(
      { _hid: '_sg_505', cvTreeHid: 'cell_0_0' },
      hsTreeWithCell
    );
    expect(result).toBe('cell_0_0');
  });

  it('falls back to CollectionView node _hid when neither elementHid nor cvTreeHid match', () => {
    const result = getEffectiveHsTargetHidForHighlight(
      { _hid: '_sg_505', cvTreeHid: 'nonexistent_cell' },
      hsTreeWithCell
    );
    expect(result).toBe('cv_1');
  });

  it('returns elementHid when tree is null', () => {
    const result = getEffectiveHsTargetHidForHighlight(
      { _hid: 'view_123' },
      null
    );
    expect(result).toBe('view_123');
  });

  it('returns undefined when tree is null and elementHid is missing', () => {
    const result = getEffectiveHsTargetHidForHighlight({}, null);
    expect(result).toBeUndefined();
  });
});
