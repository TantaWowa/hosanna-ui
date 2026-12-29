import {
  CollectionViewSupplementaryKind,
  IBaseCollectionViewRow,
  ICollectionViewFooterSettings,
  ICollectionViewHeaderSettings,
  ICollectionViewSupplementaryPresentationState,
  CollectionViewItemBounds,
} from './CollectionViewAPI';
import { IAudioGuideItem, IReusable } from '@hs-src/hosanna-ui/hosanna-api';
import { IViewFragment, ViewFragmentFocusPercentCallbackHandler } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { applyFragmentConstraints } from '@hs-src/hosanna-ui/lib/FragmentConstraints';
import { applyFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';

export type CollectionViewSupplementarySettings = ICollectionViewHeaderSettings | ICollectionViewFooterSettings;

/**
 * Fragment-backed behavior object for CollectionView row headers and footers.
 *
 * A fragment-only supplementary uses this class directly. Applications that need
 * measurement or live presentation behavior subclass it and override the protected
 * hooks, while CollectionView remains responsible for placement and lifecycle.
 */
export class CollectionViewSupplementaryView implements IReusable {
  /** The owned fragment. Subclasses may update its named views from lifecycle hooks. */
  fragment: IViewFragment | undefined;

  /** The row currently using this supplementary view. */
  protected row!: IBaseCollectionViewRow;

  /** Whether this instance is acting as a header or footer. */
  protected kind!: CollectionViewSupplementaryKind;

  /** The raw header or footer settings for this instance. */
  protected settings!: CollectionViewSupplementarySettings;

  /** Provider used to acquire and release the owned fragment. */
  protected viewFragmentProvider!: IViewFragmentProvider;

  private componentKey = '';
  private measuredHeight = 0;
  private displayable = true;
  private continuousPresentationUpdates = false;
  private lastItemCount = -1;
  private lastFocusedIndex = -2;
  private lastTargetIndex = -2;
  private lastPresentationIndex = -2;
  private lastFirstVisibleIndex = -2;
  private lastLastVisibleIndex = -2;
  private lastVirtualPosition = -999999999;
  private lastProgress = -1;
  private lastIsAnimating = false;
  protected isFocused = false;
  protected presentationState: ICollectionViewSupplementaryPresentationState | undefined;
  private renderedX = 0;
  private renderedY = 0;

  /** Override with true for a custom controller hook; fragment callbacks opt in automatically. */
  supportsRowFocusPercent = false;
  rowFocusPercent: number | undefined;
  private customSupportsRowFocusPercent: boolean | undefined;
  private rowFocusPercentCallbacks: ViewFragmentFocusPercentCallbackHandler[] | undefined;

  /**
   * Mounts this controller for a row and creates its fragment, when configured.
   * This is layout infrastructure; subclasses should use {@link onConfigure}.
   */
  configure(
    row: IBaseCollectionViewRow,
    kind: CollectionViewSupplementaryKind,
    settings: CollectionViewSupplementarySettings,
    componentKey: string,
    viewFragmentProvider: IViewFragmentProvider,
  ): void {
    this.row = row;
    this.kind = kind;
    this.settings = settings;
    this.componentKey = componentKey;
    this.viewFragmentProvider = viewFragmentProvider;
    this.continuousPresentationUpdates = settings.presentationUpdateMode === 'continuous';

    if (componentKey !== '') {
      this.fragment = viewFragmentProvider.getViewFragmentByStyleKey(componentKey);
      if (this.fragment) {
        viewFragmentProvider.appendChild(row.container, this.fragment.view);
        this.fragment.view.visible = false;
        this.applyContent();
      }
    }

    this.onConfigure();
    if (this.customSupportsRowFocusPercent === undefined) {
      this.customSupportsRowFocusPercent = this.supportsRowFocusPercent;
    }
    this.rowFocusPercentCallbacks = this.fragment?.callbacks?.onRowFocusPercentChanged;
    this.supportsRowFocusPercent = this.customSupportsRowFocusPercent || (this.rowFocusPercentCallbacks?.length ?? 0) > 0;
    this.rowFocusPercent = undefined;
    if (this.fragment?.rowFocusPercent !== undefined) {
      this.fragment.rowFocusPercent = undefined;
    }
    this.measuredHeight = Math.max(0, this.measureHeight());
    this.displayable = this.shouldDisplay();
  }

  /** Rebinds row data and optionally refreshes settings after a CollectionView change. */
  updateContent(settings?: CollectionViewSupplementarySettings): void {
    if (settings !== undefined) {
      this.settings = settings;
      this.continuousPresentationUpdates = settings.presentationUpdateMode === 'continuous';
    }
    this.applyContent();
    this.onContentChanged();
    this.measuredHeight = Math.max(0, this.measureHeight());
    this.displayable = this.shouldDisplay();
  }

  /** Returns the height measured by the controller's last configuration pass. */
  getMeasuredHeight(): number {
    return this.measuredHeight;
  }

  /** Returns whether the controller currently has content for CollectionView to display. */
  getShouldDisplay(): boolean {
    return this.displayable;
  }

  /** Positions the owned fragment at a layout-authoritative row coordinate. */
  renderAt(x: number, y: number): void {
    this.renderedX = x;
    this.renderedY = y;
    if (this.fragment) {
      this.fragment.view.translation = [x, y];
    }
  }

  /** Updates visibility without making the supplementary content focusable. */
  setVisible(visible: boolean): void {
    if (this.fragment) {
      this.fragment.view.visible = visible;
    }
  }

  /** Returns whether this supplementary is eligible for CollectionView-owned focus. */
  canReceiveFocus(): boolean {
    return 'isFocusable' in this.settings
      && this.settings.isFocusable === true
      && this.displayable
      && this.measuredHeight > 0;
  }

  /** Applies the focused presentation through the same complete data-map lifecycle as content. */
  setFocused(focused: boolean): void {
    if (this.isFocused === focused) {
      return;
    }
    this.isFocused = focused;
    this.applyContent();
  }

  /** Receives row focus without triggering content binding, measurement, or presentation updates. */
  setRowFocusPercent(value: number, force = false): void {
    if (!this.supportsRowFocusPercent || (!force && this.rowFocusPercent === value)) {
      return;
    }
    this.rowFocusPercent = value;
    const fragment = this.fragment;
    if (fragment !== undefined && this.rowFocusPercentCallbacks && this.rowFocusPercentCallbacks.length > 0) {
      fragment.rowFocusPercent = value;
      for (const callback of this.rowFocusPercentCallbacks) {
        callback(fragment, value);
      }
    }
    if (this.customSupportsRowFocusPercent) {
      this.onRowFocusPercentChanged(value);
    }
  }

  /** Custom controllers opt in with supportsRowFocusPercent and update retained presentation here. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onRowFocusPercentChanged(_value: number): void {
    // Optional subclass hook.
  }

  /** Returns one optional audio-guide announcement for the whole supplementary. */
  getAudioGuideItem(): IAudioGuideItem | undefined {
    return undefined;
  }

  /** Returns the rendered interaction rectangle in CollectionView-local coordinates. */
  getInteractionBounds(): CollectionViewItemBounds {
    return {
      x: this.renderedX,
      y: this.renderedY,
      width: Math.max(0, this.row.viewportWidth - this.renderedX),
      height: this.measuredHeight,
    };
  }

  /**
   * Delivers row presentation state. Discrete controllers are called only when
   * focus/count state changes; continuous controllers also receive scroll changes.
   */
  updatePresentation(state: ICollectionViewSupplementaryPresentationState): void {
    const discreteChanged =
      state.itemCount !== this.lastItemCount
      || state.focusedIndex !== this.lastFocusedIndex
      || state.targetIndex !== this.lastTargetIndex
      || state.presentationIndex !== this.lastPresentationIndex
      || state.isAnimating !== this.lastIsAnimating;
    let continuousChanged = false;
    if (this.continuousPresentationUpdates) {
      continuousChanged = state.firstVisibleIndex !== this.lastFirstVisibleIndex
        || state.lastVisibleIndex !== this.lastLastVisibleIndex
        || state.virtualPosition !== this.lastVirtualPosition
        || state.progress !== this.lastProgress;
    }

    if (!discreteChanged && !continuousChanged) {
      return;
    }

    this.lastItemCount = state.itemCount;
    this.lastFocusedIndex = state.focusedIndex;
    this.lastTargetIndex = state.targetIndex;
    this.lastPresentationIndex = state.presentationIndex;
    this.lastFirstVisibleIndex = state.firstVisibleIndex;
    this.lastLastVisibleIndex = state.lastVisibleIndex;
    this.lastVirtualPosition = state.virtualPosition;
    this.lastProgress = state.progress;
    this.lastIsAnimating = state.isAnimating;
    this.presentationState = state;
    this.applyContent();
    this.onPresentationChanged(state);
  }

  /**
   * Produces the complete fragment data map for a lifecycle pass. The base class
   * is deliberately the sole applyDataMap caller so subclasses cannot create a
   * second, stale write path.
   */
  protected prepareFragmentData(
    rowData: Record<string, unknown>,
    _presentationState: ICollectionViewSupplementaryPresentationState | undefined,
  ): Record<string, unknown> {
    return rowData;
  }

  /** Called after the fragment and initial row data are ready. */
  protected onConfigure(): void {
    // Optional subclass hook.
  }

  /** Called after changed row data has been applied to the fragment. */
  protected onContentChanged(): void {
    // Optional subclass hook.
  }

  /**
   * Measures reserved row space. Override for content-driven headers or footers.
   * Explicit row height remains the total row height, including supplementary views.
   */
  protected measureHeight(): number {
    return this.settings.height ?? 0;
  }

  /** Allows content-driven supplementaries to collapse without owning layout visibility. */
  protected shouldDisplay(): boolean {
    return true;
  }

  /** Called when the relevant discrete or continuous presentation state changes. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onPresentationChanged(_state: ICollectionViewSupplementaryPresentationState): void {
    // Optional subclass hook.
  }

  onWillRelease(): void {
    if (this.fragment) {
      if (this.fragment.rowFocusPercent !== undefined) {
        this.fragment.rowFocusPercent = undefined;
      }
      this.fragment.view.visible = false;
      this.viewFragmentProvider.markFragmentForRemoval(this.fragment);
      this.viewFragmentProvider.releaseFragment(this.fragment);
      this.fragment = undefined;
    }
    this.componentKey = '';
    this.measuredHeight = 0;
    this.displayable = true;
    this.isFocused = false;
    this.presentationState = undefined;
    this.renderedX = 0;
    this.renderedY = 0;
    this.rowFocusPercent = undefined;
    this.rowFocusPercentCallbacks = undefined;
    this.row = undefined as unknown as IBaseCollectionViewRow;
    this.settings = undefined as unknown as CollectionViewSupplementarySettings;
    this.supportsRowFocusPercent = this.customSupportsRowFocusPercent ?? this.supportsRowFocusPercent;
    this.resetPresentationState();
  }

  onWillReuse(): void {
    this.fragment = undefined;
    this.componentKey = '';
    this.measuredHeight = 0;
    this.displayable = true;
    this.isFocused = false;
    this.presentationState = undefined;
    this.renderedX = 0;
    this.renderedY = 0;
    this.rowFocusPercent = undefined;
    this.rowFocusPercentCallbacks = undefined;
    this.row = undefined as unknown as IBaseCollectionViewRow;
    this.settings = undefined as unknown as CollectionViewSupplementarySettings;
    this.supportsRowFocusPercent = this.customSupportsRowFocusPercent ?? this.supportsRowFocusPercent;
    this.resetPresentationState();
  }

  private applyContent(): void {
    const fragment = this.fragment;
    const rowData = this.row.content.data;
    if (!fragment || !rowData) {
      return;
    }
    const data = this.prepareFragmentData(rowData, this.presentationState);
    if (fragment.$supportsDataMap) {
      applyDataMap(fragment, data);
    }
    const cellSize = this.row.cellSize;
    const computed = applyFragmentComputed(fragment, data, {
      cellWidth: cellSize[0],
      cellHeight: cellSize[1],
    });
    applyFragmentConstraints(fragment, {
      cellWidth: cellSize[0],
      cellHeight: cellSize[1],
      computed: computed,
    });
  }

  private resetPresentationState(): void {
    this.lastItemCount = -1;
    this.lastFocusedIndex = -2;
    this.lastTargetIndex = -2;
    this.lastPresentationIndex = -2;
    this.lastFirstVisibleIndex = -2;
    this.lastLastVisibleIndex = -2;
    this.lastVirtualPosition = -999999999;
    this.lastProgress = -1;
    this.lastIsAnimating = false;
  }
}
