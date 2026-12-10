import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import type { HsAnyInputEvent, HsInputEvent, IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { IHosannaView, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { PointerFocusTarget, ScrollController } from './scroll-utils';

const findElementAtCoordinatesMock = vi.hoisted(() => vi.fn());
const findAncestorScrollControllerMock = vi.hoisted(() => vi.fn());
const findPointerFocusTargetMock = vi.hoisted(() => vi.fn());
const findPointerFocusTargetAtCoordinatesMock = vi.hoisted(() => vi.fn());
const findScrollControllerMock = vi.hoisted(() => vi.fn());
const suppressPointerFocusIndicatorMock = vi.hoisted(() => vi.fn());

vi.mock('@hs-src/hosanna-ui/lib/debugger/remote-debug-api', () => ({
  findElementAtCoordinates: findElementAtCoordinatesMock,
}));

vi.mock('./scroll-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scroll-utils')>();
  return {
    ...actual,
    findAncestorScrollController: findAncestorScrollControllerMock,
    findPointerFocusTarget: findPointerFocusTargetMock,
    findPointerFocusTargetAtCoordinates: findPointerFocusTargetAtCoordinatesMock,
    findScrollController: findScrollControllerMock,
    suppressPointerFocusIndicator: suppressPointerFocusIndicatorMock,
  };
});

import { WebMouseInputAdapter } from './WebMouseInputAdapter';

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
    beginScroll: vi.fn(),
    updateScroll: vi.fn(),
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

function createPointerFocusTarget(): PointerFocusTarget {
  return {
    _hid: 'pointer-target',
    visible: true,
    children: [],
    subViews: [],
    parent: undefined,
    getBoundsInApp: vi.fn(() => ({ x: 0, y: 0, width: 100, height: 100 })),
    resolvePointerTarget: vi.fn(() => ({ rowIndex: 0, itemIndex: 0 })),
    focusItemAtPoint: vi.fn(() => true),
  } as unknown as PointerFocusTarget;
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
  const listeners: Record<string, EventListenerOrEventListenerObject[]> = {};
  const windowListeners: Record<string, EventListenerOrEventListenerObject[]> = {};
  const documentListeners: Record<string, EventListenerOrEventListenerObject[]> = {};
  const addEventListener = vi.spyOn(div, 'addEventListener').mockImplementation((type, listener) => {
    (listeners[type] ||= []).push(listener);
  });
  const removeEventListener = vi.spyOn(div, 'removeEventListener').mockImplementation(() => undefined);
  const windowAddEventListener = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => {
    (windowListeners[type] ||= []).push(listener);
  });
  const windowRemoveEventListener = vi.spyOn(window, 'removeEventListener').mockImplementation(() => undefined);
  const documentAddEventListener = vi.spyOn(document, 'addEventListener').mockImplementation((type, listener) => {
    (documentListeners[type] ||= []).push(listener);
  });
  const documentRemoveEventListener = vi.spyOn(document, 'removeEventListener').mockImplementation(() => undefined);
  SetGlobalAA({
    ...previousGlobalAA,
    __hs_design_width: 1920,
    __hs_design_height: 1080,
    __hs_container: {
      ...(previousGlobalAA.__hs_container ?? {}),
      focusManager: {
        focusedView: undefined,
        setFocus: vi.fn(),
      },
    },
    __hs_pre_init_commands: previousGlobalAA.__hs_pre_init_commands ?? [],
    scene: { div },
  });

  const rootView = options.rootView ?? ({ _hid: 'root' } as unknown as IHosannaView<ViewState>);
  const adapter = new WebMouseInputAdapter({ getRootView: () => rootView });
  const managerMock = createManagerMock();
  adapter.attach(managerMock.manager);

  const emitWheel = (event: WheelEvent): void => {
    for (const listener of listeners.wheel ?? []) {
      if (typeof listener === 'function') {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  };

  const emitClick = (event: MouseEvent): void => {
    for (const listener of listeners.click ?? []) {
      if (typeof listener === 'function') {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  };

  const emitMouse = (type: 'mousedown' | 'mouseup', event: MouseEvent): void => {
    for (const listener of listeners[type] ?? []) {
      if (typeof listener === 'function') listener(event);
      else listener.handleEvent(event);
    }
  };

  const emitWindowMouse = (type: 'mousemove' | 'mouseup' | 'blur', event: Event): void => {
    for (const listener of windowListeners[type] ?? []) {
      if (typeof listener === 'function') listener(event);
      else listener.handleEvent(event);
    }
  };

  return {
    adapter,
    addEventListener,
    removeEventListener,
    dispatchInputEvent: managerMock.dispatchInputEvent,
    snapshots: managerMock.snapshots,
    emitClick,
    emitMouse,
    emitWindowMouse,
    emitWheel,
    windowAddEventListener,
    windowRemoveEventListener,
    documentAddEventListener,
    documentRemoveEventListener,
    restoreGlobalAA: () => SetGlobalAA(previousGlobalAA),
  };
}

function createWheelEvent(options: {
  clientX: number;
  clientY: number;
  deltaX?: number;
  deltaY?: number;
}): WheelEvent {
  return {
    clientX: options.clientX,
    clientY: options.clientY,
    deltaX: options.deltaX ?? 0,
    deltaY: options.deltaY ?? 0,
    preventDefault: vi.fn(),
  } as unknown as WheelEvent;
}

describe('WebMouseInputAdapter', () => {
  let restoreGlobalAA: (() => void) | undefined;

  beforeEach(() => {
    vi.restoreAllMocks();
    findElementAtCoordinatesMock.mockReset();
    findAncestorScrollControllerMock.mockReset();
    findPointerFocusTargetMock.mockReset();
    findPointerFocusTargetAtCoordinatesMock.mockReset();
    findScrollControllerMock.mockReset();
    suppressPointerFocusIndicatorMock.mockReset();
  });

  afterEach(() => {
    restoreGlobalAA?.();
    restoreGlobalAA = undefined;
    vi.restoreAllMocks();
  });

  it('keeps direct CollectionView behavior out of the mouse adapter', () => {
    const source = readFileSync(`${process.cwd()}/src/hosanna-bridge-targets/web/lib/input/WebMouseInputAdapter.ts`, 'utf8');

    expect(source).not.toMatch(/CollectionView|collectionView|findCollection/);
  });

  it('dispatches click activation through the input manager instead of the Roku global adapter', () => {
    vi.useFakeTimers();
    try {
      const hitView = { _hid: 'hit' } as unknown as IHosannaView<ViewState>;
      const rokuGlobalInputManager = { onKeyEvent: vi.fn() };
      findElementAtCoordinatesMock.mockReturnValue(hitView);
      findPointerFocusTargetMock.mockReturnValue(undefined);
      const attached = attachAdapter();
      restoreGlobalAA = attached.restoreGlobalAA;
      GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] = rokuGlobalInputManager;

      attached.emitClick(new MouseEvent('click', { clientX: 50, clientY: 60 }));
      vi.runOnlyPendingTimers();

      expect(rokuGlobalInputManager.onKeyEvent).not.toHaveBeenCalled();
      const keyEvents = attached.snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key);
      expect(keyEvents).toHaveLength(2);
      expect(keyEvents[0]).toMatchObject({
        key: Key.Ok,
        rawKey: 'OK',
        keyState: KeyState.Press,
        isKeyPress: true,
        sourceAdapter: 'webMouse',
        sceneX: 50,
        sceneY: 60,
      });
      expect(keyEvents[1]).toMatchObject({
        key: Key.Ok,
        rawKey: 'OK',
        keyState: KeyState.Release,
        isKeyRelease: true,
        sourceAdapter: 'webMouse',
        sceneX: 50,
        sceneY: 60,
      });
      expect(attached.snapshots.some(event => event.type === HsInputEventType.Click)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels an active mouse press when the adapter is disabled', () => {
    const attached = attachAdapter();
    restoreGlobalAA = attached.restoreGlobalAA;

    attached.emitMouse('mousedown', new MouseEvent('mousedown', { clientX: 40, clientY: 50 }));
    attached.adapter.onEnabledChanged(false);
    attached.adapter.enabled = false;
    attached.emitMouse('mouseup', new MouseEvent('mouseup', { clientX: 40, clientY: 50 }));

    expect(attached.snapshots).toEqual([
      expect.objectContaining({ type: HsInputEventType.PointerDown, phase: 'start', isInputCancelled: false }),
      expect.objectContaining({ type: HsInputEventType.PointerUp, phase: 'cancel', isInputCancelled: true }),
    ]);
  });

  it('drives an accepted mouse drag outside the scene and suppresses the resulting click', () => {
    vi.useFakeTimers();
    try {
      const phases: string[] = [];
      const controller = {
        get isDragActive() { return true; },
        beginDrag: vi.fn((event) => { phases.push(event.phase); return true; }),
        updateDrag: vi.fn((event) => phases.push(`${event.phase}:${event.totalDeltaX}`)),
        endDrag: vi.fn((event) => phases.push(`${event.phase}:${event.cancelled}`)),
        cancelDrag: vi.fn(),
      };
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'scrubber', getDragController: () => controller });
      const attached = attachAdapter();
      restoreGlobalAA = attached.restoreGlobalAA;
      const down = new MouseEvent('mousedown', { clientX: 10, clientY: 20, button: 0 });
      const move = new MouseEvent('mousemove', { clientX: 12, clientY: 20, button: 0 });
      const up = new MouseEvent('mouseup', { clientX: 13, clientY: 20, button: 0 });
      const click = new MouseEvent('click', { clientX: 13, clientY: 20, button: 0, cancelable: true });
      const preventClick = vi.spyOn(click, 'preventDefault');

      attached.emitMouse('mousedown', down);
      attached.emitWindowMouse('mousemove', move);
      attached.emitWindowMouse('mouseup', up);
      attached.emitClick(click);
      vi.runOnlyPendingTimers();

      expect(phases).toEqual(['start', 'update:2', 'end:false']);
      expect(preventClick).toHaveBeenCalledTimes(1);
      expect(attached.snapshots.map(event => event.type)).toEqual([
        HsInputEventType.PointerDown,
        HsInputEventType.PointerDrag,
        HsInputEventType.PointerUp,
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels an accepted mouse drag exactly once on window blur', () => {
    const cancelDrag = vi.fn();
    const controller = {
      get isDragActive() { return true; },
      beginDrag: vi.fn(() => true),
      updateDrag: vi.fn(),
      endDrag: vi.fn(),
      cancelDrag,
    };
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'scrubber', getDragController: () => controller });
    const attached = attachAdapter();
    restoreGlobalAA = attached.restoreGlobalAA;

    attached.emitMouse('mousedown', new MouseEvent('mousedown', { clientX: 10, clientY: 20, button: 0 }));
    attached.emitWindowMouse('blur', new Event('blur'));
    attached.emitWindowMouse('blur', new Event('blur'));

    expect(cancelDrag).toHaveBeenCalledTimes(1);
    expect(attached.snapshots.at(-1)).toMatchObject({
      type: HsInputEventType.PointerUp,
      phase: 'cancel',
      isInputCancelled: true,
    });
  });

  it('cancels wheel inertia and pending focus restoration when disabled', () => {
    vi.useFakeTimers();
    try {
      const pointerTarget = createPointerFocusTarget();
      const controller = createScrollControllerMock({ isActive: true, beginScroll: vi.fn(() => true) });
      findPointerFocusTargetAtCoordinatesMock.mockReturnValue(pointerTarget);
      findScrollControllerMock.mockReturnValue(controller);
      const attached = attachAdapter();
      restoreGlobalAA = attached.restoreGlobalAA;

      attached.emitWheel(createWheelEvent({ clientX: 50, clientY: 60, deltaY: 24 }));
      expect(vi.getTimerCount()).toBe(1);

      attached.adapter.onEnabledChanged(false);
      attached.adapter.enabled = false;
      attached.adapter.onEnabledChanged(true);
      attached.adapter.enabled = true;
      attached.adapter._tick(16);

      expect(controller.cancelScroll).toHaveBeenCalledOnce();
      expect(controller.tick).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('focuses the nearest clickable ancestor when a click hits a child view', () => {
    vi.useFakeTimers();
    try {
      const clickableParent = {
        _hid: 'button',
        onClick: vi.fn(),
        parent: undefined,
      } as unknown as IHosannaView<ViewState>;
      const childHit = {
        _hid: 'button-icon',
        parent: clickableParent,
      } as unknown as IHosannaView<ViewState>;
      findElementAtCoordinatesMock.mockReturnValue(childHit);
      findPointerFocusTargetMock.mockReturnValue(undefined);
      const attached = attachAdapter();
      restoreGlobalAA = attached.restoreGlobalAA;

      attached.emitClick(new MouseEvent('click', { clientX: 50, clientY: 60 }));
      vi.runOnlyPendingTimers();

      const focusManager = GetGlobalAA().__hs_container?.focusManager;
      expect(focusManager?.setFocus).toHaveBeenCalledWith(clickableParent, false, 'pointerTap');
      expect(attached.snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key)).toHaveLength(0);
      expect(attached.snapshots.find(event => event.type === HsInputEventType.Click)).toMatchObject({
        targetView: clickableParent,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps CollectionView click focus and activation while suppressing its focus indicator', () => {
    vi.useFakeTimers();
    try {
      const hitView = { _hid: 'cell' } as unknown as IHosannaView<ViewState>;
      const pointerTarget = createPointerFocusTarget();
      findElementAtCoordinatesMock.mockReturnValue(hitView);
      findPointerFocusTargetMock.mockReturnValue(pointerTarget);
      const attached = attachAdapter();
      restoreGlobalAA = attached.restoreGlobalAA;

      attached.emitClick(new MouseEvent('click', { clientX: 50, clientY: 60 }));
      vi.runOnlyPendingTimers();

      const focusManager = GetGlobalAA().__hs_container?.focusManager;
      expect(focusManager?.setFocus).toHaveBeenCalledWith(pointerTarget, false, 'pointerTap');
      expect(pointerTarget.focusItemAtPoint).toHaveBeenCalledWith(
        { x: 50, y: 60 },
        { mode: 'hover', commit: true },
      );
      expect(suppressPointerFocusIndicatorMock).toHaveBeenCalledWith(pointerTarget);
      expect(attached.snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key))
        .toHaveLength(2);
      expect(attached.snapshots.find(event => event.type === HsInputEventType.Click)).toMatchObject({
        targetView: pointerTarget,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('consumes a rejected CollectionView pointer hit without falling through', () => {
    vi.useFakeTimers();
    try {
      const onClick = vi.fn();
      const hitView = {
        _hid: 'passive-header-child',
        onClick,
      } as unknown as IHosannaView<ViewState>;
      const pointerTarget = createPointerFocusTarget();
      vi.mocked(pointerTarget.resolvePointerTarget!).mockReturnValue(undefined);
      findElementAtCoordinatesMock.mockReturnValue(hitView);
      findPointerFocusTargetMock.mockReturnValue(pointerTarget);
      const attached = attachAdapter();
      restoreGlobalAA = attached.restoreGlobalAA;

      attached.emitClick(new MouseEvent('click', { clientX: 50, clientY: 60 }));
      vi.runOnlyPendingTimers();

      expect(suppressPointerFocusIndicatorMock).toHaveBeenCalledWith(pointerTarget);
      expect(pointerTarget.focusItemAtPoint).not.toHaveBeenCalled();
      expect(attached.snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key))
        .toHaveLength(0);
      expect(attached.snapshots.filter(event => event.type === HsInputEventType.Click)).toHaveLength(0);
      expect(onClick).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('routes wheel input through generic scroll controllers with ancestor fallback', () => {
    const pointerTarget = createPointerFocusTarget();
    const primaryController = createScrollControllerMock({ beginScroll: vi.fn(() => false) });
    const ancestorController = createScrollControllerMock({ beginScroll: vi.fn(() => true) });
    findPointerFocusTargetAtCoordinatesMock.mockReturnValue(pointerTarget);
    findScrollControllerMock.mockReturnValue(primaryController);
    findAncestorScrollControllerMock.mockReturnValue(ancestorController);
    const attached = attachAdapter();
    restoreGlobalAA = attached.restoreGlobalAA;
    const wheelEvent = createWheelEvent({ clientX: 50, clientY: 60, deltaX: 4, deltaY: 30 });

    attached.emitWheel(wheelEvent);

    expect(wheelEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(suppressPointerFocusIndicatorMock).toHaveBeenCalledWith(pointerTarget);
    expect(findScrollControllerMock).toHaveBeenCalledWith(pointerTarget);
    expect(findAncestorScrollControllerMock).toHaveBeenCalledWith(pointerTarget);
    expect(primaryController.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 50,
      y: 60,
      deltaX: 4,
      deltaY: 30,
      phase: 'start',
      source: 'wheel',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    }));
    expect(ancestorController.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 50,
      y: 60,
      deltaX: 4,
      deltaY: 30,
      phase: 'start',
      source: 'wheel',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    }));
    expect(findElementAtCoordinatesMock).not.toHaveBeenCalled();
  });

  it('normalizes click and wheel coordinates through a scaled, offset scene rectangle', () => {
    vi.useFakeTimers();
    try {
      const hitView = { _hid: 'hit' } as unknown as IHosannaView<ViewState>;
      const controller = createScrollControllerMock();
      findElementAtCoordinatesMock.mockReturnValue(hitView);
      findPointerFocusTargetMock.mockReturnValue(undefined);
      findPointerFocusTargetAtCoordinatesMock.mockReturnValue(undefined);
      findScrollControllerMock.mockReturnValue(controller);
      const attached = attachAdapter({
        sceneRect: { left: 100, top: 50, width: 960, height: 540 },
      });
      restoreGlobalAA = attached.restoreGlobalAA;

      attached.emitClick(new MouseEvent('click', { clientX: 340, clientY: 185 }));
      attached.emitWheel(createWheelEvent({
        clientX: 340,
        clientY: 185,
        deltaX: 4,
        deltaY: 30,
      }));
      vi.runOnlyPendingTimers();

      expect(findElementAtCoordinatesMock).toHaveBeenCalledWith(480, 270, expect.anything());
      expect(attached.snapshots.find(event => event.type === HsInputEventType.Click)).toMatchObject({
        sceneX: 480,
        sceneY: 270,
      });
      expect(controller.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
        x: 480,
        y: 270,
        deltaX: 8,
        deltaY: 60,
      }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back from coordinate target lookup to hit-test scroll lookup', () => {
    const hitView = { _hid: 'hit' } as unknown as IHosannaView<ViewState>;
    const pointerTarget = createPointerFocusTarget();
    const controller = createScrollControllerMock();
    findPointerFocusTargetAtCoordinatesMock.mockReturnValue(undefined);
    findElementAtCoordinatesMock.mockReturnValue(hitView);
    findPointerFocusTargetMock.mockReturnValue(pointerTarget);
    findScrollControllerMock.mockReturnValue(controller);
    const attached = attachAdapter();
    restoreGlobalAA = attached.restoreGlobalAA;

    attached.emitWheel(createWheelEvent({ clientX: 75, clientY: 80, deltaY: 18 }));

    expect(findElementAtCoordinatesMock).toHaveBeenCalledWith(75, 80, expect.anything());
    expect(findPointerFocusTargetMock).toHaveBeenCalledWith(75, 80, expect.anything(), hitView);
    expect(suppressPointerFocusIndicatorMock).toHaveBeenCalledWith(pointerTarget);
    expect(findScrollControllerMock).toHaveBeenCalledWith(pointerTarget);
    expect(controller.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 75,
      y: 80,
      deltaX: 0,
      deltaY: 18,
      phase: 'start',
      source: 'wheel',
      scrollType: 'pixel-perfect',
      direction: 'vertical',
    }));
  });

  it('detaches mouse listeners registered on the scene div', () => {
    const attached = attachAdapter();
    restoreGlobalAA = attached.restoreGlobalAA;

    attached.adapter.detach();

    expect(attached.addEventListener).toHaveBeenCalledWith('wheel', expect.any(Function), { passive: false });
    expect(attached.removeEventListener).toHaveBeenCalledWith('wheel', expect.any(Function));
    expect(attached.removeEventListener).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(attached.removeEventListener).toHaveBeenCalledWith('click', expect.any(Function));
    expect(attached.windowRemoveEventListener).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(attached.windowRemoveEventListener).toHaveBeenCalledWith('mouseup', expect.any(Function));
    expect(attached.windowRemoveEventListener).toHaveBeenCalledWith('blur', expect.any(Function));
    expect(attached.documentRemoveEventListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });
});
