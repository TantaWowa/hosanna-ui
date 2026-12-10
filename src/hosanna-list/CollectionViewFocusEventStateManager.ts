/**
 * FocusEventStateManager handles the complex state tracking for focus events.
 * Manages emission flags and reported indices to prevent duplicate event dispatching.
 */
export class CollectionViewFocusEventStateManager {
  private _didEmitRowBlurForAnimation = false;
  private _didEmitRowFocusForAnimation = false;
  private _didEmitItemBlurForAnimation = false;
  private _didEmitItemFocusForAnimation = false;
  private lastReportedFocusedRowIndex = -1;
  private lastReportedBlurredRowIndex = -1;
  private lastReportedFocusedItemIndex = -1;
  private lastReportedBlurredItemIndex = -1;

  /**
   * Checks if blur events should be emitted for animation.
   */
  shouldEmitRowBlurForAnimation(percentToNextRow: number, prevRowIndex: number, isSameRow: boolean): boolean {
    return !isSameRow && percentToNextRow > 0 && !this._didEmitRowBlurForAnimation && this.lastReportedBlurredRowIndex !== prevRowIndex;
  }

  /**
   * Checks if focus events should be emitted for animation completion.
   */
  shouldEmitRowFocusForAnimation(percentToNextRow: number, focusedRowIndex: number, targetRowIndex: number): boolean {
    return percentToNextRow >= 1 && !this._didEmitRowFocusForAnimation && focusedRowIndex === targetRowIndex && this.lastReportedFocusedRowIndex !== focusedRowIndex;
  }

  /**
   * Checks if item blur events should be emitted for animation.
   */
  shouldEmitItemBlurForAnimation(percentToNextItem: number, prevItemIndex: number): boolean {
    return percentToNextItem > 0 && !this._didEmitItemBlurForAnimation && this.lastReportedBlurredItemIndex !== prevItemIndex;
  }

  /**
   * Checks if item focus events should be emitted for animation completion.
   */
  shouldEmitItemFocusForAnimation(percentToNextItem: number, focusedItemIndex: number, targetItemIndex: number): boolean {
    return percentToNextItem >= 1 && !this._didEmitItemFocusForAnimation && focusedItemIndex === targetItemIndex && this.lastReportedFocusedItemIndex !== focusedItemIndex;
  }

  /**
   * Checks if focus events should be emitted for direct focus changes.
   */
  shouldEmitFocusForDirectChange(isFocused: boolean, currentRowIndex: number): boolean {
    if (isFocused) {
      return this.lastReportedFocusedRowIndex !== currentRowIndex;
    } else {
      return this.lastReportedBlurredRowIndex !== currentRowIndex;
    }
  }

  /**
   * Marks blur events as emitted during animation.
   */
  markRowBlurEmittedForAnimation(prevRowIndex: number, prevItemIndex: number): void {
    this._didEmitRowBlurForAnimation = true;
    this._didEmitRowFocusForAnimation = false;
    this._didEmitItemBlurForAnimation = true;
    this._didEmitItemFocusForAnimation = false;
    this.lastReportedBlurredRowIndex = prevRowIndex;
    this.lastReportedBlurredItemIndex = prevItemIndex;

    this.lastReportedFocusedRowIndex = -1;
    this.lastReportedFocusedItemIndex = -1;
  }

  /**
   * Marks focus events as emitted during animation completion.
   */
  markRowFocusEmittedForAnimation(focusedRowIndex: number, focusedItemIndex: number): void {
    this._didEmitRowFocusForAnimation = true;
    this._didEmitRowBlurForAnimation = false;
    this._didEmitItemFocusForAnimation = true;
    this._didEmitItemBlurForAnimation = false;
    this.lastReportedFocusedRowIndex = focusedRowIndex;
    this.lastReportedFocusedItemIndex = focusedItemIndex;

    this.lastReportedBlurredRowIndex = -1;
    this.lastReportedBlurredItemIndex = -1;
  }

  /**
   * Marks item blur events as emitted during animation.
   */
  markItemBlurEmittedForAnimation(prevItemIndex: number): void {
    this._didEmitItemBlurForAnimation = true;
    this._didEmitItemFocusForAnimation = false;
    this.lastReportedBlurredItemIndex = prevItemIndex;

    this.lastReportedFocusedItemIndex = -1;
  }

  /**
   * Marks item focus events as emitted during animation completion.
   */
  markItemFocusEmittedForAnimation(focusedItemIndex: number): void {
    this._didEmitItemFocusForAnimation = true;
    this._didEmitItemBlurForAnimation = false;
    this.lastReportedFocusedItemIndex = focusedItemIndex;

    this.lastReportedBlurredItemIndex = -1;
  }

  /**
   * Marks focus events as emitted for direct focus changes.
   */
  markFocusEmittedForDirectChange(isFocused: boolean, currentRowIndex: number): void {
    if (isFocused) {
      this.lastReportedFocusedRowIndex = currentRowIndex;
    } else {
      this.lastReportedBlurredRowIndex = currentRowIndex;
    }
    this._didEmitRowFocusForAnimation = isFocused;
    this._didEmitRowBlurForAnimation = !isFocused;
  }

  /**
   * Resets animation emission flags.
   */
  resetAnimationFlags(): void {
    this._didEmitRowBlurForAnimation = false;
    this._didEmitRowFocusForAnimation = false;
    this._didEmitItemBlurForAnimation = false;
    this._didEmitItemFocusForAnimation = false;
  }

  /**
   * Resets direct change flags.
   */
  resetDirectChangeFlags(): void {
    this.lastReportedBlurredRowIndex = -1;
    this.lastReportedFocusedRowIndex = -1;
    this.lastReportedBlurredItemIndex = -1;
    this.lastReportedFocusedItemIndex = -1;
  }
}