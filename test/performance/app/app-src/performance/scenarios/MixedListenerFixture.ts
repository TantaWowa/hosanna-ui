import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import type { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';

export const MIXED_LISTENER_VERTICAL_ROW_COUNT = 10;
export const MIXED_LISTENER_HORIZONTAL_TARGET = 10;

type MixedListenerItem = { id: string; title: string; cellSettingsKey: string };

export function createMixedListenerRows(vertical: boolean): ICollectionViewDataSourceRow<{ label: string }, MixedListenerItem>[] {
  const rows: ICollectionViewDataSourceRow<{ label: string }, MixedListenerItem>[] = [];
  const rowCount = vertical ? MIXED_LISTENER_VERTICAL_ROW_COUNT : 2;
  const listenerRowIndex = vertical ? 0 : 1;
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const isListenerRow = rowIndex === listenerRowIndex;
    const items: MixedListenerItem[] = [];
    const itemCount = vertical || isListenerRow ? 6 : 200;
    for (let itemIndex = 0; itemIndex < itemCount; itemIndex++) {
      items.push({
        id: `mixed-${rowIndex}-${itemIndex}`,
        title: `Item ${itemIndex}`,
        cellSettingsKey: isListenerRow && itemIndex === 0 ? 'cells.performanceListener' : 'cells.performance',
      });
    }
    rows.push({
      id: `mixed-row-${rowIndex}`,
      settingsKey: isListenerRow ? 'rows.performanceMixedListener' : 'rows.performanceMixed',
      data: { label: `Row ${rowIndex}` },
      items,
    });
  }
  return rows;
}

export interface MixedListenerEvidence extends Record<string, number | boolean> {
  listenerReadyAtStart: boolean;
  listenerOverlapPolls: number;
  listenerExitedAfterOverlap: boolean;
  cellFocusChanges: number;
  cellRowFocusChanges: number;
  headerRowFocusChanges: number;
  cellFocusReachedZero: boolean;
  cellRowFocusReachedZero: boolean;
  headerRowFocusReachedZero: boolean;
}

function emptyEvidence(): MixedListenerEvidence {
  return {
    listenerReadyAtStart: false,
    listenerOverlapPolls: 0,
    listenerExitedAfterOverlap: false,
    cellFocusChanges: 0,
    cellRowFocusChanges: 0,
    headerRowFocusChanges: 0,
    cellFocusReachedZero: false,
    cellRowFocusReachedZero: false,
    headerRowFocusReachedZero: false,
  };
}

// One scenario owns the app for its process lifetime. Callbacks only count delivery;
// they perform no formatting, view updates, or animation work.
let evidence = emptyEvidence();

export function resetMixedListenerEvidence(): MixedListenerEvidence {
  evidence = emptyEvidence();
  return evidence;
}

export function countMixedCellFocus(_fragment: IViewFragment, percent: number): void {
  evidence.cellFocusChanges = evidence.cellFocusChanges + 1;
  if (percent === 0) evidence.cellFocusReachedZero = true;
}

export function countMixedCellRowFocus(_fragment: IViewFragment, percent: number): void {
  evidence.cellRowFocusChanges = evidence.cellRowFocusChanges + 1;
  if (percent === 0) evidence.cellRowFocusReachedZero = true;
}

export function countMixedHeaderRowFocus(_fragment: IViewFragment, percent: number): void {
  evidence.headerRowFocusChanges = evidence.headerRowFocusChanges + 1;
  if (percent === 0) evidence.headerRowFocusReachedZero = true;
}

export function observeMixedListenerOverlap(
  current: MixedListenerEvidence,
  listenerReady: boolean,
  ordinaryRowAnimating: boolean,
): void {
  if (listenerReady && ordinaryRowAnimating) current.listenerOverlapPolls++;
  if (!listenerReady && current.listenerOverlapPolls > 0) current.listenerExitedAfterOverlap = true;
}

export function isMixedListenerEvidenceValid(current: MixedListenerEvidence, vertical: boolean): boolean {
  if (!current.listenerReadyAtStart || current.listenerOverlapPolls < 2) return false;
  if (!vertical) {
    return current.cellFocusChanges === 0
      && current.cellRowFocusChanges === 0
      && current.headerRowFocusChanges === 0;
  }
  return current.listenerExitedAfterOverlap
    && current.cellFocusChanges > 0 && current.cellFocusReachedZero
    && current.cellRowFocusChanges > 0 && current.cellRowFocusReachedZero
    && current.headerRowFocusChanges > 0 && current.headerRowFocusReachedZero;
}
