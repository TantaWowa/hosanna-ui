// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewMixedListenersScenarioViewStruct, CollectionViewMixedListenersScenario } from '@hs-generated/performance/scenarios/CollectionViewMixedListenersScenario-generated-struct';
export { CollectionViewMixedListenersScenarioViewStruct, CollectionViewMixedListenersScenario };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyState, type HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { CollectionView, type CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { VerticalFocusAnimationType, type ICollectionViewCell } from '@hs-src/hosanna-list/CollectionViewAPI';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewFragmentCallbackType, type ViewFragmentFocusPercentCallbackHandler } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import type { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { COLLECTION_VIEW_ID, CollectionViewHorizontalScrollScenarioView } from './CollectionViewHorizontalScrollScenario';
import {
  MIXED_LISTENER_HORIZONTAL_TARGET,
  MIXED_LISTENER_VERTICAL_ROW_COUNT,
  countMixedCellFocus,
  countMixedCellRowFocus,
  countMixedHeaderRowFocus,
  createMixedListenerRows,
  isMixedListenerEvidenceValid,
  observeMixedListenerOverlap,
  resetMixedListenerEvidence,
  type MixedListenerEvidence,
} from './MixedListenerFixture';

let configuredVertical = false;

export function configureMixedListenersScenario(vertical: boolean): void {
  configuredVertical = vertical;
  const provider = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
  provider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
    ViewFragmentCallbackType.OnFocusPercentChanged, 'performanceMixedCellFocus', countMixedCellFocus,
  );
  provider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
    ViewFragmentCallbackType.OnRowFocusPercentChanged, 'performanceMixedCellRowFocus', countMixedCellRowFocus,
  );
  provider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
    ViewFragmentCallbackType.OnRowFocusPercentChanged, 'performanceMixedHeaderRowFocus', countMixedHeaderRowFocus,
  );
}

@view('CollectionViewMixedListenersScenario')
export class CollectionViewMixedListenersScenarioView extends CollectionViewHorizontalScrollScenarioView {
  private evidence: MixedListenerEvidence = resetMixedListenerEvidence();

  protected override get scenarioId(): string {
    return configuredVertical ? 'cv-vertical-longpress-mixed-listeners' : 'cv-horizontal-scroll-mixed-listeners';
  }

  protected override get resultTargetIndex(): number {
    return configuredVertical ? MIXED_LISTENER_VERTICAL_ROW_COUNT - 1 : MIXED_LISTENER_HORIZONTAL_TARGET;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [CollectionView({
      id: COLLECTION_VIEW_ID,
      dataSource: this.dataSource,
      verticalFocusAnimationType: VerticalFocusAnimationType.Floating,
      floatingFocusAreaHeight: 1080,
      viewportHeight: 1080,
    }).isInitialFocus()];
  }

  protected override makeRows() {
    return createMixedListenerRows(configuredVertical);
  }

  protected override startMeasuredScroll(collectionView: CollectionViewView): void {
    this.evidence = resetMixedListenerEvidence();
    const row = collectionView.getRowForIndex(configuredVertical ? 0 : 1);
    const cell = row?.layout.renderedCells[0] as ICollectionViewCell | undefined;
    const expectedPercent = configuredVertical ? 1 : 0;
    this.evidence.listenerReadyAtStart = this.listenerIsRealized(collectionView)
      && cell?.focusPercent === expectedPercent
      && cell.rowFocusPercent === expectedPercent
      && row?.layout.headerSupplementaryView?.rowFocusPercent === expectedPercent;
    if (configuredVertical) {
      collectionView.onInputEvent({
        key: Key.Down, keyState: KeyState.LongPress,
        isKeyPress: true, isKeyRelease: false, preventDefault: false,
      } as HsInputEvent);
    } else {
      super.startMeasuredScroll(collectionView);
    }
  }

  protected override observeMeasuredScroll(collectionView: CollectionViewView): void {
    const focusedRowIndex = collectionView.focusedIndices[0];
    // The vertical journey only moves down from row 0. Once it leaves row 0,
    // both endpoints are ordinary rows. Horizontal movement stays in row 0.
    const ordinaryRowAnimating = collectionView.isAnimating
      && (configuredVertical ? focusedRowIndex > 0 : focusedRowIndex === 0);
    observeMixedListenerOverlap(this.evidence, this.listenerIsRealized(collectionView), ordinaryRowAnimating);
  }

  protected override endMeasuredScroll(collectionView: CollectionViewView): void {
    if (configuredVertical) {
      collectionView.onInputEvent({
        key: Key.Down, keyState: KeyState.LongPressEnd,
        isKeyPress: false, isKeyRelease: true, preventDefault: false,
      } as HsInputEvent);
    }
  }

  protected override isCompletedRunValid(collectionView: CollectionViewView): boolean {
    const targetReached = configuredVertical
      ? collectionView.focusedIndices[0] === this.resultTargetIndex
      : collectionView.focusedIndices[0] === 0 && collectionView.focusedIndices[1] === this.resultTargetIndex;
    return targetReached && isMixedListenerEvidenceValid(this.evidence, configuredVertical);
  }

  protected override getRunEvidence(): MixedListenerEvidence {
    return { ...this.evidence };
  }

  private listenerIsRealized(collectionView: CollectionViewView): boolean {
    const row = collectionView.getRowForIndex(configuredVertical ? 0 : 1);
    if (!row?.isOnScreen) return false;
    const cell = row.layout.renderedCells[0] as ICollectionViewCell | undefined;
    const header = row.layout.headerSupplementaryView;
    return cell?.index === 0 && cell.supportsFocusPercent === true && cell.supportsRowFocusPercent === true
      && header?.supportsRowFocusPercent === true && header.fragment?.view.visible === true;
  }
}
