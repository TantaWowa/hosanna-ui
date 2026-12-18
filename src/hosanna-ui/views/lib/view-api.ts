import type { IFocusable, INextFocusResolutionEvent, HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IActionOptions } from '../../action/action-api';
import { AsyncCommand, AsyncCommandEventCallback } from '../../async/AsyncApi';
import { IAudioGuideItem, IReusable, ViewStatus } from '../../hosanna-api';
import { ViewPhase } from '../../lib/renderer-api';
import { ISelectionOptions } from '../../selection/Selection';
// import { AggregateViewTransition } from '../aggregate-views/AggregateViewTransition';
import { IAggregateView } from '../aggregate-views/IAggregateView';
import { IStatefulStyle } from './AppConfig';
import { HosannaOrientationChangeEvent } from '../../lib/orientation/orientation-api';
import type { DragController, DragEndHandler, DragStartHandler, DragUpdateHandler } from '../../lib/input/DragController';
import type { ToastHandle, ToastOptions } from '../toasts/ToastManager';

//declare ViewFocusMap as interface of string: string | NextViewFocus

export interface ViewFocusMap {
  [key: string]: string | NextViewFocus | undefined;
}

/**
 * Private/internal props on BaseView and subclasses. Use for debug/inspection only.
 * Cast view as IBaseViewPrivate when accessing these (e.g. (view as IBaseViewPrivate)._hid).
 * Keeps private access typed instead of using any.
 */
export interface IBaseViewPrivate {
  _hid?: string;
  _renderer?: { _hid?: string };
  _state?: Record<string, unknown>;
  _cacheKey?: string;
  errors?: unknown;
}

export enum NextViewFocus {
  Maintain = 'maintain',
  Exit = 'exit',
  None = 'none',
}

/**
 * Target for `requestFocusedChild` on composite views: which direct child this composite should use on the
 * next focus cascade, or focus now if in the focus chain. Scans `children` in layout order.
 */
export enum ChildFocusTarget {
  /** First direct child with `canReceiveFocus && visible`. */
  First = 'first',
  /** Last direct child with `canReceiveFocus && visible`. */
  Last = 'last',
  /** Clear `focusedChildId` so the next cascade uses `getInitialFocusId()`. Does not move focus immediately. */
  Default = 'default',
  /** A direct child by id; requires the second argument to `requestFocusedChild`. */
  Specific = 'specific',
}

/**
 * Describe the static behavior of a view.
 * - None: The view is not static and can change at any time.
 * - LayoutDependant: The view is static, but its layout is dependant on the layout of its parent.
 * - Complete: The view is static and its layout is not dependant on the layout of its parent.
 *
 * This is used to optimize the rendering of views, and applies to the children of a view as well as the view itself.
 */
export enum ViewStaticType {
  None = 'none',
  LayoutDependant = 'layoutDependant',
  Complete = 'complete',
  Memoized = 'memoized', // This is used to indicate that the view is static, but its layout is not dependant on the layout of its parent, and it can be memoized for performance.
}

/**
 * Represents the state of a view in the application.
 *
 * @interface ViewState
 *
 * @property {ViewFocusMap} nextFocusMap - The focus map for the view - focus maps are used to determine the next focusable view when navigating with the remote control - if there is no onFindNextFocusable handler, the focus map is used to determine the next focusable view.
 * @property {string} [id] - The unique identifier for the view.
 * @property {number} [opacity] - The opacity level of the view, ranging from 0 (completely transparent) to 1 (completely opaque).
 * @property {number} [width] - The width of the view in pixels.
 * @property {number} [height] - The height of the view in pixels.
 * @property {boolean} [visible] - Indicates whether the view is visible.
 * @property {boolean} [includeInLayout] - Indicates whether the view should be included in the layout calculations.
 * @property {number[]} [translation] - The translation values for the view, typically representing x, y, and optionally z coordinates.
 */
export interface ViewState {
  /** A view model passed in by the parent. The view then uses it as `this.viewModel` and does not own it. */
  viewModel?: unknown;
  nextFocusMap?: ViewFocusMap;
  canReceiveFocus?: boolean;
  id?: string;
  opacity?: number;
  clippingRect?: [number, number, number, number];
  scale?: [number, number];
  rotation?: number;
  scaleRotateCenter?: [number, number];
  width?: number;
  height?: number;
  visible?: boolean;
  includeInLayout?: boolean;
  translation?: number[];
  maskSettingsKey?: string;
  focusId?: string; // the id of the focused child
  isInitialFocus?: boolean; // if true, then this view will receive the focus when the parent view is focused
  viewStatus?: ViewStatus; // default to undefined or `Normal`
  styleKey?: string; // For resolving styles from a style registry
  style?: IStatefulStyle; // Due to inefficiencies, it is better to use styleKey
  customData?: unknown;
  staticType?: ViewStaticType;
  scrollablePositionX?: number;
  scrollablePositionY?: number;
  // Add skeleton properties
  isSkeleton?: boolean;
  skeletonViews?: ViewStruct<ViewState>[];
  skeletonShimmer?: boolean;
  /*
    * Audio Guide Item for this view, used to provide audio feedback
    * when the view is focused or interacted with.
    */
  audioGuideItem?: IAudioGuideItem | string | undefined;
  audioGuideHint?: string | undefined;

}

// need marker types for NilViewStruct | NativeViewStruct
export type NilViewStruct = { type: 'nil' };
export type NativeViewStruct = { type: 'native' };

/*******************************************************************
 * Event Handlers
 *******************************************************************/

export interface FocusEvent extends ViewEvent<IHosannaView<ViewState>> {
  nextFocusId?: string;
}

export interface ResizeEvent extends ViewEvent<IHosannaView<ViewState>> {
  width: number;
  height: number;
}

/**
 * Represents a change in the focused child of a view.
 * The view is the source of the event, and focusTargetId is the id of the view that should receive focus.
 * If isOwner is true, the view is the subView owner of the focused child.
 * If isOwner is false, the view is the parent of the focused child, and childId is the id of the focused child that contains the focusTargetId.
 */
export type FocusChangeSource = 'key' | 'mouseHover' | 'pointerTap' | 'programmatic';

export interface FocusChildChangeEvent extends ViewEvent<IHosannaView<ViewState>> {
  isOwner: boolean; // if true, the view is the owner of the focused child
  focusTarget: IHosannaView<ViewState>; // the view that is now focused
  focusSource?: FocusChangeSource;
}

export type BlurEvent = ViewEvent<IHosannaView<ViewState>>;

export type onFindNextFocusableHandler = (event: INextFocusResolutionEvent) => IFocusable | NextViewFocus | undefined;
export type onRestoreFocusHandler = (event: INextFocusResolutionEvent) => IFocusable | undefined;

export type onInputEventHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> = ViewEventHandler<HsInputEvent<T>>;

export type onDragStartHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> = DragStartHandler<T>;
export type onDragUpdateHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> = DragUpdateHandler<T>;
export type onDragEndHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> = DragEndHandler<T>;


export type onFocusChildChangeHandler = ViewEventHandler<FocusChildChangeEvent>;

export type onResizeHandler = ViewEventHandler<ResizeEvent>;

export type onFocusHandler = ViewEventHandler<FocusEvent>;

export type onBlurHandler = ViewEventHandler<BlurEvent>;

//FIXME - refactor so that we don't expose so much
/**
 * Represents a structure for a view with a specific state.
 *
 * @template T - The type of the view state
 */
export interface IHosannaView<T extends ViewState> extends IFocusable, ILayoutable, IReusable {
  containsChild(child: IHosannaView<ViewState>): boolean;
  viewOwner?: IHosannaView<ViewState>;
  parent?: IHosannaView<ViewState>;
  subViews: IHosannaView<ViewState>[];
  children: IHosannaView<ViewState>[];

  /**
   * Indicates if this view has been prestend in an aggregate View controller
   */
  isPresented: boolean;

  get renderer(): ISGNGroup | undefined;
  set renderer(renderer: ISGNGroup | undefined);
  get viewPhase(): ViewPhase;
  set viewPhase(viewPhase: ViewPhase);

  /*******************************************************************
   * Lifecycle
   *******************************************************************/

  onMount(mountTarget: IHosannaView<ViewState>, childIndex?: number): void;
  onUnmount(): unknown;
  setState(state: Partial<T>): void;
  getCustomData<T>(): T;
  getDragController?(): DragController | undefined;

  /*******************************************************************
   * View Creation
   *******************************************************************/

  addSubView(view: IHosannaView<ViewState>): void;
  insertSubView(view: IHosannaView<ViewState>, childIndex?: number): void;
  removeSubView(view: IHosannaView<ViewState>): void;
  setChildIndex(view: IHosannaView<ViewState>, newIndex: number): void;
  bringChildToFront(view: IHosannaView<ViewState>): void;
  sendChildToBack(view: IHosannaView<ViewState>): void;
  bringChildInFrontOfChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void;
  sendChildBehindOtherChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void;
  insertChildBeforeOtherChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void;
  insertChildAfterOtherChild(child: IHosannaView<ViewState>, otherChild: IHosannaView<ViewState>): void;

  /*******************************************************************
   * Children
   *******************************************************************/

  addChild(view: IHosannaView<ViewState>, mountTarget: IHosannaView<ViewState> | undefined): unknown;
  insertChild(view: IHosannaView<ViewState>, mountTarget: IHosannaView<ViewState> | undefined, childIndex?: number): unknown;
  removeChild(child: IHosannaView<ViewState>): void;

  /*******************************************************************
   * Rendererers
   *******************************************************************/

  getSubView<T extends IHosannaView<ViewState>>(id: string): T | undefined;
  getSubViewRenderer<T extends ISGNGroup>(id: string): T | undefined;

  /*******************************************************************
   * Async
   *******************************************************************/

  dispatchAsync(command: string, args?: Record<string, unknown>, callback?: AsyncCommandEventCallback, taskId?: string): AsyncCommand;

  /*******************************************************************
   * Measurement
   *******************************************************************/

  getBounds(): I2DRectangle;
  getBoundsInParent(otherView: IHosannaView<ViewState>): I2DRectangle;
  getBoundsInApp(): I2DRectangle;

  /*******************************************************************
   * Navigatable View
   *******************************************************************/

  setShowOnScreen(shown: boolean): void;

  allowViewHibernation?: boolean; //if undefined, default to true

  /**
   * Indicates whether the navigatable entity is visible.
   */
  visible: boolean;

  /**
   * Called before the navigatable entity is added to an aggregate view.
   * @param view - The aggregate view to which the entity will be added.
   */
  onWillAddToAggregateView(view: IAggregateView): void;

  /**
   * Called before the navigatable entity is removed from an aggregate view.
   * @param view - The aggregate view from which the entity will be removed.
   */
  onWillRemoveFromAggregateView(view: IAggregateView): void;

  /**
   * Called after the navigatable entity has been added to an aggregate view.
   * @param view - The aggregate view to which the entity has been added.
   */
  onDidAddToAggregateView(view: IAggregateView): void;

  /**
   * Called after the navigatable entity has been removed from an aggregate view.
   * @param view - The aggregate view from which the entity has been removed.
   */
  onDidRemoveFromAggregateView(view: IAggregateView): void;

  /**
   * Called when this view becomes the visible top of its owning NavController stack for the first time
   * (after {@link onDidAddToAggregateView}). Default implementation delegates to {@link onAppear} and
   * {@link onFirstAppear}.
   *
   * @param view - The aggregate view (e.g. NavController) whose transition finished.
   */
  onDidAppearInAggregateView(view: IAggregateView): void;

  /**
   * Called when this view becomes the visible top again after having been covered by another screen on the
   * same NavController. Default implementation delegates to {@link onAppear} and {@link onAppearAgain}.
   *
   * @param view - The aggregate view (e.g. NavController) whose transition finished.
   */
  onDidReappearInAggregateView(view: IAggregateView): void;

  /**
   * Called when this view is hidden during an aggregate transition or via `BaseAggregateView.hideView`.
   * Default implementation delegates to {@link onDisappear}.
   *
   * @param view - The aggregate view from which this view is disappearing.
   */
  onDisappearFromAggregateView(view: IAggregateView): void;

  //FIXME - this should be renamed to onPresented
  /**
   * @deprecated Prefer {@link onDidAppearInAggregateView} / {@link onDidReappearInAggregateView} when the view
   *   is shown via an aggregate transition. The framework still invokes this for other paths (e.g. root view,
   *   tab propagation) until those are migrated.
   *
   * Called when the navigatable entity is shown.
   */
  onAppear(): void;

  //FIXME - this should be renamed to onDismissed
  /**
   * @deprecated Prefer {@link onDisappearFromAggregateView} when leaving an aggregate context during a
   *   transition. The framework still invokes this for other paths until migrated.
   *
   * Called when the navigatable entity is hidden.
   */
  onDisappear(): void;

  /**
   * Called when this view becomes the visible top of a NavController stack for the first time for that
   * controller (same transition finish as {@link onAppear}, immediately after it).
   *
   * @deprecated Prefer overriding {@link onDidAppearInAggregateView}; default implementation chains from it.
   */
  onFirstAppear(): void;

  /**
   * Called when this view becomes the visible top again after having been covered by another screen on the
   * same NavController (same transition finish as {@link onAppear}, immediately after it).
   *
   * @deprecated Prefer overriding {@link onDidReappearInAggregateView}; default implementation chains from it.
   */
  onAppearAgain(): void;

  canChangeOrientation(event: HosannaOrientationChangeEvent): boolean;
  onWillChangeOrientation(event: HosannaOrientationChangeEvent): void;
  onDidChangeOrientation(event: HosannaOrientationChangeEvent): void;

  /*******************************************************************
   * Focus
   *******************************************************************/

  isInFocusChain(): boolean;

  requestFocusedChild(target: ChildFocusTarget, childId?: string): void;

  /*******************************************************************
   * Navigation
   *******************************************************************/

  dispatchSelection(options: ISelectionOptions): void;
  dispatchAction<T>(options: IActionOptions<T>): void;
  getNavController(): INavController | undefined;
  present(screen: ViewStruct<ViewState>, options?: IScreenPresentationOptions): void;
  showToast(toast: ViewStruct<ViewState>, options?: ToastOptions): ToastHandle;
  dismiss(options?: IScreenDismissOptions): void;

  /*******************************************************************
  * Audio Guide
  *******************************************************************/

  getAudioGuideItem(): IAudioGuideItem | undefined;
}

let uniqueViewId = 0;

/**
 *
 * Gets a unique view ID.
 *
 * @returns The unique view ID.
 */
export function getUniqueViewId() {
  uniqueViewId++;
  return uniqueViewId;
}

export class ViewStruct<T extends ViewState> implements IReusable {
  _cacheKey = 'viewStruct';
  __isViewStruct = true;
  __viewClassName = 'ViewStruct';
  _hid: string; //Used internally by hosanna

  parentId?: string;

  onWillRelease() {
    this.state = {} as T;
    this._children = [];
    this.eventHandlers = {};
    this.parentId = undefined;
  }

  _children: ViewStruct<ViewState>[] = [];

  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  eventHandlers: Record<string, Function> = {};

  /**
   * Creates an instance of ViewStruct.
   *
   * @param state - The initial state of the view.
   */
  constructor(public state: T = {} as T) {
    if (state === undefined) {
      state = {} as T;
    }
    this.state = state;
    this._hid = `${getUniqueViewId()}`;
  }

  /**
   * Sets the ID of the view.
   *
   * @param id - The ID to set.
   * @returns The current instance of ViewStruct.
   */
  id(id: string) {
    this.state.id = id;
    return this;
  }

  //TODO potential optimization
  setState(state: T) {
    if (state === undefined) {
      state = {} as T;
    }
    this.state = state;
  }
  /**
   * Sets the opacity of the view.
   *
   * @param opacity - The opacity value to set.
   * @returns The current instance of ViewStruct.
   */
  opacity(opacity: number) {
    this.state.opacity = opacity;
    return this;
  }

  /**
   * Sets the clipping rectangle of the view.
   *
   * @param clippingRect - The clipping rectangle value to set.
   * @returns The current instance of ViewStruct.
   */
  clippingRect(clippingRect: [number, number, number, number]) {
    this.state.clippingRect = clippingRect;
    return this;
  }

  /**
   * Sets the scale of the view.
   *
   * @param scale - The scale value to set.
   * @returns The current instance of ViewStruct.
   */
  scale(scale: [number, number]) {
    this.state.scale = scale;
    return this;
  }

  /**
   * Sets the rotation of the view.
   *
   * @param rotation - The rotation value to set.
   * @returns The current instance of ViewStruct.
   */
  rotation(rotation: number) {
    this.state.rotation = rotation;
    return this;
  }

  /**
   * Sets the scaleRotateCenter of the view.
   *
   * @param scaleRotateCenter - The scaleRotateCenter value to set.
   * @returns The current instance of ViewStruct.
   */
  scaleRotateCenter(scaleRotateCenter: [number, number]) {
    this.state.scaleRotateCenter = scaleRotateCenter;
    return this;
  }


  /**
   * Sets the width of the view.
   *
   * @param width - The width value to set.
   * @returns The current instance of ViewStruct.
   */
  width(width: number) {
    this.state.width = width;
    return this;
  }

  /**
   * Sets the height of the view.
   *
   * @param height - The height value to set.
   * @returns The current instance of ViewStruct.
   */
  height(height: number) {
    this.state.height = height;
    return this;
  }

  styleKey(styleKey: string) {
    this.state.styleKey = styleKey;
    return this;
  }

  scrollablePositionX(scrollablePositionX: number) {
    this.state.scrollablePositionX = scrollablePositionX;
    return this;
  }

  scrollablePositionY(scrollablePositionY: number) {
    this.state.scrollablePositionY = scrollablePositionY;
    return this;
  }

  viewStatus(viewStatus: ViewStatus) {
    this.state.viewStatus = viewStatus;
    return this;
  }

  isInitialFocus(isInitialFocus?: boolean) {
    if (isInitialFocus !== undefined) {
      this.state.isInitialFocus = isInitialFocus;
    } else {
      this.state.isInitialFocus = true; // default to true
    }
    return this;
  }

  style(style: IStatefulStyle) {
    this.state.style = style;
    return this;
  }

  staticType(staticType: ViewStaticType) {
    this.state.staticType = staticType;
    return this;
  }

  /**
   * Sets the visibility of the view.
   *
   * @param visible - The visibility value to set.
   * @returns The current instance of ViewStruct.
   */
  visible(visible: boolean) {
    this.state.visible = visible;
    return this;
  }

  /**
   * Sets whether the view should be included in the layout.
   *
   * @param includeInLayout - The value indicating whether to include in layout.
   * @returns The current instance of ViewStruct.
   */
  includeInLayout(includeInLayout: boolean) {
    this.state.includeInLayout = includeInLayout;
    return this;
  }

  hidden(hidden: boolean) {
    //FIXME - should this override focus behavior?
    this.state.includeInLayout = !hidden;
    this.state.visible = !hidden;
    return this;
  }

  audioGuideItem(audioGuideItem: IAudioGuideItem | string | undefined) {
    this.state.audioGuideItem = audioGuideItem;
    return this;
  }

  audioGuideHint(hint: string | undefined) {
    this.state.audioGuideHint = hint;
    return this;
  }

  /**
   * Sets the translation of the view.
   *
   * @param translation - The translation values to set.
   * @returns The current instance of ViewStruct.
   */
  translation(translation: number[]) {
    this.state.translation = translation;
    return this;
  }

  /**
   * Sets the children of the view.
   * NOTE - Children is not the same as subViews
   * SubViews are the views OWNED by and created to render our view.
   * Children are the views that are part of the view tree, when this view is conceptually
   * a group view, like HGroup or VGroup, or Group.
   *
   * @param children - The children to set.
   * @returns The current instance of ViewStruct.
   */
  children(children: ViewStruct<ViewState>[]) {
    this._children = children;
    return this;
  }

  customData(customData: unknown) {
    this.state.customData = customData;
    return this;
  }

  /**
   * Sets the size of the view.
   *
   * @param width - The width value to set.
   * @param height - The height value to set.
   * @returns The current instance of ViewStruct.
   */
  size(width: number, height: number) {
    this.state.width = width;
    this.state.height = height;
    return this;
  }

  /**
   * Sets the position of the view.
   *
   * @param x - The x-coordinate to set.
   * @param y - The y-coordinate to set.
   * @returns The current instance of ViewStruct.
   */
  position(x: number, y: number) {
    this.state.translation = [x, y];
    return this;
  }

  /**
   * Sets the position of the view.
   *
   * @param x - The x-coordinate to set.
   * @param y - The y-coordinate to set.
   * @returns The current instance of ViewStruct.
   */
  canReceiveFocus(canReceiveFocus: boolean) {
    this.state.canReceiveFocus = canReceiveFocus;
    return this;
  }

  /**
   * Gets the view instance.
   *
   * @returns The view instance or undefined.
   */
  createHosannaView(): IHosannaView<ViewState> {
    return undefined!;
  }

  /**
   * Registers an event handler for the focus event.
   *
   * @param handler - The event handler function.
   * @returns The current instance of ViewStruct.
   */
  onFocus(handler: onFocusHandler) {
    this.eventHandlers['onFocus'] = handler;
    //handle focus if I have a native renderer
    return this;
  }

  /**
   * Registers an event handler for the blur event.
   *
   * @param handler - The event handler function.
   * @returns The current instance of ViewStruct.
   */
  onBlur(handler: onBlurHandler) {
    this.eventHandlers['onBlur'] = handler;
    return this;
  }

  /**
   * Registers an event handler for the resolve focus event.
   *
   * @param handler - The event handler function.
   * @returns The current instance of ViewStruct.
   */
  onFindNextFocusable(handler: onFindNextFocusableHandler) {
    this.eventHandlers['onFindNextFocusable'] = handler;
    return this;
  }

  onRestoreFocus(handler: onFindNextFocusableHandler) {
    this.eventHandlers['onRestoreFocus'] = handler;
    return this;
  }


  /**
  * Sets the focus map for this view to determine next focusable behavior.
  *
  * @param focusMap - The focus map configuration for directional navigation.
  * @returns The current instance of ViewStruct.
  */
  nextFocusMap(focusMap: ViewFocusMap) {
    this.state.nextFocusMap = focusMap;
    return this;
  }

  /**
   * Registers an event handler for key events.
   *
   * @param handler - The event handler function.
   * @returns The current instance of ViewStruct.
   */
  onInputEvent(handler: onInputEventHandler) {
    this.eventHandlers['onInputEvent'] = handler;
    return this;
  }

  onDragStart(handler: onDragStartHandler) {
    this.eventHandlers['onDragStart'] = handler;
    return this;
  }

  onDragUpdate(handler: onDragUpdateHandler) {
    this.eventHandlers['onDragUpdate'] = handler;
    return this;
  }

  onDragEnd(handler: onDragEndHandler) {
    this.eventHandlers['onDragEnd'] = handler;
    return this;
  }

  onFocusedChildChange(handler: onFocusChildChangeHandler) {
    this.eventHandlers['onFocusedChildChange'] = handler;
    return this;
  }

  onResize(handler: onResizeHandler) {
    this.eventHandlers['onResize'] = handler;
    return this;
  }

  isSkeleton(cond: boolean): this {
    this.state.isSkeleton = cond;
    return this;
  }

}

export interface ILayoutable {
  includeInLayout: boolean;
  layoutChildren(): void;
  layoutAt(x: number, y: number, width: number, height: number): void;
  calculatedX: number;
  calculatedY: number;
  calculatedWidth: number;
  calculatedHeight: number;
}

export interface ViewEvent<T extends IHosannaView<ViewState>> {
  view: T;
  type: string;
  preventDefault?: boolean;
}

export interface ViewDataEvent<D, T extends IHosannaView<ViewState> = IHosannaView<ViewState>> {
  view: T;
  data?: D;
  type: string;
  preventDefault?: boolean;
}

export type ViewDataEventHandler<D, T extends IHosannaView<ViewState> = IHosannaView<ViewState>> = (event: ViewDataEvent<D, T>) => void;

export function createDataEvent<T>(view: IHosannaView<ViewState>, eventType: string, data: T): ViewDataEvent<T, IHosannaView<ViewState>> {
  return {
    view: view,
    data: data,
    type: eventType,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ViewEventHandler<T extends ViewEvent<any>> = (event: T) => void;

export interface INavController extends IAggregateView {
  /** True on NavControllerView; used with transition hibernation policy. */
  isNavController?: true;
  get numberOfViews(): number;

  push(view: IHosannaView<ViewState> | ViewStruct<ViewState>, animated?: boolean, transitionStyleKey?: string): void;
  reset(endIndex?: number, newFirstScreen?: IHosannaView<ViewState> | ViewStruct<ViewState>, animated?: boolean, transitionStyleKey?: string): void;
  pop(animated?: boolean, transitionStyleKey?: string): IHosannaView<ViewState> | undefined;
  replace(newView?: IHosannaView<ViewState> | ViewStruct<ViewState>, animated?: boolean, transitionStyleKey?: string): IHosannaView<ViewState> | undefined;
  isFirstAppear(target: IHosannaView<ViewState>): boolean;
}

export type INavigationPresentationOptions = {
  /** Whether to animate the transition. Defaults to true. */
  animated?: boolean;
  /** App-config style key selecting the transition type and options. */
  transitionStyleKey?: string;
};

export type IScreenPresentationOptions = INavigationPresentationOptions & {
  isDialog?: boolean;
  isPush?: boolean;
};

export type IScreenDismissOptions = {
  animated?: boolean;
};

export interface ITabControllerTab {
  isHiddenTab?: boolean;
  id: string;
  title?: string;
  icon?: string;
  data?: unknown;
  /** Omit when onTabSelected supplies the initial entry to the empty controller. */
  view?: ViewStruct<ViewState>;
  buttonStyle?: string;
  transitionStyleKey?: string;
}

export interface ITabController extends IAggregateView {
  /** True on TabControllerView; used to detect per-tab NavControllers for transition hibernation policy. */
  isTabController?: true;
  tabs?: ITabControllerTab[];
  selectedTab?: string;
}

// This is a prefix used to prevent accidental collisions with user-defined view IDs when generating auto-generated view IDs.
// Maybe we can use some random string (e.g. e8b5e8d2-3c7e-4a6b-9f2b-8f2e8d2c3c7e) to enforce this condition.
// The main goal is for this prefix to provide a unique identifier automatically generated by the applyIdsToViewStructs() method of the BaseView class and not change while the application is running.
export const AUTO_ID_PREFIX = '_hsvid_';

export const SKELETON_DEFAULT_COLOR = '#2F373F'; // Default skeleton color
export const SKELETON_DEFAULT_FROMVALUES = { opacity: 1 }; // Default skeleton fromValues
export const SKELETON_DEFAULT_TOVALUES = { opacity: 0.5 }; // Default skeleton toValues
export const SKELETON_DEFAULT_ANIMATION_OPTIONS = { duration: 1000, repeat: true, reverse: true }; // Default skeleton animation options

export type SkeletonType = 'rectangle' | 'circle';
