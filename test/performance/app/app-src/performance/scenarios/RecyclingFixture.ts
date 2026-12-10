import type { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import type { ICollectionViewCell, ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';

export interface RecyclingListenerProbe {
  isRealized(collectionView: CollectionViewView): boolean;
  isInitialized(collectionView: CollectionViewView): boolean;
}

export const RECYCLING_CYCLES = 2;
export const RECYCLING_HORIZONTAL_TARGET = 8;
export const RECYCLING_VERTICAL_TARGET = 6;
export const RECYCLING_VERTICAL_ROW_COUNT = 10;

export function createRecyclingRow(rowIndex: number, generation: number, vertical: boolean): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; cellSettingsKey: string }> {
  const id = `recycling-row-${rowIndex}-${generation}`;
  const listening = vertical && rowIndex === 0;
  const items = [];
  for (let itemIndex = 0; itemIndex < (vertical ? 6 : 40); itemIndex++) {
    items.push({
      id: `${id}-item-${itemIndex}`,
      title: `Item ${itemIndex}`,
      cellSettingsKey: listening && itemIndex === 0 ? 'cells.performanceListener' : 'cells.performance',
    });
  }
  return {
    id,
    index: rowIndex,
    settingsKey: listening ? 'rows.performanceMixedListener' : 'rows.performanceMixed',
    data: { label: `Row ${rowIndex}` },
    items,
  };
}

export function createRecyclingRows(vertical: boolean) {
  const rows = [];
  for (let index = 0; index < (vertical ? RECYCLING_VERTICAL_ROW_COUNT : 1); index++) rows.push(createRecyclingRow(index, 0, vertical));
  return rows;
}

export interface RecyclingEvidence extends Record<string, number | boolean> {
  completedCycles: number;
  settledTargets: number;
  layoutSettlements: number;
  visibleRangeChanges: number;
  cellRemovals: number;
  cellResets: number;
  cellRebindings: number;
  rowRemovals: number;
  rowRebindings: number;
  rowReplacementDurationMs: number;
  listenerInitializations: number;
  listenerReinitializationCallbacks: number;
  listenerOverlapPolls: number;
  cellFocusChanges: number;
  cellRowFocusChanges: number;
  headerRowFocusChanges: number;
  cellFocusReachedZero: boolean;
  cellRowFocusReachedZero: boolean;
  headerRowFocusReachedZero: boolean;
}

export function createRecyclingEvidence(): RecyclingEvidence {
  return {
    completedCycles: 0, settledTargets: 0, layoutSettlements: 0, visibleRangeChanges: 0,
    cellRemovals: 0, cellResets: 0, cellRebindings: 0,
    rowRemovals: 0, rowRebindings: 0, rowReplacementDurationMs: 0,
    listenerInitializations: 0, listenerReinitializationCallbacks: 0, listenerOverlapPolls: 0,
    cellFocusChanges: 0, cellRowFocusChanges: 0, headerRowFocusChanges: 0,
    cellFocusReachedZero: false, cellRowFocusReachedZero: false, headerRowFocusReachedZero: false,
  };
}

export interface RecyclingCellBinding {
  cell: ICollectionViewCell;
  itemId: string;
  released: boolean;
}

/** Retain object references only in the live proof, never runtime IDs in results. */
export function captureRecyclingCells(cells: ICollectionViewCell[]): RecyclingCellBinding[] {
  return cells.map(cell => ({ cell, itemId: cell.item?.id ?? '', released: false }));
}

/**
 * Horizontal cells missing from renderedCells have been returned to InstancePool
 * by calculateVisibleCells. Vertical update-driven removal additionally resets
 * item/index, so it can prove release before any replacement is appended.
 */
export function observeRecyclingCells(
  bindings: RecyclingCellBinding[],
  cells: ICollectionViewCell[],
  evidence: RecyclingEvidence,
): void {
  for (const binding of bindings) {
    const present = cells.includes(binding.cell);
    if (!binding.released && !present) {
      binding.released = true;
      evidence.cellRemovals++;
      if (binding.cell.item === undefined && binding.cell.index === -1) evidence.cellResets++;
    } else if (binding.released && present && binding.cell.item?.id !== binding.itemId) {
      evidence.cellRebindings++;
      binding.released = false;
      binding.itemId = binding.cell.item?.id ?? '';
    }
  }
  for (const cell of cells) {
    if (!bindings.some(binding => binding.cell === cell)) {
      bindings.push({ cell, itemId: cell.item?.id ?? '', released: false });
    }
  }
}

export function isRecyclingEvidenceValid(evidence: RecyclingEvidence, vertical: boolean): boolean {
  if (evidence.completedCycles !== RECYCLING_CYCLES
    || evidence.settledTargets !== RECYCLING_CYCLES * 2
    || evidence.layoutSettlements < RECYCLING_CYCLES * (vertical ? 3 : 2)
    || evidence.visibleRangeChanges < RECYCLING_CYCLES * 2
    || evidence.cellRemovals < RECYCLING_CYCLES
    || evidence.cellRebindings < RECYCLING_CYCLES) return false;
  return !vertical || (evidence.rowRemovals === RECYCLING_CYCLES
    && evidence.rowRebindings === RECYCLING_CYCLES
    && evidence.cellResets >= RECYCLING_CYCLES
    && evidence.listenerInitializations === RECYCLING_CYCLES + 1
    && evidence.listenerReinitializationCallbacks === RECYCLING_CYCLES
    && evidence.listenerOverlapPolls >= 2
    && evidence.cellFocusChanges > 0 && evidence.cellFocusReachedZero
    && evidence.cellRowFocusChanges > 0 && evidence.cellRowFocusReachedZero
    && evidence.headerRowFocusChanges > 0 && evidence.headerRowFocusReachedZero);
}

/** A single scrolling grid exercises interleaved capabilities in the same pool journey. */
export function createMixedGridRows() {
  const styles = ['cells.performance', 'cells.performanceItemListener', 'cells.performanceRowListener', 'cells.performanceListener'];
  const items = [];
  for (let index = 0; index < 400; index++) {
    items.push({ id: `mixed-grid-${index}`, title: `Item ${index}`, cellSettingsKey: styles[index % styles.length] });
  }
  return [{ id: 'mixed-grid', settingsKey: 'rows.performanceMixedGrid', data: { label: 'Mixed grid' }, items }];
}
