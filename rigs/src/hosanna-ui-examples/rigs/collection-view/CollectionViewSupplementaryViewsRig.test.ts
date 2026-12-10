import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  CollectionViewSupplementaryViewsRigView,
  CreateLongPressHeaderMatrixRows,
  CreateSupplementaryViewSampleRows,
  FormatLongPressHeaderMatrixSlot,
  GetNextSupplementaryViewHeaderMode,
  LongPressHeaderMatrixRows,
  ResolveSupplementaryViewHeaderMatrix,
  SupplementaryRigFocusMaps,
  SupplementaryViewHeaderModes,
} from './CollectionViewSupplementaryViewsRig';

describe('CollectionViewSupplementaryViewsRig', () => {
  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
      },
    });
  });

  it('contains recyclable selectable, passive, component, and legacy header rows', () => {
    const rows = CreateSupplementaryViewSampleRows();

    expect(rows).toHaveLength(8);
    expect(rows[0].settings?.headerSettings).toMatchObject({
      headerClass: 'SupplementaryViewSampleHeader',
      headerComponent: 'headerComponents.supplementaryViewSample',
      isFocusable: true,
    });
    expect(rows[1].settings?.headerSettings).toMatchObject({
      headerClass: 'SupplementaryViewSampleHeader',
      isFocusable: false,
    });
    expect(rows[2].settings?.headerSettings).toMatchObject({
      headerClass: 'SupplementaryViewSampleHeader',
      headerComponent: 'headerComponents.supplementaryViewSample',
      isFocusable: true,
    });
    expect(rows[2].data).toMatchObject({
      title: 'Row 3 · selectableCustom',
      label: 'Row 3 · selectableCustom',
      accessibilityText: 'Open Row 3 · selectableCustom',
    });
    expect(rows[3].settings?.headerSettings).toMatchObject({
      headerComponent: 'headerComponents.supplementaryViewSample',
      height: 92,
    });
    expect(rows[3].settings?.headerSettings?.headerClass).toBeUndefined();
    expect(rows[4].settings?.headerSettings).toMatchObject({
      height: 60,
      labelOffset: [140, 8],
    });
    expect(rows[4].settings?.headerSettings?.headerClass).toBeUndefined();
    expect(rows[4].settings?.headerSettings?.headerComponent).toBeUndefined();
  });

  it('builds the video long-press matrix with consecutive, passive, and hidden header cases', () => {
    const rows = CreateLongPressHeaderMatrixRows();

    expect(rows.map(row => row.id)).toEqual(LongPressHeaderMatrixRows.map(row => row.id));
    expect(rows.map(row => row.data.label)).toEqual([
      'H0 · HorizontalRow · FOCUSABLE',
      'H1 · GridRow · FOCUSABLE',
      'H2 · ListRow · FOCUSABLE',
      'P3 · HorizontalRow · PASSIVE',
      'H4 · GridRow · FOCUSABLE',
      'X5 · ListRow · HIDDEN',
      'H6 · HorizontalRow · FOCUSABLE',
      'H7 · GridRow · FOCUSABLE',
    ]);
    expect(rows.map(row => row.settings?.rowType)).toEqual([
      'HorizontalRow',
      'GridRow',
      'ListRow',
      'HorizontalRow',
      'GridRow',
      'ListRow',
      'HorizontalRow',
      'GridRow',
    ]);
    expect(rows[0].settings).toMatchObject({ height: 290, cellSize: [384, 216], spacing: 30 });
    expect(rows[1].settings).toMatchObject({ height: 522, cellSize: [384, 216], spacing: 30, numCols: 4 });
    expect(rows[2].settings).toMatchObject({ height: 1014, cellSize: [384, 216], spacing: 30 });
    expect(rows[5].settings).toMatchObject({ height: 954, cellSize: [384, 216], spacing: 30 });
    expect(rows.map(row => row.items.length)).toEqual([8, 8, 4, 8, 8, 4, 8, 8]);
    expect(rows.map(row => row.settings?.headerSettings?.isFocusable)).toEqual([
      true,
      true,
      true,
      false,
      true,
      undefined,
      true,
      true,
    ]);
    expect(rows[5].settings?.headerSettings).toEqual({
      headerAppearance: 'none',
      height: 0,
    });
    expect(rows.every(row => row.settings?.footerSettings === undefined)).toBe(true);
    expect(rows.filter(row => row.settings?.headerSettings?.isFocusable)
      .every(row => row.settings?.headerSettings?.headerClass === 'SupplementaryViewSampleHeader'))
      .toBe(true);
  });

  it('accepts only the authored long-press matrix launch value', () => {
    expect(ResolveSupplementaryViewHeaderMatrix('long-press')).toBe('long-press');
    expect(ResolveSupplementaryViewHeaderMatrix('LONG-PRESS')).toBeUndefined();
    expect(ResolveSupplementaryViewHeaderMatrix(true)).toBeUndefined();
    expect(ResolveSupplementaryViewHeaderMatrix(undefined)).toBeUndefined();
  });

  it('formats explicit cell and supplementary focus slots for proof output', () => {
    expect(FormatLongPressHeaderMatrixSlot('CELL', 0, 4))
      .toBe('SLOT: CELL row 0 item 4 (h0-focusable)');
    expect(FormatLongPressHeaderMatrixSlot('HEADER', 6))
      .toBe('SLOT: HEADER row 6 (h6-focusable)');
  });

  it('loads the dedicated matrix without letting the cycle control mutate it', () => {
    prepareUITestEnv({
      __hs_container: {
        app: { launchArgs: { headerMatrix: 'long-press' } },
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
      },
    });
    const rig = new CollectionViewSupplementaryViewsRigView();

    expect(rig.getValidationState()).toMatchObject({
      headerMatrix: 'long-press',
      firstHeaderMode: 'selectableCustom',
      focusSlot: 'SLOT: CELL row 0 item 0 (h0-focusable)',
    });
    rig.cycleFirstHeaderMode();
    expect(rig.getValidationState().firstHeaderMode).toBe('selectableCustom');
  });

  it('cycles the first row through every compatibility mode', () => {
    const rig = new CollectionViewSupplementaryViewsRigView();

    expect(rig.getValidationState().firstHeaderMode).toBe('selectableCustom');
    for (let index = 1; index < SupplementaryViewHeaderModes.length; index++) {
      rig.cycleFirstHeaderMode();
      expect(rig.getValidationState().firstHeaderMode).toBe(SupplementaryViewHeaderModes[index]);
    }
    rig.cycleFirstHeaderMode();
    expect(rig.getValidationState().firstHeaderMode).toBe('selectableCustom');
  });

  it('uses an explicit Roku-safe transition for every header mode', () => {
    expect(SupplementaryViewHeaderModes.map(GetNextSupplementaryViewHeaderMode)).toEqual([
      'passiveCustom',
      'componentOnly',
      'legacyLabel',
      'hidden',
      'selectableCustom',
    ]);
  });

  it('keeps header and item activation counters independent', () => {
    const rig = new CollectionViewSupplementaryViewsRigView();

    rig.recordHeaderSelection(2);
    rig.recordHeaderSelection(2);
    expect(rig.getValidationState()).toMatchObject({
      headerSelectionCount: 2,
      itemSelectionCount: 0,
      lastSelection: 'Header row 2',
    });

    rig.recordItemSelection(1, 4);
    expect(rig.getValidationState()).toMatchObject({
      headerSelectionCount: 2,
      itemSelectionCount: 1,
      lastSelection: 'Item 1:4',
    });

    rig.recordItemSelection(3, undefined);
    expect(rig.getValidationState()).toMatchObject({
      headerSelectionCount: 2,
      itemSelectionCount: 1,
      lastSelection: 'Item 1:4',
    });
  });

  it('maps first-header Up escape on the owning root group', () => {
    expect(SupplementaryRigFocusMaps).toEqual({
      root: { up: 'supplementaryViewCycleMode' },
    });
  });

  it('primes a selectable first header when entering the collection with Down', () => {
    const rig = new CollectionViewSupplementaryViewsRigView();
    const collection = {
      onKeyPressUp: vi.fn().mockReturnValue(true),
    };
    vi.spyOn(rig, 'getSubView').mockReturnValue(collection as never);

    const result = rig.findNextFocusFromCycleButton({
      sourceInputEvent: { key: Key.Down },
    } as never);

    expect(collection.onKeyPressUp).toHaveBeenCalledWith(false, false);
    expect(result).toBe(collection);
  });

  it('leaves non-Down focus resolution to the normal focus chain', () => {
    const rig = new CollectionViewSupplementaryViewsRigView();
    const getSubView = vi.spyOn(rig, 'getSubView');

    expect(rig.findNextFocusFromCycleButton({
      sourceInputEvent: { key: Key.Up },
    } as never)).toBeUndefined();
    expect(getSubView).not.toHaveBeenCalled();
  });

  it('can force every first-row header mode without changing the remaining fixture', () => {
    for (const mode of SupplementaryViewHeaderModes) {
      const rows = CreateSupplementaryViewSampleRows(mode);
      expect(rows[0].data.title).toContain(mode);
      expect(rows.slice(1).map((row) => row.id)).toEqual(
        CreateSupplementaryViewSampleRows('selectableCustom').slice(1).map((row) => row.id),
      );
    }
    expect(CreateSupplementaryViewSampleRows('hidden')[0].settings?.headerSettings)
      .toEqual({ headerAppearance: 'none', height: 0 });
  });
});
