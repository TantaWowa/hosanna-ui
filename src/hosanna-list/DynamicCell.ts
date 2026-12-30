import { applyFragmentFocusStyle } from '@hs-src/hosanna-ui/lib/FragmentFocusStyle';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { BaseCell } from './BaseCell';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { IAppConfig, isFragmentStyleStale, IViewFragment, IViewFragmentStyle, ViewFragmentCallbackHandler, ViewFragmentCallbackType, ViewFragmentFocusPercentCallbackHandler } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { scrollJankChildCount, scrollJankDuration, scrollJankLog, scrollJankNodeId, scrollJankNow } from '@hs-src/hosanna-ui/lib/ScrollJankLogger';
import {
  applyFragmentConstraints,
  applyFragmentConstraintsWithContentHeight,
  applyStaticAndDynamicFragmentConstraints,
} from '@hs-src/hosanna-ui/lib/FragmentConstraints';
import {
  buildConstraintLayoutCacheKeys,
  buildFullLayoutCacheKey,
  type IFragmentLayoutCacheKeyInput,
} from '@hs-src/hosanna-ui/lib/FragmentConstraintLayoutKey';
import { FragmentConstraintSession } from '@hs-src/hosanna-ui/lib/FragmentConstraintSession';
import { applyConstraintSplitToDataMap } from '@hs-src/hosanna-ui/lib/FragmentConstraintRuleSplit';
import { getFragmentPerfAbMode } from '@hs-src/hosanna-ui/lib/FragmentPerfInstrumentation';
import { applyFragmentComputed, fragmentDataMapReferencesFocus, isComputedReference } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IBaseCollectionViewRow, ICollectionViewDataSourceItem, ICollectionViewFocusManager, ILoadingItem } from './CollectionViewAPI';

/**
 * `DynamicCell` is an extension of `BaseCell` that dynamically manages its view fragment.
 * It handles style changes, view status updates, and rendering within a collection view.
 */
export class DynamicCell extends BaseCell {
  /**
   * Injected provider for managing view fragments.
   */
  @inject({ eager: true }) private viewFragmentProvider!: IViewFragmentProvider;

  @inject({ eager: true }) private appConfig!: IAppConfig;

  /**
   * The current view fragment associated with this cell.
   */
  viewFragment: IViewFragment | undefined = undefined;

  /**
   * The current style key applied to this cell.
   */
  currentStyle = '';
  // Snapshot the role, since a placeholder may be populated in place using the same style.
  private boundLoading = false;

  private constraintSession: FragmentConstraintSession | undefined;

  /** Cached fragment capabilities; unsupported cells never receive progress work. */
  supportsFocusPercent = false;
  supportsRowFocusPercent = false;
  focusPercent: number | undefined;
  rowFocusPercent: number | undefined;
  private focusPercentCallbacks: ViewFragmentFocusPercentCallbackHandler[] | undefined;
  private rowFocusPercentCallbacks: ViewFragmentFocusPercentCallbackHandler[] | undefined;
  private focusPercentManager: ICollectionViewFocusManager | undefined;

  /**
   * Handles content changes for the cell.
   * Updates the view fragment and applies the current view status.
   */
  protected changeRowHidden(item: IIdentifiable | undefined) {
    // BaseCell has assigned the new row already; detach through the previous binding's owner.
    if (this.focusPercentManager !== undefined) {
      this.detachFocusPercent();
    } else if (this._focusPercentRegistration?.owner !== undefined) {
      this.detachFocusPercent();
    }
    if (this.supportsFocusPercent) {
      this.clearFocusPercentValues();
    } else if (this.supportsRowFocusPercent) {
      this.clearFocusPercentValues();
    }
    let scrollJankStartMs = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
    }
    const row = this.row;
    this.boundLoading = (item as ILoadingItem | undefined)?.isLoadingItem === true;
    const styleKey = this.resolveStyleKey(row, item, this.boundLoading);
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('dynamic-cell-change-start', `rowIndex=${row.index} rowId=${row.id} cellIndex=${this.index} itemId=${item?.id ?? ''} styleKey=${styleKey} previousStyle=${this.currentStyle} fragmentId=${this.viewFragment?.id ?? ''} fragmentViewId=${scrollJankNodeId(this.viewFragment?.view)} fragmentParentId=${scrollJankNodeId(this.viewFragment?.view?.getParent?.())} targetParentId=${scrollJankNodeId(row.container)}`);
    }

    // The second part of the condition checks if the row's container ID matches the view fragment's parent ID.
    // The container id can change if the collection view is re-created
    if (this.currentStyle !== styleKey || row.container.id !== this.viewFragment?.view?.getParent()?.id
      || (this.viewFragment !== undefined && isFragmentStyleStale(this.viewFragment, this.appConfig))) {
      if (this.viewFragment) {
        // Call onUnmount callbacks before removing
        this.invokeCallbacks(ViewFragmentCallbackType.OnUnmount, this.viewFragment);
        if (__SCROLL_JANK_TELEMETRY__) {
          scrollJankLog('fragment-mark-remove', `rowIndex=${row.index} rowId=${row.id} cellIndex=${this.index} itemId=${item?.id ?? ''} reason=style-or-parent-change fragmentId=${this.viewFragment.id} viewId=${scrollJankNodeId(this.viewFragment.view)} parentId=${scrollJankNodeId(this.viewFragment.view?.getParent?.())}`);
        }
        this.viewFragmentProvider.markFragmentForRemoval(this.viewFragment);
        this.viewFragmentProvider.releaseFragment(this.viewFragment);
      }

      this.viewFragment = this.viewFragmentProvider.getViewFragmentByStyleKey(styleKey);
      this.cacheFocusPercentCallbacks();
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('fragment-acquire-for-cell', `rowIndex=${row.index} rowId=${row.id} cellIndex=${this.index} itemId=${item?.id ?? ''} styleKey=${styleKey} fragmentId=${this.viewFragment?.id ?? ''} viewId=${scrollJankNodeId(this.viewFragment?.view)} parentId=${scrollJankNodeId(this.viewFragment?.view?.getParent?.())}`);
      }
      this.currentStyle = styleKey;

      if (this.viewFragment) {
        this.addViewFragment(this.viewFragment);
      }
      // ensure any previously marked views are synchronized off-stage
      this.viewFragmentProvider.synchronizeRemovedViews();
    }

    if (this.viewFragment && this.item) {
      const fragment = this.viewFragment;
      applyDataMap(fragment, this.item);
      const fragmentStyle = this.appConfig.get<IViewFragmentStyle>(this.currentStyle);
      if (fragment.viewStatus !== this.viewStatus) {
        this.applyViewStatus(this.viewStatus);
      } else {
        // The item can change while the status stays selected, disabled, or in footprint.
        // Re-resolve data-dependent status fields against the new item before laying it out.
        let computed;
        if (fragment.focusStyleTracks && fragment.dataMap?.computed && this.viewStatus !== ViewStatus.Normal) {
          computed = applyFragmentComputed(fragment, this.item, this.getFragmentComputedContext(this.viewStatus));
          this.viewFragmentProvider.applyViewStatus(fragment, this.viewStatus);
        }
        this.applyComputedAndConstraints(fragmentStyle, this.viewStatus, computed);
        this.refreshFragmentAccessibility();
      }
      this.invokeCallbacks(ViewFragmentCallbackType.OnDataChange, this.viewFragment);
    } else {
      this.applyViewStatus(this.viewStatus);
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('dynamic-cell-change-end', `rowIndex=${row.index} rowId=${row.id} cellIndex=${this.index} itemId=${item?.id ?? ''} styleKey=${styleKey} fragmentId=${this.viewFragment?.id ?? ''} viewId=${scrollJankNodeId(this.viewFragment?.view)} parentId=${scrollJankNodeId(this.viewFragment?.view?.getParent?.())} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }
  }

  /**
   * Applies the specified view status to the cell.
   * Updates the view fragment's status.
   * (Removed applyDataMap call to avoid redundant operations on status changes)
   * @param viewStatus - The view status to apply.
   */
  override applyViewStatus(viewStatus: ViewStatus) {
    // hs:disable-next-line HS-1073
    console.debug('Applying view status: ', viewStatus, ' to cell: ', this.item?.id);
    // Record the status even when no fragment is attached yet: fresh pool cells only acquire
    // their fragment in setContent() (changeRowHidden), which then applies this.viewStatus to
    // the new fragment. Dropping the status here would leave a newly materialized focused cell
    // painted Normal.
    this.viewStatus = viewStatus;
    // Pooled cells can retain a fragment after their item is cleared. Defer presentation
    // until setContent binds the next item so computed styles never read missing data.
    if (this.item === undefined) {
      return;
    }
    if (this.viewFragment) {
      if (this.viewFragment.viewStatus !== viewStatus) {
        const fragmentStyle = this.appConfig.get<IViewFragmentStyle>(this.currentStyle);
        const computed = fragmentNeedsComputedOrConstraints(this.viewFragment, fragmentStyle)
          ? applyFragmentComputed(this.viewFragment, this.item, this.getFragmentComputedContext(viewStatus))
          : undefined;
        this.viewFragmentProvider.applyViewStatus(
          this.viewFragment,
          viewStatus
        );

        this.applyComputedAndConstraints(fragmentStyle, viewStatus, computed);
        this.invokeCallbacks(ViewFragmentCallbackType.OnApplyViewStatus, this.viewFragment);
      }
      this.refreshFragmentAccessibility();
    }
  }

  private refreshFragmentAccessibility(): void {
    const view = this.viewFragment?.view as unknown as { refreshAccessibility?: () => void } | undefined;
    view?.refreshAccessibility?.();
  }

  private applyComputedAndConstraints(
    fragmentStyle: IViewFragmentStyle | undefined,
    viewStatus?: ViewStatus,
    precomputed?: ReturnType<typeof applyFragmentComputed>
  ): void {
    if (!this.viewFragment) {
      return;
    }
    const fragment = this.viewFragment;
    if (!fragmentNeedsComputedOrConstraints(fragment, fragmentStyle)) {
      return;
    }
    applyConstraintSplitToDataMap(fragment.dataMap);
    if (!this.constraintSession) {
      this.constraintSession = new FragmentConstraintSession();
    } else {
      this.constraintSession.clear();
    }
    try {
      const computed = precomputed ?? applyFragmentComputed(fragment, this.item, this.getFragmentComputedContext(viewStatus));
      const ctx = {
        computed,
        cellWidth: this.cellSize[0],
        cellHeight: this.cellSize[1],
        viewStatus: viewStatus ?? this.viewStatus,
        session: this.constraintSession,
      };

      const abMode = getFragmentPerfAbMode();
      const cacheEnabled =
        abMode !== 'fullPipeline' &&
        abMode !== 'off' &&
        fragmentStyle?.cacheFragmentConstraintLayout === true;

      if (fragmentStyle?.contentHeightAnchorViewId) {
        const finalCacheKey = cacheEnabled
          ? this.buildContentHeightFinalCacheKey(fragmentStyle, computed, viewStatus, undefined)
          : undefined;
        const resolvedHeight = applyFragmentConstraintsWithContentHeight(
          fragment,
          ctx,
          fragmentStyle.contentHeightAnchorViewId,
          finalCacheKey,
        );
        if (resolvedHeight === undefined || resolvedHeight <= 0) {
          return;
        }
        this.cellSize[1] = resolvedHeight;
        if (computedUsesCellHeight(fragmentStyle)) {
          const computedAfterHeight = applyFragmentComputed(fragment, this.item, this.getFragmentComputedContext(viewStatus));
          ctx.computed = computedAfterHeight;
          ctx.cellWidth = this.cellSize[0];
          ctx.cellHeight = this.cellSize[1];
          if (cacheEnabled) {
            const afterKey = this.buildContentHeightFinalCacheKey(fragmentStyle, computedAfterHeight, viewStatus, resolvedHeight);
            applyStaticAndDynamicFragmentConstraints(fragment, ctx, {
              geometryKey: afterKey,
              fullKey: afterKey,
            });
          } else {
            applyFragmentConstraints(fragment, ctx);
          }
        }
        return;
      }

      if (!cacheEnabled) {
        applyFragmentConstraints(fragment, ctx);
        return;
      }

      const keys = this.getConstraintLayoutCacheKeys(fragmentStyle, computed, viewStatus);
      applyStaticAndDynamicFragmentConstraints(fragment, ctx, keys);
    } finally {
      this.constraintSession.clear();
    }
  }

  private buildLayoutCacheKeyInput(
    fragmentStyle: IViewFragmentStyle | undefined,
    computed: ReturnType<typeof applyFragmentComputed>,
    viewStatus?: ViewStatus,
    contentHeight?: number,
  ): IFragmentLayoutCacheKeyInput {
    return {
      styleLayoutRevision: this.appConfig.getStyleLayoutRevision(),
      styleKey: this.currentStyle,
      cellWidth: this.cellSize[0],
      cellHeight: this.cellSize[1],
      viewStatus: viewStatus ?? this.viewStatus,
      computed,
      includeFocusStatus: fragmentDataMapReferencesFocus(this.viewFragment?.dataMap),
      contentHeight,
    };
  }

  private buildContentHeightFinalCacheKey(
    fragmentStyle: IViewFragmentStyle | undefined,
    computed: ReturnType<typeof applyFragmentComputed>,
    viewStatus?: ViewStatus,
    contentHeight?: number,
  ): string {
    const input = this.buildLayoutCacheKeyInput(fragmentStyle, computed, viewStatus, contentHeight);
    return buildFullLayoutCacheKey(input);
  }

  private getConstraintLayoutCacheKeys(
    fragmentStyle: IViewFragmentStyle | undefined,
    computed: ReturnType<typeof applyFragmentComputed>,
    viewStatus?: ViewStatus,
  ): { geometryKey?: string; fullKey?: string } {
    if (!fragmentStyle?.cacheFragmentConstraintLayout || fragmentStyle.contentHeightAnchorViewId) {
      return {};
    }
    const input = this.buildLayoutCacheKeyInput(fragmentStyle, computed, viewStatus);
    return buildConstraintLayoutCacheKeys(input, this.viewFragment?.dataMap);
  }

  /** @deprecated Use {@link getConstraintLayoutCacheKeys} — kept for tests. */
  private getConstraintLayoutCacheKey(
    fragmentStyle: IViewFragmentStyle | undefined,
    computed: ReturnType<typeof applyFragmentComputed>,
    viewStatus?: ViewStatus,
  ): string | undefined {
    const keys = this.getConstraintLayoutCacheKeys(fragmentStyle, computed, viewStatus);
    return keys.fullKey;
  }

  private getFragmentComputedContext(viewStatus?: ViewStatus) {
    return {
      cellWidth: this.getCellDimension(0),
      cellHeight: this.getCellDimension(1),
      viewStatus: viewStatus,
    };
  }

  private getCellDimension(index: number): number | undefined {
    const cellSize = this.cellSize as number[] | undefined;
    if (cellSize && cellSize[index] !== undefined) {
      return cellSize[index];
    }
    return this.row?.cellSize?.[index];
  }

  /**
   * Adds a view fragment to the cell's container.
   * @param fragment - The view fragment to add.
   */
  protected addViewFragment(fragment: IViewFragment) {
    let scrollJankStartMs = 0;
    let childCountBefore = 0;
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankStartMs = scrollJankNow();
      childCountBefore = scrollJankChildCount(this.row.container);
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('fragment-add-start', `rowIndex=${this.row.index} rowId=${this.row.id} cellIndex=${this.index} itemId=${this.item?.id ?? ''} fragmentId=${fragment.id} parentId=${scrollJankNodeId(this.row.container)} childId=${scrollJankNodeId(fragment.view)} childCountBefore=${childCountBefore}`);
    }
    this.viewFragmentProvider.appendChild(this.row.container, fragment.view);
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('fragment-add-end', `rowIndex=${this.row.index} rowId=${this.row.id} cellIndex=${this.index} itemId=${this.item?.id ?? ''} fragmentId=${fragment.id} parentId=${scrollJankNodeId(this.row.container)} childId=${scrollJankNodeId(fragment.view)} childCountBefore=${childCountBefore} childCountAfter=${scrollJankChildCount(this.row.container)} durationMs=${scrollJankDuration(scrollJankStartMs)}`);
    }

    this.invokeCallbacks(ViewFragmentCallbackType.OnMount, fragment);

    // WEB ONLY CODE
    hs_native_roku('return invalid');
    // hs:exclude-from-platform roku
    (fragment.view as unknown as { fragmentOwner: DynamicCell }).fragmentOwner = this;
  }

  /**
   * Renders the cell at the specified coordinates.
   * Updates the translation of the view fragment.
   * @param x - The x-coordinate.
   * @param y - The y-coordinate.
   */
  override renderAt(x: number, y: number) {
    if (this.viewFragment) {
      // On Roku, reading and comparing the SceneGraph array costs more than writing it
      // directly, even for an unchanged position. Group observers only see changes.
      // The browser emulator notifies observers and schedules rendering on every write,
      // so keep the equality check there to avoid redundant work.
      if (!__ROKU__) {
        const currentTranslation = this.viewFragment.view.translation;
        if (currentTranslation[0] === x && currentTranslation[1] === y) {
          return;
        }
      }
      this.viewFragment.view.translation = [x, y];
    }
  }

  /**
   * Sets the visibility of the cell.
   * Updates the visibility of the view fragment.
   * @param visible - Whether the cell should be visible.
   */
  override setVisible(visible: boolean) {
    if (!visible) {
      if (this.focusPercentManager !== undefined) {
        this.detachFocusPercent();
      } else if (this._focusPercentRegistration?.owner !== undefined) {
        this.detachFocusPercent();
      }
    }
    if (this.viewFragment) {
      this.viewFragment.view.visible = visible;
    }
  }

  override applyScale(scale: number): void {
    if (this.viewFragment) {
      this.viewFragment.view.scaleRotateCenter = [this.cellSize[0] / 2, this.cellSize[1] / 2];
      this.viewFragment.view.scale = [scale, scale];
    }
  }

  /** Applies only requested progress fields, without replaying content, status, or layout. */
  setFocusPercents(focusPercent: number, rowFocusPercent: number, force = false): void {
    const fragment = this.viewFragment;
    if (fragment === undefined) {
      return;
    }
    const focusChanged = this.supportsFocusPercent && (force || this.focusPercent !== focusPercent);
    const rowFocusChanged = this.supportsRowFocusPercent && (force || this.rowFocusPercent !== rowFocusPercent);
    if (!focusChanged && !rowFocusChanged) {
      return;
    }
    if (this.focusPercentManager === undefined) {
      this.focusPercentManager = this.row?.parent?.getFocusManager?.();
    }
    // Publish both values before either callback so combined effects see one sample.
    if (focusChanged) {
      this.focusPercent = focusPercent;
      fragment.focusPercent = focusPercent;
    }
    if (rowFocusChanged) {
      this.rowFocusPercent = rowFocusPercent;
      fragment.rowFocusPercent = rowFocusPercent;
    }
    if (focusChanged && this.focusPercentCallbacks) {
      for (const callback of this.focusPercentCallbacks) {
        callback(fragment, focusPercent);
      }
    }
    if (rowFocusChanged && this.rowFocusPercentCallbacks) {
      for (const callback of this.rowFocusPercentCallbacks) {
        callback(fragment, rowFocusPercent);
      }
    }
  }

  private cacheFocusPercentCallbacks(): void {
    this.focusPercentCallbacks = this.viewFragment?.callbacks?.onFocusPercentChanged;
    this.rowFocusPercentCallbacks = this.viewFragment?.callbacks?.onRowFocusPercentChanged;
    this.supportsFocusPercent = false;
    if (this.focusPercentCallbacks !== undefined) {
      this.supportsFocusPercent = this.focusPercentCallbacks.length > 0;
    }
    this.supportsRowFocusPercent = false;
    if (this.rowFocusPercentCallbacks !== undefined) {
      this.supportsRowFocusPercent = this.rowFocusPercentCallbacks.length > 0;
    }
    if (this.supportsFocusPercent) {
      this.clearFocusPercentValues();
    } else if (this.supportsRowFocusPercent) {
      this.clearFocusPercentValues();
    }
  }

  private detachFocusPercent(): void {
    const registration = this._focusPercentRegistration;
    const manager = registration !== undefined ? registration.owner : this.focusPercentManager;
    this.focusPercentManager = undefined;
    if (manager) {
      manager.unregisterFocusPercentCell?.(this);
    }
  }

  private clearFocusPercentValues(): void {
    if (this.supportsFocusPercent) {
      this.focusPercent = undefined;
      if (this.viewFragment !== undefined) {
        this.viewFragment.focusPercent = undefined;
      }
    }
    if (this.supportsRowFocusPercent) {
      this.rowFocusPercent = undefined;
      if (this.viewFragment !== undefined) {
        this.viewFragment.rowFocusPercent = undefined;
      }
    }
    if (this.viewFragment?.focusStyleTracks) {
      applyFragmentFocusStyle(this.viewFragment, 0);
    }
  }

  override onWillRelease(): void {
    if (this.focusPercentManager !== undefined) {
      this.detachFocusPercent();
    } else if (this._focusPercentRegistration?.owner !== undefined) {
      this.detachFocusPercent();
    }
    super.onWillRelease();
    if (this.supportsFocusPercent) {
      this.clearFocusPercentValues();
    } else if (this.supportsRowFocusPercent) {
      this.clearFocusPercentValues();
    }
    this.constraintSession = undefined;
  }

  private resolveStyleKey(row: IBaseCollectionViewRow, item: ICollectionViewDataSourceItem | undefined, loading: boolean): string {
    if (loading) {
      if (row.loadingCellStyleKey) return row.loadingCellStyleKey;
    } else if (row.useMixedCellStyleKeys) {
      return item?.cellSettingsKey ?? row.cellSettingsKey;
    }
    return row.cellSettingsKey;
  }

  protected override matchesMixedCellStyle(row: IBaseCollectionViewRow, item?: ICollectionViewDataSourceItem): boolean {
    if (this.boundMixedStyles !== row.useMixedCellStyleKeys) return false;
    const loading = (item as ILoadingItem | undefined)?.isLoadingItem === true;
    if (loading !== this.boundLoading || !this.viewFragment) return false;
    return this.currentStyle === this.resolveStyleKey(row, item, loading)
      && !isFragmentStyleStale(this.viewFragment, this.appConfig);
  }

  /** @internal Only ordinary, unchanged cells can skip the normal binding and focus lifecycle. */
  canReuseForScroll(row: IBaseCollectionViewRow, item: ICollectionViewDataSourceItem): boolean {
    if (this.viewStatus !== ViewStatus.Normal || !this.viewFragment || this.viewFragment.viewStatus !== ViewStatus.Normal) {
      return false;
    }
    if (this.supportsFocusPercent || this.supportsRowFocusPercent || this._focusPercentRegistration !== undefined) {
      return false;
    }
    // Item IDs can be backed by state. Keep the safe read used by isSameRowItem.
    // hs:disable-next-line HS-1073
    if (!this.item || !item || this.item.id !== item.id || this.itemVersion !== item.__hsVersion) {
      return false;
    }
    const height = row.getCellHeightForIndex?.(this.index) ?? row.cellSize[1];
    if (this.cellSize[0] !== row.cellSize[0] || this.cellSize[1] !== height) {
      return false;
    }
    if ((row.useMixedCellStyleKeys || this.boundMixedStyles)
      && (this.boundLoading || !this.matchesMixedCellStyle(row, item))) return false;
    return this.isSameContainer(row);
  }

  protected override isSameContainer(row: IBaseCollectionViewRow): boolean {
    if (!this.viewFragment) {
      return true;
    }
    return row.container.id === this.viewFragment.view?.getParent()?.id;
  }

  override reset(): void {
    if (this.focusPercentManager !== undefined) {
      this.detachFocusPercent();
    } else if (this._focusPercentRegistration?.owner !== undefined) {
      this.detachFocusPercent();
    }
    if (this.supportsFocusPercent) {
      this.clearFocusPercentValues();
    } else if (this.supportsRowFocusPercent) {
      this.clearFocusPercentValues();
    }
    let rowIndex = -1;
    let rowId = '';
    let cellIndex = -1;
    let itemId = '';
    if (__SCROLL_JANK_TELEMETRY__) {
      rowIndex = this.row?.index ?? -1;
      rowId = this.row?.id ?? '';
      cellIndex = this.index;
      itemId = this.item?.id ?? '';
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      const fragmentId = this.viewFragment?.id ?? '';
      const viewId = scrollJankNodeId(this.viewFragment?.view);
      const parentId = scrollJankNodeId(this.viewFragment?.view?.getParent?.());
      scrollJankLog('dynamic-cell-reset-start', `rowIndex=${rowIndex} rowId=${rowId} cellIndex=${cellIndex} itemId=${itemId} styleKey=${this.currentStyle} fragmentId=${fragmentId} viewId=${viewId} parentId=${parentId}`);
    }
    if (this.viewFragment) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('fragment-reset-keep', `rowIndex=${rowIndex} rowId=${rowId} cellIndex=${cellIndex} itemId=${itemId} styleKey=${this.currentStyle} fragmentId=${this.viewFragment.id} viewId=${scrollJankNodeId(this.viewFragment.view)} parentId=${scrollJankNodeId(this.viewFragment.view?.getParent?.())}`);
      }
      if (this.item !== undefined) {
        this.applyViewStatus(ViewStatus.Normal);
      } else {
        this.viewStatus = ViewStatus.Normal;
        if (this.viewFragment.viewStatus !== ViewStatus.Normal) {
          this.viewFragmentProvider.applyViewStatus(this.viewFragment, ViewStatus.Normal);
        }
      }
    }
    super.reset();
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('dynamic-cell-reset-end', `rowIndex=${rowIndex} rowId=${rowId} cellIndex=${cellIndex} itemId=${itemId} styleKey=${this.currentStyle} hasFragment=${this.viewFragment !== undefined}`);
    }
  }

  override recycle(): void {
    let rowIndex = -1;
    let rowId = '';
    let cellIndex = -1;
    let itemId = '';
    if (__SCROLL_JANK_TELEMETRY__) {
      rowIndex = this.row?.index ?? -1;
      rowId = this.row?.id ?? '';
      cellIndex = this.index;
      itemId = this.item?.id ?? '';
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('dynamic-cell-recycle-start', `rowIndex=${rowIndex} rowId=${rowId} cellIndex=${cellIndex} itemId=${itemId} styleKey=${this.currentStyle} fragmentId=${this.viewFragment?.id ?? ''} viewId=${scrollJankNodeId(this.viewFragment?.view)} parentId=${scrollJankNodeId(this.viewFragment?.view?.getParent?.())}`);
    }
    super.recycle();
    if (this.viewFragment) {
      if (__SCROLL_JANK_TELEMETRY__) {
        scrollJankLog('fragment-recycle-release', `rowIndex=${rowIndex} rowId=${rowId} cellIndex=${cellIndex} itemId=${itemId} styleKey=${this.currentStyle} fragmentId=${this.viewFragment.id} viewId=${scrollJankNodeId(this.viewFragment.view)} parentId=${scrollJankNodeId(this.viewFragment.view?.getParent?.())}`);
      }
      this.invokeCallbacks(ViewFragmentCallbackType.OnUnmount, this.viewFragment);
      this.clearFragmentOwner(this.viewFragment);
      this.viewFragmentProvider.markFragmentForRemoval(this.viewFragment);
      this.viewFragmentProvider.releaseFragment(this.viewFragment);
      this.viewFragment = undefined;
      this.constraintSession = undefined;
      this.currentStyle = '';
      this.cacheFocusPercentCallbacks();
    }
    if (__SCROLL_JANK_TELEMETRY__) {
      scrollJankLog('dynamic-cell-recycle-end', `rowIndex=${rowIndex} rowId=${rowId} cellIndex=${cellIndex} itemId=${itemId} hasFragment=${this.viewFragment !== undefined}`);
    }
  }

  private clearFragmentOwner(fragment: IViewFragment): void {
    // WEB ONLY CODE
    hs_native_roku('return invalid');
    // hs:exclude-from-platform roku
    (fragment.view as unknown as { fragmentOwner?: DynamicCell }).fragmentOwner = undefined;
  }

  private invokeCallbacks(callbackType: ViewFragmentCallbackType, viewFragment: IViewFragment) {
    console.debug(`Invoking ${callbackType} callbacks for fragment ${viewFragment.id}`);
    const handlers = viewFragment.callbacks?.[callbackType] as ViewFragmentCallbackHandler[];
    if (handlers) {
      for (const handler of handlers) {
        handler(this, viewFragment, this.item as JsonData, this.viewStatus);
      }
    }
  }

  /*******************************************************************
   * Debug Support
   *******************************************************************/

  /**
   * Toggles the display of debug bounds for the cell.
   * @param show - Whether to show debug bounds.
   */
  showDebugBounds(show: boolean): void {
    this.viewFragment?.view?.showDebugBounds?.(show);
  }

  getFocusHolder(): ISGNGroup | undefined {
    return this.viewFragment?.view;
  }
}

function computedUsesCellHeight(fragmentStyle: IViewFragmentStyle | undefined): boolean {
  const computed = fragmentStyle?.dataMap?.computed;
  if (!computed) {
    return false;
  }
  for (let i = 0; i < computed.length; i++) {
    const args = computed[i].args;
    for (let j = 0; j < args.length; j++) {
      if (args[j] === 'cell.height') {
        return true;
      }
    }
  }
  return false;
}

function fragmentNeedsComputedOrConstraints(
  viewFragment: IViewFragment,
  fragmentStyle: IViewFragmentStyle | undefined,
): boolean {
  if (fragmentStyle?.contentHeightAnchorViewId) {
    return true;
  }

  const dataMap = viewFragment.dataMap;
  if (!dataMap) {
    return false;
  }
  if (dataMap.computed?.length || dataMap.constraints?.length || dataMap.staticConstraints?.length || dataMap.dynamicConstraints?.length) {
    return true;
  }
  return viewMapHasComputedReference(dataMap.view);
}

function viewMapHasComputedReference(viewMap: Record<string, Record<string, unknown>> | undefined): boolean {
  if (!viewMap) {
    return false;
  }
  for (const viewId in viewMap) {
    const mappings = viewMap[viewId];
    for (const field in mappings) {
      if (isComputedReference(mappings[field])) {
        return true;
      }
    }
  }
  return false;
}
