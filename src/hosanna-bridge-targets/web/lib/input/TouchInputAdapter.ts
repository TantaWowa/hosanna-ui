import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsDragEvent, HsInputEvent, HsInputPhase, HsPointerEvent, IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';
import { findElementAtCoordinates } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { findCollectionViewForPointer, findScrollController, getScrollDirection } from './scroll-utils';
import type { ScrollController } from './scroll-utils';
import { getInputDebugControllerName, getInputDebugViewId, logInputAdapterDebug } from './input-debug-log';
import { NativeBackSwipeRecognizer } from '@hs-src/hosanna-ui/lib/input/NativeBackSwipeRecognizer';
import { findDragController } from '@hs-src/hosanna-ui/lib/input/DragController';
import type { DragEvent, ResolvedDragController } from '@hs-src/hosanna-ui/lib/input/DragController';

interface ITouchInputAdapterConfig {
  getRootView: () => IHosannaView<ViewState> | undefined;
  sourceAdapterName?: string;
}

interface TouchPressTarget extends BaseView<ViewState> {
  focusItemAtPoint(point: { x: number; y: number }, options: { mode: 'press'; commit: boolean }): boolean;
  beginPointerInteractionAtPoint?(point: { x: number; y: number }): boolean;
  endPointerInteraction?(): void;
  suppressPointerFocusIndicator(): void;
}

export type NativeTouchInputPhase = 'start' | 'move' | 'end' | 'cancel';

export interface NativeTouchInputEvent {
  phase: NativeTouchInputPhase;
  sceneX: number;
  sceneY: number;
  pointerId?: number;
  pointerType?: string;
  timestamp?: number;
  nativeEvent?: unknown;
}

export type NativeAccessibilityAction = 'focus' | 'click';

const TAP_MOVE_THRESHOLD_PX = 28;
const LONG_PRESS_MS = 500;
const DRAG_THRESHOLD_PX = 18;

function shouldLogFrameDebugSample(count: number): boolean {
  return count <= 2 || count % 20 === 0;
}

function shouldLogTickDebugSample(count: number): boolean {
  return count === 1 || count === 30 || count === 60;
}

interface WebRendererBackedView extends IHosannaView<ViewState> {
  _renderer?: { _hid?: string; div?: HTMLElement };
}

function getNativeEventTarget(nativeEvent: unknown): EventTarget | null {
  if (typeof nativeEvent !== 'object' || nativeEvent === null || !('target' in nativeEvent)) {
    return null;
  }
  return (nativeEvent as { target?: EventTarget | null }).target ?? null;
}

/**
 * Resolve the Hosanna view represented by the browser's real paint-order hit.
 * Flattened view traversal can have a different order from the DOM and select
 * full-screen content behind floating controls such as bottom navigation.
 */
function findViewForNativeTarget(
  rootView: IHosannaView<ViewState> | undefined,
  target: EventTarget | null,
): BaseView<ViewState> | undefined {
  if (!rootView || !target || !('parentNode' in target)) return undefined;

  const viewsByElement = new Map<Node, BaseView<ViewState>>();
  const visited = new Set<IHosannaView<ViewState>>();
  const pending: IHosannaView<ViewState>[] = [rootView];
  while (pending.length > 0) {
    const view = pending.pop() as WebRendererBackedView;
    if (visited.has(view)) continue;
    visited.add(view);

    const rendererElement = view._renderer?.div;
    if (rendererElement) {
      viewsByElement.set(rendererElement, view as unknown as BaseView<ViewState>);
    }
    pending.push(...(view.subViews ?? []), ...(view.children ?? []));
  }

  let current: Node | null = target as Node;
  while (current) {
    const view = viewsByElement.get(current);
    if (view) return view;
    current = current.parentNode;
  }
  return undefined;
}

function findTouchActivationTarget(view: BaseView<ViewState> | undefined): BaseView<ViewState> | undefined {
  let current = view;
  while (current) {
    if (typeof (current as { onClick?: unknown }).onClick === 'function' || current.canReceiveFocus) {
      return current;
    }
    current = current.parent as BaseView<ViewState> | undefined;
  }
  return view;
}

export class TouchInputAdapter implements IUIInputAdapter {
  readonly name = 'touch';
  enabled = true;
  private manager: IInputAdapterManager | undefined;
  private config: ITouchInputAdapterConfig;

  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerStartTime = 0;
  private isPointerDown = false;
  private isDragging = false;
  private longPressTimer: ReturnType<typeof setTimeout> | undefined;
  /** True once the long-press handler has fired for the active pointer. */
  private longPressFired = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private activePointerId: number | undefined;
  private activePointerType = '';
  private activeNativeTarget: EventTarget | null = null;
  private activeScrollController: ScrollController | undefined;
  private activeDragTarget: ResolvedDragController | undefined;
  private hasClaimedDrag = false;
  private activePressTarget: TouchPressTarget | undefined;
  private isBackSwipeActive = false;
  private nativeMoveLogCount = 0;
  private dragUpdateLogCount = 0;
  private tickLogCount = 0;
  private pointerDownEvent: HsPointerEvent = {
    type: HsInputEventType.PointerDown,
    timestamp: 0,
    sceneX: 0,
    sceneY: 0,
    sourceAdapter: this.name,
    consumed: false,
  };
  private pointerUpEvent: HsPointerEvent = {
    type: HsInputEventType.PointerUp,
    timestamp: 0,
    sceneX: 0,
    sceneY: 0,
    sourceAdapter: this.name,
    consumed: false,
  };
  private pointerDragEvent: HsDragEvent = {
    type: HsInputEventType.PointerDrag,
    timestamp: 0,
    sceneX: 0,
    sceneY: 0,
    sourceAdapter: this.name,
    consumed: false,
    totalDeltaX: 0,
    totalDeltaY: 0,
    frameDeltaX: 0,
    frameDeltaY: 0,
    velocityX: 0,
    velocityY: 0,
  };
  private dragEvent: DragEvent = {
    type: 'drag',
    phase: 'start',
    view: undefined as never,
    sceneX: 0,
    sceneY: 0,
    startSceneX: 0,
    startSceneY: 0,
    frameDeltaX: 0,
    frameDeltaY: 0,
    totalDeltaX: 0,
    totalDeltaY: 0,
    velocityX: 0,
    velocityY: 0,
    timestamp: 0,
    sourceAdapter: this.name,
    cancelled: false,
  };
  private tapKeyEvent: HsInputEvent = {
    type: HsInputEventType.Key,
    key: Key.Ok,
    rawKey: 'OK',
    keyState: KeyState.None,
    direction: Direction.None,
    isKeyPress: false,
    isKeyRelease: false,
    timestamp: 0,
    sourceAdapter: this.name,
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    preventDefault: false,
    // @ts-ignore - platform/config-dependent: populated by FocusManager during dispatch.
    view: undefined,
  };
  private backKeyEvent: HsInputEvent = {
    type: HsInputEventType.Key,
    key: Key.Back,
    rawKey: 'Back',
    keyState: KeyState.None,
    direction: Direction.None,
    isKeyPress: false,
    isKeyRelease: false,
    timestamp: 0,
    sourceAdapter: this.name,
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    preventDefault: false,
    // @ts-ignore - platform/config-dependent: populated by FocusManager during dispatch.
    view: undefined,
  };
  private readonly backSwipeRecognizer: NativeBackSwipeRecognizer;

  constructor(config: ITouchInputAdapterConfig) {
    this.config = config;
    this.backSwipeRecognizer = new NativeBackSwipeRecognizer({
      getViewportWidth: () => this.config.getRootView()?.getBounds?.().width,
      dispatchBackTap: () => this.dispatchBackTap(),
    });
  }

  attach(manager: IInputAdapterManager): void {
    this.manager = manager;
    logInputAdapterDebug(this.sourceAdapterName, 'attach', {
      downstream: 'hsinput/scrollController',
    });
  }

  handleNativeTouchEvent(event: NativeTouchInputEvent): void {
    if (!this.enabled) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.ignored', {
        reason: 'adapterDisabled',
        phase: event.phase,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.sceneX,
        y: event.sceneY,
      });
      return;
    }

    const isBackSwipeEvent = this.backSwipeRecognizer.handleTouchEvent(event);
    if (isBackSwipeEvent) {
      if (!this.isBackSwipeActive) {
        this.isBackSwipeActive = true;
        if (this.isPointerDown) {
          this.handleTouchCancel({ ...event, phase: 'cancel' });
        }
      }
      if (event.phase === 'end' || event.phase === 'cancel') {
        this.isBackSwipeActive = false;
      }
      return;
    }
    if (this.isBackSwipeActive) {
      if (event.phase === 'end' || event.phase === 'cancel') {
        this.isBackSwipeActive = false;
      }
      return;
    }
    if (event.phase !== 'move' || this.shouldLogNativeMoveSample()) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.received', {
        phase: event.phase,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.sceneX,
        y: event.sceneY,
        sample: event.phase === 'move' ? this.nativeMoveLogCount : undefined,
      });
    }

    if (event.phase === 'start') {
      this.handleTouchStart(event);
    } else if (event.phase === 'move') {
      this.handleTouchMove(event);
    } else if (event.phase === 'end') {
      this.handleTouchEnd(event);
    } else {
      this.handleTouchCancel(event);
    }
  }

  /** Synchronize a native screen-reader action with Hosanna focus/activation. */
  handleNativeAccessibilityAction(action: NativeAccessibilityAction, sceneX: number, sceneY: number): boolean {
    if (!this.enabled) {
      return false;
    }
    if (action === 'click') {
      return this.handleTap(sceneX, sceneY);
    }
    return this.focusAtPoint(sceneX, sceneY);
  }

  _tick(delta: number): void {
    if (this.activeScrollController?.isActive) {
      if (this.shouldLogTickSample()) {
        logInputAdapterDebug(this.sourceAdapterName, 'touch.tick.scrollController', {
          delta,
          scrollController: getInputDebugControllerName(this.activeScrollController),
          sample: this.tickLogCount,
        });
      }
      this.activeScrollController.tick(delta);
    }
  }

  detach(): void {
    this.cancelActiveInput();
    this.longPressFired = false;
    this.manager = undefined;
    this.activeScrollController = undefined;
    this.activeDragTarget = undefined;
    this.hasClaimedDrag = false;
    this.activePressTarget = undefined;
    this.activePointerId = undefined;
    this.activePointerType = '';
    this.activeNativeTarget = null;
    this.isBackSwipeActive = false;
    this.isPointerDown = false;
    this.isDragging = false;
    this.nativeMoveLogCount = 0;
    this.dragUpdateLogCount = 0;
    this.tickLogCount = 0;
    logInputAdapterDebug(this.sourceAdapterName, 'detach');
  }

  onEnabledChanged(enabled: boolean): void {
    if (!enabled) this.cancelActiveInput();
  }

  cancelActiveInput(): void {
    if (this.isPointerDown) {
      this.handleTouchCancel({
        phase: 'cancel',
        sceneX: this.lastDragX,
        sceneY: this.lastDragY,
        pointerId: this.activePointerId,
        pointerType: this.activePointerType,
        timestamp: performance.now(),
      });
    } else {
      this.finishActivePointer('cancel');
    }
    this.isBackSwipeActive = false;
  }

  private get sourceAdapterName(): string {
    return this.config.sourceAdapterName ?? this.name;
  }

  private handleTouchStart(event: NativeTouchInputEvent): void {
    this.finishActivePointer('cancel');

    const x = event.sceneX;
    const y = event.sceneY;
    this.pointerStartX = x;
    this.pointerStartY = y;
    this.lastDragX = x;
    this.lastDragY = y;
    this.pointerStartTime = event.timestamp ?? performance.now();
    this.isPointerDown = true;
    this.isDragging = false;
    this.longPressFired = false;
    this.activePointerId = event.pointerId;
    this.activePointerType = event.pointerType ?? '';
    this.activeNativeTarget = getNativeEventTarget(event.nativeEvent);
    this.activeScrollController = undefined;
    this.activeDragTarget = undefined;
    this.hasClaimedDrag = false;
    this.activePressTarget = undefined;
    this.nativeMoveLogCount = 0;
    this.dragUpdateLogCount = 0;
    this.tickLogCount = 0;
    logInputAdapterDebug(this.sourceAdapterName, 'touch.start.state', {
      pointerId: this.activePointerId,
      pointerType: this.activePointerType,
      x,
      y,
      timestamp: this.pointerStartTime,
    });

    const rootView = this.config.getRootView();
    if (rootView) {
      const domHitView = findViewForNativeTarget(rootView, this.activeNativeTarget);
      const coordinateHitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>);
      const hitView = domHitView ?? coordinateHitView;
      const dragTarget = findDragController(hitView);
      if (dragTarget) {
        this.activeDragTarget = dragTarget;
        const claimed = dragTarget.controller.beginDrag(this.prepareDragEvent('start', event, 0, 0));
        if (claimed) {
          this.hasClaimedDrag = true;
          this.isDragging = true;
        } else {
          this.activeDragTarget = undefined;
        }
      }
      const pressTarget = this.hasClaimedDrag
        ? undefined
        : findCollectionViewForPointer(x, y, rootView, hitView) as TouchPressTarget | undefined;
      this.activePressTarget = pressTarget;
      if (pressTarget) {
        this.focusView(pressTarget);
        const focusedAtPoint = pressTarget.focusItemAtPoint({ x, y }, { mode: 'press', commit: false });
        // Pointer focus is still real focus: keep the focus owner, indices, and
        // events, but do not paint TV-style focus feedback for touch input.
        pressTarget.suppressPointerFocusIndicator();
        pressTarget.beginPointerInteractionAtPoint?.({ x, y });
        logInputAdapterDebug(this.sourceAdapterName, 'touch.start.pressTargetFocus', {
          pressTarget: getInputDebugViewId(pressTarget),
          focusedAtPoint,
          commit: false,
        });
      }
      const scrollTarget = pressTarget ?? hitView;
      this.activeScrollController = this.hasClaimedDrag
        ? undefined
        : scrollTarget ? findScrollController(scrollTarget) : undefined;
      logInputAdapterDebug(this.sourceAdapterName, 'touch.start.targets', {
        domHitView: getInputDebugViewId(domHitView),
        coordinateHitView: getInputDebugViewId(coordinateHitView),
        hitView: getInputDebugViewId(hitView),
        pressTarget: getInputDebugViewId(pressTarget),
        scrollTarget: getInputDebugViewId(scrollTarget),
        scrollController: getInputDebugControllerName(this.activeScrollController),
      });
    } else {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.start.noRootView', { x, y });
    }

    this.dispatchPointerDownEvent(event);

    if (!this.hasClaimedDrag) {
      this.longPressTimer = setTimeout(() => {
        if (this.isPointerDown && !this.isDragging) {
          this.longPressFired = true;
          this.handleLongPress(x, y);
        }
      }, LONG_PRESS_MS);
    }
  }

  private handleTouchMove(event: NativeTouchInputEvent): void {
    if (!this.isPointerDown) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.move.ignored', {
        reason: 'noActivePointer',
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.sceneX,
        y: event.sceneY,
      });
      return;
    }
    if (this.activePointerId !== undefined && event.pointerId !== undefined && event.pointerId !== this.activePointerId) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.move.ignoredPointerMismatch', {
        activePointerId: this.activePointerId,
        eventPointerId: event.pointerId,
      });
      return;
    }

    const x = event.sceneX;
    const y = event.sceneY;
    const totalDx = x - this.pointerStartX;
    const totalDy = y - this.pointerStartY;
    const totalDistance = Math.max(Math.abs(totalDx), Math.abs(totalDy));

    if (this.hasClaimedDrag) {
      const frameDx = x - this.lastDragX;
      const frameDy = y - this.lastDragY;
      this.lastDragX = x;
      this.lastDragY = y;
      this.activeDragTarget?.controller.updateDrag(this.prepareDragEvent('update', event, frameDx, frameDy));
      this.dispatchPointerDragEvent(event, frameDx, frameDy, totalDx, totalDy, this.shouldLogDragUpdateSample());
      return;
    }

    if (!this.isDragging && totalDistance > DRAG_THRESHOLD_PX) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.thresholdCrossed', {
        threshold: DRAG_THRESHOLD_PX,
        totalDistance,
        totalDeltaX: totalDx,
        totalDeltaY: totalDy,
        direction: getScrollDirection(totalDx, totalDy),
        scrollController: getInputDebugControllerName(this.activeScrollController),
      });
      this.isDragging = true;
      this.activePressTarget?.endPointerInteraction?.();
      this.activePressTarget?.suppressPointerFocusIndicator();
      if (this.longPressTimer) {
        clearTimeout(this.longPressTimer);
        this.longPressTimer = undefined;
      }
      if (this.activeScrollController) {
        const beginEvent = {
          x: this.pointerStartX,
          y: this.pointerStartY,
          phase: 'start' as const,
          source: 'pointer' as const,
          scrollType: 'pixel-perfect' as const,
          direction: getScrollDirection(totalDx, totalDy),
          timestamp: this.pointerStartTime,
        };
        logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.begin', {
          ...beginEvent,
          totalDeltaX: totalDx,
          totalDeltaY: totalDy,
          scrollController: getInputDebugControllerName(this.activeScrollController),
        });
        const handled = this.activeScrollController.beginScroll(beginEvent);
        logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.begin.result', {
          handled,
          scrollController: getInputDebugControllerName(this.activeScrollController),
        });
      } else {
        logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.begin.noScrollController', {
          x: this.pointerStartX,
          y: this.pointerStartY,
          direction: getScrollDirection(totalDx, totalDy),
          totalDeltaX: totalDx,
          totalDeltaY: totalDy,
        });
      }
    }

    if (this.isDragging) {
      const timestamp = event.timestamp ?? performance.now();
      const frameDx = x - this.lastDragX;
      const frameDy = y - this.lastDragY;
      this.lastDragX = x;
      this.lastDragY = y;
      const shouldLogDragUpdate = this.shouldLogDragUpdateSample();

      if (this.activeScrollController) {
        const updateEvent = {
          x,
          y,
          phase: 'update' as const,
          source: 'pointer' as const,
          scrollType: 'pixel-perfect' as const,
          direction: getScrollDirection(totalDx, totalDy),
          deltaX: frameDx,
          deltaY: frameDy,
          totalDeltaX: totalDx,
          totalDeltaY: totalDy,
          timestamp,
        };
        if (shouldLogDragUpdate) {
          logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.update', {
            ...updateEvent,
            frameDeltaX: frameDx,
            frameDeltaY: frameDy,
            scrollController: getInputDebugControllerName(this.activeScrollController),
            sample: this.dragUpdateLogCount,
          });
        }
        const handled = this.activeScrollController.updateScroll(updateEvent);
        if (shouldLogDragUpdate) {
          logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.update.result', {
            handled,
            scrollController: getInputDebugControllerName(this.activeScrollController),
            sample: this.dragUpdateLogCount,
          });
        }
      } else {
        if (shouldLogDragUpdate) {
          logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.update.noScrollController', {
            x,
            y,
            frameDeltaX: frameDx,
            frameDeltaY: frameDy,
            totalDeltaX: totalDx,
            totalDeltaY: totalDy,
            sample: this.dragUpdateLogCount,
          });
        }
      }
      this.dispatchPointerDragEvent(event, frameDx, frameDy, totalDx, totalDy, shouldLogDragUpdate);
    }
  }

  private handleTouchEnd(event: NativeTouchInputEvent): void {
    if (!this.isPointerDown) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.end.ignored', {
        reason: 'noActivePointer',
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.sceneX,
        y: event.sceneY,
      });
      return;
    }
    if (this.activePointerId !== undefined && event.pointerId !== undefined && event.pointerId !== this.activePointerId) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.end.ignoredPointerMismatch', {
        activePointerId: this.activePointerId,
        eventPointerId: event.pointerId,
      });
      return;
    }

    const x = event.sceneX;
    const y = event.sceneY;
    const elapsed = (event.timestamp ?? performance.now()) - this.pointerStartTime;
    const totalMove = Math.abs(x - this.pointerStartX) + Math.abs(y - this.pointerStartY);

    if (this.hasClaimedDrag) {
      this.activeDragTarget?.controller.endDrag(this.prepareDragEvent('end', event, x - this.lastDragX, y - this.lastDragY));
    } else if (this.isDragging && this.activeScrollController) {
      const endEvent = {
        x,
        y,
        phase: 'end' as const,
        source: 'pointer' as const,
        scrollType: 'pixel-perfect' as const,
        direction: getScrollDirection(x - this.pointerStartX, y - this.pointerStartY),
        timestamp: event.timestamp ?? performance.now(),
      };
      logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.end', {
        ...endEvent,
        elapsed,
        totalMove,
        scrollController: getInputDebugControllerName(this.activeScrollController),
      });
      this.activeScrollController.endScroll(endEvent);
      logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.end.result', {
        scrollController: getInputDebugControllerName(this.activeScrollController),
      });
    } else if (this.isDragging) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.end.noScrollController', {
        x,
        y,
        direction: getScrollDirection(x - this.pointerStartX, y - this.pointerStartY),
        elapsed,
        totalMove,
      });
    } else if (!this.isDragging && !this.longPressFired && totalMove < TAP_MOVE_THRESHOLD_PX) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.tap.detected', {
        x,
        y,
        elapsed,
        totalMove,
      });
      this.handleTap(x, y);
    } else {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.end.noTap', {
        x,
        y,
        elapsed,
        totalMove,
        isDragging: this.isDragging,
      });
    }

    // Dispatch before cleanup so dispatchPointerUpEvent's `?? this.activePointerId/Type` fallback
    // still resolves when the native event omits pointerId/pointerType (matches handleTouchCancel).
    this.dispatchPointerUpEvent(event, 'finish');
    this.finishActivePointer('complete');
  }

  private handleTouchCancel(event: NativeTouchInputEvent): void {
    if (!this.isPointerDown) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.cancel.ignored', {
        reason: 'noActivePointer',
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.sceneX,
        y: event.sceneY,
      });
      return;
    }
    if (this.activePointerId !== undefined && event.pointerId !== undefined && event.pointerId !== this.activePointerId) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.cancel.ignoredPointerMismatch', {
        activePointerId: this.activePointerId,
        eventPointerId: event.pointerId,
      });
      return;
    }
    logInputAdapterDebug(this.sourceAdapterName, 'touch.cancel', {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      x: event.sceneX,
      y: event.sceneY,
    });
    this.dispatchPointerUpEvent(event, 'cancel');
    this.finishActivePointer('cancel');
  }

  private handleTap(x: number, y: number): boolean {
    const rootView = this.config.getRootView();
    if (!rootView) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.tap.noRootView', { x, y });
      return false;
    }

    const domHitView = findViewForNativeTarget(rootView, this.activeNativeTarget);
    const coordinateHitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>, true);
    const hitView = domHitView ?? coordinateHitView;
    const pressTarget = findCollectionViewForPointer(x, y, rootView, hitView) as TouchPressTarget | undefined;
    if (pressTarget) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.tap.pressTarget', {
        pressTarget: getInputDebugViewId(pressTarget),
        x,
        y,
      });
      this.focusView(pressTarget);
      const focusedAtPoint = pressTarget.focusItemAtPoint({ x, y }, { mode: 'press', commit: true });
      logInputAdapterDebug(this.sourceAdapterName, 'touch.tap.pressTargetFocus', {
        pressTarget: getInputDebugViewId(pressTarget),
        focusedAtPoint,
      });
      if (!focusedAtPoint) {
        pressTarget.suppressPointerFocusIndicator();
        return false;
      }
      this.dispatchTapOkKey(x, y, true);
      setTimeout(() => this.dispatchTapOkKey(x, y, false), 50);
      pressTarget.suppressPointerFocusIndicator();
      return true;
    }

    const foundView = findTouchActivationTarget(hitView);
    if (foundView) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.tap.viewTarget', {
        targetView: getInputDebugViewId(foundView),
        x,
        y,
      });
      this.focusView(foundView);
      this.dispatchTapOkKey(x, y, true);
      setTimeout(() => this.dispatchTapOkKey(x, y, false), 50);
      return true;
    }

    logInputAdapterDebug(this.sourceAdapterName, 'touch.tap.noTarget', { x, y });
    return false;
  }

  private focusAtPoint(x: number, y: number): boolean {
    const rootView = this.config.getRootView();
    if (!rootView) {
      return false;
    }

    const hitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>, true);
    const pressTarget = findCollectionViewForPointer(x, y, rootView, hitView) as TouchPressTarget | undefined;
    if (pressTarget) {
      this.focusView(pressTarget);
      const focusedAtPoint = pressTarget.focusItemAtPoint({ x, y }, { mode: 'press', commit: true });
      pressTarget.suppressPointerFocusIndicator();
      return focusedAtPoint;
    }

    const foundView = findTouchActivationTarget(hitView);
    if (!foundView) {
      return false;
    }
    this.focusView(foundView);
    return true;
  }

  private handleLongPress(x: number, y: number): void {
    const rootView = this.config.getRootView();
    if (!rootView) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.longPress.noRootView', { x, y });
      return;
    }

    const domHitView = findViewForNativeTarget(rootView, this.activeNativeTarget);
    const coordinateHitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>, true);
    const hitView = domHitView ?? coordinateHitView;
    const pressTarget = findCollectionViewForPointer(x, y, rootView, hitView) as TouchPressTarget | undefined;
    if (pressTarget) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.longPress.pressTarget', {
        pressTarget: getInputDebugViewId(pressTarget),
        x,
        y,
      });
      this.focusView(pressTarget);
      const focusedAtPoint = pressTarget.focusItemAtPoint({ x, y }, { mode: 'press', commit: false });
      pressTarget.suppressPointerFocusIndicator();
      logInputAdapterDebug(this.sourceAdapterName, 'touch.longPress.pressTargetFocus', {
        pressTarget: getInputDebugViewId(pressTarget),
        focusedAtPoint,
      });
      return;
    }

    const foundView = findTouchActivationTarget(hitView);
    if (foundView) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.longPress.viewTarget', {
        targetView: getInputDebugViewId(foundView),
        x,
        y,
      });
      this.focusView(foundView);
      return;
    }

    logInputAdapterDebug(this.sourceAdapterName, 'touch.longPress.noTarget', { x, y });
  }

  private focusView(view: BaseView<ViewState>): void {
    const focusManager = AppUtils.resolve<IFocusManager>('focusManager', false);
    if (focusManager?.focusedView === view) return;
    logInputAdapterDebug(this.sourceAdapterName, 'focus.set', {
      targetView: getInputDebugViewId(view),
      reason: 'pointerTap',
    });
    focusManager?.setFocus(view, false, 'pointerTap');
  }

  private dispatchTapOkKey(x: number, y: number, pressed: boolean): void {
    if (!this.manager) return;
    logInputAdapterDebug(this.sourceAdapterName, 'tapOkKey.dispatch', { key: Key.Ok, pressed });
    this.tapKeyEvent.key = Key.Ok;
    this.tapKeyEvent.rawKey = 'OK';
    this.tapKeyEvent.keyState = pressed ? KeyState.Press : KeyState.Release;
    this.tapKeyEvent.phase = pressed ? 'start' : 'finish';
    this.tapKeyEvent.direction = Direction.None;
    this.tapKeyEvent.isKeyPress = pressed;
    this.tapKeyEvent.isKeyRelease = !pressed;
    this.tapKeyEvent.timestamp = performance.now();
    this.tapKeyEvent.sourceAdapter = this.sourceAdapterName;
    this.tapKeyEvent.sceneX = x;
    this.tapKeyEvent.sceneY = y;
    this.tapKeyEvent.consumed = false;
    this.tapKeyEvent.isInputCancelled = false;
    this.tapKeyEvent.preventDefault = false;
    this.tapKeyEvent.longPress = undefined;
    this.tapKeyEvent.target = undefined;
    this.tapKeyEvent.isFocusHandledByView = false;
    this.tapKeyEvent.view = undefined as never;
    this.manager.dispatchInputEvent(this.tapKeyEvent);
  }

  private dispatchBackTap(): boolean {
    if (!this.manager) return false;
    this.dispatchBackKey(true);
    setTimeout(() => this.dispatchBackKey(false), 50);
    return true;
  }

  private dispatchBackKey(pressed: boolean): void {
    if (!this.manager) return;
    logInputAdapterDebug(this.sourceAdapterName, 'backSwipeKey.dispatch', { key: Key.Back, pressed });
    this.backKeyEvent.key = Key.Back;
    this.backKeyEvent.rawKey = 'Back';
    this.backKeyEvent.keyState = pressed ? KeyState.Press : KeyState.Release;
    this.backKeyEvent.phase = pressed ? 'start' : 'finish';
    this.backKeyEvent.direction = Direction.None;
    this.backKeyEvent.isKeyPress = pressed;
    this.backKeyEvent.isKeyRelease = !pressed;
    this.backKeyEvent.timestamp = performance.now();
    this.backKeyEvent.sourceAdapter = this.sourceAdapterName;
    this.backKeyEvent.sceneX = this.lastDragX;
    this.backKeyEvent.sceneY = this.lastDragY;
    this.backKeyEvent.consumed = false;
    this.backKeyEvent.isInputCancelled = false;
    this.backKeyEvent.preventDefault = false;
    this.backKeyEvent.longPress = undefined;
    this.backKeyEvent.target = undefined;
    this.backKeyEvent.isFocusHandledByView = false;
    this.backKeyEvent.view = undefined as never;
    this.manager.dispatchInputEvent(this.backKeyEvent);
  }

  private dispatchPointerDownEvent(event: NativeTouchInputEvent): void {
    if (!this.manager) return;
    this.pointerDownEvent.type = HsInputEventType.PointerDown;
    this.pointerDownEvent.phase = 'start';
    this.pointerDownEvent.timestamp = event.timestamp ?? performance.now();
    this.pointerDownEvent.sceneX = event.sceneX;
    this.pointerDownEvent.sceneY = event.sceneY;
    this.pointerDownEvent.sourceAdapter = this.sourceAdapterName;
    this.pointerDownEvent.nativeEvent = event.nativeEvent;
    this.pointerDownEvent.pointerId = event.pointerId ?? this.activePointerId;
    this.pointerDownEvent.pointerType = event.pointerType ?? this.activePointerType;
    this.pointerDownEvent.consumed = false;
    this.pointerDownEvent.isInputCancelled = false;
    logInputAdapterDebug(this.sourceAdapterName, 'hsinput.dispatch', {
      type: this.pointerDownEvent.type,
      phase: this.pointerDownEvent.phase,
      x: this.pointerDownEvent.sceneX,
      y: this.pointerDownEvent.sceneY,
      pointerId: this.pointerDownEvent.pointerId,
      pointerType: this.pointerDownEvent.pointerType,
    });
    this.manager.dispatchInputEvent(this.pointerDownEvent);
  }

  private dispatchPointerUpEvent(event: NativeTouchInputEvent, phase: Extract<HsInputPhase, 'finish' | 'cancel'>): void {
    if (!this.manager) return;
    this.pointerUpEvent.type = HsInputEventType.PointerUp;
    this.pointerUpEvent.phase = phase;
    this.pointerUpEvent.timestamp = event.timestamp ?? performance.now();
    this.pointerUpEvent.sceneX = event.sceneX;
    this.pointerUpEvent.sceneY = event.sceneY;
    this.pointerUpEvent.sourceAdapter = this.sourceAdapterName;
    this.pointerUpEvent.nativeEvent = event.nativeEvent;
    this.pointerUpEvent.pointerId = event.pointerId ?? this.activePointerId;
    this.pointerUpEvent.pointerType = event.pointerType ?? this.activePointerType;
    this.pointerUpEvent.consumed = false;
    this.pointerUpEvent.isInputCancelled = phase === 'cancel';
    logInputAdapterDebug(this.sourceAdapterName, 'hsinput.dispatch', {
      type: this.pointerUpEvent.type,
      phase: this.pointerUpEvent.phase,
      x: this.pointerUpEvent.sceneX,
      y: this.pointerUpEvent.sceneY,
      pointerId: this.pointerUpEvent.pointerId,
      pointerType: this.pointerUpEvent.pointerType,
      isInputCancelled: this.pointerUpEvent.isInputCancelled,
    });
    this.manager.dispatchInputEvent(this.pointerUpEvent);
  }

  private dispatchPointerDragEvent(
    event: NativeTouchInputEvent,
    frameDx: number,
    frameDy: number,
    totalDx: number,
    totalDy: number,
    shouldLog = true,
  ): void {
    if (!this.manager) return;
    this.pointerDragEvent.phase = 'repeat';
    this.pointerDragEvent.timestamp = event.timestamp ?? performance.now();
    this.pointerDragEvent.sceneX = event.sceneX;
    this.pointerDragEvent.sceneY = event.sceneY;
    this.pointerDragEvent.sourceAdapter = this.sourceAdapterName;
    this.pointerDragEvent.nativeEvent = event.nativeEvent;
    this.pointerDragEvent.pointerId = event.pointerId;
    this.pointerDragEvent.pointerType = event.pointerType;
    this.pointerDragEvent.consumed = false;
    this.pointerDragEvent.isInputCancelled = false;
    this.pointerDragEvent.frameDeltaX = frameDx;
    this.pointerDragEvent.frameDeltaY = frameDy;
    this.pointerDragEvent.totalDeltaX = totalDx;
    this.pointerDragEvent.totalDeltaY = totalDy;
    this.pointerDragEvent.velocityX = 0;
    this.pointerDragEvent.velocityY = 0;
    if (shouldLog) {
      logInputAdapterDebug(this.sourceAdapterName, 'hsinput.dispatch', {
        type: this.pointerDragEvent.type,
        phase: this.pointerDragEvent.phase,
        x: this.pointerDragEvent.sceneX,
        y: this.pointerDragEvent.sceneY,
        pointerId: this.pointerDragEvent.pointerId,
        pointerType: this.pointerDragEvent.pointerType,
        frameDeltaX: frameDx,
        frameDeltaY: frameDy,
        totalDeltaX: totalDx,
        totalDeltaY: totalDy,
        sample: this.dragUpdateLogCount,
      });
    }
    this.manager.dispatchInputEvent(this.pointerDragEvent);
  }

  private finishActivePointer(mode: 'complete' | 'cancel'): void {
    const hadActiveState = this.isPointerDown
      || this.isDragging
      || this.longPressTimer !== undefined
      || this.activePressTarget !== undefined
      || this.activeDragTarget !== undefined
      || this.activePointerId !== undefined;
    if (hadActiveState) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.finishActivePointer', {
        mode,
        wasPointerDown: this.isPointerDown,
        wasDragging: this.isDragging,
        pointerId: this.activePointerId,
        pointerType: this.activePointerType,
        pressTarget: getInputDebugViewId(this.activePressTarget),
        scrollController: getInputDebugControllerName(this.activeScrollController),
      });
    }
    if (this.longPressTimer) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = undefined;
    }
    if (mode === 'cancel' && this.hasClaimedDrag && this.activeDragTarget) {
      this.activeDragTarget.controller.cancelDrag(this.prepareDragEvent('cancel', {
        phase: 'cancel',
        sceneX: this.lastDragX,
        sceneY: this.lastDragY,
        pointerId: this.activePointerId,
        pointerType: this.activePointerType,
        timestamp: performance.now(),
      }, 0, 0));
    } else if (mode === 'cancel' && this.isDragging && this.activeScrollController) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.cancel', {
        x: this.lastDragX,
        y: this.lastDragY,
        direction: getScrollDirection(this.lastDragX - this.pointerStartX, this.lastDragY - this.pointerStartY),
        scrollController: getInputDebugControllerName(this.activeScrollController),
      });
      this.activeScrollController.cancelScroll({
        x: this.lastDragX,
        y: this.lastDragY,
        phase: 'cancel',
        source: 'pointer',
        scrollType: 'pixel-perfect',
        direction: getScrollDirection(this.lastDragX - this.pointerStartX, this.lastDragY - this.pointerStartY),
      });
    } else if (mode === 'cancel' && this.isDragging) {
      logInputAdapterDebug(this.sourceAdapterName, 'touch.drag.cancel.noScrollController', {
        x: this.lastDragX,
        y: this.lastDragY,
        direction: getScrollDirection(this.lastDragX - this.pointerStartX, this.lastDragY - this.pointerStartY),
      });
    }
    if (!this.isDragging) {
      this.activePressTarget?.endPointerInteraction?.();
      this.activePressTarget?.suppressPointerFocusIndicator();
    }
    this.isPointerDown = false;
    this.isDragging = false;
    this.activePointerId = undefined;
    this.activePointerType = '';
    this.activeNativeTarget = null;
    this.activePressTarget = undefined;
    this.activeDragTarget = undefined;
    this.hasClaimedDrag = false;
    this.nativeMoveLogCount = 0;
    this.dragUpdateLogCount = 0;
    this.tickLogCount = 0;
  }

  private prepareDragEvent(
    phase: DragEvent['phase'],
    event: NativeTouchInputEvent,
    frameDeltaX: number,
    frameDeltaY: number,
  ): DragEvent {
    this.dragEvent.phase = phase;
    this.dragEvent.view = this.activeDragTarget?.view as IHosannaView<ViewState>;
    this.dragEvent.sceneX = event.sceneX;
    this.dragEvent.sceneY = event.sceneY;
    this.dragEvent.startSceneX = this.pointerStartX;
    this.dragEvent.startSceneY = this.pointerStartY;
    this.dragEvent.frameDeltaX = frameDeltaX;
    this.dragEvent.frameDeltaY = frameDeltaY;
    this.dragEvent.totalDeltaX = event.sceneX - this.pointerStartX;
    this.dragEvent.totalDeltaY = event.sceneY - this.pointerStartY;
    this.dragEvent.velocityX = 0;
    this.dragEvent.velocityY = 0;
    this.dragEvent.timestamp = event.timestamp ?? performance.now();
    this.dragEvent.sourceAdapter = this.sourceAdapterName;
    this.dragEvent.pointerId = event.pointerId ?? this.activePointerId;
    this.dragEvent.pointerType = event.pointerType ?? this.activePointerType;
    this.dragEvent.cancelled = phase === 'cancel';
    return this.dragEvent;
  }

  private shouldLogNativeMoveSample(): boolean {
    this.nativeMoveLogCount += 1;
    return shouldLogFrameDebugSample(this.nativeMoveLogCount);
  }

  private shouldLogDragUpdateSample(): boolean {
    this.dragUpdateLogCount += 1;
    return shouldLogFrameDebugSample(this.dragUpdateLogCount);
  }

  private shouldLogTickSample(): boolean {
    this.tickLogCount += 1;
    return shouldLogTickDebugSample(this.tickLogCount);
  }
}
