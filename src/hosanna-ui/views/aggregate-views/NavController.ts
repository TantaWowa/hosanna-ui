// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { NavControllerViewStruct, NavController } from '@hs-generated/hosanna-ui/views/aggregate-views/NavController-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { NavControllerState } from '@hs-generated/hosanna-ui/views/aggregate-views/NavController-generated-struct';
export { NavControllerViewStruct, NavController };

import { state, view } from '../../lib/decorators';
import { ViewPhase } from '../../lib/renderer-api';
import type { BaseView } from '../lib/BaseView';
import { IBaseViewPrivate, IHosannaView, INavController, ViewState, ViewStruct } from '../lib/view-api';
import { AggregateViewTransition } from './AggregateViewTransition';
import { BaseAggregateViewView } from './BaseAggregateView';
import { IAggregateView } from './IAggregateView';

export type onLastViewRemovedHandler = (view: IHosannaView<ViewState>) => void;

/**
 * NavControllerView manages a stack of navigatable views and transitions between them.
 *
 * @remarks
 * - Only one view is visible at a time (or two during transitions).
 * - Supports push, pop, reset, and replace operations with optional transitions.
 * - Notifies when the last view is removed.
 *
 * @example
 * NavController({ id: 'dialogNavController' })
 *   .isInitialFocus()
 *   .onViewRemoved((view: IHosannaView<ViewState>) => {
 *     console.info('[DialogManager] Dialog removed', view);
 *     this.focusManager._setFocusUnlocked();
 *     this?.state?.onDialogDismissed?.(view as IDialogView<ViewState>);
 *   })
 *   .onLastViewRemoved(() => {
 *     console.info('[DialogManager] Last dialog removed');
 *     this?.state?.onLastDialogDismissed?.();
 *   })
 *   .onViewAdded((view: IHosannaView<ViewState>) => {
 *     console.info('[DialogManager] Dialog added', view);
 *     this.focusManager._setFocusLocked(this);
 *     this.onDialogPresented?.(view as IDialogView<ViewState>);
 *   })
 */

@view("NavController")
export class NavControllerView extends BaseAggregateViewView<NavControllerState> implements IAggregateView, INavController {
  /**
   * Callback invoked when the last view is removed from the stack.
   */
  @state onLastViewRemoved: onLastViewRemovedHandler = () => { };
  /**
   * Tracks which stack views have already been the visible top at least once in this controller.
   * Keys combine `_hid` and `id` (see `navStackTopSeenKeyForView`); entries are removed when a view leaves
   * the stack so instance-pool reuse with a stable `_hid` still yields `First` on a fresh push.
   */
  private _navScreenTopSeen: Record<string, boolean> = {};

  /**
   * This is a virtual stack, showing you what's in the NavController - however, the navController, only shows one view at a time (or 2 if you are in a transition).
   */
  viewStack: IHosannaView<ViewState>[] = [];

  /**
   * The currently visible view.
   */
  currentView: IHosannaView<ViewState> | undefined = undefined;

  /**
   * Indicates this is a NavController.
   */
  isNavController = true as const;

  /**
   * Consumed by {@link transitionToView} to set {@link AggregateViewTransition.navStackDepthForPolicy}.
   */
  private _pendingNavStackDepthForPolicy: number | undefined;

  /**
   * Consumed by {@link transitionToView} to set {@link AggregateViewTransition.navDirection}.
   * 'forward' for push/replace, 'backward' for pop/reset.
   */
  private _pendingNavDirection: 'forward' | 'backward' | undefined;

  /**
   * Gets the number of views in the stack.
   */
  get numberOfViews(): number {
    return this.viewStack.length;
  }

  protected override clearReleasedReferences(): void {
    this._navScreenTopSeen = {};
    this._pendingNavStackDepthForPolicy = undefined;
    this._pendingNavDirection = undefined;
    super.clearReleasedReferences();
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.viewStack = [];
    this.currentView = undefined;
    this._pendingNavStackDepthForPolicy = undefined;
    this._pendingNavDirection = undefined;
    this._navScreenTopSeen = {};
  }

  override release(): void {
    // Views below the top of the stack are hidden (hideView removes them from
    // subViews), so the base release() recursion cannot reach them. Release them
    // explicitly or they leak as zombies — still subscribed to notifications and
    // still holding TimerService registrations that collide with live instances.
    const currentViewHid = (this.currentView as IBaseViewPrivate | undefined)?._hid;
    for (const stackedView of this.viewStack) {
      if ((stackedView as IBaseViewPrivate)._hid !== currentViewHid) {
        (stackedView as BaseView<ViewState>).release();
      }
    }
    this.viewStack = [];
    super.release();
  }

  /**
   * Hibernates off-screen stacked views below the active top view (skipping any
   * view currently participating in an active transition).
   */
  hibernateOffscreenViews(): number {
    const currentViewHid = (this.currentView as IBaseViewPrivate | undefined)?._hid;
    const transitioning = this.isTransitionInProgress();
    const transitionSourceHid = transitioning
      ? (this.currentTransition?.source as IBaseViewPrivate | undefined)?._hid
      : undefined;
    const transitionTargetHid = transitioning
      ? (this.currentTransition?.target as IBaseViewPrivate | undefined)?._hid
      : undefined;
    let count = 0;

    for (let i = 0; i < this.viewStack.length; i++) {
      const stackedView = this.viewStack[i];
      if (!stackedView) {
        continue;
      }
      const stackedHid = (stackedView as IBaseViewPrivate)._hid;
      if (stackedHid === currentViewHid) {
        continue;
      }
      if (
        transitioning &&
        ((transitionSourceHid !== undefined && stackedHid === transitionSourceHid) ||
          (transitionTargetHid !== undefined && stackedHid === transitionTargetHid))
      ) {
        continue;
      }
      if (stackedView.viewPhase === ViewPhase.Hibernating || stackedView.viewPhase === ViewPhase.Unmounted) {
        continue;
      }
      (stackedView as BaseView<ViewState>).hibernateView();
      count++;
    }
    return count;
  }

  /**
   * Stable key for {@link _navScreenTopSeen}: combines instance id (`_hid`) and logical `id` so pooled instances
   * and duplicate logical ids are not conflated; hibernation does not change these fields.
   */
  private navStackTopSeenKeyForView(view: IHosannaView<ViewState>): string {
    const hid = (view as IBaseViewPrivate)._hid ?? '';
    const id = view.id ?? '';
    return `${hid}::${id}`;
  }

  private clearNavStackTopSeenForView(view: IHosannaView<ViewState> | undefined): void {
    if (!view) {
      return;
    }
    const key = this.navStackTopSeenKeyForView(view);
    delete this._navScreenTopSeen[key];
  }

  isFirstAppear(target: IHosannaView<ViewState>): boolean {
    const key = this.navStackTopSeenKeyForView(target);
    return !this._navScreenTopSeen[key];
  }

  updateNavStackTopSeenForView(view: IHosannaView<ViewState> | undefined): void {
    if (!view) {
      return;
    }
    const key = this.navStackTopSeenKeyForView(view);
    const isFirst = !this._navScreenTopSeen[key];
    if (isFirst) {
      this._navScreenTopSeen[key] = true;
    }
  }

  override transitionToView(
    view: IHosannaView<ViewState> | undefined,
    animated: boolean = true,
    removeSourceWhenComplete: boolean = true,
  ) {
    const depth = this._pendingNavStackDepthForPolicy;
    this._pendingNavStackDepthForPolicy = undefined;
    const navDirection = this._pendingNavDirection;
    this._pendingNavDirection = undefined;
    console.info('transitioning from ', this.currentView?.id, ' to ', view?.id);
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - view type:', view?.constructor?.name);
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - view id:', view?.id);
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - view visible:', view?.visible);
    this.defineCurrentTransition();
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - currentTransition:', this.currentTransition?.constructor?.name);
    if (this.currentTransition) {
      this.currentTransition.navStackDepthForPolicy = depth;
      this.currentTransition.navDirection = navDirection;
    }
    this.currentTransition?.execute(this as IAggregateView & IHosannaView<ViewState>, this.currentView, view, animated, removeSourceWhenComplete);
    console.info('[BaseAggregateView] 🔍 DEBUG: After transition execute, currentView:', this.currentView?.id);
  }

  /**
  * Pushes a new view onto the stack.
  * @param view - The view to be pushed onto the stack.
  * @param animated - Whether the transition should be animated.
  * @param transition - The transition to be used for the view.
  */
  push(view: IHosannaView<ViewState> | ViewStruct<ViewState>, animated: boolean = true, transitionStyleKey: string | undefined = undefined): void {
    console.info("push");
    if (!view) {
      console.warn("push invalid view passed in : ignoring");
      return;
    }

    if (this.isTransitionInProgress()) {
      console.warn("Transition is already in progress: ignoring push");
      return;
    }

    if (transitionStyleKey) {
      this.tempTransition = this.tryBuildTransitionByStyleKey(transitionStyleKey);
    }

    view = this.inflateViewFromViewStruct(view) as IHosannaView<ViewState>;
    console.info("pushing ", view.id);
    console.debug('[NavController] 🔍 DEBUG: Inflated view type:', view.constructor.name);
    console.debug('[NavController] 🔍 DEBUG: Inflated view id:', view?.id);
    console.debug('[NavController] 🔍 DEBUG: Inflated view visible:', view?.visible);
    this.viewStack.push(view);
    this._pendingNavStackDepthForPolicy = this.viewStack.length;
    this._pendingNavDirection = 'forward';
    this.transitionToView(view, animated, false);
  }

  /**
  * Resets the stack to a new state.
  * @param newFirstScreen - The new first screen to be pushed onto the stack.
  * @param endIndex - The index of the last screen to pop - by default it will clear all screens (0).
  * @param animated - Whether the transition should be animated.
  * @param transition - The transition to be used for the view.
  * @returns `true` if the reset ran; `false` if the operation was skipped (e.g. a transition is already in progress).
  */
  reset(endIndex: number = 0, newFirstScreen: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined = undefined, animated: boolean = false, transitionStyleKey: string | undefined = undefined): boolean {
    console.info("reset ", this.viewStack.length);

    if (this.isTransitionInProgress()) {
      console.warn("Transition is already in progress: ignoring reset");
      return false;
    }

    if (endIndex < -1) {
      endIndex = -1;
    }

    if (transitionStyleKey) {
      this.tempTransition = this.tryBuildTransitionByStyleKey(transitionStyleKey);
    }


    console.info("endIndex is", endIndex);
    let index = this.viewStack.length - 1;
    let didPop = false;
    while (index >= endIndex) {
      console.info("resetting index ", index);
      const view = this.viewStack.pop();
      if (view) {
        this.clearNavStackTopSeenForView(view);
        view.onWillRemoveFromAggregateView(this);
        this.hideView(view);
        view.onDidRemoveFromAggregateView(this);
        this.viewManager?.registerForCleanup(view);
        didPop = true;
      } else {
        console.info("reset found invalid child");
      }
      index--;
    }

    if (newFirstScreen) {
      newFirstScreen = this.inflateViewFromViewStruct(newFirstScreen) as IHosannaView<ViewState>;
      console.info("new first screen ", newFirstScreen.id);
      this.push(newFirstScreen, animated);
    } else if (didPop && this.viewStack.length > 0) {
      console.info("there were views left on the stack after resetting ");
      this._pendingNavStackDepthForPolicy = this.viewStack.length;
      this._pendingNavDirection = 'backward';
      this.transitionToView(this.viewStack[this.viewStack.length - 1], animated);
    }
    return true;
  }

  /**
  * Pops the current view off the stack.
  * @param animated - Whether the transition should be animated.
  * @param transition - The transition to be used for the view.
  * @returns The view that was popped off the stack.
  */
  pop(animated: boolean = true, transitionStyleKey: string | undefined = undefined): IHosannaView<ViewState> | undefined {
    console.info("pop", this.viewStack.length);

    if (this.isTransitionInProgress()) {
      console.warn("Transition is already in progress: ignoring pop");
      return;
    }

    const previousView = this.currentView;

    if (transitionStyleKey) {
      this.tempTransition = this.tryBuildTransitionByStyleKey(transitionStyleKey);
    }

    let nextView: IHosannaView<ViewState> | undefined = undefined;

    if (previousView) {
      this.viewStack.pop();
      this.clearNavStackTopSeenForView(previousView);
      nextView = this.viewStack[this.viewStack.length - 1];
    }

    this._pendingNavStackDepthForPolicy = previousView ? this.viewStack.length + 1 : undefined;
    this._pendingNavDirection = 'backward';
    this.transitionToView(nextView, animated, true);
    return previousView;
  }

  /**
   * Replaces the current view with a new view.
   * @param newView - The new view to replace the current view.
   * @param animated - Whether the transition should be animated.
   * @param transition - The transition to be used for the view.
   * @returns The view that was replaced.
   */
  replace(newView: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined = undefined, animated: boolean = false, transitionStyleKey: string | undefined = undefined): IHosannaView<ViewState> | undefined {
    console.info("replace ", this.viewStack.length);

    if (this.isTransitionInProgress()) {
      console.warn("Transition is already in progress: ignoring replace");
      return;
    }

    const previousView = this.currentView;

    if (transitionStyleKey) {
      this.tempTransition = this.tryBuildTransitionByStyleKey(transitionStyleKey);
    }

    if (previousView) {
      this.viewStack.pop();
      this.clearNavStackTopSeenForView(previousView);
    }

    if (newView) {
      newView = this.inflateViewFromViewStruct(newView) as IHosannaView<ViewState>;
      console.info("replacing with ", newView.id);
      this.viewStack.push(newView);
    } else {
      console.warn("replace invalid view passed in : ignoring");
    }

    if (newView) {
      this._pendingNavStackDepthForPolicy = this.viewStack.length;
      this._pendingNavDirection = 'forward';
      this.transitionToView(newView as IHosannaView<ViewState>, animated);
    }

    return previousView;
  }

  /**
   * Called when the NavController is mounted.
   * @param mountTarget - The parent view to mount into.
   * @param childIndex - The index at which to mount.
   */
  override onMount(mountTarget: IHosannaView<ViewState>, childIndex: -1): void {
    super.onMount(mountTarget);
    if (this.pendingState.initialView) {
      this.push(this.pendingState.initialView, false);
    }
  }

  /**
   * Called when a transition removes a view.
   * @param transition - The transition that removed the view.
   */
  override onTransitionRemoveView(transition: AggregateViewTransition) {
    super.onTransitionRemoveView(transition);
    // Push: `removeSourceWhenComplete` is false — the covered view still belongs to the stack; mark it so a
    // later pop back is treated as reappear. Pop/replace: true — `clearNavStackTopSeenForView` already ran
    // for the removed top; do not re-mark the same source or pool reuse would lose first-appear.
    if (transition.removeSourceWhenComplete === false) {
      // Keep the covered screen on the stack, outside the renderer that can be pooled on suspend.
      if (transition.source && this.shouldRemoveFromAggregateView && transition.source._hid !== transition.target?._hid) {
        this.removeChild(transition.source);
      }
      this.updateNavStackTopSeenForView(transition.source);
    }
    // Only the pop with no target emptied the stack. Its caller may still be finishing.
    if (!transition.target && this.viewStack.length === 0 && this.onLastViewRemoved && transition.source) {
      this.onLastViewRemoved(transition.source);
      this.currentView = undefined;
    }
  }

  override onAppear(): void {
    super.onAppear();
    if (this.currentView) {
      this.currentView.isPresented = true;
      this.currentView.onAppear();
    }
  }

  override onDisappear(): void {
    super.onDisappear();
    if (this.currentView) {
      this.currentView.onDisappear();
      this.currentView.isPresented = false;
    }
  }
}
