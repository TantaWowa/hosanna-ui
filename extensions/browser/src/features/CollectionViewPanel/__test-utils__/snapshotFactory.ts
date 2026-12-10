import type { CVSnapshot, CVSnapshotRow, CVSnapshotCell } from '../../../types/store';

export function makeCell(index: number, overrides?: Partial<CVSnapshotCell>): CVSnapshotCell {
  return {
    index,
    translation: [index * 500, 151] as [number, number],
    ...overrides,
  };
}

export function makeRow(index: number, overrides?: Partial<CVSnapshotRow>): CVSnapshotRow {
  return {
    index,
    label: `Row ${index}`,
    translation: [0, index * 450 + 100] as [number, number],
    isOnScreen: true,
    renderedCellCount: 6,
    numberOfItems: 20,
    cells: [],
    ...overrides,
  };
}

export function makeSnapshot(overrides?: Partial<CVSnapshot>): CVSnapshot {
  return {
    step: 0,
    timestamp: Date.now(),
    trigger: 'initial',
    focusedRowIndex: 0,
    focusedItemIndex: 0,
    virtualY: 0,
    targetVirtualY: 0,
    firstVisibleRow: 0,
    lastVisibleRow: 5,
    viewportHeight: 1080,
    cvIsAnimating: false,
    rows: [makeRow(0), makeRow(1), makeRow(2)],
    ...overrides,
  };
}
