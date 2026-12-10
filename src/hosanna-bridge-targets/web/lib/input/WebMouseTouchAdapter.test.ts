import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

const touchAdapterInstances = vi.hoisted(() => [] as Array<{
  attach: ReturnType<typeof vi.fn>;
  handleNativeTouchEvent: ReturnType<typeof vi.fn>;
  cancelActiveInput: ReturnType<typeof vi.fn>;
  _tick: ReturnType<typeof vi.fn>;
  detach: ReturnType<typeof vi.fn>;
}>);
const touchAdapterConstructorMock = vi.hoisted(() => vi.fn((config) => {
  const instance = {
    attach: vi.fn(),
    handleNativeTouchEvent: vi.fn(),
    cancelActiveInput: vi.fn(),
    _tick: vi.fn(),
    detach: vi.fn(),
    config,
  };
  touchAdapterInstances.push(instance);
  return instance;
}));

vi.mock('./TouchInputAdapter', () => ({
  TouchInputAdapter: touchAdapterConstructorMock,
}));

import { WebMouseTouchAdapter } from './WebMouseTouchAdapter';
import {
  clearNativeTouchCompatibilityMouseSuppression,
  recordNativeTouchEndForCompatibilityMouseSuppression,
} from './web-touch-mouse-compatibility';

interface CapturedListeners {
  div: Record<string, EventListenerOrEventListenerObject[]>;
  window: Record<string, EventListenerOrEventListenerObject[]>;
  document: Record<string, EventListenerOrEventListenerObject[]>;
}

function createManagerMock(): IInputAdapterManager {
  return {
    dispatchInputEvent: vi.fn(),
    registerAdapter: vi.fn(),
    unregisterAdapter: vi.fn(),
    getAdapter: vi.fn(),
    setAdapterEnabled: vi.fn(),
    _tick: vi.fn(),
  };
}

function createPointerEvent(options: {
  clientX: number;
  clientY: number;
  pointerId?: number;
  pointerType?: string;
  button?: number;
}): PointerEvent {
  return {
    clientX: options.clientX,
    clientY: options.clientY,
    pointerId: options.pointerId ?? 1,
    pointerType: options.pointerType ?? 'mouse',
    button: options.button ?? 0,
    preventDefault: vi.fn(),
  } as unknown as PointerEvent;
}

function invokeListener(listener: EventListenerOrEventListenerObject, event: Event): void {
  if (typeof listener === 'function') {
    listener(event);
    return;
  }
  listener.handleEvent(event);
}

function attachAdapter(sceneRect = { left: 0, top: 0, width: 1920, height: 1080 }) {
  const previousGlobalAA = GetGlobalAA();
  const div = document.createElement('div');
  Object.defineProperty(div, 'getBoundingClientRect', {
    value: () => sceneRect,
  });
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

  const manager = createManagerMock();
  const rootView = { _hid: 'root' } as unknown as IHosannaView<ViewState>;
  const adapter = new WebMouseTouchAdapter({ getRootView: () => rootView });
  adapter.attach(manager);

  const emitDivPointer = (
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
    event: PointerEvent
  ): void => {
    for (const listener of listeners.div[type] ?? []) {
      invokeListener(listener, event);
    }
  };

  const emitDivMouseLeave = (): void => {
    for (const listener of listeners.div.mouseleave ?? []) {
      invokeListener(listener, new Event('mouseleave'));
    }
  };

  return {
    adapter,
    div,
    manager,
    touchInputAdapter: touchAdapterInstances[touchAdapterInstances.length - 1],
    listeners,
    emitDivPointer,
    emitDivMouseLeave,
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

describe('WebMouseTouchAdapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearNativeTouchCompatibilityMouseSuppression();
    touchAdapterInstances.length = 0;
    touchAdapterConstructorMock.mockClear();
  });

  afterEach(() => {
    clearNativeTouchCompatibilityMouseSuppression();
    vi.restoreAllMocks();
  });

  it('constructs a semantic touch adapter with its source adapter name', () => {
    const { touchInputAdapter } = attachAdapter();

    expect(touchAdapterConstructorMock).toHaveBeenCalledWith({
      getRootView: expect.any(Function),
      sourceAdapterName: 'webMouseTouch',
    });
    expect(touchInputAdapter.attach).toHaveBeenCalledWith(expect.any(Object));
  });

  it('registers mouse pointer listeners and unregisters them on detach', () => {
    const { adapter, listeners, spies } = attachAdapter();

    expect(Object.keys(listeners.div).sort()).toEqual(['mouseleave', 'pointercancel', 'pointerdown', 'pointermove', 'pointerup']);
    expect(listeners.window.pointerup).toHaveLength(1);
    expect(listeners.window.pointercancel).toHaveLength(1);
    expect(listeners.window.blur).toHaveLength(1);
    expect(listeners.document.visibilitychange).toHaveLength(1);

    adapter.detach();

    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointerdown', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointermove', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointerup', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('pointercancel', expect.any(Function));
    expect(spies.divRemoveEventListener).toHaveBeenCalledWith('mouseleave', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('pointerup', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('pointercancel', expect.any(Function));
    expect(spies.windowRemoveEventListener).toHaveBeenCalledWith('blur', expect.any(Function));
    expect(spies.documentRemoveEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('forwards mouse pointer lifecycle as normalized native touch events', () => {
    const { div, emitDivPointer, touchInputAdapter } = attachAdapter();
    const pointerDown = createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 });
    const pointerMove = createPointerEvent({ clientX: 35, clientY: 25, pointerId: 7 });
    const pointerUp = createPointerEvent({ clientX: 40, clientY: 30, pointerId: 7 });

    emitDivPointer('pointerdown', pointerDown);
    emitDivPointer('pointermove', pointerMove);
    emitDivPointer('pointerup', pointerUp);

    expect(pointerDown.preventDefault).toHaveBeenCalledTimes(1);
    expect(pointerMove.preventDefault).toHaveBeenCalledTimes(1);
    expect(pointerUp.preventDefault).toHaveBeenCalledTimes(1);
    expect(div.setPointerCapture).toHaveBeenCalledWith(7);
    expect(div.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(touchInputAdapter.handleNativeTouchEvent.mock.calls.map(call => call[0])).toEqual([
      expect.objectContaining({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 7, pointerType: 'mouse', nativeEvent: pointerDown }),
      expect.objectContaining({ phase: 'move', sceneX: 35, sceneY: 25, pointerId: 7, pointerType: 'mouse', nativeEvent: pointerMove }),
      expect.objectContaining({ phase: 'end', sceneX: 40, sceneY: 30, pointerId: 7, pointerType: 'mouse', nativeEvent: pointerUp }),
    ]);
  });

  it('normalizes mouse-as-touch coordinates through a scaled, offset scene rectangle', () => {
    const { emitDivPointer, touchInputAdapter } = attachAdapter({
      left: 100,
      top: 50,
      width: 960,
      height: 540,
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

    expect(touchInputAdapter.handleNativeTouchEvent.mock.calls.map(call => call[0]))
      .toEqual([
        expect.objectContaining({ phase: 'start', sceneX: 480, sceneY: 270 }),
        expect.objectContaining({ phase: 'move', sceneX: 720, sceneY: 360 }),
        expect.objectContaining({ phase: 'end', sceneX: 720, sceneY: 360 }),
      ]);
  });

  it('suppresses compatibility mouse input emitted immediately after native touch', () => {
    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(1000);
    recordNativeTouchEndForCompatibilityMouseSuppression(10, 20, 1000);
    nowSpy.mockReturnValue(1100);
    const { emitDivPointer, touchInputAdapter } = attachAdapter();
    const pointerDown = createPointerEvent({ clientX: 12, clientY: 22, pointerId: 7 });
    const pointerUp = createPointerEvent({ clientX: 12, clientY: 22, pointerId: 7 });

    emitDivPointer('pointerdown', pointerDown);
    emitDivPointer('pointerup', pointerUp);

    expect(pointerDown.preventDefault).not.toHaveBeenCalled();
    expect(pointerUp.preventDefault).not.toHaveBeenCalled();
    expect(touchInputAdapter.handleNativeTouchEvent).not.toHaveBeenCalled();
  });

  it('does not synthesize touch moves while the mouse is only hovering', () => {
    const { emitDivPointer, touchInputAdapter } = attachAdapter();
    const pointerMove = createPointerEvent({ clientX: 35, clientY: 25, pointerId: 7 });
    const pointerUp = createPointerEvent({ clientX: 40, clientY: 30, pointerId: 7 });

    emitDivPointer('pointermove', pointerMove);
    emitDivPointer('pointerup', pointerUp);

    expect(pointerMove.preventDefault).not.toHaveBeenCalled();
    expect(pointerUp.preventDefault).not.toHaveBeenCalled();
    expect(touchInputAdapter.handleNativeTouchEvent).not.toHaveBeenCalled();
  });

  it('ignores non-mouse pointer events', () => {
    const { emitDivPointer, touchInputAdapter } = attachAdapter();
    const touchPointer = createPointerEvent({ clientX: 10, clientY: 20, pointerType: 'touch' });

    emitDivPointer('pointerdown', touchPointer);

    expect(touchPointer.preventDefault).not.toHaveBeenCalled();
    expect(touchInputAdapter.handleNativeTouchEvent).not.toHaveBeenCalled();
  });

  it('ignores non-primary mouse buttons (right/middle click)', () => {
    const { emitDivPointer, touchInputAdapter } = attachAdapter();
    const rightClick = createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7, button: 2 });

    emitDivPointer('pointerdown', rightClick);

    expect(rightClick.preventDefault).not.toHaveBeenCalled();
    expect(touchInputAdapter.handleNativeTouchEvent).not.toHaveBeenCalled();
  });

  it('does not prevent native input focus on mouse pointer down', () => {
    const { div, emitDivPointer, touchInputAdapter } = attachAdapter();
    const input = document.createElement('input');
    div.appendChild(input);
    const pointerDown = createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 });
    Object.defineProperty(pointerDown, 'target', { value: input });

    emitDivPointer('pointerdown', pointerDown);

    expect(pointerDown.preventDefault).not.toHaveBeenCalled();
    expect(touchInputAdapter.handleNativeTouchEvent).not.toHaveBeenCalled();
  });

  it('cancels the semantic touch stream on mouse leave with the last scene point', () => {
    const { emitDivPointer, emitDivMouseLeave, touchInputAdapter } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    emitDivPointer('pointermove', createPointerEvent({ clientX: 35, clientY: 25, pointerId: 7 }));
    emitDivMouseLeave();

    expect(touchInputAdapter.handleNativeTouchEvent).toHaveBeenLastCalledWith(expect.objectContaining({
      phase: 'cancel',
      sceneX: 35,
      sceneY: 25,
      pointerType: 'mouse',
    }));
  });

  it('cancels the semantic pointer stream when mouse-touch capability is disabled', () => {
    const { adapter, emitDivPointer, touchInputAdapter } = attachAdapter();

    emitDivPointer('pointerdown', createPointerEvent({ clientX: 10, clientY: 20, pointerId: 7 }));
    adapter.onEnabledChanged(false);

    expect(touchInputAdapter.cancelActiveInput).toHaveBeenCalledOnce();
  });

  it('delegates ticking and detach to the semantic touch adapter', () => {
    const { adapter, touchInputAdapter } = attachAdapter();

    adapter._tick(16);
    adapter.detach();

    expect(touchInputAdapter._tick).toHaveBeenCalledWith(16);
    expect(touchInputAdapter.detach).toHaveBeenCalledTimes(1);
  });
});
