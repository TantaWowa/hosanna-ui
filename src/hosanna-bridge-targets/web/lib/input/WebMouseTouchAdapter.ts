import type { IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { getWebSceneDesignCoordinates } from '../web-design-resolution';
import { TouchInputAdapter } from './TouchInputAdapter';
import type { NativeTouchInputEvent } from './TouchInputAdapter';
import { logInputAdapterDebug } from './input-debug-log';
import { shouldSuppressCompatibilityMouseEvent } from './web-touch-mouse-compatibility';

interface IWebMouseTouchAdapterConfig {
  getRootView: () => IHosannaView<ViewState> | undefined;
}

export class WebMouseTouchAdapter implements IUIInputAdapter {
  readonly name = 'webMouseTouch';
  enabled = true;
  private cleanupFunctions: (() => void)[] = [];
  private touchInputAdapter: TouchInputAdapter;
  private lastSceneX = 0;
  private lastSceneY = 0;
  private activeMousePointerId: number | undefined;
  private moveLogCount = 0;

  constructor(config: IWebMouseTouchAdapterConfig) {
    this.touchInputAdapter = new TouchInputAdapter({
      getRootView: config.getRootView,
      sourceAdapterName: this.name,
    });
  }

  attach(manager: IInputAdapterManager): void {
    this.touchInputAdapter.attach(manager);
    if (typeof window === 'undefined') return;

    const mainScene = GetGlobalAA().scene;
    if (!mainScene?.div) return;

    const div = mainScene.div;
    logInputAdapterDebug(this.name, 'attach', { source: 'mouse', downstreamAdapter: 'touch' });

    const toSceneCoords = (e: PointerEvent): [number, number] => {
      const point = getWebSceneDesignCoordinates(div, e.clientX, e.clientY);
      return [point.x, point.y];
    };

    const shouldHandlePointer = (e: PointerEvent): boolean => e.pointerType === 'mouse';

    const onPointerDown = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointerdown', e, 'adapterDisabled');
        return;
      }
      if (!shouldHandlePointer(e)) {
        this.logIgnoredPointer('pointerdown', e, 'nonMousePointer');
        return;
      }
      if (this.isNativeInputTarget(e)) {
        this.logIgnoredPointer('pointerdown', e, 'nativeInput');
        return;
      }
      // Only the primary (left) button emulates touch; leave right/middle clicks to the browser.
      if (e.button !== 0) {
        this.logIgnoredPointer('pointerdown', e, 'nonPrimaryButton');
        return;
      }
      if (shouldSuppressCompatibilityMouseEvent(e.clientX, e.clientY)) {
        this.logIgnoredPointer('pointerdown', e, 'recentNativeTouch');
        return;
      }
      if (this.activeMousePointerId !== undefined && e.pointerId !== this.activeMousePointerId) {
        this.logIgnoredPointer('pointerdown', e, 'activeMousePointer');
        return;
      }
      e.preventDefault();

      const [x, y] = toSceneCoords(e);
      this.rememberScenePoint(x, y);
      this.activeMousePointerId = e.pointerId;
      this.moveLogCount = 0;
      logInputAdapterDebug(this.name, 'nativeTouch.start', {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
        x,
        y,
      });
      this.setPointerCapture(div, e.pointerId);

      this.forwardNativeTouchEvent({
        phase: 'start',
        sceneX: x,
        sceneY: y,
        pointerId: e.pointerId,
        pointerType: 'mouse',
        nativeEvent: e,
        timestamp: performance.now(),
      });
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointermove', e, 'adapterDisabled');
        return;
      }
      if (!shouldHandlePointer(e)) {
        return;
      }
      if (!this.isActiveMousePointer(e)) return;
      e.preventDefault();

      const [x, y] = toSceneCoords(e);
      this.rememberScenePoint(x, y);
      const shouldLogMove = this.shouldLogMoveSample();
      if (shouldLogMove) {
        logInputAdapterDebug(this.name, 'nativeTouch.move', {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          clientX: e.clientX,
          clientY: e.clientY,
          x,
          y,
          sample: this.moveLogCount,
        });
      }
      this.forwardNativeTouchEvent({
        phase: 'move',
        sceneX: x,
        sceneY: y,
        pointerId: e.pointerId,
        pointerType: 'mouse',
        nativeEvent: e,
        timestamp: performance.now(),
      }, shouldLogMove);
    };

    const onPointerUp = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointerup', e, 'adapterDisabled');
        return;
      }
      if (!shouldHandlePointer(e)) {
        this.logIgnoredPointer('pointerup', e, 'nonMousePointer');
        return;
      }
      if (!this.isActiveMousePointer(e)) return;
      e.preventDefault();

      const [x, y] = toSceneCoords(e);
      this.rememberScenePoint(x, y);
      logInputAdapterDebug(this.name, 'nativeTouch.end', {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
        x,
        y,
      });
      this.forwardNativeTouchEvent({
        phase: 'end',
        sceneX: x,
        sceneY: y,
        pointerId: e.pointerId,
        pointerType: 'mouse',
        nativeEvent: e,
        timestamp: performance.now(),
      });
      this.releasePointerCapture(div, e.pointerId);
      this.activeMousePointerId = undefined;
      this.moveLogCount = 0;
    };

    const onPointerCancel = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointercancel', e, 'adapterDisabled');
        return;
      }
      if (!shouldHandlePointer(e)) {
        this.logIgnoredPointer('pointercancel', e, 'nonMousePointer');
        return;
      }
      if (!this.isActiveMousePointer(e)) return;
      const [x, y] = toSceneCoords(e);
      this.rememberScenePoint(x, y);
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        reason: 'pointercancel',
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
        x,
        y,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: x,
        sceneY: y,
        pointerId: e.pointerId,
        pointerType: 'mouse',
        nativeEvent: e,
        timestamp: performance.now(),
      });
      this.releasePointerCapture(div, e.pointerId);
      this.activeMousePointerId = undefined;
      this.moveLogCount = 0;
    };

    const onWindowPointerUp = (e: PointerEvent): void => {
      if (this.isSceneEventTarget(div, e.target)) return;
      onPointerUp(e);
    };

    const onWindowPointerCancel = (e: PointerEvent): void => {
      if (this.isSceneEventTarget(div, e.target)) return;
      onPointerCancel(e);
    };

    const onMouseLeave = (): void => {
      if (this.activeMousePointerId === undefined) return;
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        reason: 'mouseleave',
        pointerId: this.activeMousePointerId,
        x: this.lastSceneX,
        y: this.lastSceneY,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: this.lastSceneX,
        sceneY: this.lastSceneY,
        pointerId: this.activeMousePointerId,
        pointerType: 'mouse',
        timestamp: performance.now(),
      });
      this.releasePointerCapture(div, this.activeMousePointerId);
      this.activeMousePointerId = undefined;
      this.moveLogCount = 0;
    };

    const onWindowBlur = (): void => {
      if (this.activeMousePointerId === undefined) return;
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        reason: 'windowBlur',
        pointerId: this.activeMousePointerId,
        x: this.lastSceneX,
        y: this.lastSceneY,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: this.lastSceneX,
        sceneY: this.lastSceneY,
        pointerId: this.activeMousePointerId,
        pointerType: 'mouse',
        timestamp: performance.now(),
      });
      this.releasePointerCapture(div, this.activeMousePointerId);
      this.activeMousePointerId = undefined;
      this.moveLogCount = 0;
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'hidden') return;
      if (this.activeMousePointerId === undefined) return;
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        reason: 'visibilityHidden',
        pointerId: this.activeMousePointerId,
        x: this.lastSceneX,
        y: this.lastSceneY,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: this.lastSceneX,
        sceneY: this.lastSceneY,
        pointerId: this.activeMousePointerId,
        pointerType: 'mouse',
        timestamp: performance.now(),
      });
      this.releasePointerCapture(div, this.activeMousePointerId);
      this.activeMousePointerId = undefined;
      this.moveLogCount = 0;
    };

    div.addEventListener('pointerdown', onPointerDown, { passive: false });
    div.addEventListener('pointermove', onPointerMove, { passive: false });
    div.addEventListener('pointerup', onPointerUp, { passive: false });
    div.addEventListener('pointercancel', onPointerCancel);
    div.addEventListener('mouseleave', onMouseLeave);
    window.addEventListener('pointerup', onWindowPointerUp, { passive: false });
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupFunctions.push(() => {
      div.removeEventListener('pointerdown', onPointerDown);
      div.removeEventListener('pointermove', onPointerMove);
      div.removeEventListener('pointerup', onPointerUp);
      div.removeEventListener('pointercancel', onPointerCancel);
      div.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    });
  }

  _tick(delta: number): void {
    this.touchInputAdapter._tick(delta);
  }

  detach(): void {
    logInputAdapterDebug(this.name, 'detach');
    for (const cleanup of this.cleanupFunctions) {
      cleanup();
    }
    this.cleanupFunctions = [];
    this.touchInputAdapter.detach();
    this.activeMousePointerId = undefined;
    this.moveLogCount = 0;
  }

  onEnabledChanged(enabled: boolean): void {
    if (enabled) return;
    this.touchInputAdapter.cancelActiveInput();
    this.activeMousePointerId = undefined;
    this.moveLogCount = 0;
  }

  private rememberScenePoint(x: number, y: number): void {
    this.lastSceneX = x;
    this.lastSceneY = y;
  }

  private forwardNativeTouchEvent(event: NativeTouchInputEvent, shouldLog = true): void {
    if (shouldLog) {
      logInputAdapterDebug(this.name, 'downstream.touchInputAdapter', {
        phase: event.phase,
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        x: event.sceneX,
        y: event.sceneY,
      });
    }
    this.touchInputAdapter.handleNativeTouchEvent(event);
  }

  private logIgnoredPointer(eventName: string, event: PointerEvent, reason: string): void {
    logInputAdapterDebug(this.name, `${eventName}.ignored`, {
      reason,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  private isActiveMousePointer(event: PointerEvent): boolean {
    return this.activeMousePointerId !== undefined && event.pointerId === this.activeMousePointerId;
  }

  private isNativeInputTarget(event: Event): boolean {
    const target = event.target as HTMLElement | null;
    return !!target?.closest?.('input, textarea, [contenteditable="true"]');
  }

  private shouldLogMoveSample(): boolean {
    this.moveLogCount += 1;
    return this.moveLogCount <= 2 || this.moveLogCount % 20 === 0;
  }

  private isSceneEventTarget(div: HTMLElement, target: EventTarget | null): boolean {
    return target instanceof Node && div.contains(target);
  }

  private setPointerCapture(div: HTMLElement, pointerId: number): void {
    if (typeof div.setPointerCapture !== 'function') {
      logInputAdapterDebug(this.name, 'pointerCapture.unavailable', { pointerId });
      return;
    }
    try {
      div.setPointerCapture(pointerId);
      logInputAdapterDebug(this.name, 'pointerCapture.set', { pointerId, result: 'ok' });
    } catch (e) {
      logInputAdapterDebug(this.name, 'pointerCapture.set', { pointerId, result: 'failed', error: e instanceof Error ? e.message : String(e) });
    }
  }

  private releasePointerCapture(div: HTMLElement, pointerId: number): void {
    if (typeof div.releasePointerCapture !== 'function') {
      logInputAdapterDebug(this.name, 'pointerCapture.releaseUnavailable', { pointerId });
      return;
    }
    try {
      div.releasePointerCapture(pointerId);
      logInputAdapterDebug(this.name, 'pointerCapture.release', { pointerId, result: 'ok' });
    } catch (e) {
      logInputAdapterDebug(this.name, 'pointerCapture.release', { pointerId, result: 'failed', error: e instanceof Error ? e.message : String(e) });
    }
  }
}
