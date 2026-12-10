import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsClickEvent, HsDragEvent, HsInputEvent, HsInputPhase, HsPointerEvent, IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';
import { findElementAtCoordinates } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import {
  findAncestorScrollController,
  findPointerFocusTarget,
  findPointerFocusTargetAtCoordinates,
  findScrollController,
  focusPointerTargetAtPoint,
  getScrollDirection,
  resolvePointerFocusKey,
  restorePointerFocusIndicatorAtPoint,
  suppressPointerFocusIndicator,
} from './scroll-utils';
import type { PointerFocusTarget, PointerPoint, ScrollController, ScrollEvent } from './scroll-utils';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { getWebSceneDesignCoordinates, getWebSceneDesignDelta } from '../web-design-resolution';
import { getInputDebugControllerName, getInputDebugViewId, logInputAdapterDebug } from './input-debug-log';
import { findDragController } from '@hs-src/hosanna-ui/lib/input/DragController';
import type { DragEvent, ResolvedDragController } from '@hs-src/hosanna-ui/lib/input/DragController';

interface IWebMouseAdapterConfig {
  getRootView: () => IHosannaView<ViewState> | undefined;
}

function findClickTargetView(view: IHosannaView<ViewState> | undefined): IHosannaView<ViewState> | undefined {
  let current = view;
  while (current) {
    if (typeof (current as { onClick?: unknown }).onClick === 'function') {
      return current;
    }
    current = current.parent as IHosannaView<ViewState> | undefined;
  }
  return view;
}

export class WebMouseInputAdapter implements IUIInputAdapter {
  readonly name = 'webMouse';
  enabled = true;
  private manager: IInputAdapterManager | undefined;
  private config: IWebMouseAdapterConfig;
  private cleanupFunctions: (() => void)[] = [];
  private activeScrollController: ScrollController | undefined;
  private lastHoveredFocusHid: string | undefined;
  private hoverSuppressedUntil = 0;
  private lastMousePoint: { x: number; y: number } | undefined;
  private activeMouseDown: {
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    nativeEvent: MouseEvent;
    dragTarget?: ResolvedDragController;
    claimedDrag: boolean;
  } | undefined;
  private suppressNextClick = false;
  private clickSuppressionTimer: ReturnType<typeof setTimeout> | undefined;
  private wheelRestoreTimer: ReturnType<typeof setTimeout> | undefined;
  private wheelRestoreTarget: PointerFocusTarget | undefined;
  private clickEvent: HsClickEvent = {
    type: HsInputEventType.Click,
    timestamp: 0,
    sceneX: 0,
    sceneY: 0,
    sourceAdapter: this.name,
    consumed: false,
    targetView: undefined,
  };
  private pointerEvent: HsPointerEvent = {
    type: HsInputEventType.PointerDown,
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
    pointerId: 1,
    pointerType: 'mouse',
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
    preventDefault: false,
    sourceAdapter: this.name,
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    // @ts-expect-error - populated by FocusManager during dispatch.
    view: undefined,
  };

  constructor(config: IWebMouseAdapterConfig) {
    this.config = config;
  }

  attach(manager: IInputAdapterManager): void {
    this.manager = manager;
    if (typeof window === 'undefined') return;

    const mainScene = GetGlobalAA().scene;
    if (!mainScene?.div) return;
    logInputAdapterDebug(this.name, 'attach', { source: 'mouse pointer/wheel' });

    const onMouseMove = (e: MouseEvent): void => {
      if (!this.enabled) return;
      if (this.activeMouseDown) return;
      if (performance.now() < this.hoverSuppressedUntil) return;

      const rootView = this.config.getRootView();
      if (!rootView) return;

      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
      this.lastMousePoint = { x, y };

      const hitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>);
      const pointerTargetView = findPointerFocusTarget(x, y, rootView, hitView);
      if (pointerTargetView) {
        const hoverKey = resolvePointerFocusKey(pointerTargetView, { x, y });
        if (hoverKey && this.lastHoveredFocusHid !== hoverKey) {
          const focusManager = AppUtils.resolve<IFocusManager>('focusManager', false);
          if (focusManager?.focusedView !== pointerTargetView) {
            logInputAdapterDebug(this.name, 'hover.focusPointerTarget', {
              targetView: getInputDebugViewId(pointerTargetView),
              hoverKey,
              x,
              y,
            });
            focusManager?.setFocus(pointerTargetView, false, 'mouseHover');
          }
          focusPointerTargetAtPoint(pointerTargetView, { x, y }, { mode: 'hover', commit: true });
          this.lastHoveredFocusHid = hoverKey;
        }

        if (hoverKey) return;

        suppressPointerFocusIndicator(pointerTargetView);
        this.lastHoveredFocusHid = undefined;
      }

      const foundView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>, true);
      if (!foundView) {
        this.lastHoveredFocusHid = undefined;
        return;
      }

      if (this.lastHoveredFocusHid === foundView._hid) return;

      const focusManager = AppUtils.resolve<IFocusManager>('focusManager', false);
      if (focusManager?.focusedView === foundView) {
        this.lastHoveredFocusHid = foundView._hid;
        return;
      }

      logInputAdapterDebug(this.name, 'hover.focusView', {
        targetView: getInputDebugViewId(foundView),
        x,
        y,
      });
      focusManager?.setFocus(foundView, false, 'mouseHover');
      this.lastHoveredFocusHid = foundView._hid;
    };

    const onClick = (e: MouseEvent): void => {
      if (!this.enabled) return;
      if (this.suppressNextClick) {
        this.clearClickSuppression();
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const rootView = this.config.getRootView();
      if (!rootView) return;

      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
      const hitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>, true);
      const pointerTargetView = findPointerFocusTarget(x, y, rootView, hitView);
      if (pointerTargetView) {
        const hoverKey = resolvePointerFocusKey(pointerTargetView, { x, y });
        if (hoverKey) {
          const focusManager = AppUtils.resolve<IFocusManager>('focusManager');
          if (focusManager.focusedView !== pointerTargetView) {
            logInputAdapterDebug(this.name, 'click.focusPointerTarget', {
              targetView: getInputDebugViewId(pointerTargetView),
              hoverKey,
              x,
              y,
            });
            focusManager.setFocus(pointerTargetView, false, 'pointerTap');
          }
          focusPointerTargetAtPoint(pointerTargetView, { x, y }, { mode: 'hover', commit: true });
          this.dispatchTapOkKey(x, y, true);
          // A click commits pointer focus and activation without showing the
          // TV/remote focus indicator. Keyboard navigation restores it.
          suppressPointerFocusIndicator(pointerTargetView);
          setTimeout(() => this.dispatchTapOkKey(x, y, false), 50);

          this.dispatchClickEvent(x, y, pointerTargetView);
          return;
        }

        suppressPointerFocusIndicator(pointerTargetView);
        // A pointer-focus owner can intentionally reject a target (for example,
        // a passive supplementary header). Consume that hit so it cannot fall
        // through and activate the current item or a fragment child underneath.
        return;
      }

      const foundView = findClickTargetView(hitView);
      if (foundView) {
        const focusManager = AppUtils.resolve<IFocusManager>('focusManager');
        logInputAdapterDebug(this.name, 'click.focusView', {
          targetView: getInputDebugViewId(foundView),
          x,
          y,
        });
        focusManager.setFocus(foundView, false, 'pointerTap');
        if (typeof (foundView as { onClick?: unknown }).onClick === 'function') {
          this.dispatchClickEvent(x, y, foundView);
          return;
        }
        this.dispatchTapOkKey(x, y, true);
        setTimeout(() => this.dispatchTapOkKey(x, y, false), 50);
      }

      this.dispatchClickEvent(x, y, foundView);
    };

    const onMouseDown = (e: MouseEvent): void => {
      if (!this.enabled) return;
      if (e.button !== undefined && e.button !== 0) return;
      this.cancelActiveMouseDown();
      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
      const active = {
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        nativeEvent: e,
        dragTarget: undefined as ResolvedDragController | undefined,
        claimedDrag: false,
      };
      this.activeMouseDown = active;
      const rootView = this.config.getRootView();
      if (rootView) {
        const hitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>);
        active.dragTarget = findDragController(hitView);
        if (active.dragTarget) {
          active.claimedDrag = active.dragTarget.controller.beginDrag(this.prepareDragEvent(active, 'start', x, y, 0, 0));
          if (!active.claimedDrag) active.dragTarget = undefined;
        }
      }
      if (active.claimedDrag) e.preventDefault();
      this.dispatchPointerEvent(HsInputEventType.PointerDown, 'start', x, y, e);
    };

    const onMouseUp = (e: MouseEvent): void => {
      if (!this.enabled) return;
      const active = this.activeMouseDown;
      if (!active) return;
      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
      if (active.claimedDrag) {
        active.dragTarget?.controller.endDrag(this.prepareDragEvent(active, 'end', x, y, x - active.lastX, y - active.lastY));
        this.armClickSuppression();
        e.preventDefault();
      }
      this.dispatchPointerEvent(HsInputEventType.PointerUp, 'finish', x, y, e);
      this.activeMouseDown = undefined;
    };

    const onWindowMouseMove = (e: MouseEvent): void => {
      if (!this.enabled) return;
      const active = this.activeMouseDown;
      if (!active?.claimedDrag) return;
      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
      const frameDeltaX = x - active.lastX;
      const frameDeltaY = y - active.lastY;
      active.lastX = x;
      active.lastY = y;
      active.dragTarget?.controller.updateDrag(this.prepareDragEvent(active, 'update', x, y, frameDeltaX, frameDeltaY));
      this.dispatchPointerDragEvent(active, x, y, frameDeltaX, frameDeltaY, e);
      e.preventDefault();
    };

    const onWindowBlur = (): void => this.cancelActiveMouseDown();
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') this.cancelActiveMouseDown();
    };

    const onWheel = (e: WheelEvent): void => {
      if (!this.enabled) return;
      e.preventDefault();

      const rootView = this.config.getRootView();
      if (!rootView) return;
      const { x, y } = getWebSceneDesignCoordinates(mainScene.div!, e.clientX, e.clientY);
      const { deltaX, deltaY } = getWebSceneDesignDelta(mainScene.div!, e.deltaX, e.deltaY);
      this.lastMousePoint = { x, y };
      this.hoverSuppressedUntil = performance.now() + 120;
      logInputAdapterDebug(this.name, 'wheel.received', {
        x,
        y,
        deltaX,
        deltaY,
        rawDeltaX: e.deltaX,
        rawDeltaY: e.deltaY,
      });

      const pointerTargetView = findPointerFocusTargetAtCoordinates(x, y, rootView);
      if (pointerTargetView) {
        suppressPointerFocusIndicator(pointerTargetView);
        this.lastHoveredFocusHid = undefined;
        // Always (re)schedule the restore so the suppressed indicator reappears once the wheel
        // input pauses, whether or not a scroll controller consumes this event. A consuming
        // ancestor controller cannot restore this target's pointer indicator on its own.
        this.scheduleWheelFocusRestore(pointerTargetView);
        const input = { x, y, deltaX, deltaY };
        if (this.beginWheelScrollWithController(findScrollController(pointerTargetView), input)) {
          return;
        }
        if (this.beginWheelScrollWithController(findAncestorScrollController(pointerTargetView), input)) {
          return;
        }
      }

      const hitView = findElementAtCoordinates(x, y, rootView as BaseView<ViewState>);
      if (!hitView) return;

      const hitPointerTargetView = findPointerFocusTarget(x, y, rootView, hitView);
      suppressPointerFocusIndicator(hitPointerTargetView);
      // Schedule the restore before consuming the event so a handled scroll still re-shows
      // the indicator once the wheel pauses.
      if (hitPointerTargetView) {
        this.scheduleWheelFocusRestore(hitPointerTargetView);
      }
      this.beginWheelScrollWithController(findScrollController(hitPointerTargetView ?? hitView), { x, y, deltaX, deltaY });
    };

    mainScene.div.addEventListener('mousemove', onMouseMove);
    mainScene.div.addEventListener('mousedown', onMouseDown);
    mainScene.div.addEventListener('mouseup', onMouseUp);
    mainScene.div.addEventListener('click', onClick);
    mainScene.div.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupFunctions.push(() => {
      mainScene.div!.removeEventListener('mousemove', onMouseMove);
      mainScene.div!.removeEventListener('mousedown', onMouseDown);
      mainScene.div!.removeEventListener('mouseup', onMouseUp);
      mainScene.div!.removeEventListener('click', onClick);
      mainScene.div!.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    });
  }

  _tick(delta: number): void {
    if (this.activeScrollController?.isActive) {
      this.activeScrollController.tick(delta);
    }
  }

  detach(): void {
    this.cancelActiveMouseDown();
    this.cancelActiveWheelScroll();
    logInputAdapterDebug(this.name, 'detach');
    for (const cleanup of this.cleanupFunctions) {
      cleanup();
    }
    this.cleanupFunctions = [];
    this.manager = undefined;
    this.lastHoveredFocusHid = undefined;
    this.lastMousePoint = undefined;
    this.clearClickSuppression();
    this.clearWheelFocusRestore();
  }

  onEnabledChanged(enabled: boolean): void {
    if (!enabled) {
      this.cancelActiveMouseDown();
      this.cancelActiveWheelScroll();
    }
  }

  private dispatchTapOkKey(x: number, y: number, pressed: boolean): void {
    if (!this.manager) return;
    logInputAdapterDebug(this.name, 'tapOkKey.dispatch', { key: Key.Ok, pressed });
    this.tapKeyEvent.key = Key.Ok;
    this.tapKeyEvent.rawKey = 'OK';
    this.tapKeyEvent.keyState = pressed ? KeyState.Press : KeyState.Release;
    this.tapKeyEvent.phase = pressed ? 'start' : 'finish';
    this.tapKeyEvent.direction = Direction.None;
    this.tapKeyEvent.isKeyPress = pressed;
    this.tapKeyEvent.isKeyRelease = !pressed;
    this.tapKeyEvent.timestamp = performance.now();
    this.tapKeyEvent.preventDefault = false;
    this.tapKeyEvent.sourceAdapter = this.name;
    this.tapKeyEvent.sceneX = x;
    this.tapKeyEvent.sceneY = y;
    this.tapKeyEvent.consumed = false;
    this.tapKeyEvent.isInputCancelled = false;
    this.tapKeyEvent.longPress = undefined;
    this.tapKeyEvent.target = undefined;
    this.tapKeyEvent.isFocusHandledByView = false;
    this.tapKeyEvent.view = undefined as never;
    this.manager.dispatchInputEvent(this.tapKeyEvent);
  }

  private dispatchClickEvent(x: number, y: number, targetView: IHosannaView<ViewState> | undefined): void {
    if (!this.manager) return;
    this.clickEvent.timestamp = performance.now();
    this.clickEvent.phase = 'finish';
    this.clickEvent.sceneX = x;
    this.clickEvent.sceneY = y;
    this.clickEvent.sourceAdapter = this.name;
    this.clickEvent.consumed = false;
    this.clickEvent.targetView = targetView;
    logInputAdapterDebug(this.name, 'hsinput.dispatch', {
      type: this.clickEvent.type,
      phase: this.clickEvent.phase,
      x,
      y,
      targetView: getInputDebugViewId(targetView),
    });
    this.manager.dispatchInputEvent(this.clickEvent);
  }

  private dispatchPointerEvent(type: HsInputEventType.PointerDown | HsInputEventType.PointerUp, phase: HsInputPhase, x: number, y: number, nativeEvent: MouseEvent): void {
    if (!this.manager) return;
    this.pointerEvent.type = type;
    this.pointerEvent.phase = phase;
    this.pointerEvent.timestamp = performance.now();
    this.pointerEvent.sceneX = x;
    this.pointerEvent.sceneY = y;
    this.pointerEvent.sourceAdapter = this.name;
    this.pointerEvent.nativeEvent = nativeEvent;
    this.pointerEvent.pointerId = 1;
    this.pointerEvent.pointerType = 'mouse';
    this.pointerEvent.consumed = false;
    this.pointerEvent.isInputCancelled = phase === 'cancel';
    logInputAdapterDebug(this.name, 'hsinput.dispatch', {
      type: this.pointerEvent.type,
      phase: this.pointerEvent.phase,
      x,
      y,
      pointerId: this.pointerEvent.pointerId,
      pointerType: this.pointerEvent.pointerType,
    });
    this.manager.dispatchInputEvent(this.pointerEvent);
  }

  private dispatchPointerDragEvent(
    active: NonNullable<WebMouseInputAdapter['activeMouseDown']>,
    x: number,
    y: number,
    frameDeltaX: number,
    frameDeltaY: number,
    nativeEvent: MouseEvent,
  ): void {
    if (!this.manager) return;
    this.pointerDragEvent.phase = 'repeat';
    this.pointerDragEvent.timestamp = performance.now();
    this.pointerDragEvent.sceneX = x;
    this.pointerDragEvent.sceneY = y;
    this.pointerDragEvent.sourceAdapter = this.name;
    this.pointerDragEvent.nativeEvent = nativeEvent;
    this.pointerDragEvent.pointerId = 1;
    this.pointerDragEvent.pointerType = 'mouse';
    this.pointerDragEvent.consumed = false;
    this.pointerDragEvent.isInputCancelled = false;
    this.pointerDragEvent.frameDeltaX = frameDeltaX;
    this.pointerDragEvent.frameDeltaY = frameDeltaY;
    this.pointerDragEvent.totalDeltaX = x - active.startX;
    this.pointerDragEvent.totalDeltaY = y - active.startY;
    this.pointerDragEvent.velocityX = 0;
    this.pointerDragEvent.velocityY = 0;
    this.manager.dispatchInputEvent(this.pointerDragEvent);
  }

  private cancelActiveMouseDown(): void {
    const active = this.activeMouseDown;
    if (!active) return;
    if (active.claimedDrag) {
      active.dragTarget?.controller.cancelDrag(this.prepareDragEvent(active, 'cancel', active.lastX, active.lastY, 0, 0));
    }
    this.dispatchPointerEvent(HsInputEventType.PointerUp, 'cancel', active.lastX, active.lastY, active.nativeEvent);
    this.activeMouseDown = undefined;
  }

  private prepareDragEvent(
    active: NonNullable<WebMouseInputAdapter['activeMouseDown']>,
    phase: DragEvent['phase'],
    x: number,
    y: number,
    frameDeltaX: number,
    frameDeltaY: number,
  ): DragEvent {
    this.dragEvent.phase = phase;
    this.dragEvent.view = active.dragTarget?.view as IHosannaView<ViewState>;
    this.dragEvent.sceneX = x;
    this.dragEvent.sceneY = y;
    this.dragEvent.startSceneX = active.startX;
    this.dragEvent.startSceneY = active.startY;
    this.dragEvent.frameDeltaX = frameDeltaX;
    this.dragEvent.frameDeltaY = frameDeltaY;
    this.dragEvent.totalDeltaX = x - active.startX;
    this.dragEvent.totalDeltaY = y - active.startY;
    this.dragEvent.velocityX = 0;
    this.dragEvent.velocityY = 0;
    this.dragEvent.timestamp = performance.now();
    this.dragEvent.sourceAdapter = this.name;
    this.dragEvent.cancelled = phase === 'cancel';
    return this.dragEvent;
  }

  private armClickSuppression(): void {
    this.clearClickSuppression();
    this.suppressNextClick = true;
    this.clickSuppressionTimer = setTimeout(() => {
      this.suppressNextClick = false;
      this.clickSuppressionTimer = undefined;
    }, 0);
  }

  private clearClickSuppression(): void {
    this.suppressNextClick = false;
    if (this.clickSuppressionTimer) {
      clearTimeout(this.clickSuppressionTimer);
      this.clickSuppressionTimer = undefined;
    }
  }

  private cancelActiveWheelScroll(): void {
    this.activeScrollController?.cancelScroll();
    this.activeScrollController = undefined;
    this.clearWheelFocusRestore();
  }

  private beginWheelScrollWithController(
    controller: ScrollController | undefined,
    input: { x: number; y: number; deltaX: number; deltaY: number }
  ): boolean {
    if (!controller) {
      logInputAdapterDebug(this.name, 'wheel.noController', {
        x: input.x,
        y: input.y,
        deltaX: input.deltaX,
        deltaY: input.deltaY,
      });
      return false;
    }
    this.activeScrollController = controller;
    const scrollEvent: ScrollEvent = {
      ...input,
      phase: 'start',
      source: 'wheel',
      scrollType: 'pixel-perfect',
      direction: getScrollDirection(input.deltaX, input.deltaY),
      timestamp: performance.now(),
    };
    const handled = controller.beginScroll(scrollEvent) === true;
    logInputAdapterDebug(this.name, 'wheel.controllerResult', {
      ...input,
      phase: scrollEvent.phase,
      source: scrollEvent.source,
      direction: scrollEvent.direction,
      controller: getInputDebugControllerName(controller),
      handled,
    });
    return handled;
  }

  private scheduleWheelFocusRestore(target: PointerFocusTarget): void {
    this.wheelRestoreTarget = target;
    if (this.wheelRestoreTimer) {
      clearTimeout(this.wheelRestoreTimer);
    }
    this.wheelRestoreTimer = setTimeout(() => {
      const point = this.lastMousePoint;
      const targetView = this.wheelRestoreTarget;
      if (point && targetView) {
        logInputAdapterDebug(this.name, 'wheel.restorePointerFocus', {
          targetView: getInputDebugViewId(targetView),
          x: point.x,
          y: point.y,
        });
        restorePointerFocusIndicatorAtPoint(targetView, point as PointerPoint);
      }
      this.wheelRestoreTimer = undefined;
    }, 140);
  }

  private clearWheelFocusRestore(): void {
    this.wheelRestoreTarget = undefined;
    if (this.wheelRestoreTimer) {
      clearTimeout(this.wheelRestoreTimer);
      this.wheelRestoreTimer = undefined;
    }
  }
}
