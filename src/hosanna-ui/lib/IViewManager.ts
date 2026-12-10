// hs:exclude-from-platform roku

import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IDebugErrorObject } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { BaseView } from '../views/lib/BaseView';
import { IHosannaView, ViewState } from '../views/lib/view-api';

/**
 * Interface for managing views, their state, layout, and error tracking.
 */
export interface IViewManager {
  /**
   * Invalidates the layout of the specified view, causing it to be recalculated.
   * @param view - The view whose layout should be invalidated.
   */
  invalidateViewLayout(view: IHosannaView<ViewState>): void;

  /**
   * Invalidates the state of the specified view, causing it to be re-rendered or updated.
   * @param view - The view whose state should be invalidated.
   */
  invalidateViewState(view: IHosannaView<ViewState>): void;

  /**
   * Forces the state of the specified view to be marked dirty, then invalidates it.
   * Use when external state changes require getViews() to run even though the view's
   * own state fields did not mutate.
   * @param view - The view whose state should be forcibly invalidated.
   */
  forceInvalidateViewState(view: BaseView<ViewState, ISGNGroup>): void;

  /**
   * Called on each tick/frame to update view manager state.
   */
  _tick(): void;

  /**
   * Registers a control (view) with an error for debugging purposes.
   * @param errorObj - The error object containing debug information.
   * @param view - The view associated with the error.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  registerControlWithError(errorObj: IDebugErrorObject, view?: any): void;

  /**
   * Unregisters a control (view) from error tracking.
   * @param view - The view to unregister.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  unregisterControlWithError(view: any): void;

  /**
   * Retrieves all views that currently have errors.
   * @returns An array of views with errors.
   */
  getViewsWithErrors(): BaseView<ViewState, ISGNGroup>[];

  /**
   * Clears the list of views with errors.
   */
  clearViewsWithErrors(): void;

  /**
   * Registers a detached view for deferred cleanup at end of the current ViewManager tick.
   * Used when removeSubView must not call release() synchronously (e.g. reconciliation).
   */
  registerForCleanup(view: IHosannaView<ViewState>): void;
}
