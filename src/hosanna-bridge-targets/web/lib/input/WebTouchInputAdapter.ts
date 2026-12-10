import type { IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { getWebSceneDesignCoordinates } from '../web-design-resolution';
import { TouchInputAdapter } from './TouchInputAdapter';
import type { NativeTouchInputEvent } from './TouchInputAdapter';
import { logInputAdapterDebug } from './input-debug-log';
import { recordNativeTouchEndForCompatibilityMouseSuppression } from './web-touch-mouse-compatibility';

interface IWebTouchAdapterConfig {
  getRootView: () => IHosannaView<ViewState> | undefined;
}

export class WebTouchInputAdapter implements IUIInputAdapter {
  readonly name = 'touch';
  enabled = true;
  private config: IWebTouchAdapterConfig;
  private cleanupFunctions: (() => void)[] = [];
  private touchInputAdapter: TouchInputAdapter;
  private lastSceneX = 0;
  private lastSceneY = 0;
  private activeDomInputSource: 'pointer' | 'touch' | undefined;
  private activeTouchIdentifier: number | undefined;
  private activeDomPointerId: number | undefined;
  private moveLogCount = 0;

  constructor(config: IWebTouchAdapterConfig) {
    this.config = config;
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
    const previousTouchAction = div.style.touchAction;
    div.style.touchAction = 'none';
    logInputAdapterDebug(this.name, 'attach', {
      source: 'native web pointer/touch',
      downstreamAdapter: 'touch',
      previousTouchAction,
    });

    const toSceneCoords = (clientX: number, clientY: number): [number, number] => {
      const point = getWebSceneDesignCoordinates(div, clientX, clientY);
      return [point.x, point.y];
    };

    const onPointerDown = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointerdown', e, 'adapterDisabled');
        return;
      }
      if (e.pointerType === 'mouse') {
        return;
      }
      if (this.isNativeInputTarget(e)) {
        this.logIgnoredPointer('pointerdown', e, 'nativeInput');
        return;
      }
      if (this.shouldIgnorePointerForTouchEventSource(e)) {
        this.logIgnoredPointer('pointerdown', e, 'touchEventsPreferred');
        return;
      }
      if (this.activeDomInputSource === 'touch') {
        this.logIgnoredPointer('pointerdown', e, 'activeTouchEventSource');
        return;
      }
      // Single-pointer adapter: ignore extra fingers/pointers while one stream is active so the
      // current gesture is not cancelled and restarted by a secondary pointerdown.
      if (this.activeDomPointerId !== undefined) {
        this.logIgnoredPointer('pointerdown', e, 'activePointerInProgress');
        return;
      }
      e.preventDefault();

      const [x, y] = toSceneCoords(e.clientX, e.clientY);
      this.rememberScenePoint(x, y);
      this.activeDomInputSource = 'pointer';
      this.activeDomPointerId = e.pointerId;
      this.moveLogCount = 0;
      logInputAdapterDebug(this.name, 'nativeTouch.start', {
        domSource: 'pointer',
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
        pointerType: e.pointerType,
        nativeEvent: e,
        timestamp: performance.now(),
      });
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointermove', e, 'adapterDisabled');
        return;
      }
      if (e.pointerType === 'mouse') {
        return;
      }
      if (this.shouldIgnorePointerForTouchEventSource(e)) {
        return;
      }
      if (this.activeDomInputSource === 'touch') {
        return;
      }
      if (this.activeDomPointerId !== undefined && e.pointerId !== this.activeDomPointerId) {
        return;
      }
      e.preventDefault();

      const [x, y] = toSceneCoords(e.clientX, e.clientY);
      this.rememberScenePoint(x, y);
      const shouldLogMove = this.shouldLogMoveSample();
      if (shouldLogMove) {
        logInputAdapterDebug(this.name, 'nativeTouch.move', {
          domSource: 'pointer',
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
        pointerType: e.pointerType,
        nativeEvent: e,
        timestamp: performance.now(),
      }, shouldLogMove);
    };

    const onPointerUp = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointerup', e, 'adapterDisabled');
        return;
      }
      if (e.pointerType === 'mouse') {
        return;
      }
      if (this.shouldIgnorePointerForTouchEventSource(e)) {
        this.logIgnoredPointer('pointerup', e, 'touchEventsPreferred');
        return;
      }
      if (this.activeDomInputSource === 'touch') {
        this.logIgnoredPointer('pointerup', e, 'activeTouchEventSource');
        return;
      }
      // Ignore releases from secondary pointers so a non-active pointerup does not tear down the
      // real active touch stream.
      if (this.activeDomPointerId !== undefined && e.pointerId !== this.activeDomPointerId) {
        this.logIgnoredPointer('pointerup', e, 'inactivePointer');
        return;
      }
      e.preventDefault();

      const [x, y] = toSceneCoords(e.clientX, e.clientY);
      this.rememberScenePoint(x, y);
      logInputAdapterDebug(this.name, 'nativeTouch.end', {
        domSource: 'pointer',
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
        x,
        y,
      });
      const timestamp = performance.now();
      if (e.pointerType === 'touch') {
        recordNativeTouchEndForCompatibilityMouseSuppression(e.clientX, e.clientY, timestamp);
      }
      this.forwardNativeTouchEvent({
        phase: 'end',
        sceneX: x,
        sceneY: y,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        nativeEvent: e,
        timestamp,
      });
      this.releasePointerCapture(div, e.pointerId);
      this.clearActiveDomInputSource();
      this.moveLogCount = 0;
    };

    const onPointerCancel = (e: PointerEvent): void => {
      if (!this.enabled) {
        this.logIgnoredPointer('pointercancel', e, 'adapterDisabled');
        return;
      }
      if (e.pointerType === 'mouse') {
        return;
      }
      if (this.shouldIgnorePointerForTouchEventSource(e)) {
        this.logIgnoredPointer('pointercancel', e, 'touchEventsPreferred');
        return;
      }
      if (this.activeDomInputSource === 'touch') {
        this.logIgnoredPointer('pointercancel', e, 'activeTouchEventSource');
        return;
      }
      // Ignore cancellations from secondary pointers so a non-active pointercancel does not tear
      // down the real active touch stream.
      if (this.activeDomPointerId !== undefined && e.pointerId !== this.activeDomPointerId) {
        this.logIgnoredPointer('pointercancel', e, 'inactivePointer');
        return;
      }
      const [x, y] = toSceneCoords(e.clientX, e.clientY);
      this.rememberScenePoint(x, y);
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        domSource: 'pointer',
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
        pointerType: e.pointerType,
        nativeEvent: e,
        timestamp: performance.now(),
      });
      this.releasePointerCapture(div, e.pointerId);
      this.clearActiveDomInputSource();
      this.moveLogCount = 0;
    };

    const onLostPointerCapture = (e: PointerEvent): void => {
      if (this.activeDomInputSource !== 'pointer' || this.activeDomPointerId !== e.pointerId) return;
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        domSource: 'pointer',
        reason: 'lostpointercapture',
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        x: this.lastSceneX,
        y: this.lastSceneY,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: this.lastSceneX,
        sceneY: this.lastSceneY,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        nativeEvent: e,
        timestamp: performance.now(),
      });
      this.clearActiveDomInputSource();
      this.moveLogCount = 0;
    };

    const handleTouchEvent = (e: TouchEvent, phase: 'start' | 'move' | 'end' | 'cancel'): void => {
      if (!this.enabled) {
        this.logIgnoredTouch(phase, e, 'adapterDisabled');
        return;
      }
      if (this.activeDomInputSource === 'pointer') {
        this.logIgnoredTouch(phase, e, 'activePointerEventSource');
        return;
      }
      if (phase === 'start' && this.isNativeInputTarget(e)) {
        this.logIgnoredTouch(phase, e, 'nativeInput');
        return;
      }
      // Single-touch adapter: once a touch is active, ignore additional touchstart fingers so the
      // current gesture is not cancelled/reinitialized.
      if (phase === 'start' && this.activeTouchIdentifier !== undefined) {
        this.logIgnoredTouch(phase, e, 'activeTouchInProgress');
        return;
      }

      const touch = this.findRelevantTouch(e, phase);
      if (!touch) {
        this.logIgnoredTouch(phase, e, 'noRelevantTouch');
        return;
      }
      e.preventDefault();

      const [x, y] = toSceneCoords(touch.clientX, touch.clientY);
      this.rememberScenePoint(x, y);
      this.activeDomInputSource = 'touch';
      this.activeTouchIdentifier = touch.identifier;
      if (phase === 'start') {
        this.moveLogCount = 0;
      }
      const shouldLogTouch = phase !== 'move' || this.shouldLogMoveSample();
      if (shouldLogTouch) {
        logInputAdapterDebug(this.name, `nativeTouch.${phase}`, {
          domSource: 'touch',
          pointerId: touch.identifier,
          pointerType: 'touch',
          clientX: touch.clientX,
          clientY: touch.clientY,
          x,
          y,
          sample: phase === 'move' ? this.moveLogCount : undefined,
        });
      }
      const timestamp = performance.now();
      if (phase === 'end') {
        recordNativeTouchEndForCompatibilityMouseSuppression(touch.clientX, touch.clientY, timestamp);
      }
      this.forwardNativeTouchEvent({
        phase,
        sceneX: x,
        sceneY: y,
        pointerId: touch.identifier,
        pointerType: 'touch',
        nativeEvent: e,
        timestamp,
      }, shouldLogTouch);

      if (phase === 'end' || phase === 'cancel') {
        this.clearActiveDomInputSource();
        this.moveLogCount = 0;
      }
    };

    const onTouchStart = (e: TouchEvent): void => {
      handleTouchEvent(e, 'start');
    };

    const onTouchMove = (e: TouchEvent): void => {
      handleTouchEvent(e, 'move');
    };

    const onTouchEnd = (e: TouchEvent): void => {
      handleTouchEvent(e, 'end');
    };

    const onTouchCancel = (e: TouchEvent): void => {
      handleTouchEvent(e, 'cancel');
    };

    const onWindowPointerUp = (e: PointerEvent): void => {
      if (this.isSceneEventTarget(div, e.target)) return;
      onPointerUp(e);
    };

    const onWindowPointerCancel = (e: PointerEvent): void => {
      if (this.isSceneEventTarget(div, e.target)) return;
      onPointerCancel(e);
    };

    const onWindowTouchEnd = (e: TouchEvent): void => {
      if (this.isSceneEventTarget(div, e.target)) return;
      onTouchEnd(e);
    };

    const onWindowTouchCancel = (e: TouchEvent): void => {
      if (this.isSceneEventTarget(div, e.target)) return;
      onTouchCancel(e);
    };

    const onWindowBlur = (): void => {
      if (this.activeDomInputSource === undefined) return;
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        reason: 'windowBlur',
        domSource: this.activeDomInputSource,
        pointerId: this.activeTouchIdentifier,
        x: this.lastSceneX,
        y: this.lastSceneY,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: this.lastSceneX,
        sceneY: this.lastSceneY,
        pointerId: this.activeTouchIdentifier,
        timestamp: performance.now(),
      });
      this.clearActiveDomInputSource();
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'hidden') return;
      if (this.activeDomInputSource === undefined) return;
      logInputAdapterDebug(this.name, 'nativeTouch.cancel', {
        reason: 'visibilityHidden',
        domSource: this.activeDomInputSource,
        pointerId: this.activeTouchIdentifier,
        x: this.lastSceneX,
        y: this.lastSceneY,
      });
      this.forwardNativeTouchEvent({
        phase: 'cancel',
        sceneX: this.lastSceneX,
        sceneY: this.lastSceneY,
        pointerId: this.activeTouchIdentifier,
        timestamp: performance.now(),
      });
      this.clearActiveDomInputSource();
    };

    div.addEventListener('pointerdown', onPointerDown, { passive: false });
    div.addEventListener('pointermove', onPointerMove, { passive: false });
    div.addEventListener('pointerup', onPointerUp, { passive: false });
    div.addEventListener('pointercancel', onPointerCancel);
    div.addEventListener('lostpointercapture', onLostPointerCapture);
    div.addEventListener('touchstart', onTouchStart, { passive: false });
    div.addEventListener('touchmove', onTouchMove, { passive: false });
    div.addEventListener('touchend', onTouchEnd, { passive: false });
    div.addEventListener('touchcancel', onTouchCancel);
    window.addEventListener('pointerup', onWindowPointerUp, { passive: false });
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('touchend', onWindowTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onWindowTouchCancel);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupFunctions.push(() => {
      div.style.touchAction = previousTouchAction;
      div.removeEventListener('pointerdown', onPointerDown);
      div.removeEventListener('pointermove', onPointerMove);
      div.removeEventListener('pointerup', onPointerUp);
      div.removeEventListener('pointercancel', onPointerCancel);
      div.removeEventListener('lostpointercapture', onLostPointerCapture);
      div.removeEventListener('touchstart', onTouchStart);
      div.removeEventListener('touchmove', onTouchMove);
      div.removeEventListener('touchend', onTouchEnd);
      div.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchCancel);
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
    this.clearActiveDomInputSource();
    this.moveLogCount = 0;
  }

  onEnabledChanged(enabled: boolean): void {
    if (enabled) return;
    this.touchInputAdapter.cancelActiveInput();
    this.clearActiveDomInputSource();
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
      activeDomInputSource: this.activeDomInputSource,
      activeTouchIdentifier: this.activeTouchIdentifier,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  private logIgnoredTouch(phase: string, event: TouchEvent, reason: string): void {
    logInputAdapterDebug(this.name, `touch.${phase}.ignored`, {
      reason,
      activeDomInputSource: this.activeDomInputSource,
      activeTouchIdentifier: this.activeTouchIdentifier,
      touches: event.touches.length,
      changedTouches: event.changedTouches.length,
    });
  }

  private shouldLogMoveSample(): boolean {
    this.moveLogCount += 1;
    return this.moveLogCount <= 2 || this.moveLogCount % 20 === 0;
  }

  private shouldIgnorePointerForTouchEventSource(event: PointerEvent): boolean {
    return event.pointerType === 'touch' && this.activeDomInputSource === 'touch';
  }

  private isSceneEventTarget(div: HTMLElement, target: EventTarget | null): boolean {
    return target instanceof Node && div.contains(target);
  }

  private isNativeInputTarget(event: Event): boolean {
    const target = event.target as HTMLElement | null;
    return !!target?.closest?.('input, textarea, [contenteditable="true"]');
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

  private findRelevantTouch(e: TouchEvent, phase: 'start' | 'move' | 'end' | 'cancel'): Touch | undefined {
    const touchList = phase === 'end' || phase === 'cancel' ? e.changedTouches : e.touches;
    if (this.activeTouchIdentifier === undefined) {
      return touchList[0];
    }
    for (let i = 0; i < touchList.length; i += 1) {
      const touch = touchList[i];
      if (touch.identifier === this.activeTouchIdentifier) {
        return touch;
      }
    }
    return undefined;
  }

  private clearActiveDomInputSource(): void {
    this.activeDomInputSource = undefined;
    this.activeTouchIdentifier = undefined;
    this.activeDomPointerId = undefined;
  }
}
