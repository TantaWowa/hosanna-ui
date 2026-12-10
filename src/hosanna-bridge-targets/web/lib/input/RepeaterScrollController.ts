import type { ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import type { RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { ScrollViewScrollController } from './ScrollViewScrollController';
import type { PointerDragDelta, PointerPoint, ScrollController, ScrollEvent, ScrollExtentStrategy } from './scroll-utils';

/**
 * Pointer/touch scroll controller for a virtualized {@link RepeaterView}.
 *
 * A `Repeater` virtualizes its content: it only realizes a window of items and repositions them via
 * {@link RepeaterView.updateLayout}, which is normally driven by focus changes. The enclosing
 * {@link ScrollViewView} is what actually translates the content group on screen (the `Repeater`'s
 * `wrapper` is sized to the full virtual content via pre/post buffer spacers, so the `ScrollView` can
 * translate across the whole range). Touch drag had no path into `updateLayout`, so dragging
 * translated the group but the `Repeater` never realized the items being scrolled into view —
 * scrolling past the realized window revealed the empty post-buffer.
 *
 * This controller closes that gap by composition: it delegates the visual translate, clamping, and
 * momentum to a {@link ScrollViewScrollController} for the enclosing `ScrollView`, then mirrors the
 * resulting scroll offset back into `repeater.updateLayout(...)` so the realized window tracks the
 * live scroll position during drag and momentum.
 *
 * `findScrollController` encounters the `RepeaterView` before the `ScrollView` while walking up from
 * the touched cell, so returning this controller transparently intercepts the scroll.
 */
export class RepeaterScrollController implements ScrollController {
  private readonly inner: ScrollViewScrollController;
  private lastSyncedX = Number.NaN;
  private lastSyncedY = Number.NaN;

  constructor(
    private readonly repeater: RepeaterView,
    private readonly scrollView: ScrollViewView,
    extentStrategy: ScrollExtentStrategy = 'hard-stop'
  ) {
    this.inner = new ScrollViewScrollController(scrollView, extentStrategy);
  }

  get isActive(): boolean {
    return this.inner.isActive;
  }

  beginScroll(event: ScrollEvent): boolean | void {
    const result = this.inner.beginScroll(event);
    this.syncRepeaterWindow();
    return result;
  }

  updateScroll(event: ScrollEvent): boolean | void {
    const result = this.inner.updateScroll(event);
    this.syncRepeaterWindow();
    return result;
  }

  endScroll(event: ScrollEvent): void {
    this.inner.endScroll(event);
    this.syncRepeaterWindow();
  }

  cancelScroll(event?: ScrollEvent): void {
    this.inner.cancelScroll(event);
  }

  beginPointerDrag(point: PointerPoint): void {
    this.inner.beginPointerDrag(point);
    this.syncRepeaterWindow();
  }

  updatePointerDrag(delta: PointerDragDelta): void {
    this.inner.updatePointerDrag(delta);
    this.syncRepeaterWindow();
  }

  endPointerDrag(point: PointerPoint): void {
    this.inner.endPointerDrag(point);
    this.syncRepeaterWindow();
  }

  cancelPointerDrag(): void {
    this.inner.cancelPointerDrag();
  }

  tick(delta: number): void {
    this.inner.tick(delta);
    this.syncRepeaterWindow();
  }

  /**
   * Re-realize the Repeater's visible window for the ScrollView's current scroll offset. The group
   * translation is the negated scroll offset, so `updateLayout` (which expects the positive scroll
   * distance) receives the negated position. Skips redundant calls when the offset has not changed to
   * avoid per-frame rebuilds while momentum is clamped at an extent.
   */
  private syncRepeaterWindow(): void {
    const position = this.scrollView.currentScrollPosition;
    // `0 - v` (rather than `-v`) so a zero offset stays +0 instead of -0.
    const offsetX = 0 - position[0];
    const offsetY = 0 - position[1];
    if (offsetX === this.lastSyncedX && offsetY === this.lastSyncedY) return;
    this.lastSyncedX = offsetX;
    this.lastSyncedY = offsetY;
    this.repeater.updateLayout([offsetX, offsetY]);
  }
}
