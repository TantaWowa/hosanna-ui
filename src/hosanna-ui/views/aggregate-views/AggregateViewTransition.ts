import { ViewPhase } from './../../lib/renderer-api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { IFocusable, IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { IAggregateView } from "./IAggregateView";
import { TransitionState } from "./TransitionState";
import { IHosannaView, INavController, ViewState } from '../lib/view-api';
import {
  getAggregateViewHibernationPolicyFromSettings,
  isNavControllerUnderTabController,
  shouldApplyTransitionHibernation,
} from './aggregate-transition-hibernation-policy';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseView } from '../lib/BaseView';
import type { NavControllerView } from './NavController';

/**
 * Represents a transition between two navigatable views within an aggregate view.
 */
export class AggregateViewTransition {
  /**
   * The progress of the transition, ranging from 0.0 to 1.0.
   */
  progress: number = 0.0;

  /**
   * The source view from which the transition starts.
   */
  source: IHosannaView<ViewState> | undefined;

  /**
   * The target view to which the transition ends.
   */
  target: IHosannaView<ViewState> | undefined;

  /**
   * The owner aggregate view that manages the transition.
   */
  owner: IAggregateView | undefined;

  /**
   * The current state of the transition.
   */
  state = TransitionState.None;

  removeSourceWhenComplete = true;

  /**
   * Set by NavController before execute: stack depth hint for transition hibernation policy.
   */
  navStackDepthForPolicy?: number;

  /**
   * Set by NavController before execute: navigation direction hint for direction-aware
   * transitions (e.g. SlideTransition). 'forward' for push/replace, 'backward' for
   * pop/reset. Undefined for non-navigation owners (treated as forward).
   */
  navDirection?: 'forward' | 'backward';

  @inject({ eager: true }) protected focusManager!: IFocusManager;

  private shouldNotifyTargetAdded: boolean | undefined;

  /**
   * Initializes a new instance of the AggregateViewTransition class.
   */
  constructor() { }

  /**
   * Executes the transition between the source and target views.
   *
   * @param owner - The owner aggregate view.
   * @param source - The source view.
   * @param target - The target view.
   * @param animated - Whether the transition should be animated. Defaults to true.
   * @param removeSourceWhenComplete - Whether to remove the source view when the transition is complete. Defaults to true.
   */
  execute(owner: IAggregateView & IHosannaView<ViewState>, source?: IHosannaView<ViewState>, target?: IHosannaView<ViewState>, animated: boolean = true, removeSourceWhenComplete: boolean = true) {
    this.owner = owner;
    this.source = source;
    this.target = target;
    this.progress = 0;
    this.removeSourceWhenComplete = removeSourceWhenComplete;
    this.shouldNotifyTargetAdded = target !== undefined && (
      target.viewOwner === undefined || target.viewOwner._hid !== owner._hid
    );
    // this.removeSourceWhenComplete = true;
    this.state = TransitionState.Started;

    // hs:disable-next-line HS-1054
    if (this.source && removeSourceWhenComplete && this.owner!.shouldRemoveFromAggregateView && this.source.parent === this.owner) {
      this.source.onWillRemoveFromAggregateView(this.owner!);
    }
    if (this.target) {
      this.target.onWillAddToAggregateView(owner);
    }
    if (animated) {
      this.begin();
    } else {
      this.transitionWithoutAnimation();
    }
  }

  protected begin() {
    // override me
  }

  protected finish() {
    console.info('(AggregateViewTransition): Finishing transition');
    this.progress = 1;
    this.state = TransitionState.Finished;
    this.owner!.currentView = this.target;

    const shouldNotifyTargetAdded = this.shouldNotifyTargetAdded ??
      (this.target !== undefined && this.target.viewPhase !== ViewPhase.Mounted);
    this.shouldNotifyTargetAdded = undefined;

    const wasInFocusChain: boolean = this.source?.isFocused || this.owner!.isFocused || this.source?.isInFocusChain?.() || this.owner!.isInFocusChain?.();

    const policy = getAggregateViewHibernationPolicyFromSettings();
    const owner = this.owner!;
    const ownerNav = owner as IHosannaView<ViewState> & INavController;
    const navDepth = ownerNav.isNavController === true ? this.navStackDepthForPolicy : undefined;
    const applyTransitionHibernation = shouldApplyTransitionHibernation(policy, {
      navStackDepth: navDepth,
      isUnderTabController: isNavControllerUnderTabController(owner as IHosannaView<ViewState>),
    });

    // Possible optimization is always remove from screen
    if (this.source && this.owner!.shouldRemoveFromAggregateView) {
      this.source.onDisappearFromAggregateView(this.owner!);
      if (applyTransitionHibernation) {
        (this.source as BaseView<ViewState, ISGNGroup>).hibernateView();
      }
      this.source.isPresented = false;
      if (this.removeSourceWhenComplete) {
        this.source.onDidRemoveFromAggregateView(this.owner!);
      }
    }


    //Ensure focus is not on the removed view anymore
    //It can go to the target, and if there is no target, it can go to the owner
    if (this.target) {
      if (shouldNotifyTargetAdded) {
        console.info('(AggregateViewTransition): Target view was newly added to the owner');

        (this.owner as NavControllerView)!.onViewAdded?.(this.target);
      } else {
        console.info('(AggregateViewTransition): Target view is already mounted');
      }

      this.target.onDidAddToAggregateView(this.owner!);
      this.target.isPresented = true;
      if (ownerNav.isNavController === true) {
        if (ownerNav.isFirstAppear(this.target)) {
          this.target.onDidAppearInAggregateView(this.owner!);
        } else {
          this.target.onDidReappearInAggregateView(this.owner!);
        }
      } else {
        this.target.onAppear();
      }
      // Policy only gates source hibernate; always wake target so hibernated/pooled views restore (Mounted → no-op in BaseView.wakeView).
      // Safe null check: target can be undefined at this point (for example, if it was removed from stack in onDidReappearInAggregateView() callback)
      (this.target as BaseView<ViewState, ISGNGroup>)?.wakeView();
      if (wasInFocusChain) {
        // We have more views in viewstack, focus on it.
        this.focusManager.setFocus(this.target);
      }
    } else {
      if (wasInFocusChain) {
        // No target screen (e.g. last dialog popped off a NavController). Do not move focus to an empty
        // NavController — that steals focus from the underlying app. DialogManager (and similar) call
        // _setFocusUnlocked / onLastViewRemoved after the transition and restore the previous focus chain.
        const ownerAsNav = owner as INavController;
        const isEmptyNavStack: boolean =
          ownerAsNav.isNavController === true && ownerAsNav.numberOfViews === 0;
        if (!isEmptyNavStack) {
          this.focusManager.setFocus(this.owner!);
        }
      }
    }

    (this.owner as NavControllerView)!.onTransitionRemoveView(this);
    this.clearReferences();
  }

  /**
   * Clears retained view and owner references after a transition finishes or its owner is released.
   */
  clearReferences(): void {
    this.source = undefined;
    this.target = undefined;
    this.owner = undefined;
    this.shouldNotifyTargetAdded = undefined;
    this.navStackDepthForPolicy = undefined;
    this.navDirection = undefined;
  }

  /**
   * A function to set focus on the target view.
   */
  setFocus(view: IFocusable) {
    if (this.owner?.isFocused || this.owner?.isInFocusChain?.()) {
      this.focusManager.setFocus(view);
    }
  };


  protected transitionWithoutAnimation() {
    console.info('Transition without animation');
    if (this.target) {
      this.owner!.addSubView(this.target);
      this.owner!.addChild(this.target, this.owner);
      this.target.setShowOnScreen(true);
      // Set opacity to 1 to ensure the view is visible (it may have been hidden with opacity: 0)
      this.target.setState({ opacity: 1 });
    }

    if (this.source) {
      if (this.source._hid !== (this.target?._hid)) {
        // console.info('Source and target are different, removing from screen');
        console.info('Source and target are different, removing from screen: BUT THIS IS DISABLED RIGHT NOW');
        if (this.source && this.owner!.shouldRemoveFromAggregateView) {
          this.source.setShowOnScreen(false);
        }
      } else {
        console.info('Source and target are the same, not removing from screen');
      }
    } else {
      console.info('There was no source, not removing from screen');
    }


    this.finish();
  }

}
