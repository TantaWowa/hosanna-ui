/* eslint-disable @typescript-eslint/no-unsafe-function-type */
import type { IFocusable, IFocusManager, INextFocusResolutionEvent, HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Direction, HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { IIdentifiable, I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNNode, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsObservable, IAudioGuideItem, IInstancePool, ViewStatus } from '../../hosanna-api';
import type { HsViewModel } from '../../hosanna-api';
import { BaseApp } from '../../lib/BaseApp';
import { layoutState, reuseClosures, state } from '../../lib/decorators';
import {
  abortViewRenderArena,
  beginViewRenderArena,
  commitViewRenderArena,
  isArenaManagedClosure,
  markClosurePoolOwned,
  releaseViewClosures,
} from '../../lib/closure-arena';
import { INativeRenderer, ViewPhase } from '../../lib/renderer-api';
import { ViewBuilder } from './ViewBuilder';
import { HosannaViewAnimator } from '../../lib/animation';
import type { AnimationFieldBinding, AnimationOptions, AnimationSpec } from '../../lib/animation';

import { INodePool } from '../../lib/NodePool';
import { AsyncCommand, AsyncCommandEventCallback, JsonData } from '../../async/AsyncApi';

/**
 * THIS FILE IS LOCKED. CONSULT THE FRAMEWORK MAINTAINER BEFORE EDITING.
 */
import {
  ViewState,
  ViewStruct,
  IHosannaView,
  getUniqueViewId,
  NextViewFocus,
  ChildFocusTarget,
  ViewStaticType,
  FocusChildChangeEvent,
  INavController,
  INavigationPresentationOptions,
  IScreenPresentationOptions,
  IScreenDismissOptions,
  ViewDataEvent,
  AUTO_ID_PREFIX,
} from './view-api';
import { GroupFocusEntryStrategy } from '../groups/GroupFocusEntryStrategy';

import { IViewManager } from '../../lib/IViewManager';
import { IStatefulStyle, IStyleDictionary, IStyle, IAppConfig } from './AppConfig';
import { IDebugErrorFieldMap, DebugErrorFieldOwner, IDebugErrorObject, DebugErrorType, createErrorWithStack } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { IAggregateView } from '../aggregate-views/IAggregateView';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { HsSelection, ISelectionOptions } from '../../selection/Selection';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { ISelectionManager } from '../../selection/ISelectionManager';
import { INotificationClient, toggleNotificationSubscription } from '../../lib/notification-api';
import { HsAction } from '../../action/Action';
import { IActionManager, IActionOptions, BaseActionType } from '../../action/action-api';
import { arraysEqual, deepEqual, getLayoutChildren } from './utils';
import { HosannaOrientationChangeEvent } from '../../lib/orientation/orientation-api';
import type {
  DragController,
  DragEndHandler,
  DragEvent,
  DragStartHandler,
  DragUpdateHandler,
} from '../../lib/input/DragController';
import type { ToastHandle, ToastOptions } from '../toasts/ToastManager';


/**
 *
 * @template T - The type of the view state, which extends `ViewState`.
 *
 * @implements {IFocusable}
 * @implements {ILayoutable}
 * @implements {IHosannaView}
 *
 * @property {ISGNNode | undefined} renderer - The renderer associated with this view.
 * @property {T} state - The current state of the view.
 * @property {Partial<T>} pendingState - The state changes that are pending to be applied.
 * @property {boolean} isDirty - Indicates whether the view is dirty and needs to be updated.
 * @property {IHosannaView<ViewState> | undefined} parent - The parent view in the view tree.
 * @property {IHosannaView<ViewState>[]} children - The child views in the view tree.
 * @property {ViewPhase} viewPhase - The current phase of the view.
 * @property {Record<string, boolean>} dirtyFields - The set of fields that are marked as dirty.
 * @property {IHosannaView<ViewState>[]} subViews - The sub-views for on-screen rendering.
 * @property {IHosannaView<ViewState> | undefined} viewOwner - The virtual parent view for on-screen rendering.
 * @property {Record<string, Function>} eventHandlers - The event handlers associated with this view.
 * @property {number} calculatedX - The calculated X position of the view.
 * @property {number} calculatedY - The calculated Y position of the view.
 * @property {number} calculatedWidth - The calculated width of the view.
 * @property {number} calculatedHeight - The calculated height of the view.
 * @property {string} id - The unique identifier of the view.
 * @property {number} opacity - The opacity of the view.
 * @property {number} clippingRect - The clipping rectangle of the view.
 * @property {number} width - The width of the view.
 * @property {number} height - The height of the view.
 * @property {boolean} visible - Indicates whether the view is visible.
 * @property {boolean} includeInLayout - Indicates whether the view should be included in the layout.
 * @property {[number, number]} translation - The translation of the view.
 * @property {ViewManager} viewManager - The view manager for managing views.
 * @property {ViewBuilder} viewBuilder - The view builder for building views.
 * @property {IFocusManager} focusManager - The focus manager for managing focus.
 * @property {boolean} canReceiveNativeFocus - Indicates whether the view can receive native focus.
 * @property {boolean} isFocused - Indicates whether the view is currently focused.
 * @property {boolean} isLayoutDirty - Indicates whether the layout of the view is dirty.
 *
 * @method setField - Sets a field in the view state and marks it as dirty.
 * @method setLayoutField - Sets a layout field in the view state and marks it as dirty.
 * @method getField - Gets the value of a field from the view state.
 * @method applyStateChanges - Applies the pending state changes to the view.
 * @method layoutAt - Lays out the view at the specified position and size.
 * @method layoutChildren - Lays out the child views.
 * @method inflateViewStructs - Inflates the view structures.
 * @method updateChildren - Updates the child views based on the next view structures.
 * @method getFlattenedStructs - Flattens the view structures.
 * @method shouldUpdate - Determines whether the view should update based on the next view structure.
 * @method reconcileChildren - Reconciles the child views based on the next view structures.
 * @method addChild - Adds a child view.
 * @method addChildren - Adds multiple child views.
 * @method removeChild - Removes a child view.
 * @method getViews - Gets the view structures for the view.
 * @method getRenderer - Gets the renderer for the view.
 * @method addSubView - Adds a sub-view.
 * @method removeSubView - Removes a sub-view.
 * @method onMount - Called when the view is mounted.
 * @method onUnmount - Called when the view is unmounted.
 * @method render - Renders the view with the specified changes.
 * @method recycle - Recycles the view with the initial state.
 * @method release - Releases the view and its resources.
 * @method setState - Sets the entire state of the view.
 * @method invalidateLayout - Invalidates the layout of the view.
 * @method makeDirty - Marks a field as dirty and invalidates the view state.
 * @method reserveRenderer - Reserves a renderer for the view.
 * @method releaseRenderer - Releases this view's primary renderer (this.renderer) to the node pool.
 * @method releasePooledNode - Releases an extra pooled node (not this.renderer) obtained via reserveRenderer.
 * @method pop - Pops the view.
 * @method onFocus - Called when the view receives focus.
 * @method onBlur - Called when the view loses focus.
 * @method findNextFocusable - indentifies if any control, in the given direction can receive focus
 * @method onInputEvent - Handles a key event.
 */

const layoutFields: Record<string, boolean> = {
  x: true,
  y: true,
  width: true,
  height: true,
  visible: true,
  includeInLayout: true,
  translation: true,
  opacity: true,
  clippingRect: true,
  scale: true,
  rotation: true,
  scaleRotateCenter: true,
};

/**
 * The `BaseView` class is a generic class that represents a base view in the Hosanna UI framework.
 * It provides a foundation for creating custom views by managing state, layout, and rendering.
 *
 * It implements several interfaces including `IFocusable`, `ILayoutable`, `IHosannaView`
 *
 * This class manages the state and layout of a view, handles focus and key events, and supports rendering
 * and updating the view. It maintains parent-child relationships for both the view tree and on-screen rendering.
 * The class also provides methods for setting and applying state changes, laying out children, inflating view structures,
 * and reconciling children based on the next view structures.
 *
 * The `BaseView` class uses decorators for dependency injection and state management, and it interacts with
 * the `ViewManager` and `ViewBuilder` for managing and building views. It also supports debug information retrieval
 * and navigation support.
 */
export class BaseView<T extends ViewState, R extends ISGNGroup = ISGNGroup> implements IHosannaView<T>, IIdentifiable, DragController {
  _cacheKey = '';

  // private nodePool: INodePool = new NodePool();
  nodePool!: INodePool;
  appConfig!: IAppConfig;
  protected viewManager!: IViewManager;
  protected viewBuilder!: ViewBuilder;
  protected focusManager!: IFocusManager;
  instancePool!: IInstancePool;

  private _renderer: R | undefined;
  protected state: T = {} as T;
  protected defaultStateValues: T = {} as T;
  protected pendingState: Partial<T> = {};

  //Not Used yet: but will be
  //DefaultValues are generated by the transpiler, and added to the state to reset the component on reuse
  defaultValues: Partial<T> = {};

  //This is used to determine if the state is valid for memoization - this is presently an internal field
  __isMemoizedStateValid = false;

  protected isDirty = false;
  protected canReceiveNativeFocus = false;
  nextViewId = 0;

  /** Tracks structs released this inflate batch to prevent double-release when same struct appears twice (e.g. pool corruption). Uses Record for efficiency (avoids Set allocation, faster lookups on Roku). */
  private releasedStructsThisBatch: Record<string, boolean> | undefined = undefined;

  protected defaultStyleKey?: string;
  protected activeStyleKey?: string;
  protected activeStyle?: IStatefulStyle;
  protected activeStyleDictionary?: IStyleDictionary;
  protected activeViewStatus?: ViewStatus = ViewStatus.Normal;
  protected observableObjects?: Record<string, HsObservable>;
  protected decoratedObservables?: Record<string, string[]>;

  /**
   * The screen's view model: behaviour that lives outside the view.
   * A plain property, so `this.viewModel` is an ordinary read. See `createViewModel`.
   */
  viewModel?: HsViewModel;
  // A model this view created is disposed when the view unmounts. A model
  // passed in through view state belongs to the caller and is only suspended.
  private disposesViewModelOnUnmount = true;
  private hasStartedViewModel = false;
  private isViewModelSuspended = false;
  private hasReleasedViewModel = false;
  private boundViewModelHid = '';
  private isApplyingViewModelFocus = false;
  private lastReportedViewModelFocusId = '';
  private pendingViewModelFocus = '';

  //these parent child relationships refer to the view tree
  parent?: IHosannaView<ViewState> = undefined;

  /**
   * These are the children that were created in getViews, in a flat
   * strcuture - it contains EVERYTHING that we declared.
   */
  subViews: BaseView<ViewState, ISGNGroup>[] = [];

  /**
   * If true, this view has been presented in an AggregateViewController
   */
  isPresented = false;

  private _viewPhase: ViewPhase = ViewPhase.Initial;
  protected dirtyFields: Record<string, boolean> = {};

  /**
   * These are the children that are rendered on screen
   * in the tree structure of the view
   */
  children: BaseView<ViewState, ISGNGroup>[] = [];

  //View dictionaries
  protected childrenById: Record<string, BaseView<ViewState, ISGNGroup>> = {};
  protected subViewsById: Record<string, BaseView<ViewState, ISGNGroup>> = {};

  focusedChildId?: string;

  /**
   * The IHosannaView subclass that created us in getViews
   */
  viewOwner!: IHosannaView<ViewState>;

  eventHandlers: Record<string, Function> = {};

  private activeDragEvent?: DragEvent;
  private activeDragUpdateHandler?: DragUpdateHandler;
  private activeDragEndHandler?: DragEndHandler;

  //ILayoutale
  calculatedX = 0;
  calculatedY = 0;
  calculatedWidth = 0;
  calculatedHeight = 0;

  protected _rendereredTranslationValue: [number, number] = [0, 0];

  get _rendereredTranslation(): [number, number] {
    const transition = this.activeAnimation;
    if (transition && transition.ownsField(this as unknown as BaseView<ViewState>, 'translation')) {
      const renderer = this.renderer;
      if (renderer) return renderer.translation as [number, number];
    }
    return this._rendereredTranslationValue;
  }

  set _rendereredTranslation(value: [number, number]) {
    this._rendereredTranslationValue = value;
  }

  /**
   * Indicdates whether the view is a focus group
   * which means it can have a focused child
   * Otherwise it will be focused itself
   */
  compositeView = true;

  @state isSkeleton = false;

  @state id = '';
  @state viewStatus = ViewStatus.Normal;
  @state customData?: unknown;

  /*
  * Audio Guide Item for this view, used to provide audio feedback
  * when the view is focused or interacted with.
  */
  @state audioGuideItem?: IAudioGuideItem | string | undefined;

  /** This hint can be used in conjunction with the audio guide item */
  @state audioGuideHint?: string | undefined = '';

  //NOTE: if focusId is stateful, it causes issues.
  focusId = '';
  staticType = ViewStaticType.None;

  @layoutState opacity = 1.0;

  @layoutState clippingRect = [0, 0, 0, 0];

  @layoutState scale = [1, 1];

  @layoutState rotation = 0;

  @layoutState scaleRotateCenter = [0, 0];


  @layoutState width = 0;

  @layoutState height = 0;

  @layoutState visible = true;

  @layoutState includeInLayout = true;

  @layoutState canReceiveFocus = true;

  @layoutState translation = [0, 0];

  /**
   * Automatic keyboard avoidance opt-out. When a software keyboard appears, the framework
   * translates the visible screen to keep the editing input in view; set 'none' on the
   * screen or the input to disable. Plain field (not reactive) — checked at keyboard-show time.
   */
  keyboardAvoidance: 'auto' | 'none' = 'auto';

  @state scrollablePositionX: number | undefined = undefined; //relative to ScrollContainer viewport, undefined means no scroll

  @state scrollablePositionY: number | undefined = undefined; //relative to ScrollContainer viewport, undefined means no scroll

  //Note if isFocused is state, then it breaks everything due to clyclic view invalidation
  isFocused = false;

  isLayoutDirty = false;
  _hid: string; // Used internally by hosanna
  activeStyleViewStatus: ViewStatus = ViewStatus.Normal;
  protected isFocusPending = false;
  initialFocusId = '';
  _isInFocusChain = false;

  /**
   * True while {@link reconcileChildren} is swapping this view's children. Focus
   * recovery for a removed focused child is deferred until the swap completes —
   * restoring mid-reconcile cannot resolve {@link getInitialFocusId} because the
   * replacement views are not mounted yet.
   */
  private isReconcilingChildren = false;

  /** Set when a focused child was removed mid-reconcile; consumed at reconcile end. */
  private pendingFocusRecoveryAfterReconcile = false;
  subViewsChanged = false;
  childrenChanged = false;
  isWaking = false;
  partialRendererHibernatedState: Partial<T> = {};

  /** If present, an animation currently targeting this view (or its subviews). */
  activeAnimation?: HosannaViewAnimator;


  get viewPhase(): ViewPhase {
    return this._viewPhase;
  }

  set viewPhase(phase: ViewPhase) {
    if (this._viewPhase !== phase) {
      this._viewPhase = phase;
      this.onViewPhaseChange(phase);
      if (this.isFocused && this.isFocusPending && phase === ViewPhase.Mounted) {
        this.onFocus();
      }
    }
  }

  protected onViewPhaseChange(phase: ViewPhase): void {
    // Override this method to handle view phase changes
  }

  protected errors: IDebugErrorObject[] = [];

  get renderer(): R | undefined {
    return this._renderer;
  }

  set renderer(value: R | undefined) {
    this.activeAnimation?.releaseView(this as unknown as BaseView<ViewState>);
    if (this._renderer) {
      // hs:exclude-from-platform roku - web only
      this._renderer.boundView = undefined;

      // hs:exclude-from-platform roku - web only
      this._renderer.unmount();
    }
    this._renderer = value;

    //web only
    if (value) {
      value.translation = [0, 0];
      hs_native_roku('return invalid');
      value.boundView = this;
      //web only
      if (!value.div) {
        value.mount();
      }
    }
  }

  constructor() {
    // hs:exclude-from-platform roku
    this._hid = `${getUniqueViewId()}`;
    if (!this.shouldDeferViewInitialization()) {
      this.assignBaseIOCServices();
      this.initializeViewNotifications();
    }
  }

  /** The app overrides this while it creates the container used by all views. */
  protected shouldDeferViewInitialization(): boolean {
    return false;
  }

  /** Resolve view services after the app has created its IoC container. */
  protected assignBaseIOCServices(): void {
    this.nodePool = AppUtils.resolve('nodePool');
    this.appConfig = AppUtils.resolve('appConfig');
    this.viewManager = AppUtils.resolve('viewManager');
    this.viewBuilder = AppUtils.resolve('viewBuilder');
    this.focusManager = AppUtils.resolve('focusManager');
    this.instancePool = AppUtils.resolve('instancePool');
  }

  /** The app defers notification subscriptions until its services are ready. */
  protected initializeViewNotifications(): void {
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, true);
    }
  }

  protected gatherConstructorFields(state: Partial<T>) {
    //for now only works with decorated observables, as we don't track state field names for other defaults
    //TODO - we should actually have a way to get the field name of all fields, so that we can get them
    //from the constructor
    if (this.decoratedObservables) {

      for (const field in this.decoratedObservables) {
        if (!(state as JsonData)[field]) {
          (state as JsonData)[field] = (this as JsonData)[field];
        }
      }
    }
  }

  setField<K extends keyof T>(field: K, value: T[K]): void {
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //FIXME
    //NEED A WAY TO DO THIS ON ROKU WITHOUT CRASHING

    // hs:exclude-from-platform roku
    const isDirty = this.state[field] !== value;

    //FIXME - on roku we don't have a good way to compare types right now
    // hs_native_roku('isDirty = true');
    hs_native_roku('isDirty = not hs_equal(m.state[field], value)');
    if (isDirty) {
      (this.pendingState as JsonData)[field as string] = value;
      this.makeDirty(field as string);
    } else if (this.pendingState.hasOwnProperty(field as string)) {
      // Returning to committed state must replace an earlier queued value.
      (this.pendingState as JsonData)[field as string] = value;
    }
    if (field as string === 'translation') {
      this._rendereredTranslation = value as [number, number];
    }
  }

  unobserveObservableObjects() {
    if (this.observableObjects) {
      for (const key of Object.keys(this.observableObjects)) {
        const observableObject = this.observableObjects[key];
        observableObject.removeObservers(this);
      }
      this.observableObjects = {};
    }
  }

  protected registerObservableField(field: string, fieldFilters?: string[]): void {
    if (!this.decoratedObservables) {
      this.decoratedObservables = {};
    }

    this.decoratedObservables[field] = fieldFilters ?? ['__internalState'];
  }

  protected updateObservable(observedFieldName: string, value?: HsObservable): HsObservable | undefined {
    if (!this.observableObjects) {
      this.observableObjects = {};
    }
    if (!this.decoratedObservables) {
      this.decoratedObservables = {};
    }
    this.observableObjects?.[observedFieldName]?.removeObservers?.(this);

    if (value) {
      const fields = this.decoratedObservables[observedFieldName];
      //could potentially leak obsevers here!
      if (fields) {
        for (const subField of fields) {
          value.addObserver(subField, this, markClosurePoolOwned((f) => {
            const fieldName = observedFieldName;
            if (this.onObservableFieldUpdated(fieldName, f)) {
              this.makeDirty(fieldName);
            }
          }));
        }
      } else {
        value.addObserver('__internalState', this, markClosurePoolOwned((f) => {
          const fieldName = observedFieldName;
          if (this.onObservableFieldUpdated(f)) {
            this.makeDirty(fieldName);
          }
        }));
      }
      this.observableObjects[observedFieldName] = value;
    } else {
      delete this.observableObjects[observedFieldName as string];
    }
    return value;
  }

  /**
   * Called when an observable field is updated. - so views can choose to react
   * to field changes, before the UI is updated.
   * This does not prevent the field being marked as dirty, and the view being updated.
   *
   * @param observableFieldName - The field that was updated.
   * @param field  - The field that was updated in the observable object, if applicable.
   * @return {boolean} - Returns true if this observable change, should result in a re-render
   */
  protected onObservableFieldUpdated(observableFieldName: string, field?: string): boolean {
    return true;
  }

  setLayoutField<K extends keyof T>(field: K, value: T[K]): void {
    this.setField(field, value);
    this.invalidateLayout();
  }

  //DO NOT CHANGE THIS FUNCTION. EVER
  getField<K extends keyof T>(field: K) {
    //This might not be the right way to do this
    const fieldName = field as string;
    // Roku: hasOwnProperty transpiles to AA doesExist(). Do not replace with Object.keys().
    if (this?.pendingState?.hasOwnProperty?.(fieldName)) {
      return (this.pendingState as JsonData)[fieldName];
    } else if (this?.state?.hasOwnProperty?.(fieldName)) {
      return (this.state as JsonData)[fieldName];
    } else {
      // console.debug(`State did not contain field ${field as string} on view ${this.constructor.name}`);
      //in this case, the default value will be present on the view as a field

      if (this.hasOwnProperty(fieldName)) {
        // console.debug('using default property value for ', field);
        return (this as JsonData)[fieldName];
      } else {
        console.warn(`Accessed field that does not exist on view ${this.constructor.name}, ${fieldName}`);
        return undefined;
      }
    }
  }

  applyInitialState(state: Partial<T>): void {
    this.gatherConstructorFields(state);
    this.resolveStyle(state);

    //FIXME:
    //work out which fields are @observable (by cross referencing against my fields)
    //and then add them to observableFields
    //THIS WILL BE FOR JS RUNTIMES ONLY - BRS TRANSPILER WILL DEAL WITH THIS
    // this.observableObjects = ... work them out {}; OR GET THEM FROM THE @view annotation
    // Merge resolved style with the initial state
    const mergedState = { ...this.activeStyleDictionary, ...state };
    // const mergedState = state;
    // this.state = mergedState as T;
    this.setState(mergedState as unknown as T);
    // this.setState(state);
  }

  /*******************************************************************
   * Style Support
   *******************************************************************/

  protected translate(key: string): string {
    if (!key.includes('{{') || !key.includes('}}')) {
      return key;
    }

    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'text,title',
      [DebugErrorFieldOwner.SG]: 'text',
    };

    try {
      // Quick inline slicing without regex
      const inner = key.slice(2, -2); // removes {{
      const pipeIndex = inner.indexOf('|');
      const rawKey = pipeIndex !== -1 ? inner.slice(0, pipeIndex) : inner;
      const argsRaw = pipeIndex !== -1 ? inner.slice(pipeIndex + 1) : '';
      const args = argsRaw.length > 0 ? argsRaw.split('|') : [];

      const translation = this.appConfig.translate(rawKey);

      if (translation === undefined || translation === null) {
        this.registerControlWithKnownError(`Translation for '${rawKey}' not found!`, errorField);
        return key;
      }

      let result = translation;
      for (let i = 0; i < args.length; i++) {
        result = result.replace('${' + (i + 1).toString() + '}', args[i]);
      }

      this.clearErrorByErrorField(errorField);
      return result;
    } catch {
      this.registerControlWithErrorMessage('Unknown error in translate method!', errorField);
      return key;
    }
  }


  protected resolveActiveStyleDictionary(state: Record<string, unknown>): void {
    let style: IStatefulStyle;
    if (state.styleKey) {
      style = this.getStyle(state.styleKey as string) as IStatefulStyle;
    } else {
      style = state.style as IStatefulStyle;
    }
    this.activeStyle = style;
    this.activeStyleDictionary = undefined;
    this.activeStyleViewStatus = ViewStatus.None;
  }

  protected resolveStyle(state: Record<string, unknown>): void {
    let style: IStatefulStyle;
    if (state.styleKey) {
      if (this.activeStyleKey === state.styleKey as string) {
        return;
      }
      style = this.getStyle(state.styleKey as string) as IStatefulStyle;
      this.activeStyleKey = state.styleKey as string;
    } else {
      style = state.style as IStatefulStyle;
    }
    this.activeStyle = style;
    if (!style) return undefined;

    // Return the resolved style for the current viewStatus
    this.activeStyleDictionary = ((style as JsonData)[this.viewStatus] ?? style.normal) as IStyleDictionary;
  }

  protected applyActiveStyleDictionary(): void {


    if (this.activeStyle && (this.activeStyleViewStatus === ViewStatus.None || this.activeStyleViewStatus !== this.activeViewStatus)) {
      const previousStatus = this.activeStyleViewStatus;
      const previousTransition = this.activeAnimation;
      if (this.activeViewStatus) {
        this.activeStyleViewStatus = this.activeViewStatus;
      } else {
        this.activeStyleViewStatus = ViewStatus.Normal;
      }
      this.activeStyleDictionary = (this.activeStyle as JsonData)[this.activeStyleViewStatus] ?? this.activeStyle['normal'];

      this.isDirty = true;

      if (this.activeStyleDictionary) {
        for (const key of Object.keys(this.activeStyleDictionary)) {
          if (Object.keys(this.activeStyleDictionary).includes(key)) {
            delete (this.pendingState as JsonData)[key];
          }
        }
      }

      // View state uses both generated dot setters and keyed reads on Roku.
      // A JsonData literal would make keys such as onClick case-sensitive.
      const nextState = {} as T;
      const nextStateData = nextState as JsonData;
      const curState = this.state as JsonData;
      for (const key in curState) {
        if (Object.keys(curState).includes(key)) {
          nextStateData[key] = curState[key];
        }
      }
      if (this.activeStyleDictionary) {
        const asd = this.activeStyleDictionary as JsonData;
        for (const key in asd) {
          if (Object.keys(asd).includes(key)) {
            nextStateData[key] = asd[key];
          }
        }
      }
      const pend = this.pendingState as JsonData;
      for (const key in pend) {
        if (Object.keys(pend).includes(key)) {
          nextStateData[key] = pend[key];
        }
      }
      const focused = this.activeViewStatus === ViewStatus.Focused || this.activeViewStatus === ViewStatus.FocusSelected;
      const previousWasFocusState = previousStatus === ViewStatus.Normal || previousStatus === ViewStatus.Selected
        || previousStatus === ViewStatus.Focused || previousStatus === ViewStatus.FocusSelected;
      const isFocusState = focused || this.activeViewStatus === ViewStatus.Normal || this.activeViewStatus === ViewStatus.Selected;
      const descriptor = this.activeStyle.animated;
      let transition: HosannaViewAnimator | undefined;
      if (descriptor && previousWasFocusState && isFocusState && this.viewPhase === ViewPhase.Mounted
        && Array.isArray(descriptor.properties)) {
        const targets: JsonData = {};
        for (const property of descriptor.properties) {
          if (property === 'opacity' || property === 'scale' || property === 'labelOpacity'
            || property === 'backgroundColor' || property === 'color' || property === 'translation') {
            targets[property] = nextStateData[property];
          }
        }
        transition = HosannaViewAnimator.prepare(this as unknown as BaseView<ViewState>, targets,
          focused ? descriptor.focusInMs : descriptor.focusOutMs);
      }
      // this.setState(nextState);
      let isLayoutDirty = false;
      const fields = layoutFields;
      for (const field in nextState) {

        //FIXME - should compile as if(fields[field])
        if (Object.keys(fields).includes(field)) {
          isLayoutDirty = true;
          break;
        }
      }

      if (isLayoutDirty) {
        if (this.parent) {
          this.viewManager.invalidateViewLayout(this.parent!);
        } else {
          console.warn('No parent to invalidate layout ', this.constructor.name, ' : ', this.id);
        }
      }

      //TODO - should we use the regular state invalidation api here, instead of this
      //efficient shortcut.
      this.applyStateChanges(nextState);
      // Composite controls render their children, so their own layout fields also
      // need the configured endpoint. Active transition fields remain excluded.
      if (descriptor || previousTransition) this.applyLayoutStateToNativeRenderer(this.state);
      transition?.startPrepared();
    }
  }

  /**
   * This method is called before applying state changes to the view.
   * It is used to perform any necessary preparations before the state changes are applied.
   */
  onWillApplyStateChanges() {
    if (Object.keys(this.dirtyFields).includes('isSkeleton')) {
      this.enableSkeletonMode(this.isSkeleton);
    }
  }

  applyStateChanges(nextState?: T): void {
    if (this.isDirty) {
      // Update the state before calculating the new views
      this.nextViewId = 0;

      //OPTIMIZE NO POINT MERGING IF WE ARE A NATIVE RENDERER
      if (this.pendingState.styleKey && this.pendingState.styleKey !== this.activeStyleKey) {
        console.debug('potential change that affects the style');
        this.resolveActiveStyleDictionary(this.pendingState);
        this.activeStyleKey = this.pendingState.styleKey;
        if (this.pendingState.viewStatus !== undefined) {
          this.activeViewStatus = this.pendingState.viewStatus;
          delete this.pendingState.viewStatus;
        }
        if (this.activeStyle) {
          this.applyActiveStyleDictionary();
          return;
        }
        this.activeAnimation?.handoff({}, {});
      }

      if (this.pendingState.viewStatus !== undefined) {
        if (this.activeViewStatus !== this.pendingState.viewStatus) {
          console.debug(`[applyStateChanges] setting activeViewStatus = ${this.pendingState.viewStatus} for ${this.id}`);
          this.activeViewStatus = this.pendingState.viewStatus;
          this.isDirty = true;
          this.applyActiveStyleDictionary(); // explicitly apply new style dictionary
        }
        delete this.pendingState.viewStatus;
      }

      if (nextState) {
        this.state = nextState;
      } else {
        // PERF: Mutate state in-place instead of creating new object with spread
        // Apply activeStyleDictionary fields (only if not overridden by pendingState)
        if (this.activeStyleDictionary) {
          for (const key in this.activeStyleDictionary) {
            if (!(key in this.pendingState)) {
              (this.state as JsonData)[key] = this.activeStyleDictionary[key];
            }
          }
        }
        // Apply pendingState fields (these take precedence)
        for (const key in this.pendingState) {
          (this.state as JsonData)[key] = (this.pendingState as JsonData)[key];
        }
      }

      const cancelledAnimation = this.activeAnimation?.reconcile(this as unknown as BaseView<ViewState>);

      //NOTE - REALLY WE WILL WANT TO BE DOING SOMETHIG FAR MORE EFFICIENT HERE.
      // Now that state is updated, calculate what the views should be
      //WHAT SHOULD LIKELY HAPPEN HERE IS THAT WE SHOULD HAVE A CACHE OF STRUCTS LOCALLY BY INITIAL ID
      //, AND PROBABLY KEEP THE PENDING STATES IN THEM.
      const ocw = this.calculatedWidth;
      const och = this.calculatedHeight;

      //FIXME - transpiler not playing nice here
      if (this.includeInLayout === true) {
        this.measure();
      } else {
        this.calculatedWidth = 0;
        this.calculatedHeight = 0;
      }

      const isSkeleton = this.isSkeletonMode;
      if (__ROKU__) {
        hs_native_roku('hs_closure_arena_begin(m)');
      }
      if (!__ROKU__) {
        beginViewRenderArena(this);
      }
      let arenaCommitted = false;
      try {
        const nextViewStructs = this.decorateViews(
          isSkeleton ? this.getSkeletonViews() : this.getViews(),
          isSkeleton
        );

        this.applyIdsToViewStructs(nextViewStructs, this.id);

        if (nextViewStructs) {
          // console.debug('got nextView structs');
          arenaCommitted = this.inflateViewStructs(nextViewStructs);
        } else {
          this.render(this.state);
          if (this.viewPhase === ViewPhase.Initial || this.viewPhase === ViewPhase.Pending) {
            this.viewPhase = ViewPhase.Mounted;
          }
          arenaCommitted = true;
        }
      } catch (err) {
        if (__ROKU__) {
          hs_native_roku('hs_closure_arena_abort(m)');
        }
        if (!__ROKU__) {
          abortViewRenderArena(this);
        }
        throw err;
      }
      if (arenaCommitted) {
        if (__ROKU__) {
          hs_native_roku('hs_closure_arena_commit(m)');
        }
        if (!__ROKU__) {
          commitViewRenderArena(this);
        }
      } else {
        if (__ROKU__) {
          hs_native_roku('hs_closure_arena_abort(m)');
        }
        if (!__ROKU__) {
          abortViewRenderArena(this);
        }
      }

      //TODO we might want to measure and tell the layout manager to lay us out.
      // this.layoutChildren();
      this.applyLayoutStateToNativeRenderer(this.isWaking ? this.buildLayoutStateForWakingNativeRenderer()
        : cancelledAnimation ? this.state : this.pendingState);
      //END: THERE IS AN ARGUMENT TO SAY DONT BOTHER GETTING VIEWS IN THIS CASE

      // this.applyChildFocus();
      this.pendingState = {};
      this.isDirty = false;
      this.isWaking = false;
      this.partialRendererHibernatedState = {};
      this.dirtyFields = {};

      if (och !== this.calculatedHeight || ocw !== this.calculatedWidth) {
        this.invalidateParentLayout();
        this.notifyResize();
      }

      if (this.pendingViewModelFocus !== '') {
        this.applyPendingViewModelFocus();
      }
    }
  }

  /**
   * Prints out view type and id of each struct in the nextViewStructs array.
   */
  private printViewStructDebugInfo(nextViewStructs: ViewStruct<ViewState>[] | undefined) {
    console.debug(`SubViews for ${this.id} ${this.constructor.name}:`);
    if (nextViewStructs) {
      for (const viewStruct of nextViewStructs) {
        console.debug(`- ${viewStruct.__viewClassName} (${viewStruct.state.id})`);
        if (viewStruct._children && viewStruct._children.length > 0) {
          this.printViewStructDebugInfo(viewStruct._children);
        }
      }
    } else {
      console.debug('No subviews found.');
    }
  }


  applyIdsToViewStructs(
    nextViewStructs: ViewStruct<ViewState>[] | undefined,
    //! WHY??? we can use real ids here which is this.id
    parentId: string = "", // Start with an empty root ID
    level: number = 0 // Track the level of recursion
  ): void {
    if (!nextViewStructs) return;

    // Parent-level counter for child indices
    let childIndex = 0;

    for (const viewStruct of nextViewStructs) {
      // Generate hierarchical ID
      if (!viewStruct.state.id) {
        const currentId = parentId ? `${parentId}-${childIndex}` : `${AUTO_ID_PREFIX}${childIndex}`;

        // console.debug('+>+>+>+>+> ', currentId, '    parentId ', `${parentId}`);

        //FIXME
        //FIXME
        //FIXME
        //FIXME
        //FIXME
        if (viewStruct.state.id) {
          // console.debug('view sturct id is already set');
        } else {
          // console.debug('setting id for ', viewStruct.state, ' to ', currentId);
          viewStruct.state.id = currentId;
        }
        //FIXME - does not transpile correctly
        // viewStruct.state.id = viewStruct.state.id || currentId;
      }
      //this is a bit of a hack, we should handle this better in the generated code
      viewStruct.parentId = parentId;

      // Recurse into children (if any) and pass the current ID as the parent
      if (viewStruct._children && viewStruct._children.length > 0) {
        this.applyIdsToViewStructs(viewStruct._children, viewStruct.state.id, level + 1);
      }

      // Increment the child index for the next sibling
      childIndex++;
    }
  }


  /**
   * This is a very very crude measurement function made for speed.
   * It is not a full cascading measure, and should be overridden by views that need to measure their exact height.
   *
   * The basic algorithm is:
   *  - If the view is a composite view, measure the first child and use its size as the base.
   *  - If the view has a fixed width or height, use that as the calculated size.
   *  - If the view has no children, use the width and height properties directly.
   */
  protected measure() {
    //This is a very very crude measurement function made for speed.
    if (this.compositeView) {
      const firstChild = this.children[0];
      if (firstChild) {
        //We do not have enough cpu power to do a full cascading measure - if a view needs this, it should override measure.
        //As a courtesy, we will measure the first child, and use that as a base for our size
        if (this.height === 0) {
          this.calculatedHeight = firstChild.calculatedHeight;
        } else {
          this.calculatedHeight = this.height;
        }
        if (this.width === 0) {
          this.calculatedWidth = firstChild.calculatedWidth;
        } else {
          this.calculatedWidth = this.width;
        }
      } else {
        this.calculatedWidth = this.width;
        this.calculatedHeight = this.height;
      }
    } else {
      this.calculatedWidth = this.width;
      this.calculatedHeight = this.height;
    }

    this.isLayoutDirty = false;
  }

  performViewManagerLayoutChildren() {
    // console.debug('>>> LAYOUT : ', this.constructor.name, this.id);

    const ocw = this.calculatedWidth;
    const och = this.calculatedHeight;

    if (this.includeInLayout) {
      this.measure();
      this.layoutChildren();
    } else {
      this.calculatedWidth = 0;
      this.calculatedHeight = 0;
    }
    this.isLayoutDirty = false;

    if (och !== this.calculatedHeight || ocw !== this.calculatedWidth) {
      this.invalidateParentLayout();
      this.notifyResize();
    }

    //potentially not needed
    // if (this.subViewsChanged) {
    //   this.subViewsChanged = false;
    //   // this.onSubViewsChanged();
    // }
    if (this.childrenChanged) {
      this.childrenChanged = false;
      this.onChildrenChanged();
    }
  }

  // Same merged layout keys as `{ ...state, ...partialRendererHibernatedState }` for applyLayoutStateToNativeRenderer when waking.
  private buildLayoutStateForWakingNativeRenderer(): Partial<T> {
    const base = this.state as JsonData;
    const overlay = this.partialRendererHibernatedState as JsonData;
    const out: JsonData = {};
    const layoutKeys = [
      'opacity',
      'clippingRect',
      'scale',
      'rotation',
      'scaleRotateCenter',
      'visible',
      'translation',
      'width',
      'height',
    ];
    for (let i = 0; i < layoutKeys.length; i++) {
      const k = layoutKeys[i];
      if (Object.keys(overlay).includes(k)) {
        out[k] = overlay[k];
      } else if (Object.keys(base).includes(k)) {
        out[k] = base[k];
      }
    }
    return out as Partial<T>;
  }

  applyLayoutStateToNativeRenderer(state: Partial<T>) {
    if (this.renderer) {
      //TODO - this is not ideal
      const fieldsToUpdate: Record<string, unknown> = {}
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
      //HACK
      //HACK
      //HACK
      //HACK
      fieldsToUpdate['id'] = this._hid;
      this.excludeAnimatedRendererFields(fieldsToUpdate);
      this.renderer.update(fieldsToUpdate);
    }
  }

  layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    this.calculatedX = x;
    this.calculatedY = y;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const renderer = this.renderer as any;
    if (renderer) {
      if (renderer.translation) {
        if (!this.activeAnimation?.ownsField(this as unknown as BaseView<ViewState>, 'translation')) renderer.translation = [x, y];
        this._rendereredTranslation = [x, y];
      }
      // Use calculatedWidth/calculatedHeight if available (from measure()), otherwise use width/height
      const width = this.calculatedWidth || this.width;
      if (width !== 0 && renderer.width !== undefined
        && !this.activeAnimation?.ownsField(this as unknown as BaseView<ViewState>, 'width')) {
        renderer.width = width;
      }
      const height = this.calculatedHeight || this.height;
      if (height !== 0 && renderer.height !== undefined
        && !this.activeAnimation?.ownsField(this as unknown as BaseView<ViewState>, 'height')) {
        renderer.height = height;
      }
    }
  }

  layoutChildren() {
    //override this
    const w = this.calculatedWidth;
    const h = this.calculatedHeight;

    for (const child of getLayoutChildren(this.children)) {
      const childTranslation = child.translation ?? [0, 0];
      child.layoutAt(childTranslation[0], childTranslation[1], w, h);
    }
  }

  /** Releases a struct to the pool once per inflate batch. Prevents double-release when same struct appears twice (id collision). */
  private releaseStructOnce(struct: ViewStruct<ViewState>): void {
    if (!this.releasedStructsThisBatch) {
      this.releasedStructsThisBatch = {};
    }
    const key = struct._hid;
    if (this.releasedStructsThisBatch[key]) {
      return;
    }
    this.releasedStructsThisBatch[key] = true;
    this.instancePool.release(struct);
  }

  inflateViewStructs(nextViewStructs: ViewStruct<ViewState>[]): boolean {
    //this is one hell of a function to work out
    //TODO split into a util class
    //TODO work out how to handle the children
    //TODO - work out if we will build here, or at another point?...
    //need to inflate and crate unique indexes for diffing..

    this.releasedStructsThisBatch = {};
    console.debug('Inflating view structs: looking for deltas');

    if (this.viewPhase === ViewPhase.Initial || this.viewPhase === ViewPhase.Pending) {
      const consumedStructs = this.getFlattenedStructs(nextViewStructs);
      for (const viewStruct of nextViewStructs) {
        this.buildView(viewStruct, this);
      }
      for (const consumedStruct of consumedStructs) {
        this.releaseStructOnce(consumedStruct);
      }
      this.releasedStructsThisBatch = undefined;
      this.viewPhase = ViewPhase.Mounted;
      return true;
    } else if (this.viewPhase === ViewPhase.Mounted) {
      return this.reconcileChildren(nextViewStructs);
    }
    return false;
  }

  getFlattenedStructs(nextStructs: ViewStruct<ViewState>[]): ViewStruct<ViewState>[] {
    const flatStructs: ViewStruct<ViewState>[] = [];
    for (const struct of nextStructs) {
      flatStructs.push(struct);
      if (struct._children.length > 0) {
        flatStructs.push(...this.getFlattenedStructs(struct._children));
      }
    }
    return flatStructs;
  }

  getChangedField(newState: JsonData): string | undefined {
    // Early exit for invalid or empty newState
    if (!newState || Object.keys(newState).length === 0) {
      console.debug('No new state provided');
      return undefined;
    }

    try {
      const hasPending = this.isDirty;
      for (const field in newState) {
        const newValue = newState[field];
        const oldValue = (this.state as JsonData)[field];

        // Fast-path nullish values before calling typeof (hs_typeof on Roku).
        if (newValue == undefined) {
          if (oldValue != undefined) {
            return field;
          }
          // An incoming removal must also cancel a callback queued earlier in this frame.
          if (hasPending) {
            const pendingValue = (this.pendingState as JsonData)[field];
            if (pendingValue != undefined) {
              if (typeof pendingValue === 'function') {
                return field;
              }
            }
          }
          continue;
        }

        if (oldValue == undefined) {
          if (!hasPending) {
            return field;
          }
          if (typeof newValue === 'function') {
            const pendingValue = (this.pendingState as JsonData)[field];
            if (pendingValue != undefined) {
              if (typeof pendingValue === 'function') {
                continue;
              }
            }
          }
          return field;
        }

        const fieldType = typeof newValue;

        // Skip callback identity changes unless a same-frame removal queued undefined.
        if (fieldType === 'function') {
          if (hasPending) {
            if (this.pendingState.hasOwnProperty(field)) {
              if ((this.pendingState as JsonData)[field] == undefined) {
                return field;
              }
            }
          }
          continue;
        }

        // Handle objects and arrays
        if (fieldType === 'object') {
          if (Array.isArray(newValue)) {
            if (!Array.isArray(oldValue) || !arraysEqual(newValue, oldValue)) {
              return field;
            }
            continue;
          }

          // Short-circuit ID checks for objects (string compare avoids HS-1118 on any/unknown)
          const nHid = (newValue as { _hid?: unknown })._hid;
          const oHid = (oldValue as { _hid?: unknown })?._hid;
          if (nHid && oHid && String(nHid) !== String(oHid)) {
            return field;
          }

          const nId = (newValue as { id?: unknown }).id;
          const oId = (oldValue as { id?: unknown })?.id;
          if (nId && oId && String(nId) !== String(oId)) {
            return field;
          }

          // Deep comparison for objects
          if (!deepEqual(newValue, oldValue)) {
            return field;
          }
        } else {
          // Primitive types (string, number, boolean)
          try {
            // @ts-expect-error - fieldType can be 'node' at runtime for SG node fields; TS narrows primitive union
            if (fieldType === 'node') {
              // eslint-disable-next-line @hosanna-eslint/no-sgnode-equality-unsafe
              if (!((newValue as ISGNNode) === (oldValue as ISGNNode))) {
                return field;
              }
            } else {
              if (String(newValue) !== String(oldValue)) {
                return field;
              }
            }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          } catch (error: any) {
            console.error(`Error in getChangedField: fieldType ${fieldType} value=${newValue} error=${error.message}`);
          }
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      console.error(`Error in getChangedField: ${error.message}`);
      console.error(error);
      return undefined; // Graceful fallback
    }

    return undefined;
  }

  // The getFlattenedStructsById method traverses a hierarchical structure of view objects, creating a flattened representation by mapping view IDs to their corresponding ViewStruct objects and generating a list of IDs with their child indices.
  // This method is useful for efficiently accessing and managing views within a complex hierarchical structure.
  // We use list of IDs with child indices to keep track of the order of views in the hierarchy when reconciling children based on the next view structures.
  // So we can compare the order of views in the current view tree with the order of views in the next view structures and update the views accordingly.
  getFlattenedStructsById(nextStructs: ViewStruct<ViewState>[], map: Record<string, ViewStruct<ViewState>> = {}, idList: { id: string, childIndex: number }[] = []): { mappedNextStructs: Record<string, ViewStruct<ViewState>>, idList: { id: string, childIndex: number }[] } {
    let childIndex = 0;
    for (const struct of nextStructs) {
      const id = struct.state.id as string;
      idList.push({
        id,
        childIndex: childIndex
      });
      map[id] = struct;
      if (struct._children !== undefined) {
        if (struct._children.length > 0) {
          this.getFlattenedStructsById(struct._children, map, idList);
        }
      }
      childIndex++;
    }
    return {
      mappedNextStructs: map,
      idList,
    }
  }

  // This method determines whether the view should update based on the next view structure.
  // It compares the current view structure with the next view structure and checks if the view type has changed or if any fields have changed.
  // To prevent this function from being recursive and for greater efficiency, it works with flattened nextStructures Record.
  reconcileChildren(nextStructs: ViewStruct<ViewState>[]): boolean {
    this.releasedStructsThisBatch = {};
    if (this.staticType === ViewStaticType.Complete) {
      console.debug('not recreating static views');
      this.releasedStructsThisBatch = undefined;
      return false;
    }
    if (this.staticType === ViewStaticType.Memoized) {
      if (this.__isMemoizedStateValid) {
        console.debug('not recreating memoized views with valid state');
        this.releasedStructsThisBatch = undefined;
        return false;
      }
    }

    const currentViewsById = this.subViewsById;

    //FIXME renaming consts does not work
    const { mappedNextStructs, idList } = this.getFlattenedStructsById(nextStructs);
    const nextViewsById = mappedNextStructs;
    this.isReconcilingChildren = true;
    // Remove views no longer present or changed type
    const subViewsToRemove = [];
    const removedSubViewIds: Record<string, boolean> = {};
    for (const child of this.subViews) {
      if (child === undefined) {
        //need to guard against this
        continue;
      }
      if (child.id === undefined) {
        console.debug('found child with no id');
        continue;
      }
      const nextView = nextViewsById[child.id];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (!nextView || (nextView && (nextView as any).__viewClassName !== child.constructor.name)) {
        subViewsToRemove.push(child);
        removedSubViewIds[child.id] = true;
      }
    }
    for (const child of subViewsToRemove) {
      this.removeSubView(child);
      this.viewManager.registerForCleanup(child);
    }

    const newSubviews: BaseView<ViewState, ISGNGroup>[] = [];
    this.subViews = [];

    // IMPORTANT: This is a very important part of the reconciliation process.
    // We don't iterate over the next view structures directly, but instead use the idList array to keep track of the order of views in the hierarchy.
    // This allows us to compare the order of views in the current view tree with the order of views in the next view structures and update the views accordingly.
    // Using chilIndex from idList, we can determine the correct order of views in the hierarchy.
    for (const { id: _id, childIndex: _childIndex } of idList) {
      const struct = nextViewsById[_id];
      const viewId = _id;
      if (currentViewsById[viewId] !== undefined) {
        // Update existing view
        const existingView = currentViewsById[viewId!];
        if (existingView.constructor.name !== struct.__viewClassName) {
          console.debug('view type changed');
          //TODO - this is a bit of a hack
          // Add new view
          const parentId = struct.parentId ?? '';
          const parent = parentId === this.id ? this : (currentViewsById[parentId] ?? this);
          if (!parent) {
            console.warn('Parent not found for view', struct.state.id);
            //release here
            this.releaseStructOnce(struct);
            continue;
          }
          // Descendants are handled separately by the flattened reconciliation.
          struct._children = [];
          const newView = this.buildView(struct, parent, _childIndex) as BaseView<ViewState, ISGNGroup>;
          newSubviews.push(newView);
        } else {
          //View is same- fields are potentially changed
          const parentId = struct.parentId ?? '';
          const nextParent = parentId === this.id ? this : (currentViewsById[parentId] ?? this);
          // eslint-disable-next-line @hosanna-eslint/no-ihs-identifiable-binary-comparison
          if (existingView.parent !== nextParent) {
            existingView.parent?.removeChild(existingView);
            nextParent.insertChild(existingView, nextParent, _childIndex);
          }
          existingView.eventHandlers = struct.eventHandlers;
          if (existingView.staticType !== ViewStaticType.Complete) {
            const changedField = existingView.getChangedField(struct.state);
            if (changedField !== undefined || existingView.isWaking) {
              existingView.setState(struct.state);
            }
          }
          this.refreshChildCallbackFields(existingView, struct.state);
          newSubviews.push(existingView);
        }
      } else {
        // Add new view
        const parentId = struct?.parentId ?? '';
        const parent = parentId === this.id ? this : (currentViewsById[parentId] ?? this);
        if (!parent) {
          console.warn('Parent not found for view', struct?.state.id);
          continue;
        }

        // Build only this entry; retained descendants are reparented below.
        struct._children = [];
        const newView = this.buildView(struct, parent, _childIndex) as BaseView<ViewState, ISGNGroup>;
        currentViewsById[viewId] = newView;
        newSubviews.push(newView);
      }

      // Release struct back to the instance pool (once per batch; same struct may appear twice if id collision)
      this.releaseStructOnce(struct);
    }

    this.subViews = newSubviews
    this.subViewsById = currentViewsById;

    this.releasedStructsThisBatch = undefined;
    this.isReconcilingChildren = false;

    if (this.focusedChildId !== undefined && this.focusedChildId !== '' && removedSubViewIds[this.focusedChildId] !== undefined) {
      // The child the focus bookkeeping points to was torn down by this rebuild.
      // Even when a fresh instance was created under the same id, it has no focus
      // bookkeeping of its own, so a later focus cascade following the stale id
      // dead-ends on a non-focusable child. Clear it so the next cascade uses
      // getInitialFocusId(); a deferred recovery below (or the next focus entry)
      // re-establishes it.
      this.focusedChildId = undefined;
    }

    if (this.pendingFocusRecoveryAfterReconcile) {
      // A focused child was removed during the swap. Now that the replacement views
      // are mounted, getInitialFocusId() resolves and the recovery can succeed.
      this.pendingFocusRecoveryAfterReconcile = false;
      console.debug('a focused child was removed during reconcile - restoring focus');
      this.onChildrenChanged(true);
    }
    return true;
  }

  private refreshChildCallbackFields(existingView: BaseView<ViewState, ISGNGroup>, nextState: JsonData): void {
    const currentState = existingView.state as JsonData;
    const pendingState = existingView.isDirty ? (existingView.pendingState as JsonData) : undefined;
    let arenaCallbackChanged = false;

    if (nextState) {
      for (const field in nextState) {
        const nextValue = nextState[field];
        if (nextValue !== undefined && typeof nextValue === 'function') {
          const currentValue = currentState?.[field];
          if (!isArenaManagedClosure(nextValue) && !isArenaManagedClosure(currentValue)) {
            continue;
          }
          if (pendingState && pendingState.hasOwnProperty(field) && pendingState[field] === undefined) {
            continue;
          }
          if (currentValue !== nextValue) {
            arenaCallbackChanged = true;
          }
          if (currentState) {
            currentState[field] = nextValue;
          }
          if (pendingState && pendingState[field] !== undefined && typeof pendingState[field] === 'function') {
            pendingState[field] = nextValue;
          }
        }
      }
    }

    if (existingView.staticType !== ViewStaticType.Complete && currentState) {
      for (const field in currentState) {
        const currentValue = currentState[field];
        if (!isArenaManagedClosure(currentValue)) {
          continue;
        }
        const omittedInNext = !nextState || !nextState.hasOwnProperty(field) || nextState[field] === undefined;
        if (omittedInNext) {
          currentState[field] = undefined;
          if (pendingState && isArenaManagedClosure(pendingState[field])) {
            pendingState[field] = undefined;
          }
          arenaCallbackChanged = true;
        }
      }
    }

    if (arenaCallbackChanged && existingView.subViews.length > 0 && existingView.staticType !== ViewStaticType.Complete) {
      existingView.isDirty = true;
      this.viewManager?.invalidateViewState(existingView);
    }
  }

  //This is an internal method that should not be called directly
  addChild(child: IHosannaView<ViewState>, mountTarget?: IHosannaView<ViewState>): void {
    this.insertChild(child, mountTarget);
  }

  /**
   * After removing the child that was at oldIndex, returns the splice index for the replacement so ordering
   * matches `insertChild(..., requestedIndex)` on the **pre-removal** `children` array (buildView / insert-before-after).
   * `requestedIndex === -1` keeps the replaced slot (same z-order position as the removed child).
   */
  private resolveInsertIndexAfterReplacingAt(oldIndex: number, requestedIndex: number, lengthAfterRemoval: number): number {
    let insertAt: number;
    if (requestedIndex === -1) {
      insertAt = Math.min(oldIndex, lengthAfterRemoval);
    } else if (oldIndex < requestedIndex) {
      insertAt = requestedIndex - 1;
    } else {
      insertAt = requestedIndex;
    }
    return Math.max(0, Math.min(insertAt, lengthAfterRemoval));
  }

  //This is an internal method that should not be called directly
  // index = -1 is equal to adding child
  insertChild(child: IHosannaView<ViewState>, mountTarget?: IHosannaView<ViewState>, index: number = -1): void {
    // eslint-disable-next-line @hosanna-eslint/no-ihs-identifiable-binary-comparison
    if (child === this) {
      console.error('View cannot add itself as a child');
      return;
    }
    const id = child.id;
    const existingChild = this.childrenById[id];
    if (existingChild) {
      if (child._hid === existingChild._hid) {
        return;
      }
      console.warn(
        `[BaseView] WARNING — DANGER / UNEXPECTED: A DIFFERENT VIEW INSTANCE IS REPLACING AN EXISTING CHILD BECAUSE BOTH USE THE SAME ID ("${id}"). ` +
        'THIS CAN BREAK FOCUS, LAYOUT, AND getSubView LOOKUPS. PAY CLOSE ATTENTION IF YOU SEE THIS — ENSURE VIEW IDS ARE UNIQUE.',
      );
      const isInFocusChain = this._isInFocusChain;
      const replacedHadFocus =
        (existingChild as BaseView<ViewState, ISGNGroup>).isFocused ||
        (existingChild as BaseView<ViewState, ISGNGroup>)._isInFocusChain;
      // Different view instance with the same id — replace old with new (honor caller `index` like a fresh insert)
      const oldIndex = this.children.indexOf(existingChild);
      const oldRendererParent = existingChild.renderer?.getParent();
      if (oldRendererParent) {
        oldRendererParent.removeChild(existingChild.renderer!);
      }
      existingChild.parent = undefined;
      this.viewManager?.registerForCleanup(existingChild);

      let insertAt: number;
      if (oldIndex === -1) {
        insertAt = index === -1 ? this.children.length : Math.max(0, Math.min(index, this.children.length));
        this.children.splice(insertAt, 0, child as BaseView<ViewState, ISGNGroup>);
      } else {
        this.children.splice(oldIndex, 1);
        insertAt = this.resolveInsertIndexAfterReplacingAt(oldIndex, index, this.children.length);
        this.children.splice(insertAt, 0, child as BaseView<ViewState, ISGNGroup>);
      }
      this.childrenById[id] = child as BaseView<ViewState, ISGNGroup>;

      this.mountInsertedChild(child, mountTarget, insertAt, false);
      if (isInFocusChain && replacedHadFocus) {
        if (this.isReconcilingChildren) {
          // Same-id instance swap during a children rebuild — defer recovery until
          // the whole batch is mounted (see removeChild).
          this.pendingFocusRecoveryAfterReconcile = true;
        } else {
          console.debug('the child is actually focused.. restoring focus to me');
          this.onChildrenChanged(true);
        }
      }
      return;
    }
    if (index === -1) {
      this.children.push(child as BaseView<ViewState, ISGNGroup>);
    } else {
      this.children.splice(index, 0, child as BaseView<ViewState, ISGNGroup>);
    }
    this.childrenById[id] = child as BaseView<ViewState, ISGNGroup>;
    this.mountInsertedChild(child, mountTarget, index, true);
  }

  private mountInsertedChild(
    child: IHosannaView<ViewState>,
    mountTarget: IHosannaView<ViewState> | undefined,
    mountIndex: number,
    logMountDebug: boolean,
  ): void {
    if (!mountTarget) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      mountTarget = this;
    }
    child.parent = this;

    if (!child.renderer) {
      if (logMountDebug) {
        console.debug('this view is not mounted, mounting it on me');
      }
      try {
        if (logMountDebug) {
          console.debug('mounting child on mount target', mountTarget, 'index', mountIndex);
        }
        child.onMount(mountTarget, mountIndex);
        if (logMountDebug) {
          console.debug('child mounted on mount target', mountTarget.id, 'index', mountIndex);
        }
      } catch (e) {
        console.error('[BaseView] child.onMount failed:', (e as Error)?.message ?? String(e), 'child:', child.constructor?.name ?? child.id);
        console.error(e);
      }
    } else {
      (child as BaseView<ViewState, ISGNGroup>).addRendererToParentViewRenderer(this, mountIndex);
    }
    this.childrenChanged = this.compositeView;
    this.invalidateLayout();
  }

  //This is an internal method that should not be called directly
  addChildren(children: IHosannaView<ViewState>[]): void {
    for (const child of children) {
      this.addChild(child);
    }
  }

  /**
   * Changes the visual z-order of a child by moving it to a new index.
   * Higher indices render on top. Updates both the children array and the renderer.
   * Requires removeChild before insertChild because the SG node's insertChild always adds
   * (splices in) and does not move; calling it on an already-present child would duplicate.
   */
  setChildIndex(child: IHosannaView<ViewState>, newIndex: number): void {
    const currentIndex = this.getChildIndex(child);
    if (currentIndex === -1 || currentIndex === newIndex) {
      return;
    }
    const baseChild = child as BaseView<ViewState, ISGNGroup>;
    const len = this.children.length;
    const clampedIndex = Math.max(0, Math.min(newIndex, len - 1));

    // Reorder children array
    this.children.splice(currentIndex, 1);
    this.children.splice(clampedIndex, 0, baseChild);

    // Reorder renderer to match (remove first to avoid duplicate; insertChild always adds)
    const parentRenderer = this.renderer;
    if (parentRenderer && baseChild.renderer) {
      parentRenderer.removeChild(baseChild.renderer);
      parentRenderer.insertChild(baseChild.renderer, clampedIndex);
    }

    this.childrenChanged = this.compositeView;
    this.invalidateLayout();
  }

  bringChildToFront(child: IHosannaView<ViewState>): void {
    this.setChildIndex(child, this.children.length - 1);
  }

  sendChildToBack(child: IHosannaView<ViewState>): void {
    this.setChildIndex(child, 0);
  }

  bringChildInFrontOfChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void {
    const otherIndex = this.getChildIndex(otherChild);
    if (otherIndex === -1) {
      return;
    }
    this.setChildIndex(child, otherIndex + 1);
  }

  sendChildBehindOtherChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void {
    const otherIndex = this.getChildIndex(otherChild);
    if (otherIndex === -1) {
      return;
    }
    this.setChildIndex(child, Math.max(0, otherIndex - 1));
  }

  insertChildBeforeOtherChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void {
    const otherIndex = this.getChildIndex(otherChild);
    if (otherIndex === -1) {
      return;
    }
    if (this.getChildIndex(child) !== -1) {
      this.setChildIndex(child, otherIndex);
    } else {
      this.insertChild(child, this, otherIndex);
    }
  }

  insertChildAfterOtherChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void {
    const otherIndex = this.getChildIndex(otherChild);
    if (otherIndex === -1) {
      return;
    }
    const targetIndex = otherIndex + 1;
    if (this.getChildIndex(child) !== -1) {
      this.setChildIndex(child, targetIndex);
    } else {
      this.insertChild(child, this, targetIndex);
    }
  }

  //This is an internal method that should not be called directly
  removeChild(child: IHosannaView<ViewState>): void {
    const id = child.id;
    const isInFocusChain = this._isInFocusChain;
    const existingChild = this.childrenById[id];
    if (existingChild) {
      if (existingChild._hid !== child._hid) {
        console.warn('removeChild: child _hid mismatch for id "', id, '", ignoring');
        return;
      }
      delete this.childrenById[id];
      const index = this.children.indexOf(child as BaseView<ViewState, ISGNGroup>);
      if (index !== -1) {
        this.children.splice(index, 1);
        const parent = child.renderer?.getParent();
        if (parent) {
          parent.removeChild(child.renderer!);
        }
        child.parent = undefined;
        if (isInFocusChain && (child.isFocused || (child as BaseView<ViewState, ISGNGroup>)._isInFocusChain)) {
          if (this.isReconcilingChildren) {
            // Mid-reconcile the replacement views are not mounted yet, so restoring
            // now cannot resolve getInitialFocusId() and strands focus on the removed
            // child. Defer until reconcileChildren finishes the swap.
            this.pendingFocusRecoveryAfterReconcile = true;
          } else {
            console.debug('the child is actually focused.. restoring focus to me');
            this.onChildrenChanged(true);
          }
        }
        this.childrenChanged = this.compositeView;
        this.invalidateLayout();
      }
    }
  }

  @reuseClosures
  protected getViews(): ViewStruct<ViewState>[] | undefined {
    //this means the view is not rendering anything
    return undefined;
  }

  /**
   * Hook to decorate the view structs produced by getViews()/getSkeletonViews()
   * before children are built — e.g. appending shared chrome. Default is a pure
   * pass-through (no behavior change). Overridden by BaseExampleScreen to add a
   * universal back affordance to every example rig.
   */
  protected decorateViews(
    views: ViewStruct<ViewState>[] | undefined,
    _isSkeletonMode: boolean
  ): ViewStruct<ViewState>[] | undefined {
    return views;
  }

  /**
   * This method is used to get alternate skeleton views for this view.
   * It is called when the view is in skeleton mode (isSkeleton = true).
   * @returns alternate skeleton views for this view.
   */
  @reuseClosures
  protected getSkeletonViews(): ViewStruct<ViewState>[] {
    return [];
  }

  private isSkeletonMode: boolean = false;

  private enableSkeletonMode(enabled: boolean): void {
    // console.debug('enableSkeletonMode', enabled, this.id);
    if (enabled) {
      this.isSkeletonMode = true;
    } else if (this.isSkeletonMode) {
      this.isSkeletonMode = false;
      // HACK
      // HACK
      // HACK
      // HACK
      // HACK
      // HACK
      // HACK
      // Next lines is commented out because it causes issues with skeleton views and corresponding regular views (Rectangle, etc.)
      // The reason is that the SkeletonRectangle and Rectangle use the same renderer. Next time the Rectangle/SkeletonRectangle is mounted, it will try to use the renderer, which isn't reinitialized properly.
      // for (const child of this.children) {
      //   child.release();
      // }
    }
  }

  protected createRenderer(): R {
    return this.reserveRenderer('Group') as R;
  }

  addSubView(view: IHosannaView<ViewState>) {
    this.insertSubView(view);
  }


  /**
   * @param view - The view to be added as a subview.
   * @param index - index of the child in the parent view, -1 means add to end
   * @returns
   */
  insertSubView(view: IHosannaView<ViewState>, index = -1) {

    // eslint-disable-next-line @hosanna-eslint/no-ihs-identifiable-binary-comparison
    if (view === this) {
      console.error('View cannot add itself as a subview');
      return;
    }
    const id = view.id;
    const existingSubView = this.subViewsById[id];
    if (existingSubView) {
      if (view._hid === existingSubView._hid) {
        return;
      }
      console.warn(
        `[BaseView] WARNING — DANGER / UNEXPECTED: A DIFFERENT VIEW INSTANCE IS REPLACING AN EXISTING SUBVIEW BECAUSE BOTH USE THE SAME ID ("${id}"). ` +
        'THIS CAN BREAK FOCUS, LAYOUT, AND getSubView LOOKUPS. PAY CLOSE ATTENTION IF YOU SEE THIS — ENSURE VIEW IDS ARE UNIQUE.',
      );
      // Different view instance with the same id — replace old with new (honor caller `index` like a fresh insert)
      const oldIndex = this.subViews.indexOf(existingSubView);
      existingSubView.viewOwner = undefined as unknown as IHosannaView<ViewState>;

      let insertAt: number;
      if (oldIndex === -1) {
        insertAt = index === -1 ? this.subViews.length : Math.max(0, Math.min(index, this.subViews.length));
        this.subViews.splice(insertAt, 0, view as BaseView<ViewState, ISGNGroup>);
      } else {
        this.subViews.splice(oldIndex, 1);
        insertAt = this.resolveInsertIndexAfterReplacingAt(oldIndex, index, this.subViews.length);
        this.subViews.splice(insertAt, 0, view as BaseView<ViewState, ISGNGroup>);
      }
      this.subViewsById[id] = view as BaseView<ViewState, ISGNGroup>;
      (view as BaseView<ViewState, ISGNGroup>).viewOwner = this;
      this.subViewsChanged = this.compositeView;
      this.invalidateLayout();
      return;
    }
    if (index === -1) {
      this.subViews.push(view as BaseView<ViewState, ISGNGroup>);
    } else {
      this.subViews.splice(index, 0, view as BaseView<ViewState, ISGNGroup>);
    }
    this.subViewsById[id] = view as BaseView<ViewState, ISGNGroup>;
    (view as BaseView<ViewState, ISGNGroup>).viewOwner = this;

    this.subViewsChanged = this.compositeView;
    this.invalidateLayout();
  }


  removeSubView(view: IHosannaView<ViewState>) {
    const id = view.id;
    const existingSubView = this.subViewsById[id];

    if (existingSubView) {
      if (existingSubView._hid !== view._hid) {
        console.warn('removeSubView: view _hid mismatch for id "', id, '", ignoring');
        return;
      }
      delete this.subViewsById[id];
      const index = this.subViews.indexOf(view as BaseView<ViewState, ISGNGroup>);
      if (index !== -1) {
        view.viewOwner = undefined;
        this.subViews.splice(index, 1);
        this.subViewsChanged = this.compositeView;

        if (view.parent) {
          view.parent.removeChild(view);
        }
      } else {
        console.warn('Could not find subview to remove');
      }
    }
  }

  isDescendantOf(view: IHosannaView<ViewState>): boolean {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let currentView: BaseView<ViewState> | undefined = this;
    while (currentView) {
      // eslint-disable-next-line @hosanna-eslint/no-ihs-identifiable-binary-comparison
      if (currentView === view) return true;
      currentView = currentView.parent as BaseView<ViewState>;
    }
    return false;
  }

  onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    // Aggregate views inflate a pushed ViewStruct before attaching its root.
    // Composite descendants are therefore built while this view has no
    // renderer, leaving their renderers under the node-pool holder. Remember
    // those descendants so they can be reparented as soon as our renderer
    // exists. Normal declarative mounting has no prebuilt children here.
    const prebuiltChildren = this.children.filter((child) => child.renderer !== undefined);
    this.renderer = this.createRenderer();
    // hs:disable-next-line HS-1104
    if (parent.addSubView !== undefined && childIndex === -1) {
      parent.addSubView(this);
      // hs:disable-next-line HS-1104
    } else if (parent.insertSubView !== undefined && childIndex >= 0) {
      // parent.insertSubView(this, undefined, childIndex);
      parent.insertSubView(this, childIndex);
    }
    this.addRendererToParentViewRenderer(this.parent, childIndex);
    for (const child of prebuiltChildren) {
      const mountedIndex = this.children.indexOf(child);
      if (mountedIndex >= 0) {
        child.addRendererToParentViewRenderer(this, mountedIndex);
        // Detached aggregate roots can build layout-owning children (for
        // example SafeArea) before either renderer has a real parent. Queue
        // their first mounted layout now that scene/device metrics can be
        // resolved against the live hierarchy.
        child.invalidateLayout();
      }
    }
    this.applyLayoutStateToNativeRenderer(this.pendingState);
    //TODO I should set that I'm mounted here, surely!!?; but I cannot
    this.bindViewModel();
  }

  addRendererToParentViewRenderer(parent: IHosannaView<ViewState> | undefined, childIndex = -1) {
    if (this.renderer) {
      const parentNode = parent?.renderer;
      if (parentNode) {
        if (childIndex === -1) {
          parentNode.appendChild(this.renderer);
        } else {
          parentNode.insertChild(this.renderer, childIndex);
        }
      }
    }

    if (this.isDirty) {
      //FIXME - Tgis is getting called a LOT while building view
      // console.debug('Mounted view was dirty, registering for invalidation', this.constructor.name, this.id);
      this.viewManager.invalidateViewState(this);
    }
  }

  onUnmount(): void {
    this.releaseViewModel();
    this.cancelActiveViewDrag();
    if (this.parent) {
      this.parent.removeSubView(this);
      this.parent = undefined;
    }
    if (this.renderer) {
      this.releaseRenderer();
    }
    this.viewPhase = ViewPhase.Unmounted;
  }

  render(changes: Partial<T>): void {
    if (!this.renderer) {
      return;
    }

    // PERF: Build update object directly instead of spreading and deleting
    // This avoids allocating a new object just to remove a few keys
    const updateFields: Record<string, unknown> = { id: this._hid };

    // Copy only the fields we want to send to the renderer
    // Skip: style, styleKey, translation, width, height (handled by layout)
    for (const key in changes) {
      if (key !== 'style' && key !== 'styleKey' && key !== 'translation' && key !== 'width' && key !== 'height') {
        updateFields[key] = (changes as JsonData)[key];
      }
    }

    this.excludeAnimatedRendererFields(updateFields);
    this.renderer.update(updateFields);
  }

  private excludeAnimatedRendererFields(fields: Record<string, unknown>): void {
    const transition = this.activeAnimation;
    if (!transition) return;
    for (const field in fields) {
      if (transition.ownsField(this as unknown as BaseView<ViewState>, field)) delete fields[field];
    }
  }

  /** @internal Reconcile remaining presentation after an explicit value cancels a transition. */
  invalidateAnimationPresentation(): void {
    this.isDirty = true;
    this.viewManager.invalidateViewState(this);
  }

  //sets the entire state
  setState(state: Partial<T>): void {
    for (const field in state) {
      //TODO consider separate layoutstate
      if (layoutFields[field]) {
        this.setLayoutField(field as keyof T, state[field] as T[keyof T]);
      } else if ((field as string) === 'viewModel') {
        this.adoptViewModel(state[field] as unknown as HsViewModel | undefined);
        this.setField(field as keyof T, state[field] as T[keyof T]);
      } else if (this.decoratedObservables?.[field]) {
        this.updateObservable(field, state[field] as HsObservable);
        this.setField(field as keyof T, state[field] as T[keyof T]);
      } else {
        this.setField(field as keyof T, state[field] as T[keyof T]);
      }
    }
  }

  markStateDirtyForViewManager(): void {
    this.isDirty = true;
  }

  invalidateLayout(): void {
    this.isLayoutDirty = true;
    if (this.parent) {
      //why not the parent?
      this.viewManager.invalidateViewLayout(this);
    }
  }

  invalidateParentLayout(): void {
    if (this.parent) {
      this.viewManager.invalidateViewLayout(this.parent);
      if (this.viewOwner) {
        this.viewManager.invalidateViewLayout(this.viewOwner);
      } else {
        console.warn('No view owner to invalidate layout, when parent was present');
      }
    }
  }

  /**
   * Sets which direct child this composite prefers on the next focus cascade, or moves focus to that child
   * if this view is already in the focus chain.
   *
   * - `First` / `Last`: first or last direct child in `children` order with `canReceiveFocus && visible`.
   * - `Default`: clears `focusedChildId` only (next cascade uses `getInitialFocusId()`); does not call `setFocus`.
   * - `Specific`: same behavior as {@link setFocusedSubview} for a known child id.
   */
  requestFocusedChild(target: ChildFocusTarget, childId?: string): void {
    if (target === ChildFocusTarget.Specific) {
      if (!childId) {
        console.error('requestFocusedChild(ChildFocusTarget.Specific) requires childId');
        return;
      }
      this.applyFocusedChildResolution(childId);
      return;
    }
    if (target === ChildFocusTarget.Default) {
      this.focusedChildId = undefined;
      return;
    }
    if (target === ChildFocusTarget.First) {
      const id = this.resolveFirstFocusableDirectChildId();
      if (!id) {
        console.debug('requestFocusedChild(First): no focusable direct child');
        return;
      }
      this.applyFocusedChildResolution(id);
      return;
    }
    if (target === ChildFocusTarget.Last) {
      const id = this.resolveLastFocusableDirectChildId();
      if (!id) {
        console.debug('requestFocusedChild(Last): no focusable direct child');
        return;
      }
      this.applyFocusedChildResolution(id);
      return;
    }
  }

  /**
   * First direct child id in layout order that can receive focus and is visible.
   */
  private resolveFirstFocusableDirectChildId(): string | undefined {
    for (const child of this.children) {
      if (child.canReceiveFocus && child.visible) {
        return child.id;
      }
    }
    return undefined;
  }

  /**
   * Last direct child id in layout order that can receive focus and is visible.
   */
  private resolveLastFocusableDirectChildId(): string | undefined {
    for (let i = this.children.length - 1; i >= 0; i--) {
      const child = this.children[i];
      if (child?.canReceiveFocus && child.visible) {
        return child.id;
      }
    }
    return undefined;
  }

  /**
   * Applies a resolved child id: `setFocus` when in the focus chain, else stores `focusedChildId`.
   */
  private applyFocusedChildResolution(resolvedId: string): void {
    const child = this.getViewById(resolvedId);
    if (!child) {
      console.error(`Could not find subView with ID: ${resolvedId}`);
      return;
    }
    if (this.isInFocusChain()) {
      this.focusManager.setFocus(child);
    } else {
      console.debug('View is not in focus chain, cannot set focus on child view');
      this.focusedChildId = resolvedId;
    }
  }

  /**
   * Sets the focused child view by its ID.
   *
   * @param id - The ID of the subView to focus.
   *
   * This method atttempts to set focus on the subview with the id provided
   * If a child view with the given ID exists, it sets the focus on that child view using the focus manager.
   * If no child view with the given ID is found, it logs an error message to the console.
   */
  protected setFocusedSubview(id: string) {
    if (id) {
      this.requestFocusedChild(ChildFocusTarget.Specific, id);
    }
  }

  notifyOnFocusedChildChange(event: FocusChildChangeEvent) {
    //TODO will this be different for the view owner?
    if (event.isOwner) {
      this.focusedChildId = event.focusTarget.id;
    } else {
      this.focusedChildId = event.view.id;
    }
    if (this.viewModel) {
      this.reportViewModelFocus();
    }
    if (this.eventHandlers['onFocusedChildChange']) {
      this.eventHandlers['onFocusedChildChange'](event);
    }
  }

  containsChild(child: IHosannaView<ViewState>): boolean {
    const existingChild = this.childrenById[child.id];
    if (existingChild && existingChild._hid === child._hid) {
      return true;
    }

    for (const otherChild of this.children) {
      if (otherChild.containsChild(child)) {
        return true;
      }
    }
    const existingSubView = this.subViewsById[child.id];
    return existingSubView !== undefined && existingSubView._hid === child._hid;
  }

  protected notifyResize() {
    if (this.eventHandlers['onResize']) {
      this.eventHandlers['onResize']({
        width: this.calculatedWidth,
        height: this.calculatedHeight,
        view: this,
      });
    }
  }

  canChangeOrientation(_event: HosannaOrientationChangeEvent): boolean {
    return true;
  }

  onWillChangeOrientation(_event: HosannaOrientationChangeEvent): void {
    // Override in views that need to prepare for orientation changes.
  }

  onDidChangeOrientation(_event: HosannaOrientationChangeEvent): void {
    // Override in views that need to react after orientation changes.
  }

  protected getInitialFocusId() {
    if (this.initialFocusId) {
      return this.initialFocusId;
    } else if (this.children[0]?.id !== undefined) {
      return this.children[0]?.id;
    } else if (this.children[0]?.pendingState.id !== undefined) {
      return this.children[0]?.pendingState.id;
    }
    return undefined;
    //This is not so efficient - better to do as an if statement.
    // return this.initialFocusId || this.children[0]?.id || this.children[0]?.pendingState.id;
  }

  isInFocusChain(): boolean {
    return this._isInFocusChain;
  }

  getCustomData<T>(): T {
    return this.customData as T;
  }

  getSubView<T extends IHosannaView<ViewState>>(id: string, isDeepSearch = false): T | undefined {
    // Try direct lookup first
    const direct = this.subViewsById[id] as unknown as T;
    if (direct !== undefined) {
      return direct;
    }
    // If not found and deep search requested, search recursively in all subViews
    if (isDeepSearch) {
      for (const key in this.subViewsById) {
        const subView = this.subViewsById[key];
        if (subView) {
          const found = subView.getSubView<T>(id, true);
          if (found) return found;
        }
      }
    }
    return undefined;
  }

  getChildView<T extends IHosannaView<ViewState>>(id: string): T | undefined {
    //return the sugView that has matching id
    // return this.children.find((v) => v.id === id || v.pendingState.id === id) as unknown as T;
    return this.childrenById[id] as unknown as T;
  }

  getSubViewRenderer<T extends ISGNGroup>(id: string): T | undefined {
    return this.getSubView(id)?.renderer as T;
  }

  protected getFocusedIndex(): number {
    // return this.children.findIndex((v) => v.isFocused);
    return this.subViews.findIndex((v) => v.isFocused);
  }

  protected getSubViewIndex(subView: IHosannaView<ViewState>): number {
    return this.subViews.findIndex((v) => v._hid === subView._hid);
  }

  protected getChildIndex(child: IHosannaView<ViewState>): number {
    return this.children.findIndex((v) => v._hid === child._hid);
  }

  findNextFocusableView(direction: number, event: INextFocusResolutionEvent): IFocusable | undefined {
    let index = this.getChildIndex(event.previousView as IHosannaView<ViewState>);
    if (index === -1) {
      index = 0;
    }

    while (index >= 0 && index < this.children.length) {
      index += direction;

      const nextView = this.children[index];
      if (nextView && nextView.canReceiveFocus && nextView.visible) {
        return nextView;
      }
    }

    return undefined;
  }

  protected makeDirty(field: string): void {
    if (!this.dirtyFields[field]) {
      this.dirtyFields[field] = true;
    }
    if (!this.isDirty) {
      this.isDirty = true;
      // make all children dirty that are affected by this state change?.. or..
      // wait for all state changes, then go find out what children are affected by the state changes
      // ?? thoughts - coz we can optimize this later..
    }
    // A view can already be dirty but not currently queued, for example after a parent
    // reconciliation updates pending state on a reused child. ViewManager dedupes this call.
    if (this.parent) {
      this.viewManager.invalidateViewState(this);
    }
  }

  /**
   * Override hook for when a field becomes dirty.
   * This method is called when a field is marked as dirty.
   * It can be used to perform additional actions when a field becomes dirty, before the view is fully invalidated.
   * @param field - The field that became dirty.
   */

  protected reserveRenderer(subType: string): INativeRenderer {
    if (!this.nodePool) {
      const errorMsg = `[BaseView.reserveRenderer] nodePool is undefined! This usually means the IoC container hasn't been initialized yet. ` +
        `Make sure hackBaseAppDependencies() is called before creating BaseApp instances. ` +
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        `Current __hs_container: ${(AppUtils.instance as any).__hs_global?.__hs_container ? 'exists' : 'undefined'}, ` +
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        `nodePool in container: ${(AppUtils.instance as any).__hs_global?.__hs_container?.nodePool ? 'exists' : 'undefined'}`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }
    const renderer = this.nodePool.get<ISGNNode>(subType);
    renderer.id = this._hid;
    // Web: pooled nodes were unmounted on release (div cleared). Remount so SG nodes are usable
    // before this.renderer setter runs (e.g. createRenderer appends children). Idempotent with setter.
    hs_native_roku('return renderer');
    const webRenderer = renderer as unknown as { div?: unknown; mount?: () => void };
    // hs:disable-next-line HS-1103
    if (!webRenderer.div && typeof webRenderer.mount === 'function') {
      webRenderer.mount();
    }
    return renderer;
  }

  /**
   * Releases this view's primary native renderer (this.renderer) to the node pool.
   * Calls onReleaseRenderer first for teardown (e.g. unobserve), then nodePool.release.
   * Only runs onReleaseRenderer when renderer is defined; overrides may treat `renderer` as non-null.
   */
  protected releaseRenderer(): void {
    this.activeAnimation?.releaseView(this as unknown as BaseView<ViewState>);
    const renderer = this.renderer;
    if (renderer === undefined) {
      return;
    }
    this.onReleaseRenderer(renderer);
    this.nodePool.release(renderer as ISGNNode);
    this.renderer = undefined;
  }

  /**
   * Transfers renderer lifetime to a subclass without unmounting or pooling it.
   * The recipient must eventually unmount and release the returned renderer.
   */
  protected detachRenderer(): R | undefined {
    this.activeAnimation?.releaseView(this as unknown as BaseView<ViewState>);
    const renderer = this._renderer;
    this._renderer = undefined;
    // hs:exclude-from-platform roku
    if (renderer) renderer.boundView = undefined;
    return renderer;
  }

  /**
   * Releases an additional pooled node that is not this.renderer (e.g. extra groups from createRenderer).
   */
  protected releasePooledNode(node: INativeRenderer): void {
    this.nodePool.release(node as ISGNNode);
  }

  protected onReleaseRenderer(_renderer: R): void {
    //override me
  }

  /*******************************************************************
   * Focus Management
   *******************************************************************/

  //FIXME - HIDE THIS FROM PEOPLE!
  /**
   * DO NOT CALL THIS METHOD DIRECTLY
   * DO NOT OVERRIDE IT
   *
   */
  onFocus(): void {
    if (this.viewPhase === ViewPhase.Initial) {
      console.debug(`onFocus called for ${this.id} but viewPhase is Initial (not mounted yet), deferring focus. Setting isFocusPending=true`);
      //we are not on stage yet;
      this.isFocusPending = true;
      return;
    }

    console.debug(`onFocus processing for ${this.id}, viewPhase: ${this.viewPhase}, viewStatus: ${this.activeViewStatus}, isFocusPending: ${this.isFocusPending}`);
    this.isFocusPending = false;
    this.updateViewStatus(ViewStatus.Focused);
    //override this
    if (this.canReceiveNativeFocus && this.renderer) {
      console.debug(`Setting native focus on renderer for ${this.id}`);
      //Set native focus
      this.renderer.setFocus(true);
    }

    if (!this.compositeView) {
      console.debug(`${this.id} is a leaf view, calling onFocus handler`);
      const focusEvent = {
        nextFocusId: '',
        view: this,
      };
      // I have no chidren, focus will nto cascade anymore
      if (this.eventHandlers['onFocus']) {
        this.eventHandlers['onFocus'](focusEvent);
      }

      this.onDidFocus();
      return;
    }

    console.debug(`${this.id} is a composite view, calling onFocus handler and cascading focus to children`);
    //We are a focus Group, so one of our children
    //Will get the focus!
    const focusEvent = {
      nextFocusId: this.focusedChildId ? this.focusedChildId : this.getInitialFocusId(),
      view: this,
    };
    if (this.eventHandlers['onFocus']) {
      console.debug(`Calling onFocus handler for ${this.id} with nextFocusId: ${focusEvent.nextFocusId}`);
      //Give the view a chance to change the focus
      this.eventHandlers['onFocus'](focusEvent);
    }

    if (focusEvent.nextFocusId) {
      console.debug(`Cascading focus from ${this.id} to child: ${focusEvent.nextFocusId}`);
      this.restoreFocus(focusEvent.nextFocusId);
    } else {
      console.warn(`No focusable child found during onFocus for view: ${this.id}`);
    }

    this.onDidFocus();
  }

  /**
   * Called after a focus request has been committed for this mounted view.
   * Override this method for application side effects that must not run while
   * focus is deferred during the initial view phase.
   */
  protected onDidFocus(): void {
    // Override this method to react after focus has been committed.
  }

  protected updateViewStatus(viewStatus: ViewStatus) {
    console.debug(`updateViewStatus to ${viewStatus} for ${this.id}, current viewStatus: ${this.activeViewStatus}`);
    if (this.activeViewStatus !== viewStatus) {
      this.activeViewStatus = viewStatus;
      this.applyActiveStyleDictionary();
    }
  }

  protected restoreFocusToFocusedChildId() {
    if (this.focusedChildId) {
      const child = this.getViewById(this.focusedChildId) as IHosannaView<ViewState>;
      // const child: IFocusable = this.viewOwner.getSubView(this.focusedChildId) as IFocusable;
      if (child !== undefined && child.canReceiveFocus && child.visible) {
        console.debug('restoring focus to', child.id);
        this.focusManager.setFocus(child);
        return true;
      }
    }
    return false;
  }

  protected getViewToRestoreFocusTo() {
    if (this.focusedChildId) {
      // const child: IFocusable = this.viewOwner.getSubView(this.focusedChildId) as IFocusable;
      const child = this.getViewById(this.focusedChildId) as IHosannaView<ViewState>;
      if (child !== undefined && child.canReceiveFocus && child.visible) {
        return child;
      }
    }
    return false;
  }

  private getViewById<T extends IHosannaView<ViewState>>(id: string): T | undefined {
    //TODO optimize this
    let view = this.getSubView(id);
    if (!view) {
      view = this.getChildView(id);
    }
    return view as T;
  }

  protected restoreFocus(nextFocusId: string) {
    if (nextFocusId) {
      let child = this.getViewById(nextFocusId) as IHosannaView<ViewState>;
      if (child !== undefined && child.canReceiveFocus === true && child.visible === true) {
        console.debug('restoring focus to', child.id);
        this.focusManager.setFocus(child)

      } else {
        console.warn('there was no previous view to restore focus to');
        child = this.findNextFocusable({ direction: Direction.None, originView: this, previousView: this }) as IHosannaView<ViewState>;

        if (child) {
          console.debug('restoring focus to', child.id);
          this.focusManager.setFocus(child);
          return child;
        } else {
          //No child with the id, so we will try to find the next focusable view among the subviews
          for (const subView of this.subViews) {
            if (subView.canReceiveFocus && subView.visible) {
              console.debug('restoring focus to subview', subView.id);
              this.focusManager.setFocus(subView);
              return subView;
            }
          }
          console.warn('No focusable child found');
        }
      }
    }
  }

  resolveFocusEntryTarget(event: INextFocusResolutionEvent): IFocusable | undefined {
    if (this.getFocusEntryStrategy() !== GroupFocusEntryStrategy.Nearest) {
      return undefined;
    }
    return this.findNearestFocusableDescendant(event);
  }

  private getFocusEntryStrategy(): GroupFocusEntryStrategy | undefined {
    return (this as unknown as { focusEntryStrategy?: GroupFocusEntryStrategy }).focusEntryStrategy;
  }

  protected findNearestFocusableDescendant(event: INextFocusResolutionEvent): IFocusable | undefined {
    const originView = event.originView as IHosannaView<ViewState> | undefined;
    if (!originView) {
      return undefined;
    }

    let originBounds: I2DRectangle;
    try {
      originBounds = originView.getBoundsInApp();
    } catch (_error) {
      return undefined;
    }

    let directionalBest = this.findNearestDirectChild(originBounds, event.direction, true, originView);
    if (!directionalBest) {
      directionalBest = this.findNearestDirectChild(originBounds, event.direction, false, originView);
    }
    if (!directionalBest) {
      return undefined;
    }

    const nested = directionalBest.resolveFocusEntryTarget?.(event);
    return nested ?? directionalBest;
  }

  private findNearestDirectChild(
    originBounds: I2DRectangle,
    direction: Direction,
    requireDirection: boolean,
    originView: IHosannaView<ViewState>
  ): BaseView<ViewState, ISGNGroup> | undefined {
    let closest: BaseView<ViewState, ISGNGroup> | undefined;
    // eslint-disable-next-line @hosanna-eslint/no-infinity-usage
    let minDistance = Infinity;

    for (const child of this.children) {
      const origin = originView as unknown as { isDescendantOf?: (view: BaseView<ViewState>) => boolean };
      if (!child.canReceiveFocus || !child.visible || origin.isDescendantOf?.(child)) {
        continue;
      }
      const childBounds = child.getBoundsInApp();
      if (requireDirection && !this.isBoundsInDirection(originBounds, childBounds, direction)) {
        continue;
      }
      const distance = this.calculateBoundsCenterDistance(originBounds, childBounds);
      if (distance < minDistance) {
        minDistance = distance;
        closest = child;
      }
    }

    return closest;
  }

  private isBoundsInDirection(fromBounds: I2DRectangle, toBounds: I2DRectangle, direction: Direction): boolean {
    switch (direction) {
      case Direction.Left:
        return toBounds.x + toBounds.width <= fromBounds.x;
      case Direction.Right:
        return toBounds.x >= fromBounds.x + fromBounds.width;
      case Direction.Up:
        return toBounds.y + toBounds.height <= fromBounds.y;
      case Direction.Down:
        return toBounds.y >= fromBounds.y + fromBounds.height;
      default:
        return false;
    }
  }

  private calculateBoundsCenterDistance(bounds1: I2DRectangle, bounds2: I2DRectangle): number {
    const center1X = bounds1.x + bounds1.width / 2;
    const center1Y = bounds1.y + bounds1.height / 2;
    const center2X = bounds2.x + bounds2.width / 2;
    const center2Y = bounds2.y + bounds2.height / 2;
    return Math.sqrt(Math.pow(center1X - center2X, 2) + Math.pow(center1Y - center2Y, 2));
  }

  //FIXME - HIDE THIS FROM PEOPLE!
  /**
   * DO NOT CALL THIS METHOD DIRECTLY
   * DO NOT OVERRIDE IT
   *
   */
  onBlur(): void {
    console.debug(`onBlur processing for ${this.id}, _isInFocusChain: ${this._isInFocusChain}, viewStatus: ${this.activeViewStatus}`);
    this.isFocusPending = false;
    if (this.canReceiveNativeFocus && this.renderer) {
      console.debug(`Removing native focus from renderer for ${this.id}`);
      this.renderer.setFocus(false);
    }
    this.updateViewStatus(ViewStatus.Normal);
    //override this
    if (this.eventHandlers['onBlur']) {
      console.debug(`Calling onBlur handler for ${this.id}`);
      this.eventHandlers['onBlur']();
    } else {
      console.debug(`No onBlur handler registered for ${this.id}`);
    }
  }

  /**
   * This method is called when the subviews of this view change.
   * It can be used by composite views to see if a view needs focusing or not.
   */
  protected onChildrenChanged(forced: boolean = false) {
    if (this.isFocused || forced) {
      const nextFocusId = this.getInitialFocusId();
      console.debug(`I am ${this.constructor.name}.${this.id} and my subviews have changed, while I was focused: ${nextFocusId}`);
      if (nextFocusId) {
        console.debug(`restoring focus to ${nextFocusId}`);
        this.restoreFocus(nextFocusId);
      } else if (forced) {
        //no other view to set focus, foucsing back on us
        this.focusManager.setFocus(this);
      }

    }
  }

  /**
   * This method is called when the subviews of this view change.
   */
  protected onSubViewsChanged() {

  }

  /**
   * Default animation provider mapping for simple properties.
   * By default, maps 'opacity' to the base renderer's 'opacity' field.
   * Views can override to provide richer mappings.
   */
  getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | undefined {
    if (this.renderer) {
      return [{ renderer: this.renderer, field: prop }];
    }
    return [];
  }

  /**
   * Convenience: animate logical properties across this view's subtree.
   * @param anims - Animation specification mapping view IDs to their target property values
   * @param duration - Animation duration in milliseconds
   * @param onCompleted - Optional callback invoked when animation completes
   * @param options - Extra animation options; `duration` and `useCurrentState` here are ignored (see {@link HosannaViewAnimator.animateViews}).
   */
  animateViews(
    anims: AnimationSpec,
    duration: number,
    onCompleted?: () => void,
    options?: Partial<AnimationOptions>
  ): HosannaViewAnimator {
    return HosannaViewAnimator.animateViews(this as unknown as BaseView<ViewState>, anims, duration, onCompleted, options);
  }

  findNextFocusable(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    console.debug('F >>> BaseView >>> 1');
    if (this.eventHandlers['onFindNextFocusable']) {
      console.debug('F >>> BaseView >>> 2')
      return this.eventHandlers['onFindNextFocusable'](event);
    } else {
      console.debug('F >>> BaseView >>> 3')
      return this.findNextFocusableUsingFocusMap(event.direction);
    }
  }

  protected findNextFocusableUsingFocusMap(direction: Direction): IFocusable | NextViewFocus | undefined {
    if (this.state.nextFocusMap) {
      const mapTarget = this.state.nextFocusMap[direction] ?? this.state.nextFocusMap['default'];
      if (mapTarget && mapTarget !== NextViewFocus.Exit && mapTarget !== NextViewFocus.Maintain && mapTarget !== NextViewFocus.None) {
        const view = this.viewOwner?.getSubView(mapTarget);
        if (view && view.canReceiveFocus && view.visible) {
          return view;
        }
      } else {
        return mapTarget as NextViewFocus;
      }
    } else {
      return undefined;
    }
  }

  findNextFocusableViewByDirection(event: INextFocusResolutionEvent): IFocusable | NextViewFocus | undefined {
    let nextView: IFocusable | NextViewFocus | undefined = this.findNextFocusable(event);
    if (nextView) {
      return nextView;
    }

    let parentView = this.parent as BaseView<ViewState>;
    while (parentView) {
      nextView = parentView.findNextFocusable(event);
      if (nextView) {
        return nextView;
      }
      parentView = parentView.parent as BaseView<ViewState>;
    }

    return undefined;
  }

  onInputEvent(keyEvent: HsInputEvent): void {
    const vm = this.viewModel;
    if (vm && (keyEvent.isKeyPress === true || keyEvent.isKeyRelease === true)) {
      // Focused controls saw the key first; the model is next, then this view.
      if (vm.onKey(keyEvent.key as string, keyEvent.isKeyPress === true)) {
        keyEvent.preventDefault = true;
        return;
      }
    }
    if (this.eventHandlers['onInputEvent']) {
      keyEvent.target = this;
      this.eventHandlers['onInputEvent'](keyEvent);
    }
  }

  get isDragActive(): boolean {
    return this.activeDragEvent !== undefined;
  }

  getDragController(): DragController | undefined {
    return typeof this.eventHandlers['onDragStart'] === 'function' ? this : undefined;
  }

  beginDrag(event: DragEvent): boolean {
    if (this.isDragActive) {
      this.cancelDrag(event);
    }
    const startHandler = this.eventHandlers['onDragStart'] as DragStartHandler | undefined;
    if (!startHandler) return false;

    const activeEvent = { ...event, view: this, type: 'drag' as const, phase: 'start' as const, cancelled: false };
    const startResult = startHandler(activeEvent);
    if (typeof startResult === 'boolean' && !startResult) return false;

    this.activeDragEvent = activeEvent;
    this.activeDragUpdateHandler = this.eventHandlers['onDragUpdate'] as DragUpdateHandler | undefined;
    this.activeDragEndHandler = this.eventHandlers['onDragEnd'] as DragEndHandler | undefined;
    return true;
  }

  updateDrag(event: DragEvent): void {
    if (!this.activeDragEvent) return;
    this.copyDragEvent(event, 'update', false);
    this.activeDragUpdateHandler?.(this.activeDragEvent);
  }

  endDrag(event: DragEvent): void {
    this.finishViewDrag(event, 'end', false);
  }

  cancelDrag(event: DragEvent): void {
    this.finishViewDrag(event, 'cancel', true);
  }

  private finishViewDrag(event: DragEvent, phase: 'end' | 'cancel', cancelled: boolean): void {
    if (!this.activeDragEvent) return;
    this.copyDragEvent(event, phase, cancelled);
    const activeEvent = this.activeDragEvent;
    const endHandler = this.activeDragEndHandler;
    this.activeDragEvent = undefined;
    this.activeDragUpdateHandler = undefined;
    this.activeDragEndHandler = undefined;
    endHandler?.(activeEvent);
  }

  private copyDragEvent(event: DragEvent, phase: DragEvent['phase'], cancelled: boolean): void {
    const activeEvent = this.activeDragEvent;
    if (!activeEvent) return;
    activeEvent.phase = phase;
    activeEvent.sceneX = event.sceneX;
    activeEvent.sceneY = event.sceneY;
    activeEvent.startSceneX = event.startSceneX;
    activeEvent.startSceneY = event.startSceneY;
    activeEvent.frameDeltaX = event.frameDeltaX;
    activeEvent.frameDeltaY = event.frameDeltaY;
    activeEvent.totalDeltaX = event.totalDeltaX;
    activeEvent.totalDeltaY = event.totalDeltaY;
    activeEvent.velocityX = event.velocityX;
    activeEvent.velocityY = event.velocityY;
    activeEvent.timestamp = event.timestamp;
    activeEvent.sourceAdapter = event.sourceAdapter;
    activeEvent.pointerId = event.pointerId;
    activeEvent.pointerType = event.pointerType;
    activeEvent.cancelled = cancelled;
  }

  private cancelActiveViewDrag(): void {
    const activeEvent = this.activeDragEvent;
    if (!activeEvent) return;
    this.cancelDrag(activeEvent);
  }


  /*******************************************************************
   * IReusable implementation
   *******************************************************************/

  recycle(initialState: T) {
    this.pendingState = { ...this.pendingState, ...initialState };
    this.state.isSkeleton = false;
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, true);
    }
  }

  /**
   * Called by InstancePool.get() before a pooled instance is handed out.
   * Restores the view to a construction-equivalent state so that stale
   * lifecycle data (focus, viewStatus, old text, dirty flags, etc.) from
   * the previous owner does not bleed into the new one.
   *
   * Class-default @state values (captured on first construction into the
   * InstancePool per-class-name registry) are placed into `pendingState`
   * with `state` left empty — matching a freshly-constructed view.  This guarantees that every subsequent
   * `setField` call (in `applyInitialState`) detects a difference
   * against the empty `state` and pushes the value into `pendingState`,
   * so `applyLayoutStateToNativeRenderer` applies ALL layout props
   * (opacity, visible, translation, …) to the newly-acquired renderer
   * even when the logical value equals the class default.
   */
  onWillReuse(): void {
    this.activeAnimation?.releaseView(this as unknown as BaseView<ViewState>);
    this.recycleViewModel();
    this.cancelActiveViewDrag();
    const className = this._cacheKey;
    const classDefaults = (
      className !== '' && className !== undefined
        ? this.instancePool.getClassDefaults(className)
        : undefined
    ) as Partial<T> | undefined;
    this.state = {} as T;
    this.pendingState = classDefaults ? { ...classDefaults } : {};
    this.isDirty = false;
    this._viewPhase = ViewPhase.Initial;
    this.isLayoutDirty = false;
    this.activeViewStatus = ViewStatus.Normal;
    this.activeStyleViewStatus = ViewStatus.Normal;
    this.activeStyleDictionary = undefined;
    this.activeStyleKey = undefined;
    this.activeStyle = undefined;
    this.initialFocusId = '';
    this._isInFocusChain = false;
    this.isReconcilingChildren = false;
    this.pendingFocusRecoveryAfterReconcile = false;
    this.isFocused = false;
    this.isFocusPending = false;
    this.isPresented = false;
    this.focusedChildId = undefined;
    this.calculatedX = 0;
    this.calculatedY = 0;
    this.calculatedWidth = 0;
    this.calculatedHeight = 0;
    this._rendereredTranslationValue = [0, 0];
    this.subViewsChanged = false;
    this.childrenChanged = false;
    this.isWaking = false;
    this.partialRendererHibernatedState = {};
    this.activeAnimation = undefined;
    this.aggregateView = undefined;
    this.errors = [];
    this.dirtyFields = {};
    this.eventHandlers = {};
    this.staticType = ViewStaticType.None;
    this.releasedStructsThisBatch = undefined;
    this.isSkeletonMode = false;
    this.nextViewId = 0;
    this.__isMemoizedStateValid = false;
    this.focusId = '';

    this.subViews = [];
    this.subViewsById = {};
    this.children = [];
    this.childrenById = {};
    this.parent = undefined;
    this.viewOwner = undefined as unknown as IHosannaView<ViewState>;

    if (__ROKU__) {
      hs_native_roku('hs_closure_release(m)');
    }
    if (!__ROKU__) {
      releaseViewClosures(this);
    }

    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, true);
    }
  }

  protected clearReleasedReferences(): void {
    this.activeAnimation?.releaseView(this as unknown as BaseView<ViewState>);
    this.activeAnimation = undefined;
    const stateAudioGuideItem = (this.state as ViewState | undefined)?.audioGuideItem;
    if (stateAudioGuideItem && typeof stateAudioGuideItem === 'object') {
      stateAudioGuideItem.origin = undefined;
    }
    const pendingAudioGuideItem = (this.pendingState as ViewState | undefined)?.audioGuideItem;
    if (pendingAudioGuideItem && typeof pendingAudioGuideItem === 'object') {
      pendingAudioGuideItem.origin = undefined;
    }
    this.state = { id: '', isSkeleton: false } as T;
    this.pendingState = {} as Partial<T>;
    this.parent = undefined;
    this.viewOwner = undefined as unknown as IHosannaView<ViewState>;
    this.aggregateView = undefined;
    this.eventHandlers = {};
    this.activeStyle = undefined;
    this.activeStyleDictionary = undefined;
    this.activeStyleKey = undefined;
    if (this.errors.length > 0) {
      this.viewManager?.unregisterControlWithError?.(this);
      this.errors = [];
    }
    this.dirtyFields = {};
    this.partialRendererHibernatedState = {};
    this.releasedStructsThisBatch = undefined;
    if (!this.disposesViewModelOnUnmount) {
      this.viewModel = undefined;
    }
    if (__ROKU__) {
      hs_native_roku('hs_closure_release(m)');
    }
    if (!__ROKU__) {
      releaseViewClosures(this);
    }
  }

  release() {
    if (this.viewPhase === ViewPhase.Unmounted) {
      return;
    }
    console.debug(`Releasing view: ${this.constructor.name} ${this.id} VP: ${this.viewPhase}`);
    if ((this as INotificationClient).notificationHandlers) {
      toggleNotificationSubscription(this as INotificationClient, false);
    }

    // if (this.viewPhase === ViewPhase.Mounted) {
    this.onUnmount();
    // Snapshot before iterating: child.release() → onUnmount() → removeSubView()
    // mutates this.subViews via splice, causing every other child to be skipped.
    const subViewsSnapshot = this.subViews.slice();
    this.subViews = [];
    this.subViewsById = {};
    for (const child of subViewsSnapshot) {
      child.release();
    }
    this.children = [];
    this.childrenById = {};
    this.unobserveObservableObjects();
    this.clearReleasedReferences();
    this.viewBuilder.release(this);
    // } else {
    //   console.warn(`Releasing view: View is not mounted, cannot release: ${this.constructor.name} ${this.id}`);
    // }
  }

  /*******************************************************************
   * IHosannaView<ViewState>
   *******************************************************************/

  aggregateView: IAggregateView | undefined;

  onWillAddToAggregateView(view: IAggregateView): void {
    if (this.eventHandlers['onWillAddToAggregateView']) {
      this.eventHandlers['onWillAddToAggregateView'](view);
    }
  }

  onWillRemoveFromAggregateView(view: IAggregateView): void {
    if (this.eventHandlers['onWillRemoveFromAggregateView']) {
      this.eventHandlers['onWillRemoveFromAggregateView'](view);
    }
  }

  onDidAddToAggregateView(view: IAggregateView): void {
    if (this.eventHandlers['onDidAddToAggregateView']) {
      this.eventHandlers['onDidAddToAggregateView'](view);
    }
    this.aggregateView = view;
  }

  onDidRemoveFromAggregateView(view: IAggregateView): void {
    this.releaseViewModel();
    if (this.eventHandlers['onDidRemoveFromAggregateView']) {
      this.eventHandlers['onDidRemoveFromAggregateView'](view);
    }
    this.aggregateView = undefined;
  }

  onDidAppearInAggregateView(view: IAggregateView): void {
    if (this.eventHandlers['onDidAppearInAggregateView']) {
      this.eventHandlers['onDidAppearInAggregateView'](view);
    }
    this.onAppear();
    this.onFirstAppear();
  }

  onDidReappearInAggregateView(view: IAggregateView): void {
    if (this.eventHandlers['onDidReappearInAggregateView']) {
      this.eventHandlers['onDidReappearInAggregateView'](view);
    }
    this.onAppear();
    this.onAppearAgain();
  }

  onDisappearFromAggregateView(view: IAggregateView): void {
    if (this.eventHandlers['onDisappearFromAggregateView']) {
      this.eventHandlers['onDisappearFromAggregateView'](view);
    }
    this.onDisappear();
  }

  /**
   * @deprecated Prefer {@link BaseView.onDidAppearInAggregateView} / {@link BaseView.onDidReappearInAggregateView}
   *   when shown via an aggregate transition. The framework still invokes this for other paths until migrated.
   * @see IHosannaView.onAppear
   */
  onAppear(): void {
    if (this.eventHandlers['onAppear']) {
      this.eventHandlers['onAppear']();
    }
    const vm = this.viewModel;
    if (vm) {
      this.bindViewModel();
      this.isViewModelSuspended = false;
      if (this.hasStartedViewModel) {
        vm.resume(this.getViewModelContext());
      } else {
        this.hasStartedViewModel = true;
        vm.start(this.getViewModelContext());
      }
    }
  }

  /**
   * @deprecated Prefer {@link BaseView.onDisappearFromAggregateView} when leaving an aggregate context during a
   *   transition. The framework still invokes this for other paths until migrated.
   * @see IHosannaView.onDisappear
   */
  onDisappear(): void {
    if (this.eventHandlers['onDisappear']) {
      this.eventHandlers['onDisappear']();
    }
    this.suspendViewModel();
  }

  setShowOnScreen(shown: boolean) {
    console.debug(`[BaseView] setShowOnScreen: ${this.constructor.name}.${this.id} ${shown}`);

    this.visible = shown;
    if (this.renderer) {
      this.renderer.visible = shown;
    }
  }

  onFirstAppear(): void {
    if (this.eventHandlers['onFirstAppear']) {
      this.eventHandlers['onFirstAppear']();
    }
  }

  onAppearAgain(): void {
    if (this.eventHandlers['onAppearAgain']) {
      this.eventHandlers['onAppearAgain']();
    }
  }

  /*******************************************************************
   * Async Support
   *******************************************************************/

  dispatchAsync(command: string, args?: Record<string, unknown>, callback?: AsyncCommandEventCallback, taskId?: string): AsyncCommand {
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch(command, args, callback);
    return asyncCommand;
  }

  dispatch<T>(command: string, args?: Record<string, unknown>, cancellationToken?: HsCancellationToken, taskId?: string): HsPromise<T> {
    const asyncCommand = new AsyncCommand();
    if (taskId) {
      asyncCommand.taskId = taskId;
    }
    asyncCommand.dispatch(command, args, undefined, cancellationToken);
    return asyncCommand.promise as HsPromise<T>;
  }

  /**
   * Hibernates the view and its subviews by releasing native renderers and setting the view phase to Hibernating.
   */
  hibernateView(): void {
    this.viewPhase = ViewPhase.Hibernating;
    if (this.renderer) {
      this.storePartialRendererHibernatedState(this.renderer);
      this.releaseRenderer();
    }
    for (const child of this.children) {
      child.hibernateView();
    }
    // this.calculatedHeight = 0;
    // this.calculatedWidth = 0;
    console.debug(`Hibernated view: ${this.id}`);
  }

  /**
   * Wakes up the view and its subviews by reserving native renderers and setting the view phase to Mounted.
   */
  wakeView(): void {
    if (this.viewPhase !== ViewPhase.Hibernating) {
      console.debug(`Not waking: View is not hibernating: ${this.id}`);
      return;
    }

    console.debug(`WAKING: ${this.constructor.name} ${this.id}`);
    this.viewPhase = ViewPhase.Mounted;
    this.renderer = this.createRenderer();

    if (this.renderer) {
      const parent = this.parent;
      const childIndex = parent ? (parent as BaseView<ViewState>).getChildIndex(this) : -1;
      this.addRendererToParentViewRenderer(parent, childIndex);
    }
    //TODO - Not sure what this next comment meant
    //TODO - need to work out how to handle children

    this.isDirty = true;
    this.isWaking = true;
    console.debug('Mounted view was dirty, registering for invalidation');
    this.viewManager.invalidateViewState(this);


    for (const child of this.children) {
      child.wakeView();
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  protected storePartialRendererHibernatedState(renderer: any): void {
    if (renderer) {
      this.partialRendererHibernatedState.translation = renderer.translation;
      if (renderer.width !== undefined) {
        this.partialRendererHibernatedState.width = renderer.width;
      }
      if (renderer.height !== undefined) {
        this.partialRendererHibernatedState.height = renderer.height;
      }
      // if (renderer.visible !== undefined) {
      //   this.partialRendererHibernatedState.visible = renderer.visible;
      // }
      // if (renderer.clippingRect !== undefined) {
      //   this.partialRendererHibernatedState.clippingRect = [0, 0, 1920, 1080];
      // }
    }
  }

  protected getStyle(key: string): IStyle | undefined {
    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'styleKey,fontStyleKey',
      [DebugErrorFieldOwner.SG]: '',
    };
    //FIXME NOW
    //FIXME NOW
    //FIXME NOW
    //FIXME NOW
    //FIXME NOW  disabled error here
    // try {
    const style = this.appConfig.get(key);

    if (!style) {
      this.registerControlWithKnownError(`Style ${key} not found!`, errorField);
    } else {
      this.clearErrorByErrorField(errorField);
    }
    return style;
    // } catch {
    //   this.registerControlWithErrorMessage('Unknown error in style determination!', errorField);
    //   return undefined;
    // }
  }

  setError(errorObj: IDebugErrorObject) {
    const { error, errorField, errorType } = errorObj;
    if (!this.isErrorExists(errorObj)) {
      this.errors.push({ error, errorType, errorField });
    }
  }

  private isErrorExists({ errorField, errorType }: IDebugErrorObject): boolean {
    return this.errors.some((e) => e.errorType === errorType && e.errorField?.Hosanna === errorField?.Hosanna && e.errorField?.SG === errorField?.SG);
  }

  clearErrors() {
    this.errors = [];
  }

  clearErrorByErrorField(errorField: IDebugErrorFieldMap) {
    if (this.errors.length === 0) return;
    this.errors = this.errors.filter((e) => ((e.errorField?.Hosanna !== errorField.Hosanna && e.errorField?.SG !== errorField.SG) as boolean));
    if (this.errors.length === 0) this.viewManager.unregisterControlWithError(this);
  }

  registerControlWithKnownError(message: string, errorField: IDebugErrorFieldMap) {
    if (this.viewManager) {
      this.viewManager.registerControlWithError({ error: createErrorWithStack(message, { viewName: this.constructor?.name, viewId: this._hid ?? this.id }), errorType: DebugErrorType.KnownError, errorField }, this);
    }
  }

  registerControlWithErrorMessage(message: string, errorField: IDebugErrorFieldMap) {
    if (this.viewManager) {
      this.viewManager.registerControlWithError({ error: createErrorWithStack(message, { viewName: this.constructor?.name, viewId: this._hid ?? this.id }), errorType: DebugErrorType.GeneralMessage, errorField }, this);
    }
  }

  //! Do we need this method?????
  //! Do we need this method?????
  //! Do we need this method?????
  getBounds(): I2DRectangle {
    const rect = (this.renderer as ISGNGroup).sceneBoundingRect?.();
    return {
      x: rect?.x ?? 0,
      y: rect?.y ?? 0,
      width: this.calculatedWidth,
      height: this.calculatedHeight,
    };
  }

  getBoundsInParent(otherView: IHosannaView<ViewState>): I2DRectangle {
    if (!this.isDescendantOf(otherView as BaseView<ViewState>)) {
      console.error(`Cannot get bounds in parent ${otherView.constructor.name} ${otherView.id} - view ${this.constructor.name} ${this.id} is not a descendent`);
      return {
        x: 0,
        y: 0,
        width: 0,
        height: 0
      };
    }
    // Start with this view's translation
    let x = this._rendereredTranslation[0];
    let y = this._rendereredTranslation[1];
    let current: BaseView<ViewState> | undefined = this.parent as BaseView<ViewState>;

    // Accumulate translations up the parent chain
    while (current && current._hid !== otherView?._hid) {
      const rendereredTranslation = current._rendereredTranslation;
      x += rendereredTranslation[0];
      y += rendereredTranslation[1];
      current = current.parent as BaseView<ViewState>;
    }

    return {
      x: x,
      y: y,
      width: this.calculatedWidth,
      height: this.calculatedHeight
    };
  }

  getBoundsInApp(): I2DRectangle {
    // Start with this view's translation
    let x = this._rendereredTranslation[0];
    let y = this._rendereredTranslation[1];
    let current: BaseView<ViewState> | undefined = this.parent as BaseView<ViewState>;

    // Accumulate translations up the parent chain
    while (current) {
      const rendereredTranslation = current._rendereredTranslation;
      x += rendereredTranslation[0];
      y += rendereredTranslation[1];
      current = current.parent as BaseView<ViewState>;
    }

    return {
      x: x,
      y: y,
      width: this.calculatedWidth,
      height: this.calculatedHeight
    };
  }

  getPointInLocalCoordinates(point: { x: number; y: number }): { x: number; y: number } {
    const chain: BaseView<ViewState>[] = [this];
    let current: BaseView<ViewState> | undefined = this.parent as BaseView<ViewState>;
    while (current) {
      chain.push(current);
      current = current.parent as BaseView<ViewState>;
    }

    let x = point.x;
    let y = point.y;
    for (let i = chain.length - 1; i >= 0; i--) {
      const view = chain[i];
      const translation = view._rendereredTranslation;
      const scale = view.scale;
      const center = view.scaleRotateCenter;
      const scaleX = scale[0] === 0 ? 1 : scale[0];
      const scaleY = scale[1] === 0 ? 1 : scale[1];
      x = center[0] + (x - translation[0] - center[0]) / scaleX;
      y = center[1] + (y - translation[1] - center[1]) / scaleY;
    }

    return { x, y };
  }

  canMeasureBounds(ancestor?: BaseView<ViewState>): boolean {
    if (this.isLayoutDirty) {
      return false;
    }
    let currentView = this.parent as BaseView<ViewState>;
    while (currentView) {
      if (currentView.isLayoutDirty) {
        return false;
      }
      if (currentView._hid === ancestor?._hid) {
        return true;
      }
      currentView = currentView.parent as BaseView<ViewState>;
    }
    return true;
  }

  /*******************************************************************
   * Selection
   *******************************************************************/

  dispatchSelection(options: ISelectionOptions) {
    const selection = new HsSelection(options);
    selection.origin = this.getNavController()?.currentView;
    const selctionManager = AppUtils.resolve<ISelectionManager>('selectionManager');
    selctionManager.handleSelection(selection);
  }

  getNavController(): INavController | undefined {
    let currentView: IHosannaView<ViewState> | undefined = this as unknown as IHosannaView<ViewState>;
    while (currentView) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((currentView as any).isNavController === true) {
        return currentView as unknown as INavController;
      }
      currentView = currentView.parent as IHosannaView<ViewState>;
    }
    return undefined;
  }

  dispatchAction<T = BaseActionType>(options: IActionOptions<T>): HsAction<T> {
    const action = new HsAction<T>(options);
    const payload = action.payload;
    if (payload) {
      payload.origin = this;
    }
    const actionManager = AppUtils.resolve<IActionManager<T>>('actionManager');
    actionManager.handleAction(action);
    return action;
  }

  showDialog(dialog: ViewStruct<ViewState>, options?: INavigationPresentationOptions) {
    AppUtils.resolve<BaseApp>('app').showDialog(dialog, options);
  }

  /** Presents passive toast content through the app-owned ToastManager. */
  showToast(toast: ViewStruct<ViewState>, options?: ToastOptions): ToastHandle {
    return AppUtils.resolve<BaseApp>('app').showToast(toast, options);
  }

  /**
   * Presents a new screen in the navigation stack or as a dialog.
   *
   * @param screen - The screen to be presented, represented by a `ViewStruct<ViewState>`.
   * @param options - Optional presentation options.
   * @param options.isDialog - If true, the screen will be presented as a dialog.
   * @param options.animated - If true, the screen transition will be animated.
   * @param options.transitionStyleKey - App-config style key selecting the transition type and options.
   */
  present(screen: ViewStruct<ViewState>, options?: IScreenPresentationOptions) {
    if (options?.isDialog) {
      this.showDialog(screen, {
        animated: options.animated,
        transitionStyleKey: options.transitionStyleKey,
      });
    } else {
      //hs: disable-next-line
      this.getNavController()?.push(screen, options?.animated, options?.transitionStyleKey);
    }
  }

  dismiss(options?: IScreenDismissOptions) {
    const navController = this.getNavController();
    const currentView = navController?.currentView as BaseView<ViewState> | undefined;

    if (!navController || !currentView) {
      console.warn('Cannot dismiss view because there is no active nav view', this.id);
      return;
    }

    if (!this.isDescendantOf(currentView)) {
      console.warn('Cannot dismiss view because it is not part of the active nav view', {
        dismissViewId: this.id,
        currentViewId: currentView.id,
      });
      return;
    }

    navController.pop(options?.animated);
  }

  createDataEvent<D>(eventType: string, data: D): ViewDataEvent<D, this> {
    return {
      view: this,
      data: data,
      type: eventType
    };
  }

  /*******************************************************************
   * View Building
   *******************************************************************/

  /**
   * Builds the view and attaches it to the view owner.
   *
   * @param viewOwner - The owner of the view.
   * @param mountTarget - The target to mount the view.
   * @returns The built view or undefined.
   */
  buildView(struct: ViewStruct<ViewState>, mountTarget?: IHosannaView<ViewState>, childIndex = -1): IHosannaView<ViewState> | undefined {
    const view = struct.createHosannaView() as BaseView<ViewState>;
    console.debug('Building view - ', view?.constructor.name, struct.state.id);
    if (view) {
      // const internalViewOwner = this;// as unknown as IViewInternal<ViewState>;
      const internalView = view;// as unknown as IViewInternal<ViewState>;

      if (!struct.state.id) {
        struct.state.id = `${this.nextViewId}`;
        this.nextViewId++;
      }
      view.id = struct.state.id;
      if (!struct.state.styleKey) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        struct.state.styleKey = (view as any).defaultStyleKey;
      }
      internalView.applyInitialState(struct.state);
      internalView.eventHandlers = struct.eventHandlers;

      if (mountTarget) {
        if (childIndex >= 0) {
          mountTarget.insertChild(view, this, childIndex);
        } else {
          mountTarget.addChild(view, this);
        }
      }

      //FIXME - this is not the right way to look this up
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const childStaticType = (mountTarget as any)?.pendingState?.staticType;
      if (childStaticType !== undefined) {
        // console.debug('>>> ', childStaticType);
        struct.state.staticType = childStaticType;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (view as any).staticType = childStaticType;
      }
      //FIXME should not need === true in code
      if (struct.state.isInitialFocus === true) {
        console.debug('setting initial focus to', struct.state.id);
        this.initialFocusId = struct.state.id
      }
      if (struct._children !== undefined) {
        for (const childStruct of struct._children) {
          this.buildView(childStruct, view);
        }
      }
    }
    return view;
  }

  /*******************************************************************
   * Obserbable support
   */
  getObservableField(key: string, resolvedIdentifier: string): HsObservable {
    //default to pending state if it's set.
    const pendingState = this.pendingState as JsonData;
    const state = this.state as JsonData;

    if (pendingState && pendingState[key] !== undefined) {
      return pendingState[key];
    } else if (state && state[key] !== undefined) {
      return state[key];
    } else {
      state[key] = AppUtils.resolve(resolvedIdentifier);
      this.updateObservable(key, state[key]);
      return state[key];
    }
  }
  /*******************************************************************
   * View model
   *
   * A screen declares its model once:
   *
   *   viewModel = this.createViewModel();
   *   protected override createViewModel() { return new MyViewModel(); }
   *
   * The framework then observes it, re-renders when it changes, sends it the
   * standard lifecycle (start on first appear, suspend on disappear, resume
   * on a later appear, dispose when the view is unmounted) and applies its
   * focus target. The view reads `this.viewModel` and sends it actions; it does not
   * call the lifecycle itself.
   *
   * A parent may pass a model in through view state (`viewModel: model`). The view
   * then uses that one and never disposes it.
   *******************************************************************/

  /** Creates this view's own model. Called for the field initializer and again whenever a fresh model is needed. */
  protected createViewModel(): HsViewModel | undefined {
    return undefined;
  }

  /** What only a mounted view knows, such as layout. Passed to the model's `start` and `resume`. */
  protected getViewModelContext(): unknown {
    return undefined;
  }

  /**
   * Called when the model changes, before the view is marked for re-render.
   * @return true if this change should re-render the view.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onViewModelChanged(field: string): boolean {
    return true;
  }

  /** Moves real focus to the model's semantic focus target. */
  protected applyViewModelFocus(target: string): void {
    this.restoreFocus(target);
  }

  /**
   * Applies a focus request from the model. Focus changes made while applying
   * it are not reported back, so a request can never echo into another one.
   */
  private requestViewModelFocus(target: string): void {
    const wasApplying = this.isApplyingViewModelFocus;
    this.isApplyingViewModelFocus = true;
    this.applyViewModelFocus(target);
    this.isApplyingViewModelFocus = wasApplying;
    this.lastReportedViewModelFocusId = this.getFocusedViewId();
  }

  /**
   * Tells the model where focus is, when it moved for a reason other than the
   * model asking. Reads the real focused view, so a notification that arrives
   * late or twice reports nothing new.
   */
  private reportViewModelFocus(): void {
    const vm = this.viewModel;
    if (!vm || this.isApplyingViewModelFocus) {
      return;
    }
    const focusedId = this.getFocusedViewId();
    if (focusedId === '' || focusedId === this.lastReportedViewModelFocusId) {
      return;
    }
    this.lastReportedViewModelFocusId = focusedId;
    // Focus moved for another reason, so a request still waiting for its target is out of date.
    this.pendingViewModelFocus = '';
    vm.focused(focusedId);
  }

  private isViewModelFocusTargetReady(target: string): boolean {
    const child = this.getViewById(target) as IHosannaView<ViewState> | undefined;
    return child !== undefined && child.canReceiveFocus === true && child.visible === true;
  }

  /**
   * The model asked for a target before this view had rendered it, as when it
   * reveals a control and asks for focus on it in the same change. Called after
   * each render; applies the request once the target can take focus.
   */
  private applyPendingViewModelFocus(): void {
    const target = this.pendingViewModelFocus;
    if (!this.viewModel || !this.isViewModelFocusTargetReady(target)) {
      return;
    }
    this.pendingViewModelFocus = '';
    if (this.isFocusOutsideThisView()) {
      // Focus left for another view while the request waited. Taking it back would steal it.
      return;
    }
    this.requestViewModelFocus(target);
  }

  /**
   * True when another view, outside this one, holds focus. This view is only
   * told about focus changes beneath it, so a move to a sibling is found here.
   */
  private isFocusOutsideThisView(): boolean {
    let view = this.focusManager.focusedView as IHosannaView<ViewState> | undefined;
    if (!view) {
      return false;
    }
    while (view) {
      if (view._hid === this._hid) {
        return false;
      }
      view = view.parent as IHosannaView<ViewState> | undefined;
    }
    return true;
  }

  private getFocusedViewId(): string {
    const focusedView = this.focusManager.focusedView as IHosannaView<ViewState> | undefined;
    return focusedView?.id ?? '';
  }

  /** Observes the current `viewModel`. Called by the framework; safe to call again. */
  bindViewModel(): void {
    const vm = this.viewModel;
    const hid = vm?._hid ?? '';
    if (hid === this.boundViewModelHid) {
      return;
    }
    this.boundViewModelHid = hid;
    if (!vm) {
      return;
    }
    this.hasReleasedViewModel = false;
    vm.addObserver('__internalState', this, (field) => {
      const current = this.viewModel;
      if (!current) {
        return;
      }
      if (field === 'focus') {
        // A target that this view has not rendered yet is asked for again once it has.
        // An empty target means none, which also withdraws a request still waiting.
        const target = current.focus;
        this.pendingViewModelFocus = target === '' || this.isViewModelFocusTargetReady(target) ? '' : target;
        if (target !== '') {
          this.requestViewModelFocus(target);
        }
      }
      if (this.onViewModelChanged(field)) {
        this.makeDirty('viewModel');
      }
    });
  }

  /** A parent passed a model in: use it in place of this view's own. */
  private adoptViewModel(vm?: HsViewModel): void {
    const previous = this.viewModel;
    if (!vm || (previous && previous._hid === vm._hid)) {
      return;
    }
    if (previous) {
      previous.removeObservers(this);
      if (this.disposesViewModelOnUnmount && !previous.isDisposed) {
        previous.dispose();
      }
    }
    this.viewModel = vm;
    this.disposesViewModelOnUnmount = false;
    this.hasStartedViewModel = false;
    this.isViewModelSuspended = false;
    this.hasReleasedViewModel = false;
    this.boundViewModelHid = '';
    this.lastReportedViewModelFocusId = '';
    this.pendingViewModelFocus = '';
    this.bindViewModel();
  }

  /** The view is unmounted: its own model is finished; a parent's model is only paused. */
  private releaseViewModel(): void {
    const vm = this.viewModel;
    if (!vm || this.hasReleasedViewModel) {
      return;
    }
    this.hasReleasedViewModel = true;
    vm.removeObservers(this);
    this.boundViewModelHid = '';
    this.lastReportedViewModelFocusId = '';
    this.pendingViewModelFocus = '';
    if (!this.disposesViewModelOnUnmount) {
      this.suspendViewModel();
      return;
    }
    const replacement = this.createViewModel();
    this.viewModel = replacement;
    this.hasStartedViewModel = false;
    this.isViewModelSuspended = false;
    if (!vm.isDisposed) {
      vm.dispose();
    }
  }

  private suspendViewModel(): void {
    const vm = this.viewModel;
    if (vm && this.hasStartedViewModel && !this.isViewModelSuspended && !vm.isDisposed) {
      this.isViewModelSuspended = true;
      vm.suspend();
    }
  }

  /** The view instance is being reused for another screen: drop a parent's model and start clean. */
  private recycleViewModel(): void {
    if (this.hasStartedViewModel || this.boundViewModelHid !== '' || this.viewModel?.isDisposed) {
      this.releaseViewModel();
    }
    if (!this.disposesViewModelOnUnmount) {
      this.viewModel = this.createViewModel();
      this.disposesViewModelOnUnmount = true;
    }
    this.hasStartedViewModel = false;
    this.isViewModelSuspended = false;
    this.hasReleasedViewModel = false;
    this.boundViewModelHid = '';
    this.lastReportedViewModelFocusId = '';
    this.pendingViewModelFocus = '';
  }

  /** Assignment to an `@observable` field: observe the new object, then store it. */
  setObservableStateField(key: string, newVal: unknown) {
    this.updateObservable(key, newVal as HsObservable | undefined);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.setField(key as any, newVal as any);
  }

  setObservableField(key: string, newVal: unknown) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.setField(key as any, newVal);
  }

  /*******************************************************************
  * Audio guide support
  */

  getAudioGuideItem(): IAudioGuideItem | undefined {
    if (this.audioGuideItem) {
      return this.configureAudioGuideItem(this.audioGuideItem);
    } else {
      return undefined;
    }
  }


  configureAudioGuideItem(item: string | IAudioGuideItem): IAudioGuideItem {
    if (typeof item === 'string') {
      item = {
        text: item,
        dontRepeat: true,
        priority: 10,
        flushPrevious: true,
      };
    }
    item.origin = this;
    return item;
  }
}
