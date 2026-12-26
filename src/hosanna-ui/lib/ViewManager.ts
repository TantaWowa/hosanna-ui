import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IDebugErrorObject } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { BaseView } from '../views/lib/BaseView';
import { IHosannaView, ViewState } from '../views/lib/view-api';
import { IViewManager } from './IViewManager';
import { ViewPhase } from './renderer-api';
import type { IFrameClock } from '@hs-src/hosanna-bridge-core/TimerService';

/**
 * The `ViewManager` class is responsible for managing the state and layout of views.
 * It keeps track of dirty views and views with invalidated layouts, and processes them during each tick.
 */
export class ViewManager implements IViewManager {
  frameClock?: IFrameClock;

  /**
   * Map of view IDs to views with invalidated layouts.
   */
  private layoutDirtyViewsById: Record<string, BaseView<ViewState, ISGNGroup>> = {};

  /**
   * View IDs enqueued for state application this batch (dedupes repeated invalidateViewState within a batch).
   */
  private stateDirtyViewsById: Record<string, true> = {};

  /**
   * Array of views whose state is dirty and needs to be updated.
   */
  private dirtyViews: BaseView<ViewState, ISGNGroup>[] = [];
  /**
   * Array of views whose layout is invalid and needs to be recalculated.
   */
  private layoutInvalidatedViews: BaseView<ViewState, ISGNGroup>[] = [];

  /**
   * Set of views that currently have errors.
   */
  private viewsWithErrors: BaseView<ViewState, ISGNGroup>[] = [];
  /**
   * The view currently being processed.
   */
  protected currentView: BaseView<ViewState, ISGNGroup> | null = null;

  /**
   * Views detached during this tick; drained at end of _tick after state and layout.
   */
  private pendingCleanup: BaseView<ViewState, ISGNGroup>[] = [];

  /**
   * Constructs a new ViewManager instance.
   */
  constructor() {
    console.info('Created ViewManager');
  }

  /**
   * Marks a view's state as invalid, adding it to the list of dirty views.
   * @param {BaseView<ViewState, ISGNGroup>} view - The view whose state is invalid.
   */
  invalidateViewState(view: BaseView<ViewState, ISGNGroup>) {
    // console.info('invalidateViewState', view.constructor.name);
    if (!this.stateDirtyViewsById[view._hid]) {
      this.dirtyViews.push(view);
      this.stateDirtyViewsById[view._hid] = true;
      this.frameClock?.requestFrame();
    }
  }

  forceInvalidateViewState(view: BaseView<ViewState, ISGNGroup>) {
    view.markStateDirtyForViewManager();
    this.invalidateViewState(view);
  }

  /**
   * Marks a view's layout as invalid, adding it to the list of views with invalidated layouts.
   * @param {BaseView<ViewState, ISGNGroup>} view - The view whose layout is invalid.
   */
  invalidateViewLayout(view: BaseView<ViewState, ISGNGroup>) {
    // console.info('invalidateViewLayout', view.constructor.name);
    //TODO possibly want to check if I am descendent of a view, and if so, repalce that with me.
    if (!this.layoutDirtyViewsById[view._hid]) {
      this.layoutInvalidatedViews.push(view);
      this.layoutDirtyViewsById[view._hid] = view;
      this.frameClock?.requestFrame();
    }
  }

  /**
   * Processes all dirty views and views with invalidated layouts, applying state changes and laying out children as needed.
   */
  _tick(): void {
    if (this.dirtyViews.length > 0) {
      try {
        // console.info('Views are dirty. Applying state changes to views');
        // console.time('applyStateChanges');
        // Re-run until no new dirty views appear. Clearing stateDirtyViewsById per batch lets
        // invalidateViewState during applyStateChanges re-queue the same view; without this,
        // dedupe drops those calls and UI can stay stale (pending state / child mounts).
        let stateApplyPass = 0;
        while (this.dirtyViews.length > 0 && stateApplyPass < 200) {
          stateApplyPass++;
          const batch = this.dirtyViews;
          this.dirtyViews = [];
          this.stateDirtyViewsById = {};
          for (const view of batch) {
            if (!__ROKU__) {
              // A parent can release a queued child while processing the same
              // input. Its state is already cleared until it is pooled again.
              if (this.frameClock && view.viewPhase === ViewPhase.Unmounted) continue;
            }
            try {
              // console.info('applying state changes to', view);
              this.currentView = view;
              view.onWillApplyStateChanges();
              // console.time('applyStateChanges: ' + view.id);
              view.applyStateChanges();
              // console.timeEnd('applyStateChanges: ' + view.id);
            } catch (error) {
              // Handle individual view errors
              console.error('Error applying state changes to view:', error);
            }
          }
        }
        if (this.dirtyViews.length > 0) {
          console.error('ViewManager: state apply pass limit exceeded; clearing dirty queue to avoid infinite loop');
          this.dirtyViews = [];
          this.stateDirtyViewsById = {};
        }
        // console.timeEnd('applyStateChanges');
      } catch (error) {
        console.error('Error in applyStateChanges:', error);
      }
    }

    //Probably want to make performViewManagerLayoutChildren recursive, AND remove any children of a view
    //OR just sort it into parent order.
    if (this.layoutInvalidatedViews.length > 0) {
      try {
        const layoutInvalidatedViewsToProceed = this.layoutInvalidatedViews;
        this.layoutInvalidatedViews = [];
        this.layoutDirtyViewsById = {};
        // console.info('layoutInvalidatedViews BEGIN', this.layoutInvalidatedViews);
        // console.time('layoutInvalidatedViews');
        // PERF: Iterate backwards instead of calling .reverse() which allocates a new array
        for (let i = layoutInvalidatedViewsToProceed.length - 1; i >= 0; i--) {
          const view = layoutInvalidatedViewsToProceed[i];
          if (!__ROKU__) {
            if (this.frameClock && view.viewPhase === ViewPhase.Unmounted) continue;
          }
          try {
            this.currentView = view;
            view.performViewManagerLayoutChildren();
          } catch (error) {
            console.error('Error laying out view:', error);
          }
        }
        // console.timeEnd('layoutInvalidatedViews');
      } catch (error) {
        console.error('Error in layoutInvalidatedViews:', error);
      }
    }

    if (this.pendingCleanup.length > 0) {
      const toCleanup = this.pendingCleanup;
      this.pendingCleanup = [];
      for (const view of toCleanup) {
        try {
          if (view.viewPhase !== ViewPhase.Unmounted && !view.parent) {
            view.release();
          }
        } catch (error) {
          console.error('Error releasing view during deferred cleanup:', error);
        }
      }
    }
  }

  /**
   * Registers a detached view for deferred cleanup at end of this tick.
   */
  registerForCleanup(view: IHosannaView<ViewState>): void {
    this.pendingCleanup.push(view as BaseView<ViewState, ISGNGroup>);
    this.frameClock?.requestFrame();
  }

  /**
   * Registers a control (view) with an error for debugging purposes.
   * @param errorObj - The error object containing debug information.
   * @param view - The view associated with the error. If not provided, uses the current view.
   */
  registerControlWithError(errorObj: IDebugErrorObject, view: BaseView<ViewState, ISGNGroup> | null = null) {
    // TODO: need to add flag to debug-flags.dev.json to disable this for production
    //TODO - roku might print this error later on.
    // hs_native_roku('return invalid'); // roku does not use intervals like this - the loop is run by main thread

    const viewToRegister = view ?? this.currentView;

    if (!viewToRegister) {
      return;
    }

    if (!this.viewsWithErrors.some((v) => v._hid === viewToRegister._hid)) {
      this.viewsWithErrors.push(viewToRegister);
    }

    viewToRegister?.setError?.(errorObj);
    if (!viewToRegister?.setError) {
      console.error('View does not have setError method', viewToRegister);
      throw new Error('View does not have setError method');
    }
  }

  /**
   * Unregisters a control (view) from error tracking.
   * @param view - The view to unregister.
   */
  unregisterControlWithError(view: Pick<BaseView<ViewState>, '_hid' | 'clearErrors'> | null | undefined) {
    if (view) {
      this.viewsWithErrors = this.viewsWithErrors.filter((v) => v._hid !== view._hid);
      view.clearErrors();
    }
  }

  /**
   * Retrieves all views that currently have errors.
   * @returns All views with errors.
   */
  getViewsWithErrors() {
    if (this.viewsWithErrors.length === 0) {
      return [];
    }
    return this.viewsWithErrors;
  }

  /**
   * Clears the list of views with errors.
   */
  clearViewsWithErrors() {
    const views = this.viewsWithErrors;
    this.viewsWithErrors = [];
    for (const view of views) {
      view.clearErrors();
    }
  }
}
