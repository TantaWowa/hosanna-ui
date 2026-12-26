// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { BaseAggregateViewViewStruct, BaseAggregateView, BaseAggregateViewState } from '@hs-generated/hosanna-ui/views/aggregate-views/BaseAggregateView-generated-struct';

export { BaseAggregateViewViewStruct, BaseAggregateView };
// export { BaseAggregateViewViewStruct, BaseAggregateView, BaseAggregateViewState };
import { BaseView } from '../lib/BaseView';
import { IHosannaView, NextViewFocus, ViewState, ViewStruct } from '../lib/view-api';
import { state, view } from '../../lib/decorators';

import { AggregateViewTransition } from './AggregateViewTransition';
import { TransitionState } from './TransitionState';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewPhase } from '../../lib/renderer-api';
import { onViewRemovedHandler, onViewAddedHandler, IAggregateView } from './IAggregateView';
import type { INextFocusResolutionEvent, IFocusable } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { FadeTransition } from './FadeTransition';
import { AggregateViewTransitionType, IAggregateViewTransitionParams } from '../../hosanna-api';
import { SimpleTransition } from './SimpleTransition';
import { SlideTransition } from './SlideTransition';

/**
 * The `BaseAggregateView` class extends `BaseView` and implements the `IAggregateView` interface.
 * It manages the visibility and transitions of navigatable views within an aggregate view.
 *
 * @template T - The type parameter for the base view.
 */
@view('BaseAggregateView')
export class BaseAggregateViewView<T extends BaseAggregateViewState> extends BaseView<T, ISGNGroup> implements IAggregateView {
  @state initialView?: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined;
  @state onViewRemoved?: onViewRemovedHandler;
  @state onViewAdded?: onViewAddedHandler;

  isAggregateView = true;

  /**
   * Indicates whether the view should be removed from the aggregate view.
   * @type {boolean}
   */
  shouldRemoveFromAggregateView = true;

  /**
   * Indicates whether auto-focus is enabled for the view.
   * @type {boolean}
   */
  isAutoFocusEnabled = true;

  /**
   * The current navigatable view.
   * @type {IHosannaView<ViewState> | undefined}
   */
  currentView: IHosannaView<ViewState> | undefined = undefined;

  /**
   * Indicates whether the view is managing visibility callbacks.
   * @type {boolean}
   */
  isManagingVisibilityCallbacks: boolean = true;

  /**
   * A temporary transition for the view.
   * @type {AggregateViewTransition | undefined}
   */
  tempTransition: AggregateViewTransition | undefined;

  /**
   * The transition for the view.
   * @type {AggregateViewTransition | undefined}
   */
  private _transition: AggregateViewTransition | undefined;


  /**
   * The default transition effect used for aggregate view changes.
   * Initialized with a {@link FadeTransition} instance.
   *
   * @remarks
   * This transition is applied when no specific transition is provided.
   * This is a default transition (within hosanna-ui framework) used across various aggregate views.
   */
  private defaultTransition: AggregateViewTransition = new FadeTransition();

  /**
   * The key used to retrieve the default transition style for navigation controllers.
   * This is typically used to determine the animation or visual effect applied during view transitions.
   * @private
   * This key is used to look up the transition style in the style registry. If valid, created transition will be used instead of the default one (defaultTransition).
   */
  private defaultTransitionStyleKey = "controls.NavController.transition.default";

  /**
   * Specifies the key used to determine the transition style for the view.
   * This string can be used to select or identify different animation or transition effects
   * when navigating between views or states within the application.
   */
  transitionStyleKey: string = "";

  private _createdTransitionStyleKey: string = "";

  /**
   * The current transition being used for the view.
   * @private
   */
  protected currentTransition: AggregateViewTransition | undefined;

  /**
   * Constructs a new `BaseAggregateView` instance.
   */
  constructor() {
    super();
  }

  protected override clearReleasedReferences(): void {
    this.currentView = undefined;
    this.currentTransition?.clearReferences();
    this._transition?.clearReferences();
    this.tempTransition?.clearReferences();
    this.defaultTransition.clearReferences();
    this.tempTransition = undefined;
    this._transition = undefined;
    this.currentTransition = undefined;
    super.clearReleasedReferences();
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.currentView = undefined;
    this.shouldRemoveFromAggregateView = true;
    this.isAutoFocusEnabled = true;
    this.isManagingVisibilityCallbacks = true;
    this.tempTransition = undefined;
    this._transition = undefined;
    this.currentTransition = undefined;
    this.transitionStyleKey = '';
    this._createdTransitionStyleKey = '';
  }

  get transition(): AggregateViewTransition | undefined {
    if (!this.isTransitionValid()) {
      this._transition = this.buildTransition();
    }
    if (!this._transition) {
      console.warn('No transition available for the aggregate view. Using default transition.');
      this._transition = this.defaultTransition;
    }
    return this._transition;
  }

  set transition(value: AggregateViewTransition | undefined) {
    this._transition = value;
  }

  isTransitionValid(): boolean {
    return this._transition !== undefined && this._createdTransitionStyleKey === this.transitionStyleKey;
  }

  /**
   * Hides the specified navigatable view.
   *
   * @param {IHosannaView<ViewState>} view - The view to hide.
   */
  hideView(view: IHosannaView<ViewState>) {
    if (view) {
      // hs:disable-next-line HS-1054
      if (view === this.currentView) {
        this.currentView = undefined;
      }
      view.onDisappearFromAggregateView(this as IAggregateView);
      view.isPresented = false;
      this.removeChild(view as IHosannaView<ViewState>);
      this.removeSubView(view as IHosannaView<ViewState>);
    }
  }

  /**
   * Transitions to the specified navigatable view.
   *
   * @param {IHosannaView<ViewState>} view - The view to transition to.
   * @param {boolean} [animated=true] - Whether the transition should be animated.
   */
  transitionToView(view: IHosannaView<ViewState> | undefined, animated: boolean = true, removeSourceWhenComplete: boolean = true) {
    console.info('transitioning from ', this.currentView?.id, ' to ', view?.id);
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - view type:', view?.constructor?.name);
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - view id:', view?.id);
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - view visible:', view?.visible);
    this.defineCurrentTransition();
    console.info('[BaseAggregateView] 🔍 DEBUG: transitionToView - currentTransition:', this.currentTransition?.constructor?.name);
    this.currentTransition?.execute(this as IAggregateView & IHosannaView<ViewState>, this.currentView, view, animated, removeSourceWhenComplete);
    console.info('[BaseAggregateView] 🔍 DEBUG: After transition execute, currentView:', this.currentView?.id);
  }

  protected defineCurrentTransition() {
    let transition: AggregateViewTransition | undefined = undefined;
    if (this.tempTransition) {
      console.info('using temp transition');
      transition = this.tempTransition;
      this.tempTransition = undefined;
    } else {
      console.info('trying to get regular transition');
      transition = this.transition;
      // A lifecycle callback can navigate again before finish() releases the cached transition.
      if (transition?.state === TransitionState.Finished && transition.owner) {
        transition = this.buildTransition() ?? new FadeTransition();
      }
      if (!transition) {
        console.error('No transition available for the aggregate view.');
      }
    }
    this.currentTransition = transition;
  }

  /**
   * Called when the view gains focus.
   *
   */
  override onFocus() {
    if (this.currentView) {
      if (!this.transition || this.transition.state !== TransitionState.Started) {
        this.focusManager.setFocus(this.currentView);
      }
    }
  }

  protected inflateViewFromViewStruct(view: IHosannaView<ViewState> | ViewStruct<ViewState>): IHosannaView<ViewState> | ViewStruct<ViewState> {
    if ((view as ViewStruct<ViewState>).__isViewStruct === true) {
      console.info('View is a viewStruct, it needs inflating');
      const struct = view as ViewStruct<ViewState>;
      if (!struct.state.id) {
        console.info('ViewStruct does not have an id, generating one');
        struct.state.id = `${Math.random() * 1000000}`;

      }
      // We use undefined here to avoid view to be added to the aggregate view immediately.
      // This is done in the transition.
      // In the case we would like to add the view immediately, we have to change the related logic in the transition,
      // and, perhaps, add some `additionalInitialState` to the view (in order to set its visibility, opacity, translation etc).
      const viewInstance = this.buildView(struct, undefined) as IHosannaView<ViewState>;
      this.instancePool.release(struct);
      return viewInstance as IHosannaView<ViewState>;
    }
    return view;
  }

  onTransitionRemoveView(transition: AggregateViewTransition) {
    if (transition.source && transition.removeSourceWhenComplete) {
      this.removeSubView(transition.source);
      this.viewManager.registerForCleanup(transition.source);
      this.onViewRemoved?.(transition.source);
    }
  }


  override findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    if (this.currentView) {
      // hs:disable-next-line HS-1054
      if (this.currentView === event.previousView) {
        return super.findNextFocusable(event);
      }
      if (!this.currentView.findNextFocusable) throw new Error('Current view does not implement findNextFocusable');
      return this.currentView.findNextFocusable(event);
    }
    return super.findNextFocusable(event);
  }

  private buildTransition(): AggregateViewTransition | undefined {
    //Next line means that transition is created from the style registry, so we can use it later to check if transition is valid.
    this._createdTransitionStyleKey = this.transitionStyleKey;

    const primaryKey = this.transitionStyleKey;
    const fallbackKey = this.defaultTransitionStyleKey;

    if (primaryKey) {
      const transition = this.tryBuildTransitionByStyleKey(primaryKey);
      if (transition) return transition;
    }

    console.warn('Error creating transition for style key:', primaryKey);
    console.info('Using default style key for transition:', this.defaultTransition);

    return this.tryBuildTransitionByStyleKey(fallbackKey);
  }

  protected tryBuildTransitionByStyleKey(styleKey: string): AggregateViewTransition | undefined {
    const config = this.appConfig.get<IAggregateViewTransitionParams>(styleKey);
    const transition = this.buildTransitionFromParams(config);
    return transition;
  };

  private buildTransitionFromParams(transitionConfig: IAggregateViewTransitionParams | undefined): AggregateViewTransition | undefined {
    const transitionType = transitionConfig?.transitionType;
    if (!transitionType) {
      console.warn('No transition type found in the style registry for key:', this.transitionStyleKey);
      return undefined;
    }
    const transitionOptions = transitionConfig?.transitionOptions;
    switch (transitionType) {
      case AggregateViewTransitionType.Fade:
        return new FadeTransition(transitionOptions);
      case AggregateViewTransitionType.Simple:
        return new SimpleTransition();
      case AggregateViewTransitionType.Slide:
        return new SlideTransition(transitionOptions);
      // Add other transition types here as needed
      default:
        console.warn(`Unsupported transition type: ${transitionType}`);
        return undefined;
    }
  }

  protected isTransitionInProgress(): boolean {
    return this.currentTransition?.state === TransitionState.Started || this.currentTransition?.state === TransitionState.InProgress;
  }

  /**
   * Aggregate views only hibernate the currently visible view — not all children.
   * Hidden views in the stack (NavController) or inactive tabs (TabController)
   * must stay as-is; waking them all at once corrupts the hierarchy.
   */
  override hibernateView(): void {
    this.viewPhase = ViewPhase.Hibernating;
    if (this.renderer) {
      this.storePartialRendererHibernatedState(this.renderer);
      this.releaseRenderer();
    }
    if (this.currentView) {
      (this.currentView as BaseView<ViewState>).hibernateView();
    }
  }

  override wakeView(): void {
    if (this.viewPhase !== ViewPhase.Hibernating) {
      console.debug(`Not waking: View is not hibernating: ${this.id}`);
      return;
    }

    console.debug(`WAKING aggregate: ${this.constructor.name} ${this.id}`);
    this.isWaking = true;
    this.viewPhase = ViewPhase.Mounted;
    this.renderer = this.createRenderer();

    if (this.renderer) {
      this.addRendererToParentViewRenderer(this.parent);
    }

    this.isDirty = true;
    this.viewManager.invalidateViewState(this);

    if (this.currentView) {
      (this.currentView as BaseView<ViewState>).wakeView();
    }
  }
}
