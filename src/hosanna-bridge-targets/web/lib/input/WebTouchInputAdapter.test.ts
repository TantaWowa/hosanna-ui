import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HsAnyInputEvent, HsDragEvent, HsPointerEvent, IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import { HsInputEventType } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { ScrollController } from './scroll-utils';

const findElementAtCoordinatesMock = vi.hoisted(() => vi.fn());
const findCollectionViewForPointerMock = vi.hoisted(() => vi.fn());
const findScrollControllerMock = vi.hoisted(() => vi.fn());

vi.mock('@hs-src/hosanna-ui/lib/debugger/remote-debug-api', () => ({
  findElementAtCoordinates: findElementAtCoordinatesMock,
}));

vi.mock('./scroll-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scroll-utils')>();
  return {
    ...actual,
    findCollectionViewForPointer: findCollectionViewForPointerMock,
    findScrollController: findScrollControllerMock,
  };
});

import { WebTouchInputAdapter } from './WebTouchInputAdapter';
import {
  clearNativeTouchCompatibilityMouseSuppression,
  shouldSuppressCompatibilityMouseEvent,
} from './web-touch-mouse-compatibility';

interface CapturedListeners {
  div: Record<string, EventListenerOrEventListenerObject[]>;
  window: Record<string, EventListenerOrEventListenerObject[]>;
  document: Record<string, EventListenerOrEventListenerObject[]>;
}

function createManagerMock() {
  const snapshots: HsAnyInputEvent[] = [];
  const dispatchInputEvent = vi.fn((event: HsAnyInputEvent) => {
    snapshots.push({ ...event } as HsAnyInputEvent);
  });
  const manager: IInputAdapterManager = {
    dispatchInputEvent,
    registerAdapter: vi.fn(),
    unregisterAdapter: vi.fn(),
    getAdapter: vi.fn(),
    setAdapterEnabled: vi.fn(),
    _tick: vi.fn(),
  };
  return { manager, dispatchInputEvent, snapshots };
}

function createScrollControllerMock(overrides: Partial<ScrollController> = {}): ScrollController {
  return {
    isActive: false,
    beginScroll: vi.fn(() => true),
    updateScroll: vi.fn(() => true),
    endScroll: vi.fn(),
    cancelScroll: vi.fn(),
    beginPointerDrag: vi.fn(),
    updatePointerDrag: vi.fn(),
    endPointerDrag: vi.fn(),
    cancelPointerDrag: vi.fn(),
    tick: vi.fn(),
    ...overrides,
  };
}

function createCollectionViewMock() {
  return {
    focusItemAtPoint: vi.fn(() => true),
    suppressPointerFocusIndicator: vi.fn(),
  };
}

function createPointerEvent(options: {
  clientX: number;
  clientY: number;
  pointerId?: number;
  pointerType?: string;
}): PointerEvent {
  return {
    clientX: options.clientX,
    clientY: options.clientY,
    pointerId: options.pointerId ?? 1,
    pointerType: options.pointerType ?? 'touch',
    preventDefault: vi.fn(),
  } as unknown as PointerEvent;
}

function createTouchEvent(
  type: string,
  touches: Array<{ clientX: number; clientY: number; identifier?: number }>,
  changedTouches = touches,
): TouchEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
  const touchList = createTouchList(touches);
  const changedTouchList = createTouchList(changedTouches);
  Object.defineProperty(event, 'touches', { value: touchList });
  Object.defineProperty(event, 'changedTouches', { value: changedTouchList });
  Object.defineProperty(event, 'preventDefault', { value: vi.fn() });
  return event;
}

function createTouchList(touches: Array<{ clientX: number; clientY: number; identifier?: number }>): TouchList {
  const touchList = touches.map((touch, index) => ({
    clientX: touch.clientX,
    clientY: touch.clientY,
    identifier: touch.identifier ?? index,
  })) as unknown as TouchList & { item: (index: number) => Touch | null };
  touchList.item = (index: number) => touchList[index] ?? null;
  return touchList;
}

function invokeListener(listener: EventListenerOrEventListenerObject, event: Event): void {
  if (typeof listener === 'function') {
    listener(event);
    return;
  }
  listener.handleEvent(event);
}

function attachAdapter(options: {
  rootView?: IHosannaView<ViewState>;
  sceneRect?: { left: number; top: number; width: number; height: number };
} = {}) {
  const previousGlobalAA = GetGlobalAA();
  const div = document.createElement('div');
  const sceneRect = options.sceneRect ?? { left: 0, top: 0, width: 1920, height: 1080 };
  Object.defineProperty(div, 'getBoundingClientRect', {
    value: () => sceneRect,
  });
  div.style.touchAction = 'pan-y';
  div.setPointerCapture = vi.fn();
  div.releasePointerCapture = vi.fn();

  const listeners: CapturedListeners = {
    div: {},
    window: {},
    document: {},
  };
  const divAddEventListener = vi.spyOn(div, 'addEventListener').mockImplementation((type, listener) => {
    (listeners.div[type] ||= []).push(listener);
  });
  const divRemoveEventListener = vi.spyOn(div, 'removeEventListener').mockImplementation(() => undefined);
  const windowAddEventListener = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => {
    (listeners.window[type] ||= []).push(listener);
  });
  const windowRemoveEventListener = vi.spyOn(window, 'removeEventListener').mockImplementation(() => undefined);
  const documentAddEventListener = vi.spyOn(document, 'addEventListener').mockImplementation((type, listener) => {
    (listeners.document[type] ||= []).push(listener);
  });
  const documentRemoveEventListener = vi.spyOn(document, 'removeEventListener').mockImplementation(() => undefined);

  SetGlobalAA({
    ...previousGlobalAA,
    __hs_design_width: 1920,
    __hs_design_height: 1080,
    __hs_container: previousGlobalAA.__hs_container ?? {},
    __hs_pre_init_commands: previousGlobalAA.__hs_pre_init_commands ?? [],
    scene: { div },
  });

  const { manager, dispatchInputEvent, snapshots } = createManagerMock();
  const rootView = options.rootView ?? ({ _hid: 'root' } as unknown as IHosannaView<ViewState>);
  const adapter = new WebTouchInputAdapter({
    getRootView: () => rootView,
  });
  adapter.attach(manager);

  const emitDivPointer = (
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
    event: PointerEvent
  ): void => {
    for (const listener of listeners.div[type] ?? []) {
      invokeListener(listener, event);
    }
  };

  const emitDivTouch = (
    type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
    event: TouchEvent
  ): void => {
    for (const listener of listeners.div[type] ?? []) {
      invokeListener(listener, event);
    }
  };

  const emitWindowEvent = (type: 'blur' | 'touchend' | 'touchcancel' | 'pointerup' | 'pointercancel', event = new Event(type)): void => {
    for (const listener of listeners.window[type] ?? []) {
      invokeListener(listener, event);
    }
  };

  return {
    adapter,
    div,
    dispatchInputEvent,
    snapshots,
    emitDivPointer,
    emitDivTouch,
    emitWindowEvent,
    listeners,
    spies: {
      divAddEventListener,
      divRemoveEventListener,
      windowAddEventListener,
      windowRemoveEventListener,
      documentAddEventListener,
      documentRemoveEventListener,
    },
  };
}

describe('WebTouchInputAdapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearNativeTouchCompatibilityMouseSuppression();
    findElementAtCoordinatesMock.mockReset();
    findCollectionViewForPointerMock.mockReset();
    findScrollControllerMock.mockReset();
  });

  afterEach(() => {
    clearNativeTouchCompatibilityMouseSuppression();
    vi.restoreAllMocks();
  });

  it('registers pointer listeners, disables browser touch handling, and restores it on detach', () => {
    const { adapter, div, listeners, spies } = attachAdapter();

    expect(div.style.touchAction).toBe('none');
    expect(Object.keys(listeners.div).sort()).toEqual([
      'lostpointercapture',
      'pointercancel',
      'pointerdown',
      'pointermove',
      'pointerup',
      'touchcancel',
      'touchend',
      'touchmove',
      'touchstart',
    ]);
    expect(listeners.window.pointerup).toHaveLength(1);
    expect(listeners.window.pointercancel).toHaveLength(1);
    expect(listeners.window.touchend).toHaveLength(1);
    expect(listeners.window.touchcancel).toHaveLength(1);
    expect(listeners.window.blur).toHaveLength(1);
    expect(listeners.document.visibilitychange).toHaveLength(1);

    adapter.detach();

    expect(div.style.touchAction).toBe('pan-y');
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointermove', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointerup', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointercancel', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('lostpointercapture', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('touchstart', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('touchmove', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('touchend', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('touchcancel', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('pointerup', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('pointercancel', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('touchend', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('touchcancel', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('blur', expect.any(Function));
    expect(spies.documentRemoveEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('does not prevent native input focus on touch pointer down', () => {
    const { div, emitDivPointer, dispatchInputEvent } = attachAdapter();
    const input = document.createElement('input');
    div.appendChild(input);
    const pointerDown = createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7, pointerType: 'pen' });
    Object.defineProperty(pointerDown, 'target', { value: input });

    emitDivPointer('pointerdown', pointerDown);

    expect(pointerDown.preventDefault).not.toHaveBeenCalled();
    expect(dispatchInputEvent).not.toHaveBeenCalled();
  });

  it('does not prevent native input focus on touchstart', () => {
    const { div, emitDivTouch, dispatchInputEvent } = attachAdapter();
    const input = document.createElement('input');
    div.appendChild(input);
    const touchStart = createTouchEvent('touchstart', [{ clientX: 10, clientY: 20, identifier: 7 }]);
    Object.defineProperty(touchStart, 'target', { value: input });

    emitDivTouch('touchstart', touchStart);

    expect(touchStart.preventDefault).not.toHaveBeenCalled();
    expect(dispatchInputEvent).not.toHaveBeenCalled();
  });

  it('drives collection scroll through pointer drag start, update, and release', () => {
    const hitView = { _hid: 'hit' };
    const collectionView = createCollectionViewMock();
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue(hitView);
    findCollectionViewForPointerMock.mockReturnValue(collectionView);
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivPointer, snapshots } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    emitDivPointer('pointermove', createPointerEvent({ clientX: 35, clientY: 25, pointerId: 7 }));
    emitDivPointer('pointerup', createPointerEvent({ clientX: 40, clientY: 30, pointerId: 7 }));

    expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith({ x: 10, y: 20 }, { mode: 'press', commit: false });
    expect(collectionView.suppressPointerFocusIndicator).toHaveBeenCalled();
    expect(scrollController.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 10,
      y: 20,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
    }));
    expect(scrollController.updateScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 35,
      y: 25,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      deltaX: 25,
      deltaY: 5,
      totalDeltaX: 25,
      totalDeltaY: 5,
      timestamp: expect.any(Number),
    }));
    expect(scrollController.endScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 40,
      y: 30,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
    }));

    expect(snapshots.map(event => event.type)).toEqual([
      HsInputEventType.PointerDown,
      HsInputEventType.PointerDrag,
      HsInputEventType.PointerUp,
    ]);
    expect((snapshots[0] as HsPointerEvent).pointerId).toBe(7);
    expect((snapshots[0] as HsPointerEvent).pointerType).toBe('touch');
    expect((snapshots[1] as HsDragEvent).frameDeltaX).toBe(25);
    expect((snapshots[1] as HsDragEvent).totalDeltaY).toBe(5);
    expect(snapshots.map(event => event.phase)).toEqual(['start', 'repeat', 'finish']);
  });

  it('normalizes touch drag coordinates through a scaled, offset scene rectangle', () => {
    const collectionView = createCollectionViewMock();
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(collectionView);
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivPointer, snapshots } = attachAdapter({
      sceneRect: { left: 100, top: 50, width: 960, height: 540 },
    });

    emitDivPointer('pointerdown', createPointerEvent({
      clientX: 340,
      clientY: 185,
      pointerId: 7,
    }));
    emitDivPointer('pointermove', createPointerEvent({
      clientX: 460,
      clientY: 230,
      pointerId: 7,
    }));
    emitDivPointer('pointerup', createPointerEvent({
      clientX: 460,
      clientY: 230,
      pointerId: 7,
    }));

    expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith(
      { x: 480, y: 270 },
      { mode: 'press', commit: false },
    );
    expect(scrollController.updateScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 720,
      y: 360,
      deltaX: 240,
      deltaY: 90,
      totalDeltaX: 240,
      totalDeltaY: 90,
    }));
    expect(snapshots).toEqual([
      expect.objectContaining({ type: HsInputEventType.PointerDown, sceneX: 480, sceneY: 270 }),
      expect.objectContaining({ type: HsInputEventType.PointerDrag, sceneX: 720, sceneY: 360 }),
      expect.objectContaining({ type: HsInputEventType.PointerUp, sceneX: 720, sceneY: 360 }),
    ]);
  });

  it('cancels the active scroll drag when the pointer is cancelled', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivPointer, snapshots } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20 }));
    emitDivPointer('pointermove', createPointerEvent({ clientX: 10, clientY: 40 }));
    emitDivPointer('pointercancel', createPointerEvent({ clientX: 10, clientY: 40 }));

    expect(scrollController.beginScroll).toHaveBeenCalledWith(expect.objectContaining({ x: 10, y: 20, phase: 'start' }));
    expect(scrollController.cancelScroll).toHaveBeenCalledTimes(1);
    expect(snapshots.map(event => event.type)).toEqual([
      HsInputEventType.PointerDown,
      HsInputEventType.PointerDrag,
      HsInputEventType.PointerUp,
    ]);
    expect(snapshots[2].phase).toBe('cancel');
    expect(snapshots[2].isInputCancelled).toBe(true);
  });

  it('cancels an active gesture exactly once when pointer capture is lost', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivPointer, snapshots } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    emitDivPointer('pointermove', createPointerEvent({ clientX: 10, clientY: 50, pointerId: 7 }));
    emitDivPointer('lostpointercapture', createPointerEvent({ clientX: 10, clientY: 50, pointerId: 7 }));
    emitDivPointer('lostpointercapture', createPointerEvent({ clientX: 10, clientY: 50, pointerId: 7 }));

    expect(scrollController.cancelScroll).toHaveBeenCalledTimes(1);
    expect(snapshots.filter(event => event.type === HsInputEventType.PointerUp)).toEqual([
      expect.objectContaining({ phase: 'cancel', isInputCancelled: true, pointerId: 7 }),
    ]);
  });

  it('balances the public pointer stream when touch capability is disabled mid-gesture', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { adapter, emitDivPointer, snapshots } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    emitDivPointer('pointermove', createPointerEvent({ clientX: 15, clientY: 55, pointerId: 7 }));
    adapter.onEnabledChanged(false);

    expect(snapshots[snapshots.length - 1]).toMatchObject({
      type: HsInputEventType.PointerUp,
      phase: 'cancel',
      sceneX: 15,
      sceneY: 55,
      pointerId: 7,
      pointerType: 'touch',
      isInputCancelled: true,
    });
    expect(scrollController.cancelScroll).toHaveBeenCalledOnce();
  });

  it('ignores a secondary pointerdown while a pointer stream is active', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivPointer } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    const secondDown = createPointerEvent({ clientX: 200, clientY: 200, pointerId: 8 });
    emitDivPointer('pointerdown', secondDown);

    // The extra finger is ignored: it must not consume the event or restart the gesture.
    expect(secondDown.preventDefault).not.toHaveBeenCalled();
  });

  it('ignores pointerup from a non-active pointer so the real stream survives', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivPointer } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    emitDivPointer('pointermove', createPointerEvent({ clientX: 10, clientY: 60, pointerId: 7 }));
    const foreignUp = createPointerEvent({ clientX: 10, clientY: 60, pointerId: 99 });
    emitDivPointer('pointerup', foreignUp);

    expect(foreignUp.preventDefault).not.toHaveBeenCalled();
    expect(scrollController.endScroll).not.toHaveBeenCalled();

    emitDivPointer('pointerup', createPointerEvent({ clientX: 10, clientY: 60, pointerId: 7 }));
    expect(scrollController.endScroll).toHaveBeenCalledTimes(1);
  });

  it('ignores a secondary touchstart while a touch is active', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivTouch } = attachAdapter();

    emitDivTouch('touchstart', createTouchEvent('touchstart', [{ clientX: 10, clientY: 20, identifier: 11 }]));
    const secondStart = createTouchEvent('touchstart', [
      { clientX: 10, clientY: 20, identifier: 11 },
      { clientX: 200, clientY: 200, identifier: 12 },
    ]);
    emitDivTouch('touchstart', secondStart);

    // The additional finger must not be forwarded as a new gesture start.
    expect(secondStart.preventDefault).not.toHaveBeenCalled();
  });

  it('normalizes native TouchEvent lifecycle into the same touch pipeline', () => {
    const hitView = { _hid: 'hit' };
    const collectionView = createCollectionViewMock();
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue(hitView);
    findCollectionViewForPointerMock.mockReturnValue(collectionView);
    findScrollControllerMock.mockReturnValue(scrollController);
    const { emitDivTouch, snapshots } = attachAdapter();
    const touchStart = createTouchEvent('touchstart', [{ clientX: 10, clientY: 20, identifier: 11 }]);
    const touchMove = createTouchEvent('touchmove', [{ clientX: 10, clientY: 50, identifier: 11 }]);
    const touchEnd = createTouchEvent('touchend', [], [{ clientX: 10, clientY: 55, identifier: 11 }]);

    emitDivTouch('touchstart', touchStart);
    emitDivTouch('touchmove', touchMove);
    emitDivTouch('touchend', touchEnd);

    expect(touchStart.preventDefault).toHaveBeenCalledTimes(1);
    expect(touchMove.preventDefault).toHaveBeenCalledTimes(1);
    expect(touchEnd.preventDefault).toHaveBeenCalledTimes(1);
    expect(scrollController.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 10,
      y: 20,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    }));
    expect(scrollController.updateScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 10,
      y: 50,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
      deltaX: 0,
      deltaY: 30,
      totalDeltaX: 0,
      totalDeltaY: 30,
      timestamp: expect.any(Number),
    }));
    expect(scrollController.endScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 10,
      y: 55,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    }));
    expect(snapshots.map(event => event.type)).toEqual([
      HsInputEventType.PointerDown,
      HsInputEventType.PointerDrag,
      HsInputEventType.PointerUp,
    ]);
    expect(snapshots.map(event => event.sourceAdapter)).toEqual(['touch', 'touch', 'touch']);
    expect((snapshots[0] as HsPointerEvent).pointerId).toBe(11);
    expect((snapshots[0] as HsPointerEvent).pointerType).toBe('touch');
    expect(snapshots[0].nativeEvent).toBe(touchStart);
  });

  it('records completed TouchEvent streams so compatibility mouse input can be suppressed', () => {
    const { emitDivTouch } = attachAdapter();
    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const touchStart = createTouchEvent('touchstart', [{ clientX: 10, clientY: 20, identifier: 11 }]);
    const touchEnd = createTouchEvent('touchend', [], [{ clientX: 10, clientY: 20, identifier: 11 }]);

    emitDivTouch('touchstart', touchStart);
    emitDivTouch('touchend', touchEnd);

    expect(nowSpy).toHaveBeenCalled();
    expect(shouldSuppressCompatibilityMouseEvent(10, 20, 1000)).toBe(true);
  });

  it('does not duplicate input when a TouchEvent stream is followed by pointer events', () => {
    const { emitDivTouch, emitDivPointer, dispatchInputEvent } = attachAdapter();
    const touchStart = createTouchEvent('touchstart', [{ clientX: 10, clientY: 20, identifier: 11 }]);
    const duplicatePointer = createPointerEvent({ clientX: 10, clientY: 20, pointerId: 11, pointerType: 'touch' });

    emitDivTouch('touchstart', touchStart);
    emitDivPointer('pointerdown', duplicatePointer);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(1);
    expect(touchStart.preventDefault).toHaveBeenCalledTimes(1);
    expect(duplicatePointer.preventDefault).not.toHaveBeenCalled();
  });

  it('does not duplicate input when a pointer stream is followed by TouchEvents', () => {
    const { emitDivPointer, emitDivTouch, dispatchInputEvent } = attachAdapter();
    const pointerDown = createPointerEvent({ clientX: 10, clientY: 20, pointerId: 11, pointerType: 'touch' });
    const duplicateTouch = createTouchEvent('touchstart', [{ clientX: 10, clientY: 20, identifier: 11 }]);

    emitDivPointer('pointerdown', pointerDown);
    emitDivTouch('touchstart', duplicateTouch);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(1);
    expect(pointerDown.preventDefault).toHaveBeenCalledTimes(1);
    expect(duplicateTouch.preventDefault).not.toHaveBeenCalled();
  });

  it('ignores mouse pointer input because mouse-touch emulation is handled by WebMouseTouchAdapter', () => {
    const ignoredPointer = createPointerEvent({ clientX: 10, clientY: 20, pointerType: 'mouse' });
    const ignored = attachAdapter();

    ignored.emitDivPointer('pointerdown', ignoredPointer);

    expect(ignored.dispatchInputEvent).not.toHaveBeenCalled();
    expect(ignoredPointer.preventDefault).not.toHaveBeenCalled();
  });

  it('does not log or dispatch touch input for mouse hover movement', () => {
    const ignoredPointer = createPointerEvent({ clientX: 10, clientY: 20, pointerType: 'mouse' });
    const ignored = attachAdapter();

    ignored.emitDivPointer('pointermove', ignoredPointer);

    expect(ignored.dispatchInputEvent).not.toHaveBeenCalled();
    expect(ignoredPointer.preventDefault).not.toHaveBeenCalled();
  });

  it('does not synthesize a cancel when blur happens without an active touch stream', () => {
    const ignored = attachAdapter();

    ignored.emitWindowEvent('blur');

    expect(ignored.dispatchInputEvent).not.toHaveBeenCalled();
  });

  it('ticks the active scroll controller while momentum remains active', () => {
    const scrollController = createScrollControllerMock({ isActive: true });
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { adapter, emitDivPointer } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20 }));
    adapter._tick(16);

    expect(scrollController.tick).toHaveBeenCalledWith(16);
  });
});
