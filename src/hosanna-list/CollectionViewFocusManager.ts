import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { IFocusable, IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IAudioGuideItem, ITextToSpeechManager, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';

import {
  CollectionViewFocusIndicatorTransitionType,
  ICollectionView,
  ICollectionViewFocusManager,
  ICollectionViewCell,
  ICollectionViewFocusPercentRegistration,
  ICollectionViewRowFocusPercentHeader,
  IFocusInfo,
  createFocusInfo,
} from './CollectionViewAPI';
import { BaseCollectionViewLayout, type CollectionRenderRow } from './BaseCollectionViewLayout';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import type { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { getUniqueViewId } from '@hs-src/hosanna-ui/views/lib/view-api';
import {
  ContinuousFocusTransitionStrategy,
  ICollectionViewFocusTransitionHost,
  ICollectionViewFocusTransitionStrategy,
  InstantFocusTransitionStrategy,
  StartEndFocusTransitionStrategy,
} from './focusTransitions/CollectionViewFocusTransitionStrategy';

interface FocusPercentEndpoint {
  rowKey: string;
  itemIndex: number;
  itemStart: number;
  rowStart: number;
  hasRecipients: boolean;
}

interface FocusPercentRowRecipients {
  cells: Record<string, ICollectionViewFocusPercentRegistration>;
  rowCells: ICollectionViewFocusPercentRegistration[];
  cellCount: number;
  header?: ICollectionViewRowFocusPercentHeader;
  lastRowPercent: number;
}

/**
 * `CollectionViewFocusManager` manages the focus rectangle and animations for a collection view.
 * It handles focus transitions, rendering, and applying focus to rows and items.
 */
export class CollectionViewFocusManager implements ICollectionViewFocusManager, ICollectionViewFocusTransitionHost {

  /**
   * Injects the text-to-speech manager for providing audio feedback on focus changes.
   */
  @inject({ eager: true }) private textToSpeechManager!: ITextToSpeechManager;

  /**
   * The focus rectangle node used to visually indicate the focused item.
   */
  focusIndicatorPoster: ISGNPoster;

  /**
   * The collection view instance associated with this focus manager.
   */
  private collectionView: ICollectionView & { focusManager: IFocusManager };

  /**
   * Whether the focus rectangle is currently animating.
   */
  private isAnimatingFocus = false;

  /**
   * The shared movement clock for the indicator and opt-in percentage recipients.
   * A settled or reset manager has no transition in flight.
   */
  private focusPercent: number = 1;

  // Keep endpoint history even without recipients for late acquisition and reversals.
  private percentSource: FocusPercentEndpoint | undefined;
  private percentTarget: FocusPercentEndpoint | undefined;
  private percentInFocusChain = false;
  private percentSupplementaryRowKey = '';
  private percentOwnerId = '';
  private percentRows: Record<string, FocusPercentRowRecipients> = {};
  private percentHeaderRows: Record<string, string> = {};
  private percentRecipientCount = 0;
  private percentHasActiveRecipients = false;
  private percentSupplementaryHasRecipients = false;

  /** Internal transition strategies share this manager's one pooled focus-indicator poster. */
  private continuousTransitionStrategy: ContinuousFocusTransitionStrategy;
  private instantTransitionStrategy: InstantFocusTransitionStrategy;
  private startEndTransitionStrategy: StartEndFocusTransitionStrategy;
  private activeTransitionStrategy: ICollectionViewFocusTransitionStrategy;

  /**
   * The current focus information.
   */
  private focusInfo: IFocusInfo;

  /**
   * The next focus information for transitioning focus.
   */
  private nextFocusInfo: IFocusInfo;

  /**
   * A null focus information object used as a fallback.
   */
  // No image URI here: this is the "no focus" fallback (hideFocusIndicator = true), so it must
  // never push an asset path onto the poster. A hardcoded path here leaked a missing asset onto
  // the rectangle after data-source rebuilds (clearAll -> reset), hiding the focus rect on apps
  // that ship a differently-named focus asset. The poster keeps its last valid URI instead.
  private nullFocusInfo: IFocusInfo = createFocusInfo(
    0,
    0,
    [0, 0],
    [0, 0],
    '',
    '#ffffff',
    true,
  );

  /**
   * The last spoken row index and item index for text-to-speech feedback.
   */
  private lastSpokenRowIndex: number = -1;
  private lastSpokenItemIndex: number = -1;

  /**
   * Whether the focus rectangle is currently visible.
   */
  isFocusShown = false;
  private isFocusIndicatorSuppressed = false;

  /**
   * Constructs a new `CollectionViewFocusManager` instance.
   * @param collectionView - The collection view associated with this focus manager.
   */
  constructor(collectionView: ICollectionView) {
    this.collectionView = collectionView as unknown as ICollectionView & { focusManager: IFocusManager };
    this.nullFocusInfo.hideFocusIndicator = true;
    this.focusInfo = this.nullFocusInfo;
    this.nextFocusInfo = this.nullFocusInfo;
    this.focusIndicatorPoster = this.createFocusIndicator();
    this.continuousTransitionStrategy = new ContinuousFocusTransitionStrategy(this);
    this.instantTransitionStrategy = new InstantFocusTransitionStrategy(this);
    this.startEndTransitionStrategy = new StartEndFocusTransitionStrategy(this);
    this.activeTransitionStrategy = this.continuousTransitionStrategy;
  }

  /**
   * Creates the focus rectangle node with default properties.
   */
  private createFocusIndicator(): ISGNPoster {
    const focusIndicatorPoster = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    focusIndicatorPoster.update({
      id: 'focusIndicatorPoster',
      width: 300,
      height: 300,
      color: '#ffffff',
      translation: [0, 0],
      visible: false,
      opacity: 0,
      uri: this.nullFocusInfo.imageUri,
    });
    return focusIndicatorPoster;
  }

  /*******************************************************************
   * Public Methods
   *******************************************************************/

  /**
   * Updates the visibility of the focus rectangle based on the focus chain state.
   * @param applyInFlightPolicy - Whether the active transition may suppress visibility between endpoints.
   */
  updateFocusIndicatorPosterVisibility(applyInFlightPolicy = false): void {
    const isInFocusChain = this.collectionView.isInFocusChain();
    const needToBeHidden = this.nextFocusInfo?.hideFocusIndicator
      || (applyInFlightPolicy && this.activeTransitionStrategy.shouldHideInFlightIndicator());
    // Settled visibility belongs to the destination. Transition strategies may additionally
    // suppress the shared poster while it moves between endpoints, but completion still renders
    // the destination directly so interrupted movement cannot leave stale hidden state behind.
    const showFocus = isInFocusChain && !this.isFocusIndicatorSuppressed && !needToBeHidden;
    this.isFocusShown = showFocus;
    this.focusIndicatorPoster.opacity = showFocus
      ? this.activeTransitionStrategy.mapEndpointOpacity(1)
      : 0;
    // Only adopt a real URI. A missing/empty URI (e.g. the null fallback, or a row that doesn't
    // declare indicatorImageUri) must not clobber the last valid focus-rect image, otherwise the
    // rectangle silently disappears even though the row is focused and scrollable.
    const nextImageUri = this.nextFocusInfo?.imageUri;
    if (nextImageUri) {
      this.focusIndicatorPoster.uri = nextImageUri;
    }
  }

  /** Applies visibility for one endpoint without consulting the opposite endpoint. */
  renderTransitionEndpoint(info: IFocusInfo, opacity = 1): void {
    const showFocus = this.collectionView.isInFocusChain()
      && !this.isFocusIndicatorSuppressed
      && !info.hideFocusIndicator;
    this.isFocusShown = showFocus;
    const renderedOpacity = this.activeTransitionStrategy.mapEndpointOpacity(opacity);
    this.focusIndicatorPoster.opacity = showFocus ? renderedOpacity : 0;
    if (info.imageUri) {
      this.focusIndicatorPoster.uri = info.imageUri;
    }
  }

  private resolveTransitionType(info: IFocusInfo): CollectionViewFocusIndicatorTransitionType {
    return info.transitionType
      ?? this.collectionView.focusIndicatorTransitionType
      ?? CollectionViewFocusIndicatorTransitionType.Continuous;
  }

  private getTransitionStrategy(
    transitionType: CollectionViewFocusIndicatorTransitionType,
  ): ICollectionViewFocusTransitionStrategy {
    if (transitionType === CollectionViewFocusIndicatorTransitionType.Instant) {
      return this.instantTransitionStrategy;
    }
    if (transitionType === CollectionViewFocusIndicatorTransitionType.StartEnd) {
      return this.startEndTransitionStrategy;
    }
    return this.continuousTransitionStrategy;
  }

  private selectTransitionStrategy(info: IFocusInfo): void {
    const transitionType = this.resolveTransitionType(info);
    if (this.activeTransitionStrategy.type === transitionType) {
      return;
    }
    this.activeTransitionStrategy.reset();
    this.activeTransitionStrategy = this.getTransitionStrategy(transitionType);
    this.activeTransitionStrategy.reset();
  }

  getCurrentTransitionFocusInfo(): IFocusInfo {
    return this.focusInfo;
  }

  getNextTransitionFocusInfo(): IFocusInfo {
    return this.nextFocusInfo;
  }

  renderTransitionVisibility(): void {
    this.updateFocusIndicatorPosterVisibility(true);
  }

  setFocusIndicatorSuppressed(suppressed: boolean): void {
    this.isFocusIndicatorSuppressed = suppressed;
    this.updateFocusIndicatorPosterVisibility();
  }

  /** Starts the active strategy's long-press traversal lifecycle. */
  beginLongPressFocusTransition(): void {
    this.activeTransitionStrategy.beginLongPress();
  }

  /** Starts or continues the active strategy's overlapping rapid-press lifecycle. */
  beginRapidPressFocusTransition(): boolean {
    return this.activeTransitionStrategy.beginRapidPress();
  }

  /** Notifies the active strategy that a held direction was released. */
  endLongPressFocusTransition(): void {
    this.activeTransitionStrategy.endLongPress();
  }

  /** Completes the active strategy's long-press traversal at the selected endpoint. */
  completeLongPressFocusTransition(force = false): boolean {
    return this.activeTransitionStrategy.completeLongPress(force);
  }

  /** Completes the active strategy's queued rapid-press traversal. */
  completeRapidPressFocusTransition(): boolean {
    return this.activeTransitionStrategy.completeRapidPress();
  }


  renderNextFocusInfo(): void {
    this.activeTransitionStrategy.renderNext();
  }

  /**
   * Sets the next focus information for transitioning focus.
   * @param info - The next focus information.
   */
  setNextFocusInfo(info: IFocusInfo | undefined): void {
    // console.info('CVFM: Setting next focus info: ', info);
    if (info === undefined) {
      // console.warn('was passed undefined info');
      info = this.nullFocusInfo;
    }
    this.isAnimatingFocus = false;
    if (info.rowIndex === -1) {
      console.warn('Illegal index set');
      return;
    }
    this.nextFocusInfo = info;
    this.acceptFocusPercentTarget(info);
    this.selectTransitionStrategy(info);
    this.activeTransitionStrategy.onTargetAccepted();
  }

  /**
   * Sets the focus information and renders the focus indicator.
   * @param info - The focus information to set and render.
   * @returns
   */
  setAndRenderFocusInfo(info: IFocusInfo | undefined, preserveFocusPercentTransition = false): void {
    if (info === undefined) {
      info = this.nullFocusInfo;
    }
    this.isAnimatingFocus = false;
    if (info.rowIndex === -1) {
      console.warn('Illegal index set');
      return;
    }
    this.focusInfo = info;
    this.nextFocusInfo = info;
    if (!preserveFocusPercentTransition || this.percentTarget === undefined || this.focusPercent >= 1) {
      this.acceptFocusPercentTarget(info);
      this.focusPercent = 1;
      if (this.percentHasActiveRecipients) this.publishFocusPercents();
    }
    this.selectTransitionStrategy(info);
    this.activeTransitionStrategy.onFocusRendered();
    this.renderTransitionAppearance(1);
    this.updateFocusIndicatorPosterVisibility();
    const isCollectionViewFocused = this.collectionView.isInFocusChain();
    this.applyCellViewStatus(info.rowIndex, info.itemIndex, isCollectionViewFocused, !isCollectionViewFocused);
  }

  /**
   * Renders the focus rectangle while transitioning between items.
   * @param percent - The percentage of focus animation completion.
   */
  renderWhileMovingBetweenItems(percent: number): void {
    this.focusPercent = percent;
    if (this.percentHasActiveRecipients) this.publishFocusPercents();
    this.activeTransitionStrategy.onProgress(percent);
    if (percent >= 1.0) {
      this.setFocusComplete();
    }
  }

  /** Returns the rendered cell coordinate for an endpoint without changing logical focus. */
  private getLiveEndpointTranslation(info: IFocusInfo): [number, number] {
    const row = this.collectionView.getRowForIndex(info.rowIndex) as BaseCollectionViewRow<BaseCollectionViewLayout> | undefined;
    if (!row || info.itemIndex < 0) {
      return info.targetTranslation;
    }

    const rowY = row.isSticky
      ? row.screenYPosition
      : row.renderedListPosition - this.collectionView.virtualY;
    const clampedScreenPosition = row.layout.getScreenPositionForIndex(
      info.itemIndex,
      [row.xOffset, rowY + row.headerHeight],
    );
    // getScreenPositionForIndex intentionally clamps X to the viewport for pointer focus. Focus
    // transitions need the cell's real rendered X so they can distinguish an offscreen/travelling
    // target from one that has actually reached its focus anchor.
    const renderedX = row.layout.getHorizontalVirtualPositionForIndex(info.itemIndex)
      - row.layout.virtualPosition
      + row.xOffset;
    return [renderedX, clampedScreenPosition?.[1] ?? info.targetTranslation[1]];
  }

  /** Whether an intra-row Instant destination has not reached its final horizontal anchor yet. */
  private isHorizontalTargetStillSettling(info: IFocusInfo): boolean {
    if (this.focusInfo.rowIndex !== info.rowIndex || info.itemIndex < 0) {
      return false;
    }
    const liveTranslation = this.getLiveEndpointTranslation(info);
    return Math.abs(liveTranslation[0] - info.targetTranslation[0]) > 0.5;
  }

  /** Whether an Instant destination still needs vertical or horizontal collection movement. */
  isTransitionTargetStillSettling(info: IFocusInfo): boolean {
    return this.focusInfo.rowIndex !== info.rowIndex
      || this.isHorizontalTargetStillSettling(info);
  }

  /** Writes only endpoint translation so StartEnd avoids continuous size/style work. */
  renderTransitionTranslation(info: IFocusInfo, useLiveTranslation = false): void {
    const translation = useLiveTranslation ? this.getLiveEndpointTranslation(info) : info.targetTranslation;
    this.focusIndicatorPoster.translation = [
      info.feedbackOffsets[0] + translation[0],
      info.feedbackOffsets[1] + translation[1],
    ];
  }

  /**
   * Updates the appearance of the focus rectangle based on the animation progress.
   * @param percent - The percentage of focus animation completion.
   */
  renderTransitionAppearance(percent: number, useLiveEndpoint = false): void {
    const targetTranslation: [number, number] = useLiveEndpoint
      ? this.getLiveEndpointTranslation(this.nextFocusInfo)
      : this.nextFocusInfo.targetTranslation;
    const targetFeedbackOffsets = this.nextFocusInfo.feedbackOffsets;

    // Ensure there is a valid focus percentage to work with
    if (percent < 0.0 || this.nextFocusInfo === undefined) {
      console.warn('skipping illegal focus', percent, this.nextFocusInfo);
      return;
    } else if (percent >= 1.0) {

      this.renderTransitionEndpoint(this.nextFocusInfo);

      this.renderTransitionTranslation(this.nextFocusInfo, useLiveEndpoint);

      this.focusIndicatorPoster.width =
        this.nextFocusInfo.size[0] + targetFeedbackOffsets[2];

      this.focusIndicatorPoster.height =
        this.nextFocusInfo.size[1] + targetFeedbackOffsets[3];
      this.setIndicatorScale(this.nextFocusInfo.focusedScale, 1.0);
      this.focusIndicatorPoster.blendColor = this.nextFocusInfo.color;
      return;
    }


    if (!this.isAnimatingFocus) {
      this.isAnimatingFocus = true;
      this.renderTransitionVisibility();
    }

    const currentFeedbackOffsets = this.focusInfo.feedbackOffsets;
    const deltaWidth = this.nextFocusInfo.size[0] + targetFeedbackOffsets[2] - (this.focusInfo.size[0] + currentFeedbackOffsets[2]);
    const deltaHeight = this.nextFocusInfo.size[1] + targetFeedbackOffsets[3] - (this.focusInfo.size[1] + currentFeedbackOffsets[3]);

    const interpolatedWidth = this.focusInfo.size[0] + currentFeedbackOffsets[2] + deltaWidth * percent;
    const interpolatedHeight = this.focusInfo.size[1] + currentFeedbackOffsets[3] + deltaHeight * percent;

    this.setIndicatorScale(this.nextFocusInfo.focusedScale, percent);
    this.focusIndicatorPoster.width = interpolatedWidth;
    this.focusIndicatorPoster.height = interpolatedHeight;

    const currentTranslation = this.focusInfo.targetTranslation || [0, 0];
    const currentCorrectedTranslation = [currentTranslation[0] + currentFeedbackOffsets[0], currentTranslation[1] + currentFeedbackOffsets[1]];
    const targetCorrectedTranslaton = [targetTranslation[0] + targetFeedbackOffsets[0], targetTranslation[1] + targetFeedbackOffsets[1]];
    this.focusIndicatorPoster.translation = [
      currentCorrectedTranslation[0] + percent * (targetCorrectedTranslaton[0] - currentCorrectedTranslation[0]),
      currentCorrectedTranslation[1] + percent * (targetCorrectedTranslaton[1] - currentCorrectedTranslation[1])
    ];
  }

  /**
   * Marks the focus transition as complete and applies the focus to the row.
   */
  setFocusComplete(): void {
    this.focusPercent = 1;
    if (this.percentHasActiveRecipients) this.publishFocusPercents();
    console.debug('CollectionViewFocusManager: Focus transition complete');

    if (this.focusInfo) {
      const isSameRow = this.focusInfo.rowIndex === this.nextFocusInfo.rowIndex;
      this.applyCellViewStatus(this.focusInfo.rowIndex, this.focusInfo.itemIndex, false, !isSameRow);
    }

    this.focusInfo = this.nextFocusInfo;
    if (this.focusInfo) {
      console.debug(' -> ', this.focusInfo.rowIndex, this.focusInfo.itemIndex);
      this.collectionView.focusedIndices = [this.focusInfo.rowIndex, this.focusInfo.itemIndex];
      const focusedRow = this.collectionView.getFocusedRow();
      focusedRow!.focusedIndex = this.focusInfo.itemIndex;
      // Focus animations keep ticking after focus leaves the CV (scroll settling, EPG timeline
      // sync), so this completion can fire while another view owns focus. Styling the landing
      // cell as Focused then paints a focus image nobody can clear - onBlur already ran.
      this.applyCellViewStatus(this.focusInfo.rowIndex, this.focusInfo.itemIndex, this.collectionView.isInFocusChain(), false);
      this.activeTransitionStrategy.onFocusComplete();
    }
    this.applyFocusToRow(this.collectionView.isInFocusChain());
    this.speakAudioGuideItemForCurrentFocus();
    this.isAnimatingFocus = false;
  }

  /** Notifies the active strategy after CollectionView rendered settled row positions. */
  onFocusIndicatorLayoutSettled(): boolean {
    return this.activeTransitionStrategy.onLayoutSettled();
  }

  speakAudioGuideItemForCurrentFocus(force: boolean = false) {
    if (this.textToSpeechManager.getEnabled()) {
      console.debug('CollectionViewFocusManager: Speaking focus information');
      const focusedRow: CollectionRenderRow | undefined = this.collectionView.getFocusedRow();
      if (!focusedRow) {
        return;
      }
      const currentRowIndex = this.focusInfo.rowIndex;
      const currentItemIndex = this.focusInfo.itemIndex;

      const isNewRow = force || currentRowIndex !== this.lastSpokenRowIndex;
      const isNewItem = force || currentItemIndex !== this.lastSpokenItemIndex || isNewRow;

      this.lastSpokenRowIndex = currentRowIndex;
      this.lastSpokenItemIndex = currentItemIndex;

      if (focusedRow?._cacheKey === 'CustomViewRow') {
        //let rows with custom views handle their own audio guide
        return;
      }

      let text = '';
      if (isNewItem) {
        const item = this.collectionView.getFocusedDataSourceItem() as JsonData | undefined;
        const audioGuideLabel = item?.audioGuideLabel;
        const label = typeof audioGuideLabel === 'string' && audioGuideLabel.trim()
          ? audioGuideLabel
          : item?.title ?? '';
        text = `${label} Item ${currentItemIndex + 1} of ${focusedRow.content?.items?.length ?? 0}.`;
      }

      // Speak row label if it's a new row
      if (isNewRow) {
        const totalRows = this.collectionView.getRows().length;
        text = (focusedRow?.content.data.label ? `row ${focusedRow?.content.data.label}. Row ${currentRowIndex + 1} of ${totalRows}.` : `row ${currentRowIndex + 1} of ${totalRows}.`) + text;
      }

      if (isNewRow || isNewItem) {
        this.textToSpeechManager.sayAudioItem({
          text: text,
          flushPrevious: true //item !== undefined,
        });
      }
    }

  }

  speakSupplementaryAudioGuideItem(item: IAudioGuideItem | undefined): void {
    if (this.textToSpeechManager.getEnabled()) {
      this.textToSpeechManager.sayAudioItem(item);
    }
  }

  setIndicatorScale(scale?: number, progress: number = 1.0) {
    const size = this.nextFocusInfo?.size ?? [0, 0];
    const [w, h] = size;
    this.focusIndicatorPoster.scaleRotateCenter = [w / 2, h / 2];
    this.focusIndicatorPoster.scale = scale ? [scale, scale] : [1.0, 1.0];
  }

  /**
   * Applies the view status to the specified cell view.
   * @param rowIndex - The row index of the cell.
   * @param itemIndex - The item index of the cell.
   * @param focused - Whether the cell is focused.
   */
  applyCellViewStatus(rowIndex: number, itemIndex: number, focused: boolean, isFootprint: boolean = false) {
    const cell = this.collectionView.getCellForIndex(rowIndex, itemIndex);
    if (cell) {
      const isSelected = cell.row.selectedIndex === itemIndex && cell.row.showSelectedStyles;
      let status: ViewStatus;
      if (focused) {
        status = isSelected ? ViewStatus.FocusSelected : ViewStatus.Focused;
      } else {
        if (isSelected) {
          status = ViewStatus.Selected;
        } else {
          status = cell.row.showFocusFootprint && isFootprint ? ViewStatus.FocusFootprint : ViewStatus.Normal;
        }
      }
      cell.applyViewStatus(status);
      const scale = this.focusInfo.focusedScale;
      if (scale !== undefined) {
        cell.applyScale(focused ? scale : 1.0);
      } else {
        cell.applyScale(1.0);
      }
    }
  }

  /**
   * Resets focus manager state to initial values.
   * Called when the collection view is cleared (e.g. DataSourceChangeType.Clear).
   */
  reset(): void {
    // Invalidate active bindings without delivering into released presentation objects.
    for (const rowKey in this.percentRows) {
      const row = this.percentRows[rowKey];
      for (const itemKey in row.cells) {
        row.cells[itemKey].owner = undefined;
        row.cells[itemKey].cell = undefined;
      }
    }
    this.percentRows = {};
    this.percentHeaderRows = {};
    this.percentRecipientCount = 0;
    this.percentHasActiveRecipients = false;
    this.percentSupplementaryHasRecipients = false;
    this.percentSource = undefined;
    this.percentTarget = undefined;
    this.percentSupplementaryRowKey = '';
    this.focusInfo = this.nullFocusInfo;
    this.nextFocusInfo = this.nullFocusInfo;
    this.isAnimatingFocus = false;
    this.continuousTransitionStrategy.reset();
    this.instantTransitionStrategy.reset();
    this.startEndTransitionStrategy.reset();
    this.activeTransitionStrategy = this.continuousTransitionStrategy;
    this.focusPercent = 1;
    this.lastSpokenRowIndex = -1;
    this.lastSpokenItemIndex = -1;
    this.isFocusShown = false;
    this.updateFocusIndicatorPosterVisibility();
  }

  /**
   * Breaks reference cycles back to the owning CollectionView and transition strategies
   * when the CollectionView is released on Roku. Call {@link reattach} on pool reuse.
   */
  release(): void {
    this.reset();
    this.continuousTransitionStrategy?.detachHost?.();
    this.instantTransitionStrategy?.detachHost?.();
    this.startEndTransitionStrategy?.detachHost?.();
    this.collectionView = undefined as unknown as ICollectionView & { focusManager: IFocusManager };
  }

  /**
   * Restores references after a pooled CollectionView is taken from InstancePool.
   */
  reattach(collectionView: ICollectionView): void {
    this.collectionView = collectionView as unknown as ICollectionView & { focusManager: IFocusManager };
    if (!this.focusIndicatorPoster) {
      this.focusIndicatorPoster = this.createFocusIndicator();
    }
    this.continuousTransitionStrategy?.attachHost?.(this);
    this.instantTransitionStrategy?.attachHost?.(this);
    this.startEndTransitionStrategy?.attachHost?.(this);
  }

  /** Registers only realized, opted-in cells. Called after content/style binding. */
  registerFocusPercentCell(cell: ICollectionViewCell, force = false): void {
    if ((!cell.supportsFocusPercent && !cell.supportsRowFocusPercent) || !cell.setFocusPercents) {
      cell._focusPercentRegistration?.owner?.unregisterFocusPercentCell?.(cell);
      return;
    }
    if (this.percentOwnerId === '') this.percentOwnerId = `${getUniqueViewId()}`;
    // Layout already bound this row; do not resolve it again through the collection.
    const cellRow = cell.row;
    const rowKey = cellRow.content?.id || cellRow.id || cellRow.index.toString();
    let registration = cell._focusPercentRegistration;
    if (registration?.owner !== undefined) {
      if (registration.ownerId !== this.percentOwnerId || registration.rowKey !== rowKey || registration.itemIndex !== cell.index
        || registration.supportsFocusPercent !== (cell.supportsFocusPercent === true)
        || registration.supportsRowFocusPercent !== (cell.supportsRowFocusPercent === true)) {
        registration.owner.unregisterFocusPercentCell?.(cell);
      } else if (!force
        && !registration.needsInitialization
        && (!cell.supportsFocusPercent || cell.focusPercent !== undefined)
        && (!cell.supportsRowFocusPercent || cell.rowFocusPercent !== undefined)) {
        // Retained bindings receive movement/focus updates through dispatch. Hide,
        // rebind and reset detach them; forced or uninitialized bindings continue below.
        return;
      }
    }
    if (registration === undefined) {
      registration = {
        cell, rowKey, itemIndex: cell.index, rowCellIndex: -1, ownerId: '',
        supportsFocusPercent: cell.supportsFocusPercent === true,
        supportsRowFocusPercent: cell.supportsRowFocusPercent === true,
        needsInitialization: true,
      };
      cell._focusPercentRegistration = registration;
    }
    if (registration.owner === undefined) {
      registration.owner = this;
      registration.cell = cell;
      registration.ownerId = this.percentOwnerId;
      registration.rowKey = rowKey;
      registration.itemIndex = cell.index;
      registration.rowCellIndex = -1;
      registration.supportsFocusPercent = cell.supportsFocusPercent === true;
      registration.supportsRowFocusPercent = cell.supportsRowFocusPercent === true;
      const row = this.getFocusPercentRowRecipients(rowKey);
      row.cells[cell.index.toString()] = registration;
      row.cellCount++;
      if (cell.supportsRowFocusPercent) {
        registration.rowCellIndex = row.rowCells.length;
        row.rowCells.push(registration);
        // Inactive rows stop sampling. A newly initialized recipient must not
        // inherit the row's old delivery cache, especially across a subsequent blur.
        row.lastRowPercent = -1;
      }
      this.percentRecipientCount++;
      this.refreshFocusPercentRecipients(rowKey);
      force = true;
    }
    force = force || registration.needsInitialization;
    registration.needsInitialization = false;
    this.percentInFocusChain = this.collectionView.isInFocusChain();
    this.publishFocusPercentCell(registration, force);
  }

  unregisterFocusPercentCell(cell: ICollectionViewCell): void {
    const registration = cell._focusPercentRegistration;
    if (registration?.owner === undefined || registration.ownerId !== this.percentOwnerId) return;
    const row = this.percentRows[registration.rowKey];
    if (row !== undefined) {
      delete row.cells[registration.itemIndex.toString()];
      const index = registration.rowCellIndex;
      if (index >= 0) {
        // Cross-cell callback order is unspecified. Keep removal constant-time,
        // and skip the row array entirely for item-only recipients.
        const last = row.rowCells.pop();
        if (last !== undefined && index < row.rowCells.length) {
          row.rowCells[index] = last;
          last.rowCellIndex = index;
        }
        registration.rowCellIndex = -1;
      }
      row.cellCount--;
      if (row.cellCount === 0 && !row.header) delete this.percentRows[registration.rowKey];
    }
    registration.owner = undefined;
    // Break the cell -> storage -> cell cycle while the storage stays reusable.
    registration.cell = undefined;
    this.percentRecipientCount--;
    this.refreshFocusPercentRecipients(registration.rowKey);
  }

  registerRowFocusPercentHeader(rowIndex: number, header: ICollectionViewRowFocusPercentHeader, force = false): void {
    if (!header.supportsRowFocusPercent) return;
    if (!header._hid) header._hid = `${getUniqueViewId()}`;
    const rowKey = this.getFocusPercentRowKey(rowIndex);
    const previousRowKey = this.percentHeaderRows[header._hid];
    if (previousRowKey !== undefined && previousRowKey !== rowKey) {
      this.unregisterRowFocusPercentHeader(header);
    }
    const row = this.getFocusPercentRowRecipients(rowKey);
    if (row.header?._hid !== header._hid) {
      if (!row.header) this.percentRecipientCount++;
      if (row.header?._hid) delete this.percentHeaderRows[row.header._hid];
      row.header = header;
      this.percentHeaderRows[header._hid] = rowKey;
      row.lastRowPercent = -1;
      this.refreshFocusPercentRecipients(rowKey);
      force = true;
    }
    this.percentInFocusChain = this.collectionView.isInFocusChain();
    header.setRowFocusPercent(this.getPublishedRowFocusPercent(rowKey), force);
  }

  unregisterRowFocusPercentHeader(header: ICollectionViewRowFocusPercentHeader): void {
    const id = header._hid;
    if (!id) return;
    const rowKey = this.percentHeaderRows[id];
    if (rowKey === undefined) return;
    delete this.percentHeaderRows[id];
    // Visibility changes detach headers during rendering. Use the saved row,
    // not the header's mutable row binding or a scan of unrelated recipients.
    const row = this.percentRows[rowKey];
    if (row?.header?._hid !== id) return;
    row.header = undefined;
    this.percentRecipientCount--;
    if (row.cellCount === 0) delete this.percentRows[rowKey];
    this.refreshFocusPercentRecipients(rowKey);
  }

  syncFocusPercentFocusChain(): void {
    if (!this.percentHasActiveRecipients) return;
    if (this.percentInFocusChain === this.collectionView.isInFocusChain()) return;
    this.publishFocusPercents();
  }

  setFocusPercentSupplementary(rowIndex = -1): void {
    const rowKey = rowIndex < 0 ? '' : this.getFocusPercentRowKey(rowIndex);
    if (this.percentSupplementaryRowKey === rowKey) return;
    const previousRowKey = this.percentSupplementaryRowKey;
    this.percentSupplementaryRowKey = rowKey;
    if (this.percentRecipientCount === 0) return;
    this.refreshFocusPercentRecipients();
    this.publishFocusPercents();
    if (previousRowKey !== '') this.publishFocusPercentRow(previousRowKey);
    if (rowKey !== '') this.publishFocusPercentRow(rowKey);
  }

  private getFocusPercentRowKey(rowIndex: number): string {
    const row = this.collectionView.getRowForIndex(rowIndex);
    const contentId = row?.content?.id;
    if (contentId) return contentId;
    const rowId = row?.id;
    if (rowId) return rowId;
    return rowIndex.toString();
  }

  private getFocusPercentRowRecipients(rowKey: string): FocusPercentRowRecipients {
    let row = this.percentRows[rowKey];
    if (row === undefined) {
      row = { cells: {}, rowCells: [], cellCount: 0, lastRowPercent: -1 };
      this.percentRows[rowKey] = row;
    }
    return row;
  }

  /** Membership changes at target/registration boundaries, never on movement ticks. */
  private refreshFocusPercentRecipients(changedRowKey?: string): void {
    const source = this.percentSource;
    const target = this.percentTarget;
    if (source !== undefined && (changedRowKey === undefined || source.rowKey === changedRowKey)) {
      source.hasRecipients = this.hasFocusPercentRecipients(source);
    }
    if (target !== undefined && (changedRowKey === undefined || target.rowKey === changedRowKey)) {
      target.hasRecipients = this.hasFocusPercentRecipients(target);
    }
    if (changedRowKey === undefined || this.percentSupplementaryRowKey === changedRowKey) {
      const supplementary = this.percentRows[this.percentSupplementaryRowKey];
      this.percentSupplementaryHasRecipients = supplementary !== undefined
        && (supplementary.rowCells.length > 0 || supplementary.header !== undefined);
    }
    this.percentHasActiveRecipients = source?.hasRecipients === true
      || target?.hasRecipients === true
      || this.percentSupplementaryHasRecipients;
  }

  private hasFocusPercentRecipients(endpoint: FocusPercentEndpoint): boolean {
    if (this.percentRecipientCount === 0) return false;
    const row = this.percentRows[endpoint.rowKey];
    if (row === undefined) return false;
    if (row.rowCells.length > 0 || row.header !== undefined) return true;
    return row.cells[endpoint.itemIndex.toString()]?.cell?.supportsFocusPercent === true;
  }

  private acceptFocusPercentTarget(info: IFocusInfo): void {
    const rowKey = this.getFocusPercentRowKey(info.rowIndex);
    const previousTarget = this.percentTarget;
    if (previousTarget !== undefined) {
      if (previousTarget.rowKey === rowKey) {
        if (previousTarget.itemIndex === info.itemIndex) return;
      }
    }
    const previousSource = this.percentSource;
    // Save the retiring identity before reusing the records. A third destination
    // must still clear its old source even when the new pair has no listeners.
    const retiredRowKey = previousSource?.rowKey;
    const retiredItemIndex = previousSource?.itemIndex ?? -1;
    const retireSource = previousSource?.hasRecipients === true;
    // A completed transition has only one focused endpoint. Only interruptions need
    // interpolation; normal focus changes can use the known settled values directly.
    const isSettled = this.focusPercent >= 1;
    const targetItemStart = isSettled ? 0 : this.getLogicalItemFocusPercent(rowKey, info.itemIndex);
    let targetRowStart = 0;
    if (isSettled) {
      if (previousTarget !== undefined) {
        if (previousTarget.rowKey === rowKey) targetRowStart = 1;
      }
    } else {
      targetRowStart = this.getLogicalRowFocusPercent(rowKey);
    }
    let source: FocusPercentEndpoint | undefined;
    if (previousTarget !== undefined) {
      const itemStart = isSettled ? 1 : this.getLogicalItemFocusPercent(previousTarget.rowKey, previousTarget.itemIndex);
      const rowStart = isSettled ? 1 : this.getLogicalRowFocusPercent(previousTarget.rowKey);
      // Sample both endpoints before mutating either retained record.
      if (previousSource !== undefined) {
        source = previousSource;
        source.rowKey = previousTarget.rowKey;
        source.itemIndex = previousTarget.itemIndex;
        source.itemStart = itemStart;
        source.rowStart = rowStart;
      } else {
        source = { rowKey: previousTarget.rowKey, itemIndex: previousTarget.itemIndex, itemStart, rowStart, hasRecipients: false };
      }
    }
    this.percentSource = source;
    if (previousTarget !== undefined) {
      previousTarget.rowKey = rowKey;
      previousTarget.itemIndex = info.itemIndex;
      previousTarget.itemStart = targetItemStart;
      previousTarget.rowStart = targetRowStart;
    } else {
      this.percentTarget = { rowKey, itemIndex: info.itemIndex, itemStart: targetItemStart, rowStart: targetRowStart, hasRecipients: false };
    }
    this.focusPercent = 0;
    // Keep transition history for first acquisition and reversals, but do not
    // resolve membership in an empty registry. Registration refreshes it when
    // the first recipient arrives; final removal clears the cached flags.
    if (this.percentRecipientCount === 0) return;
    this.refreshFocusPercentRecipients();
    this.publishFocusPercents();
    // Third destinations retire old endpoints once; no growing collection of trailing animations.
    if (retireSource && retiredRowKey !== undefined) {
      this.publishFocusPercentRow(retiredRowKey);
      this.publishFocusPercentEndpoint(retiredRowKey, retiredItemIndex);
    }
  }

  private getLogicalItemFocusPercent(rowKey: string, itemIndex: number): number {
    // Bound samples on consumption, not on callbacks-disabled movement ticks. The
    // indicator retains its original progress semantics, including the negative guard.
    const progress = this.focusPercent;
    const target = this.percentTarget;
    if (target?.rowKey === rowKey && target.itemIndex === itemIndex) {
      if (progress >= 1) return 1;
      if (progress <= 0) return target.itemStart;
      return target.itemStart + (1 - target.itemStart) * progress;
    }
    const source = this.percentSource;
    if (source?.rowKey === rowKey && source.itemIndex === itemIndex) {
      if (progress >= 1) return 0;
      if (progress <= 0) return source.itemStart;
      return source.itemStart * (1 - progress);
    }
    return 0;
  }

  private getLogicalRowFocusPercent(rowKey: string): number {
    const progress = this.focusPercent;
    const target = this.percentTarget;
    if (target?.rowKey === rowKey) {
      if (progress >= 1) return 1;
      if (progress <= 0) return target.rowStart;
      return target.rowStart + (1 - target.rowStart) * progress;
    }
    const source = this.percentSource;
    if (source?.rowKey === rowKey) {
      if (progress >= 1) return 0;
      if (progress <= 0) return source.rowStart;
      return source.rowStart * (1 - progress);
    }
    return 0;
  }

  private getPublishedRowFocusPercent(rowKey: string): number {
    if (!this.percentInFocusChain) return 0;
    if (this.percentSupplementaryRowKey !== '') return this.percentSupplementaryRowKey === rowKey ? 1 : 0;
    return this.getLogicalRowFocusPercent(rowKey);
  }

  private publishFocusPercentCell(registration: ICollectionViewFocusPercentRegistration, force = false): void {
    // Only active row membership reaches publication.
    const cell = registration.cell!;
    const itemPercent = this.percentInFocusChain && this.percentSupplementaryRowKey === ''
      ? this.getLogicalItemFocusPercent(registration.rowKey, registration.itemIndex)
      : 0;
    const rowPercent = this.getPublishedRowFocusPercent(registration.rowKey);
    if (!force
      && (!cell.supportsFocusPercent || cell.focusPercent === itemPercent)
      && (!cell.supportsRowFocusPercent || cell.rowFocusPercent === rowPercent)) return;
    cell.setFocusPercents?.(itemPercent, rowPercent, force);
  }

  private publishFocusPercentEndpoint(rowKey: string, itemIndex: number): void {
    const registration = this.percentRows[rowKey]?.cells[itemIndex.toString()];
    if (registration?.cell?.supportsFocusPercent) this.publishFocusPercentCell(registration);
  }

  private publishFocusPercentRow(rowKey: string): void {
    const row = this.percentRows[rowKey];
    if (!row) return;
    const rowPercent = this.getPublishedRowFocusPercent(rowKey);
    if (row.lastRowPercent === rowPercent) return;
    row.lastRowPercent = rowPercent;
    // Swap-removal during a callback can only move an already visited tail into
    // an earlier slot. Equal samples are skipped, so remaining cells are not missed.
    for (let index = row.rowCells.length - 1; index >= 0; index--) {
      const registration = row.rowCells[index];
      // A callback may remove several cells and shorten the array past this slot.
      if (registration !== undefined) this.publishFocusPercentCell(registration);
    }
    row.header?.setRowFocusPercent(rowPercent);
  }

  private publishFocusPercents(): void {
    if (!this.percentHasActiveRecipients) return;
    this.percentInFocusChain = this.collectionView.isInFocusChain();
    const source = this.percentSource;
    const target = this.percentTarget;
    if (source?.hasRecipients) {
      this.publishFocusPercentRow(source.rowKey);
      this.publishFocusPercentEndpoint(source.rowKey, source.itemIndex);
    }
    if (target?.hasRecipients) {
      this.publishFocusPercentRow(target.rowKey);
      this.publishFocusPercentEndpoint(target.rowKey, target.itemIndex);
    }
    if (this.percentSupplementaryHasRecipients) this.publishFocusPercentRow(this.percentSupplementaryRowKey);
  }

  /**
   * Applies focus to the currently focused row in the collection view.
   * @param focused - Whether the collection view remains in the focus chain.
   */
  applyFocusToRow(focused: boolean) {
    this.updateFocusIndicatorPosterVisibility();
    if (focused) {
      const targetRow = this.collectionView.getFocusedRow()!;
      // BaseView.focusedChildId is set when CustomViewRow's embedded view receives focus (via
      // notifyOnFocusedChildChange). Rows without focusTarget never call setFocus, so that id
      // stays stale unless we clear it when focus moves to a normal row.
      const cvWithChildId = this.collectionView as ICollectionView & {
        focusManager: IFocusManager;
        focusedChildId?: string;
      };
      if (targetRow?.canReceiveFocus) {
        if (targetRow.focusTarget) {
          // On device, focusManager.setFocus fails if the target node is not visible.
          // CustomViewRow can be excluded from the visible range when it has 0 height during
          // layout (e.g. hero at row 0). Ensure the row is on screen before setting focus.
          const row = targetRow as BaseCollectionViewRow<BaseCollectionViewLayout>;
          if (!row.isOnScreen && row.layout) {
            row.onEnterScreen();
          }
          const focusTarget = targetRow.focusTarget as unknown as IHosannaView<ViewState>;
          const focusedView = this.collectionView.focusManager.focusedView as BaseView<ViewState> | undefined;
          if (!focusedView || !focusedView.isDescendantOf(focusTarget)) {
            this.collectionView.focusManager.setFocus(focusTarget as unknown as IFocusable);
          }
        } else {
          cvWithChildId.focusedChildId = undefined;
          this.collectionView.focusManager.setFocus(this.collectionView as unknown as IFocusable);
        }
      } else {
        cvWithChildId.focusedChildId = undefined;
        // console.info("Row cannot receive focus", targettRow);
        this.collectionView.focusManager.setFocus(this.collectionView);
      }

    }
  }
}
