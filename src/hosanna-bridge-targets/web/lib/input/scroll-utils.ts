import { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { ScrollViewView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { ScrollContainerView } from '@hs-src/hosanna-ui/views/controls/ScrollContainer';
import { RepeaterView } from '@hs-src/hosanna-ui/views/groups/Repeater';
import { SafeAreaView } from '@hs-src/hosanna-ui/views/groups/SafeArea';
import { CollectionViewScrollController } from './CollectionViewScrollController';
import { ScrollViewScrollController } from './ScrollViewScrollController';
import { RepeaterScrollController } from './RepeaterScrollController';

interface CollectionViewPointerBoundsSource {
  rows?: Array<{
    xOffset?: number;
    viewportWidth?: number;
    renderedListPosition?: number;
    getHeight?: () => number;
  }>;
  viewportHeight?: number;
}

export interface PointerPoint {
  x: number;
  y: number;
}

export type PointerFocusMode = 'hover' | 'press';

export interface PointerFocusTarget extends IHosannaView<ViewState> {
  resolvePointerTarget?: (point: PointerPoint) => { rowIndex: number; itemIndex: number } | undefined;
  focusItemAtPoint?: (point: PointerPoint, options: { mode: PointerFocusMode; commit: boolean }) => boolean;
  suppressPointerFocusIndicator?: () => void;
  restorePointerFocusIndicatorAtPoint?: (point: PointerPoint) => boolean;
}

export interface PointerDragDelta {
  deltaX: number;
  deltaY: number;
  totalDeltaX: number;
  totalDeltaY: number;
  timestamp?: number;
}

export type ScrollExtentStrategy = 'hard-stop' | 'overscroll';
export type ScrollDirection = 'horizontal' | 'vertical' | 'unknown';
export type ScrollInputSource = 'pointer' | 'wheel';
export type ScrollInputType = 'pixel-perfect' | 'step';
export type ScrollLifecyclePhase = 'start' | 'update' | 'end' | 'cancel';

export interface ScrollEvent extends PointerPoint {
  phase: ScrollLifecyclePhase;
  source: ScrollInputSource;
  scrollType: ScrollInputType;
  direction: ScrollDirection;
  deltaX?: number;
  deltaY?: number;
  totalDeltaX?: number;
  totalDeltaY?: number;
  velocityX?: number;
  velocityY?: number;
  timestamp?: number;
}

export interface ScrollController {
  readonly isActive: boolean;
  beginScroll(event: ScrollEvent): boolean | void;
  updateScroll(event: ScrollEvent): boolean | void;
  endScroll(event: ScrollEvent): void;
  cancelScroll(event?: ScrollEvent): void;
  beginPointerDrag(point: PointerPoint): void;
  updatePointerDrag(delta: PointerDragDelta): void;
  endPointerDrag(point: PointerPoint): void;
  cancelPointerDrag(): void;
  tick(delta: number): void;
}

const controllerCache = new WeakMap<IHosannaView<ViewState>, ScrollController>();
const pointerDragControllerAdapterCache = new WeakMap<object, ScrollController>();

interface PointerDragScrollController {
  readonly isActive: boolean;
  beginPointerDrag(point: PointerPoint): void;
  updatePointerDrag(delta: PointerDragDelta): void;
  endPointerDrag(point: PointerPoint): void;
  cancelPointerDrag(): void;
  tick(delta: number): void;
  handleWheel?: (input: { deltaX: number; deltaY: number }) => boolean | void;
}

interface CustomScrollControllerView extends IHosannaView<ViewState> {
  getScrollController?: () => unknown;
}

interface FindScrollControllerOptions {
  skipCollectionView?: boolean;
}

export function findScrollController(view: IHosannaView<ViewState> | undefined, options: FindScrollControllerOptions = {}): ScrollController | undefined {
  let current: IHosannaView<ViewState> | undefined = view;
  while (current) {
    const cached = controllerCache.get(current);
    if (cached && !(options.skipCollectionView && current instanceof CollectionViewView)) return cached;

    const customController = normalizeCustomScrollController((current as CustomScrollControllerView).getScrollController?.());
    if (customController) {
      controllerCache.set(current, customController);
      return customController;
    }

    if (!options.skipCollectionView && current instanceof CollectionViewView) {
      const controller = new CollectionViewScrollController(current);
      controllerCache.set(current, controller);
      return controller;
    }
    // A virtualized Repeater is encountered before its enclosing ScrollView while walking up from the
    // touched cell. It can only scroll visually through that ScrollView (which translates the content
    // group), so pair the two here. Without an enclosing ScrollView the Repeater cannot scroll on its
    // own — continue walking up rather than returning a no-op controller.
    if (current instanceof RepeaterView) {
      const enclosingScrollView = findEnclosingScrollView(current);
      if (enclosingScrollView) {
        const controller = new RepeaterScrollController(current, enclosingScrollView);
        controllerCache.set(current, controller);
        return controller;
      }
    }
    if (current instanceof ScrollViewView) {
      const controller = new ScrollViewScrollController(current);
      controllerCache.set(current, controller);
      return controller;
    }
    // ScrollContainer mirrors ScrollView's external-scroll contract
    // (currentScrollPosition + setExternalScrollOffset), so the same
    // controller gives it pointer-drag, wheel and momentum scrolling.
    if (current instanceof ScrollContainerView) {
      const controller = new ScrollViewScrollController(current);
      controllerCache.set(current, controller);
      return controller;
    }
    current = current.parent as IHosannaView<ViewState> | undefined;
  }
  return undefined;
}

function normalizeCustomScrollController(controller: unknown): ScrollController | undefined {
  if (isScrollController(controller)) {
    return controller;
  }
  if (!isPointerDragScrollController(controller)) {
    return undefined;
  }
  const cached = pointerDragControllerAdapterCache.get(controller);
  if (cached) {
    return cached;
  }
  const adapter = createPointerDragScrollControllerAdapter(controller);
  pointerDragControllerAdapterCache.set(controller, adapter);
  return adapter;
}

function isScrollController(controller: unknown): controller is ScrollController {
  return typeof controller === 'object'
    && controller !== null
    && typeof (controller as ScrollController).beginScroll === 'function'
    && typeof (controller as ScrollController).updateScroll === 'function'
    && typeof (controller as ScrollController).endScroll === 'function'
    && typeof (controller as ScrollController).cancelScroll === 'function'
    && isPointerDragScrollController(controller);
}

function isPointerDragScrollController(controller: unknown): controller is PointerDragScrollController {
  return typeof controller === 'object'
    && controller !== null
    && typeof (controller as PointerDragScrollController).beginPointerDrag === 'function'
    && typeof (controller as PointerDragScrollController).updatePointerDrag === 'function'
    && typeof (controller as PointerDragScrollController).endPointerDrag === 'function'
    && typeof (controller as PointerDragScrollController).cancelPointerDrag === 'function'
    && typeof (controller as PointerDragScrollController).tick === 'function';
}

function createPointerDragScrollControllerAdapter(inner: PointerDragScrollController): ScrollController {
  return {
    get isActive(): boolean {
      return inner.isActive;
    },
    beginScroll(event: ScrollEvent): boolean | void {
      if (event.source === 'wheel') {
        return inner.handleWheel?.({ deltaX: event.deltaX ?? 0, deltaY: event.deltaY ?? 0 }) ?? false;
      }
      inner.beginPointerDrag(event);
      return inner.isActive;
    },
    updateScroll(event: ScrollEvent): boolean | void {
      if (event.source === 'wheel') {
        return inner.handleWheel?.({ deltaX: event.deltaX ?? 0, deltaY: event.deltaY ?? 0 }) ?? false;
      }
      inner.updatePointerDrag({
        deltaX: event.deltaX ?? 0,
        deltaY: event.deltaY ?? 0,
        totalDeltaX: event.totalDeltaX ?? 0,
        totalDeltaY: event.totalDeltaY ?? 0,
        timestamp: event.timestamp,
      });
      return inner.isActive;
    },
    endScroll(event: ScrollEvent): void {
      inner.endPointerDrag(event);
    },
    cancelScroll(): void {
      inner.cancelPointerDrag();
    },
    beginPointerDrag(point: PointerPoint): void {
      inner.beginPointerDrag(point);
    },
    updatePointerDrag(delta: PointerDragDelta): void {
      inner.updatePointerDrag(delta);
    },
    endPointerDrag(point: PointerPoint): void {
      inner.endPointerDrag(point);
    },
    cancelPointerDrag(): void {
      inner.cancelPointerDrag();
    },
    tick(delta: number): void {
      inner.tick(delta);
    },
  };
}

export function findAncestorScrollController(view: IHosannaView<ViewState> | undefined): ScrollController | undefined {
  return findScrollController(view, { skipCollectionView: true });
}

/**
 * Walks up from a view to the nearest enclosing {@link ScrollViewView}. Used to pair a virtualized
 * Repeater with the ScrollView that owns its scrollable content group.
 */
function findEnclosingScrollView(view: IHosannaView<ViewState>): ScrollViewView | undefined {
  let current: IHosannaView<ViewState> | undefined = view.parent as IHosannaView<ViewState> | undefined;
  while (current) {
    if (current instanceof ScrollViewView) return current;
    current = current.parent as IHosannaView<ViewState> | undefined;
  }
  return undefined;
}

export function getScrollDirection(deltaX: number, deltaY: number): ScrollDirection {
  if (deltaX === 0 && deltaY === 0) return 'unknown';
  return Math.abs(deltaX) > Math.abs(deltaY) ? 'horizontal' : 'vertical';
}

export function findPointerFocusTarget(
  x: number,
  y: number,
  rootView: IHosannaView<ViewState> | undefined,
  hit: unknown
): PointerFocusTarget | undefined {
  return findCollectionViewForPointer(x, y, rootView, hit);
}

export function findPointerFocusTargetAtCoordinates(
  x: number,
  y: number,
  rootView: IHosannaView<ViewState> | undefined
): PointerFocusTarget | undefined {
  return findCollectionViewAtCoordinates(x, y, rootView);
}

export function resolvePointerFocusKey(target: PointerFocusTarget | undefined, point: PointerPoint): string | undefined {
  const resolvedTarget = target?.resolvePointerTarget?.(point);
  if (!target || !resolvedTarget) return undefined;
  return `${target._hid}:${resolvedTarget.rowIndex}:${resolvedTarget.itemIndex}`;
}

export function focusPointerTargetAtPoint(
  target: PointerFocusTarget | undefined,
  point: PointerPoint,
  options: { mode: PointerFocusMode; commit: boolean }
): boolean {
  return target?.focusItemAtPoint?.(point, options) === true;
}

export function suppressPointerFocusIndicator(target: PointerFocusTarget | undefined): void {
  target?.suppressPointerFocusIndicator?.();
}

export function restorePointerFocusIndicatorAtPoint(target: PointerFocusTarget | undefined, point: PointerPoint): boolean {
  return target?.restorePointerFocusIndicatorAtPoint?.(point) === true;
}

export function findCollectionView(view: IHosannaView<ViewState> | undefined): CollectionViewView | undefined {
  let current: IHosannaView<ViewState> | undefined = view;
  while (current) {
    if (current instanceof CollectionViewView) return current;
    const ownerCollectionView = findCollectionViewFromFragmentOwner(current);
    if (ownerCollectionView) return ownerCollectionView;
    current = current.parent as IHosannaView<ViewState> | undefined;
  }
  return undefined;
}

export function findCollectionViewFromHit(hit: unknown): CollectionViewView | undefined {
  if (!hit) return undefined;
  const direct = findCollectionView(hit as IHosannaView<ViewState>);
  if (direct) return direct;

  let current: unknown = hit;
  const visited = new Set<unknown>();
  while (current && !visited.has(current)) {
    visited.add(current);

    const boundView = (current as { boundView?: IHosannaView<ViewState> }).boundView;
    const boundCollectionView = findCollectionView(boundView);
    if (boundCollectionView) return boundCollectionView;

    const parentGetter = (current as { getParent?: () => unknown }).getParent;
    current = parentGetter ? parentGetter.call(current) : undefined;
  }

  return undefined;
}

export function findCollectionViewForPointer(
  x: number,
  y: number,
  rootView: IHosannaView<ViewState> | undefined,
  hit: unknown
): CollectionViewView | undefined {
  const hitCollectionView = findCollectionViewFromHit(hit);
  if (hitCollectionView) return hitCollectionView;
  // SafeArea reserves a full-viewport layout box. Its empty space is not an
  // input surface; controls inside it still arrive as their own hit and block
  // the collection underneath, as do popup and modal input roots.
  if (hit && !(hit instanceof SafeAreaView)) return undefined;
  return findCollectionViewAtCoordinates(x, y, rootView);
}

function findCollectionViewFromFragmentOwner(view: IHosannaView<ViewState>): CollectionViewView | undefined {
  const fragmentOwner = (view as IHosannaView<ViewState> & {
    fragmentOwner?: {
      row?: {
        parent?: unknown;
      };
    };
  }).fragmentOwner;
  const ownerParent = fragmentOwner?.row?.parent;
  return ownerParent instanceof CollectionViewView ? ownerParent : undefined;
}

export function findCollectionViewAtCoordinates(
  x: number,
  y: number,
  rootView: IHosannaView<ViewState> | undefined
): CollectionViewView | undefined {
  if (!rootView || !rootView.visible) return undefined;

  const subViews = rootView.subViews ?? [];
  for (let i = subViews.length - 1; i >= 0; i--) {
    const found = findCollectionViewAtCoordinates(x, y, subViews[i] as IHosannaView<ViewState>);
    if (found) return found;
  }

  const children = rootView.children ?? [];
  for (let i = children.length - 1; i >= 0; i--) {
    const found = findCollectionViewAtCoordinates(x, y, children[i] as IHosannaView<ViewState>);
    if (found) return found;
  }

  if (rootView instanceof CollectionViewView && isPointInViewBounds(x, y, rootView)) {
    return rootView;
  }

  return undefined;
}

function isPointInViewBounds(x: number, y: number, view: IHosannaView<ViewState>): boolean {
  const bounds = view.getBoundsInApp();
  const sizedView = view as IHosannaView<ViewState> & { width?: number; height?: number };
  const pointerBounds = view instanceof CollectionViewView ? getCollectionViewPointerBounds(view, bounds) : undefined;
  const width = pointerBounds?.width || bounds.width || sizedView.calculatedWidth || sizedView.width || 0;
  const height = pointerBounds?.height || bounds.height || sizedView.calculatedHeight || sizedView.height || 0;
  return x >= bounds.x && x <= bounds.x + width && y >= bounds.y && y <= bounds.y + height;
}

function getCollectionViewPointerBounds(
  view: CollectionViewView,
  bounds: { x: number; y: number; width: number; height: number }
): { width: number; height: number } {
  const collectionView = view as unknown as CollectionViewPointerBoundsSource;

  const width = bounds.width || collectionView.rows?.reduce((maxWidth: number, row) => {
    return Math.max(maxWidth, (row.xOffset || 0) + (row.viewportWidth || 0));
  }, 0) || 0;
  const height = bounds.height || collectionView.rows?.reduce((maxBottom: number, row) => {
    return Math.max(maxBottom, (row.renderedListPosition || 0) + (row.getHeight?.() || 0));
  }, 0) || getOwnNumericProperty(collectionView, 'viewportHeight') || 0;
  return { width, height };
}

function getOwnNumericProperty(source: unknown, property: string): number | undefined {
  const value = Object.prototype.hasOwnProperty.call(source, property)
    ? (source as Record<string, unknown>)[property]
    : undefined;
  return typeof value === 'number' ? value : undefined;
}
