import { IHosannaView, ViewState } from '../lib/view-api';
import { AggregateViewTransition } from './AggregateViewTransition';

export type onViewRemovedHandler = (view: IHosannaView<ViewState>) => void;
export type onViewAddedHandler = (view: IHosannaView<ViewState>) => void;

/**
 * Interface representing an aggregate view.
 */
export interface IAggregateView extends IHosannaView<ViewState> {
  onViewRemoved?: onViewRemovedHandler;
  onViewAdded?: onViewAddedHandler;

  onTransitionRemoveView(transition: AggregateViewTransition): void;
  /**
   * Indicates whether the view is visible.
   */
  visible: boolean;

  /**
   * Indicates whether the view should be removed from the aggregate view.
   */
  shouldRemoveFromAggregateView: boolean;

  /**
   * Indicates whether auto-focus is enabled for the view.
   */
  isAutoFocusEnabled: boolean;

  /**
   * Indicates whether the view is currently focused.
   */
  isFocused: boolean;

  /**
   * The current view being navigated.
   */
  currentView?: IHosannaView<ViewState>;

  /**
   * Indicates whether the view is managing visibility callbacks.
   */
  isManagingVisibilityCallbacks: boolean;

  /**
   * Temporary transition state for the aggregate view.
   */
  tempTransition: AggregateViewTransition | undefined;

  /**
   * Transition state for the aggregate view.
   */
  get transition(): AggregateViewTransition | undefined;

  /**
   * Transition style key for the aggregate view.
   */
  transitionStyleKey?: string;

  /**
   * Hides the specified view.
   * @param view - The view to hide.
   */
  hideView(view: IHosannaView<ViewState>): void;

  /**
   * Transitions to the specified view.
   * @param view - The view to transition to.
   * @param animated - Whether the transition should be animated.
   */
  transitionToView(view: IHosannaView<ViewState> | undefined, animated?: boolean, removeSourceWhenComplete?: boolean): void;
}