// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { FragmentViewViewStruct, FragmentView } from '@hs-generated/hosanna-ui/views/controls/FragmentView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { FragmentViewState } from '@hs-generated/hosanna-ui/views/controls/FragmentView-generated-struct';
export { FragmentViewViewStruct, FragmentView };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { state, view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IViewFragment, IViewFragmentStyle, ViewFragmentCallbackHandler, ViewFragmentCallbackType } from '../lib/AppConfig';
import { IViewFragmentProvider } from '../lib/ViewFragmentProvider';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { applyDataMap } from '../../lib/FragmentUtils';
import {
  applyFragmentConstraints,
  applyFragmentConstraintsWithContentHeight,
  applyStaticAndDynamicFragmentConstraints,
  IFragmentConstraintContext,
} from '../../lib/FragmentConstraints';
import { applyFragmentComputed, fragmentDataMapReferencesFocus, type ComputedValueMap } from '../../lib/FragmentComputed';
import {
  buildFullLayoutCacheKey,
  buildGeometryLayoutCacheKey,
  type IFragmentLayoutCacheKeyInput,
} from '../../lib/FragmentConstraintLayoutKey';
import { FragmentConstraintSession } from '../../lib/FragmentConstraintSession';
import { applyConstraintSplitToDataMap } from '../../lib/FragmentConstraintRuleSplit';
import { getFragmentPerfAbMode } from '../../lib/FragmentPerfInstrumentation';
import { ViewStatus } from '../../hosanna-api';
import { IHosannaView, ViewState } from '../lib/view-api';
import { ViewPhase } from '../../lib/renderer-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

@view('FragmentView')
export class FragmentViewView extends BaseView<FragmentViewState> {
  /**
   * The style key for the fragment.
   * This is used to determine the style of the view fragment.
   */
  @state fragmentStyleKey?: string;

  /**
   * The item property represents an identifiable entity that will be used within the BaseCell component.
   * It is expected to implement the IIdentifiable interface.
   */
  @state itemContent?: Record<string, unknown>;

  /**
   * Injected provider for managing view fragments.
   */
  @inject({ eager: true }) protected viewFragmentProvider!: IViewFragmentProvider;

  /**
   * The current view fragment associated with this view.
   */
  protected viewFragment: IViewFragment | undefined = undefined;

  /**
   * The current style key applied to this view.
   */
  protected currentStyle = '';

  compositeView = false;

  /**
   * While applying measured height from `contentHeightAnchorViewId`, skip `updateComputedAndConstraints`
   * during `setLayoutField('height')` — otherwise we re-enter constraints before `updateData`'s computed pass.
   */
  private suppressLayoutDimensionConstraintReflow = false;

  private constraintSession: FragmentConstraintSession | undefined;

  /**
   * Override the default setField method to use direct renderer updates when possible.
   * This bypasses the normal state change pipeline for better performance.
   */
  override setField<K extends keyof FragmentViewState>(field: K, value: FragmentViewState[K]): void {
    if (this.renderer && this.isDirectRendererField(field)) {
      this.applyFieldToRenderer(field as unknown as keyof ISGNGroup, value as ISGNGroup[keyof ISGNGroup]);
      if (field as string === 'translation') {
        this._rendereredTranslation = value as [number, number];
      }
    } else if (field === 'fragmentStyleKey') {
      this.createViewFragmentFromStyle(value as string);
    } else if (field === 'itemContent') {
      this.updateData(value as Record<string, unknown>);
    } else if (field === 'viewStatus') {
      this.applyViewStatus(value as ViewStatus);
    }
    this.state[field] = value;

    if (field === 'width' || field === 'height') {
      this.measure();
      if (!this.suppressLayoutDimensionConstraintReflow) {
        this.updateComputedAndConstraints();
      }
    }
  }

  override applyInitialState(state: Partial<FragmentViewState>) {
    super.applyInitialState(state);
    this.state.includeInLayout = state.includeInLayout ?? true;
    this.state.visible = state.visible ?? true;
    this.state.canReceiveFocus = state.canReceiveFocus ?? this.state.canReceiveFocus ?? false;
    // Not sure we need customData in general case, but it's here for backwards compatibility
    // We should consider removing this in the future and use the itemContent instead
    const customData = state.customData as JsonData;
    if (customData) {
      this.state.customData = customData;
    }
  }

  override invalidateLayout() {
    // do nothing
  }

  protected override measure() {
    const prevCalculatedHeight = this.calculatedHeight;
    const prevCalculatedWidth = this.calculatedWidth;

    this.calculatedHeight = this.height;
    this.calculatedWidth = this.width;

    if (prevCalculatedHeight !== this.calculatedHeight || prevCalculatedWidth !== this.calculatedWidth) {
      this.invalidateParentLayout();
    }
  }

  /**
   * Determines if a field can be applied directly to the renderer.
   * Override this method to customize which fields use direct updates.
   */
  protected isDirectRendererField(field: keyof FragmentViewState): boolean {
    const directFields = [
      'opacity', 'clippingRect', 'scale', 'rotation', 'scaleRotateCenter',
      'visible', 'translation', 'id', 'inheritParentOpacity', 'inheritParentTransform', 'muteAudioGuide'
    ];
    return directFields.includes(field as string);
  }

  /**
   * Applies a single field directly to the renderer.
   * This is the core performance optimization method.
   */
  protected applyFieldToRenderer<K extends keyof ISGNGroup>(field: K, value: ISGNGroup[K]): void {
    if (!this.renderer) return;

    (this.renderer as ISGNGroup)[field] = value;
  }

  /**
   * Creates the view from a style key and optional data.
   * This method should be called after construction to set up the view fragment.
   */
  private createViewFragmentFromStyle(styleKey: string): void {
    if (!styleKey) {
      console.warn(`Cannot create view fragment for invalid style key`);
      return;
    }

    // Get or create the view fragment
    if (!this.viewFragment || this.viewFragment.styleKey !== styleKey) {
      if (this.viewFragment) {
        this.invokeCallbacks(ViewFragmentCallbackType.OnUnmount, this.viewFragment);
        this.viewFragmentProvider.markFragmentForRemoval(this.viewFragment);
        this.viewFragmentProvider.releaseFragment(this.viewFragment);
      }
      this.viewFragment = this.viewFragmentProvider.getViewFragmentByStyleKey(styleKey);
      this.initializeViewSize(styleKey);
    }
    if (!this.viewFragment) {
      console.warn(`View fragment not found for style key: ${styleKey}`);
      return;
    }

    // Define the current style based on the provided style key at successful creation
    this.currentStyle = styleKey;

    this.viewPhase = ViewPhase.Mounted;

    // force the view status to be applied immediately at view fragment creation
    this.applyViewStatus(this.viewFragment.viewStatus, true);
  }

  /**
   * Updates the view status.
   * @param viewStatus The new view status to apply.
   */
  override updateViewStatus(viewStatus: ViewStatus): void {
    this.viewStatus = viewStatus; // just update the state, the rest will be handled in setField
  }

  /**
   * Applies the specified view status to the cell.
   * Updates the view fragment's status and applies the data map.
   * @param viewStatus - The new view status to apply.
   */
  applyViewStatus(viewStatus: ViewStatus, force = false) {
    if (this.viewFragment) {
      if (this.viewFragment.viewStatus !== viewStatus || force) {
        const hasConstraints = (this.viewFragment.dataMap?.constraints?.length ?? 0) > 0;
        // When itemContent exists and constraints run in updateData, skip prefetch computed — updateData applies computed once after status.
        const prefetchComputed = !(this.itemContent && hasConstraints);
        const computed = prefetchComputed
          ? applyFragmentComputed(
              this.viewFragment,
              this.itemContent,
              this.getFragmentConstraintContext(viewStatus),
            )
          : undefined;
        this.viewFragmentProvider.applyViewStatus(
          this.viewFragment,
          viewStatus
        );
        this.invokeCallbacks(ViewFragmentCallbackType.OnApplyViewStatus, this.viewFragment);
        if (this.itemContent) {
          this.updateData(this.itemContent);
        } else {
          this.applyFragmentConstraintsAfterComputed(computed!);
        }
      }
    }
  }


  /**
   * Updates the view with new data.
   * This is more efficient than setState for data-only updates.
   */
  updateData(data: Record<string, unknown> | undefined): void {
    if (!this.viewFragment) {
      return;
    }
    const hasConstraints = (this.viewFragment.dataMap?.constraints?.length ?? 0) > 0;

    if (data && this.viewFragment.$supportsDataMap) {
      applyDataMap(this.viewFragment, data);
    }
    const content = data ?? (this.itemContent as Record<string, unknown> | undefined);
    if (hasConstraints) {
      const computed = applyFragmentComputed(this.viewFragment, content, this.getFragmentConstraintContext());
      this.applyFragmentConstraintsAfterComputed(computed);
    }
    if (data && this.viewFragment.$supportsDataMap) {
      this.invokeCallbacks(ViewFragmentCallbackType.OnDataChange, this.viewFragment, data);
    }
  }

  private updateComputedAndConstraints(): void {
    if (!this.viewFragment) {
      return;
    }
    const computed = applyFragmentComputed(this.viewFragment, this.itemContent, this.getFragmentConstraintContext());
    this.applyFragmentConstraintsAfterComputed(computed);
  }


  /**
   * Recycles the view for reuse.
   * This is more efficient than the default BaseView recycling.
   */
  override recycle(): void {
    // Reset to initial state
    if (this.viewFragment) {
      this.invokeCallbacks(ViewFragmentCallbackType.OnUnmount, this.viewFragment);
      this.viewFragmentProvider.markFragmentForRemoval(this.viewFragment);
      this.viewFragmentProvider.releaseFragment(this.viewFragment);
    }
    this.currentStyle = '';
    this.viewFragment = undefined;
    this.itemContent = undefined;
    this.viewStatus = ViewStatus.Normal;
  }

  override onMount(parent: IHosannaView<ViewState>, childIndex = -1): void {
    const style = this.currentStyle || 'empty.cell';
    if (!this.viewFragment && this.fragmentStyleKey) {
      this.createViewFragmentFromStyle(this.fragmentStyleKey);
    }
    this.renderer = this.createRenderer();
    if (!this.viewFragment) {
      console.warn(`View fragment not found for style key: ${style}`);
      return;
    }
    // hs:disable-next-line HS-1104
    if (parent.addSubView !== undefined && childIndex === -1) {
      parent.addSubView(this);
      // hs:disable-next-line HS-1104
    } else if (parent.insertSubView !== undefined && childIndex >= 0) {
      // parent.insertSubView(this, undefined, childIndex);
      parent.insertSubView(this, childIndex);
    }
    this.addRendererToParentViewRenderer(this.parent, childIndex);
    this.invokeCallbacks(ViewFragmentCallbackType.OnMount, this.viewFragment);
  }

  override onUnmount(): void {
    this.recycle();
    if (this.parent) {
      this.parent.removeSubView(this);
      this.parent = undefined;
    }
    this.renderer = undefined;
    this.viewPhase = ViewPhase.Unmounted;
  }

  override addRendererToParentViewRenderer(parent: IHosannaView<ViewState> | undefined, childIndex = -1) {
    if (this.renderer) {
      const parentNode = parent?.renderer;
      if (parentNode) {
        if (childIndex === -1) {
          parentNode.appendChild(this.renderer);
        } else {
          parentNode.insertChild(this.renderer, childIndex);
        }
      }
    }
  }

  protected override createRenderer(): ISGNGroup {
    return this.viewFragment?.view as ISGNGroup;
    // throw new Error('We cannot create a renderer for this view using this method.');
  }

  /**
   * Gets the focus holder for this view.
   * Override to provide custom focus behavior.
   */
  getFocusHolder(): ISGNGroup | undefined {
    return this.renderer as ISGNGroup;
  }

  private invokeCallbacks(callbackType: ViewFragmentCallbackType, viewFragment: IViewFragment, data?: JsonData) {
    console.debug(`Invoking ${callbackType} callbacks for fragment ${viewFragment.id}`);
    const handlers = viewFragment.callbacks?.[callbackType] as ViewFragmentCallbackHandler[];
    if (handlers) {
      for (const handler of handlers) {
        handler(this, viewFragment, data ?? this.itemContent as JsonData, this.viewStatus);
      }
    }
  }

  private initializeViewSize(styleKey: string) {
    const styleJson = this.appConfig.get<IViewFragmentStyle>(styleKey);
    this.height = styleJson?.height || 0;
    this.width = styleJson?.width || 0;
  }

  private getFragmentConstraintContext(viewStatus?: ViewStatus, computed?: IFragmentConstraintContext['computed']): IFragmentConstraintContext {
    return {
      host: this,
      cellWidth: this.getResolvedFragmentSize(this.state.width, this.width, this.calculatedWidth),
      cellHeight: this.getResolvedFragmentSize(this.state.height, this.height, this.calculatedHeight),
      computed: computed,
      viewStatus: viewStatus,
    };
  }

  private applyFragmentConstraintsAfterComputed(computed: ComputedValueMap): void {
    if (!this.viewFragment?.dataMap?.constraints?.length) {
      return;
    }
    applyConstraintSplitToDataMap(this.viewFragment.dataMap);
    if (!this.constraintSession) {
      this.constraintSession = new FragmentConstraintSession();
    } else {
      this.constraintSession.clear();
    }
    try {
      const styleJson = this.appConfig.get<IViewFragmentStyle>(this.currentStyle);
      const anchor = styleJson?.contentHeightAnchorViewId;
      const ctx = this.getFragmentConstraintContext(undefined, computed);
      ctx.session = this.constraintSession;

      const abMode = getFragmentPerfAbMode();
      const cacheEnabled =
        abMode !== 'fullPipeline' &&
        abMode !== 'off' &&
        styleJson?.cacheFragmentConstraintLayout === true;

      if (anchor) {
        const finalCacheKey = cacheEnabled ? this.buildFragmentViewLayoutCacheKey(styleJson, computed, ctx, undefined) : undefined;
        const resolvedHeight = applyFragmentConstraintsWithContentHeight(this.viewFragment, ctx, anchor, finalCacheKey);
        if (resolvedHeight !== undefined && resolvedHeight > 0) {
          this.suppressLayoutDimensionConstraintReflow = true;
          try {
            this.setLayoutField('height', resolvedHeight as FragmentViewState['height']);
          } finally {
            this.suppressLayoutDimensionConstraintReflow = false;
          }
        }
        return;
      }

      if (!cacheEnabled) {
        applyFragmentConstraints(this.viewFragment, ctx);
        return;
      }

      const keys = this.getFragmentViewLayoutCacheKeys(styleJson, computed, ctx);
      applyStaticAndDynamicFragmentConstraints(this.viewFragment, ctx, keys);
    } finally {
      this.constraintSession.clear();
    }
  }

  private buildFragmentViewLayoutCacheKeyInput(
    styleJson: IViewFragmentStyle | undefined,
    computed: ComputedValueMap,
    ctx: IFragmentConstraintContext,
    contentHeight?: number,
  ): IFragmentLayoutCacheKeyInput {
    return {
      styleLayoutRevision: this.appConfig.getStyleLayoutRevision(),
      styleKey: this.currentStyle,
      cellWidth: ctx.cellWidth ?? 0,
      cellHeight: ctx.cellHeight ?? 0,
      viewStatus: this.viewFragment?.viewStatus,
      computed,
      includeFocusStatus: fragmentDataMapReferencesFocus(this.viewFragment?.dataMap),
      contentHeight,
    };
  }

  private buildFragmentViewLayoutCacheKey(
    styleJson: IViewFragmentStyle | undefined,
    computed: ComputedValueMap,
    ctx: IFragmentConstraintContext,
    contentHeight?: number,
  ): string {
    return buildFullLayoutCacheKey(this.buildFragmentViewLayoutCacheKeyInput(styleJson, computed, ctx, contentHeight));
  }

  private getFragmentViewLayoutCacheKeys(
    styleJson: IViewFragmentStyle | undefined,
    computed: ComputedValueMap,
    ctx: IFragmentConstraintContext,
  ): { geometryKey?: string; fullKey?: string } {
    const input = this.buildFragmentViewLayoutCacheKeyInput(styleJson, computed, ctx);
    return {
      geometryKey: buildGeometryLayoutCacheKey(input),
      fullKey: buildFullLayoutCacheKey(input),
    };
  }

  private getResolvedFragmentSize(...values: Array<number | undefined>): number | undefined {
    for (const value of values) {
      if (value !== undefined && value > 0) {
        return value;
      }
    }
    return values[0];
  }
}
