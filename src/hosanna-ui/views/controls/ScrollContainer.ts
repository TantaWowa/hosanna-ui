// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import { ScrollContainerViewStruct, ScrollContainer } from '@hs-generated/hosanna-ui/views/controls/ScrollContainer-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports, @hosanna-eslint/hosanna-import-prefix
import type { ScrollContainerState } from '@hs-generated/hosanna-ui/views/controls/ScrollContainer-generated-struct';
export { ScrollContainerViewStruct, ScrollContainer };

import { aggregateView, layoutState, state } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { FocusChildChangeEvent, IHosannaView, ViewState } from '../lib/view-api';
import { ISGNGroup, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { getLayoutChildren } from '../lib/utils';
import { ViewJsonAnimator } from '@hs-src/hosanna-ui/lib/animation';
import { KeyState } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { clamp } from '@hs-src/hosanna-list/ListUtil';

/**
 * ScrollContainerView is a composite view that stacks its children vertically and
 * provides a clipped scrollable viewport. Children are laid out in a vertical list; the
 * inner content group is translated so overflow scrolls inside that viewport.
 *
 * **Sizing:** `viewportHeight` (@layoutState) sets the viewport height when you do not set
 * an explicit `height` on the container. If `width` is `0`, width grows to fit the widest
 * child (including child translations). Scrolling is driven by Up/Down key events: single
 * press scrolls one `scrollStep`; long-press animates to top or bottom at twice the
 * single-step speed. On long-press release, animation stops and scroll position is synced
 * from the renderer.
 *
 * **State:** `scrollStep` (pixels per key press) and `scrollDuration` (default animation
 * duration in ms for `scrollTo` and single-step key scrolling). Use `reset()` for an instant
 * jump to the top; `scrollToTop` / `scrollToBottom` and `scrollTo([x, y], duration?)` for
 * animated programmatic scrolling. Scrolling is **vertical-only**; `position[0]` (x) is
 * ignored. The y argument is content translation: `[0, 0]` = top; negative y = scrolled
 * down (e.g. `scrollTo([0, -100])` reveals content 100px below the top).
 *
 * **How the view knows when children are added:**
 * - `compositeView = true` so that when the framework calls `insertChild()`, BaseView
 *   sets `this.childrenChanged = true` and calls `invalidateLayout()`.
 * - During the next layout pass, `performViewManagerLayoutChildren()` runs and calls
 *   `measure()` then `layoutChildren()`. By then `this.children` already contains the
 *   new children, so we use `getLayoutChildren(this.children)` to get the current list
 *   (same pattern as Group, VGroup, HGroup).
 *
 * @remarks
 * - Uses a scrollable group + inner content group (like ScrollView); the scrollable group
 *   is appended to the parent renderer, and its translation is updated for scrolling.
 * - Scroll position is clamped so content cannot be over-scrolled.
 *
 * **Scrollbar:** When content is taller than the viewport, a thumb and track are shown on
 * the right. Visibility depends only on overflow (not focus). **Colors** follow focus:
 * thumb uses `scrollbarFocusColor` / `scrollbarUnfocusColor`; track uses
 * `scrollbarBackgroundFocusColor` / `scrollbarBackgroundUnfocusColor` when the container
 * is in the focus chain (`_isInFocusChain`). Geometry is controlled separately for thumb vs
 * track: `scrollbarWidth`, `scrollbarXOffset`, `scrollbarYTopOffset`, `scrollbarYBottomOffset`,
 * `scrollbarUri` (Poster `uri` for the thumb), optional `maxScrollBarHeight` (cap thumb height;
 * `0` means use proportional height only), and the matching `scrollbarBackground*` fields for
 * the track. Thumb and track move in sync with content via one multi-view animator.
 *
 * @example
 * ScrollContainer([
 *   Label({ text: 'Item 1' }),
 *   Label({ text: 'Item 2' }),
 * ])
 *   .id('scroll')
 *   .width(400)
 *   .viewportHeight(300)
 *   .scrollbarFocusColor('#FFFFFF')
 *   .scrollbarUnfocusColor('#FFFFFF66');
 *
 * @example
 * // Advanced: slower key/scrollTo animation, custom thumb/track images, inset track
 * ScrollContainer([Label({ text: 'A' }), Label({ text: 'B' })])
 *   .viewportHeight(400)
 *   .scrollStep(40)
 *   .scrollDuration(500)
 *   .scrollbarUri('pkg:/assets/images/pixel.png')
 *   .scrollbarBackgroundUri('pkg:/assets/images/pixel.png')
 *   .scrollbarBackgroundWidth(16)
 *   .scrollbarBackgroundXOffset(6)
 *   .scrollbarYTopOffset(20)
 *   .scrollbarYBottomOffset(20);
 */
@aggregateView('ScrollContainer')
export class ScrollContainerView extends BaseView<ScrollContainerState> {
  @layoutState viewportHeight: number = 0;
  @state scrollStep: number = 30;
  @state scrollDuration: number = 200;
  @state scrollbarBackgroundFocusColor: string = '#FFFFFF33';
  @state scrollbarBackgroundUnfocusColor: string = '#FFFFFF1A';
  @state scrollbarBackgroundWidth: number = 9;
  @state scrollbarBackgroundXOffset: number = 3;
  @state scrollbarBackgroundYTopOffset: number = 0;
  @state scrollbarBackgroundYBottomOffset: number = 0;
  @state scrollbarBackgroundUri: string = 'pkg:/assets/images/pixel.png';
  @state scrollbarFocusColor: string = '#FFFFFF';
  @state scrollbarUnfocusColor: string = '#FFFFFF66';
  @state scrollbarWidth: number = 9;
  @state scrollbarXOffset: number = 3;
  @state scrollbarYTopOffset: number = 0;
  @state scrollbarYBottomOffset: number = 0;
  @state scrollbarUri: string = 'pkg:/assets/images/pixel.png';
  /**
   * Maximum thumb height in pixels. `0` disables the cap (thumb size is only proportional
   * to the track). When set, the thumb height is at most this value (and at least 9px),
   * after proportional sizing.
   */
  @state maxScrollBarHeight: number = 0;

  compositeView = true;

  /** Root group appended to parent; clips content and scrollbar to viewport. */
  private rootGroup: ISGNGroup | undefined;
  /** Inner group that holds children; we translate it for scrolling. */
  private scrollableGroup: ISGNGroup | undefined;
  /** Scrollbar thumb rectangle. */
  private scrollbarImage: ISGNPoster | undefined;
  /** Scrollbar background rectangle. */
  private scrollbarBackgroundImage: ISGNPoster | undefined;
  /** Multi-view animator driving both content scrolling and scrollbar position. */
  private animator!: ViewJsonAnimator;
  /** Direction of scroll. */
  private direction: number = 0;
  /** Height of the content. */
  contentHeight: number = 0;
  /** Initial position of scrollable internal group. */
  currentScrollPosition: [number, number] = [0, 0];
  /** Key held during long-press scroll; used to match release and sync position. */
  private longPressScrollKey: Key | null = null;

  override onWillReuse(): void {
    if (this.animator) {
      this.animator.stop();
    }
    super.onWillReuse();
    this.rootGroup = undefined;
    this.scrollableGroup = undefined;
    this.scrollbarUri = '';
    this.scrollbarBackgroundUri = '';
    this.animator = undefined!;
    this.direction = 0;
    this.contentHeight = 0;
    this.currentScrollPosition = [0, 0];
    this.longPressScrollKey = null;
  }

  get _rendereredTranslation(): [number, number] {
    const scrollPart: [number, number] =
      this.longPressScrollKey !== null && this.scrollableGroup
        ? [this.scrollableGroup.translation[0] ?? 0, this.scrollableGroup.translation[1] ?? 0]
        : this.currentScrollPosition;
    return [scrollPart[0] + this._rendereredTranslationValue[0], scrollPart[1] + this._rendereredTranslationValue[1]];
  }

  set _rendereredTranslation(value: [number, number]) {
    this._rendereredTranslationValue = value;
  }

  protected override createRenderer(): ISGNGroup {
    this.rootGroup = this.reserveRenderer('Group') as ISGNGroup;
    this.scrollableGroup = this.reserveRenderer('Group') as ISGNGroup;
    const contentGroup = this.reserveRenderer('Group') as ISGNGroup;
    this.scrollableGroup.appendChild(contentGroup);

    this.scrollbarImage = this.reserveRenderer('Poster') as ISGNPoster;
    this.scrollbarImage.uri = this.scrollbarUri;
    this.scrollbarImage.blendColor = this.getScrollbarThumbBlendColor();
    this.scrollbarImage.width = this.scrollbarWidth;
    this.scrollbarImage.height = 0;
    this.scrollbarImage.visible = false;

    this.scrollbarBackgroundImage = this.reserveRenderer('Poster') as ISGNPoster;
    this.scrollbarBackgroundImage.uri = this.scrollbarBackgroundUri;
    this.scrollbarBackgroundImage.blendColor = this.getScrollbarBackgroundBlendColor();
    this.scrollbarBackgroundImage.width = this.scrollbarBackgroundWidth;
    this.scrollbarBackgroundImage.height = 0;
    this.scrollbarBackgroundImage.visible = false;

    this.rootGroup.appendChild(this.scrollableGroup);
    this.rootGroup.appendChild(this.scrollbarBackgroundImage);
    this.rootGroup.appendChild(this.scrollbarImage);

    this.animator = new ViewJsonAnimator(
      { content: this.scrollableGroup, scrollbar: this.scrollbarImage },
      {}, {}
    );
    return contentGroup;
  }

  override addRendererToParentViewRenderer(parent: IHosannaView<ViewState> | undefined, childIndex = -1) {
    if (this.renderer && this.rootGroup) {
      const parentNode = parent?.renderer;
      if (parentNode) {
        parentNode.appendChild(this.rootGroup);
      }
    }
    if (this.isDirty) {
      this.viewManager.invalidateViewState(this);
    }
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number): void {
    this.calculatedX = x;
    this.calculatedY = y;

    // Apply position to rootGroup (the node in the parent); keep contentGroup at [0,0] for child layout.
    // rootGroup clippingRect is set in measure(); ISGNGroup has no width/height.
    if (this.rootGroup) {
      if (this.rootGroup.translation) {
        this.rootGroup.translation = [x, y];
      }
      this._rendereredTranslation = [x, y];
    }

    // Ensure contentGroup stays at [0,0] so children mount and lay out correctly.
    const contentGroup = this.renderer as ISGNGroup | undefined;
    if (contentGroup?.translation) {
      contentGroup.translation = [0, 0];
    }
  }

  override applyLayoutStateToNativeRenderer(state: Partial<ScrollContainerState>): void {
    // Apply layout state to rootGroup (the node in the parent) so translation, visible,
    // opacity, etc. affect the whole ScrollContainer including the scrollbar.
    const target = this.rootGroup ?? this.renderer;
    if (!target) {
      return;
    }

    const fieldsToUpdate: Record<string, unknown> = {};
    if (state.opacity !== undefined) {
      fieldsToUpdate['opacity'] = state.opacity;
    }
    if (state.clippingRect !== undefined) {
      fieldsToUpdate['clippingRect'] = state.clippingRect;
    }
    if (state.scale !== undefined) {
      fieldsToUpdate['scale'] = state.scale;
    }
    if (state.rotation !== undefined) {
      fieldsToUpdate['rotation'] = state.rotation;
    }
    if (state.scaleRotateCenter !== undefined) {
      fieldsToUpdate['scaleRotateCenter'] = state.scaleRotateCenter;
    }
    if (state.visible !== undefined) {
      fieldsToUpdate['visible'] = state.visible;
    }
    if (state.translation !== undefined) {
      fieldsToUpdate['translation'] = state.translation;
    }
    if (state.width !== undefined) {
      fieldsToUpdate['width'] = state.width;
    }
    if (state.height !== undefined) {
      fieldsToUpdate['height'] = state.height;
    }
    fieldsToUpdate['id'] = this._hid;
    target.update(fieldsToUpdate);

    // Keep contentGroup at [0,0] so children lay out correctly.
    const contentGroup = this.renderer as ISGNGroup | undefined;
    if (contentGroup?.translation) {
      contentGroup.translation = [0, 0];
    }
  }

  protected override releaseRenderer(): void {
    if (this.animator) {
      this.animator.stop();
    }
    this.longPressScrollKey = null;
    super.releaseRenderer();
    if (this.scrollbarImage) {
      this.releasePooledNode(this.scrollbarImage);
      this.scrollbarImage = undefined;
    }
    if (this.scrollbarBackgroundImage) {
      this.releasePooledNode(this.scrollbarBackgroundImage);
      this.scrollbarBackgroundImage = undefined;
    }
    if (this.scrollableGroup) {
      this.releasePooledNode(this.scrollableGroup);
      this.scrollableGroup = undefined;
    }
    if (this.rootGroup) {
      this.releasePooledNode(this.rootGroup);
      this.rootGroup = undefined;
    }
  }

  override measure(): void {
    let w = this.width;
    let contentH = 0;

    for (const child of getLayoutChildren(this.children)) {
      const translation = child.translation ?? [0, 0];
      const cw = child.calculatedWidth ?? 0;
      const ch = child.calculatedHeight ?? 0;
      if (cw + translation[0] > w) {
        w = cw + translation[0];
      }
      if (ch + translation[1] > contentH) {
        contentH = ch + translation[1];
      }
    }

    this.contentHeight = contentH;

    if (this.width !== 0) {
      this.calculatedWidth = this.width;
    } else {
      this.calculatedWidth = w;
    }
    if (this.height !== 0) {
      this.calculatedHeight = this.height;
    } else if (this.viewportHeight > 0) {
      this.calculatedHeight = this.viewportHeight;
    } else {
      this.calculatedHeight = this.contentHeight;
    }

    if (this.rootGroup) {
      this.rootGroup.clippingRect = [0, 0, this.calculatedWidth, this.calculatedHeight];
    }
    this.updateScrollbarLayout();
    this.updateScrollbarBackgroundLayout();
    this.updateScrollbarsVisibility();
  }

  private getScrollbarThumbHeight(): number {
    if (this.contentHeight <= 0 || this.viewportHeight <= 0) {
      return 0;
    }
    // No vertical overflow: hide thumb (height 0).
    if (this.contentHeight <= this.viewportHeight) {
      return 0;
    }
    const trackHeight = Math.max(0, this.viewportHeight - this.scrollbarYTopOffset - this.scrollbarYBottomOffset);
    // Fraction of content visible is viewport / content; thumb matches that fraction of the track (not track/content).
    const rawHeight = (trackHeight * this.viewportHeight) / this.contentHeight;
    let upper = trackHeight;
    if (this.maxScrollBarHeight > 0) {
      upper = Math.min(trackHeight, Math.max(9, this.maxScrollBarHeight));
    }
    return clamp(rawHeight, 9, upper);
  }

  private getScrollbarBackgroundHeight(): number {
    if (this.contentHeight <= 0 || this.viewportHeight <= 0) {
      return 0;
    }
    // No vertical overflow: hide thumb (height 0).
    if (this.contentHeight <= this.viewportHeight) {
      return 0;
    }
    const rawHeight = this.viewportHeight - this.scrollbarBackgroundYTopOffset - this.scrollbarBackgroundYBottomOffset;
    return Math.max(9, rawHeight);
  }

  private getScrollbarThumbY(absShift: number): number {
    const maxScroll = Math.max(0, this.contentHeight - this.viewportHeight);
    if (maxScroll <= 0) {
      return 0;
    }
    const thumbHeight = this.getScrollbarThumbHeight();
    const trackHeight = Math.max(0, this.viewportHeight - this.scrollbarYTopOffset - this.scrollbarYBottomOffset);
    const maxThumbTravel = Math.max(0, trackHeight - thumbHeight);
    return this.scrollbarYTopOffset + (absShift / maxScroll) * maxThumbTravel;
  }

  private getScrollbarBackgroundY(): number {
    return this.scrollbarBackgroundYTopOffset;
  }

  private getScrollbarX(): number {
    const w = this.width || this.calculatedWidth;
    return w - this.scrollbarWidth - this.scrollbarXOffset;
  }

  private getScrollbarBackgroundX(): number {
    const w = this.width || this.calculatedWidth;
    return w - this.scrollbarBackgroundWidth - this.scrollbarBackgroundXOffset;
  }

  /**
   * Updates thumb poster width, height, and translation (blendColor via {@link updateScrollbarsColors}).
   */
  private updateScrollbarLayout(): void {
    if (!this.scrollbarImage) {
      return;
    }
    this.scrollbarImage.width = this.scrollbarWidth;
    this.scrollbarImage.height = this.getScrollbarThumbHeight();
    this.updateScrollbarTranslation();
  }

  private updateScrollbarBackgroundLayout(): void {
    if (!this.scrollbarBackgroundImage) {
      return;
    }
    this.scrollbarBackgroundImage.width = this.scrollbarBackgroundWidth;
    this.scrollbarBackgroundImage.height = this.getScrollbarBackgroundHeight();
    this.updateScrollbarBackgroundTranslation();
  }

  private updateScrollbarsVisibility(): void {
    if (!this.scrollbarImage || !this.scrollbarBackgroundImage) {
      return;
    }
    const shouldShow = this.contentHeight > this.viewportHeight && this.viewportHeight > 0;
    this.scrollbarImage.visible = shouldShow;
    this.scrollbarBackgroundImage.visible = shouldShow;
  }

  private getScrollbarThumbBlendColor(): string {
    return this._isInFocusChain ? this.scrollbarFocusColor : this.scrollbarUnfocusColor;
  }

  private getScrollbarBackgroundBlendColor(): string {
    return this._isInFocusChain ? this.scrollbarBackgroundFocusColor : this.scrollbarBackgroundUnfocusColor;
  }

  /**
   * Animates both content and scrollbar to the given absolute scroll offset.
   * @param targetAbsShift Absolute pixel offset from top (0 = top, maxScroll = bottom).
   * @param duration Animation duration in ms.
   */
  private animateToPosition(targetAbsShift: number, duration: number): void {
    if (!this.animator || !this.scrollableGroup) {
      return;
    }
    this.animator.animateTo({
      content: { translation: [0, -targetAbsShift] },
      scrollbar: { translation: [this.getScrollbarX(), this.getScrollbarThumbY(targetAbsShift)] },
    }, duration);
    this.currentScrollPosition = [0, -targetAbsShift];
  }

  /**
   * Sets both content and scrollbar positions immediately (no animation).
   */
  private setPositionImmediate(absShift: number): void {
    if (this.scrollableGroup) {
      this.scrollableGroup.translation = [0, -absShift];
    }
    if (this.scrollbarImage) {
      this.scrollbarImage.translation = [this.getScrollbarX(), this.getScrollbarThumbY(absShift)];
    }
    this.currentScrollPosition = [0, -absShift];
  }

  /**
   * Computes current scroll offset, max scroll, and clamped target for the current direction.
   * Single source of truth for scroll math used by canScroll() and startScroll().
   */
  private getClampedTargetScroll(): { currentAbsShift: number; maxScroll: number; targetAbsShift: number } {
    const currentAbsShift = this.scrollableGroup ? -this.scrollableGroup.translation[1] : 0;
    const maxScroll = Math.max(0, this.contentHeight - this.viewportHeight);
    const targetAbsShift = clamp(currentAbsShift + this.direction * this.scrollStep, 0, maxScroll);
    return { currentAbsShift, maxScroll, targetAbsShift };
  }

  /**
   * Checks if the scroll container can scroll.
   * @returns True if the scroll container can scroll, false otherwise.
   */
  private canScroll(): boolean {
    if (this.contentHeight <= this.viewportHeight) {
      return false;
    }
    const { currentAbsShift, targetAbsShift } = this.getClampedTargetScroll();
    return targetAbsShift !== currentAbsShift;
  }

  /**
   * Starts the scroll animation (single step).
   */
  private startScroll(): void {
    const { currentAbsShift, targetAbsShift } = this.getClampedTargetScroll();
    if (targetAbsShift === currentAbsShift) {
      console.debug('targetAbsShift is the same as currentAbsShift, skipping scroll');
      return;
    }
    this.scrollTo([0, -targetAbsShift]);
  }

  /**
   * Speed of single-step scroll in pixels per millisecond (used for long-press duration).
   */
  private getScrollSpeedPxPerMs(): number {
    return this.scrollDuration > 0 ? this.scrollStep / this.scrollDuration : this.scrollStep / 200;
  }

  /**
   * Starts long-press scroll toward top or bottom. Duration is derived so long-press is twice as fast as single-step scroll.
   * Does not update currentScrollPosition; that is synced on key release.
   * @returns True if the animation was started (distance > 0); false if already at boundary or unable to scroll.
   */
  private startLongPressScroll(): boolean {
    if (!this.animator || !this.scrollableGroup || this.contentHeight <= this.viewportHeight) {
      return false;
    }
    const currentAbsShift = this.scrollableGroup ? -this.scrollableGroup.translation[1] : 0;
    const maxScroll = Math.max(0, this.contentHeight - this.viewportHeight);
    const targetAbsShift = this.direction === -1 ? 0 : maxScroll;
    const distance = Math.abs(targetAbsShift - currentAbsShift);
    if (distance === 0) {
      return false;
    }
    const speed = this.getScrollSpeedPxPerMs();
    const durationMs = speed > 0 ? distance / speed / 2 : 0;
    this.animateToPosition(targetAbsShift, Math.max(1, Math.round(durationMs)));
    return true;
  }

  /**
   * Stops any in-progress scroll animation and syncs currentScrollPosition from the scrollable group.
   */
  private stopLongPressAndSyncPosition(): void {
    if (this.animator) {
      this.animator.stop();
    }
    if (this.scrollableGroup) {
      const t = this.scrollableGroup.translation;
      this.currentScrollPosition = [t[0] ?? 0, t[1] ?? 0];
      const absShift = -(t[1] ?? 0);
      if (this.scrollbarImage) {
        this.scrollbarImage.translation = [this.getScrollbarX(), this.getScrollbarThumbY(absShift)];
      }
    }
    this.longPressScrollKey = null;
  }

  /**
   * Resets the scroll position to the top.
   */
  reset(): void {
    console.debug('resetting scroll position');
    if (this.animator) {
      this.animator.stop();
    }
    this.longPressScrollKey = null;
    this.setPositionImmediate(0);
  }

  /**
   * Scrolls to the specified vertical position. Scrolling is vertical-only; `position[0]` (x) is ignored.
   * @param position Vertical position [x, y]: only y is used. [0, 0] = top; negative y = scrolled down.
   * @param duration Animation duration in ms; defaults to this.scrollDuration.
   * @example
   * scrollTo([0, 0]);        // top
   * scrollTo([0, -200]);     // 200px scrolled down
   */
  scrollTo(position: [number, number], duration?: number): void {
    if (!this.animator || !this.scrollableGroup) {
      console.debug('scrollTo called when animator or scrollableGroup is not available, ignoring');
      return;
    }
    const durationMs = duration ?? this.scrollDuration;
    const absShift = -position[1];
    console.debug('scrolling to position', position);
    this.animateToPosition(absShift, durationMs);
  }

  /**
   * Scrolls to the bottom. No-op when content height is less than or equal to viewport height.
   * @param duration Animation duration in ms; defaults to this.scrollDuration.
   */
  scrollToBottom(duration?: number): void {
    const maxScroll = Math.max(0, this.contentHeight - this.viewportHeight);
    this.scrollTo([0, -maxScroll], duration);
  }

  /**
   * Scrolls to the top.
   * @param duration Animation duration in ms; defaults to this.scrollDuration.
   */
  scrollToTop(duration?: number): void {
    this.scrollTo([0, 0], duration);
  }

  /**
   * Sets the scroll offset immediately from an external scroll driver (pointer
   * drag / wheel input adapters), mirroring ScrollView's contract so the same
   * scroll controllers can "speak to" ScrollContainer. Scrolling is
   * vertical-only: `x` is ignored. `y` is content translation ([0,0] = top;
   * negative y = scrolled down) and is clamped to the content extent.
   * @param _x Ignored (vertical-only container).
   * @param y Content translation y; clamped to [-maxScroll, 0].
   * @param _extentStrategy Reserved for parity with ScrollView; ScrollContainer always hard-stops at its extents.
   */
  setExternalScrollOffset(_x: number, y: number, _extentStrategy: 'hard-stop' | 'overscroll' = 'hard-stop'): void {
    if (!this.scrollableGroup) {
      return;
    }
    if (this.animator) {
      this.animator.stop();
    }
    const maxScroll = Math.max(0, this.contentHeight - this.viewportHeight);
    const absShift = clamp(-y, 0, maxScroll);
    this.setPositionImmediate(absShift);
  }

  override onFocus(): void {
    super.onFocus();
    this.updateScrollbarsColors();
  }

  override onBlur(): void {
    super.onBlur();
    this.updateScrollbarsColors();
  }

  override notifyOnFocusedChildChange(event: FocusChildChangeEvent): void {
    super.notifyOnFocusedChildChange(event);
    this.updateScrollbarsColors();
  }


  override setField<K extends keyof ScrollContainerState>(field: K, value: ScrollContainerState[K]): void {
    super.setField(field, value);
    if ((field as string).toLowerCase() === 'scrollbarBackgroundWidth'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarBackgroundLayout();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarBackgroundXOffset'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarBackgroundTranslation();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarBackgroundYTopOffset'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarBackgroundLayout();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarBackgroundYBottomOffset'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarBackgroundLayout();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarBackgroundUri'.toLowerCase()) {
      this.setPosterUri(this.scrollbarBackgroundImage, value as string | undefined | null);
    } else if ((field as string).toLowerCase() === 'scrollbarBackgroundFocusColor'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'string') {
        this.updateScrollbarsColors();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarBackgroundUnfocusColor'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'string') {
        this.updateScrollbarsColors();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarWidth'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarLayout();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarXOffset'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarTranslation();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarYTopOffset'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarLayout();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarYBottomOffset'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarLayout();
      }
    } else if ((field as string).toLowerCase() === 'maxScrollBarHeight'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'number') {
        this.updateScrollbarLayout();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarUri'.toLowerCase()) {
      this.setPosterUri(this.scrollbarImage, value as string | undefined | null);
    } else if ((field as string).toLowerCase() === 'scrollbarFocusColor'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'string') {
        this.updateScrollbarsColors();
      }
    } else if ((field as string).toLowerCase() === 'scrollbarUnfocusColor'.toLowerCase()) {
      if (value !== undefined && value !== null && typeof value === 'string') {
        this.updateScrollbarsColors();
      }
    }
  }

  private updateScrollbarTranslation(): void {
    if (!this.scrollbarImage) {
      return;
    }
    const currentAbsShift = this.scrollableGroup ? -this.scrollableGroup.translation[1] : 0;
    this.scrollbarImage.translation = [this.getScrollbarX(), this.getScrollbarThumbY(currentAbsShift)];
  }

  private updateScrollbarBackgroundTranslation(): void {
    if (!this.scrollbarBackgroundImage) {
      return;
    }
    this.scrollbarBackgroundImage.translation = [this.getScrollbarBackgroundX(), this.getScrollbarBackgroundY()];
  }

  private setPosterUri(poster: ISGNPoster | undefined, uri: string | undefined | null) {
    if (poster) {
      const resolvedUri = uri !== undefined && uri !== null ? uri : '';
      poster.uri = resolvedUri;
    }
  }

  private updateScrollbarsColors(): void {
    if (this.scrollbarImage) {
      this.scrollbarImage.blendColor = this.getScrollbarThumbBlendColor();
    }
    if (this.scrollbarBackgroundImage) {
      this.scrollbarBackgroundImage.blendColor = this.getScrollbarBackgroundBlendColor();
    }
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key !== Key.Up && keyEvent.key !== Key.Down) {
      super.onInputEvent(keyEvent);
      return;
    }

    const key = keyEvent.key;
    const keyState = keyEvent.keyState;

    if (keyState === KeyState.Press) {
      this.direction = key === Key.Up ? -1 : 1;
      if (this.canScroll()) {
        this.startScroll();
        keyEvent.preventDefault = true;
      }
      super.onInputEvent(keyEvent);
      return;
    }

    if (keyState === KeyState.LongPress) {
      this.direction = key === Key.Up ? -1 : 1;
      if (this.startLongPressScroll()) {
        this.longPressScrollKey = key;
        keyEvent.preventDefault = true;
      }
      super.onInputEvent(keyEvent);
      return;
    }

    if (keyState === KeyState.Release || keyState === KeyState.LongPressEnd) {
      if (this.longPressScrollKey === key) {
        this.stopLongPressAndSyncPosition();
        keyEvent.preventDefault = true;
      }
      super.onInputEvent(keyEvent);
      return;
    }

    super.onInputEvent(keyEvent);
  }
}
