// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ScrollViewViewStruct, ScrollView } from '@hs-generated/hosanna-ui/views/controls/ScrollView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ScrollViewState } from '@hs-generated/hosanna-ui/views/controls/ScrollView-generated-struct';
export { ScrollViewViewStruct, ScrollView };

import { aggregateView, state } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { FocusChildChangeEvent, IHosannaView, ViewState } from '../lib/view-api';
import { ISGNGroup, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewAnimator, ViewJsonAnimator } from '../../lib/animation';
import { BaseApp } from '../../lib/BaseApp';

export type ScrollViewExtentStrategy = 'hard-stop' | 'overscroll';

export enum ScrollVerticalAlignment {
  Top = SGVerticalAlignment.Top,
  Center = SGVerticalAlignment.Center,
  Bottom = SGVerticalAlignment.Bottom,
  Floating = 'Floating', // Floating inside the container in vertical direction (viewportHeight should be set)
  None = 'None', // No vertical alignment
  Predefined = 'Predefined', // This is a predefined position that is set by the child view <scrollablePositionY>
  CustomPosition = 'CustomPosition', // This is a custom position that is set by the parent view for all children
  CustomCallback = 'CustomCallback' // This <customVerticalPositionCallback> callback is used to calculate the position of the child view in vertical direction
}

export enum ScrollHorizontalAlignment {
  Left = SGHorizontalAlignment.Left,
  Center = SGHorizontalAlignment.Center,
  Right = SGHorizontalAlignment.Right,
  Floating = 'Floating', // Floating inside the container in horizontal direction (viewportWidth should be set)
  None = 'None', // No horizontal alignment
  Predefined = 'Predefined', // This is a predefined position that is set by the child view <scrollablePositionX>
  CustomPosition = 'CustomPosition', // This is a custom position that is set by the parent view for all children
  CustomCallback = 'CustomCallback' // The <customHorizontalPositionCallback> callback is used to calculate the position of the child view in horizontal direction
}


/**
 * ScrollViewView is a composite view for displaying scrollable content.
 *
 * @remarks
 * - Supports vertical and horizontal scrolling.
 * - Allows custom alignment, viewport size, and animated scrolling.
 * - Handles focus navigation and restoration.
 *
 * @example
 * ScrollView([
 *   VGroup(
 *     episodes.map((item: IProductContentItem, index: number) => {
 *       return ProductEpisodeCard()
 *     })
 *   )
 *     .id('episodeList')
 *     .itemSpacing(30)
 * ])
 */
@aggregateView('ScrollView')
export class ScrollViewView extends BaseView<ScrollViewState> {
  /** Enables or disables auto-scrolling to focused child. */
  @state autoScroll = true;
  /** Optional callback for custom animation to position. */
  @state onAnimateToPosition?: (translation: [number, number], duration: number) => void;
  /** Vertical alignment of scrollable content. */
  @state verticalAlignment = ScrollVerticalAlignment.Top;
  /** Horizontal alignment of scrollable content. */
  @state horizontalAlignment = ScrollHorizontalAlignment.Left;
  /** Width of the scrollable viewport. */
  @state viewportWidth = 0;
  /** Height of the scrollable viewport. */
  @state viewportHeight = 0;
  /** Custom horizontal position for children. */
  @state customPositionX = 0;
  /** Custom vertical position for children. */
  @state customPositionY = 0;
  /** Callback for custom vertical positioning. */
  @state customVerticalPositionCallback?: (event: FocusChildChangeEvent) => number;
  /** Callback for custom horizontal positioning. */
  @state customHorizontalPositionCallback?: (event: FocusChildChangeEvent) => number;
  /** Child to scroll to. */
  @state scrollToChild?: IHosannaView<ViewState> | undefined;
  /** Duration of scroll animations in ms. */
  @state animationDuration = 500;

  /** Initial position of scrollable internal group. */
  currentScrollPosition: [number, number] = [0, 0];

  private scrollableGroup: ISGNGroup | undefined;
  /** Animator for smooth scrolling. */
  private animator!: ViewJsonAnimator;
  /** View to restore scroll position to. */
  private pivotViewToRestorePosition: IHosannaView<ViewState> | undefined = undefined;
  /** Original container position for restoration. */
  private originalContainerPosition: [number, number] | undefined = undefined;
  /** Whether the view was scrolled. */
  private wasScrolled = false;
  /** Last focused child view. */
  private lastFocusedChild: IHosannaView<ViewState> | undefined = undefined;
  /** Pending focus event for deferred scrolling. */
  private pendingFocusEvent: FocusChildChangeEvent | undefined = undefined;

  // we need a custom getter method for _rendereredTranslation to calculate the actual translation of the scrollable content
  // which is used in the getBoundsIn...() methods
  get _rendereredTranslation(): [number, number] {
    return [this.currentScrollPosition[0] + this._rendereredTranslationValue[0], this.currentScrollPosition[1] + this._rendereredTranslationValue[1]];
  }

  set _rendereredTranslation(value: [number, number]) {
    this._rendereredTranslationValue = value;
  }

  /**
   * Creates the native renderer for this scroll view.
   * @returns The native group renderer instance.
   */
  protected override createRenderer(): ISGNGroup {
    this.scrollableGroup = this.reserveRenderer('Group') as ISGNGroup;
    const group = this.reserveRenderer('Group') as ISGNGroup;
    this.scrollableGroup.appendChild(group);
    this.animator = new ViewAnimator(this.scrollableGroup);
    return group;
  }

  /**
   * Adds the renderer to the parent view's renderer.
   * @param parent The parent view.
   * @param childIndex The index at which to add the child.
   */
  override addRendererToParentViewRenderer(parent: IHosannaView<ViewState> | undefined, childIndex = -1) {
    if (this.renderer) {
      const parentNode = parent?.renderer;
      if (parentNode) {
        parentNode.appendChild(this.scrollableGroup!);
      }
    }
    if (this.isDirty) {
      //FIXME - Tgis is getting called a LOT while building view
      // console.debug('Mounted view was dirty, registering for invalidation', this.constructor.name, this.id);
      this.viewManager.invalidateViewState(this);
    }
  }

  /**
   * Releases the native renderer and cleans up resources.
   */
  protected override releaseRenderer(): void {
    super.releaseRenderer();
    if (this.scrollableGroup) {
      this.releasePooledNode(this.scrollableGroup);
      this.scrollableGroup = undefined;
    }
  }

  /**
   * Will be deprecated, use scrollTo instead
   * Animates the scroll view to the specified position over a given duration.
   * In this method, the position is considered absolute, not relative to the current view translation.
   * @param position - The target position as a tuple [x, y] to scroll to.
   * @param duration - The duration of the animation in milliseconds.
   */
  animateToPosition(position: [number, number], duration: number): void {
    // we need to convert absolute position to relative position
    // so we can use this.translation directly (as we need translation of the ScrollView)
    // or use (this._rendereredTranslation - this.currentScrollPosition) but this is less efficient
    const renderedTranslation = this.translation;
    this.scrollTo([position[0] - renderedTranslation[0], position[1] - renderedTranslation[1]], duration);
  }

  /**
   * Animates the scroll view to the specified position over a given duration.
   * In this method, the position is considered relative to the current view translation.
   * @param position - The target position as a tuple [x, y] to scroll to.
   * @param duration - The duration of the animation in milliseconds.
   */
  scrollTo(position: [number, number], duration: number): void {
    if (!this.scrollableGroup || !this.renderer) {
      console.warn('ScrollViewView: view is not available for animation');
      return;
    }

    const clampedPosition = this.clampExternalScrollPosition(position[0], position[1]);
    if (this.currentScrollPosition[0] === clampedPosition[0] && this.currentScrollPosition[1] === clampedPosition[1]) {
      console.info('ScrollViewView: No need to animate, already at target position', clampedPosition);
      this.wasScrolled = true; // this means "vitrual" scroll was done
      return;
    }
    if (this.onAnimateToPosition) {
      this.onAnimateToPosition(clampedPosition, duration);
    }
    this.wasScrolled = true;
    this.animator.animateTo({ translation: clampedPosition }, duration);
    this.currentScrollPosition = clampedPosition;
  }

  /**
   * Animates the scroll view to bring a child into view.
   * @param child The child view to scroll to.
   * @param duration The animation duration in ms.
   */
  animateToChild(child: IHosannaView<ViewState>, duration: number): void {
    const event: FocusChildChangeEvent = { focusTarget: child } as FocusChildChangeEvent;
    const verticalTranslation = this.defineVerticalPosition(event);
    const horizontalTranslation = this.defineHorizontalPosition(event);
    const translation: [number, number] = [horizontalTranslation, verticalTranslation];
    this.scrollTo(translation, duration);
  }


  /*******************************************************************
   * External scroll API — used by scroll controllers (touch/mouse)
   *******************************************************************/

  /**
   * Sets the scroll position directly for external scroll (touch drag, mouse wheel).
   * Stops any running animation and applies the position instantly.
   */
  setExternalScrollOffset(x: number, y: number, extentStrategy: ScrollViewExtentStrategy = 'hard-stop'): void {
    if (!this.scrollableGroup || !this.renderer) return;
    if (this.animator) {
      this.animator.stop();
    }
    const position = this.applyExternalScrollExtentStrategy(x, y, extentStrategy);
    this.scrollableGroup.translation = position;
    this.currentScrollPosition = position;
    this.wasScrolled = true;
  }

  getExternalScrollBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const viewportWidth = this.getEffectiveViewportWidth();
    const viewportHeight = this.getEffectiveViewportHeight();
    const contentBounds = this.getScrollableContentBounds();

    if (!contentBounds) {
      return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
    }

    const contentWidth = contentBounds.maxX - contentBounds.minX;
    const contentHeight = contentBounds.maxY - contentBounds.minY;
    const minX = contentWidth > viewportWidth ? viewportWidth - contentBounds.maxX : 0;
    const maxX = contentWidth > viewportWidth ? -contentBounds.minX : 0;
    const minY = contentHeight > viewportHeight ? viewportHeight - contentBounds.maxY : 0;
    const maxY = contentHeight > viewportHeight ? -contentBounds.minY : 0;
    return { minX, maxX, minY, maxY };
  }

  /**
   * Resets the scroll view to the initial state.
   */
  reset(): void {
    console.debug('ScrollViewView: Resetting scroll view', this.id);
    if (this.animator) {
      this.animator.stop();
    }
    this.currentScrollPosition = [0, 0];
    if (this.scrollableGroup) {
      this.scrollableGroup.translation = [0, 0];
    }
    this.wasScrolled = false;
    this.lastFocusedChild = undefined;
    this.focusedChildId = undefined;
    this.pendingFocusEvent = undefined;
    this.pivotViewToRestorePosition = undefined;
    this.originalContainerPosition = undefined;
  }

  /**
   * Handles focus events for the scroll view.
   */
  override onFocus(): void {
    console.debug('ScrollableView onFocus');
    if (this.focusedChildId) {
      const focusedChild = this.getSubView(this.focusedChildId, true);
      if (focusedChild && focusedChild.canReceiveFocus) {
        console.debug('ScrollableView onFocus: previous focused child found, setting focus', focusedChild.id);
        this.focusManager.setFocus(focusedChild);
        return;
      }
    }
    const firstFocusableChild = this.getFirstFocusableChild();
    if (firstFocusableChild) {
      console.debug('ScrollableView onFocus: no previous focused child found, setting focus to first focusable child', firstFocusableChild.id);
      this.focusManager.setFocus(firstFocusableChild);
    } else {
      console.warn('ScrollViewView: No focusable children to focus');
    }
  }


  /**
   * Handles changes to the focused child and triggers scrolling if needed.
   * @param event The focus child change event.
   */
  override notifyOnFocusedChildChange(event: FocusChildChangeEvent) {
    if (!this.autoScroll) {
      super.notifyOnFocusedChildChange(event);
      return;
    }

    const focusTarget = event.focusTarget;
    // hs:disable-next-line HS-1054
    if (this.lastFocusedChild === focusTarget) {
      console.info('The same child is focused, skipping animation: ', this.id);
      super.notifyOnFocusedChildChange(event);
      return;
    }
    this.lastFocusedChild = focusTarget;
    if (event.focusSource === 'mouseHover') {
      super.notifyOnFocusedChildChange(event);
      return;
    }
    if ((focusTarget as BaseView<ViewState>).canMeasureBounds(this)) {
      this.handleOnFocusedChildChangeEvent(event);
      super.notifyOnFocusedChildChange(event);
    } else {
      this.pendingFocusEvent = event;
    }
  }

  /**
   * Returns the first focusable child view.
   * @returns The first focusable child view or undefined if no focusable children are found.
   */
  private getFirstFocusableChild(): IHosannaView<ViewState> | undefined {
    for (const child of this.children) {
      if (child.canReceiveFocus) {
        return child;
      }
    }
    return undefined;
  }

  /**
   * Handles a focus change event and animates to the new child.
   * @param event The focus child change event.
   */
  private handleOnFocusedChildChangeEvent(event: FocusChildChangeEvent): void {
    const focusTarget = event.focusTarget as BaseView<ViewState>;
    if (event.focusSource === 'mouseHover') {
      return;
    }
    if (this.needToRestorePosition(focusTarget) && this.wasScrolled) {
      this.restorePosition();
      return;
    }
    if (!this.wasScrolled) {
      this.storeDataForRestorePosition(focusTarget);
    }
    const verticalTranslation = this.defineVerticalPosition(event);
    const horizontalTranslation = this.defineHorizontalPosition(event);
    const translation: [number, number] = [horizontalTranslation, verticalTranslation];
    this.scrollTo(translation, this.animationDuration);
  }

  /**
   * Performs layout of child views and handles pending focus events.
   */
  override performViewManagerLayoutChildren(): void {
    super.performViewManagerLayoutChildren();
    if (this.pendingFocusEvent) {
      const focusTarget = this.pendingFocusEvent.focusTarget;
      if ((focusTarget as BaseView<ViewState>).canMeasureBounds(this)) {
        this.handleOnFocusedChildChangeEvent(this.pendingFocusEvent);
        this.pendingFocusEvent = undefined;
      } else {
        console.info('Scrollview,, Pending focus event is not ready yet');
      }
    }
  }

  private defineVerticalPosition(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget as BaseView<ViewState>;
    const scrollablePositionY = focusTarget.scrollablePositionY;
    if (scrollablePositionY) {
      return this.predefinedVerticalPositionHandler(event);
    }

    switch (this.verticalAlignment) {
      case ScrollVerticalAlignment.Top:
        return this.topVerticalPositionHandler(event);
      case ScrollVerticalAlignment.Center:
        return this.centerVerticalPositionHandler(event);
      case ScrollVerticalAlignment.Bottom:
        return this.bottomVerticalPositionHandler(event);
      case ScrollVerticalAlignment.Floating:
        return this.floatingVerticalPositionHandler(event);
      case ScrollVerticalAlignment.None:
        return this.noneVerticalPositionHandler(event);
      case ScrollVerticalAlignment.Predefined:
        return this.predefinedVerticalPositionHandler(event);
      case ScrollVerticalAlignment.CustomPosition:
        return this.customVerticalPositionHandler(event);
      case ScrollVerticalAlignment.CustomCallback:
        return this.customVerticalPositionCallback?.(event) ?? 0;
      default:
        return this.topVerticalPositionHandler(event);
    }
  }

  private defineHorizontalPosition(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget as BaseView<ViewState>;
    const scrollablePositionX = focusTarget.scrollablePositionX;
    if (scrollablePositionX) {
      return this.predefinedHorizontalPositionHandler(event);
    }

    switch (this.horizontalAlignment) {
      case ScrollHorizontalAlignment.Left:
        return this.leftHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.Center:
        return this.centerHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.Right:
        return this.rightHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.Floating:
        return this.floatingHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.None:
        return this.noneHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.Predefined:
        return this.predefinedHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.CustomPosition:
        return this.customHorizontalPositionHandler(event);
      case ScrollHorizontalAlignment.CustomCallback:
        return this.customHorizontalPositionCallback?.(event) ?? 0;
      default:
        return this.leftHorizontalPositionHandler(event);
    }
  }


  private needToRestorePosition(focusTarget: IHosannaView<ViewState>): boolean {
    // hs:disable-next-line HS-1054
    if (this.pivotViewToRestorePosition === focusTarget) {
      return true
    }

    let parent = focusTarget.parent;
    // hs:disable-next-line HS-1054
    while (parent && parent !== this) {
      // hs:disable-next-line HS-1054
      if (parent === this.pivotViewToRestorePosition) {
        return true;
      }
      parent = parent.parent;
    }
    return false
  }

  private restorePosition(): void {
    if (this.originalContainerPosition) {
      this.scrollTo(this.originalContainerPosition, this.animationDuration);
    }
  }

  private storeDataForRestorePosition(focusTarget: IHosannaView<ViewState>) {
    this.pivotViewToRestorePosition = focusTarget;
    this.originalContainerPosition = this.scrollableGroup?.translation;
    console.info('ScrollViewView: Storing position for restore', this.pivotViewToRestorePosition.id, this.originalContainerPosition);
  }
  // --------------------------------------------------------------------------------------------
  private topVerticalPositionHandler(event: FocusChildChangeEvent): number {
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[1];
  }

  private centerVerticalPositionHandler(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget;
    const focusTargetHeight = focusTarget.calculatedHeight;
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[1] + (this.viewportHeight - focusTargetHeight) / 2;
  }

  private bottomVerticalPositionHandler(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget;
    const focusTargetHeight = focusTarget.calculatedHeight;
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[1] + this.viewportHeight - focusTargetHeight;
  }

  private floatingVerticalPositionHandler(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget;
    const focusTargetHeight = focusTarget.calculatedHeight;
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    const containerTranslation = this.scrollableGroup?.translation ?? [0, 0];
    if (focusedChildToContainerRelativeShifts[1] > -containerTranslation[1] && focusedChildToContainerRelativeShifts[1] < -containerTranslation[1] + this.viewportHeight - focusTargetHeight) {
      return containerTranslation[1];
    } else if (focusedChildToContainerRelativeShifts[1] <= -containerTranslation[1]) {
      return -focusedChildToContainerRelativeShifts[1];
    } else {
      return -focusedChildToContainerRelativeShifts[1] + this.viewportHeight - focusTargetHeight;
    }
  }


  private noneVerticalPositionHandler(event: FocusChildChangeEvent): number {
    return this.scrollableGroup?.translation[1] ?? 0;
  }

  private predefinedVerticalPositionHandler(event: FocusChildChangeEvent): number {
    let focusTarget = event.focusTarget as BaseView<ViewState>;
    let scrollablePositionY = focusTarget.scrollablePositionY;
    let focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    // hs:disable-next-line HS-1054
    while (scrollablePositionY === undefined && focusTarget.parent !== this) {
      focusTarget = focusTarget.parent as BaseView<ViewState>;
      scrollablePositionY = focusTarget.scrollablePositionY;
      focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    }
    if (scrollablePositionY) {
      return -focusedChildToContainerRelativeShifts[1] + scrollablePositionY;
    } else {
      return this.scrollableGroup?.translation[1] ?? 0;
    }
  }

  private customVerticalPositionHandler(event: FocusChildChangeEvent): number {
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[1] + this.customPositionY;
  }
  // --------------------------------------------------------------------------------------------
  private leftHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[0];
  }

  private centerHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget;
    const focusTargetWidth = focusTarget.calculatedWidth;
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[0] + (this.viewportWidth - focusTargetWidth) / 2;
  }

  private rightHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget;
    const focusTargetWidth = focusTarget.calculatedWidth;
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[0] + this.viewportWidth - focusTargetWidth;
  }

  private floatingHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    const focusTarget = event.focusTarget;
    const focusTargetWidth = focusTarget.calculatedWidth;
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    const containerTranslation = this.scrollableGroup?.translation ?? [0, 0];
    if (focusedChildToContainerRelativeShifts[0] > -containerTranslation[0] && focusedChildToContainerRelativeShifts[0] < -containerTranslation[0] + this.viewportWidth - focusTargetWidth) {
      return containerTranslation[0];
    } else if (focusedChildToContainerRelativeShifts[0] <= -containerTranslation[0]) {
      return -focusedChildToContainerRelativeShifts[0];
    } else {
      return -focusedChildToContainerRelativeShifts[0] + this.viewportWidth - focusTargetWidth;
    }
  }


  private noneHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    return this.scrollableGroup?.translation[0] ?? 0;
  }

  private predefinedHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    let focusTarget = event.focusTarget as BaseView<ViewState>;
    let scrollablePositionX = focusTarget.scrollablePositionX;
    let focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    // hs:disable-next-line HS-1054
    while (scrollablePositionX === undefined && focusTarget.parent !== this) {
      focusTarget = focusTarget.parent as BaseView<ViewState>;
      scrollablePositionX = focusTarget.scrollablePositionX;
      focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    }
    if (scrollablePositionX) {
      return -focusedChildToContainerRelativeShifts[0] + scrollablePositionX;
    } else {
      return this.scrollableGroup?.translation[0] ?? 0;
    }
  }

  private customHorizontalPositionHandler(event: FocusChildChangeEvent): number {
    const focusedChildToContainerRelativeShifts = this.getFocusedChildToContainerRelativeShifts(event);
    return -focusedChildToContainerRelativeShifts[0] + this.customPositionX;
  }

  private getFocusedChildToContainerRelativeShifts(event: FocusChildChangeEvent): [number, number] {
    const focusTarget = event.focusTarget;
    const rect = focusTarget.getBoundsInParent(this);
    return [rect.x, rect.y];
  }

  private clampExternalScrollPosition(x: number, y: number): [number, number] {
    const bounds = this.getExternalScrollBounds();
    return [
      Math.max(bounds.minX, Math.min(x, bounds.maxX)),
      Math.max(bounds.minY, Math.min(y, bounds.maxY)),
    ];
  }

  private applyExternalScrollExtentStrategy(x: number, y: number, extentStrategy: ScrollViewExtentStrategy): [number, number] {
    const bounds = this.getExternalScrollBounds();
    if (extentStrategy === 'overscroll') {
      return [
        this.applyOverscrollExtent(x, bounds.minX, bounds.maxX),
        this.applyOverscrollExtent(y, bounds.minY, bounds.maxY),
      ];
    }
    return [
      Math.max(bounds.minX, Math.min(x, bounds.maxX)),
      Math.max(bounds.minY, Math.min(y, bounds.maxY)),
    ];
  }

  private applyOverscrollExtent(value: number, min: number, max: number): number {
    if (value < min) return min + (value - min) * 0.35;
    if (value > max) return max + (value - max) * 0.35;
    return value;
  }

  private getScrollableContentBounds(): { minX: number; maxX: number; minY: number; maxY: number } | undefined {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    const stack = this.children.map((child) => child as BaseView<ViewState>);
    while (stack.length > 0) {
      const childView = stack.pop();
      if (!childView) continue;
      if (!childView.visible || !childView.canMeasureBounds(this)) continue;

      const bounds = childView.getBoundsInParent(this);
      const hasSize = bounds.width > 0 || bounds.height > 0;
      if (hasSize) {
        minX = Math.min(minX, bounds.x);
        minY = Math.min(minY, bounds.y);
        maxX = Math.max(maxX, bounds.x + bounds.width);
        maxY = Math.max(maxY, bounds.y + bounds.height);
      }

      for (const child of childView.children) {
        stack.push(child as BaseView<ViewState>);
      }
    }

    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
      return undefined;
    }

    return { minX, maxX, minY, maxY };
  }

  private getEffectiveViewportWidth(): number {
    return this.viewportWidth || this.width || this.getNearestClippingViewportSize()[0] || this.calculatedWidth || 1920;
  }

  private getEffectiveViewportHeight(): number {
    return this.viewportHeight || this.height || this.getNearestClippingViewportSize()[1] || this.calculatedHeight || 1080;
  }

  private getNearestClippingViewportSize(): [number, number] {
    let current = this.parent as BaseView<ViewState> | undefined;
    while (current) {
      const clippingRect = current.clippingRect;
      if (clippingRect && clippingRect[2] > 0 && clippingRect[3] > 0) {
        return [clippingRect[2], clippingRect[3]];
      }
      current = current.parent as BaseView<ViewState> | undefined;
    }
    return [0, 0];
  }

  protected override clearReleasedReferences(): void {
    if (this.animator) {
      this.animator.stop();
    }
    this.animator = undefined!;
    this.pivotViewToRestorePosition = undefined;
    this.originalContainerPosition = undefined;
    this.lastFocusedChild = undefined;
    this.pendingFocusEvent = undefined;
    super.clearReleasedReferences();
  }

  override onWillReuse(): void {
    if (this.animator) {
      this.animator.stop();
    }
    super.onWillReuse();
    this.currentScrollPosition = [0, 0];
    this.scrollableGroup = undefined;
    this.animator = undefined!;
    this.pivotViewToRestorePosition = undefined;
    this.originalContainerPosition = undefined;
    this.wasScrolled = false;
    this.lastFocusedChild = undefined;
    this.pendingFocusEvent = undefined;
  }

  override recycle(initialState: Partial<ScrollViewState>): void {
    super.recycle(initialState);
  }

  /**
   * Handles mount lifecycle event.
   * @param parent The parent view or app.
   * @param childIndex The index at which to mount.
   */
  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    // this.restorePosition();
  }

  /**
   * Sets a field value on the scroll view.
   * @param field The field name.
   * @param value The value to set.
   */
  override setField<K extends keyof ScrollViewState>(field: K, value: ScrollViewState[K]): void {
    if ((field as string).toLowerCase() === 'scrollToChild'.toLowerCase()) {
      if (value) {
        this.animateToChild(value as unknown as IHosannaView<ViewState>, this.animationDuration);
        // next line is needed to prevent error: 'Converting circular structure to JSON'
        return;
      }
    }
    super.setField(field, value);
  }
}
