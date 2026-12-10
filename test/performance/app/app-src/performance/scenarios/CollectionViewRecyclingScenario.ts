// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewRecyclingScenarioViewStruct, CollectionViewRecyclingScenario } from '@hs-generated/performance/scenarios/CollectionViewRecyclingScenario-generated-struct';
export { CollectionViewRecyclingScenarioViewStruct, CollectionViewRecyclingScenario };

import { Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyState, type HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { CollectionView, type CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { COLLECTION_VIEW_ID, CollectionViewHorizontalScrollScenarioView } from './CollectionViewHorizontalScrollScenario';
import { snapshotFocusPercentLifecycle } from '../BenchmarkMetrics';
import { resetMixedListenerEvidence } from './MixedListenerFixture';
import {
  RECYCLING_CYCLES, RECYCLING_HORIZONTAL_TARGET, RECYCLING_VERTICAL_TARGET, RECYCLING_VERTICAL_ROW_COUNT,
  captureRecyclingCells, createRecyclingEvidence, createRecyclingRow, createRecyclingRows,
  isRecyclingEvidenceValid, observeRecyclingCells, createMixedGridRows,
  type RecyclingCellBinding, type RecyclingListenerProbe,
} from './RecyclingFixture';

let configuredVertical = false;
let configuredGrid = false;
let configuredListenerProbe: RecyclingListenerProbe | undefined;
const MIXED_GRID_TARGET = 40;
// CollectionView releases its programmatic-input guard on the framework tick
// after it dispatches layout settlement. Defer chained API navigation so the
// next request cannot be discarded while that guard is still active.
const CHAINED_NAVIGATION_DELAY_MS = 32;

export function configureRecyclingScenario(vertical: boolean, grid = false, listenerProbe?: RecyclingListenerProbe): void {
  configuredVertical = vertical;
  configuredGrid = grid;
  configuredListenerProbe = listenerProbe;
}

/** Public navigation plus incremental data-source updates, never direct pool mutation. */
@view('CollectionViewRecyclingScenario')
export class CollectionViewRecyclingScenarioView extends CollectionViewHorizontalScrollScenarioView {
  private evidence = createRecyclingEvidence();
  private callbacks = resetMixedListenerEvidence();
  private cellFocusBeforeReplacement = 0;
  private cellRowFocusBeforeReplacement = 0;
  private headerRowFocusBeforeReplacement = 0;
  private bindings: RecyclingCellBinding[] = [];
  private outbound = true;
  private generation = 0;
  private lastVisibleRange = '';
  private layoutSettled = false;
  private waitingForReplacementLayout = false;
  private readonly replacementClock: ISGROTimespan = CreateObject<ISGROTimespan>('roTimespan');

  protected override get scenarioId(): string {
    if (configuredGrid) return 'cv-grid-mixed-recycling';
    return configuredVertical ? 'cv-vertical-mixed-recycling' : 'cv-horizontal-disabled-recycling';
  }

  constructor() {
    super();
    if (configuredGrid) this.runTimeoutMs = 20000;
  }

  protected override get resultTargetIndex(): number {
    return 0;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: COLLECTION_VIEW_ID, dataSource: this.dataSource,
      verticalFocusAnimationType: VerticalFocusAnimationType.Floating,
      floatingFocusAreaHeight: 1080, viewportHeight: 1080,
      layoutSettledDelayMs: 32,
      onLayoutSettled: () => {
        this.layoutSettled = true;
        this.evidence.layoutSettlements++;
      },
    }).isInitialFocus()];
  }

  protected override makeRows() {
    return configuredGrid ? createMixedGridRows() : createRecyclingRows(configuredVertical);
  }

  protected override startMeasuredScroll(collectionView: CollectionViewView): void {
    this.evidence = createRecyclingEvidence();
    this.callbacks = resetMixedListenerEvidence();
    this.bindings = captureRecyclingCells(collectionView.getRowForIndex(0)?.layout.renderedCells ?? []);
    this.outbound = true;
    this.waitingForReplacementLayout = false;
    this.lastVisibleRange = this.visibleRange(collectionView);
    if (configuredVertical && this.listenerInitialized(collectionView)) this.evidence.listenerInitializations++;
    this.navigate(collectionView);
  }

  protected override observeMeasuredScroll(collectionView: CollectionViewView): void {
    const range = this.visibleRange(collectionView);
    if (range !== this.lastVisibleRange) {
      this.evidence.visibleRangeChanges++;
      this.lastVisibleRange = range;
      if (!configuredVertical) {
        observeRecyclingCells(this.bindings, collectionView.getRowForIndex(0)?.layout.renderedCells ?? [], this.evidence);
      }
    }
    // Only outbound transitions after row 0 has lost focus have ordinary
    // endpoints. On the return leg row 0 may be the listening target.
    if (configuredVertical && this.outbound && collectionView.isAnimating
      && collectionView.focusedIndices[0] > 0 && this.listenerRealized(collectionView)) {
      this.evidence.listenerOverlapPolls++;
    }
    // isAnimating turns false before the next framework tick releases the
    // programmatic-input guard. Chain requests from the public settled event.
    if (!this.layoutSettled || collectionView.isAnimating || this.evidence.completedCycles === RECYCLING_CYCLES) return;
    if (this.waitingForReplacementLayout) {
      this.waitingForReplacementLayout = false;
      this.navigate(collectionView);
      return;
    }
    const target = this.outbound ? (configuredVertical ? RECYCLING_VERTICAL_TARGET : configuredGrid ? MIXED_GRID_TARGET : RECYCLING_HORIZONTAL_TARGET) : 0;
    if (collectionView.focusedIndices[configuredVertical ? 0 : 1] !== target) {
      if (configuredGrid) this.navigate(collectionView);
      return;
    }
    this.evidence.settledTargets++;
    if (this.outbound) {
      this.outbound = false;
      if (configuredVertical) {
        this.layoutSettled = false;
        this.waitingForReplacementLayout = true;
        this.replaceListenerRow(collectionView);
        return;
      }
    } else {
      observeRecyclingCells(this.bindings, collectionView.getRowForIndex(0)?.layout.renderedCells ?? [], this.evidence);
      if (configuredVertical && this.listenerInitialized(collectionView)) this.evidence.listenerInitializations++;
      if (configuredVertical && this.callbacks.cellFocusChanges > this.cellFocusBeforeReplacement
        && this.callbacks.cellRowFocusChanges > this.cellRowFocusBeforeReplacement
        && this.callbacks.headerRowFocusChanges > this.headerRowFocusBeforeReplacement) {
        this.evidence.listenerReinitializationCallbacks++;
      }
      this.evidence.completedCycles++;
      this.outbound = true;
    }
    if (this.evidence.completedCycles < RECYCLING_CYCLES) this.navigate(collectionView);
  }

  protected override isCompletedRunValid(collectionView: CollectionViewView): boolean {
    return collectionView.focusedIndices[0] === 0 && collectionView.focusedIndices[1] === 0
      && isRecyclingEvidenceValid(this.getRunEvidence(), configuredVertical)
      && (!configuredGrid || (this.callbacks.cellFocusChanges > 0 && this.callbacks.cellRowFocusChanges > 0));
  }

  protected override getRunEvidence() {
    return {
      ...this.evidence,
      ...snapshotFocusPercentLifecycle(),
      cellFocusChanges: this.callbacks.cellFocusChanges,
      cellRowFocusChanges: this.callbacks.cellRowFocusChanges,
      headerRowFocusChanges: this.callbacks.headerRowFocusChanges,
      cellFocusReachedZero: this.callbacks.cellFocusReachedZero,
      cellRowFocusReachedZero: this.callbacks.cellRowFocusReachedZero,
      headerRowFocusReachedZero: this.callbacks.headerRowFocusReachedZero,
    };
  }

  private navigate(collectionView: CollectionViewView): void {
    if (configuredGrid) {
      this.layoutSettled = false;
      collectionView.onInputEvent({
        key: this.outbound ? Key.Down : Key.Up, keyState: KeyState.Press,
        isKeyPress: true, isKeyRelease: false, preventDefault: false,
      } as HsInputEvent);
      return;
    }
    setTimeout(() => {
      this.layoutSettled = false;
      collectionView.scrollToRow(
        configuredVertical && this.outbound ? RECYCLING_VERTICAL_TARGET : 0,
        !configuredVertical && this.outbound ? RECYCLING_HORIZONTAL_TARGET : 0,
        true,
      );
    }, CHAINED_NAVIGATION_DELAY_MS);
  }

  private replaceListenerRow(collectionView: CollectionViewView): void {
    const previousRow = collectionView.getRowForIndex(0);
    if (!previousRow) return;
    const previousId = previousRow.content.id;
    this.cellFocusBeforeReplacement = this.callbacks.cellFocusChanges;
    this.cellRowFocusBeforeReplacement = this.callbacks.cellRowFocusChanges;
    this.headerRowFocusBeforeReplacement = this.callbacks.headerRowFocusChanges;
    this.bindings = captureRecyclingCells(previousRow.layout.renderedCells);
    this.replacementClock.Mark();
    // Separate applies expose the reset state before the pool can reuse the row.
    this.dataSource.removeRow(previousId, true);
    if (previousRow.content.id === undefined && previousRow.layout.renderedCells.length === 0) {
      this.evidence.rowRemovals++;
      observeRecyclingCells(this.bindings, [], this.evidence);
    }
    this.generation++;
    const replacement = createRecyclingRow(0, this.generation, true);
    this.dataSource.appendRows([replacement], 0, true);
    if (collectionView.getRowForIndex(0) === previousRow && previousRow.content.id === replacement.id) {
      this.evidence.rowRebindings++;
    }
    this.evidence.rowReplacementDurationMs += this.replacementClock.TotalMilliseconds();
  }

  private visibleRange(collectionView: CollectionViewView): string {
    if (configuredVertical) {
      let range = '';
      for (let index = 0; index < RECYCLING_VERTICAL_ROW_COUNT; index++) {
        if (collectionView.getRowForIndex(index)?.isOnScreen) range += `${index},`;
      }
      return range;
    }
    const cells = collectionView.getRowForIndex(0)?.layout.renderedCells ?? [];
    return `${cells[0]?.index}_${cells[cells.length - 1]?.index}`;
  }

  private listenerRealized(collectionView: CollectionViewView): boolean {
    return configuredListenerProbe?.isRealized(collectionView) === true;
  }

  private listenerInitialized(collectionView: CollectionViewView): boolean {
    return configuredListenerProbe?.isInitialized(collectionView) === true;
  }
}
